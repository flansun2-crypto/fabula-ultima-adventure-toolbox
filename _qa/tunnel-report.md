# GM-hosted game room — remote reachability lab report

Date: 2026-12-16 (Asia/Shanghai) · Host: this Windows machine · Scope: research only, nothing outside `_qa/tunnel-lab/` was modified.

## TL;DR

- **Cloudflare Quick Tunnel works from this machine, no account, no payment.** Tested end-to-end: public `https://*.trycloudflare.com` URL → local Node server (`ok`) and a WebSocket echo through the tunnel both worked.
- **Required flags here:** `--edge-ip-version 4 --protocol http2`. IPv6 on this host is broken (IPv6 connects time out), and auto-created QUIC/http2 attempts stalled; pinning IPv4 + HTTP/2 succeeded.
- **The Quick Tunnel creation API (`api.trycloudflare.com/tunnel`) is flaky/rate-limited from this IP.** Repeated attempts got `429 error code: 1015` (`Retry-After: 24`) or 15 s client timeouts. A launch flow must retry with backoff; first-attempt failure is normal here.
- **Direct GitHub release download is blocked/slow here**, but the GitHub API asset path worked (55.5 MB in 28 s). Details below.
- **Recommendation:** add an optional `--tunnel` to the room server that (1) finds/bundles `cloudflared.exe`, (2) spawns it with the pinned flags, (3) parses the URL from stderr, (4) **self-checks the public URL before showing it**, (5) prints LAN URL + invite link; plus `--public-url <url>` so a manually-opened tunnel can be handed to the same UI. Show the invite link only after the self-check passes; otherwise show “仍在建立隧道…” and keep the LAN link available.

## Environment / versions

