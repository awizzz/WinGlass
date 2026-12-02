// Single source of truth for every widget: metadata, allowed spans, category and component.

import {
  Activity,
  Server,
  Layers,
  Battery as BatteryIcon,
  Bell,
  Camera,
  CloudRain,
  Coffee,
  Fuel,
  Image as ImageIcon2,
  Keyboard as KeyboardIcon,
  Monitor,
  Music2,
  CirclePlay,
  SunMoon,
  Trash,
  Wind as WindIcon,
  CircleDot,
  Atom,
  BarChart3,
  Database,
  GitPullRequest,
  Link2,
  MailCheck,
  SquareKanban,
  SquareTerminal,
  Gauge as GaugeIcon,
  Bitcoin,
  CandlestickChart,
  ChartLine,
  Coins,
  ShoppingBag,
  Store,
  Wallet,
  Binary,
  Calendar1,
  CalendarFold,
  CalendarRange,
  CircleGauge,
  Clock4,
  Clock8,
  CloudSun as CloudSunIcon,
  Earth,
  GalleryHorizontal,
  Grip,
  TimerReset,
  AppWindow,
  BatteryFull,
  Bot,
  CalendarDays,
  ClipboardList,
  FileClock,
  GanttChart,
  Mic,
  Sunrise,
  ListOrdered,
  Clock,
  Code,
  Cpu,
  Gpu,
  DollarSign,
  FolderOpen,
  Globe,
  HardDrive,
  Hourglass,
  Keyboard,
  ListTodo,
  Mail,
  MemoryStick,
  Music,
  Network,
  Search,
  Sparkles,
  StickyNote,
  Thermometer,
  Timer,
  ToggleRight,
  Users,
  Watch,
  CloudSun,
  SunMedium,
  Volume2,
  ChevronUp,
  MoonStar,
  Images,
  Usb,
} from "lucide-react";
import type { I18n } from "../i18n";
import { smartFilter } from "../lib/smartSearch";
import type { LayoutItem, Span, WidgetCategory, WidgetDefinition } from "../types/winglass";
import { ChatGptWidget, ClaudeWidget, DeepSeekWidget, GeminiWidget, GlmWidget, GrokWidget } from "./AiUsageWidgets";
import { CalendarWidget } from "./CalendarWidget";
import { ApiCounterWidget, GithubWidget, LeetcodeWidget } from "./DevWidgets";
import { ServerWidget } from "./ServerWidget";
import {
  AnalogMinimalWidget,
  ClockWeatherWidget,
  DateWidget,
  DayNumberWidget,
  DayProgressWidget,
  FlipClockWidget,
  MonthProgressWidget,
  SegmentClockWidget,
  TimerWidget,
  TodayWidget,
  WeekStripWidget,
  WorldTimeWidget,
  YearProgressWidget,
} from "./ClockWidgets";
import {
  CryptoWidget,
  CurrencyWidget,
  GumroadWidget,
  LemonSqueezyWidget,
  PaddleWidget,
  RevenueChartWidget,
  ShopifyWidget,
  StockChartWidget,
  StockWatchlistWidget,
  TotalRevenueWidget,
} from "./MarketWidgets";
import {
  BatteryCoreWidget,
  BatteryDotsWidget,
  BatteryGaugeWidget,
  BatteryRingWidget,
  CpuRingWidget,
  KeepAwakeWidget,
  NotificationsWidget,
  NowPlayingBarWidget,
  NowPlayingMiniWidget,
  OnScreenKeyboardWidget,
  RamRingWidget,
  RecycleBinWidget,
  ScreenshotWidget,
  ShowDesktopWidget,
  ThemeToggleWidget,
  WallpaperGalleryWidget,
  WeatherDetailsWidget,
  WeatherForecastWidget,
  WeatherHourlyWidget,
  WeatherStatusWidget,
} from "./SystemTiles";
import { ProfilesWidget } from "./ProfilesWidget";
import { AiLimitsWidget, DubWidget, GithubOverviewWidget, LinearWidget, OpenCodeWidget, PlausibleWidget, ResendWidget, SupabaseWidget } from "./DevToolsWidgets";
import { MediaController } from "./MediaController";
import { PinnedRunningApps } from "./PinnedRunningApps";
import { DataFastWidget, DodoWidget, PolarWidget, StripeWidget } from "./RevenueWidgets";
import { ScreenTimeWidget } from "./ScreenTimeWidget";
import { GmailWidget, InstagramWidget, TikTokWidget, XWidget, YouTubeWidget } from "./SocialMailWidgets";
import {
  BatteryWidget,
  CpuWidget,
  GpuWidget,
  TopCpuWidget,
  TopRamWidget,
  KeyboardLayoutWidget,
  NetworkWidget,
  QuickTogglesWidget,
  RamWidget,
  StorageWidget,
  TempWidget,
} from "./SystemWidgets";
import {
  ClockWidget,
  PomodoroWidget,
  QuickFoldersWidget,
  QuickNotesWidget,
  StopwatchWidget,
  TodosWidget,
  WorldClocksWidget,
} from "./UtilityWidgets";
import { WeatherWidget } from "./WeatherWidget";
import { PrayerTimesWidget } from "./PrayerTimesWidget";
import { SearchWidget } from "./SearchWidget";
import { VolumeWidget } from "./VolumeWidget";
import { HiddenTrayButton } from "./HiddenTrayButton";
import { BrightnessWidget } from "./BrightnessWidget";
import { ClipboardWidget } from "./ClipboardWidget";
import { MicrophoneWidget, RecentFilesWidget } from "./ActivityWidgets";
import { DayTimelineWidget, SunWidget } from "./DayWidgets";
import { MediaFrameWidget } from "./MediaFrameWidget";
import { UsbEjectWidget } from "./UsbEjectWidget";

