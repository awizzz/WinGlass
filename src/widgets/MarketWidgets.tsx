// Markets and money: Crypto (Binance pairs), Stock Chart and Stock Watchlist (Yahoo Finance),
// Currency (convert at today's rates), revenue from Shopify, Lemon Squeezy, Paddle and Gumroad,
// the total of every connected store against the monthly goal, and a 14-day revenue chart.

import { ArrowLeftRight, Bitcoin, CandlestickChart, Coins, LineChart } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { BrandGlyph, Popover, ProviderState, Ring, Sparkline, WidgetCard } from "../components/ui";
import { getLocale, useI18n } from "../i18n";
import { formatMoney } from "../lib/format";
import { ipc } from "../lib/ipc";
import { useHub } from "../engine/DataHub";
import { useLocalState, usePreview, useProvider, useSettings } from "../lib/hooks";
import type { CryptoData, CurrencyData, ProviderId, RevenueData, StocksData, WidgetProps } from "../types/winglass";
import { RevenueWidget } from "./RevenueWidgets";
import { SAMPLE_PROVIDER_DATA } from "./samples";

/** Keyless market data is only fetched while its tile is on the dock: ask once right after it lands. */
function useOnDemand<T>(id: ProviderId) {
  const view = useProvider<T>(id);
  const preview = usePreview();
  const asked = useRef(false);
  useEffect(() => {
    if (preview || asked.current || view.status !== "unconfigured") return;
    asked.current = true;
    // Give the dock a moment to save the layout that now holds this tile.
    const timer = window.setTimeout(() => void ipc.refreshProvider(id).catch(() => undefined), 1500);
    return () => window.clearTimeout(timer);
  }, [id, preview, view.status]);
  return view;
}

function Change({ value, small = false }: { value: number; small?: boolean }) {
  const up = value >= 0;
  const text = new Intl.NumberFormat(getLocale(), { style: "percent", minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: "always" }).format(value / 100);
  return (
    <span className="tabular-nums font-semibold" style={{ color: up ? "var(--lb-green)" : "var(--lb-red)", fontSize: small ? "var(--lb-small)" : undefined }}>
      {text.replace("-", "−")}
    </span>
  );
}

/** Prices move a few percent a day: draw the line between its own low and high, not from zero. */
function relative(line: number[]): number[] {
  const low = Math.min(...line);
  return line.map((v) => v - low);
}

/** Prices keep the digits that matter: 97 412, 3 612,8, 0,000 012 34. */
function formatPrice(value: number, currency?: string): string {
  const digits = value >= 1000 ? 0 : value >= 1 ? 2 : Math.min(8, 2 - Math.floor(Math.log10(Math.abs(value) || 1)) + 2);
  const options: Intl.NumberFormatOptions = { maximumFractionDigits: digits, minimumFractionDigits: value >= 1000 ? 0 : Math.min(digits, 2) };
  if (currency && /^[A-Z]{3}$/.test(currency)) {
    try {
      return new Intl.NumberFormat(getLocale(), { ...options, style: "currency", currency, currencyDisplay: "narrowSymbol" }).format(value);
    } catch {
      // Unknown currency code: plain number below.
    }
  }
  return new Intl.NumberFormat(getLocale(), options).format(value);
}

const MarketGlyph = ({ icon: Icon, bg }: { icon: typeof Coins; bg: string }) => (
  <div className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-[7px]" style={{ background: bg }}>
    <Icon size={13} color="#fff" />
  </div>
);

// ---------------------------------------------------------------- crypto

