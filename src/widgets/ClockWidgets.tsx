// Clocks and time, each drawn as the object it imitates: a split-flap clock, a seven-segment LED
// display, a minimal analog face, a tear-off calendar page, a big date, one more city, "Today"
// (date, time and weather), this week as a strip, clock + date + weather as colour blocks, day /
// month / year progress, and a countdown timer with saved lengths.

import { Pause, Play, Plus, RotateCcw, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Popover, ProgressBar, WidgetCard } from "../components/ui";
import { getLocale, useI18n } from "../i18n";
import { clamp, firstDayOfWeek, formatClock, formatPercent, formatTime, formatWeekdayShort, weekdayInitials } from "../lib/format";
import { ipc } from "../lib/ipc";
import { useLocalState, useNow, useProvider } from "../lib/hooks";
import type { WeatherData, WidgetProps } from "../types/winglass";
import { weatherIcon } from "./WeatherWidget";

const DAY_MS = 86_400_000;

/** "16", "04" in 24 h (fr) or "4", "04" in 12 h (en), from the same formatter as every other clock. */
function hourMinute(date: Date, timeZone?: string): [string, string] {
  const [h = "", m = ""] = formatTime(date, timeZone).replace(/\s?[AP]M$/i, "").split(":");
  return [h.trim(), m.trim()];
}

function capitalize(text: string): string {
  return text.charAt(0).toLocaleUpperCase(getLocale()) + text.slice(1);
}