const S1: Span[] = ["1x1"];
const S12: Span[] = ["1x1", "2x1"];
const S123: Span[] = ["1x1", "2x1", "3x1"];
const S23: Span[] = ["2x1", "3x1"];

export const WIDGETS: WidgetDefinition[] = [
  { id: "apps", name: "Pinned & Running Apps", description: "Taskbar pins and open windows with focus dots", category: "Apps", sizes: ["auto"], defaultSize: "auto", icon: AppWindow, keywords: ["taskbar", "windows", "launcher", "pinned"], component: PinnedRunningApps },

  { id: "claude", name: "Claude", description: "Session, weekly and Opus usage limits", category: "AI", sizes: S123, defaultSize: "2x1", icon: Sparkles, keywords: ["anthropic", "limits", "usage", "opus"], providerId: "claude", component: ClaudeWidget },
  { id: "chatgpt", name: "ChatGPT", description: "5-hour and weekly Codex/ChatGPT limits", category: "AI", sizes: S123, defaultSize: "2x1", icon: Bot, keywords: ["openai", "codex", "gpt", "usage"], providerId: "chatgpt", component: ChatGptWidget },
  { id: "gemini", name: "Gemini", description: "Pro and Flash quota with reset timers", category: "AI", sizes: S123, defaultSize: "2x1", icon: Sparkles, keywords: ["google", "quota", "flash", "pro"], providerId: "gemini", component: GeminiWidget },
  { id: "grok", name: "Grok", description: "xAI prepaid credits against your budget", category: "AI", sizes: S123, defaultSize: "2x1", icon: Bot, keywords: ["xai", "credits"], providerId: "grok", component: GrokWidget },
  { id: "deepseek", name: "DeepSeek", description: "API balance against your budget", category: "AI", sizes: S123, defaultSize: "2x1", icon: Bot, keywords: ["balance", "credits"], providerId: "deepseek", component: DeepSeekWidget },
  { id: "glm", name: "GLM", description: "Z.ai coding plan 5-hour & MCP quota", category: "AI", sizes: S123, defaultSize: "2x1", icon: Bot, keywords: ["zhipu", "z.ai", "quota"], providerId: "glm", component: GlmWidget },

  { id: "media-frame", name: "Image Frame", description: "Your GIF, WebP or picture in a glass frame, like an AIO cooler screen", category: "Media", sizes: ["auto"], defaultSize: "auto", icon: Images, keywords: ["gif", "image", "photo", "webp", "aio", "cadre", "picture", "loop"], component: MediaFrameWidget },
  { id: "media", name: "Now Playing", description: "Album art and playback controls for any app", category: "Media", sizes: S123, defaultSize: "2x1", icon: Music, keywords: ["music", "spotify", "smtc", "player"], component: MediaController },

  { id: "screen-time", name: "Screen Time", description: "Foreground time today with hourly bars", category: "Productivity", sizes: S123, defaultSize: "2x1", icon: Hourglass, keywords: ["usage", "focus", "apps", "domains"], component: ScreenTimeWidget },
  { id: "calendar", name: "Calendar", description: "Next event and live countdown from ICS feeds", category: "Productivity", sizes: S123, defaultSize: "2x1", icon: CalendarDays, keywords: ["agenda", "ics", "meetings", "google", "outlook"], providerId: "calendar", component: CalendarWidget },
  { id: "pomodoro", name: "Pomodoro", description: "25-minute focus rounds with breaks", category: "Productivity", sizes: S12, defaultSize: "2x1", icon: Timer, keywords: ["focus", "timer"], component: PomodoroWidget },
  { id: "todos", name: "Todos", description: "Checkable tasks saved locally", category: "Productivity", sizes: S123, defaultSize: "2x1", icon: ListTodo, keywords: ["tasks", "checklist"], component: TodosWidget },
  { id: "day-timeline", name: "Day Timeline", description: "Today's events on a line, with a marker for now", category: "Productivity", sizes: S23, defaultSize: "3x1", icon: GanttChart, keywords: ["agenda", "schedule", "today", "journée", "fil", "planning"], providerId: "calendar", component: DayTimelineWidget },
  { id: "clipboard", name: "Clipboard", description: "Recent texts and images; click one to paste it again", category: "Productivity", sizes: S12, defaultSize: "2x1", icon: ClipboardList, keywords: ["copy", "paste", "history", "presse-papiers", "copier", "coller", "historique"], component: ClipboardWidget },
  { id: "notes", name: "Quick Notes", description: "Popover scratchpad saved as you type", category: "Productivity", sizes: S12, defaultSize: "1x1", icon: StickyNote, keywords: ["scratchpad", "memo"], component: QuickNotesWidget },

  { id: "stripe", name: "Stripe", description: "30-day revenue, goal ring and sparkline", category: "Revenue", sizes: S123, defaultSize: "3x1", icon: DollarSign, keywords: ["payments", "mrr", "sales"], providerId: "stripe", component: StripeWidget },
  { id: "polar", name: "Polar", description: "30-day revenue from Polar metrics", category: "Revenue", sizes: S123, defaultSize: "2x1", icon: DollarSign, keywords: ["payments", "sales"], providerId: "polar", component: PolarWidget },
  { id: "dodo", name: "Dodo Payments", description: "30-day succeeded payments", category: "Revenue", sizes: S123, defaultSize: "2x1", icon: DollarSign, keywords: ["payments", "sales"], providerId: "dodo", component: DodoWidget },
  { id: "datafast", name: "DataFast", description: "Attributed revenue from analytics", category: "Revenue", sizes: S123, defaultSize: "2x1", icon: DollarSign, keywords: ["analytics", "revenue"], providerId: "datafast", component: DataFastWidget },

  { id: "gmail", name: "Gmail", description: "Unread count and today's new mail", category: "Social", sizes: S12, defaultSize: "2x1", icon: Mail, keywords: ["email", "inbox"], providerId: "gmail", component: GmailWidget },
  { id: "x", name: "X", description: "Live follower counter", category: "Social", sizes: S12, defaultSize: "1x1", icon: Users, keywords: ["twitter", "followers"], providerId: "x", component: XWidget },
  { id: "youtube", name: "YouTube", description: "Live subscriber counter", category: "Social", sizes: S12, defaultSize: "1x1", icon: Users, keywords: ["subscribers", "channel"], providerId: "youtube", component: YouTubeWidget },
  { id: "instagram", name: "Instagram", description: "Live follower counter", category: "Social", sizes: S12, defaultSize: "1x1", icon: Users, keywords: ["followers", "ig"], providerId: "instagram", component: InstagramWidget },
  { id: "tiktok", name: "TikTok", description: "Live follower counter", category: "Social", sizes: S12, defaultSize: "1x1", icon: Users, keywords: ["followers", "tiktok"], providerId: "tiktok", component: TikTokWidget },

  { id: "github", name: "GitHub", description: "52-week contribution heatmap + notifications", category: "Developer", sizes: S123, defaultSize: "3x1", icon: Code, keywords: ["contributions", "commits", "notifications"], providerId: "github", component: GithubWidget },
  { id: "leetcode", name: "LeetCode", description: "Problems solved and daily streak", category: "Developer", sizes: S12, defaultSize: "2x1", icon: Code, keywords: ["algorithms", "streak"], providerId: "leetcode", component: LeetcodeWidget },
  { id: "api-counter", name: "API Counter", description: "Any JSON endpoint metric", category: "Developer", sizes: S12, defaultSize: "1x1", icon: Activity, keywords: ["webhook", "metric", "json"], providerId: "api_counter", component: ApiCounterWidget },
  { id: "server", name: "Server", description: "CPU, memory, disk and services of your server", category: "Developer", sizes: S123, defaultSize: "2x1", icon: Server, keywords: ["vps", "serveur", "docker", "pm2", "systemd", "uptime", "monitoring"], providerId: "server", component: ServerWidget },
  // Clocks (awizz fork)
  { id: "flip-clock", name: "Flip Clock", description: "Split-flap digits that turn over every minute", category: "Clocks", sizes: ["1x1", "2x1"], defaultSize: "2x1", icon: GalleryHorizontal, keywords: ["flip", "volets", "horloge", "clock", "time", "heure"], component: FlipClockWidget },
  { id: "segment-clock", name: "Segment Clock", description: "The time on a seven-segment LED display", category: "Clocks", sizes: S123, defaultSize: "2x1", icon: Binary, keywords: ["led", "digital", "segments", "réveil", "alarm clock", "heure"], component: SegmentClockWidget },
  { id: "analog-minimal", name: "Analog Minimal", description: "Hands and hour ticks on a black face", category: "Clocks", sizes: ["1x1"], defaultSize: "1x1", icon: Clock8, keywords: ["analog", "analogique", "cadran", "aiguilles", "watch"], component: AnalogMinimalWidget },
  { id: "date", name: "Date", description: "Today's date, set large", category: "Clocks", sizes: S123, defaultSize: "2x1", icon: Calendar1, keywords: ["date", "jour", "today", "week"], component: DateWidget },
  { id: "day-number", name: "Day Number", description: "Today as a tear-off calendar page", category: "Clocks", sizes: ["1x1", "2x1"], defaultSize: "1x1", icon: CalendarFold, keywords: ["calendar", "éphéméride", "page", "jour"], component: DayNumberWidget },
  { id: "world-time", name: "World Time", description: "One more city in big digits, with its offset", category: "Clocks", sizes: ["1x1", "2x1"], defaultSize: "2x1", icon: Earth, keywords: ["time zone", "fuseau", "city", "ville", "world"], component: WorldTimeWidget },
  { id: "today", name: "Today", description: "Weekday, date, time and weather in one tile", category: "Clocks", sizes: ["2x1", "3x1"], defaultSize: "2x1", icon: Clock4, keywords: ["aujourd'hui", "weather", "météo", "date", "time"], component: TodayWidget },
  { id: "week-strip", name: "7 Days", description: "This week as a strip, today highlighted", category: "Clocks", sizes: ["2x1", "3x1"], defaultSize: "2x1", icon: CalendarRange, keywords: ["week", "semaine", "days", "jours"], component: WeekStripWidget },
  { id: "clock-weather", name: "Clock & Weather", description: "Time, date and temperature as three colour blocks", category: "Clocks", sizes: ["2x1", "3x1"], defaultSize: "2x1", icon: CloudSunIcon, keywords: ["weather", "météo", "temperature", "blocks"], component: ClockWeatherWidget },
  { id: "day-progress", name: "Day Progress", description: "How much of today is behind you", category: "Clocks", sizes: S12, defaultSize: "2x1", icon: CircleGauge, keywords: ["progress", "progression", "day", "jour"], component: DayProgressWidget },
  { id: "month-progress", name: "Month Progress", description: "How much of the month is behind you", category: "Clocks", sizes: S12, defaultSize: "2x1", icon: CircleGauge, keywords: ["progress", "progression", "month", "mois"], component: MonthProgressWidget },
  { id: "year-progress", name: "Year Progress", description: "The year as a grid of dots, filling up", category: "Clocks", sizes: S123, defaultSize: "3x1", icon: Grip, keywords: ["progress", "progression", "year", "année", "dots"], component: YearProgressWidget },
  { id: "profiles", name: "Dock Profiles", description: "Several sets of widgets, one click to switch", category: "Apps", sizes: S12, defaultSize: "1x1", icon: Layers, keywords: ["profiles", "profils", "layouts", "workspace", "espace"], component: ProfilesWidget },
  // System tiles (awizz fork)
  { id: "theme-toggle", name: "Theme Toggle", description: "Switch Windows between light and dark mode", category: "System", sizes: S12, defaultSize: "1x1", icon: SunMoon, keywords: ["dark mode", "mode sombre", "light", "clair", "thème"], component: ThemeToggleWidget },
  { id: "notifications", name: "Notifications", description: "Opens the notification centre", category: "System", sizes: S12, defaultSize: "1x1", icon: Bell, keywords: ["notification center", "centre de notifications", "action center"], component: NotificationsWidget },
  { id: "show-desktop", name: "Show Desktop", description: "Hide every window, and bring them back", category: "System", sizes: S12, defaultSize: "1x1", icon: Monitor, keywords: ["desktop", "bureau", "minimize all"], component: ShowDesktopWidget },
  { id: "osk", name: "On-Screen Keyboard", description: "The on-screen keyboard, one click away", category: "System", sizes: S12, defaultSize: "1x1", icon: KeyboardIcon, keywords: ["clavier visuel", "osk", "touch keyboard"], component: OnScreenKeyboardWidget },
  { id: "keep-awake", name: "Keep Awake", description: "Keep the PC and screen from sleeping", category: "System", sizes: S12, defaultSize: "1x1", icon: Coffee, keywords: ["caffeine", "veille", "sleep", "awake"], component: KeepAwakeWidget },
  { id: "battery-ring", name: "Battery Ring", description: "Charge as a ring round the number", category: "System", sizes: ["1x1"], defaultSize: "1x1", icon: BatteryIcon, keywords: ["battery", "batterie", "ring"], component: BatteryRingWidget },
  { id: "battery-dots", name: "Battery Dots", description: "A dot-matrix battery", category: "System", sizes: S12, defaultSize: "1x1", icon: CircleDot, keywords: ["battery", "batterie", "dots"], component: BatteryDotsWidget },
  { id: "battery-gauge", name: "Battery Gauge", description: "A fuel gauge, E to F", category: "System", sizes: ["1x1"], defaultSize: "1x1", icon: Fuel, keywords: ["battery", "batterie", "gauge", "jauge"], component: BatteryGaugeWidget },
  { id: "battery-core", name: "Battery Core", description: "An energy core with twelve cells lit to the charge", category: "System", sizes: ["1x1"], defaultSize: "1x1", icon: Atom, keywords: ["battery", "batterie", "core"], component: BatteryCoreWidget },
  { id: "cpu-ring", name: "CPU Ring", description: "Processor load as a ring", category: "System", sizes: S12, defaultSize: "1x1", icon: Cpu, keywords: ["cpu", "processeur", "ring"], component: CpuRingWidget },
  { id: "ram-ring", name: "RAM Ring", description: "Memory in use as a ring", category: "System", sizes: S12, defaultSize: "1x1", icon: MemoryStick, keywords: ["ram", "mémoire", "memory", "ring"], component: RamRingWidget },
  { id: "recycle-bin", name: "Recycle Bin", description: "What the bin holds, and a click to empty it", category: "Utilities", sizes: S12, defaultSize: "1x1", icon: Trash, keywords: ["corbeille", "trash", "empty", "vider"], component: RecycleBinWidget },
  { id: "screenshot", name: "Screenshot", description: "Capture the screen, a window or a region", category: "Utilities", sizes: S12, defaultSize: "1x1", icon: Camera, keywords: ["capture", "snip", "screenshot", "écran"], component: ScreenshotWidget },
  { id: "weather-hourly", name: "Hourly", description: "The weather for the next hours", category: "Utilities", sizes: S123, defaultSize: "2x1", icon: CloudRain, keywords: ["météo", "weather", "hourly", "heures"], providerId: "weather", component: WeatherHourlyWidget },
  { id: "weather-forecast", name: "Today & Forecast", description: "Today next to the next days", category: "Utilities", sizes: ["2x1", "3x1"], defaultSize: "3x1", icon: CloudRain, keywords: ["météo", "prévisions", "forecast", "week"], providerId: "weather", component: WeatherForecastWidget },
  { id: "weather-details", name: "Weather Details", description: "Wind, rain and the day's range", category: "Utilities", sizes: S123, defaultSize: "2x1", icon: WindIcon, keywords: ["météo", "vent", "wind", "pluie", "rain"], providerId: "weather", component: WeatherDetailsWidget },
  { id: "weather-status", name: "Weather Status", description: "The conditions in words, with your city", category: "Utilities", sizes: S12, defaultSize: "2x1", icon: CloudRain, keywords: ["météo", "conditions", "weather"], providerId: "weather", component: WeatherStatusWidget },
  { id: "wallpapers", name: "Wallpaper Gallery", description: "Bing's pictures of the day, one click to set as wallpaper", category: "Utilities", sizes: S123, defaultSize: "2x1", icon: ImageIcon2, keywords: ["fond d'écran", "wallpaper", "bing", "background"], component: WallpaperGalleryWidget },
  { id: "media-mini", name: "Now Playing Mini", description: "One round play button with the track's progress", category: "Media", sizes: ["1x1"], defaultSize: "1x1", icon: CirclePlay, keywords: ["music", "musique", "play", "mini"], component: NowPlayingMiniWidget },
  { id: "media-bar", name: "Now Playing Bar", description: "The track with a progress bar and skip", category: "Media", sizes: ["2x1", "3x1"], defaultSize: "2x1", icon: Music2, keywords: ["music", "musique", "progress", "bar"], component: NowPlayingBarWidget },
  // Developers and analytics (awizz fork)
  { id: "ai-limits", name: "AI Limits", description: "Two AI plans on one tile, with when each limit resets", category: "AI", sizes: S12, defaultSize: "2x1", icon: GaugeIcon, keywords: ["claude", "chatgpt", "gemini", "limits", "limites", "quota"], component: AiLimitsWidget },
  { id: "opencode", name: "OpenCode", description: "Tokens this session and this week, from OpenCode's history on this PC", category: "AI", sizes: S123, defaultSize: "2x1", icon: SquareTerminal, keywords: ["opencode", "tokens", "cli", "agent"], providerId: "opencode", component: OpenCodeWidget },
  { id: "plausible", name: "Plausible", description: "Visitors this week against the last, with 14 days of traffic", category: "Developer", sizes: S123, defaultSize: "2x1", icon: BarChart3, keywords: ["analytics", "visiteurs", "traffic", "site"], providerId: "plausible", component: PlausibleWidget },
  { id: "dub", name: "Dub", description: "Clicks on your Dub links this week", category: "Developer", sizes: S123, defaultSize: "2x1", icon: Link2, keywords: ["links", "liens", "clicks", "short links"], providerId: "dub", component: DubWidget },
  { id: "resend", name: "Resend", description: "Emails sent this week and how many were delivered", category: "Developer", sizes: S12, defaultSize: "2x1", icon: MailCheck, keywords: ["email", "deliverability", "transactional"], providerId: "resend", component: ResendWidget },
  { id: "linear", name: "Linear", description: "Issues assigned to you and what's in progress", category: "Developer", sizes: S123, defaultSize: "2x1", icon: SquareKanban, keywords: ["issues", "tickets", "tasks", "sprint"], providerId: "linear", component: LinearWidget },
  { id: "supabase", name: "Supabase", description: "API requests on your project, and its health", category: "Developer", sizes: S12, defaultSize: "2x1", icon: Database, keywords: ["database", "postgres", "backend", "health"], providerId: "supabase", component: SupabaseWidget },
  { id: "github-overview", name: "GitHub Overview", description: "Notifications, open pull requests and stars", category: "Developer", sizes: S123, defaultSize: "2x1", icon: GitPullRequest, keywords: ["github", "pull requests", "stars", "notifications", "reviews"], providerId: "github_overview", component: GithubOverviewWidget },
  // Markets and stores (awizz fork)
  { id: "crypto", name: "Crypto", description: "A coin's price, its 24-hour change and the day's line, from Binance", category: "Markets", sizes: S123, defaultSize: "2x1", icon: Bitcoin, keywords: ["bitcoin", "btc", "eth", "binance", "crypto", "coin"], providerId: "crypto", component: CryptoWidget },
  { id: "stock-chart", name: "Stock Chart", description: "One ticker with today's line", category: "Markets", sizes: S123, defaultSize: "2x1", icon: CandlestickChart, keywords: ["stocks", "bourse", "actions", "ticker", "nasdaq", "yahoo"], providerId: "stocks", component: StockChartWidget },
  { id: "stock-watchlist", name: "Stock Watchlist", description: "Your tickers at a glance", category: "Markets", sizes: ["2x1", "3x1"], defaultSize: "3x1", icon: ChartLine, keywords: ["stocks", "bourse", "actions", "watchlist", "suivi"], providerId: "stocks", component: StockWatchlistWidget },
  { id: "currency", name: "Currency", description: "Convert between currencies at today's rates", category: "Markets", sizes: S12, defaultSize: "2x1", icon: Coins, keywords: ["devise", "taux", "exchange", "convert", "euro", "dollar"], providerId: "currency", component: CurrencyWidget },
  { id: "shopify", name: "Shopify", description: "Net sales, last 30 days", category: "Revenue", sizes: S123, defaultSize: "2x1", icon: ShoppingBag, keywords: ["store", "boutique", "sales", "ventes"], providerId: "shopify", component: ShopifyWidget },
  { id: "lemonsqueezy", name: "Lemon Squeezy", description: "Revenue after tax and refunds, 30 days", category: "Revenue", sizes: S123, defaultSize: "2x1", icon: Store, keywords: ["lemon", "store", "sales"], providerId: "lemonsqueezy", component: LemonSqueezyWidget },
  { id: "paddle", name: "Paddle", description: "Earnings from Paddle transactions, 30 days", category: "Revenue", sizes: S123, defaultSize: "2x1", icon: Store, keywords: ["payments", "saas", "sales"], providerId: "paddle", component: PaddleWidget },
  { id: "gumroad", name: "Gumroad", description: "What you kept from Gumroad sales, 30 days", category: "Revenue", sizes: S123, defaultSize: "2x1", icon: Store, keywords: ["creator", "sales", "ventes"], providerId: "gumroad", component: GumroadWidget },
  { id: "total-revenue", name: "Total Revenue", description: "Every connected store over 30 days, and the month's pace against your goal", category: "Revenue", sizes: S123, defaultSize: "3x1", icon: Wallet, keywords: ["revenue", "revenu", "total", "goal", "objectif", "mrr"], component: TotalRevenueWidget },
  { id: "revenue-chart", name: "Revenue Chart", description: "One store or all of them as a 14-day line", category: "Revenue", sizes: ["2x1", "3x1"], defaultSize: "2x1", icon: ChartLine, keywords: ["chart", "courbe", "graph", "revenue", "week"], component: RevenueChartWidget },
  { id: "timer", name: "Timer", description: "A countdown with saved lengths", category: "Clocks", sizes: S12, defaultSize: "1x1", icon: TimerReset, keywords: ["countdown", "minuteur", "compte à rebours", "minuterie"], component: TimerWidget },

  { id: "quick-toggles", name: "Quick Toggles", description: "Wi-Fi, Bluetooth, Hotspot and Focus", category: "System", sizes: S23, defaultSize: "2x1", icon: ToggleRight, keywords: ["wifi", "bluetooth", "hotspot", "dnd", "radio"], component: QuickTogglesWidget },
  { id: "cpu", name: "CPU", description: "Processor load sparkline", category: "System", sizes: S123, defaultSize: "1x1", icon: Cpu, keywords: ["processor", "load"], component: CpuWidget },
  { id: "ram", name: "Memory", description: "RAM in use", category: "System", sizes: S123, defaultSize: "1x1", icon: MemoryStick, keywords: ["ram", "memory"], component: RamWidget },
  { id: "mic", name: "Microphone", description: "Mute switch, live level and which app is listening", category: "System", sizes: S12, defaultSize: "2x1", icon: Mic, keywords: ["microphone", "micro", "mute", "sourdine", "couper", "call", "appel"], component: MicrophoneWidget },
  { id: "top-cpu", name: "Top CPU", description: "The apps using the most processor right now", category: "System", sizes: S23, defaultSize: "2x1", icon: ListOrdered, keywords: ["processes", "processus", "task manager", "gestionnaire"], component: TopCpuWidget },
  { id: "top-ram", name: "Top RAM", description: "The apps using the most memory right now", category: "System", sizes: S23, defaultSize: "2x1", icon: ListOrdered, keywords: ["processes", "processus", "memory", "mémoire"], component: TopRamWidget },
  { id: "gpu", name: "GPU", description: "Graphics load and video memory", category: "System", sizes: S123, defaultSize: "1x1", icon: Gpu, keywords: ["graphics", "vram", "video", "carte graphique"], component: GpuWidget },
  { id: "cpu-temp", name: "CPU Temp", description: "Thermal zone temperature", category: "System", sizes: S123, defaultSize: "1x1", icon: Thermometer, keywords: ["temperature", "thermal"], component: TempWidget },
  { id: "network", name: "Network", description: "Upload and download throughput", category: "System", sizes: S123, defaultSize: "2x1", icon: Network, keywords: ["bandwidth", "speed", "internet"], component: NetworkWidget },
  { id: "battery", name: "Battery", description: "Charge level and charging state", category: "System", sizes: S12, defaultSize: "1x1", icon: BatteryFull, keywords: ["power", "charge"], component: BatteryWidget },
  { id: "storage", name: "Free Storage", description: "Free space on the system drive", category: "System", sizes: S12, defaultSize: "1x1", icon: HardDrive, keywords: ["disk", "space", "drive"], component: StorageWidget },
  { id: "hidden-tray", name: "Hidden Icons", description: "The ^ chevron: background tray apps (Riot, Discord, AMD…) in a popup", category: "System", sizes: ["auto"], defaultSize: "auto", icon: ChevronUp, keywords: ["tray", "notification area", "systray", "background", "icônes cachées", "zone de notification", "riot", "discord"], component: HiddenTrayButton },
  { id: "usb", name: "USB Eject", description: "Removable and external drives with one-click safe removal", category: "System", sizes: ["auto"], defaultSize: "auto", icon: Usb, keywords: ["usb", "eject", "éjecter", "clé", "drive", "safely remove", "retirer"], component: UsbEjectWidget },
  { id: "brightness", name: "Brightness", description: "Screen brightness: laptop panel and DDC/CI monitors", category: "System", sizes: S12, defaultSize: "1x1", icon: SunMedium, keywords: ["luminosité", "écran", "display", "monitor", "ddc", "backlight"], component: BrightnessWidget },
  { id: "volume", name: "Volume", description: "System volume, mute and output device", category: "System", sizes: S12, defaultSize: "1x1", icon: Volume2, keywords: ["sound", "audio", "speaker", "mute", "son", "haut-parleur", "sourdine"], component: VolumeWidget },
  { id: "keyboard", name: "Keyboard Layout", description: "Active input language (ENG / FRA)", category: "System", sizes: S1, defaultSize: "1x1", icon: Keyboard, keywords: ["language", "input", "ime"], component: KeyboardLayoutWidget },

  { id: "clock", name: "Clock", description: "Local time and date", category: "Utilities", sizes: S12, defaultSize: "1x1", icon: Clock, keywords: ["time", "date"], component: ClockWidget },
  { id: "search", name: "Search", description: "Search and launch installed apps, or open a URL", category: "Utilities", sizes: S23, defaultSize: "2x1", icon: Search, keywords: ["launcher", "start", "find"], component: SearchWidget },
  { id: "world-clocks", name: "World Clocks", description: "NYC, LDN, TYO analog + digital", category: "Utilities", sizes: S123, defaultSize: "3x1", icon: Globe, keywords: ["time zones", "clocks"], component: WorldClocksWidget },
  { id: "weather", name: "Weather", description: "Conditions, hourly and 7-day forecast (Open-Meteo)", category: "Utilities", sizes: S123, defaultSize: "2x1", icon: CloudSun, keywords: ["forecast", "temperature", "météo", "prévisions"], providerId: "weather", component: WeatherWidget },
  { id: "prayer", name: "Prayer Times", description: "Next prayer, countdown and adhan alerts (Mawaqit or city)", category: "Utilities", sizes: S123, defaultSize: "2x1", icon: MoonStar, keywords: ["prière", "salat", "adhan", "mawaqit", "mosquée", "mosque", "islam", "aladhan"], providerId: "prayer", component: PrayerTimesWidget },
  { id: "recent", name: "Recently Opened", description: "Your latest files and folders, one click to reopen", category: "Utilities", sizes: S12, defaultSize: "2x1", icon: FileClock, keywords: ["recent", "files", "fichiers", "récents", "documents"], component: RecentFilesWidget },
  { id: "sun", name: "Sunrise & Sunset", description: "From your weather location, computed on this PC", category: "Utilities", sizes: S123, defaultSize: "2x1", icon: Sunrise, keywords: ["sun", "soleil", "lever", "coucher", "daylight", "jour"], component: SunWidget },
  { id: "folders", name: "Quick Folders", description: "Downloads, Screenshots, Recent, Recycle Bin", category: "Utilities", sizes: S123, defaultSize: "2x1", icon: FolderOpen, keywords: ["explorer", "files", "downloads"], component: QuickFoldersWidget },
  { id: "stopwatch", name: "Stopwatch", description: "Start, pause and reset", category: "Utilities", sizes: S12, defaultSize: "1x1", icon: Watch, keywords: ["timer", "lap"], component: StopwatchWidget },
];

