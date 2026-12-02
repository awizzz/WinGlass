// Developer and analytics tiles: Plausible and Dub (this week against the last, 14-day line),
// Resend (emails this week), Linear (issues assigned to you), Supabase (requests and health),
// GitHub overview, OpenCode usage from local history, and two AI plans on one tile.

import { BarChart3, Database, GitPullRequest, Link2, Mail, SquareKanban, Star, Terminal } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { BrandGlyph, Popover, ProviderState, Sparkline, WidgetCard, usageColor } from "../components/ui";
import { useHub } from "../engine/DataHub";
import { getLocale, useI18n } from "../i18n";
import { formatCount, formatMoney, formatPercent, formatResetIn } from "../lib/format";
import { ipc } from "../lib/ipc";
import { useLocalState, useNow, usePreview, useProvider } from "../lib/hooks";
import type { AiUsageData, FortnightData, GithubOverviewData, LinearData, OpenCodeData, ProviderId, ResendData, SupabaseData, WidgetProps } from "../types/winglass";
import { SAMPLE_PROVIDER_DATA } from "./samples";

const Glyph = ({ icon: Icon, bg }: { icon: typeof Mail; bg: string }) => (
  <div className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-[7px]" style={{ background: bg }}>
    <Icon size={13} color="#fff" />
  </div>
);

function Change({ value }: { value: number }) {
  const up = value >= 0;
  return (
    <span className="font-semibold tabular-nums" style={{ color: up ? "var(--lb-green)" : "var(--lb-red)" }}>
      {up ? "▲" : "▼"} {formatPercent(Math.abs(value))}
    </span>
  );
}

/** Tiles that open a page on click: nothing happens in the widget picker. */
function useOpener(url: string | null) {
  const preview = usePreview();
  return preview || !url ? undefined : () => void ipc.openTarget(url).catch(() => undefined);
}

// ---------------------------------------------------------------- Plausible / Dub

function FortnightTile({ span, id, name, unit, glyph, url }: WidgetProps & { id: ProviderId; name: string; unit: "visitors" | "clicks"; glyph: ReactNode; url: (d: FortnightData) => string }) {
  const { t } = useI18n();
  const view = useProvider<FortnightData>(id);
  const open = useOpener(view.data ? url(view.data) : null);
  if (!view.data) return <ProviderState span={span} providerId={id} glyph={glyph} name={name} status={view.status} error={view.error} />;
  const d = view.data;
  const caption = unit === "visitors" ? t("dev.visitorsWeek") : t("dev.clicksWeek");
  return (
    <WidgetCard span={span} title={view.error ?? `${name} · ${d.label}`} onClick={open} className={open ? "cursor-pointer" : ""}>
      <div className="flex w-full min-w-0 items-center gap-2">
        {glyph}
        <div className="min-w-0 leading-tight">
          <div className="truncate font-semibold tabular-nums" style={{ fontSize: "var(--lb-large)" }}>{formatCount(d.week)}</div>
          <div className="truncate lb-muted" style={{ fontSize: "var(--lb-small)" }}>{span === "1x1" ? caption : span === "3x1" ? `${d.label} · ${caption}` : caption}</div>
        </div>
        {span !== "1x1" && (
          <div className="ml-auto flex shrink-0 flex-col items-end gap-0.5" style={{ fontSize: "var(--lb-small)" }}>
            <Sparkline values={d.daily} width={span === "3x1" ? 120 : 58} height={16} color={d.change >= 0 ? "var(--lb-green)" : "var(--lb-red)"} />
            <Change value={d.change} />
          </div>
        )}
      </div>
    </WidgetCard>
  );
}

export const PlausibleWidget = (p: WidgetProps) => (
  <FortnightTile {...p} id="plausible" name="Plausible" unit="visitors" glyph={<Glyph icon={BarChart3} bg="#5850EC" />} url={(d) => `https://plausible.io/${encodeURIComponent(d.label)}`} />
);
export const DubWidget = (p: WidgetProps) => <FortnightTile {...p} id="dub" name="Dub" unit="clicks" glyph={<Glyph icon={Link2} bg="#111" />} url={() => "https://app.dub.co"} />;

// ---------------------------------------------------------------- Resend

