// Shared TypeScript contracts between the Rust backend and every winglass window.

import type { ComponentType } from "react";
import type { LucideIcon } from "lucide-react";

// ---------------------------------------------------------------- themes & sizes

export type ThemeId = "liquid-glass" | "matte-glass" | "midnight" | "white" | "black";
/** Extra small · Small (`compact`, its historic id) · Medium · Large. */
export type SizePreset = "xs" | "compact" | "medium" | "large";
export type DockPosition = "bottom" | "top" | "left" | "right";
export type TaskbarMode = "native" | "auto_hide" | "completely_hidden";
export type Language = "fr" | "en" | "es" | "ar" | "de" | "tr" | "ja" | "pt" | "it" | "ru" | "ko" | "zh";
/** « Window Animation Style » (genie.rs `Style`): "none" = instant, no transition at all. */
export type WindowAnimationStyle = "genie" | "warp" | "pop" | "glide" | "none";
export type GlassTint = "clear" | "azure" | "violet" | "mint" | "smoke" | "rose" | "amber" | "ocean";

export interface ThemeTokens {
  id: ThemeId;
  scheme: "dark" | "light";
  surface: string;
  border: string;
  card: string;
  /** Hairline drawn inside every widget card. */
  cardBorder: string;
  cardHover: string;
  text: string;
  muted: string;
  faint: string;
  track: string;
  backdrop: string;
  menu: string;
  shadow: string;
  usesGlassShader: boolean;
}

export interface SizeTokens {
  id: SizePreset;
  height: number;
  /** Vertical capsule padding (card height = height − 2 × padding). */
  padding: number;
  /** Horizontal capsule padding (along the bar). */
  padX: number;
  gap: number;
  unit: number;
  radius: number;
  cardRadius: number;
  icon: number;
  font: number;
  small: number;
  large: number;
}

// ---------------------------------------------------------------- settings (mirrors storage/settings.rs)

export interface WorldClock {
  label: string;
  timeZone: string;
}

export interface AutomationSettings {
  preMeetingPause: { enabled: boolean; minutes: number };
  aiLimitWarning: { enabled: boolean; thresholdPercent: number; criticalPercent: number; horizonHours: number };
  revenueMilestone: { enabled: boolean; milestones: number[] };
  renewalReminder: { enabled: boolean; hours: number; keywords: string[] };
}

export interface ProviderSettings {
  leetcodeUsername: string;
  githubUsername: string;
  xUsername: string;
  youtubeChannelId: string;
  instagramUserId: string;
  tiktokUsername: string;
  gmailAddress: string;
  apiCounterUrl: string;
  apiCounterJsonPath: string;
  apiCounterLabel: string;
  serverUrl: string;
  serverLabel: string;
  cryptoPairs: string[];
  stockTickers: string[];
  shopifyDomain: string;
  plausibleSite: string;
  plausibleUrl: string;
  supabaseProjectRef: string;
  weatherLatitude: number;
  weatherLongitude: number;
  weatherCity: string;
  weatherFahrenheit: boolean;
  revenueGoal: number;
  deepseekBudget: number;
  grokBudget: number;
  useLocalCliCredentials: boolean;
  pollMinutes: number;
}