export function CryptoWidget({ span }: WidgetProps) {
  const { t } = useI18n();
  const view = useOnDemand<CryptoData>("crypto");
  const glyph = <MarketGlyph icon={Bitcoin} bg="#F0B90B" />;
  if (!view.data) return <ProviderState span={span} providerId="crypto" glyph={glyph} name={t("widget.crypto.name")} status={view.status} error={view.error} tab="integrations" />;
  const pairs = view.data.pairs;
  const title = view.error ?? pairs.map((p) => `${p.base}/${p.quote} ${formatPrice(p.price)} (${p.changePercent >= 0 ? "+" : ""}${p.changePercent.toFixed(2)} %)`).join(" · ");
  if (span === "3x1" && pairs.length > 1) {
    return (
      <WidgetCard span={span} title={title} className="justify-around gap-2">
        {pairs.slice(0, 3).map((p) => (
          <div key={p.symbol} className="min-w-0 leading-tight">
            <div className="truncate" style={{ fontSize: "var(--lb-small)" }}>
              <span className="font-semibold">{p.base}</span> <Change value={p.changePercent} small />
            </div>
            <div className="truncate tabular-nums lb-muted" style={{ fontSize: "var(--lb-small)" }}>{formatPrice(p.price)}</div>
          </div>
        ))}
      </WidgetCard>
    );
  }
  const p = pairs[0];
  return (
    <WidgetCard span={span} title={title}>
      <div className="flex w-full min-w-0 items-center gap-2">
        {span !== "1x1" && glyph}
        <div className="min-w-0 leading-tight">
          <div className="truncate font-semibold tabular-nums">{formatPrice(p.price)}</div>
          <div className="truncate" style={{ fontSize: "var(--lb-small)" }}>
            <span className="lb-muted">{p.base} </span>
            <Change value={p.changePercent} small />
          </div>
        </div>
        {span !== "1x1" && (
          <div className="ml-auto shrink-0">
            <Sparkline values={relative(p.line)} width={span === "3x1" ? 150 : 64} height={24} color={p.changePercent >= 0 ? "var(--lb-green)" : "var(--lb-red)"} />
          </div>
        )}
      </div>
    </WidgetCard>
  );
}

// ---------------------------------------------------------------- stocks

export function StockChartWidget({ span, instance, preview }: WidgetProps) {
  const { t } = useI18n();
  const view = useOnDemand<StocksData>("stocks");
  const [symbol, setSymbol] = useLocalState<string | null>(`winglass.stock.${instance.instanceId}`, null);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);
  const glyph = <MarketGlyph icon={CandlestickChart} bg="#1F6FEB" />;
  if (!view.data) return <ProviderState span={span} providerId="stocks" glyph={glyph} name={t("widget.stock-chart.name")} status={view.status} error={view.error} tab="integrations" />;
  const quotes = view.data.quotes;
  const q = quotes.find((x) => x.symbol === symbol) ?? quotes[0];
  const color = q.changePercent >= 0 ? "var(--lb-green)" : "var(--lb-red)";
  return (
    <>
      <WidgetCard span={span} cardRef={ref} title={view.error ?? `${q.name || q.symbol} · ${formatPrice(q.price, q.currency)}`} onClick={preview || quotes.length < 2 ? undefined : () => setOpen((o) => !o)} className={preview ? "" : "cursor-pointer"}>
        <div className="flex w-full min-w-0 items-center gap-2">
          <div className="min-w-0 leading-tight">
            <div className="truncate font-semibold">{q.symbol}</div>
            <div className="truncate" style={{ fontSize: "var(--lb-small)" }}>
              {span !== "1x1" && <span className="tabular-nums lb-muted">{formatPrice(q.price, q.currency)} </span>}
              <Change value={q.changePercent} small />
            </div>
          </div>
          {span !== "1x1" && (
            <div className="ml-auto shrink-0">
              <Sparkline values={relative(q.line)} width={span === "3x1" ? 170 : 74} height={26} color={color} />
            </div>
          )}
        </div>
      </WidgetCard>
      <Popover anchor={ref} open={open} onClose={() => setOpen(false)} width={240}>
        <div className="flex flex-col">
          {quotes.map((x) => (
            <button
              key={x.symbol}
              className="flex items-baseline gap-2 rounded-md border-none bg-transparent px-2 py-1.5 text-left hover:bg-[var(--lb-card)]"
              style={{ background: x.symbol === q.symbol ? "var(--lb-card)" : undefined }}
              onClick={() => {
                setSymbol(x.symbol);
                setOpen(false);
              }}
            >
              <span className="font-semibold">{x.symbol}</span>
              <span className="min-w-0 flex-1 truncate lb-muted" style={{ fontSize: "var(--lb-small)" }}>{x.name}</span>
              <Change value={x.changePercent} small />
            </button>
          ))}
        </div>
      </Popover>
    </>
  );
}