export function ResendWidget({ span }: WidgetProps) {
  const { t } = useI18n();
  const view = useProvider<ResendData>("resend");
  const glyph = <Glyph icon={Mail} bg="#111" />;
  const open = useOpener("https://resend.com/emails");
  if (!view.data) return <ProviderState span={span} providerId="resend" glyph={glyph} name="Resend" status={view.status} error={view.error} />;
  const d = view.data;
  const rate = d.sent > 0 ? (d.delivered / d.sent) * 100 : 100;
  return (
    <WidgetCard span={span} title={view.error ?? t("dev.resendTitle", { sent: d.sent, delivered: d.delivered, bounced: d.bounced })} onClick={open} className={open ? "cursor-pointer" : ""}>
      <div className="flex w-full min-w-0 items-center gap-2">
        {span !== "1x1" && glyph}
        <div className="min-w-0 leading-tight">
          <div className="truncate font-semibold tabular-nums" style={{ fontSize: "var(--lb-large)" }}>{formatCount(d.sent)}</div>
          <div className="truncate" style={{ fontSize: "var(--lb-small)" }}>
            <span className="lb-muted">{span === "1x1" ? t("dev.sent") : t("dev.sentWeek")} · </span>
            <span className="tabular-nums" style={{ color: usageColor(100 - rate, "var(--lb-green)") }}>{t("dev.delivered", { percent: formatPercent(rate) })}</span>
          </div>
        </div>
      </div>
    </WidgetCard>
  );
}

// ---------------------------------------------------------------- Linear

export function LinearWidget({ span, preview }: WidgetProps) {
  const { t } = useI18n();
  const view = useProvider<LinearData>("linear");
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);
  const glyph = <Glyph icon={SquareKanban} bg="#5E6AD2" />;
  if (!view.data) return <ProviderState span={span} providerId="linear" glyph={glyph} name="Linear" status={view.status} error={view.error} />;
  const d = view.data;
  const first = d.issues[0];
  return (
    <>
      <WidgetCard span={span} cardRef={ref} title={view.error ?? t("dev.linearTitle", { assigned: d.assigned, started: d.inProgress })} onClick={preview ? undefined : () => setOpen((o) => !o)} className={preview ? "" : "cursor-pointer"}>
        <div className="flex w-full min-w-0 items-center gap-2">
          {glyph}
          <div className="min-w-0 leading-tight">
            <div className="truncate font-semibold">
              <span className="tabular-nums">{d.assigned}</span>
              {span !== "1x1" && <span className="font-normal lb-muted" style={{ fontSize: "var(--lb-small)" }}> {t("dev.assigned")}</span>}
            </div>
            <div className="truncate lb-muted" style={{ fontSize: "var(--lb-small)" }}>
              {span === "3x1" && first ? `${first.id} · ${first.title}` : t("dev.inProgress", { n: d.inProgress })}
            </div>
          </div>
        </div>
      </WidgetCard>
      <Popover anchor={ref} open={open} onClose={() => setOpen(false)} width={340}>
        <div className="flex flex-col">
          {d.issues.length === 0 && <div className="lb-muted">{t("dev.noIssues")}</div>}
          {d.issues.map((issue) => (
            <button
              key={issue.id}
              className="flex min-w-0 items-baseline gap-2 rounded-md border-none bg-transparent px-2 py-1.5 text-left hover:bg-[var(--lb-card)]"
              onClick={() => void ipc.openTarget(issue.url).catch(() => undefined)}
            >
              <span className="shrink-0 tabular-nums lb-muted" style={{ fontSize: "var(--lb-small)" }}>{issue.id}</span>
              <span className="min-w-0 flex-1 truncate">{issue.title}</span>
              <span className="shrink-0" style={{ fontSize: "var(--lb-small)", color: issue.started ? "var(--lb-accent)" : "var(--lb-faint)" }}>{issue.state}</span>
            </button>
          ))}
        </div>
      </Popover>
    </>
  );
}

// ---------------------------------------------------------------- Supabase