export interface Settings {
  theme: ThemeId;
  size: SizePreset;
  position: DockPosition;
  monitor: string | null;
  taskbarMode: TaskbarMode;
  hideOnFullscreen: boolean;
  /** Over a fullscreen app, a still cursor resting 650 ms at the docked edge peeks the dock (off by default). */
  fullscreenDwellReveal: boolean;
  /** « Masquer automatiquement le dock »: slides away when the cursor leaves, back at the screen edge. */
  autoHideDock: boolean;
  /** macOS genie when a dock window minimizes / restores; off = Windows' own animation. */
  macosWindowAnimation: boolean;
  windowAnimationStyle: WindowAnimationStyle;
  /** Dock glass tint (shader ambient palette); cover-art colours take over while Ambiance Musique plays. */
  glassTint: GlassTint;
  /** First-launch Setup Wizard finished (false only on a fresh install). */
  hasCompletedSetup: boolean;
  simulation: boolean;
  doNotDisturb: boolean;
  launchAtLogin: boolean;
  /** « Mode économie (PC peu puissant) »: glass at 15 fps, slower hardware sampling. On by default on a low-end PC. */
  ecoMode: boolean;
  accent: string;
  language: Language;
  /** « Clair ↔ Givré »: 0 ultra-clear optical glass .. 1 deep matte frost (liquid-glass themes). */
  glassFrostLevel: number;
  /** « Mode Clear »: no bar background, each widget floats in its own capsule. */
  clearMode: boolean;
  /** « Ambiance Musique »: soft glow tinted by the playing track's cover art. */
  musicAmbiance: boolean;
  /** Dock corner radius in px; cards stay concentric (radius − padding). */
  dockRadius: number;
  /** Fork: open-app indicator under dock icons. */
  appIndicator?: "classic" | "dot" | "large" | "line";
  /** Fork: dock app icon size. */
  appIconSize?: "small" | "medium" | "large";
  /** Fork: no dragging widgets or the dock. */
  lockDock?: boolean;
  /** Fork: the Windows button at the start of the dock. */
  showStartButton?: boolean;
  /** Fork: maximized windows stop above the dock. */
  reserveSpace?: boolean;
  /** Fork: Win+1 … Win+0 open the dock's apps. */
  appHotkeys?: boolean;
  /** Liquid-glass refraction multiplier, 0.5 .. 2 (1 = calibrated). */
  glassRefraction: number;
  pomodoroFocusMinutes: number;
  pomodoroBreakMinutes: number;
  worldClocks: WorldClock[];
  automations: AutomationSettings;
  providers: ProviderSettings;
  prayer: PrayerSettings;
}

export type PrayerKey = "fajr" | "sunrise" | "dhuhr" | "asr" | "maghrib" | "isha";

export interface PrayerSettings {
  source: "mawaqit" | "city";
  mosqueSlug: string;
  mosqueName: string;
  city: string;
  latitude: number;
  longitude: number;
  /** Aladhan method: 3 MWL, 12 UOIF, 2 ISNA, 4 Umm al-Qura. */
  method: number;
  /** 0 (off), 5, 10 or 15. */
  reminderMinutes: number;
  alerts: PrayerKey[];
  chime: boolean;
  nativeToasts: boolean;
}

export interface PrayerDay {
  date: string;
  /** "HH:MM" in PrayerKey order. */
  times: string[];
  /** Mawaqit iqama for the 5 prayers: "+10" or "HH:MM". */
  iqama: string[] | null;
}

export interface PrayerData {
  source: "mawaqit" | "city";
  name: string;
  city: string;
  method: number;
  days: PrayerDay[];
  offline: boolean;
}

export interface GeoPlace {
  name: string;
  country: string;
  admin: string;
  latitude: number;
  longitude: number;
}

export interface Mosque {
  slug: string;
  name: string;
  location: string;
}

export interface DockLayout {
  position: DockPosition;
  dockHeight: number;
  popoverSpace: number;
  edgeMargin: number;
  scaleFactor: number;
  monitorName: string | null;
}

// ---------------------------------------------------------------- widgets

export type Span = "1x1" | "2x1" | "3x1" | "auto";

export type WidgetCategory =
  | "Apps"
  | "AI"
  | "Media"
  | "Productivity"
  | "Revenue"
  | "Social"
  | "Developer"
  | "System"
  | "Utilities"
  | "Clocks"
  | "Markets";

export interface LayoutItem {
  instanceId: string;
  widgetId: string;
  span: Span;
}

export interface WidgetProps {
  instance: LayoutItem;
  span: Span;
  preview?: boolean;
}

export interface WidgetDefinition {
  id: string;
  name: string;
  description: string;
  category: WidgetCategory;
  sizes: Span[];
  defaultSize: Span;
  icon: LucideIcon;
  keywords: string[];
  providerId?: ProviderId;
  component: ComponentType<WidgetProps>;
}

// ---------------------------------------------------------------- providers

export type ProviderId =
  | "claude"
  | "chatgpt"
  | "gemini"
  | "grok"
  | "deepseek"
  | "glm"
  | "stripe"
  | "polar"
  | "dodo"
  | "datafast"
  | "gmail"
  | "x"
  | "youtube"
  | "instagram"
  | "tiktok"
  | "github"
  | "leetcode"
  | "api_counter"
  | "weather"
  | "calendar"
  | "prayer"
  | "server"
  | "crypto"
  | "stocks"
  | "currency"
  | "shopify"
  | "lemonsqueezy"
  | "paddle"
  | "gumroad"
  | "plausible"
  | "dub"
  | "resend"
  | "linear"
  | "supabase"
  | "github_overview"
  | "opencode";

