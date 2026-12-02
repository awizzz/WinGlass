#!/usr/bin/env node
// Status agent for the WinGlass « Server » widget. Runs on a Linux server, answers
// `GET /status` with CPU, memory, disk, load and the state of Docker containers, PM2 processes
// and chosen systemd units. Read-only, no dependencies, Node 18.15+.
//
// It only listens on localhost: put it behind your reverse proxy (HTTPS) and give the widget the
// public URL plus the token. Every request needs `Authorization: Bearer <token>`.
//
//   WINGLASS_AGENT_TOKEN_FILE  file holding the token (default ~/.config/winglass-agent/token,
//                              created with a random token on first start)
//   WINGLASS_AGENT_PORT        default 3190
//   WINGLASS_AGENT_UNITS       systemd units to report, comma separated (default "")

import { execFile } from "node:child_process";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, statfsSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { cpus, homedir, hostname, loadavg, uptime } from "node:os";
import { dirname, join } from "node:path";

const PORT = Number(process.env.WINGLASS_AGENT_PORT ?? 3190);
const TOKEN_FILE = process.env.WINGLASS_AGENT_TOKEN_FILE ?? join(homedir(), ".config", "winglass-agent", "token");
const UNITS = (process.env.WINGLASS_AGENT_UNITS ?? "").split(",").map((u) => u.trim()).filter(Boolean);
/** Answers are cached this long: a dock polling every minute never makes the server fork much. */
const CACHE_MS = 10_000;
const COMMAND_TIMEOUT_MS = 8_000;

function loadToken() {
  if (!existsSync(TOKEN_FILE)) {
    mkdirSync(dirname(TOKEN_FILE), { recursive: true, mode: 0o700 });
    writeFileSync(TOKEN_FILE, randomBytes(32).toString("base64url") + "\n", { mode: 0o600 });
    console.log(`new token written to ${TOKEN_FILE}`);
  }
  chmodSync(TOKEN_FILE, 0o600);
  const token = readFileSync(TOKEN_FILE, "utf8").trim();
  if (token.length < 32) throw new Error(`${TOKEN_FILE}: token shorter than 32 characters`);
  return createHash("sha256").update(token).digest();
}

const TOKEN_HASH = loadToken();

function authorized(header) {
  const match = /^Bearer (.+)$/.exec(header ?? "");
  if (!match) return false;
  // Hash first so the comparison never leaks the token's length.
  return timingSafeEqual(createHash("sha256").update(match[1].trim()).digest(), TOKEN_HASH);
}

function run(file, args) {
  return new Promise((resolve) => {
    execFile(file, args, { timeout: COMMAND_TIMEOUT_MS, maxBuffer: 8 << 20 }, (err, stdout) => resolve(err ? null : stdout));
  });
}

// CPU load between two /proc/stat samples, refreshed in the background.
let cpuPercent = null;
let lastCpu = null;
function sampleCpu() {
  const fields = readFileSync("/proc/stat", "utf8").split("\n")[0].trim().split(/\s+/).slice(1).map(Number);
  const idle = fields[3] + (fields[4] ?? 0);
  const total = fields.reduce((a, b) => a + b, 0);
  if (lastCpu && total > lastCpu.total) {
    cpuPercent = Math.round((1 - (idle - lastCpu.idle) / (total - lastCpu.total)) * 1000) / 10;
  }
  lastCpu = { idle, total };
}
sampleCpu();
// A first value one second in, then every five.
setTimeout(sampleCpu, 1_000).unref();
setInterval(sampleCpu, 5_000).unref();

function memory() {
  const info = Object.fromEntries(
    readFileSync("/proc/meminfo", "utf8")
      .split("\n")
      .map((line) => /^(\w+):\s+(\d+)/.exec(line))
      .filter(Boolean)
      .map((m) => [m[1], Number(m[2]) * 1024]),
  );
  return { total: info.MemTotal, used: info.MemTotal - info.MemAvailable };
}

function disk(mount = "/") {
  const s = statfsSync(mount);
  const total = s.blocks * s.bsize;
  return { mount, total, used: total - s.bavail * s.bsize };
}

