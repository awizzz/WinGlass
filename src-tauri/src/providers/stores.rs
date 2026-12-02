//! Revenue from stores the original never read: Shopify, Lemon Squeezy, Paddle and Gumroad. Each
//! fills the same 60 daily buckets as Stripe, so their tiles, the total and the chart all work
//! alike. Keys are read-only tokens kept with DPAPI.

use chrono::{DateTime, Utc};
use reqwest::header::{ACCEPT, LINK};
use serde_json::Value;

use super::api_poller::{Buckets, CLIENT, ZERO_DECIMAL, since_60d};

fn number(v: &Value) -> Option<f64> {
    match v {
        Value::Number(n) => n.as_f64(),
        Value::String(s) => s.parse().ok(),
        _ => None,
    }
}

fn date(v: &Value) -> Option<DateTime<Utc>> {
    DateTime::parse_from_rfc3339(v.as_str()?).ok().map(|d| d.with_timezone(&Utc))
}

async fn send(req: reqwest::RequestBuilder) -> Result<reqwest::Response, String> {
    let resp = req.send().await.map_err(|e| format!("network error: {e}"))?;
    match resp.status().as_u16() {
        401 | 403 => Err("the store refused the key".into()),
        code if !(200..300).contains(&code) => Err(format!("HTTP {code}")),
        _ => Ok(resp),
    }
}

/// `https://shop.myshopify.com/...; rel="next"` from a Link header.
pub fn next_link(header: &str) -> Option<String> {
    header.split(',').find(|part| part.contains("rel=\"next\"")).and_then(|part| {
        let start = part.find('<')? + 1;
        let end = part.find('>')?;
        Some(part[start..end].to_string())
    })
}

/// "mystore", "mystore.myshopify.com" or a full admin URL -> "mystore.myshopify.com".
pub fn shopify_host(input: &str) -> Option<String> {
    let host = input.trim().trim_start_matches("https://").trim_start_matches("http://").split('/').next()?.to_ascii_lowercase();
    if host.is_empty() || !host.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '.') {
        return None;
    }
    Some(if host.contains('.') { host } else { format!("{host}.myshopify.com") })
}

/// Net sales per order: what was paid after edits and refunds, without tax. Cancelled orders count
/// for nothing.
pub fn shopify_order(order: &Value) -> Option<(DateTime<Utc>, f64, String)> {
    if !order["cancelled_at"].is_null() {
        return None;
    }
    let at = date(&order["created_at"])?;
    let total = number(&order["current_total_price"]).or_else(|| number(&order["total_price"]))?;
    let tax = number(&order["current_total_tax"]).or_else(|| number(&order["total_tax"])).unwrap_or(0.0);
    Some((at, total - tax, order["currency"].as_str().unwrap_or("USD").to_string()))
}

pub async fn shopify(domain: &str, token: &str, goal: f64) -> Result<Value, String> {
    let host = shopify_host(domain).ok_or("set your shop's domain, e.g. mystore.myshopify.com")?;
    let mut url = format!(
        "https://{host}/admin/api/2026-10/orders.json?status=any&limit=250&created_at_min={}&fields=created_at,current_total_price,total_price,current_total_tax,total_tax,currency,cancelled_at",
        since_60d().to_rfc3339()
    );
    let mut buckets = Buckets::new();
    let mut currency: Option<String> = None;
    for _ in 0..40 {
        let resp = send(CLIENT.get(&url).header("X-Shopify-Access-Token", token)).await?;
        let next = resp.headers().get(LINK).and_then(|h| h.to_str().ok()).and_then(next_link);
        let page: Value = resp.json().await.map_err(|e| format!("invalid JSON: {e}"))?;
        for (at, amount, cur) in page["orders"].as_array().into_iter().flatten().filter_map(shopify_order) {
            if currency.get_or_insert_with(|| cur.clone()) == &cur {
                buckets.add(at, amount);
            }
        }
        match next {
            Some(n) => url = n,
            None => break,
        }
    }
    Ok(buckets.into_value("Shopify", currency.as_deref().unwrap_or("usd"), None, goal))
}