/** ISO 8601 week number. */
function isoWeek(date: Date): number {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = Date.UTC(d.getUTCFullYear(), 0, 1);
  return Math.ceil(((d.getTime() - yearStart) / DAY_MS + 1) / 7);
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

// ---------------------------------------------------------------- flip clock

/** One split-flap card. When the digit changes, the old top half folds down over the new one. */
function FlipDigit({ value, height }: { value: string; height: number }) {
  const [shown, setShown] = useState(value);
  const [previous, setPrevious] = useState<string | null>(null);
  useEffect(() => {
    if (value === shown) return;
    setPrevious(shown);
    setShown(value);
  }, [value, shown]);
  useEffect(() => {
    if (previous === null) return;
    const done = window.setTimeout(() => setPrevious(null), 600);
    return () => window.clearTimeout(done);
  }, [previous]);
  const style = { height, width: Math.round(height * 0.66), fontSize: Math.round(height * 0.74) };
  return (
    <span className="wg-flip" style={style}>
      <span className="wg-flip-half wg-flip-top"><span>{shown}</span></span>
      {/* Until the new bottom half has unfolded, the old digit's bottom stays visible. */}
      <span className="wg-flip-half wg-flip-bottom"><span>{previous ?? shown}</span></span>
      {previous !== null && (
        <>
          <span key={`fold-${previous}${shown}`} className="wg-flip-half wg-flip-top wg-flip-fold"><span>{previous}</span></span>
          <span key={`unfold-${previous}${shown}`} className="wg-flip-half wg-flip-bottom wg-flip-unfold"><span>{shown}</span></span>
        </>
      )}
    </span>
  );
}

export function FlipClockWidget({ span }: WidgetProps) {
  const now = new Date(useNow(1000));
  const [h, m] = hourMinute(now);
  const digits = [...h.padStart(2, "0"), ...m];
  return (
    <WidgetCard span={span} title={now.toLocaleString(getLocale())}>
      <div className="flex h-full w-full items-center gap-2">
        <div className="flex h-full items-center gap-[3px]">
          {digits.map((d, i) => (
            <span key={i} className="flex items-center gap-[3px]">
              {i === 2 && <span className="wg-flip-colon" />}
              <FlipDigit value={d} height={span === "1x1" ? 26 : 30} />
            </span>
          ))}
        </div>
        {span !== "1x1" && (
          <div className="min-w-0 leading-tight">
            <div className="truncate font-semibold" style={{ fontSize: "var(--lb-small)" }}>{capitalize(now.toLocaleDateString(getLocale(), { weekday: "long" }))}</div>
            <div className="truncate lb-muted" style={{ fontSize: "var(--lb-small)" }}>{now.toLocaleDateString(getLocale(), { day: "numeric", month: "long" })}</div>
          </div>
        )}
      </div>
    </WidgetCard>
  );
}

// ---------------------------------------------------------------- seven-segment clock

const SEGMENTS: Record<string, string> = {
  "0": "abcdef", "1": "bc", "2": "abdeg", "3": "abcdg", "4": "bcfg", "5": "acdfg", "6": "acdefg", "7": "abc", "8": "abcdefg", "9": "abcdfg", " ": "",
};

/** Hexagonal LED bar between two points (horizontal or vertical), `t` thick. */
function bar(x1: number, y1: number, x2: number, y2: number, t: number): string {
  const k = t / 2;
  return x1 === x2
    ? `${x1},${y1} ${x1 + k},${y1 + k} ${x2 + k},${y2 - k} ${x2},${y2} ${x2 - k},${y2 - k} ${x1 - k},${y1 + k}`
    : `${x1},${y1} ${x1 + k},${y1 - k} ${x2 - k},${y2 - k} ${x2},${y2} ${x2 - k},${y2 + k} ${x1 + k},${y1 + k}`;
}

const W = 12;
const H = 22;
const T = 2.7;
const G = 0.6;
const GEOMETRY: Record<string, string> = {
  a: bar(T / 2 + G, T / 2, W - T / 2 - G, T / 2, T),
  b: bar(W - T / 2, T / 2 + G, W - T / 2, H / 2 - G, T),
  c: bar(W - T / 2, H / 2 + G, W - T / 2, H - T / 2 - G, T),
  d: bar(T / 2 + G, H - T / 2, W - T / 2 - G, H - T / 2, T),
  e: bar(T / 2, H / 2 + G, T / 2, H - T / 2 - G, T),
  f: bar(T / 2, T / 2 + G, T / 2, H / 2 - G, T),
  g: bar(T / 2 + G, H / 2, W - T / 2 - G, H / 2, T),
};

const LED = "oklch(80% 0.16 68)";

function SegmentDigit({ char, x }: { char: string; x: number }) {
  const lit = SEGMENTS[char] ?? "";
  return (
    <g transform={`translate(${x} 0) skewX(-7)`}>
      {Object.entries(GEOMETRY).map(([name, points]) => (
        <polygon key={name} points={points} fill={LED} opacity={lit.includes(name) ? 1 : 0.1} />
      ))}
    </g>
  );
}

function SegmentDisplay({ text, height, blink }: { text: string; height: number; blink: boolean }) {
  const step = W + 3.5;
  let x = 1.5;
  const parts: ReactNode[] = [];
  for (const [i, ch] of [...text].entries()) {
    if (ch === ":") {
      parts.push(
        <g key={i} opacity={blink ? 1 : 0.15}>
          <circle cx={x + 1.6} cy={H * 0.32} r={1.4} fill={LED} />
          <circle cx={x + 0.6} cy={H * 0.7} r={1.4} fill={LED} />
        </g>,
      );
      x += 5;
    } else {
      parts.push(<SegmentDigit key={i} char={ch} x={x} />);
      x += step;
    }
  }
  return (
    <svg height={height} viewBox={`0 0 ${x} ${H}`} style={{ filter: `drop-shadow(0 0 3px ${LED})` }} aria-hidden>
      {parts}
    </svg>
  );
}

export function SegmentClockWidget({ span }: WidgetProps) {
  const now = new Date(useNow(1000));
  const [h, m] = hourMinute(now);
  const seconds = String(now.getSeconds()).padStart(2, "0");
  const text = `${h.padStart(2, " ")}:${m}${span === "3x1" ? `:${seconds}` : ""}`;
  const date = now.toLocaleDateString(getLocale(), span === "1x1" ? { weekday: "short", day: "numeric" } : { weekday: "long", day: "numeric", month: "long" });
  return (
    <WidgetCard span={span} title={now.toLocaleString(getLocale())} padded={false} className="p-1">
      <div className="flex h-full w-full flex-col items-center justify-center rounded-[9px] leading-none" style={{ background: "#121110" }} aria-label={formatTime(now)}>
        <span className="uppercase tracking-[0.08em]" style={{ color: LED, opacity: 0.75, fontSize: "calc(var(--lb-small) - 2px)", marginBottom: 2 }}>{date}</span>
        <SegmentDisplay text={text} height={span === "1x1" ? 19 : 22} blink={now.getSeconds() % 2 === 0} />
      </div>
    </WidgetCard>
  );
}

// ---------------------------------------------------------------- minimal analog face

export function AnalogMinimalWidget({ span }: WidgetProps) {
  const now = new Date(useNow(1000));
  const size = 34;
  const c = size / 2;
  const hand = (angle: number, length: number, width: number, color: string, tail = 0) => {
    const rad = ((angle - 90) * Math.PI) / 180;
    return (
      <line
        x1={c - Math.cos(rad) * tail}
        y1={c - Math.sin(rad) * tail}
        x2={c + Math.cos(rad) * length}
        y2={c + Math.sin(rad) * length}
        stroke={color}
        strokeWidth={width}
        strokeLinecap="round"
      />
    );
  };
  const s = now.getSeconds();
  const m = now.getMinutes() + s / 60;
  const h = (now.getHours() % 12) + m / 60;
  return (
    <WidgetCard span={span} title={formatTime(now)} fit="icon">
      <svg width={size} height={size} role="img" aria-label={formatTime(now)}>
        <circle cx={c} cy={c} r={c - 0.5} fill="#0c0c0e" stroke="rgb(255 255 255 / 0.12)" />
        {Array.from({ length: 12 }, (_, i) => {
          const rad = (i * 30 * Math.PI) / 180;
          const major = i % 3 === 0;
          const outer = c - 2.5;
          const inner = outer - (major ? 3.2 : 1.6);
          return (
            <line key={i} x1={c + Math.sin(rad) * inner} y1={c - Math.cos(rad) * inner} x2={c + Math.sin(rad) * outer} y2={c - Math.cos(rad) * outer} stroke="#fff" strokeOpacity={major ? 0.9 : 0.45} strokeWidth={major ? 1.4 : 0.9} strokeLinecap="round" />
          );
        })}
        {hand(h * 30, c * 0.48, 2, "#fff")}
        {hand(m * 6, c * 0.72, 1.4, "#fff")}
        {hand(s * 6, c * 0.78, 0.8, "var(--lb-accent)", 3)}
        <circle cx={c} cy={c} r={1.5} fill="var(--lb-accent)" />
      </svg>
    </WidgetCard>
  );
}

// ---------------------------------------------------------------- date / calendar page

export function DateWidget({ span }: WidgetProps) {
  const { t } = useI18n();
  const now = new Date(useNow(60_000));
  if (span === "1x1") {
    return (
      <WidgetCard span={span} title={now.toLocaleDateString(getLocale(), { dateStyle: "full" })}>
        <span className="w-full text-center font-semibold" style={{ fontSize: "var(--lb-large)" }}>{now.toLocaleDateString(getLocale(), { day: "numeric", month: "short" })}</span>
      </WidgetCard>
    );
  }
  return (
    <WidgetCard span={span} title={now.toLocaleDateString(getLocale(), { dateStyle: "full" })}>
      <div className="flex w-full min-w-0 items-center gap-3 leading-tight">
        <div className="min-w-0 flex-1">
          <div className="truncate uppercase tracking-[0.06em] lb-muted" style={{ fontSize: "calc(var(--lb-small) - 1px)" }}>{now.toLocaleDateString(getLocale(), { weekday: "long" })}</div>
          <div className="truncate font-semibold" style={{ fontSize: "var(--lb-large)" }}>{now.toLocaleDateString(getLocale(), { day: "numeric", month: "long" })}</div>
        </div>
        {span === "3x1" && (
          <div className="shrink-0 text-right lb-muted" style={{ fontSize: "var(--lb-small)" }}>
            <div>{now.getFullYear()}</div>
            <div>{t("clocks.week", { n: isoWeek(now) })}</div>
          </div>
        )}
      </div>
    </WidgetCard>
  );
}

function CalendarPage({ date }: { date: Date }) {
  return (
    <div className="flex h-[34px] w-[30px] shrink-0 flex-col overflow-hidden rounded-[6px]" style={{ background: "#fbfaf7", boxShadow: "0 1px 0 rgb(0 0 0 / 0.25), 0 2px 0 -1px #e4e1da" }}>
      <div className="text-center font-bold uppercase leading-[11px] text-white" style={{ background: "#e5483b", fontSize: 7.5, letterSpacing: "0.04em" }}>
        {date.toLocaleDateString(getLocale(), { month: "short" }).replace(/\.$/, "")}
      </div>
      <div className="flex flex-1 items-center justify-center font-bold tabular-nums" style={{ color: "#1b1b1d", fontSize: 16, lineHeight: 1 }}>{date.getDate()}</div>
    </div>
  );
}

export function DayNumberWidget({ span }: WidgetProps) {
  const { t } = useI18n();
  const now = new Date(useNow(60_000));
  return (
    <WidgetCard span={span} title={now.toLocaleDateString(getLocale(), { dateStyle: "full" })} fit="icon">
      <div className={`flex items-center gap-2 ${span === "1x1" ? "" : "w-full"}`}>
        <CalendarPage date={now} />
        {span !== "1x1" && (
          <div className="min-w-0 leading-tight">
            <div className="truncate font-semibold">{capitalize(now.toLocaleDateString(getLocale(), { weekday: "long" }))}</div>
            <div className="truncate lb-muted" style={{ fontSize: "var(--lb-small)" }}>{t("clocks.week", { n: isoWeek(now) })}</div>
          </div>
        )}
      </div>
    </WidgetCard>
  );
}

// ---------------------------------------------------------------- one more city

const ZONES: string[] = (() => {
  try {
    return (Intl as unknown as { supportedValuesOf(key: string): string[] }).supportedValuesOf("timeZone");
  } catch {
    return ["Europe/London", "Europe/Paris", "America/New_York", "America/Los_Angeles", "Asia/Tokyo", "Asia/Shanghai", "Australia/Sydney"];
  }
})();

const cityOf = (zone: string) => zone.split("/").pop()!.replace(/_/g, " ");

/** Minutes the zone is ahead of this PC right now. */
function offsetMinutes(zone: string, date: Date): number {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" })
      .formatToParts(date)
      .map((p) => [p.type, p.value]),
  );
  const there = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute);
  const here = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), date.getHours(), date.getMinutes());
  return Math.round((there - here) / 60_000);
}

