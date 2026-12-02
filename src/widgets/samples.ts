// Sample payloads used for live miniature previews in the widget picker when a provider has
// no data yet (unconfigured). Shapes match the backend exactly.

import type {
  AiUsageData,
  ApiCounterData,
  CryptoData,
  CurrencyData,
  FortnightData,
  GithubOverviewData,
  LinearData,
  OpenCodeData,
  ResendData,
  SupabaseData,
  ServerData,
  StocksData,
  CalendarData,
  GithubData,
  GmailData,
  LeetcodeData,
  MediaState,
  PrayerData,
  ProviderId,
  RevenueData,
  SocialData,
  TelemetrySample,
  WeatherData,
} from "../types/winglass";

const hours = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();

/** Prayer day around the clock: Asr 18 minutes away, like the backend's simulation. */
function samplePrayer(): PrayerData {
  const at = (min: number) => {
    const d = new Date(Date.now() + min * 60_000);
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  };
  const times = [at(-500), at(-410), at(-160), at(18), at(150), at(240)];
  const day = (offset: number) => ({ date: new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10), times, iqama: ["+20", "+10", "+10", "+5", "+10"] });
  return { source: "mawaqit", name: "Mosquée", city: "Strasbourg", method: 3, days: [day(0), day(1)], offline: false };
}

const ai = (provider: string, tiers: Array<[string, string, number, number]>): AiUsageData => ({
  provider,
  plan: null,
  tiers: tiers.map(([key, label, percent, resetH]) => ({ key, label, percent, resetsAt: hours(resetH), windowSeconds: null })),
});

const revenue = (provider: string, total: number): RevenueData => {
  const daily = Array.from({ length: 30 }, (_, i) => (total / 30) * (0.7 + 0.6 * ((Math.sin(i * 1.7) + 1.2) / 2.2)));
  return { provider, currency: "USD", total30d: total, previous30d: total / 1.31, net30d: total * 0.97, deltaPercent: 31, daily, goal: 15000 };
};

const social = (handle: string, followers: number, delta: number, metric: SocialData["metric"] = "followers"): SocialData => ({
  followers,
  deltaToday: delta,
  handle,
  metric,
});

