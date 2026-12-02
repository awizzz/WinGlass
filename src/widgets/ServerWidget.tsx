// « Server » widget: one Linux server's health from server/winglass-agent.mjs. The tile shows the
// server's name, whether every service is up, and CPU / memory / disk as three small gauges; the
// flyout lists the services, the ones that are down first.

import { RefreshCw, Server } from "lucide-react";
import { useRef, useState } from "react";
import { Popover, ProgressBar, ProviderState, WidgetCard, usageColor } from "../components/ui";
import { useI18n, type Translate } from "../i18n";
import { clamp, formatDecimal, formatGb, formatPercent } from "../lib/format";
import { ipc } from "../lib/ipc";
import { usePreview, useProvider } from "../lib/hooks";
import type { ServerData, ServerService, ServerUsage, WidgetProps } from "../types/winglass";

const GIB = 1024 ** 3;
const KIND_ORDER = ["systemd", "pm2", "docker"];
const HEALTH_COLOR = { ok: "var(--lb-green)", warn: "var(--lb-amber)", critical: "var(--lb-red)" } as const;

const percent = (u: ServerUsage) => (u.used / u.total) * 100;

function health(d: ServerData, unreachable: boolean): keyof typeof HEALTH_COLOR {
  if (unreachable || d.services.some((s) => s.expected && !s.up)) return "critical";
  if (percent(d.disk) >= 90 || percent(d.memory) >= 90) return "warn";
  return "ok";
}

function formatUptime(seconds: number, t: Translate): string {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  return d > 0 ? t("server.days", { d, h }) : `${h} h`;
}

/** A thin vertical gauge, filled from the bottom and coloured by load. */
function Gauge({ label, value, showValue }: { label: string; value: number; showValue: boolean }) {
  return (
    <div className="flex items-end gap-1" title={`${label} ${formatPercent(value)}`}>
      <div className="relative h-[22px] w-[5px] overflow-hidden rounded-full" style={{ background: "var(--lb-track)" }}>
        <div className="absolute inset-x-0 bottom-0 rounded-full" style={{ height: `${clamp(value, 4, 100)}%`, background: usageColor(value), transition: "height 600ms cubic-bezier(0.2, 0.8, 0.2, 1)" }} />
      </div>
      {showValue && (
        <div className="leading-[1.1] tabular-nums" style={{ fontSize: "calc(var(--lb-small) - 1px)" }}>
          <div className="lb-muted">{label}</div>
          <div>{formatPercent(value)}</div>
        </div>
      )}
    </div>
  );
}

function ServiceRow({ s, t }: { s: ServerService; t: Translate }) {
  const detail = [s.status, s.restarts ? `↻ ${s.restarts}` : ""].filter(Boolean).join(" · ");
  return (
    <div className="flex min-w-0 items-center gap-2 py-[3px]" style={{ fontSize: "var(--lb-small)" }}>
      <span className="h-[7px] w-[7px] shrink-0 rounded-full" style={{ background: "var(--lb-red)" }} />
      <span className="min-w-0 flex-1 truncate font-semibold">{s.name}</span>
      <span className="shrink-0 lb-muted">{s.kind}</span>
      <span className="max-w-[50%] shrink-0 truncate" style={{ color: "var(--lb-red)" }} title={s.restarts ? `${s.status} · ${t("server.restarts", { n: s.restarts })}` : s.status}>{detail}</span>
    </div>
  );
}