function formatOffset(minutes: number): string {
  if (minutes === 0) return "±0 h";
  const sign = minutes > 0 ? "+" : "−";
  const abs = Math.abs(minutes);
  return `${sign}${Math.floor(abs / 60)}${abs % 60 ? `:${String(abs % 60).padStart(2, "0")}` : ""} h`;
}

export function WorldTimeWidget({ span, instance, preview }: WidgetProps) {
  const { t } = useI18n();
  const [zone, setZone] = useLocalState(`winglass.worldtime.${instance.instanceId}`, "Asia/Tokyo");
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const ref = useRef<HTMLDivElement | null>(null);
  const now = new Date(useNow(15_000));
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/\s+/g, "_");
    return (q ? ZONES.filter((z) => z.toLowerCase().includes(q)) : ZONES).slice(0, 40);
  }, [query]);
  const offset = formatOffset(offsetMinutes(zone, now));
  return (
    <>
      <WidgetCard span={span} cardRef={ref} title={`${zone} · ${offset}`} onClick={preview ? undefined : () => setOpen((o) => !o)} className={preview ? "" : "cursor-pointer"}>
        <div className="flex w-full min-w-0 items-center gap-2 leading-tight">
          <span className="font-semibold tabular-nums" style={{ fontSize: span === "1x1" ? "var(--lb-font)" : "calc(var(--lb-large) + 3px)" }}>{formatTime(now, zone)}</span>
          <div className="min-w-0">
            <div className="truncate font-semibold" style={{ fontSize: "var(--lb-small)" }}>{cityOf(zone)}</div>
            <div className="truncate lb-muted tabular-nums" style={{ fontSize: "var(--lb-small)" }}>{offset}</div>
          </div>
        </div>
      </WidgetCard>
      <Popover anchor={ref} open={open} onClose={() => setOpen(false)} width={280}>
        <input
          autoFocus
          className="lb-focus mb-2 w-full rounded-lg border-none px-2 py-1.5 outline-none"
          style={{ background: "var(--lb-card)" }}
          placeholder={t("clocks.findCity")}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="lb-thin-scroll flex max-h-[220px] flex-col overflow-y-auto">
          {matches.map((z) => (
            <button
              key={z}
              className="flex items-baseline gap-2 rounded-md border-none bg-transparent px-2 py-1 text-left hover:bg-[var(--lb-card)]"
              style={{ background: z === zone ? "var(--lb-card)" : undefined }}
              onClick={() => {
                setZone(z);
                setOpen(false);
              }}
            >
              <span className="min-w-0 flex-1 truncate">{cityOf(z)}</span>
              <span className="shrink-0 tabular-nums lb-muted" style={{ fontSize: "var(--lb-small)" }}>{formatTime(now, z)}</span>
            </button>
          ))}
        </div>
      </Popover>
    </>
  );
}

