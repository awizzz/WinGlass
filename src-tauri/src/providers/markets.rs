//! Markets for the fork's widgets: Binance pairs (Crypto), Yahoo Finance intraday charts (Stock
//! Chart, Stock Watchlist) and open.er-api.com exchange rates (Currency). None needs a key; the
//! poller only asks while one of their tiles is on the dock.

use std::time::{Duration, Instant};

use once_cell::sync::Lazy;
use parking_lot::Mutex;
use serde_json::{Value, json};

use super::api_poller::CLIENT;

const MAX_PAIRS: usize = 3;
const MAX_TICKERS: usize = 6;
/// Yahoo answers bots with 429: ask like a browser would.
const BROWSER_UA: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36";
/// Quote assets Binance pairs end with, longest first so `FDUSD` wins over `USD`-like suffixes.
const QUOTES: &[&str] = &["FDUSD", "USDT", "USDC", "TUSD", "BUSD", "EUR", "TRY", "BRL", "BTC", "ETH", "BNB"];

/// "btc/usdt", "BTC-USDT", " ethusdt " -> "BTCUSDT".
pub fn pair_symbol(raw: &str) -> String {
    raw.chars().filter(|c| c.is_ascii_alphanumeric()).collect::<String>().to_ascii_uppercase()
}

/// "BTCUSDT" -> ("BTC", "USDT"); unknown quote -> (symbol, "").
pub fn split_pair(symbol: &str) -> (String, String) {
    QUOTES
        .iter()
        .find(|q| symbol.len() > q.len() && symbol.ends_with(*q))
        .map(|q| (symbol[..symbol.len() - q.len()].to_string(), q.to_string()))
        .unwrap_or_else(|| (symbol.to_string(), String::new()))
}

fn number(v: &Value) -> Option<f64> {
    match v {
        Value::Number(n) => n.as_f64(),
        Value::String(s) => s.parse().ok(),
        _ => None,
    }
}

async fn get_json(url: &str, query: &[(&str, String)], user_agent: Option<&str>) -> Result<Value, String> {
    let mut req = CLIENT.get(url).query(query);
    if let Some(ua) = user_agent {
        req = req.header(reqwest::header::USER_AGENT, ua);
    }
    let resp = req.send().await.map_err(|e| format!("network error: {e}"))?;
    let status = resp.status();
    if status.as_u16() == 451 {
        return Err("Binance is not available from this country".into());
    }
    if !status.is_success() {
        return Err(format!("HTTP {}", status.as_u16()));
    }
    resp.json().await.map_err(|e| format!("invalid JSON: {e}"))
}

pub async fn crypto(pairs: &[String]) -> Result<Value, String> {
    let mut out = Vec::new();
    for symbol in pairs.iter().map(|p| pair_symbol(p)).filter(|s| !s.is_empty()).take(MAX_PAIRS) {
        let ticker = get_json("https://api.binance.com/api/v3/ticker/24hr", &[("symbol", symbol.clone())], None).await?;
        // The last 24 hours in quarter hours: close prices only.
        let klines = get_json("https://api.binance.com/api/v3/klines", &[("symbol", symbol.clone()), ("interval", "15m".into()), ("limit", "96".into())], None).await?;
        let line: Vec<f64> = klines.as_array().map(|rows| rows.iter().filter_map(|r| number(&r[4])).collect()).unwrap_or_default();
        let (base, quote) = split_pair(&symbol);
        out.push(json!({
            "symbol": symbol,
            "base": base,
            "quote": quote,
            "price": number(&ticker["lastPrice"]).ok_or("Binance sent no price")?,
            "changePercent": number(&ticker["priceChangePercent"]).unwrap_or(0.0),
            "high": number(&ticker["highPrice"]),
            "low": number(&ticker["lowPrice"]),
            "line": line,
        }));
    }
    if out.is_empty() {
        return Err("add a Binance pair, e.g. BTCUSDT".into());
    }
    Ok(json!({ "pairs": out }))
}

/// One Yahoo Finance chart answer -> what the stock tiles draw.
pub fn parse_quote(v: &Value) -> Option<Value> {
    let result = &v["chart"]["result"][0];
    let meta = &result["meta"];
    let price = number(&meta["regularMarketPrice"])?;
    let previous = number(&meta["chartPreviousClose"]).or_else(|| number(&meta["previousClose"]));
    let line: Vec<f64> = result["indicators"]["quote"][0]["close"].as_array().map(|c| c.iter().filter_map(number).collect()).unwrap_or_default();
    let change = previous.filter(|p| *p > 0.0).map(|p| (price - p) / p * 100.0).unwrap_or(0.0);
    Some(json!({
        "symbol": meta["symbol"].as_str()?,
        "name": meta["shortName"].as_str().or(meta["longName"].as_str()).unwrap_or_default(),
        "currency": meta["currency"].as_str().unwrap_or("USD"),
        "price": price,
        "previousClose": previous,
        "changePercent": change,
        "line": line,
    }))
}

