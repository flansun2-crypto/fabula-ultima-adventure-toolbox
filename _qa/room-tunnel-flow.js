'use strict';

/*
 * 真实 Quick Tunnel 冒烟测试（需要已安装 cloudflared；会访问公网）
 * 启动 room-server.js --tunnel → 等隧道就绪 → 验证 GM SSE 的 info 事件、
 * 公网玩家页、公网静态资源与公网 /api/room。退出时用 taskkill /T 清掉整个进程树。
 */
const { spawn, spawnSync } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');

const ROOT = path.resolve(__dirname, '..');
const SERVER = path.join(ROOT, 'room-server.js');
const cached = process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'FuAdventureToolbox', 'cloudflared.exe') : '';
const bin = process.env.FU_CLOUDFLARED || (cached && fs.existsSync(cached) ? cached : '');

let server = null;
let sse = null;

function assert(cond, msg, extra) {
  if (!cond) throw new Error('ASSERT: ' + msg + (extra === undefined ? '' : ' — ' + JSON.stringify(extra)));
}
function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

function spawnServer() {
  const port = 21000 + Math.floor(Math.random() * 12000);
  const args = [SERVER, '--port', String(port), '--host', '127.0.0.1', '--no-color', '--tunnel'];
  if (bin) args.push('--cloudflared', bin);
  const child = spawn(process.execPath, args, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  let err = '';
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      try { killTree(child); } catch (e) {}
      reject(new Error('room server start timeout\n' + out + '\n' + err));
    }, 12000);
    child.stdout.on('data', (c) => {
      out += c.toString('utf8');
      const line = out.split(/\r?\n/).find((l) => l.startsWith('__FU_ROOM__ '));
      if (line) {
        clearTimeout(timer);
        resolve({ child, info: JSON.parse(line.slice('__FU_ROOM__ '.length)), log: () => out + '\n' + err });
      }
    });
    child.stderr.on('data', (c) => { err += c.toString('utf8'); });
    child.on('exit', (code) => {
      clearTimeout(timer);
      reject(new Error('room server exited ' + code + '\n' + out + '\n' + err));
    });
  });
}

function killTree(child) {
  if (!child) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
  } else {
    try { child.kill('SIGTERM'); } catch (e) {}
  }
}

function getJson(url) {
  return new Promise((resolve, reject) => {
    const req = http.get(url, { timeout: 8000 }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (d) => { body += d; });
      res.on('end', () => {
        try { resolve({ status: res.statusCode, json: JSON.parse(body) }); }
        catch (e) { reject(new Error('bad JSON from ' + url + ': ' + body.slice(0, 200))); }
      });
    });
    req.on('timeout', () => req.destroy(new Error('timeout ' + url)));
    req.on('error', reject);
  });
}

function openSse(url) {
  const events = [];
  let buf = '';
  const req = http.get(url, (res) => {
    if (res.statusCode !== 200) {
      events.push({ event: 'http-error', data: res.statusCode });
      res.resume();
      return;
    }
    res.setEncoding('utf8');
    res.on('data', (chunk) => {
      buf += chunk;
      let idx;
      while ((idx = buf.indexOf('\n\n')) >= 0) {
        const block = buf.slice(0, idx);
        buf = buf.slice(idx + 2);
        let ev = 'message';
        const data = [];
        block.split(/\r?\n/).forEach((line) => {
          if (line.startsWith('event:')) ev = line.slice(6).trim();
          else if (line.startsWith('data:')) data.push(line.slice(5).trim());
        });
        let parsed = null;
        if (data.length) { try { parsed = JSON.parse(data.join('\n')); } catch (e) { parsed = data.join('\n'); } }
        events.push({ event: ev, data: parsed });
      }
    });
  });
  req.on('error', () => {});
  return { events, close() { try { req.destroy(); } catch (e) {} } };
}

async function fetchStatus(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(20000), redirect: 'follow' });
  const text = await res.text();
  return { status: res.status, text };
}

async function main() {
  if (!fs.existsSync(SERVER)) throw new Error('room-server.js not found');
  const started = await spawnServer();
  server = started.child;
  const info = started.info;
  const base = 'http://127.0.0.1:' + info.port;
  console.log('ok - server started with --tunnel; initial tunnel state: ' + info.tunnel.state);
  assert(info.tunnel && info.tunnel.requested === true, 'tunnel requested in __FU_ROOM__');
  assert(['starting', 'connecting', 'ready'].indexOf(info.tunnel.state) >= 0, 'initial tunnel state', info.tunnel);

  sse = openSse(base + '/api/events?code=' + info.code + '&token=' + encodeURIComponent(info.gmToken));
  const t0 = Date.now();
  let last = null;
  let lastState = '';
  while (Date.now() - t0 < 360000) {
    const r = await getJson(base + '/api/gm/info?token=' + encodeURIComponent(info.gmToken));
    last = r.json;
    assert(last && last.ok, 'gm info ok');
    if (last.tunnel.state !== lastState) {
      lastState = last.tunnel.state;
      console.log('   tunnel state: ' + lastState + (last.tunnel.message ? ' — ' + last.tunnel.message : ''));
    }
    if (last.tunnel.state === 'ready') break;
    if (last.tunnel.state === 'failed') {
      throw new Error('tunnel failed: ' + last.tunnel.message + '\n--- server log ---\n' + started.log().slice(-4000));
    }
    await sleep(2000);
  }
  if (!last || last.tunnel.state !== 'ready') {
    throw new Error('tunnel did not become ready in 360s\n--- server log ---\n' + started.log().slice(-4000));
  }
  const pub = last.invites && last.invites.public;
  assert(pub && /^https:\/\/[a-z0-9-]+\.trycloudflare\.com\/p\/[A-Z0-9]+$/i.test(pub), 'public invite URL shape', pub);
  console.log('ok - tunnel ready after ' + Math.round((Date.now() - t0) / 1000) + 's: ' + pub);

  const infoEv = sse.events.filter((e) => e.event === 'info' && e.data && e.data.tunnel && e.data.tunnel.state === 'ready').pop();
  assert(infoEv && infoEv.data.invites && infoEv.data.invites.public === pub, 'GM SSE got ready info event with public invite');
  console.log('ok - GM SSE received the tunnel-ready info event');

  const origin = new URL(pub).origin;
  const page = await fetchStatus(pub);
  assert(page.status === 200 && page.text.indexOf('id="gate"') >= 0, 'public player page loads', page.status);
  console.log('ok - public player page loads through the tunnel');
  const assets = [
    '/p/table.js',
    '/p/room.css',
    '/api/room?code=' + encodeURIComponent(info.code)
  ];
  for (const a of assets) {
    const r = await fetchStatus(origin + a);
    assert(r.status === 200, 'public ' + a + ' returns 200', r.status);
  }
  const api = JSON.parse((await fetchStatus(origin + '/api/room?code=' + encodeURIComponent(info.code))).text);
  assert(api.ok === true && api.room && api.room.code === info.code, 'public API room info');
  console.log('ok - public table.js / room.css / /api/room work through the tunnel');

  console.log('\nROOM TUNNEL FLOW OK');
}

main().catch((err) => {
  console.error('\nFAILED: ' + (err && err.stack ? err.stack : err));
  if (server) {
    try {
      const log = [];
      // spawnServer's logger is not exposed here; keep the error output concise.
    } catch (e) {}
  }
  process.exitCode = 1;
}).finally(() => {
  if (sse) sse.close();
  if (server) killTree(server);
});