// ---------------------------------------------------------------- today / week / clock & weather

function useWeather(): WeatherData | null {
  return useProvider<WeatherData>("weather").data;
}

function Temperature({ value, unit }: { value: number | null; unit: string }) {
  return <>{value === null ? "—" : `${Math.round(value)}°`}<span className="sr-only">{unit}</span></>;
}

export function TodayWidget({ span }: WidgetProps) {
  const now = new Date(useNow(15_000));
  const weather = useWeather();
  const Icon = weather ? weatherIcon(weather.code, weather.isDay) : null;
  return (
    <WidgetCard span={span} title={now.toLocaleString(getLocale())}>
      <div className="flex w-full min-w-0 items-center gap-2.5 leading-tight">
        <div className="min-w-0 flex-1">
          <div className="truncate font-semibold" style={{ fontSize: "var(--lb-small)" }}>{capitalize(now.toLocaleDateString(getLocale(), { weekday: "long" }))}</div>
          <div className="truncate lb-muted" style={{ fontSize: "var(--lb-small)" }}>{now.toLocaleDateString(getLocale(), { day: "numeric", month: span === "3x1" ? "long" : "short" })}</div>
        </div>
        <span className="shrink-0 font-semibold tabular-nums" style={{ fontSize: "calc(var(--lb-large) + 2px)" }}>{formatTime(now)}</span>
        {weather && Icon && (
          <div className="flex shrink-0 items-center gap-1 border-0 border-l border-solid pl-2.5" style={{ borderColor: "rgb(255 255 255 / 0.12)" }}>
            <Icon size={16} />
            <span className="font-semibold tabular-nums"><Temperature value={weather.current} unit={weather.unit} /></span>
          </div>
        )}
      </div>
    </WidgetCard>
  );
}