export function SupabaseWidget({ span, preview }: WidgetProps) {
  const { t } = useI18n();
  const view = useProvider<SupabaseData>("supabase");
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);
  const glyph = <Glyph icon={Database} bg="#3ECF8E" />;
  if (!view.data) return <ProviderState span={span} providerId="supabase" glyph={glyph} name="Supabase" status={view.status} error={view.error} tab="integrations" />;
  const d = view.data;
  const down = d.services.filter((s) => !s.healthy);
  return (
    <>
      <WidgetCard
        span={span}
        cardRef={ref}
        alert={down.length ? "critical" : null}
        title={view.error ?? `Supabase · ${d.project}`}
        onClick={preview ? undefined : () => setOpen((o) => !o)}
        className={preview ? "" : "cursor-pointer"}
      >
        <div className="flex w-full min-w-0 items-center gap-2">
          {span !== "1x1" && glyph}
          <div className="min-w-0 leading-tight">
            <div className="truncate font-semibold tabular-nums">{d.requests === null ? "—" : formatCount(d.requests)}</div>
            <div className="flex items-center gap-1 truncate" style={{ fontSize: "var(--lb-small)" }}>
              <span className="h-[6px] w-[6px] shrink-0 rounded-full" style={{ background: down.length ? "var(--lb-red)" : "var(--lb-green)" }} />
              <span className="truncate lb-muted">{down.length ? t("dev.servicesDown", { n: down.length }) : span === "1x1" ? t("dev.healthy") : t("dev.requestsWeek")}</span>
            </div>
          </div>
        </div>
      </WidgetCard>
      <Popover anchor={ref} open={open} onClose={() => setOpen(false)} width={240}>
        <div className="mb-1 font-semibold">{d.project}</div>
        {d.services.map((s) => (
          <div key={s.name} className="flex items-center gap-2 py-0.5" style={{ fontSize: "var(--lb-small)" }}>
            <span className="h-[7px] w-[7px] rounded-full" style={{ background: s.healthy ? "var(--lb-green)" : "var(--lb-red)" }} />
            <span className="flex-1">{s.name}</span>
            <span className="lb-muted">{s.status}</span>
          </div>
        ))}
        <button className="lb-icon-btn mt-2 h-7 w-full text-[12px] font-semibold" style={{ background: "var(--lb-track)" }} onClick={() => void ipc.openTarget(`https://supabase.com/dashboard/project/${d.project}`)}>
          {t("dev.openDashboard")}
        </button>
      </Popover>
    </>
  );
}

// ---------------------------------------------------------------- GitHub overview

export function GithubOverviewWidget({ span }: WidgetProps) {
  const { t } = useI18n();
  const view = useProvider<GithubOverviewData>("github_overview");
  const glyph = <BrandGlyph id="github" size={22} />;
  const open = useOpener(view.data?.notifications ? "https://github.com/notifications" : "https://github.com/pulls");
  if (!view.data) return <ProviderState span={span} providerId="github_overview" glyph={glyph} name={t("widget.github-overview.name")} status={view.status} error={view.error} />;
  const d = view.data;
  const stats = [
    { icon: Mail, value: d.notifications ?? 0, label: t("dev.notifications"), hot: (d.notifications ?? 0) > 0 },
    { icon: GitPullRequest, value: d.openPrs, label: t("dev.openPrs"), hot: d.reviewRequests > 0 },
    { icon: Star, value: d.stars, label: t("dev.stars"), hot: false },
  ].slice(0, span === "1x1" ? 1 : span === "2x1" ? 2 : 3);
  return (
    <WidgetCard span={span} title={view.error ?? t("dev.githubTitle", { login: d.login, reviews: d.reviewRequests })} onClick={open} className={open ? "cursor-pointer" : ""}>
      <div className="flex w-full min-w-0 items-center gap-2.5">
        {span !== "1x1" && glyph}
        {stats.map(({ icon: Icon, value, label, hot }) => (
          <div key={label} className="flex min-w-0 items-center gap-1" title={label}>
            <Icon size={13} style={{ color: hot ? "var(--lb-accent)" : "var(--lb-muted)" }} />
            <span className="font-semibold tabular-nums">{formatCount(value)}</span>
          </div>
        ))}
      </div>
    </WidgetCard>
  );
}

// ---------------------------------------------------------------- OpenCode

