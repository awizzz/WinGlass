// System tiles: light / dark switch, notification centre, show desktop, on-screen keyboard,
// recycle bin, screenshot, keep awake; battery drawn four ways, CPU and RAM rings; four weather
// variants; Now Playing as a round button or a bar; and a wallpaper gallery (Bing's pictures).

import { invoke } from "@tauri-apps/api/core";
import { Bell, Camera, Coffee, Droplets, ImageIcon, Keyboard, Monitor, Moon, Pause, Play, SkipForward, Sun, Thermometer, Trash2, Wind } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Popover, WidgetCard, usageColor } from "../components/ui";
import { getLocale, useI18n } from "../i18n";
import { clamp, formatHour, formatPercent, formatWeekdayShort } from "../lib/format";
import { errorMessage, ipc } from "../lib/ipc";
import { useMedia, useNow, usePolled, useProvider, useTelemetry } from "../lib/hooks";
import type { WeatherData, WidgetProps } from "../types/winglass";
import { conditionKey, weatherIcon } from "./WeatherWidget";

function call<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  return invoke<T>(command, args);
}

/** A one-icon tile; `active` tints it with the accent. */
function IconTile(props: { span: WidgetProps["span"]; icon: typeof Bell; title: string; label?: string; onClick?: () => void; active?: boolean; children?: ReactNode }) {
  const { span, icon: Icon, title, label, onClick, active, children } = props;
  return (
    <WidgetCard span={span} title={title} onClick={onClick} className={onClick ? "cursor-pointer" : ""} fit="icon">
      <div className={`flex items-center gap-2 ${span === "1x1" ? "" : "w-full"}`}>
        <div className="flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-[8px]" style={{ background: active ? "var(--lb-accent)" : "var(--lb-track)", color: active ? "#fff" : undefined }}>
          <Icon size={15} strokeWidth={2.2} />
        </div>
        {span !== "1x1" && (
          <div className="min-w-0 leading-tight">
            <div className="truncate font-semibold" style={{ fontSize: "var(--lb-small)" }}>{title}</div>
            {label && <div className="truncate lb-muted" style={{ fontSize: "var(--lb-small)" }}>{label}</div>}
          </div>
        )}
        {children}
      </div>
    </WidgetCard>
  );
}

// ---------------------------------------------------------------- one-click switches

export function ThemeToggleWidget({ span, preview }: WidgetProps) {
  const { t } = useI18n();
  const [light, setLight] = usePolled(() => call<boolean>("system_theme_light"), 30_000, !preview);
  const [busy, setBusy] = useState(false);
  const isLight = light ?? true;
  const toggle = async () => {
    setBusy(true);
    try {
      setLight(await call<boolean>("set_system_theme", { light: !isLight }));
    } finally {
      setBusy(false);
    }
  };
  return (
    <IconTile
      span={span}
      icon={isLight ? Sun : Moon}
      title={t("tiles.theme")}
      label={isLight ? t("tiles.light") : t("tiles.dark")}
      active={!isLight}
      onClick={preview || busy ? undefined : () => void toggle()}
    />
  );
}

export function NotificationsWidget({ span, preview }: WidgetProps) {
  const { t } = useI18n();
  return <IconTile span={span} icon={Bell} title={t("tiles.notifications")} label="Win + N" onClick={preview ? undefined : () => void call("system_action", { name: "notifications" })} />;
}

export function ShowDesktopWidget({ span, preview }: WidgetProps) {
  const { t } = useI18n();
  return <IconTile span={span} icon={Monitor} title={t("dock.showDesktop")} label="Win + D" onClick={preview ? undefined : () => void ipc.openWinxItem("desktop").catch(() => undefined)} />;
}

export function OnScreenKeyboardWidget({ span, preview }: WidgetProps) {
  const { t } = useI18n();
  return <IconTile span={span} icon={Keyboard} title={t("tiles.osk")} label={t("tiles.oskLabel")} onClick={preview ? undefined : () => void call("system_action", { name: "keyboard" })} />;
}

export function ScreenshotWidget({ span, preview }: WidgetProps) {
  const { t } = useI18n();
  return <IconTile span={span} icon={Camera} title={t("tiles.screenshot")} label={t("tiles.screenshotLabel")} onClick={preview ? undefined : () => void call("system_action", { name: "screenshot" })} />;
}