| Item | Result |
|---|---|
| Node / npm | v22.23.4 / 10.9.9 (`C:\Users\1\AppData\Local\Programs\nodejs\`) |
| ssh / curl | `C:\WINDOWS\System32\OpenSSH\ssh.exe`, `C:\WINDOWS\system32\curl.exe` |
| winget | present (not used; no system-wide install per brief) |
| Tunnel tools in PATH | cloudflared, frpc, ngrok, lt, bore, tailscale: **none found** |
| Common install dirs checked | `%LOCALAPPDATA%\Programs\cloudflared`, `%ProgramFiles%\cloudflared`, `%ProgramFiles(x86)%\cloudflared`, `%USERPROFILE%\.cloudflared`, scoop shims, `%APPDATA%\npm`, `%LOCALAPPDATA%\ngrok`: **all absent** |
| Pre-existing on machine | DSH's own bundled `C:\Users\1\.dsh\cloudflared\2026.11.0\win32-x64\cloudflared.exe`; a DSH tunnel process (PID 34448, started 01:52, args `tunnel --config C:\Users\1\.dsh\cloudflare-run\config.yml --url http://127.0.0.1:51887 --no-autoupdate`) was already running and was **not touched**. `cloudflare-run\config.yml` is 0 bytes. |

Lab binary: `_qa/tunnel-lab/cloudflared.exe` (2026.12.0). Hash: `D0E5EA55D46D0D28E5B55029F5A960B08751594634EB75E43652AEEB0082BCBA`. SHA256 not cross-checked against an upstream checksum (GitHub release notes do not publish one in the API response); Authenticode signature is **Valid**, signer `CN="Cloudflare, Inc."`, thumbprint `0B6C68C4BAD79F9AC39E07FE84223FB796D4D0BC`.

## Download path (what worked / what didn't)

- `curl.exe -L https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe` → **failed**: `Failed to connect to github.com:443 after 21082 ms`, 0 bytes, 3 attempts, >300 s. (`github.com` resolved to `57.155.223.240`, TCP:443 looked open to Test-NetConnection but TLS/HTTP from curl dead-ended.)
- `https://api.github.com/repos/cloudflare/cloudflared/releases/latest` worked. Latest tag at test time: `2026.12.0`, asset `cloudflared-windows-amd64.exe` id `827679612`, 55,584,112 bytes.
- Working download: `GET https://api.github.com/repos/cloudflare/cloudflared/releases/assets/827679612` with `Accept: application/octet-stream` (API 302 → `release-assets.githubusercontent.com`). 200, 55,584,112 bytes, 28.2 s, ≈1.97 MB/s.
- `.\cloudflared.exe --version` → `cloudflared version 2026.12.0 (built 2026-12-03T06:32 UTC)`.

## Quick tunnel test (successful run)

Local harness: `server.js` on `127.0.0.1:18765` returning `ok` for `/`, JSON headers on `/host`, and a raw RFC6455 WebSocket echo on `/ws`. Driver: `run-quick.ps1`.

Command actually used:

```
cloudflared.exe tunnel --url http://127.0.0.1:18765 --no-autoupdate --loglevel debug --edge-ip-version 4 --protocol http2
```

Observed timeline (one run, 2026-12-16 15:07:15–15:08:47 +08:00):

| Event | Time |
|---|---|
| Process start | 0 s |
| `https://channels-frequency-stamps-garcia.trycloudflare.com` printed | **4.8 s** |
| `Registered tunnel connection ... location=lax11 protocol=http2` (log) | **≈17 s** |
| Public URL first returned 200 + body `ok` | **68.4 s** (10 polling attempts; each failed attempt waited 4–8 s in curl, so this figure is coarse; the gap between registration and first success looks like Cloudflare-side provisioning/DNS lag) |
| WebSocket `wss://…/ws` echo `hello-through-tunnel` | **ok**, 2.69 s round trip |
| Direct latency samples (6 requests, same host) | 200 in 1.11–1.63 s ×5; **one 10 s timeout** |

What the local origin saw through the tunnel (`GET /host`):

```json
{"host":"channels-frequency-stamps-garcia.trycloudflare.com",
 "xForwardedFor":"39.190.31.114","xForwardedProto":"https",
 "cfRay":"a6abdb56bc1f7296-LAX","cfConnectingIp":"39.190.31.114",
 "remote":"127.0.0.1","method":"GET","url":"/host"}
```

So: the origin sees `Host`/`Origin` = the random `*.trycloudflare.com` hostname, `X-Forwarded-Proto: https`, `CF-Connecting-IP`/`X-Forwarded-For` = player IP, and the TCP peer is `127.0.0.1`. Cloudflare edge used: LAX; caller's egress IP seen by Cloudflare was a China IP. `Cf-Worker: trycloudflare.com` was present in debug logs.

Debug/precheck log also confirmed: DNS Resolution pass, UDP (QUIC) precheck pass, TCP/HTTP2 precheck pass, API reachable, `suggested_protocol=http2`; first connection attempt timed out (`dial tcp 198.41.200.63:7844: i/o timeout`) then the next address registered fine.

## What did NOT work

1. **Default quick tunnel attempt** (no extra flags): `failed to request quick Tunnel: Post "https://api.trycloudflare.com/tunnel": context deadline exceeded (Client.Timeout exceeded while awaiting headers)` after ~15 s, exit 1. This is the creation API, not the edge connection.
2. **Repeated quick-tunnel creation** within a few minutes: `curl -X POST https://api.trycloudflare.com/tunnel` → `HTTP 429`, body `error code: 1015`, `Retry-After: 24`; later POSTs hung until timeout. After a ~30 s wait, POST returned 200 in 4.2 s. **Conclusion: backoff/retry required; do not rapid-retry quick-tunnel creation.**
3. **GitHub release download via github.com** (above).
4. **IPv6**: `curl -6 https://api.trycloudflare.com/` timed out at connect after 7.2 s. Hence the IPv4 pinning.
5. `localtunnel`, `bore`, `ssh -R` (localhost.run/serveo) were **not tested** — the brief says try them only if cloudflared fails, and cloudflared worked. They remain untested alternatives.
6. (Transparency) One orphan Quick Tunnel *reservation* was created by a direct POST while diagnosing the API — no process was ever started for it; it will expire on Cloudflare's side. No servers/tunnels from this lab are left running.

## Recommendation for `room-server.js` / launcher

### CLI surface

- `--tunnel` — spawn cloudflared Quick Tunnel; off by default.
- `--public-url <https://…>` — accept an externally created tunnel URL instead of spawning; same invitation display/API. (Also useful for named tunnels or manual `cloudflared` launches.)
- `--tunnel-protocol <http2|quic|auto>` default `http2`; `--edge-ip-version <4|6|auto>` default `4` on Windows (this host needs it; harmless elsewhere). Optionally only add the flags when `os.platform() === 'win32'` or always — always worked here.
- `--port`, `--host` (bind `0.0.0.0` for LAN play; the tunnel should always target `http://127.0.0.1:<port>`).

### Discovery order for the binary

1. `--cloudflared <path>` / `CLOUDFLARED_PATH` env.
2. `path.join(path.dirname(process.execPath), 'cloudflared.exe')` or app `bin/cloudflared.exe` (bundled in installer).
3. `%LOCALAPPDATA%\cloudflared\cloudflared.exe` (per-user cache written by the downloader; never system-wide, no PATH/registry changes).
4. `where cloudflared` / `which cloudflared` (PATH).
5. Optional last-resort discovery: `%USERPROFILE%\.dsh\cloudflared\*\win32-x64\cloudflared.exe` (only if a DSH install happens to exist; don't depend on it).
6. Download flow: try the GitHub release URL first with a short connect timeout (`https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe`); on failure fall back to the API asset endpoint (metadata → asset id → GET with `Accept: application/octet-stream`). Verify version (`--version` contains `cloudflared version`) and (if possible) Authenticode signer `Cloudflare, Inc.` before use. Store under `%LOCALAPPDATA%\<App>\cloudflared.exe`.

### Spawn / parse / self-check sketch

```js
const { spawn } = require('node:child_process');
const URL_RE = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/;

function startTunnel(exe, port, onState) {
  const args = ['tunnel', '--url', `http://127.0.0.1:${port}`, '--no-autoupdate',
                '--edge-ip-version', '4', '--protocol', 'http2'];
  const child = spawn(exe, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let url = null, buf = '';
  const onData = (d) => {
    buf = (buf + d.toString()).slice(-8192);          // keep tail only
    if (!url) {
      const m = buf.match(URL_RE);
      if (m) { url = m[0]; onState({ tunnel: 'connecting', publicUrl: url }); verify(url); }
    }
  };
  child.stderr.on('data', onData); child.stdout.on('data', onData);
  async function verify(u) {
    const deadline = Date.now() + 120_000;
    while (Date.now() < deadline && !child.killed) {
      try {
        const r = await fetch(u + '/health', { signal: AbortSignal.timeout(4000) });
        if (r.ok) return onState({ tunnel: 'ready', publicUrl: u });  // show invite link now
      } catch {}
      await new Promise(r => setTimeout(r, 2000));
    }
    onState({ tunnel: 'failed' });
  }
  child.on('exit', (code) => onState({ tunnel: 'exited', code }));
  return { child, get url() { return url; } };
}
```

- Print the LAN URL immediately (`http://<LAN-IP>:<port>`), and print the public invite link only on `ready`. If the API returns 429/`error code: 1015` or times out, retry the spawn up to ~4 times with 30 s, 60 s, 60 s waits; never more often than that. Time from launch to usable link can be **5–70+ s** here.
- Cleanup: `child.kill()` on server exit (SIGINT/SIGTERM and `process.on('exit')`); kill on tunnel child exit so no orphan cloudflared stays; on Windows `child.kill()` terminates the process. Consider `--grace-period` is only for clean shutdown; force-kill is acceptable for a quick tunnel.
- State: expose `{ lan: [...], publicUrl, tunnel: 'off|starting|connecting|ready|failed' }` to the UI/invite screen. `--public-url` sets state to ready without spawning.
- Allow the public hostname at the HTTP/WebSocket layer: the request `Host` and browser `Origin` will be the random `https://*.trycloudflare.com` (unless `--public-url` given). Don't hard-code origin allow-lists; accept `*.trycloudflare.com` and LAN IP origins, or omit Origin checks on LAN/tunnel while keeping the room code. Use `X-Forwarded-Proto` to generate `https` links if needed.
- Client IP: through the tunnel the TCP peer is `127.0.0.1`, real IP in `CF-Connecting-IP`/`X-Forwarded-For`. For any bans/rate-limits, trust those headers **only** when `remoteAddress` is loopback; LAN clients can spoof `X-Forwarded-For`.
- Because the tunnel hits the server through loopback while LAN needs a real bind, bind `0.0.0.0` (LAN) and still tunnel `127.0.0.1`. Windows Firewall will prompt once for the LAN bind.

### Security / exposure notes

- Anyone who has the URL can reach the server; Quick Tunnels have **no authentication**. Keep a room code/password, rate-limit join attempts, and don't expose admin/debug endpoints through the tunnel. The URL is random but not a secret to treat as sufficient auth.
- No uptime guarantee (Cloudflare's own warning in the log); using it “in production” is discouraged in Cloudflare's terms. The random URL **changes every start** — invite links from last session are dead next session.
- Consider auto-shortening the invite into a join URL (`https://<url>/?room=CODE`), plus a QR code in the UI (not implemented/tested here).
- Quick Tunnel limit (Cloudflare docs, not measured here): about 200 concurrent in-flight requests; WebSocket connections count as long-lived requests. This is the likely ceiling for simultaneously connected players via one tunnel.

## Caveats specific to mainland-China GMs / players

- **Reachability from players' networks is unverified.** This test only proves the host can reach and serve through `*.trycloudflare.com` (edge LAX) from this network. Different Chinese ISPs/provinces sometimes block or throttle `trycloudflare.com`; players in China may need a fallback or another tunnel. Measure from an actual player network before the session.
- Latency observed from the host: ~1.1–1.6 s per HTTP request and one 10 s stall in 6 samples; WebSocket handshake 2.7 s. Turn-based/room-code games should be fine; real-time action games may feel sluggish. (Players closer to the Cloudflare edge may get better numbers.)
- IPv6 on this host is broken; the pinned `--edge-ip-version 4` avoids the stall. Keep the flag.
- Corporate/school networks may block WebSocket/QUIC or the trycloudflare domain; since we pinned HTTP/2 (TCP 443) this is the most firewall-friendly option.
- No account is needed and no payment is involved for Quick Tunnels. A stable named tunnel with a fixed hostname would require a Cloudflare account + a domain on Cloudflare (still free tier), which is more setup than a one-click GM launcher; not tested here.
- Non-technical GM flow: one-time download/bundling of cloudflared (~55 MB), then each session: start room → wait for “隧道已就绪” → copy link/QR. GitHub may be unreachable directly, so the binary should be bundled with the app or fetched through the API fallback; never rely on the GM to run commands.

## What remains unverified

- Access from a **different network / another player's device** (the essential real-world check).
- Long-session stability of a Quick Tunnel (> a few minutes) and actual player-count/throughput limits.
- QUIC-default quick tunnel end-to-end (precheck passed, but a successful end-to-end run used `--protocol http2`; two default-protocol attempts failed before tunnel creation due to API rate limiting/timeouts).
- `localtunnel`, `bore`, `ssh -R` fallbacks (not tested; cloudflared succeeded).
- Behavior of the app's real WebSocket/HTTP protocol through the tunnel (only echo + static text tested).

## Lab artifacts (`D:\write\Fu工具箱\_qa\tunnel-lab\`)

- `cloudflared.exe` — verified 2026.12.0 binary.
- `server.js` — local test origin (HTTP + minimal WebSocket echo).
- `ws-test.mjs` — WebSocket echo test through a public URL.
- `run-quick.ps1` — driver: starts server + cloudflared, parses URL, polls, tests headers/latency/WS, cleans up.
- `result-quick-v4-http2.json`, `result-quick.json`, `result-quick-default.json` — run results.
- `cf-quick-v4-http2.err.log`, `cf-quick-default.err.log`, `cf-quick.err.log` — cloudflared logs (successful run contains timings).
- `api-post.txt` / `api-post-headers.txt` — direct API probe output (429/200 evidence).

Cleanup verified: no `node.exe`/`cloudflared.exe` process with `tunnel-lab` in its command line; TCP port 18765 not listening; the only cloudflared process left is the pre-existing DSH one (PID 34448) that this lab did not start.
