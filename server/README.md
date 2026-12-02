# Server agent

`winglass-agent.mjs` feeds the **Server** widget: CPU, memory, disk, load, and whether your Docker containers, PM2 processes and systemd units are up. One file, Node 18.15 or later, no dependencies. It only reads; it never starts or stops anything.

## Run it

```bash
mkdir -p ~/winglass-agent && cp winglass-agent.mjs ~/winglass-agent/
WINGLASS_AGENT_UNITS=caddy,docker pm2 start ~/winglass-agent/winglass-agent.mjs --name winglass-agent
pm2 save
```

On first start it writes a random token to `~/.config/winglass-agent/token` (mode 600). That token goes into WinGlass.

| Variable | Default | |
|---|---|---|
| `WINGLASS_AGENT_PORT` | `3190` | Always bound to 127.0.0.1 |
| `WINGLASS_AGENT_TOKEN_FILE` | `~/.config/winglass-agent/token` | |
| `WINGLASS_AGENT_UNITS` | empty | systemd units to report, comma separated |

Docker and PM2 are read with the agent's own user: run it as the user that owns your PM2 processes and can call `docker ps`. Containers stopped on purpose (no restart policy) are listed apart and never count as down.

## Put it behind HTTPS

The agent answers `GET /status` on localhost only. With Caddy:

```
example.com {
	handle_path /winglass/* {
		reverse_proxy 127.0.0.1:3190
	}
}
```

Then in WinGlass, Settings › Integrations › Server: status URL `https://example.com/winglass/status`, and paste the token.