export function StockWatchlistWidget({ span }: WidgetProps) {
  const { t } = useI18n();
  const view = useOnDemand<StocksData>("stocks");
  const glyph = <MarketGlyph icon={LineChart} bg="#1F6FEB" />;
  if (!view.data) return <ProviderState span={span} providerId="stocks" glyph={glyph} name={t("widget.stock-watchlist.name")} status={view.status} error={view.error} tab="integrations" />;
  const shown = view.data.quotes.slice(0, span === "3x1" ? 3 : 2);
  return (
    <WidgetCard span={span} title={view.error ?? view.data.quotes.map((q) => `${q.symbol} ${formatPrice(q.price, q.currency)}`).join(" · ")} className="justify-around gap-2">
      {shown.map((q, i) => (
        <div key={q.symbol} className={`min-w-0 leading-tight ${i > 0 ? "border-0 border-l border-solid pl-2" : ""}`} style={{ borderColor: "rgb(255 255 255 / 0.12)" }}>
          <div className="truncate" style={{ fontSize: "var(--lb-small)" }}>
            <span className="font-semibold">{q.symbol}</span> <Change value={q.changePercent} small />
          </div>
          <div className="truncate tabular-nums lb-muted" style={{ fontSize: "var(--lb-small)" }}>{formatPrice(q.price, q.currency)}</div>
        </div>
      ))}
    </WidgetCard>
  );
}

// ---------------------------------------------------------------- currency

