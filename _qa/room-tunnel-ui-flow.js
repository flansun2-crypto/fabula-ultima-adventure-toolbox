'use strict';

/*
 * 隧道挂起态的 GM 控制台 UI 回归（不访问外网）：
 *   --tunnel 搭配一个会立刻报错的 --cloudflared 桩，验证：
 *   /api/gm/info 的 tunnel 字段 → SSE info → 控制台显示“公网隧道正在建立”提示，
 *   同时局域网邀请仍然可用。真实公网隧道链路由 room-tunnel-flow.js 覆盖。
 */
const { spawn } = require('child_process');
const path = require('path');
const { createSession, sleep } = require('./lib');

const ROOT = path.resolve(__dirname, '..');
const SERVER = path.join(ROOT, 'room-server.js');
const STUB = 'C:\\Windows\\System32\\where.exe';

function assert(cond, msg, extra) {
  if (!cond) {
    const err = new Error('ASSERT: ' + msg + (extra ? (' — ' + JSON.stringify(extra)) : ''));
    throw err;
  }
}

function spawnServer() {
  const port = 21000 + Math.floor(Math.random() * 14000);
  const child = spawn(process.execPath, [SERVER, '--port', String(port), '--host', '127.0.0.1', '--no-color',
    '--tunnel', '--cloudflared', STUB], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  let out = '';
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { try { child.kill(); } catch (e) {} reject(new Error('server start timeout\n' + out)); }, 8000);
    child.stdout.on('data', (chunk) => {
      out += chunk.toString('utf8');
      const line = out.split(/\r?\n/).find((l) => l.startsWith('__FU_ROOM__ '));
      if (line) {
        clearTimeout(timer);
        try { resolve({ child, info: JSON.parse(line.slice('__FU_ROOM__ '.length)) }); }
        catch (e) { reject(new Error('bad marker ' + line)); }
      }
    });
    child.stderr.on('data', (chunk) => { out += chunk.toString('utf8'); });
    child.on('exit', (code) => { if (code !== 0 && code !== null) { clearTimeout(timer); reject(new Error('server exit ' + code + '\n' + out)); } });
  });
}

async function main() {
  const srv = await spawnServer();
  let S = null;
  try {
    assert(srv.info.tunnel && srv.info.tunnel.requested === true, 'server started with tunnel requested', srv.info.tunnel);
    S = await createSession({ name: 'roomtunnelui', viewport: { width: 1440, height: 1000, mobile: false } });
    await S.navigate(srv.info.gmUrl);
    await S.waitFor("document.querySelector('#room-gm-drawer') && !document.querySelector('#room-gm-layer').hidden");
    await S.waitFor("document.querySelector('#room-gm-links') && document.querySelector('#room-gm-links').textContent.indexOf('公网隧道') >= 0", 10000);
    const links = await S.eval("document.querySelector('#room-gm-links').textContent");
    assert(links.indexOf('局域网') >= 0 && links.indexOf('仅本机') >= 0, 'LAN links still shown', links);
    assert(links.indexOf('公网隧道正在建立') >= 0, 'pending tunnel note shown', links);
    const service = await S.eval("document.querySelector('#room-gm-service-info').textContent");
    assert(service.indexOf('公网隧道建立中') >= 0, 'service info shows pending tunnel', service);
    await sleep(250);
    const info = await (await fetch('http://127.0.0.1:' + srv.info.port + '/api/gm/info?token=' + encodeURIComponent(srv.info.gmToken))).json();
    assert(info.tunnel && info.tunnel.requested === true, 'GM info exposes tunnel', info.tunnel);
    await S.shot('room-gm-tunnel-pending.png');
    assert(S.errors.length === 0, 'no page errors', S.errors);
    assert(S.consoleErrors.length === 0, 'no console errors', S.consoleErrors);
    console.log('ROOM TUNNEL UI FLOW OK');
  } finally {
    if (S) { try { await S.close(); } catch (e) {} }
    try { srv.child.kill(); } catch (e) {}
    await sleep(250);
  }
}

main().catch((err) => {
  console.error('\nROOM TUNNEL UI FLOW FAILED');
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