function ServerPanel({ d, error, t }: { d: ServerData; error: string | null; t: Translate }) {
  const [busy, setBusy] = useState(false);
  const expected = d.services.filter((s) => s.expected);
  const down = expected.filter((s) => !s.up);
  const up = expected.filter((s) => s.up).sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || a.name.localeCompare(b.name));
  const stopped = d.services.filter((s) => !s.expected);
  const facts = [
    d.uptimeSec !== null ? t("server.uptime", { time: formatUptime(d.uptimeSec, t) }) : "",
    d.load.length ? t("server.load", { load: d.load.map((l) => formatDecimal(l, 2)).join(" / ") }) : "",
    d.cores ? t("server.cores", { n: d.cores }) : "",
  ].filter(Boolean);
  const meters: Array<{ label: string; value: number | null; detail?: string }> = [
    { label: t("server.cpu"), value: d.cpuPercent },
    { label: t("server.memory"), value: percent(d.memory), detail: t("server.of", { used: formatGb(d.memory.used / GIB), total: formatGb(d.memory.total / GIB) }) },
    { label: t("server.disk"), value: percent(d.disk), detail: t("server.of", { used: formatGb(d.disk.used / GIB), total: formatGb(d.disk.total / GIB) }) },
  ];
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="truncate font-semibold">{d.label}</div>
          <div className="lb-muted" style={{ fontSize: "var(--lb-small)" }}>{facts.join(" · ")}</div>
        </div>
        <button
          className="lb-icon-btn lb-focus h-7 w-7 shrink-0"
          title={t("server.refresh")}
          aria-label={t("server.refresh")}
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void ipc.refreshProvider("server").finally(() => setBusy(false));
          }}
        >
          <RefreshCw size={13} className={busy ? "animate-spin" : ""} />
        </button>
      </div>
      {error && (
        <div className="rounded-lg px-2 py-1.5" style={{ background: "var(--lb-card)", color: "var(--lb-red)", fontSize: "var(--lb-small)" }}>
          {t("server.unreachable")} · {error}
        </div>
      )}
      <div className="flex flex-col gap-2">
        {meters.map((m) => (
          <div key={m.label} style={{ fontSize: "var(--lb-small)" }}>
            <div className="mb-1 flex items-baseline gap-2">
              <span className="font-semibold">{m.label}</span>
              <span className="lb-muted">{m.detail}</span>
              <span className="ml-auto tabular-nums">{m.value === null ? "—" : formatPercent(m.value)}</span>
            </div>
            <ProgressBar value={m.value ?? 0} color={usageColor(m.value ?? 0)} />
          </div>
        ))}
      </div>
      <div>
        <div className="mb-1 flex items-baseline gap-2" style={{ fontSize: "var(--lb-small)" }}>
          <span className="font-semibold">{t("server.services")}</span>
          <span className="lb-muted">{t("server.servicesUp", { up: up.length, total: expected.length })}</span>
        </div>
        {down.map((s) => (
          <ServiceRow key={`${s.kind}:${s.name}`} s={s} t={t} />
        ))}
        <div className="flex max-h-[190px] flex-wrap gap-1 overflow-y-auto pt-1">
          {up.map((s) => (
            <span
              key={`${s.kind}:${s.name}`}
              className="flex max-w-full items-center gap-1 rounded-full px-2 py-[2px]"
              style={{ background: "var(--lb-card)", fontSize: "calc(var(--lb-small) - 1px)" }}
              title={`${s.kind} · ${s.status}`}
            >
              <span className="h-[5px] w-[5px] shrink-0 rounded-full" style={{ background: "var(--lb-green)" }} />
              <span className="truncate">{s.name}</span>
            </span>
          ))}
        </div>
        {stopped.length > 0 && (
          <div className="mt-1 lb-muted" style={{ fontSize: "calc(var(--lb-small) - 1px)" }} title={stopped.map((s) => s.name).join(", ")}>
            {stopped.length === 1 ? t("server.stoppedOne") : t("server.stopped", { n: stopped.length })}
          </div>
        )}
      </div>
    </div>
  );
}

export function ServerWidget({ span }: WidgetProps) {
  const { t } = useI18n();
  const preview = usePreview();
  const view = useProvider<ServerData>("server");
  const [open, setOpen] = useState(false);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const glyph = (
    <div className="flex h-[22px] w-[22px] items-center justify-center rounded-[7px]" style={{ background: "var(--lb-accent)" }}>
      <Server size={13} color="#fff" />
    </div>
  );
  if (!view.data) {
    return <ProviderState span={span} providerId="server" glyph={glyph} name={t("widget.server.name")} status={view.status} error={view.error} tab="integrations" />;
  }
  const d = view.data;
  // An error next to data means the last answer is stale: the server (or its agent) is unreachable.
  const unreachable = view.status === "error";
  const state = health(d, unreachable);
  const down = d.services.filter((s) => s.expected && !s.up).length;
  const expected = d.services.filter((s) => s.expected).length;
  const status = unreachable ? t("server.unreachable") : down > 0 ? t("server.down", { n: down }) : t("server.servicesUp", { up: expected, total: expected });
  const gauges = [
    { label: t("server.cpu"), value: d.cpuPercent ?? 0 },
    { label: t("server.ram"), value: percent(d.memory) },
    { label: t("server.disk"), value: percent(d.disk) },
  ];
  const title = [d.label, status, ...gauges.map((g) => `${g.label} ${formatPercent(g.value)}`)].join(" · ");
  const icon = (
    <div className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-[7px]" style={{ background: HEALTH_COLOR[state] }}>
      <Server size={13} color="#fff" />
    </div>
  );
  return (
    <>
      <WidgetCard
        span={span}
        cardRef={cardRef}
        title={title}
        alert={state === "ok" ? null : state}
        onClick={preview ? undefined : () => setOpen((o) => !o)}
        className={preview ? "" : "cursor-pointer"}
        fit="value"
      >
        <div className={`flex min-w-0 items-center gap-2 ${span === "1x1" ? "" : "w-full"}`}>
          {icon}
          {span === "1x1" ? (
            <span className="font-semibold tabular-nums" style={state === "ok" ? undefined : { color: HEALTH_COLOR[state] }}>
              {unreachable ? "!" : down > 0 ? `${down}↓` : formatPercent(gauges[0].value)}
            </span>
          ) : (
            <>
              <div className="min-w-0 flex-1 leading-tight">
                <div className="truncate font-semibold">{d.label}</div>
                <div className="truncate" style={{ fontSize: "var(--lb-small)", color: state === "critical" ? "var(--lb-red)" : undefined }}>
                  <span className={state === "critical" ? "" : "lb-muted"}>{status}</span>
                </div>
              </div>
              <div className="flex shrink-0 items-end gap-1.5">
                {gauges.map((g) => (
                  <Gauge key={g.label} label={g.label} value={g.value} showValue={span === "3x1"} />
                ))}
              </div>
            </>
          )}
        </div>
      </WidgetCard>
      <Popover anchor={cardRef} open={open} onClose={() => setOpen(false)} width={340} testId="server-flyout">
        <ServerPanel d={d} error={unreachable ? view.error : null} t={t} />
      </Popover>
    </>
  );
}
