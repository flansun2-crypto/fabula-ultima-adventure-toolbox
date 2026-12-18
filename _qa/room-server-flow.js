'use strict';

/*
 * 房间服务接口测试（无浏览器）
 * 启动真实 room-server.js，走完：静态白名单 → GM info → 加入 → SSE → 同步状态 →
 * 认领/冲突 → 服务端掷骰 → 踢出/离开 → 状态校验。
 */
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');

const ROOT = path.resolve(__dirname, '..');
const SERVER = path.join(ROOT, 'room-server.js');

function assert(cond, msg, extra) {
  if (!cond) {
    const err = new Error('ASSERT: ' + msg + (extra ? (' — ' + JSON.stringify(extra)) : ''));
    throw err;
  }
}

function spawnServer() {
  const port = 20000 + Math.floor(Math.random() * 15000);
  const child = spawn(process.execPath, [SERVER, '--port', String(port), '--host', '127.0.0.1', '--no-color'], {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let out = '';
  let err = '';
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      try { child.kill(); } catch (e) {}
      reject(new Error('room server start timeout\n' + out + '\n' + err));
    }, 8000);
    child.stdout.on('data', (chunk) => {
      out += chunk.toString('utf8');
      const line = out.split(/\r?\n/).find((l) => l.startsWith('__FU_ROOM__ '));
      if (line) {
        clearTimeout(timer);
        try {
          resolve({ child, info: JSON.parse(line.slice('__FU_ROOM__ '.length)), getOut: () => out, getErr: () => err });
        } catch (e) {
          reject(new Error('bad __FU_ROOM__ line: ' + line));
        }
      }
    });
    child.stderr.on('data', (chunk) => { err += chunk.toString('utf8'); });
    child.on('exit', (code) => {
      if (code !== 0 && code !== null) {
        clearTimeout(timer);
        reject(new Error('room server exited ' + code + '\n' + out + '\n' + err));
      }
    });
  });
}

function connectSse(url) {
  return new Promise((resolve, reject) => {
    const events = [];
    let buf = '';
    const req = http.get(url, (res) => {
      if (res.statusCode !== 200) {
        reject(new Error('SSE HTTP ' + res.statusCode + ' for ' + url));
        try { res.resume(); } catch (e) {}
        return;
      }
      res.setEncoding('utf8');
      res.on('data', (chunk) => {
        buf += chunk;
        let idx;
        while ((idx = buf.indexOf('\n\n')) >= 0) {
          const block = buf.slice(0, idx);
          buf = buf.slice(idx + 2);
          let evName = 'message';
          const dataLines = [];
          block.split(/\r?\n/).forEach((line) => {
            if (line.startsWith('event:')) evName = line.slice(6).trim();
            else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
          });
          let data = null;
          if (dataLines.length) {
            try { data = JSON.parse(dataLines.join('\n')); } catch (e) { data = dataLines.join('\n'); }
          }
          events.push({ event: evName, data });
        }
      });
      res.on('error', () => {});
      resolve({ events, res, req, close: () => { try { req.destroy(); } catch (e) {} } });
    });
    req.on('error', reject);
  });
}

async function waitEvent(conn, eventName, predicate, timeout = 3000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const hit = conn.events.find((e) => e.event === eventName && (!predicate || predicate(e.data)));
    if (hit) return hit;
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error('Timed out waiting for SSE event ' + eventName + '; seen: ' + conn.events.map((e) => e.event).join(','));
}