export const CATEGORIES: WidgetCategory[] = ["Apps", "AI", "Media", "Productivity", "Revenue", "Social", "Developer", "System", "Utilities", "Clocks", "Markets"];

const BY_ID = new Map(WIDGETS.map((w) => [w.id, w]));

export function getWidget(id: string): WidgetDefinition | undefined {
  return BY_ID.get(id);
}

/** Localized display name; the registry's English `name` is the fallback. */
export function widgetName(def: WidgetDefinition, i18n: I18n): string {
  return i18n.td(`widget.${def.id}.name`, def.name);
}

export function widgetDescription(def: WidgetDefinition, i18n: I18n): string {
  return i18n.td(`widget.${def.id}.desc`, def.description);
}

export function categoryLabel(category: WidgetCategory | "All", i18n: I18n): string {
  return i18n.td(`category.${category}`, category);
}

/** Case- and accent-insensitive ("meteo" finds "Météo"). */
/** Matches the localized name / description / category as well as the English ones and keywords. */
export function searchWidgets(query: string, category: WidgetCategory | "All", i18n: I18n): WidgetDefinition[] {
  const inCategory = WIDGETS.filter((w) => category === "All" || w.category === category);
  if (!query.trim()) return inCategory;
  // Synonyms, typos, any word order (lib/smartSearch); English names / keywords always searchable too.
  return smartFilter(inCategory, query, (w) => [widgetName(w, i18n), widgetDescription(w, i18n), categoryLabel(w.category, i18n), w.name, w.description, w.category, ...w.keywords]);
}