export function WeekStripWidget({ span }: WidgetProps) {
  const now = new Date(useNow(60_000));
  const weather = useWeather();
  const today = startOfDay(now);
  const back = (today.getDay() - firstDayOfWeek() + 7) % 7;
  const days = Array.from({ length: 7 }, (_, i) => new Date(today.getFullYear(), today.getMonth(), today.getDate() - back + i));
  const initials = weekdayInitials();
  const forecast = new Map((weather?.daily ?? []).map((d) => [d.date, d]));
  const isoDate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return (
    <WidgetCard span={span} title={now.toLocaleDateString(getLocale(), { dateStyle: "full" })} padded={false} className="px-1.5">
      <div className="flex h-full w-full items-stretch justify-between py-1">
        {days.map((d, i) => {
          const isToday = d.getTime() === today.getTime();
          const past = d < today;
          const f = forecast.get(isoDate(d));
          const Icon = span === "3x1" && f ? weatherIcon(f.code) : null;
          return (
            <div
              key={i}
              className="flex min-w-0 flex-1 flex-col items-center justify-center rounded-[9px] leading-none"
              style={{ background: isToday ? "var(--lb-accent)" : undefined, color: isToday ? "#fff" : undefined, opacity: past ? 0.45 : 1 }}
              title={d.toLocaleDateString(getLocale(), { weekday: "long", day: "numeric", month: "long" })}
            >
              <span style={{ fontSize: "calc(var(--lb-small) - 2px)", opacity: 0.8 }}>{initials[i]}</span>
              <span className="mt-[3px] font-semibold tabular-nums" style={{ fontSize: "var(--lb-small)" }}>
                {d.getDate()}
                {span === "3x1" && isToday && weather?.current != null && <span className="font-normal opacity-85"> · {Math.round(weather.current)}°</span>}
              </span>
              {Icon && !isToday && <Icon size={10} className="mt-[2px]" />}
            </div>
          );
        })}
      </div>
    </WidgetCard>
  );
}