/// Revenue after tax and refunds, in dollars (Lemon Squeezy reports USD cents beside the store currency).
pub fn lemon_order(order: &Value) -> Option<(DateTime<Utc>, f64)> {
    let a = &order["attributes"];
    if a["status"].as_str() == Some("failed") || a["status"].as_str() == Some("pending") {
        return None;
    }
    let at = date(&a["created_at"])?;
    let total = number(&a["total_usd"])?;
    let tax = number(&a["tax_usd"]).unwrap_or(0.0);
    let refunded = number(&a["refunded_amount_usd"]).unwrap_or(if a["refunded"].as_bool() == Some(true) { total } else { 0.0 });
    Some((at, (total - tax - refunded).max(0.0) / 100.0))
}

pub async fn lemon_squeezy(key: &str, goal: f64) -> Result<Value, String> {
    let since = since_60d();
    let mut url = "https://api.lemonsqueezy.com/v1/orders?page[size]=100&sort=-created_at".to_string();
    let mut buckets = Buckets::new();
    'pages: for _ in 0..40 {
        let page: Value = send(CLIENT.get(&url).bearer_auth(key).header(ACCEPT, "application/vnd.api+json")).await?.json().await.map_err(|e| format!("invalid JSON: {e}"))?;
        for order in page["data"].as_array().into_iter().flatten() {
            let Some((at, amount)) = lemon_order(order) else { continue };
            // Newest first: past the 60-day window, every later page is older still.
            if at < since {
                break 'pages;
            }
            buckets.add(at, amount);
        }
        match page["links"]["next"].as_str() {
            Some(next) => url = next.to_string(),
            None => break,
        }
    }
    Ok(buckets.into_value("Lemon Squeezy", "usd", None, goal))
}

/// What Paddle pays out for one transaction (`payout_totals.earnings`, minor units), in its payout currency.
pub fn paddle_transaction(tx: &Value) -> Option<(DateTime<Utc>, f64, String)> {
    let at = date(&tx["billed_at"]).or_else(|| date(&tx["created_at"]))?;
    let payout = &tx["details"]["payout_totals"];
    let (minor, currency) = match number(&payout["earnings"]) {
        Some(e) => (e, payout["currency_code"].as_str()),
        None => (number(&tx["details"]["totals"]["earnings"]).or_else(|| number(&tx["details"]["totals"]["grand_total"]))?, tx["currency_code"].as_str()),
    };
    let currency = currency.unwrap_or("USD").to_string();
    let divisor = if ZERO_DECIMAL.contains(&currency.to_ascii_lowercase().as_str()) { 1.0 } else { 100.0 };
    Some((at, minor / divisor, currency))
}

pub async fn paddle(key: &str, goal: f64) -> Result<Value, String> {
    let mut url = format!(
        "https://api.paddle.com/transactions?status=completed,paid&per_page=200&order_by=created_at[DESC]&created_at[GTE]={}",
        since_60d().format("%Y-%m-%dT%H:%M:%SZ")
    );
    let mut buckets = Buckets::new();
    let mut currency: Option<String> = None;
    for _ in 0..40 {
        let page: Value = send(CLIENT.get(&url).bearer_auth(key)).await?.json().await.map_err(|e| format!("invalid JSON: {e}"))?;
        for (at, amount, cur) in page["data"].as_array().into_iter().flatten().filter_map(paddle_transaction) {
            if currency.get_or_insert_with(|| cur.clone()) == &cur {
                buckets.add(at, amount);
            }
        }
        let pagination = &page["meta"]["pagination"];
        match (pagination["has_more"].as_bool(), pagination["next"].as_str()) {
            (Some(true), Some(next)) => url = next.to_string(),
            _ => break,
        }
    }
    Ok(buckets.into_value("Paddle", currency.as_deref().unwrap_or("usd"), None, goal))
}