export const SAMPLE_PROVIDER_DATA: Partial<Record<ProviderId, unknown>> = {
  claude: ai("Claude", [
    ["five_hour", "Session", 42, 2],
    ["seven_day", "Weekly", 87, 40],
    ["seven_day_opus", "Opus", 31, 40],
  ]),
  chatgpt: ai("ChatGPT", [
    ["primary_window", "5h", 38, 3],
    ["secondary_window", "Weekly", 54, 90],
  ]),
  gemini: ai("Gemini", [
    ["pro", "Pro", 62, 9],
    ["flash", "Flash", 18, 9],
  ]),
  grok: { ...ai("Grok", [["credits", "Credits", 57, 0]]), balance: 21.4, budget: 50, currency: "USD" },
  deepseek: { ...ai("DeepSeek", [["credits", "Credits", 24, 0]]), balance: 37.9, budget: 50, currency: "USD" },
  glm: ai("GLM", [
    ["tokens", "5h", 24, 4],
    ["mcp", "MCP", 12, 280],
  ]),
  stripe: revenue("Stripe", 3012),
  polar: revenue("Polar", 8551),
  dodo: revenue("Dodo Payments", 1180),
  shopify: revenue("Shopify", 2140),
  lemonsqueezy: revenue("Lemon Squeezy", 1320),
  paddle: revenue("Paddle", 1880),
  gumroad: revenue("Gumroad", 640),
  crypto: {
    pairs: [
      { symbol: "BTCUSDT", base: "BTC", quote: "USDT", price: 97_412.5, changePercent: 2.41, high: 98_100, low: 94_870, line: Array.from({ length: 48 }, (_, i) => 96_000 + 900 * Math.sin(i / 5) + 300 * Math.cos(i / 2)) },
      { symbol: "ETHUSDT", base: "ETH", quote: "USDT", price: 3_612.8, changePercent: -1.12, high: 3_701, low: 3_580, line: Array.from({ length: 48 }, (_, i) => 3_640 - 30 * Math.sin(i / 6)) },
      { symbol: "SOLUSDT", base: "SOL", quote: "USDT", price: 231.4, changePercent: 4.86, high: 233, low: 219, line: Array.from({ length: 48 }, (_, i) => 222 + i * 0.2 + 2 * Math.sin(i / 3)) },
    ],
  } satisfies CryptoData,
  stocks: {
    quotes: [
      { symbol: "AAPL", name: "Apple Inc.", currency: "USD", price: 241.18, previousClose: 238.02, changePercent: 1.33, line: Array.from({ length: 40 }, (_, i) => 238 + i * 0.08 + Math.sin(i / 3)) },
      { symbol: "MSFT", name: "Microsoft Corporation", currency: "USD", price: 452.6, previousClose: 455.9, changePercent: -0.72, line: Array.from({ length: 40 }, (_, i) => 456 - i * 0.08 + Math.sin(i / 4)) },
      { symbol: "NVDA", name: "NVIDIA Corporation", currency: "USD", price: 141.9, previousClose: 138.4, changePercent: 2.53, line: Array.from({ length: 40 }, (_, i) => 138.5 + i * 0.09 + 0.6 * Math.sin(i / 2)) },
    ],
  } satisfies StocksData,
  plausible: { label: "example.com", daily: [380, 402, 455, 470, 431, 360, 344, 418, 449, 501, 523, 488, 402, 395], week: 3176, previousWeek: 2842, change: 11.75 } satisfies FortnightData,
  dub: { label: "Dub", daily: [110, 98, 140, 151, 120, 90, 87, 122, 131, 160, 149, 138, 101, 99], week: 900, previousWeek: 796, change: 13.07 } satisfies FortnightData,
  resend: { sent: 1284, delivered: 1261, bounced: 9 } satisfies ResendData,
  linear: {
    assigned: 7,
    inProgress: 2,
    issues: [
      { id: "ENG-142", title: "Dock flickers on wake", url: "https://linear.app", state: "In Progress", started: true, priority: 2 },
      { id: "ENG-151", title: "Calendar sync button", url: "https://linear.app", state: "In Progress", started: true, priority: 3 },
      { id: "ENG-160", title: "Pin Store apps", url: "https://linear.app", state: "Todo", started: false, priority: 1 },
    ],
  } satisfies LinearData,
  supabase: { project: "abcd1234", healthy: true, requests: 184_220, services: [{ name: "db", healthy: true, status: "ACTIVE_HEALTHY" }, { name: "auth", healthy: true, status: "ACTIVE_HEALTHY" }] } satisfies SupabaseData,
  github_overview: { login: "octocat", openPrs: 4, reviewRequests: 2, stars: 1380, notifications: 7 } satisfies GithubOverviewData,
  opencode: { sessionTokens: 412_000, weekTokens: 6_840_000, weekCost: 18.4, sessions: 23, topModel: "claude-sonnet-5-5" } satisfies OpenCodeData,
  currency: { base: "USD", rates: { USD: 1, EUR: 0.948, GBP: 0.786, JPY: 150.2, CHF: 0.882, CAD: 1.402 }, updated: 0 } satisfies CurrencyData,
  datafast: revenue("DataFast", 2980),
  gmail: { unread: 4, today: 9, account: "you@example.com" } satisfies GmailData,
  x: social("@winglass", 12480, 37),
  youtube: social("winglass", 48210, 112, "subscribers"),
  instagram: social("@winglass", 9031, 14),
  tiktok: social("@winglass", 23640, 85),
  github: {
    login: "octocat",
    weeks: Array.from({ length: 52 }, (_, w) =>
      Array.from({ length: 7 }, (_, d) => {
        const x = Math.sin((w * 7 + d) * 12.9898) * 43758.5453;
        const r = x - Math.floor(x);
        return r < 0.28 ? 0 : Math.floor(r * 14);
      }),
    ),
    total: 1873,
    notifications: 7,
    notificationsMore: false,
  } satisfies GithubData,
  leetcode: { username: "winglass", solved: 412, easy: 160, medium: 210, hard: 42, streak: 14, maxStreak: 61 } satisfies LeetcodeData,
  api_counter: { value: 128_400, deltaToday: 2314, label: "API calls" } satisfies ApiCounterData,
  server: {
    label: "my-server",
    host: "my-server",
    uptimeSec: 2_493_124,
    cores: 8,
    cpuPercent: 23.5,
    load: [1.8, 2.1, 2.4],
    memory: { used: 15.1 * 1024 ** 3, total: 22.9 * 1024 ** 3 },
    disk: { used: 165.9 * 1024 ** 3, total: 192.9 * 1024 ** 3 },
    services: ["caddy", "docker", "api", "app-1", "app-2", "app-3"].map((name, i) => ({
      name,
      kind: i < 2 ? "systemd" : i === 2 ? "pm2" : "docker",
      up: true,
      expected: true,
      status: i < 2 ? "active" : i === 2 ? "online" : "Up 4 days",
      restarts: null,
    })),
  } satisfies ServerData,
  weather: {
    city: "New York",
    unit: "F",
    current: 36,
    code: 1,
    isDay: true,
    feelsLike: 31,
    humidity: 62,
    wind: 12,
    rainChance: 20,
    high: 38,
    low: 29,
    hourly: Array.from({ length: 12 }, (_, i) => ({
      time: new Date(Date.now() + i * 3_600_000).toISOString().slice(0, 13) + ":00",
      temp: 36 - Math.round(i * 0.3),
      code: i < 4 ? 1 : 3,
      precip: i * 5,
    })),
    daily: Array.from({ length: 7 }, (_, i) => ({
      date: new Date(Date.now() + i * 86_400_000).toISOString().slice(0, 10),
      code: [2, 1, 3, 61, 2, 0, 1][i],
      high: 38 - (i % 3),
      low: 29 - (i % 2),
    })),
  } satisfies WeatherData,
  prayer: samplePrayer(),
  calendar: {
    events: [
      {
        uid: "sample-1",
        title: "Design review",
        start: new Date(Date.now() + 5 * 60_000).toISOString(),
        end: new Date(Date.now() + 35 * 60_000).toISOString(),
        allDay: false,
        location: "Zoom",
        url: null,
        calendar: "Work",
      },
    ],
  } satisfies CalendarData,
};

