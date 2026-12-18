'use strict';

/*
 * GM 网团控制台端到端测试：
 *   room-server.js → Edge 打开 /?gm=… → 控制台抽屉 → 快照推送（过滤私有内容）→
 *   app 中掷骰触发 fu:persist 同步 → 玩家加入/上线 → 踢出 → 关闭 → 清理。
 */
const { spawn } = require('child_process');
const path = require('path');
const http = require('http');
const { createSession, sleep } = require('./lib');

const ROOT = path.resolve(__dirname, '..');
const SERVER = path.join(ROOT, 'room-server.js');

function assert(cond, msg, extra) {
  if (!cond) {
    const err = new Error('ASSERT: ' + msg + (extra ? (' — ' + JSON.stringify(extra)) : ''));
    throw err;
  }
}

function spawnServer() {
  const port = 21000 + Math.floor(Math.random() * 14000);
  const child = spawn(process.execPath, [SERVER, '--port', String(port), '--host', '127.0.0.1', '--no-color'], {
    cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe']
  });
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

function connectSse(url) {
  return new Promise((resolve, reject) => {
    const events = [];
    let buf = '';
    const req = http.get(url, (res) => {
      if (res.statusCode !== 200) { reject(new Error('SSE status ' + res.statusCode)); res.resume(); return; }
      res.setEncoding('utf8');
      res.on('data', (chunk) => {
        buf += chunk;
        let idx;
        while ((idx = buf.indexOf('\n\n')) >= 0) {
          const block = buf.slice(0, idx); buf = buf.slice(idx + 2);
          let evName = 'message'; const dataLines = [];
          block.split(/\r?\n/).forEach((l) => {
            if (l.startsWith('event:')) evName = l.slice(6).trim();
            else if (l.startsWith('data:')) dataLines.push(l.slice(5).trim());
          });
          let data = null; try { data = JSON.parse(dataLines.join('\n')); } catch (e) {}
          events.push({ event: evName, data });
        }
      });
      res.on('error', () => {});
      resolve({ events, req, close: () => { try { req.destroy(); } catch (e) {} } });
    });
    req.on('error', reject);
  });
}

async function main() {
  const srv = await spawnServer();
  const base = 'http://127.0.0.1:' + srv.info.port;
  const gm = srv.info.gmToken;
  const code = srv.info.code;
  let S = null;
  let sse = null;
  try {
    S = await createSession({ name: 'roomgm', viewport: { width: 1440, height: 1000, mobile: false } });
    await S.navigate(srv.info.gmUrl);
    await S.waitFor("window.FUApp && document.querySelector('#room-gm-drawer') && !document.querySelector('#room-gm-layer').hidden");
    await S.waitFor("document.querySelector('#room-gm-code') && document.querySelector('#room-gm-code').textContent === " + JSON.stringify(code));
    await S.waitFor("document.querySelector('#room-gm-sync-state') && document.querySelector('#room-gm-sync-state').textContent.indexOf('已同步') >= 0", 8000);
    assert(await S.eval("document.body.classList.contains('room-gm-locked')"), 'body scroll locked while drawer open');
    assert(await S.eval("!!document.querySelector('.room-gm-fab.is-connecting')") === false, 'fab not stuck connecting');
    console.log('ok - GM console opened, room code shown, initial state synced');

    // --- 快照内容与隐私过滤 ---
    await sleep(300);
    let room = await (await fetch(base + '/api/room?code=' + code)).json();
    assert(room && room.state && room.state.app === '最终物语 · 冒险工具箱', 'snapshot app tag', room && room.state && room.state.app);
    assert(room.state.campaign && room.state.campaign.name === '星落之岛', 'campaign name in snapshot');
    assert(room.state.heroes.length === 3, 'snapshot has 3 heroes', room.state.heroes.length);
    assert(room.state.heroes.every((h) => Array.isArray(h.classes) && h.derived && h.state && !('notes' in h) && !('note' in h)), 'hero snapshot fields filtered');
    const npcKeys = new Set();
    room.state.campaign.npcs.forEach((n) => Object.keys(n).forEach((k) => npcKeys.add(k)));
    assert(npcKeys.size === 2 && npcKeys.has('name') && npcKeys.has('role'), 'npc note filtered', Array.from(npcKeys));
    assert(room.state.combat === null, 'combat null by default');
    assert(Array.isArray(room.state.history) && room.state.history.length === 0, 'history empty by default');
    assert(room.state.heroes[0].name === '卡米拉' && room.state.heroes[0].derived.maxHp === 40, 'derived stats present', room.state.heroes[0]);
    console.log('ok - GM snapshot pushed with campaign/heroes and without private notes');

    // --- 关闭抽屉 → 操作 app 掷骰 → fu:persist 自动推送 ---
    await S.click('.room-gm-x');
    await S.waitFor("document.querySelector('#room-gm-layer').hidden");
    assert(!(await S.eval("document.body.classList.contains('room-gm-locked')")), 'body unlocked after close');

    // --- GM 揭示开关：隐藏的条目不应出现在给玩家的快照里 ---
    await S.click('.nav-item[data-page="campaign"]');
    await S.waitFor("!!document.querySelector('.clock-card [data-action=\"campaign-item-visibility\"]')");
    await S.click('.clock-card [data-action="campaign-item-visibility"]');
    let hiddenSynced = false;
    for (let i = 0; i < 50; i++) {
      room = await (await fetch(base + '/api/room?code=' + code)).json();
      if (room.state && room.state.campaign && room.state.campaign.clocks.length === 2) { hiddenSynced = true; break; }
      await sleep(120);
    }
    assert(hiddenSynced, 'hidden clock removed from shared snapshot', room && room.state && room.state.campaign && room.state.campaign.clocks.map((c) => c.name));
    assert(!room.state.campaign.clocks.some((c) => c.name === '白吼的暴走'), 'hidden clock not leaked by name');
    console.log('ok - GM hidden items are filtered from the shared snapshot');
    await S.click('.clock-card [data-action="campaign-item-visibility"]');
    let shownSynced = false;
    for (let i = 0; i < 50; i++) {
      room = await (await fetch(base + '/api/room?code=' + code)).json();
      if (room.state && room.state.campaign && room.state.campaign.clocks.length === 3 && room.state.campaign.clocks.some((c) => c.name === '白吼的暴走')) { shownSynced = true; break; }
      await sleep(120);
    }
    assert(shownSynced, 'revealed clock returns to shared snapshot', room && room.state && room.state.campaign && room.state.campaign.clocks.map((c) => c.name));
    console.log('ok - GM reveal restores the item to the shared snapshot');

    await S.click('.nav-item[data-page="dice"]');
    await S.waitFor("!!document.querySelector('[data-action=\"dice-roll\"]')");
    await S.click('[data-action="dice-roll"]');
    let pushed = false;
    for (let i = 0; i < 50; i++) {
      room = await (await fetch(base + '/api/room?code=' + code)).json();
      if (room.state && room.state.history && room.state.history.length >= 1) { pushed = true; break; }
      await sleep(120);
    }
    assert(pushed, 'dice roll persisted to shared state via fu:persist');
    assert(room.state.history[0].type === 'check' && room.state.history[0].title.indexOf('卡米拉') === 0, 'history entry shape', room.state.history[0]);
    console.log('ok - app roll triggers auto sync: ' + room.state.history[0].result);

    // --- 玩家加入 + SSE 上线 → GM 抽屉实时出现 ---
    const joinRes = await fetch(base + '/api/join', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, name: '测试玩家' })
    });
    const joined = await joinRes.json();
    assert(joined.ok && joined.token, 'player join', joined);
    sse = await connectSse(base + '/api/events?code=' + code + '&token=' + encodeURIComponent(joined.token));
    await sleep(350);
    await S.click('.room-gm-fab');
    await S.waitFor("!document.querySelector('#room-gm-layer').hidden");
    await S.waitFor("!!Array.from(document.querySelectorAll('.room-gm-player')).find(el => el.textContent.indexOf('测试玩家') >= 0)");
    await sleep(200);
    const rowInfo = await S.eval(() => {
      const row = Array.from(document.querySelectorAll('.room-gm-player')).find(el => el.textContent.indexOf('测试玩家') >= 0);
      return row ? { text: row.textContent, online: !!row.querySelector('.room-gm-presence-dot.online'), hero: row.querySelector('.room-gm-player-hero').textContent } : null;
    });
    assert(rowInfo && rowInfo.online, 'player shown online in drawer', rowInfo);
    assert(rowInfo.hero.indexOf('旁观') >= 0, 'observer label shown');
    console.log('ok - player joins and appears live in GM console: ' + JSON.stringify(rowInfo));

    // 玩家认领首个英雄后的 presence 更新
    await fetch(base + '/api/claim', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: joined.token, heroId: room.state.heroes[0].id })
    });
    await S.waitFor("!!Array.from(document.querySelectorAll('.room-gm-player')).find(el => el.textContent.indexOf('测试玩家') >= 0 && el.querySelector('.room-gm-player-hero').textContent.indexOf('卡米拉') >= 0)");
    console.log('ok - hero claim reflected in GM console');

    // --- 踢出玩家 (confirm 自动接受) ---
    const playerId = joined.player.id;
    await S.click('[data-kick-player="' + playerId + '"]');
    let kicked = false;
    for (let i = 0; i < 40; i++) {
      const info = await (await fetch(base + '/api/gm/info?token=' + gm)).json();
      if (!info.players.some((p) => p.id === playerId)) { kicked = true; break; }
      await sleep(120);
    }
    assert(kicked, 'kick removes player from room');
    await S.waitFor("!Array.from(document.querySelectorAll('.room-gm-player')).find(el => el.textContent.indexOf('测试玩家') >= 0)");
    console.log('ok - GM kick works from drawer');

    // --- 截图（桌面 + 移动）---
    await S.shot('room-gm-desktop.png');
    await S.setViewport({ width: 390, height: 844, mobile: true });
    await S.waitFor("document.querySelector('#room-gm-drawer') && getComputedStyle(document.querySelector('#room-gm-drawer')).width === '390px'");
    await S.shot('room-gm-mobile.png');
    console.log('ok - screenshots saved');

    assert(S.errors.length === 0, 'no page errors', S.errors);
    assert(S.consoleErrors.length === 0, 'no console errors', S.consoleErrors);
    console.log('\nROOM GM FLOW OK');
  } finally {
    try { if (sse) sse.close(); } catch (e) {}
    if (S) { try { await S.close(); } catch (e) {} }
    try { srv.child.kill(); } catch (e) {}
    await sleep(250);
  }
}

main().catch((err) => {
  console.error('\nROOM GM FLOW FAILED');
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