pub async fn stocks(tickers: &[String]) -> Result<Value, String> {
    let mut out = Vec::new();
    let mut errors = Vec::new();
    for ticker in tickers.iter().map(|t| t.trim().to_ascii_uppercase()).filter(|t| !t.is_empty()).take(MAX_TICKERS) {
        let url = format!("https://query1.finance.yahoo.com/v8/finance/chart/{}", urlencode(&ticker));
        match get_json(&url, &[("range", "1d".into()), ("interval", "5m".into())], Some(BROWSER_UA)).await {
            Ok(v) => match parse_quote(&v) {
                Some(q) => out.push(q),
                None => errors.push(format!("{ticker}: unknown symbol")),
            },
            Err(e) => errors.push(format!("{ticker}: {e}")),
        }
    }
    if out.is_empty() {
        return Err(errors.first().cloned().unwrap_or_else(|| "add a ticker, e.g. AAPL".into()));
    }
    Ok(json!({ "quotes": out }))
}

fn urlencode(text: &str) -> String {
    text.bytes()
        .map(|b| if b.is_ascii_alphanumeric() || b"-._^=".contains(&b) { (b as char).to_string() } else { format!("%{b:02X}") })
        .collect()
}

/// Rates change once a day: one answer is kept for six hours.
const RATES_TTL: Duration = Duration::from_secs(6 * 3600);
static RATES: Lazy<Mutex<Option<(Instant, Value)>>> = Lazy::new(|| Mutex::new(None));

pub async fn currency() -> Result<Value, String> {
    if let Some((at, value)) = RATES.lock().as_ref()
        && at.elapsed() < RATES_TTL
    {
        return Ok(value.clone());
    }
    let v = get_json("https://open.er-api.com/v6/latest/USD", &[], None).await?;
    if v["result"].as_str() != Some("success") || !v["rates"].is_object() {
        return Err("the exchange-rate service sent no rates".into());
    }
    let value = json!({ "base": "USD", "rates": v["rates"], "updated": v["time_last_update_unix"] });
    *RATES.lock() = Some((Instant::now(), value.clone()));
    Ok(value)
}

pub fn simulate_crypto() -> Value {
    let line = |base: f64, amp: f64| (0..96).map(|i| base + amp * ((i as f64) / 9.0).sin() + amp * 0.4 * ((i as f64) / 3.1).cos()).collect::<Vec<_>>();
    json!({ "pairs": [
        { "symbol": "BTCUSDT", "base": "BTC", "quote": "USDT", "price": 97_412.5, "changePercent": 2.41, "high": 98_100.0, "low": 94_870.0, "line": line(96_000.0, 900.0) },
        { "symbol": "ETHUSDT", "base": "ETH", "quote": "USDT", "price": 3_612.8, "changePercent": -1.12, "high": 3_701.0, "low": 3_580.0, "line": line(3_640.0, 40.0) },
        { "symbol": "SOLUSDT", "base": "SOL", "quote": "USDT", "price": 231.4, "changePercent": 4.86, "high": 233.0, "low": 219.0, "line": line(226.0, 4.0) },
    ]})
}

pub fn simulate_stocks() -> Value {
    let line = |base: f64, amp: f64| (0..78).map(|i| base + amp * ((i as f64) / 11.0).sin() + amp * 0.3 * ((i as f64) / 4.0).cos()).collect::<Vec<_>>();
    json!({ "quotes": [
        { "symbol": "AAPL", "name": "Apple Inc.", "currency": "USD", "price": 241.18, "previousClose": 238.02, "changePercent": 1.33, "line": line(239.0, 1.6) },
        { "symbol": "MSFT", "name": "Microsoft Corporation", "currency": "USD", "price": 452.6, "previousClose": 455.9, "changePercent": -0.72, "line": line(454.0, 2.2) },
        { "symbol": "NVDA", "name": "NVIDIA Corporation", "currency": "USD", "price": 141.9, "previousClose": 138.4, "changePercent": 2.53, "line": line(140.0, 1.4) },
    ]})
}

pub fn simulate_currency() -> Value {
    json!({ "base": "USD", "rates": { "USD": 1.0, "EUR": 0.948, "GBP": 0.786, "JPY": 150.2, "CHF": 0.882, "CAD": 1.402, "MAD": 9.97, "UZS": 12_850.0, "RUB": 99.4 }, "updated": 0 })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pairs_are_normalized_and_split() {
        assert_eq!(pair_symbol(" btc/usdt "), "BTCUSDT");
        assert_eq!(split_pair("BTCUSDT"), ("BTC".into(), "USDT".into()));
        assert_eq!(split_pair("ETHBTC"), ("ETH".into(), "BTC".into()));
        assert_eq!(split_pair("BTCFDUSD"), ("BTC".into(), "FDUSD".into()));
        assert_eq!(split_pair("XYZ"), ("XYZ".into(), String::new()));
    }

    #[test]
    fn yahoo_charts_parse_with_gaps() {
        let v = json!({ "chart": { "result": [{
            "meta": { "symbol": "AAPL", "shortName": "Apple Inc.", "currency": "USD", "regularMarketPrice": 110.0, "chartPreviousClose": 100.0 },
            "indicators": { "quote": [{ "close": [100.5, null, 104.0, 110.0] }] }
        }] } });
        let q = parse_quote(&v).unwrap();
        assert_eq!(q["symbol"], "AAPL");
        assert!((q["changePercent"].as_f64().unwrap() - 10.0).abs() < 1e-9);
        assert_eq!(q["line"].as_array().unwrap().len(), 3, "null closes are skipped");
        assert!(parse_quote(&json!({ "chart": { "result": null, "error": { "code": "Not Found" } } })).is_none());
    }

    #[test]
    fn tickers_are_url_safe() {
        assert_eq!(urlencode("^GSPC"), "^GSPC");
        assert_eq!(urlencode("BRK B"), "BRK%20B");
    }
}