/// What the seller kept from one Gumroad sale: price minus Gumroad's fee, nothing once refunded.
pub fn gumroad_sale(sale: &Value) -> Option<(DateTime<Utc>, f64)> {
    if sale["refunded"].as_bool() == Some(true) || sale["chargedback"].as_bool() == Some(true) {
        return None;
    }
    let at = date(&sale["created_at"])?;
    let price = number(&sale["price"])?;
    let fee = number(&sale["gumroad_fee"]).unwrap_or(0.0);
    Some((at, (price - fee) / 100.0))
}

pub async fn gumroad(token: &str, goal: f64) -> Result<Value, String> {
    let after = since_60d().format("%Y-%m-%d").to_string();
    let mut buckets = Buckets::new();
    let mut page_key: Option<String> = None;
    for _ in 0..40 {
        let mut query = vec![("after", after.clone())];
        if let Some(k) = &page_key {
            query.push(("page_key", k.clone()));
        }
        let page: Value = send(CLIENT.get("https://api.gumroad.com/v2/sales").bearer_auth(token).query(&query)).await?.json().await.map_err(|e| format!("invalid JSON: {e}"))?;
        if page["success"].as_bool() == Some(false) {
            return Err(page["message"].as_str().unwrap_or("Gumroad refused the request").to_string());
        }
        for (at, amount) in page["sales"].as_array().into_iter().flatten().filter_map(gumroad_sale) {
            buckets.add(at, amount);
        }
        page_key = page["next_page_key"].as_str().map(str::to_string);
        if page_key.is_none() {
            break;
        }
    }
    Ok(buckets.into_value("Gumroad", "usd", None, goal))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn shopify_hosts_and_links() {
        assert_eq!(shopify_host("mystore").as_deref(), Some("mystore.myshopify.com"));
        assert_eq!(shopify_host("https://MyStore.myshopify.com/admin").as_deref(), Some("mystore.myshopify.com"));
        assert_eq!(shopify_host("evil.com\"@x"), None);
        let link = r#"<https://a.myshopify.com/admin/api/2026-10/orders.json?page_info=p1>; rel="previous", <https://a.myshopify.com/admin/api/2026-10/orders.json?page_info=p2>; rel="next""#;
        assert_eq!(next_link(link).as_deref(), Some("https://a.myshopify.com/admin/api/2026-10/orders.json?page_info=p2"));
        assert_eq!(next_link(r#"<https://x>; rel="previous""#), None);
    }

    #[test]
    fn order_amounts_drop_tax_refunds_and_fees() {
        let (_, net, cur) = shopify_order(&json!({ "created_at": "2026-11-30T10:00:00+01:00", "current_total_price": "120.00", "current_total_tax": "20.00", "currency": "EUR", "cancelled_at": null })).unwrap();
        assert_eq!((net, cur.as_str()), (100.0, "EUR"));
        assert!(shopify_order(&json!({ "created_at": "2026-11-30T10:00:00Z", "total_price": "5", "cancelled_at": "2026-11-30T11:00:00Z" })).is_none());

        let lemon = json!({ "attributes": { "status": "partial_refund", "created_at": "2026-11-30T10:00:00.000000Z", "total_usd": 5000, "tax_usd": 1000, "refunded_amount_usd": 1000 } });
        assert_eq!(lemon_order(&lemon).unwrap().1, 30.0);

        let paddle = json!({ "billed_at": "2026-11-30T10:00:00Z", "currency_code": "EUR", "details": { "payout_totals": { "earnings": "4512", "currency_code": "USD" } } });
        let (_, earned, cur) = paddle_transaction(&paddle).unwrap();
        assert_eq!((earned, cur.as_str()), (45.12, "USD"));

        assert_eq!(gumroad_sale(&json!({ "created_at": "2026-11-30T10:00:00Z", "price": 1000, "gumroad_fee": 130 })).unwrap().1, 8.7);
        assert!(gumroad_sale(&json!({ "created_at": "2026-11-30T10:00:00Z", "price": 1000, "refunded": true })).is_none());
    }
}