export function OpenCodeWidget({ span }: WidgetProps) {
  const { t } = useI18n();
  const view = useProvider<OpenCodeData>("opencode");
  const glyph = <Glyph icon={Terminal} bg="#1C1C1C" />;
  if (!view.data) return <ProviderState span={span} providerId="opencode" glyph={glyph} name="OpenCode" status={view.status} error={view.error} />;
  const d = view.data;
  const tokens = (n: number) => new Intl.NumberFormat(getLocale(), { notation: "compact", maximumFractionDigits: 1 }).format(n);
  return (
    <WidgetCard span={span} title={view.error ?? t("dev.opencodeTitle", { sessions: d.sessions, cost: formatMoney(d.weekCost, "USD") })}>
      <div className="flex w-full min-w-0 items-center gap-2">
        {span !== "1x1" && glyph}
        <div className="min-w-0 leading-tight">
          <div className="truncate font-semibold tabular-nums">{tokens(d.sessionTokens)}</div>
          <div className="truncate lb-muted" style={{ fontSize: "var(--lb-small)" }}>{t("dev.thisSession")}</div>
        </div>
        {span !== "1x1" && (
          <div className="ml-auto min-w-0 text-right leading-tight" style={{ fontSize: "var(--lb-small)" }}>
            <div className="tabular-nums">{t("dev.weekTokens", { n: tokens(d.weekTokens) })}</div>
            {span === "3x1" && d.topModel && <div className="truncate lb-muted">{d.topModel}</div>}
          </div>
        )}
      </div>
    </WidgetCard>
  );
}

// ---------------------------------------------------------------- two AI plans on one tile

const AI_NAMES: Partial<Record<ProviderId, string>> = { claude: "Claude", chatgpt: "ChatGPT", gemini: "Gemini", grok: "Grok", deepseek: "DeepSeek", glm: "GLM" };

export function AiLimitsWidget({ span, instance, preview }: WidgetProps) {
  const { t } = useI18n();
  const providers = useHub((s) => s.providers);
  const now = useNow(60_000);
  const [pair, setPair] = useLocalState<ProviderId[]>(`winglass.aiLimits.${instance.instanceId}`, ["claude", "chatgpt"]);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);
  const dataOf = (id: ProviderId) => (preview ? SAMPLE_PROVIDER_DATA[id] : providers[id]?.data) as AiUsageData | null | undefined;
  const rows = pair.slice(0, span === "1x1" ? 1 : 2).map((id) => {
    const tiers = dataOf(id)?.tiers ?? [];
    // The tightest limit is the one that matters: the tier closest to running out.
    const tier = [...tiers].sort((a, b) => b.percent - a.percent)[0];
    return { id, tier };
  });
  return (
    <>
      <WidgetCard span={span} cardRef={ref} title={t("widget.ai-limits.name")} onClick={preview ? undefined : () => setOpen((o) => !o)} className={`gap-3 ${preview ? "" : "cursor-pointer"}`}>
        {rows.map(({ id, tier }) => (
          <div key={id} className="flex min-w-0 flex-1 items-center gap-1.5">
            <BrandGlyph id={id} size={20} />
            <div className="min-w-0 leading-tight">
              <div className="truncate font-semibold tabular-nums" style={{ color: tier ? usageColor(tier.percent, "var(--lb-text)") : undefined }}>
                {tier ? formatPercent(tier.percent) : "—"}
              </div>
              <div className="truncate lb-muted" style={{ fontSize: "calc(var(--lb-small) - 1px)" }}>
                {tier?.resetsAt ? formatResetIn(tier.resetsAt, now) : AI_NAMES[id]}
              </div>
            </div>
          </div>
        ))}
      </WidgetCard>
      <Popover anchor={ref} open={open} onClose={() => setOpen(false)} width={260}>
        <div className="mb-1.5 lb-muted" style={{ fontSize: "var(--lb-small)" }}>{t("dev.pickTwo")}</div>
        <div className="flex flex-wrap gap-1.5">
          {(Object.keys(AI_NAMES) as ProviderId[]).map((id) => {
            const on = pair.includes(id);
            return (
              <button
                key={id}
                className="rounded-full border-none px-2.5 py-1"
                style={{ background: on ? "var(--lb-accent)" : "var(--lb-card)", color: on ? "#fff" : undefined, fontSize: "var(--lb-small)" }}
                onClick={() => setPair(on ? pair.filter((p) => p !== id) : [...pair, id].slice(-2))}
              >
                {AI_NAMES[id]}
              </button>
            );
          })}
        </div>
      </Popover>
    </>
  );
}