export function KeepAwakeWidget({ span, preview }: WidgetProps) {
  const { t } = useI18n();
  const [on, setOn] = usePolled(() => call<boolean>("keep_awake", {}), 60_000, !preview);
  return (
    <IconTile
      span={span}
      icon={Coffee}
      title={t("tiles.keepAwake")}
      label={on ? t("tiles.awakeOn") : t("tiles.awakeOff")}
      active={!!on}
      onClick={preview ? undefined : () => void call<boolean>("keep_awake", { on: !on }).then(setOn)}
    />
  );
}

// ---------------------------------------------------------------- recycle bin

interface Bin {
  items: number;
  bytes: number;
}

function formatBytes(bytes: number): string {
  const units = getLocale().startsWith("fr") ? ["o", "Ko", "Mo", "Go", "To"] : ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${new Intl.NumberFormat(getLocale(), { maximumFractionDigits: value < 10 && unit > 0 ? 1 : 0 }).format(value)} ${units[unit]}`;
}

export function RecycleBinWidget({ span, preview }: WidgetProps) {
  const { t } = useI18n();
  const [bin, setBin] = usePolled(() => call<Bin>("recycle_bin"), 20_000, !preview);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement | null>(null);
  const shown = preview ? { items: 42, bytes: 1.3e9 } : bin;
  const empty = !shown || shown.items === 0;
  return (
    <>
      <WidgetCard span={span} cardRef={ref} title={error ?? t("tiles.binTitle", { n: shown?.items ?? 0 })} onClick={preview ? undefined : () => setOpen((o) => !o)} className={preview ? "" : "cursor-pointer"} fit="value">
        <div className={`flex items-center gap-2 ${span === "1x1" ? "" : "w-full"}`}>
          <Trash2 size={16} className={empty ? "lb-muted" : ""} />
          <div className="min-w-0 leading-tight">
            <div className="truncate font-semibold tabular-nums">{shown ? (span === "1x1" ? shown.items : formatBytes(shown.bytes)) : "—"}</div>
            {span !== "1x1" && <div className="truncate lb-muted" style={{ fontSize: "var(--lb-small)" }}>{t("tiles.binItems", { n: shown?.items ?? 0 })}</div>}
          </div>
        </div>
      </WidgetCard>
      <Popover anchor={ref} open={open} onClose={() => setOpen(false)} width={240}>
        <div className="mb-2 font-semibold">{t("tiles.recycleBin")}</div>
        <div className="mb-2 lb-muted" style={{ fontSize: "var(--lb-small)" }}>
          {shown ? `${t("tiles.binItems", { n: shown.items })} · ${formatBytes(shown.bytes)}` : "—"}
        </div>
        <div className="flex gap-1.5">
          <button className="lb-icon-btn h-7 flex-1 text-[12px] font-semibold" style={{ background: "var(--lb-track)" }} onClick={() => void ipc.openTarget("recycle-bin")}>
            {t("tiles.open")}
          </button>
          <button
            className="lb-icon-btn h-7 flex-1 text-[12px] font-semibold"
            style={{ background: empty ? "var(--lb-track)" : "var(--lb-red)", color: empty ? undefined : "#fff" }}
            disabled={empty}
            onClick={() => {
              setOpen(false);
              call<Bin>("empty_recycle_bin").then(setBin, (e) => setError(errorMessage(e)));
            }}
          >
            {t("tiles.emptyBin")}
          </button>
        </div>
      </Popover>
    </>
  );
}

// ---------------------------------------------------------------- battery, CPU and RAM

function useBattery(): { percent: number; charging: boolean } | null {
  const history = useTelemetry();
  const last = history[history.length - 1];
  if (!last?.hasBattery || last.batteryPercent === null) return null;
  return { percent: last.batteryPercent, charging: last.charging };
}

const batteryColor = (p: number, charging: boolean) => (charging ? "var(--lb-green)" : p <= 15 ? "var(--lb-red)" : p <= 30 ? "var(--lb-amber)" : "var(--lb-green)");

function NoBattery({ span }: { span: WidgetProps["span"] }) {
  const { t } = useI18n();
  return (
    <WidgetCard span={span} title={t("tiles.noBattery")}>
      <span className="truncate lb-muted" style={{ fontSize: "var(--lb-small)" }}>{t("tiles.noBattery")}</span>
    </WidgetCard>
  );
}

function Ring({ value, color, size = 30, stroke = 3.5, children }: { value: number; color: string; size?: number; stroke?: number; children?: ReactNode }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--lb-track)" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={`${(clamp(value, 0, 100) / 100) * c} ${c}`} style={{ transition: "stroke-dasharray 600ms ease" }} />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center font-semibold tabular-nums" style={{ fontSize: Math.round(size * 0.3) }}>{children}</div>
    </div>
  );
}

export function BatteryRingWidget({ span }: WidgetProps) {
  const { t } = useI18n();
  const b = useBattery();
  if (!b) return <NoBattery span={span} />;
  return (
    <WidgetCard span={span} title={`${formatPercent(b.percent)}${b.charging ? ` · ${t("tiles.charging")}` : ""}`} fit="icon">
      <div className={b.charging ? "wg-spark" : ""}>
        <Ring value={b.percent} color={batteryColor(b.percent, b.charging)} size={32}>{Math.round(b.percent)}</Ring>
      </div>
    </WidgetCard>
  );
}

export function BatteryDotsWidget({ span }: WidgetProps) {
  const { t } = useI18n();
  const b = useBattery();
  if (!b) return <NoBattery span={span} />;
  // A 10 x 3 dot matrix that fills column by column, like a LED battery bar.
  const lit = Math.round((b.percent / 100) * 30);
  return (
    <WidgetCard span={span} title={`${formatPercent(b.percent)}${b.charging ? ` · ${t("tiles.charging")}` : ""}`}>
      <div className="flex w-full items-center gap-2">
        <svg viewBox="0 0 59 17" className={`${span === "1x1" ? "h-[15px]" : "h-[22px]"} shrink-0`} aria-hidden>
          {Array.from({ length: 30 }, (_, i) => {
            const col = Math.floor(i / 3);
            return <circle key={i} cx={3 + col * 5.6} cy={3 + (i % 3) * 5.5} r={2.1} fill={i < lit ? batteryColor(b.percent, b.charging) : "var(--lb-track)"} />;
          })}
        </svg>
        <span className="font-semibold tabular-nums">{Math.round(b.percent)}</span>
      </div>
    </WidgetCard>
  );
}

export function BatteryGaugeWidget({ span }: WidgetProps) {
  const { t } = useI18n();
  const b = useBattery();
  if (!b) return <NoBattery span={span} />;
  // A fuel gauge: E on the left, F on the right, the needle sweeping 180°.
  const angle = -90 + (b.percent / 100) * 180;
  return (
    <WidgetCard span={span} title={`${formatPercent(b.percent)}${b.charging ? ` · ${t("tiles.charging")}` : ""}`} fit="icon">
      <svg width={50} height={32} viewBox="0 0 50 32" aria-hidden>
        <path d="M7 24 A18 18 0 0 1 43 24" fill="none" stroke="var(--lb-track)" strokeWidth={4} strokeLinecap="round" />
        <path d="M7 24 A18 18 0 0 1 13 10.5" fill="none" stroke="var(--lb-red)" strokeWidth={4} strokeLinecap="round" />
        <text x={4.5} y={31.5} fontSize={6.5} fill="var(--lb-muted)" fontWeight={700}>E</text>
        <text x={41} y={31.5} fontSize={6.5} fill="var(--lb-muted)" fontWeight={700}>F</text>
        <line x1={25} y1={24} x2={25} y2={9} stroke={batteryColor(b.percent, b.charging)} strokeWidth={2} strokeLinecap="round" transform={`rotate(${angle} 25 24)`} style={{ transition: "transform 600ms ease" }} />
        <circle cx={25} cy={24} r={2.6} fill="var(--lb-text)" />
      </svg>
    </WidgetCard>
  );
}

export function BatteryCoreWidget({ span }: WidgetProps) {
  const { t } = useI18n();
  const b = useBattery();
  if (!b) return <NoBattery span={span} />;
  // An energy core: twelve cells around a hub, lit up to the charge.
  const lit = Math.round((b.percent / 100) * 12);
  const color = batteryColor(b.percent, b.charging);
  return (
    <WidgetCard span={span} title={`${formatPercent(b.percent)}${b.charging ? ` · ${t("tiles.charging")}` : ""}`} fit="value">
      <div className="flex items-center gap-1.5">
        <svg width={30} height={30} viewBox="0 0 30 30" aria-hidden className={b.charging ? "wg-pulse" : ""}>
          {Array.from({ length: 12 }, (_, i) => (
            <rect key={i} x={13.6} y={2} width={2.8} height={7} rx={1.2} fill={i < lit ? color : "var(--lb-track)"} transform={`rotate(${i * 30} 15 15)`} />
          ))}
          <circle cx={15} cy={15} r={3.4} fill={color} />
        </svg>
        <span className="font-semibold tabular-nums">{Math.round(b.percent)}</span>
      </div>
    </WidgetCard>
  );
}

function UsageRing({ span, label, value, detail }: { span: WidgetProps["span"]; label: string; value: number | null; detail?: string }) {
  return (
    <WidgetCard span={span} title={`${label} ${value === null ? "—" : formatPercent(value)}${detail ? ` · ${detail}` : ""}`} fit="value">
      <div className={`flex items-center gap-2 ${span === "1x1" ? "" : "w-full"}`}>
        <Ring value={value ?? 0} color={usageColor(value ?? 0, "var(--lb-accent)")} size={30}>{value === null ? "—" : Math.round(value)}</Ring>
        {span !== "1x1" && (
          <div className="min-w-0 leading-tight">
            <div className="font-semibold" style={{ fontSize: "var(--lb-small)" }}>{label}</div>
            {detail && <div className="truncate lb-muted tabular-nums" style={{ fontSize: "var(--lb-small)" }}>{detail}</div>}
          </div>
        )}
      </div>
    </WidgetCard>
  );
}

export function CpuRingWidget({ span }: WidgetProps) {
  const history = useTelemetry();
  const last = history[history.length - 1];
  return <UsageRing span={span} label="CPU" value={last ? last.cpuPercent : null} detail={last?.cpuTempC != null ? `${Math.round(last.cpuTempC)} °C` : undefined} />;
}

export function RamRingWidget({ span }: WidgetProps) {
  const history = useTelemetry();
  const last = history[history.length - 1];
  const gb = (n: number) => new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 1 }).format(n);
  return <UsageRing span={span} label="RAM" value={last ? last.ramPercent : null} detail={last ? `${gb(last.ramUsedGb)} / ${gb(last.ramTotalGb)}` : undefined} />;
}

// ---------------------------------------------------------------- weather variants

function useWeather() {
  return useProvider<WeatherData>("weather");
}

const deg = (v: number | null | undefined) => (v === null || v === undefined ? "—" : `${Math.round(v)}°`);

export function WeatherHourlyWidget({ span }: WidgetProps) {
  const { t } = useI18n();
  const { data } = useWeather();
  const hours = (data?.hourly ?? []).slice(0, span === "3x1" ? 6 : span === "2x1" ? 4 : 2);
  return (
    <WidgetCard span={span} title={data ? `${data.city} · ${t("tiles.nextHours")}` : t("common.loading")} className="justify-between gap-1">
      {hours.map((h) => {
        const Icon = weatherIcon(h.code);
        return (
          <div key={h.time} className="flex min-w-0 flex-1 flex-col items-center gap-[2px] leading-none">
            <span className="lb-muted" style={{ fontSize: "calc(var(--lb-small) - 2px)" }}>{formatHour(new Date(h.time))}</span>
            <Icon size={12} />
            <span className="font-semibold tabular-nums" style={{ fontSize: "var(--lb-small)" }}>{deg(h.temp)}</span>
          </div>
        );
      })}
    </WidgetCard>
  );
}

export function WeatherForecastWidget({ span }: WidgetProps) {
  const { t } = useI18n();
  const { data } = useWeather();
  const days = (data?.daily ?? []).slice(0, span === "3x1" ? 4 : 2);
  return (
    <WidgetCard span={span} title={data ? `${data.city} · ${t("tiles.forecast")}` : t("common.loading")} className="justify-between gap-1.5">
      {days.map((d, i) => {
        const Icon = weatherIcon(d.code);
        const date = new Date(`${d.date}T12:00:00`);
        return (
          <div key={d.date} className={`flex min-w-0 flex-1 items-center gap-1 ${i === 0 ? "font-semibold" : ""}`}>
            <Icon size={15} className="shrink-0" />
            <div className="min-w-0 leading-tight" style={{ fontSize: "var(--lb-small)" }}>
              <div className="truncate">{i === 0 && span === "3x1" ? t("tiles.todayShort") : formatWeekdayShort(date)}</div>
              <div className="truncate tabular-nums lb-muted">{deg(d.high)} {deg(d.low)}</div>
            </div>
          </div>
        );
      })}
    </WidgetCard>
  );
}

export function WeatherDetailsWidget({ span }: WidgetProps) {
  const { t } = useI18n();
  const { data } = useWeather();
  const windUnit = data?.unit === "F" ? "mph" : "km/h";
  const items = [
    { icon: Wind, text: data?.wind != null ? `${Math.round(data.wind)} ${windUnit}` : "—", label: t("tiles.wind") },
    { icon: Droplets, text: data?.rainChance != null ? formatPercent(data.rainChance) : "—", label: t("tiles.rain") },
    { icon: Thermometer, text: `${deg(data?.low)} / ${deg(data?.high)}`, label: t("tiles.range") },
  ].slice(0, span === "1x1" ? 1 : span === "2x1" ? 2 : 3);
  return (
    <WidgetCard span={span} title={data ? `${data.city} · ${t("tiles.feelsLike", { temp: deg(data.feelsLike) })}` : t("common.loading")} className="justify-around gap-2">
      {items.map(({ icon: Icon, text, label }) => (
        <div key={label} className="flex min-w-0 items-center gap-1.5" title={label}>
          <Icon size={14} className="shrink-0 lb-muted" />
          <span className="truncate font-semibold tabular-nums" style={{ fontSize: "var(--lb-small)" }}>{text}</span>
        </div>
      ))}
    </WidgetCard>
  );
}

export function WeatherStatusWidget({ span }: WidgetProps) {
  const { t } = useI18n();
  const { data } = useWeather();
  const Icon = weatherIcon(data?.code ?? null, data?.isDay ?? true);
  return (
    <WidgetCard span={span} title={data ? `${data.city} · ${deg(data.current)}` : t("common.loading")}>
      <div className="flex w-full min-w-0 items-center gap-2">
        <Icon size={18} className="shrink-0" />
        <div className="min-w-0 leading-tight">
          <div className="truncate font-semibold">{data ? t(conditionKey(data.code)) : "—"}</div>
          <div className="truncate lb-muted" style={{ fontSize: "var(--lb-small)" }}>{data ? `${data.city} · ${deg(data.current)}` : ""}</div>
        </div>
      </div>
    </WidgetCard>
  );
}

// ---------------------------------------------------------------- Now Playing variants

export function NowPlayingMiniWidget({ span, preview }: WidgetProps) {
  const { t } = useI18n();
  const media = useMedia();
  const now = useNow(1000);
  const playing = media.status === "Playing";
  const elapsed = media.durationMs > 0 ? media.positionMs + (playing ? now - media.positionAt : 0) : 0;
  const progress = media.durationMs > 0 ? clamp((elapsed / media.durationMs) * 100, 0, 100) : 0;
  return (
    <WidgetCard span={span} title={media.title ? `${media.title} · ${media.artist}` : t("media.notPlaying")} fit="icon">
      <button
        className="lb-icon-btn relative h-[32px] w-[32px] rounded-full"
        aria-label={playing ? t("common.pause") : t("common.play")}
        onClick={() => !preview && void ipc.mediaCommand("toggle").catch(() => undefined)}
      >
        <Ring value={progress} color="var(--lb-accent)" size={32} stroke={3}>
          {playing ? <Pause size={12} fill="currentColor" /> : <Play size={12} fill="currentColor" className="translate-x-[1px]" />}
        </Ring>
      </button>
    </WidgetCard>
  );
}

export function NowPlayingBarWidget({ span, preview }: WidgetProps) {
  const { t } = useI18n();
  const media = useMedia();
  const now = useNow(1000);
  const playing = media.status === "Playing";
  const elapsed = media.durationMs > 0 ? media.positionMs + (playing ? now - media.positionAt : 0) : 0;
  const progress = media.durationMs > 0 ? clamp((elapsed / media.durationMs) * 100, 0, 100) : 0;
  const run = (action: "toggle" | "next") => !preview && void ipc.mediaCommand(action).catch(() => undefined);
  return (
    <WidgetCard span={span} title={media.title ? `${media.title} · ${media.artist}` : t("media.notPlaying")}>
      <div className="flex w-full min-w-0 items-center gap-2">
        <button className="lb-icon-btn h-6 w-6 shrink-0" style={{ background: "var(--lb-accent)", color: "#fff" }} aria-label={playing ? t("common.pause") : t("common.play")} onClick={() => run("toggle")}>
          {playing ? <Pause size={11} fill="currentColor" /> : <Play size={11} fill="currentColor" className="translate-x-[1px]" />}
        </button>
        <div className="min-w-0 flex-1">
          <div className="truncate font-semibold" style={{ fontSize: "var(--lb-small)" }}>{media.title || t("media.notPlaying")}</div>
          <div className="mt-1 h-[3px] w-full overflow-hidden rounded-full" style={{ background: "var(--lb-track)" }}>
            <div className="h-full rounded-full" style={{ width: `${progress}%`, background: "var(--lb-accent)", transition: "width 1s linear" }} />
          </div>
        </div>
        {span === "3x1" && (
          <button className="lb-icon-btn h-6 w-6 shrink-0" disabled={!media.canNext} aria-label={t("common.next")} onClick={() => run("next")}>
            <SkipForward size={12} fill="currentColor" />
          </button>
        )}
      </div>
    </WidgetCard>
  );
}

// ---------------------------------------------------------------- wallpaper gallery

interface Wallpaper {
  title: string;
  credit: string;
  date: string;
  thumb: string;
  full: string;
}

export function WallpaperGalleryWidget({ span, preview }: WidgetProps) {
  const { t } = useI18n();
  const [list, setList] = useState<Wallpaper[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [setting, setSetting] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (preview) return;
    call<Wallpaper[]>("wallpaper_gallery", { market: getLocale() }).then(setList, (e) => setError(errorMessage(e)));
  }, [preview]);
  const today = list?.[0];
  const apply = (w: Wallpaper) => {
    setSetting(w.full);
    call("set_wallpaper", { url: w.full }).then(
      () => setSetting(null),
      (e) => {
        setSetting(null);
        setError(errorMessage(e));
      },
    );
  };
  return (
    <>
      <WidgetCard span={span} cardRef={ref} padded={false} title={error ?? today?.title ?? t("widget.wallpapers.name")} onClick={preview ? undefined : () => setOpen((o) => !o)} className={`p-1 ${preview ? "" : "cursor-pointer"}`}>
        <div className="relative h-full w-full overflow-hidden rounded-[9px]" style={{ background: "linear-gradient(135deg,#2b4a6b,#7a4f6d 55%,#c58b4d)" }}>
          {today && <img src={today.thumb} alt="" className="absolute inset-0 h-full w-full object-cover" draggable={false} />}
          {span !== "1x1" && (
            <div className="absolute inset-x-0 bottom-0 flex items-center gap-1 px-2 pb-1 pt-3 text-white" style={{ background: "linear-gradient(transparent, rgb(0 0 0 / 0.55))", fontSize: "calc(var(--lb-small) - 1px)" }}>
              <ImageIcon size={10} className="shrink-0" />
              <span className="truncate">{today?.title ?? t("widget.wallpapers.name")}</span>
            </div>
          )}
        </div>
      </WidgetCard>
      <Popover anchor={ref} open={open} onClose={() => setOpen(false)} width={360}>
        <div className="mb-2 flex items-baseline justify-between">
          <span className="font-semibold">{t("widget.wallpapers.name")}</span>
          <span className="lb-muted" style={{ fontSize: "var(--lb-small)" }}>Bing</span>
        </div>
        {error && <div className="mb-2" style={{ color: "var(--lb-red)", fontSize: "var(--lb-small)" }}>{error}</div>}
        <div className="grid grid-cols-2 gap-1.5">
          {(list ?? []).map((w) => (
            <button
              key={w.full}
              className="relative aspect-[5/3] overflow-hidden rounded-lg border-none p-0"
              title={`${w.title} · ${w.credit}`}
              disabled={setting !== null}
              onClick={() => apply(w)}
            >
              <img src={w.thumb} alt={w.title} className="h-full w-full object-cover" draggable={false} />
              {setting === w.full && <span className="absolute inset-0 flex items-center justify-center bg-black/50 text-white" style={{ fontSize: "var(--lb-small)" }}>{t("tiles.setting")}</span>}
            </button>
          ))}
        </div>
        <div className="mt-2 lb-muted" style={{ fontSize: "calc(var(--lb-small) - 1px)" }}>{t("tiles.wallpaperHint")}</div>
      </Popover>
    </>
  );
}