export type ProviderStatus = "unconfigured" | "ok" | "error" | "simulated";

export interface ProviderResult<T = unknown> {
  id: ProviderId;
  status: ProviderStatus;
  data: T | null;
  error: string | null;
  fetchedAt: number;
}

export interface UsageTier {
  key: string;
  label: string;
  percent: number;
  resetsAt: string | null;
  windowSeconds: number | null;
}

export interface AiUsageData {
  provider: string;
  plan: string | null;
  tiers: UsageTier[];
  balance?: number;
  budget?: number;
  currency?: string;
}

export interface RevenueData {
  provider: string;
  currency: string;
  total30d: number;
  previous30d: number;
  net30d: number;
  deltaPercent: number;
  daily: number[];
  goal: number;
}

export interface GmailData {
  unread: number;
  today: number;
  account: string;
}

export interface SocialData {
  followers: number;
  deltaToday: number;
  handle: string;
  metric: "followers" | "subscribers";
}

export interface GithubData {
  login: string;
  weeks: number[][];
  total: number;
  notifications: number;
  notificationsMore: boolean;
}

export interface LeetcodeData {
  username: string;
  solved: number;
  easy: number;
  medium: number;
  hard: number;
  streak: number;
  maxStreak: number;
}

export interface ApiCounterData {
  value: number;
  deltaToday: number;
  label: string;
}

export interface ServerUsage {
  used: number;
  total: number;
}

export interface ServerService {
  name: string;
  /** "systemd" | "pm2" | "docker" */
  kind: string;
  up: boolean;
  /** False for a container stopped on purpose (no restart policy): not an incident. */
  expected: boolean;
  status: string;
  restarts: number | null;
}

/** Plausible visitors or Dub clicks: 14 days, oldest first; this week against the one before. */
export interface FortnightData {
  label: string;
  daily: number[];
  week: number;
  previousWeek: number;
  change: number;
}

export interface ResendData {
  sent: number;
  delivered: number;
  bounced: number;
}

export interface LinearIssue {
  id: string;
  title: string;
  url: string;
  state: string;
  started: boolean;
  priority: number;
}

export interface LinearData {
  assigned: number;
  inProgress: number;
  issues: LinearIssue[];
}

export interface SupabaseData {
  project: string;
  healthy: boolean;
  services: { name: string; healthy: boolean; status: string }[];
  /** API requests over the last 7 days, when the usage endpoint answered. */
  requests: number | null;
}

export interface GithubOverviewData {
  login: string;
  openPrs: number;
  reviewRequests: number;
  stars: number;
  notifications: number | null;
}

export interface OpenCodeData {
  sessionTokens: number;
  weekTokens: number;
  weekCost: number;
  sessions: number;
  topModel: string | null;
}

export interface CryptoPair {
  symbol: string;
  base: string;
  quote: string;
  price: number;
  changePercent: number;
  high: number | null;
  low: number | null;
  /** Close prices, quarter-hourly over the last 24 h. */
  line: number[];
}

export interface CryptoData {
  pairs: CryptoPair[];
}

export interface StockQuote {
  symbol: string;
  name: string;
  currency: string;
  price: number;
  previousClose: number | null;
  changePercent: number;
  /** Today's 5-minute closes. */
  line: number[];
}

export interface StocksData {
  quotes: StockQuote[];
}

/** Rates against `base` (USD), from open.er-api.com; `updated` is a Unix time in seconds. */
export interface CurrencyData {
  base: string;
  rates: Record<string, number>;
  updated: number;
}

/** « Server » widget, from server/winglass-agent.mjs. Byte counts for memory and disk. */
export interface ServerData {
  label: string;
  host: string;
  uptimeSec: number | null;
  cores: number | null;
  cpuPercent: number | null;
  load: number[];
  memory: ServerUsage;
  disk: ServerUsage;
  services: ServerService[];
}