export function ClockWeatherWidget({ span }: WidgetProps) {
  const now = new Date(useNow(15_000));
  const weather = useWeather();
  const temp = weather?.current ?? null;
  // Warm blocks for warm days: the temperature tile goes from ice blue to amber.
  const celsius = temp === null ? null : weather?.unit === "F" ? ((temp - 32) * 5) / 9 : temp;
  const tempColor = celsius === null ? "var(--lb-card)" : `oklch(68% 0.14 ${Math.round(250 - clamp((celsius + 5) / 35, 0, 1) * 190)})`;
  const block = "flex h-full min-w-0 flex-1 flex-col items-center justify-center rounded-[9px] leading-none";
  return (
    <WidgetCard span={span} title={now.toLocaleString(getLocale())} padded={false} className="gap-1 p-1">
      <div className={block} style={{ background: "var(--lb-accent)", color: "#fff" }}>
        <span className="font-semibold tabular-nums" style={{ fontSize: "var(--lb-font)" }}>{formatTime(now)}</span>
      </div>
      <div className={block} style={{ background: "#f4efe6", color: "#1b1b1d", boxShadow: "inset 0 0 0 1px rgb(0 0 0 / 0.08)" }}>
        <span className="font-semibold" style={{ fontSize: "calc(var(--lb-small) - 1px)" }}>{formatWeekdayShort(now)}</span>
        <span className="mt-[2px] font-bold tabular-nums" style={{ fontSize: "var(--lb-font)" }}>{now.getDate()}</span>
      </div>
      <div className={block} style={{ background: tempColor, color: "#fff" }}>
        <span className="font-semibold tabular-nums" style={{ fontSize: "var(--lb-font)" }}>{temp === null ? "—" : `${Math.round(temp)}°`}</span>
      </div>
    </WidgetCard>
  );
}

// ---------------------------------------------------------------- day / month / year progress

function ProgressRing({ fraction, size = 30 }: { fraction: number; size?: number }) {
  const r = size / 2 - 3;
  const length = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} className="shrink-0 -rotate-90" aria-hidden>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--lb-track)" strokeWidth={3} />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--lb-accent)" strokeWidth={3} strokeLinecap="round" strokeDasharray={`${fraction * length} ${length}`} />
    </svg>
  );
}

function ProgressTile({ span, label, fraction, detail }: { span: WidgetProps["span"]; label: string; fraction: number; detail: string }) {
  const pct = formatPercent(fraction * 100);
  if (span === "1x1") {
    return (
      <WidgetCard span={span} title={`${label} · ${pct} · ${detail}`} fit="value">
        <div className="flex items-center gap-1.5">
          <ProgressRing fraction={fraction} size={26} />
          <span className="font-semibold tabular-nums">{pct}</span>
        </div>
      </WidgetCard>
    );
  }
  return (
    <WidgetCard span={span} title={`${label} · ${detail}`}>
      <div className="flex w-full min-w-0 flex-col gap-1.5">
        <div className="flex items-baseline gap-2 leading-none" style={{ fontSize: "var(--lb-small)" }}>
          <span className="font-semibold">{label}</span>
          <span className="min-w-0 truncate lb-muted">{detail}</span>
          <span className="ml-auto shrink-0 font-semibold tabular-nums">{pct}</span>
        </div>
        <ProgressBar value={fraction * 100} height={5} />
      </div>
    </WidgetCard>
  );
}

export function DayProgressWidget({ span }: WidgetProps) {
  const { t } = useI18n();
  const now = useNow(60_000);
  const start = startOfDay(new Date(now)).getTime();
  const fraction = (now - start) / DAY_MS;
  const left = start + DAY_MS - now;
  return <ProgressTile span={span} label={t("clocks.day")} fraction={fraction} detail={t("clocks.left", { time: `${Math.floor(left / 3_600_000)} h ${String(Math.floor((left % 3_600_000) / 60_000)).padStart(2, "0")}` })} />;
}

export function MonthProgressWidget({ span }: WidgetProps) {
  const { t } = useI18n();
  const now = new Date(useNow(600_000));
  const start = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 1).getTime();
  const days = Math.round((end - start) / DAY_MS);
  return (
    <ProgressTile
      span={span}
      label={capitalize(now.toLocaleDateString(getLocale(), { month: "long" }))}
      fraction={(now.getTime() - start) / (end - start)}
      detail={t("clocks.dayOf", { n: now.getDate(), total: days })}
    />
  );
}