export const SAMPLE_MEDIA: MediaState = {
  available: true,
  title: "Midnight City",
  artist: "M83",
  album: "Hurry Up, We're Dreaming",
  status: "Playing",
  sourceApp: "Liner.exe",
  isLiner: true,
  sourceName: "Liner",
  thumbnail: null,
  canNext: true,
  canPrevious: true,
  durationMs: 244_000,
  positionMs: 97_000,
  positionAt: Date.now(),
  canSeek: true,
};

export function sampleTelemetry(): TelemetrySample[] {
  const now = Date.now();
  return Array.from({ length: 40 }, (_, i) => ({
    ts: now - (40 - i) * 1000,
    cpuPercent: 22 + 14 * Math.sin(i / 4) + 6 * Math.sin(i * 1.3),
    ramUsedGb: 11.2 + Math.sin(i / 9) * 0.4,
    ramTotalGb: 32,
    ramPercent: 35 + Math.sin(i / 9) * 1.2,
    cpuTempC: 54 + 5 * Math.sin(i / 6),
    netUpBps: 40_000 + 30_000 * Math.abs(Math.sin(i / 3)),
    netDownBps: 900_000 + 700_000 * Math.abs(Math.sin(i / 5)),
    hasBattery: true,
    batteryPercent: 81,
    charging: false,
    diskFreeGb: 1281,
    diskTotalGb: 1863,
    keyboardLayout: "ENG",
    radios: { wifi: true, bluetooth: true, hotspot: false },
    networkType: "wifi" as const,
    networkAdapter: "Wi-Fi",
    gpuPercent: 18 + 12 * Math.abs(Math.sin(i / 5)),
    vramUsedGb: 3.1 + Math.sin(i / 8) * 0.3,
    vramTotalGb: 8,
  }));
}
