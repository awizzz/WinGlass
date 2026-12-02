// Dock profiles: several sets of widgets, one click to switch. Profiles live in the database (the
// notes table, under one id); the dock itself applies a switch through the `winglass:layout` event,
// since a layout saved from the dock window is ignored by its own change listener.

import { Check, Layers, Plus, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Popover, WidgetCard } from "../components/ui";
import { useI18n } from "../i18n";
import { errorMessage, ipc } from "../lib/ipc";
import type { LayoutItem, WidgetProps } from "../types/winglass";
import { newInstance, sanitizeLayout } from "./WidgetRegistry";

const NOTE_ID = "fork.dockProfiles";

interface Profiles {
  active: string;
  layouts: Record<string, LayoutItem[]>;
}

async function load(): Promise<Profiles> {
  const raw = await ipc.getNote(NOTE_ID).catch(() => "");
  try {
    const parsed = JSON.parse(raw) as Profiles;
    if (parsed && typeof parsed.active === "string" && parsed.layouts && typeof parsed.layouts === "object") return parsed;
  } catch {
    // First use: start from the dock as it is.
  }
  const current = sanitizeLayout(await ipc.getLayout());
  return { active: "", layouts: { "": current } };
}

/** Every profile keeps this tile, or the way back would be gone. */
function withSwitcher(layout: LayoutItem[], switcher: LayoutItem): LayoutItem[] {
  return layout.some((item) => item.widgetId === "profiles") ? layout : [...layout, { ...switcher, instanceId: newInstance("profiles").instanceId }];
}

export function ProfilesWidget({ span, instance, preview }: WidgetProps) {
  const { t } = useI18n();
  const [profiles, setProfiles] = useState<Profiles | null>(null);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement | null>(null);
  const label = (n: string) => n || t("profiles.main");

  useEffect(() => {
    if (!preview) void load().then(setProfiles);
  }, [preview]);

  const save = async (next: Profiles) => {
    setProfiles(next);
    await ipc.saveNote(NOTE_ID, JSON.stringify(next));
  };

  const switchTo = async (target: string) => {
    if (!profiles || target === profiles.active) return setOpen(false);
    try {
      // Keep what the current profile looks like now, then show the other one.
      const current = sanitizeLayout(await ipc.getLayout());
      const next = withSwitcher(sanitizeLayout(profiles.layouts[target]), instance);
      await save({ active: target, layouts: { ...profiles.layouts, [profiles.active]: current, [target]: next } });
      window.dispatchEvent(new CustomEvent("winglass:layout", { detail: next }));
      setOpen(false);
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const create = async () => {
    const n = name.trim();
    if (!profiles || !n || n in profiles.layouts) return;
    const current = sanitizeLayout(await ipc.getLayout());
    await save({ active: n, layouts: { ...profiles.layouts, [profiles.active]: current, [n]: current } });
    setName("");
  };

  const remove = (n: string) => {
    if (!profiles || n === profiles.active) return;
    const layouts = { ...profiles.layouts };
    delete layouts[n];
    void save({ ...profiles, layouts });
  };

  const names = profiles ? Object.keys(profiles.layouts) : [];
  return (
    <>
      <WidgetCard span={span} cardRef={ref} title={error ?? t("profiles.title", { name: label(profiles?.active ?? "") })} onClick={preview ? undefined : () => setOpen((o) => !o)} className={preview ? "" : "cursor-pointer"} fit="value">
        <div className={`flex items-center gap-2 ${span === "1x1" ? "" : "w-full"}`}>
          <Layers size={16} className="shrink-0" />
          <div className="min-w-0 leading-tight">
            <div className="truncate font-semibold">{preview ? t("profiles.main") : label(profiles?.active ?? "")}</div>
            {span !== "1x1" && <div className="truncate lb-muted" style={{ fontSize: "var(--lb-small)" }}>{names.length > 1 ? t("profiles.count", { n: names.length }) : t("profiles.one")}</div>}
          </div>
        </div>
      </WidgetCard>
      <Popover anchor={ref} open={open} onClose={() => setOpen(false)} width={260}>
        <div className="mb-1.5 font-semibold">{t("profiles.heading")}</div>
        <div className="flex flex-col">
          {names.map((n) => (
            <div key={n} className="flex items-center gap-1">
              <button className="flex min-w-0 flex-1 items-center gap-2 rounded-md border-none bg-transparent px-2 py-1.5 text-left hover:bg-[var(--lb-card)]" onClick={() => void switchTo(n)}>
                <span className="w-3 shrink-0">{n === profiles?.active && <Check size={12} />}</span>
                <span className="truncate">{label(n)}</span>
              </button>
              {n !== profiles?.active && n !== "" && (
                <button className="lb-icon-btn h-6 w-6 shrink-0" aria-label={t("profiles.delete")} title={t("profiles.delete")} onClick={() => remove(n)}>
                  <X size={12} />
                </button>
              )}
            </div>
          ))}
        </div>
        <form
          className="mt-2 flex items-center gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            void create();
          }}
        >
          <input
            className="lb-focus min-w-0 flex-1 rounded-md border-none px-2 py-1 outline-none"
            style={{ background: "var(--lb-card)" }}
            placeholder={t("profiles.newName")}
            value={name}
            maxLength={24}
            onChange={(e) => setName(e.target.value)}
          />
          <button type="submit" className="lb-icon-btn h-7 w-7 shrink-0" aria-label={t("profiles.create")} title={t("profiles.create")} disabled={!name.trim()}>
            <Plus size={13} />
          </button>
        </form>
        <div className="mt-1.5 lb-muted" style={{ fontSize: "calc(var(--lb-small) - 1px)" }}>{t("profiles.hint")}</div>
      </Popover>
    </>
  );
}