export function newInstance(widgetId: string, span?: Span): LayoutItem {
  const def = getWidget(widgetId);
  return {
    instanceId: `${widgetId}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    widgetId,
    span: span && def?.sizes.includes(span) ? span : def?.defaultSize ?? "1x1",
  };
}

export const DEFAULT_LAYOUT: LayoutItem[] = [
  { instanceId: "apps-default", widgetId: "apps", span: "auto" },
  { instanceId: "search-default", widgetId: "search", span: "2x1" },
  { instanceId: "media-default", widgetId: "media", span: "2x1" },
  { instanceId: "claude-default", widgetId: "claude", span: "2x1" },
  { instanceId: "calendar-default", widgetId: "calendar", span: "2x1" },
  { instanceId: "cpu-default", widgetId: "cpu", span: "1x1" },
  { instanceId: "weather-default", widgetId: "weather", span: "2x1" },
  { instanceId: "volume-default", widgetId: "volume", span: "1x1" },
  { instanceId: "hidden-tray-default", widgetId: "hidden-tray", span: "auto" },
  { instanceId: "clock-default", widgetId: "clock", span: "1x1" },
];

/** Drop unknown widgets / invalid spans from a stored layout. */
export function sanitizeLayout(items: LayoutItem[] | null | undefined): LayoutItem[] {
  if (!Array.isArray(items)) return DEFAULT_LAYOUT;
  const seen = new Set<string>();
  const out: LayoutItem[] = [];
  for (const item of items) {
    const def = item && getWidget(item.widgetId);
    if (!def || !item.instanceId || seen.has(item.instanceId)) continue;
    seen.add(item.instanceId);
    out.push({ ...item, span: def.sizes.includes(item.span) ? item.span : def.defaultSize });
  }
  return out;
}