export function YearProgressWidget({ span }: WidgetProps) {
  const { t } = useI18n();
  const now = new Date(useNow(600_000));
  const year = now.getFullYear();
  const start = new Date(year, 0, 1);
  const total = Math.round((new Date(year + 1, 0, 1).getTime() - start.getTime()) / DAY_MS);
  const dayOfYear = Math.floor((startOfDay(now).getTime() - start.getTime()) / DAY_MS) + 1;
  const fraction = (now.getTime() - start.getTime()) / (total * DAY_MS);
  const pct = formatPercent(fraction * 100);
  const title = `${year} · ${pct} · ${t("clocks.dayOf", { n: dayOfYear, total })}`;
  if (span === "1x1") return <ProgressTile span={span} label={String(year)} fraction={fraction} detail={t("clocks.dayOf", { n: dayOfYear, total })} />;
  // The year as a grid of dots, one per day, a column per week, filled up to today.
  const offset = (start.getDay() - firstDayOfWeek() + 7) % 7;
  const columns = Math.ceil((offset + total) / 7);
  const dot = 3;
  const gap = span === "3x1" ? 1.4 : 0.8;
  return (
    <WidgetCard span={span} title={title}>
      <div className="flex w-full min-w-0 items-center gap-2.5">
        {span === "3x1" && (
          <div className="shrink-0 leading-tight">
            <div className="font-semibold tabular-nums">{year}</div>
            <div className="tabular-nums lb-muted" style={{ fontSize: "var(--lb-small)" }}>{pct}</div>
          </div>
        )}
        <svg className="min-w-0 flex-1" viewBox={`0 0 ${columns * (dot + gap)} ${7 * (dot + gap)}`} style={{ maxHeight: 30 }} role="img" aria-label={title}>
          {Array.from({ length: total }, (_, i) => {
            const cell = i + offset;
            const done = i + 1 < dayOfYear;
            const isToday = i + 1 === dayOfYear;
            return (
              <rect
                key={i}
                x={Math.floor(cell / 7) * (dot + gap)}
                y={(cell % 7) * (dot + gap)}
                width={dot}
                height={dot}
                rx={dot / 2}
                fill={isToday ? "var(--lb-accent)" : done ? "var(--lb-text)" : "var(--lb-track)"}
                opacity={done ? 0.75 : 1}
              />
            );
          })}
        </svg>
      </div>
    </WidgetCard>
  );
}

// ---------------------------------------------------------------- countdown timer

interface TimerState {
  /** Length of the countdown, seconds. */
  length: number;
  /** Running: when it ends. Paused or idle: null. */
  endsAt: number | null;
  /** Paused: ms left. Idle: null. */
  pausedLeft: number | null;
  saved: number[];
}

const PRESETS = [60, 300, 600, 900, 1500, 2700, 3600];

function formatLength(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return [h ? `${h} h` : "", m ? `${m} min` : "", s ? `${s} s` : ""].filter(Boolean).join(" ") || "0 s";
}