function currencyName(code: string): string {
  try {
    return new Intl.DisplayNames([getLocale()], { type: "currency" }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** `amount` of `from` in `to`, through the USD base every rate is quoted against. */
export function convert(amount: number, from: string, to: string, rates: Record<string, number>): number | null {
  const a = rates[from];
  const b = rates[to];
  return a && b ? (amount / a) * b : null;
}

export function CurrencyWidget({ span, instance, preview }: WidgetProps) {
  const { t } = useI18n();
  const view = useOnDemand<CurrencyData>("currency");
  const [pair, setPair] = useLocalState(`winglass.currency.${instance.instanceId}`, { from: "EUR", to: "USD", amount: 1 });
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const ref = useRef<HTMLDivElement | null>(null);
  const codes = useMemo(() => Object.keys(view.data?.rates ?? {}).sort(), [view.data]);
  const glyph = <MarketGlyph icon={Coins} bg="#2F9E6D" />;
  if (!view.data) return <ProviderState span={span} providerId="currency" glyph={glyph} name={t("widget.currency.name")} status={view.status} error={view.error} tab="integrations" />;
  const rates = view.data.rates;
  const result = convert(pair.amount, pair.from, pair.to, rates);
  const shown = result === null ? "—" : formatPrice(result, pair.to);
  const filtered = (q: string) => {
    const needle = q.trim().toLowerCase();
    return needle ? codes.filter((c) => c.toLowerCase().includes(needle) || currencyName(c).toLowerCase().includes(needle)) : codes;
  };
  const select = (side: "from" | "to") => (
    <select
      className="lb-focus min-w-0 flex-1 rounded-md border-none px-1.5 py-1 outline-none"
      style={{ background: "var(--lb-card)", colorScheme: "dark" }}
      value={pair[side]}
      onChange={(e) => setPair({ ...pair, [side]: e.target.value })}
    >
      {filtered(query).concat(filtered(query).includes(pair[side]) ? [] : [pair[side]]).map((c) => (
        <option key={c} value={c}>{c} · {currencyName(c)}</option>
      ))}
    </select>
  );
  return (
    <>
      <WidgetCard span={span} cardRef={ref} title={`${formatPrice(pair.amount, pair.from)} = ${shown}`} onClick={preview ? undefined : () => setOpen((o) => !o)} className={preview ? "" : "cursor-pointer"}>
        <div className="flex w-full min-w-0 items-center gap-2 leading-tight">
          {span !== "1x1" && glyph}
          <div className="min-w-0">
            <div className="truncate font-semibold tabular-nums">{shown}</div>
            <div className="truncate lb-muted tabular-nums" style={{ fontSize: "var(--lb-small)" }}>{span === "1x1" ? pair.from : formatPrice(pair.amount, pair.from)}</div>
          </div>
        </div>
      </WidgetCard>
      <Popover anchor={ref} open={open} onClose={() => setOpen(false)} width={300}>
        <div className="flex flex-col gap-2" style={{ fontSize: "var(--lb-small)" }}>
          <input
            type="number"
            min={0}
            step="any"
            autoFocus
            value={pair.amount}
            onChange={(e) => setPair({ ...pair, amount: Math.max(0, Number(e.target.value) || 0) })}
            className="lb-focus rounded-lg border-none px-2 py-1.5 text-right font-semibold tabular-nums outline-none"
            style={{ background: "var(--lb-card)", fontSize: "var(--lb-large)" }}
          />
          <input className="lb-focus rounded-lg border-none px-2 py-1 outline-none" style={{ background: "var(--lb-card)" }} placeholder={t("currency.find")} value={query} onChange={(e) => setQuery(e.target.value)} />
          <div className="flex items-center gap-1.5">
            {select("from")}
            <button className="lb-icon-btn h-7 w-7 shrink-0" aria-label={t("currency.swap")} title={t("currency.swap")} onClick={() => setPair({ ...pair, from: pair.to, to: pair.from })}>
              <ArrowLeftRight size={13} />
            </button>
            {select("to")}
          </div>
          <div className="pt-1 text-center font-semibold tabular-nums" style={{ fontSize: "var(--lb-large)" }}>{shown}</div>
          {view.data.updated > 0 && (
            <div className="text-center lb-muted">{t("currency.updated", { date: new Date(view.data.updated * 1000).toLocaleDateString(getLocale(), { day: "numeric", month: "short" }) })}</div>
          )}
        </div>
      </Popover>
    </>
  );
}

// ---------------------------------------------------------------- stores

export const ShopifyWidget = (p: WidgetProps) => <RevenueWidget {...p} providerId="shopify" name="Shopify" />;
export const LemonSqueezyWidget = (p: WidgetProps) => <RevenueWidget {...p} providerId="lemonsqueezy" name="Lemon Squeezy" />;
export const PaddleWidget = (p: WidgetProps) => <RevenueWidget {...p} providerId="paddle" name="Paddle" />;
export const GumroadWidget = (p: WidgetProps) => <RevenueWidget {...p} providerId="gumroad" name="Gumroad" />;

/** Every store, not DataFast: its revenue is attribution of the same sales, not more money. */
const STORES: Array<{ id: ProviderId; name: string }> = [
  { id: "stripe", name: "Stripe" },
  { id: "polar", name: "Polar" },
  { id: "dodo", name: "Dodo" },
  { id: "shopify", name: "Shopify" },
  { id: "lemonsqueezy", name: "Lemon Squeezy" },
  { id: "paddle", name: "Paddle" },
  { id: "gumroad", name: "Gumroad" },
];

interface Combined {
  currency: string;
  total: number;
  daily: number[];
  sources: string[];
  goal: number;
}

/** Every connected store summed in the first store's currency (converted when today's rates are known). */
function useCombined(only?: ProviderId): Combined | null {
  const providers = useHub((s) => s.providers);
  const preview = usePreview();
  const settings = useSettings();
  const rates = (providers.currency?.data as CurrencyData | null | undefined)?.rates;
  return useMemo(() => {
    // The widget picker shows sample stores; the dock only ever sums what is really connected.
    const dataOf = (id: ProviderId) => (preview ? SAMPLE_PROVIDER_DATA[id] : providers[id]?.data) as RevenueData | null | undefined;
    const connected = STORES.filter((s) => (!only || s.id === only) && dataOf(s.id)).map((s) => ({ ...s, data: dataOf(s.id)! }));
    if (connected.length === 0) return null;
    const currency = connected[0].data.currency.toUpperCase();
    const daily = new Array(30).fill(0) as number[];
    let total = 0;
    const sources: string[] = [];
    for (const s of connected) {
      const from = s.data.currency.toUpperCase();
      const factor = from === currency ? 1 : rates ? convert(1, from, currency, rates) : null;
      if (factor === null) continue;
      total += s.data.total30d * factor;
      s.data.daily.slice(-30).forEach((v, i) => (daily[i + 30 - Math.min(30, s.data.daily.length)] += v * factor));
      sources.push(s.name);
    }
    return { currency, total, daily, sources, goal: settings?.providers.revenueGoal ?? connected[0].data.goal };
  }, [providers, rates, only, preview, settings]);
}

export function TotalRevenueWidget({ span }: WidgetProps) {
  const { t } = useI18n();
  const combined = useCombined();
  useOnDemand<CurrencyData>("currency");
  const glyph = <MarketGlyph icon={Coins} bg="var(--lb-accent)" />;
  if (!combined) return <ProviderState span={span} providerId="stripe" glyph={glyph} name={t("widget.total-revenue.name")} status="unconfigured" error={t("revenue.connectAny")} />;
  const { currency, total, sources, goal } = combined;
  // Pace: this month so far, projected to its last day, against the monthly goal.
  const now = new Date();
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const monthSoFar = combined.daily.slice(-now.getDate()).reduce((a, b) => a + b, 0);
  const projected = (monthSoFar / now.getDate()) * daysInMonth;
  const pace = goal > 0 ? (projected / goal) * 100 : 0;
  return (
    <WidgetCard span={span} title={`${sources.join(" + ")} · ${t("revenue.projected", { amount: formatMoney(projected, currency, true) })}`}>
      <div className="flex w-full min-w-0 items-center gap-2.5">
        {span !== "1x1" && glyph}
        <div className="min-w-0 flex-1 leading-tight">
          <div className="whitespace-nowrap font-semibold tabular-nums" style={{ fontSize: "var(--lb-large)" }}>{formatMoney(total, currency, true)}</div>
          <div className="truncate lb-muted" style={{ fontSize: "var(--lb-small)" }}>{span === "1x1" ? t("revenue.days30") : t("revenue.total30")}</div>
        </div>
        {span !== "1x1" && goal > 0 && (
          <div className="ml-auto flex min-w-0 max-w-[48%] items-center gap-1.5">
            <Ring value={Math.min(100, pace)} size={28} stroke={3.5} color={pace >= 100 ? "var(--lb-green)" : "var(--lb-accent)"} />
            {span === "3x1" && (
              <div className="min-w-0 leading-tight" style={{ fontSize: "var(--lb-small)" }}>
                <div className="truncate tabular-nums">{t("revenue.pace", { percent: Math.round(pace) })}</div>
                <div className="tabular-nums lb-muted">{t("revenue.of", { current: formatMoney(projected, currency, true), goal: formatMoney(goal, currency, true) })}</div>
              </div>
            )}
          </div>
        )}
      </div>
    </WidgetCard>
  );
}

export function RevenueChartWidget({ span, instance, preview }: WidgetProps) {
  const { t } = useI18n();
  const [source, setSource] = useLocalState<ProviderId | "all">(`winglass.revenueChart.${instance.instanceId}`, "all");
  const combined = useCombined(source === "all" ? undefined : source);
  const providers = useHub((s) => s.providers);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);
  const glyph = source === "all" ? <MarketGlyph icon={LineChart} bg="var(--lb-accent)" /> : <BrandGlyph id={source} size={22} />;
  if (!combined) return <ProviderState span={span} providerId={source === "all" ? "stripe" : source} glyph={glyph} name={t("widget.revenue-chart.name")} status="unconfigured" error={t("revenue.connectAny")} />;
  const last14 = combined.daily.slice(-14);
  const thisWeek = last14.slice(-7).reduce((a, b) => a + b, 0);
  const lastWeek = last14.slice(0, 7).reduce((a, b) => a + b, 0);
  const change = lastWeek > 0 ? ((thisWeek - lastWeek) / lastWeek) * 100 : 0;
  const label = source === "all" ? t("revenue.allStores") : STORES.find((s) => s.id === source)?.name ?? source;
  const available = STORES.filter((s) => providers[s.id]?.data);
  return (
    <>
      <WidgetCard span={span} cardRef={ref} title={`${label} · ${t("revenue.thisWeek")}`} onClick={preview ? undefined : () => setOpen((o) => !o)} className={preview ? "" : "cursor-pointer"}>
        <div className="flex w-full min-w-0 items-center gap-2">
          {glyph}
          <div className="min-w-0 leading-tight">
            <div className="truncate font-semibold tabular-nums">{formatMoney(thisWeek, combined.currency, true)}</div>
            <div className="truncate" style={{ fontSize: "var(--lb-small)" }}>
              <span className="lb-muted">{span === "3x1" ? `${label} · ` : ""}{t("revenue.week")} </span>
              <Change value={change} small />
            </div>
          </div>
          <div className="ml-auto shrink-0">
            <Sparkline values={last14} width={span === "3x1" ? 170 : 62} height={28} color={change >= 0 ? "var(--lb-green)" : "var(--lb-red)"} />
          </div>
        </div>
      </WidgetCard>
      <Popover anchor={ref} open={open} onClose={() => setOpen(false)} width={220}>
        <div className="flex flex-col">
          {[{ id: "all" as const, name: t("revenue.allStores") }, ...available].map((s) => (
            <button
              key={s.id}
              className="rounded-md border-none bg-transparent px-2 py-1.5 text-left hover:bg-[var(--lb-card)]"
              style={{ background: s.id === source ? "var(--lb-card)" : undefined }}
              onClick={() => {
                setSource(s.id);
                setOpen(false);
              }}
            >
              {s.name}
            </button>
          ))}
        </div>
      </Popover>
    </>
  );
}