/** "Up 3 days (healthy)" -> true, "(unhealthy)" -> false, otherwise null. */
function dockerHealth(status) {
  if (/\(unhealthy\)/.test(status)) return false;
  if (/\(healthy\)/.test(status)) return true;
  return null;
}

async function dockerServices() {
  const ps = await run("docker", ["ps", "-a", "--format", "{{.ID}}\t{{.Names}}\t{{.State}}\t{{.Status}}"]);
  if (ps === null) return [];
  const rows = ps.trim().split("\n").filter(Boolean).map((line) => line.split("\t"));
  if (rows.length === 0) return [];
  // A container stopped on purpose (no restart policy) is not an incident.
  const inspect = await run("docker", ["inspect", "--format", "{{.Id}}\t{{.HostConfig.RestartPolicy.Name}}", ...rows.map((r) => r[0])]);
  const policies = new Map((inspect ?? "").trim().split("\n").map((l) => l.split("\t")).map(([id, policy]) => [id.slice(0, 12), policy]));
  return rows.map(([id, name, state, status]) => {
    const policy = policies.get(id.slice(0, 12)) ?? "no";
    const running = state === "running";
    return {
      name,
      kind: "docker",
      up: running && dockerHealth(status) !== false,
      expected: running || policy !== "no",
      status,
    };
  });
}

async function pm2Services() {
  const out = await run("pm2", ["jlist"]);
  if (out === null) return [];
  try {
    return JSON.parse(out).map((p) => ({
      name: p.name,
      kind: "pm2",
      up: p.pm2_env?.status === "online",
      expected: p.pm2_env?.status !== "stopped",
      status: p.pm2_env?.status ?? "unknown",
      restarts: p.pm2_env?.restart_time ?? 0,
      since: p.pm2_env?.status === "online" ? p.pm2_env?.pm_uptime ?? null : null,
    }));
  } catch {
    return [];
  }
}

async function systemdServices() {
  if (UNITS.length === 0) return [];
  // `is-active` exits non-zero when a unit is down but still prints one state per unit.
  const states = (await runIgnoringExit("systemctl", ["is-active", ...UNITS])).trim().split("\n");
  return UNITS.map((unit, i) => ({ name: unit, kind: "systemd", up: states[i] === "active", expected: true, status: states[i] ?? "unknown" }));
}

function runIgnoringExit(file, args) {
  return new Promise((resolve) => {
    execFile(file, args, { timeout: COMMAND_TIMEOUT_MS }, (_err, stdout) => resolve(stdout ?? ""));
  });
}

async function collect() {
  const [docker, pm2, systemd] = await Promise.all([dockerServices(), pm2Services(), systemdServices()]);
  return {
    host: hostname(),
    at: Date.now(),
    uptimeSec: Math.round(uptime()),
    cores: cpus().length,
    cpuPercent,
    load: loadavg().map((l) => Math.round(l * 100) / 100),
    memory: memory(),
    disk: disk("/"),
    services: [...systemd, ...pm2, ...docker],
  };
}

let cached = null;
let pending = null;
function status() {
  if (cached && Date.now() - cached.at < CACHE_MS) return Promise.resolve(cached.body);
  pending ??= collect()
    .then((data) => {
      cached = { at: Date.now(), body: JSON.stringify(data) };
      return cached.body;
    })
    .finally(() => {
      pending = null;
    });
  return pending;
}

const server = createServer(async (req, res) => {
  const send = (code, body) => {
    res.writeHead(code, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    res.end(body);
  };
  if (req.method !== "GET" || req.url !== "/status") return send(404, '{"error":"not found"}');
  if (!authorized(req.headers.authorization)) return send(401, '{"error":"unauthorized"}');
  try {
    send(200, await status());
  } catch (err) {
    send(500, JSON.stringify({ error: String(err?.message ?? err) }));
  }
});

server.listen(PORT, "127.0.0.1", () => console.log(`winglass-agent on 127.0.0.1:${PORT}`));