export function TimerWidget({ span, instance, preview }: WidgetProps) {
  const { t } = useI18n();
  const [state, setState] = useLocalState<TimerState>(`winglass.timer.${instance.instanceId}`, { length: 300, endsAt: null, pausedLeft: null, saved: [] });
  const [open, setOpen] = useState(false);
  const [custom, setCustom] = useState({ h: "0", m: "5", s: "0" });
  const ref = useRef<HTMLDivElement | null>(null);
  const running = state.endsAt !== null;
  // Essential while running: the end must be noticed even behind a fullscreen app.
  const now = useNow(running ? 250 : 1000, running);
  const leftMs = running ? Math.max(0, state.endsAt! - now) : (state.pausedLeft ?? state.length * 1000);

  useEffect(() => {
    if (!running || now < state.endsAt! || preview) return;
    setState({ ...state, endsAt: null, pausedLeft: null });
    void ipc.pushToast({ id: `timer-${instance.instanceId}-${Date.now()}`, kind: "system", title: t("clocks.timerDone"), subtitle: formatLength(state.length) });
  }, [now, running, state, setState, preview, instance.instanceId, t]);

  const start = (length = state.length) => setState({ ...state, length, endsAt: Date.now() + (length === state.length && state.pausedLeft !== null ? state.pausedLeft : length * 1000), pausedLeft: null });
  const pause = () => setState({ ...state, endsAt: null, pausedLeft: leftMs });
  const reset = () => setState({ ...state, endsAt: null, pausedLeft: null });
  const fraction = state.length > 0 ? leftMs / (state.length * 1000) : 0;
  const customSeconds = (Number(custom.h) || 0) * 3600 + (Number(custom.m) || 0) * 60 + (Number(custom.s) || 0);

  return (
    <>
      <WidgetCard span={span} cardRef={ref} title={t("widget.timer.name")} onClick={preview ? undefined : () => setOpen((o) => !o)} className={preview ? "" : "cursor-pointer"}>
        <div className="flex w-full items-center gap-1.5">
          {span !== "1x1" && <ProgressRing fraction={fraction} size={24} />}
          <span className="min-w-0 flex-1 font-semibold tabular-nums" style={{ fontSize: "var(--lb-large)", color: running && leftMs < 10_000 ? "var(--lb-red)" : undefined }}>
            {formatClock(Math.ceil(leftMs / 1000))}
          </span>
          <button
            className="lb-icon-btn h-6 w-6 shrink-0"
            style={{ background: "var(--lb-accent)", color: "#fff" }}
            aria-label={running ? t("common.pause") : t("common.start")}
            onClick={(e) => {
              e.stopPropagation();
              if (!preview) (running ? pause() : start());
            }}
          >
            {running ? <Pause size={11} fill="currentColor" /> : <Play size={11} fill="currentColor" className="translate-x-[1px]" />}
          </button>
          {span !== "1x1" && (running || state.pausedLeft !== null) && (
            <button className="lb-icon-btn h-6 w-6 shrink-0" aria-label={t("common.reset")} onClick={(e) => { e.stopPropagation(); if (!preview) reset(); }}>
              <RotateCcw size={11} />
            </button>
          )}
        </div>
      </WidgetCard>
      <Popover anchor={ref} open={open} onClose={() => setOpen(false)} width={300}>
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-1.5">
            {[...new Set([...state.saved, ...PRESETS])].sort((a, b) => a - b).map((length) => (
              <span key={length} className="flex items-center rounded-full" style={{ background: length === state.length ? "var(--lb-accent)" : "var(--lb-card)", color: length === state.length ? "#fff" : undefined }}>
                <button className="border-none bg-transparent px-2.5 py-1 text-[inherit]" style={{ fontSize: "var(--lb-small)" }} onClick={() => start(length)}>
                  {formatLength(length)}
                </button>
                {state.saved.includes(length) && (
                  <button className="mr-1 flex border-none bg-transparent p-0.5 text-[inherit] opacity-70" aria-label={t("clocks.forget")} onClick={() => setState({ ...state, saved: state.saved.filter((s) => s !== length) })}>
                    <X size={11} />
                  </button>
                )}
              </span>
            ))}
          </div>
          <div className="flex items-center gap-1.5" style={{ fontSize: "var(--lb-small)" }}>
            {(["h", "m", "s"] as const).map((unit) => (
              <label key={unit} className="flex items-center gap-1">
                <input
                  type="number"
                  min={0}
                  max={unit === "h" ? 23 : 59}
                  value={custom[unit]}
                  onChange={(e) => setCustom({ ...custom, [unit]: e.target.value })}
                  className="lb-focus w-[46px] rounded-md border-none px-1.5 py-1 text-right tabular-nums outline-none"
                  style={{ background: "var(--lb-card)" }}
                />
                <span className="lb-muted">{unit}</span>
              </label>
            ))}
            <button className="lb-icon-btn ml-auto h-7 px-2.5" style={{ background: "var(--lb-accent)", color: "#fff" }} disabled={customSeconds <= 0} onClick={() => start(customSeconds)}>
              <Play size={11} fill="currentColor" />
            </button>
            <button
              className="lb-icon-btn h-7 w-7"
              title={t("clocks.save")}
              aria-label={t("clocks.save")}
              disabled={customSeconds <= 0 || state.saved.includes(customSeconds)}
              onClick={() => setState({ ...state, saved: [...state.saved, customSeconds].slice(-8) })}
            >
              <Plus size={13} />
            </button>
          </div>
        </div>
      </Popover>
    </>
  );
}