export interface WeatherHour {
  time: string;
  temp: number | null;
  code: number | null;
  precip: number | null;
}

export interface WeatherData {
  city: string;
  unit: "F" | "C";
  current: number | null;
  code: number | null;
  isDay: boolean;
  high: number | null;
  low: number | null;
  hourly: WeatherHour[];
  /** 7 days, today first. */
  daily?: WeatherDay[];
  /** Details for the fork's Weather Details tile (wind in km/h, or mph with °F). */
  feelsLike?: number | null;
  humidity?: number | null;
  wind?: number | null;
  rainChance?: number | null;
}

export interface WeatherDay {
  date: string;
  code: number | null;
  high: number | null;
  low: number | null;
}

export interface CalendarEvent {
  uid: string;
  title: string;
  start: string;
  end: string;
  allDay: boolean;
  location: string | null;
  url: string | null;
  calendar: string | null;
  /** Part of a repeating series (RRULE). */
  recurring?: boolean;
}

export interface CalendarData {
  events: CalendarEvent[];
}

// ---------------------------------------------------------------- native data

export interface AppWindow {
  hwnd: number;
  title: string;
  isMinimized: boolean;
  isActive: boolean;
}

export interface AppEntry {
  id: string;
  name: string;
  exePath: string | null;
  iconKey: string;
  pinnedPath: string | null;
  windows: AppWindow[];
  isActive: boolean;
}

/** Taskbar-style hover preview of one app window. */
export interface WindowPreview {
  hwnd: number;
  title: string;
  isMinimized: boolean;
  isActive: boolean;
  /** PNG data URL; null when minimized or nothing could be rendered. */
  thumbnail: string | null;
}

export interface AudioDevice {
  id: string;
  name: string;
  isDefault: boolean;
}

/** Default playback endpoint (WASAPI), pushed as "audio:state" on every change. */
export interface AudioState {
  available: boolean;
  /** 0–100 */
  volume: number;
  muted: boolean;
  deviceId: string;
  deviceName: string;
  devices: AudioDevice[];
}

/** One app in the per-app volume mixer (all of its WASAPI sessions). */
export interface AppAudio {
  pid: number;
  pids: number[];
  exe: string;
  /** Empty for the system-sounds session. */
  name: string;
  iconKey: string;
  isSystem: boolean;
  active: boolean;
  volume: number;
  muted: boolean;
}

/** A notification-area (tray) app, forwarded to its real tray icon on click. */
export interface TrayIcon {
  id: string;
  name: string;
  exe: string;
  /** PNG data URL. */
  iconPng: string | null;
  isHiddenOverflow: boolean;
  /** winglass's own entry: the dock handles Open / Settings / Quit itself. */
  isSelf: boolean;
}

export type TrayAction = "open" | "settings" | "quit";

export type TrayOutcome = "focused" | "invoked" | "launched" | "shown" | "closed" | "terminated" | "stillOpen";

/** A local path typed in the launcher, or one of its completions. */
export interface PathHit {
  path: string;
  name: string;
  isDir: boolean;
  /** The typed path itself (not a completion). */
  exact: boolean;
}

/** A display whose brightness can be changed (WMI panel or DDC/CI monitor). */
export interface BrightnessDisplay {
  id: string;
  name: string;
  internal: boolean;
  percent: number;
}

/** Integrated launcher result (Start Menu / Desktop / packaged Store apps / App Paths). */
export interface AppHit {
  name: string;
  /** .lnk / .url / .exe / `shell:AppsFolder\<AUMID>` — also the icon key. */
  path: string;
  kind: "shortcut" | "packaged" | "app";
  folder: string | null;
}

export interface AccountStatus {
  provider: "claude" | "chatgpt" | "gemini";
  connected: boolean;
  source: "cli" | "manual" | "none";
  cliInstalled: boolean;
  detail: string | null;
}

export interface MediaState {
  available: boolean;
  title: string;
  artist: string;
  album: string;
  status: "Playing" | "Paused" | "Stopped" | "Closed" | "Opened" | "Changing" | "Unknown" | "";
  sourceApp: string;
  isLiner: boolean;
  /** Player name for « Show Spotify » (empty when unknown). */
  sourceName: string;
  thumbnail: string | null;
  canNext: boolean;
  canPrevious: boolean;
  /** Seek bar: 0 when the player reports no timeline. `positionMs` was true at `positionAt` (Unix ms). */
  durationMs: number;
  positionMs: number;
  positionAt: number;
  canSeek: boolean;
}