async function main() {
  const srv = await spawnServer();
  const base = 'http://127.0.0.1:' + srv.info.port;
  const code = srv.info.code;
  const gm = srv.info.gmToken;
  const checks = [];
  let observer = null;
  let gmStream = null;
  let playerSse = null;
  const ok = (label) => { checks.push(label); console.log('ok - ' + label); };

  async function req(method, url, body, rawHeaders) {
    const headers = rawHeaders || {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetch(base + url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch (e) {}
    return { status: res.status, json, text, headers: res.headers };
  }

  try {
    assert(code.length === 6, 'room code length', code);
    assert(srv.info.port > 0, 'port parsed', srv.info);
    ok('server started with code ' + code);

    // --- 静态白名单与 GM 鉴权 ---
    let r = await req('GET', '/api/gm/info');
    assert(r.status === 403 && r.json && r.json.ok === false, 'gm info without token is 403', r);
    ok('GM endpoints reject missing token');

    r = await req('GET', '/');
    assert(r.status === 200 && r.text.includes('room-gm.js') && r.text.includes('room-gm.css'), 'index includes room-gm assets', { status: r.status });
    ok('index.html served with room-gm assets');

    r = await req('GET', '/room-gm.js');
    assert(r.status === 200 && r.text.includes('room-gm-fab'), 'room-gm.js served');
    ok('room-gm.js served');
    r = await req('GET', '/room-server.js');
    assert(r.status === 404, 'server source not exposed', r.status);
    ok('room-server.js not exposed');
    r = await req('GET', '/build_data.py');
    assert(r.status === 404, 'build_data.py not exposed', r.status);
    ok('build_data.py not exposed');
    r = await req('GET', '/_qa/room-contract.md');
    assert(r.status === 404, '_qa not exposed', r.status);
    ok('_qa not exposed');
    r = await req('GET', '/room.css');
    assert(r.status === 200, 'room.css served', r.status);
    ok('room.css served');

    // --- 初始房间信息 ---
    r = await req('GET', '/api/gm/info?token=' + encodeURIComponent(gm));
    assert(r.status === 200 && r.json.ok, 'gm info ok', r.status);
    assert(r.json.code === code, 'info code matches');
    assert(r.json.players.length === 0 && r.json.playersOnline === 0 && r.json.gmOnline === false, 'fresh room empty', r.json);
    assert(r.json.invites && r.json.invites.local.includes('/p/' + code), 'invites has local link', r.json.invites);
    ok('fresh room info empty with invites');

    r = await req('GET', '/api/room?code=' + code);
    assert(r.status === 200 && r.json.ok && r.json.state === null && r.json.players.length === 0 && r.json.you === null, 'room state initially empty', r.json);
    ok('GET /api/room fresh state');
    r = await req('GET', '/api/room?code=WRONG1');
    assert(r.status === 404, 'wrong code 404', r.status);
    ok('wrong code rejected');

    // --- 加入校验 ---
    r = await req('POST', '/api/join', { code, name: '   ' });
    assert(r.status === 400, 'empty name 400', r);
    r = await req('POST', '/api/join', { code, name: '名'.repeat(17) });
    assert(r.status === 400, 'long name 400', r);
    r = await req('POST', '/api/join', { code, name: '甲', heroId: 'h-test' });
    assert(r.status === 409, 'claim before state 409', r);
    ok('join validation');

    // --- 旁观加入 + SSE + presence ---
    r = await req('POST', '/api/join', { code, name: '旁观者' });
    assert(r.status === 200 && r.json.ok && r.json.token, 'observer join', r);
    observer = { token: r.json.token, id: r.json.player.id, name: '旁观者' };
    ok('observer joined');

    playerSse = await connectSse(base + '/api/events?code=' + code + '&token=' + encodeURIComponent(observer.token));
    await waitEvent(playerSse, 'hello');
    await waitEvent(playerSse, 'presence', (d) => d.players.some((p) => p.id === observer.id && p.online));

    r = await req('GET', '/api/gm/info?token=' + encodeURIComponent(gm));
    assert(r.json.playersOnline === 1 && r.json.players[0].online === true, 'observer online counted', r.json);
    ok('player online presence');

    gmStream = await connectSse(base + '/api/events?code=' + code + '&token=' + encodeURIComponent(gm));
    const gmHello = await waitEvent(gmStream, 'hello');
    assert(gmHello.data.you && gmHello.data.you.gm === true, 'GM SSE hello you.gm', gmHello);
    r = await req('GET', '/api/gm/info?token=' + encodeURIComponent(gm));
    assert(r.json.gmOnline === true, 'gmOnline true', r.json);
    ok('GM SSE connects');

    // --- 推送状态 ---
    const state = {
      version: 1,
      heroes: [{
        id: 'h-test', name: '测试英雄', identity: '', origin: '', theme: '希望',
        attrs: { dex: 8, ins: 10, mig: 6, wlp: 8 },
        classes: [{ name: '测试职业', option: '', ranks: { '测试技能': 1 } }],
        state: { hp: 30, mp: 25, ip: 4, fp: 3 },
        bonds: [{ name: '朋友', emotions: ['忠诚'] }]
      }, {
        id: 'h-test-2', name: '测试英雄二', identity: '', origin: '', theme: '正义',
        attrs: { dex: 6, ins: 8, mig: 10, wlp: 10 },
        classes: [{ name: '测试职业', option: '', ranks: { '测试技能': 1 } }],
        state: { hp: 25, mp: 30, ip: 3, fp: 3 },
        bonds: []
      }],
      campaigns: [], activeCampaignId: null, combat: null, history: []
    };
    r = await req('POST', '/api/gm/state?token=' + encodeURIComponent(gm), { state });
    assert(r.status === 200 && r.json.ok && r.json.revision === 1, 'gm state post', r);
    ok('state push revision 1');
    await waitEvent(playerSse, 'state', (d) => d && Array.isArray(d.heroes) && d.heroes[0] && d.heroes[0].id === 'h-test');

    r = await req('GET', '/api/room?code=' + code + '&token=' + encodeURIComponent(observer.token));
    assert(r.json.you && r.json.you.id === observer.id && r.json.state.heroes[0].name === '测试英雄', 'room you/state', r.json);
    ok('player sees state and own identity');

    // --- 认领英雄与冲突 ---
    r = await req('POST', '/api/join', { code, name: '玩家甲', heroId: 'h-test' });
    assert(r.status === 200 && r.json.ok, 'player A joins claiming hero', r);
    const playerA = { token: r.json.token, id: r.json.player.id };
    r = await req('POST', '/api/join', { code, name: '玩家乙', heroId: 'h-test' });
    assert(r.status === 409, 'second claim same hero 409', r);
    ok('duplicate hero claim rejected');

    r = await req('POST', '/api/join', { code, name: '玩家丙' });
    assert(r.status === 200, 'player C observer join', r);
    const playerC = { token: r.json.token, id: r.json.player.id };
    r = await req('POST', '/api/claim', { token: playerC.token, heroId: 'h-test' });
    assert(r.status === 409, 'claiming taken hero via /api/claim 409', r);
    await waitEvent(playerSse, 'presence', (d) => d.players.length >= 2);
    ok('claim conflict over /api/claim');

    r = await req('POST', '/api/claim', { token: observer.token, heroId: 'h-test-2' });
    assert(r.status === 200 && r.json.player.heroId === 'h-test-2', 'observer claims second hero', r);
    observer.heroId = 'h-test-2';
    await waitEvent(playerSse, 'presence', (d) => d.players.some((p) => p.id === observer.id && p.heroId === 'h-test-2'));
    ok('observer claims a free hero');

    // --- 掷骰 ---
    r = await req('POST', '/api/roll', { token: playerA.token, heroId: 'h-test', attrA: 'dex', attrB: 'ins', mod: 2, dl: 11 });
    assert(r.status === 200 && r.json.ok, 'valid roll', r);
    const roll = r.json.roll;
    assert(roll && roll.type === 'check' && /测试英雄 · 灵巧 \+ 洞察/.test(roll.title), 'roll title', roll);
    assert(typeof roll.result === 'string' && /对 DL 11/.test(roll.result), 'roll result', roll);
    assert(/DEX d8\(\d+\) \+ INS d10\(\d+\) \+2/.test(roll.detail), 'roll detail', roll.detail);
    assert(roll.actor && roll.actor.id === playerA.id, 'roll actor', roll.actor);
    await waitEvent(gmStream, 'roll', (d) => d && d.id === roll.id);
    ok('server-side roll + broadcast: ' + roll.result);

    r = await req('POST', '/api/roll', { token: playerA.token, heroId: 'h-test', attrA: 'bogus', attrB: 'ins', mod: 0, dl: 10 });
    assert(r.status === 400, 'bad attr 400', r);
    r = await req('POST', '/api/roll', { token: playerA.token, heroId: 'h-test', attrA: 'dex', attrB: 'ins', mod: 'abc', dl: 10 });
    assert(r.status === 400, 'non-numeric mod 400', r);
    r = await req('POST', '/api/roll', { token: playerA.token, heroId: 'nope', attrA: 'dex', attrB: 'ins', mod: 0, dl: 10 });
    assert(r.status === 400, 'unknown hero 400', r);
    r = await req('POST', '/api/roll', { token: playerA.token, heroId: 'h-test', attrA: 'dex', attrB: 'ins', mod: 99, dl: 10 });
    assert(r.status === 400, 'mod range 400', r);
    ok('roll validation');

    // --- 踢出 / 离开 ---
    r = await req('POST', '/api/gm/kick?token=' + encodeURIComponent(gm), { playerId: playerC.id });
    assert(r.status === 200 && r.json.ok, 'gm kick player C', r);
    r = await req('POST', '/api/claim', { token: playerC.token, heroId: null });
    assert(r.status === 403, 'kicked token rejected', r);
    r = await req('GET', '/api/gm/info?token=' + encodeURIComponent(gm));
    assert(!r.json.players.some((p) => p.id === playerC.id), 'kicked player removed', r.json);
    ok('GM kick removes player');

    r = await req('POST', '/api/leave', { token: playerA.token });
    assert(r.status === 200 && r.json.ok, 'leave ok', r);
    r = await req('POST', '/api/leave', { token: playerA.token });
    assert(r.status === 403, 'leave twice 403', r);
    ok('leave removes player');

    // --- 状态校验 ---
    r = await req('POST', '/api/gm/state?token=' + encodeURIComponent(gm), { state: { heroes: 'nope' } });
    assert(r.status === 400, 'invalid state 400', r);
    r = await req('POST', '/api/gm/state?token=bad', { state: { heroes: [] } });
    assert(r.status === 403, 'bad gm token 403', r);
    r = await req('POST', '/api/gm/state?token=' + encodeURIComponent(gm), { state: null });
    assert(r.status === 200 && r.json.revision === 2, 'null state allowed revision 2', r);
    await waitEvent(playerSse, 'state', (d) => d === null);
    ok('state null clears and broadcasts');

    // 清除 state 后，已认领英雄的旁观者应被 refreshPlayerClaims 清掉
    await waitEvent(playerSse, 'presence', (d) => d.players.some((p) => p.id === observer.id && p.heroId === null));
    ok('hero claims cleared when state is cleared');

    console.log('\nROOM SERVER FLOW OK — ' + checks.length + ' checks');
  } finally {
    try { if (playerSse) playerSse.close(); } catch (e) {}
    try { if (gmStream) gmStream.close(); } catch (e) {}
    try { srv.child.kill(); } catch (e) {}
    // 等进程退出，避免占用端口
    await new Promise((r) => setTimeout(r, 300));
  }
}

main().catch((err) => {
  console.error('\nROOM SERVER FLOW FAILED');
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