/** Clipboard history item (`clipboard:changed`). */
export interface ClipItem {
  id: number;
  kind: "text" | "image";
  /** First 400 characters (text items). */
  text: string;
  chars: number;
  /** PNG data URL, at most 240 px (image items). */
  thumb: string | null;
  width: number;
  height: number;
  pinned: boolean;
  at: number;
}

/** « Micro » widget (`mic_state`). */
export interface MicState {
  available: boolean;
  name: string;
  muted: boolean;
  volume: number;
  /** Peak 0..1, non-zero only while some app is capturing. */
  level: number;
  /** Apps capturing right now. */
  inUse: string[];
}

/** Top CPU / Top RAM tiles (`top_processes`). */
export interface TopProcesses {
  cpu: { name: string; percent: number; processes: number }[];
  memory: { name: string; bytes: number; processes: number }[];
}

/** « Récemment ouverts » (`recent_files`). */
export interface RecentItem {
  path: string;
  name: string;
  isDir: boolean;
  openedAt: number;
}

/** Sunrise / sunset (`sun_times`), Unix ms; null in polar night / midnight sun. */
export interface SunDay {
  sunrise: number | null;
  sunset: number | null;
  solarNoon: number;
  polar: "day" | "night" | "";
}
export interface SunTimes {
  today: SunDay;
  tomorrow: SunDay;
}

/** A removable or external USB drive (`usb_drives`); `id` is the device to eject. */
export interface UsbDrive {
  id: string;
  letter: string;
  label: string;
  freeBytes: number;
  totalBytes: number;
}

/** System monitor flyout snapshot (`system_details`). */
export interface SystemDetails {
  cores: number[];
  topMemory: { name: string; bytes: number; processes: number }[];
  drives: { root: string; freeGb: number; totalGb: number }[];
  gpuName: string | null;
}

export interface RadioStatus {
  wifi: boolean | null;
  bluetooth: boolean | null;
  hotspot: boolean | null;
}

export interface TelemetrySample {
  ts: number;
  cpuPercent: number;
  ramUsedGb: number;
  ramTotalGb: number;
  ramPercent: number;
  cpuTempC: number | null;
  netUpBps: number;
  netDownBps: number;
  hasBattery: boolean;
  batteryPercent: number | null;
  charging: boolean;
  diskFreeGb: number;
  diskTotalGb: number;
  keyboardLayout: string;
  radios: RadioStatus;
  /** Interface carrying the default route. */
  networkType: "ethernet" | "wifi" | "disconnected";
  /** Friendly adapter name ("Ethernet", "Wi-Fi 2"…) when connected. */
  networkAdapter: string | null;
  /** Busiest GPU engine (Task Manager's GPU figure); null without GPU counters. */
  gpuPercent: number | null;
  vramUsedGb: number | null;
  vramTotalGb: number | null;
}

export interface ScreenTimeApp {
  app: string;
  domain: string | null;
  seconds: number;
}

export interface ScreenTimeDay {
  day: string;
  totalSeconds: number;
  hourly: number[];
  topApps: ScreenTimeApp[];
}

export interface Todo {
  id: number;
  listId: string;
  text: string;
  done: boolean;
  position: number;
  createdAt: number;
}

// ---------------------------------------------------------------- toasts & events

export type ToastAction =
  | { kind: "open"; target: string }
  | { kind: "window"; label: "settings" | "picker" }
  | { kind: "dismiss" };

export interface ToastSpec {
  id: string;
  title: string;
  subtitle?: string;
  kind?: "calendar" | "ai" | "revenue" | "renewal" | "system" | "prayer";
  actionLabel?: string;
  action?: ToastAction;
  /** Second pill (e.g. « Résilier » next to « Garder »). */
  secondaryLabel?: string;
  secondaryAction?: ToastAction;
  durationMs?: number;
}

export interface UpcomingEvent {
  event: CalendarEvent;
  minutesUntil: number;
  startTimeFormatted: string;
}

export interface CalendarTick {
  now: number;
  upcoming: UpcomingEvent[];
}
