'use strict';

/*
 * 网团双浏览器端到端：
 *   房间服务 → GM 控制台（Edge 会话 A）→ 玩家牌桌（Edge 会话 B）→ 加入/认领 →
 *   GM 在 app 开始冲突 → 玩家桌实时出现“轮到你行动” → 玩家掷骰 → 重载保留座位 →
 *   玩家退出 → GM 抽屉同步。另附玩家桌桌面/移动截图。
 */
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const { createSession, sleep } = require('./lib');

const ROOT = path.resolve(__dirname, '..');
const SERVER = path.join(ROOT, 'room-server.js');
const SHOTS = path.join(__dirname, 'shots');
if (!fs.existsSync(SHOTS)) fs.mkdirSync(SHOTS, { recursive: true });

function assert(cond, msg, extra) {
  if (!cond) throw new Error('ASSERT: ' + msg + (extra ? (' — ' + JSON.stringify(extra)) : ''));
}

function spawnServer() {
  const port = 22000 + Math.floor(Math.random() * 14000);
  const child = spawn(process.execPath, [SERVER, '--port', String(port), '--host', '127.0.0.1', '--no-color'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { try { child.kill(); } catch (e) {} reject(new Error('server start timeout\n' + out)); }, 8000);
    child.stdout.on('data', (c) => {
      out += c.toString('utf8');
      const line = out.split(/\r?\n/).find((l) => l.startsWith('__FU_ROOM__ '));
      if (line) { clearTimeout(timer); try { resolve({ child, info: JSON.parse(line.slice('__FU_ROOM__ '.length)) }); } catch (e) { reject(e); } }
    });
    child.stderr.on('data', (c) => { out += c.toString('utf8'); });
    child.on('exit', (code) => { if (code !== null && code !== 0) { clearTimeout(timer); reject(new Error('server exit ' + code + '\n' + out)); } });
  });
}

async function main() {
  const srv = await spawnServer();
  const base = 'http://127.0.0.1:' + srv.info.port;
  const code = srv.info.code;
  const playerUrl = base + '/p/' + code;
  let gm = null;
  let pl = null;
  try {
    gm = await createSession({ name: 'roome2e-gm', viewport: { width: 1440, height: 1000, mobile: false } });
    await gm.navigate(srv.info.gmUrl);
    await gm.waitFor("window.FUApp && document.querySelector('#room-gm-drawer') && !document.querySelector('#room-gm-layer').hidden");
    await gm.waitFor("document.querySelector('#room-gm-sync-state').textContent.indexOf('已同步') >= 0", 8000);
    await gm.click('.room-gm-x');
    await gm.waitFor("document.querySelector('#room-gm-layer').hidden");
    console.log('ok - GM console ready and initial snapshot synced');

    // ------------------------------ 玩家加入 ------------------------------
    pl = await createSession({ name: 'roome2e-player', viewport: { width: 1440, height: 1000, mobile: false } });
    await pl.navigate(playerUrl);
    await pl.waitFor("!!document.querySelector('#gate') && document.querySelector('#gate').open");
    await pl.waitFor("document.querySelector('#room-code').textContent === " + JSON.stringify(code));
    await pl.waitFor("document.querySelectorAll('#join-hero option').length >= 2");
    const heroOpt = await pl.eval(() => {
      const opts = Array.from(document.querySelectorAll('#join-hero option'));
      const o = opts.find((x) => x.textContent.indexOf('卡米拉') >= 0);
      return o ? { value: o.value, label: o.textContent } : null;
    });
    assert(heroOpt, 'join dialog offers 卡米拉', heroOpt);
    await pl.setValue('#join-name', '艾莉', 'input');
    await pl.setValue('#join-hero', heroOpt.value, 'change');
    await pl.click('#gate-submit');
    await pl.waitFor("document.querySelector('#who') && !document.querySelector('#who').hidden");
    await pl.waitFor("document.querySelector('#who-name').textContent === '艾莉'");
    await pl.waitFor("document.querySelector('#who-hero').textContent.indexOf('卡米拉') >= 0");
    await pl.waitFor("document.querySelector('#campaign-title') && document.querySelector('#campaign-title').textContent === '星落之岛'");
    await pl.waitFor("document.querySelector('#conn').dataset.state === 'online'", 8000);
    assert(!(await pl.eval("document.querySelector('#gate').open")), 'gate closed after join');
    assert((await pl.eval("document.querySelectorAll('#heroes .tt-hero').length")) === 3, 'player sees 3 hero cards');
    assert((await pl.eval("document.querySelector('#clocks').textContent.indexOf('白吼的暴走') >= 0")), 'player sees clocks');
    assert((await pl.eval("document.querySelector('#npcs').textContent.indexOf('玛尔塔村长') >= 0")), 'player sees NPC name');
    assert(!(await pl.eval("document.querySelector('body').textContent.indexOf('实而不忧') >= 0")), 'NPC GM note not exposed on player table');
    console.log('ok - player joined as 艾莉 / 卡米拉, gate closed, table rendered with campaign data');

    // ------------------------------ GM 抽屉看到玩家 ------------------------------
    await gm.waitFor("document.querySelector('#room-gm-fab-meta').textContent.indexOf('1 人在线') >= 0", 5000);
    await gm.click('.room-gm-fab');
    await gm.waitFor("!!Array.from(document.querySelectorAll('.room-gm-player')).find(el => el.textContent.indexOf('艾莉') >= 0)");
    const gmRow = await gm.eval(() => {
      const row = Array.from(document.querySelectorAll('.room-gm-player')).find(el => el.textContent.indexOf('艾莉') >= 0);
      return { text: row.textContent, hero: row.querySelector('.room-gm-player-hero').textContent, online: !!row.querySelector('.room-gm-presence-dot.online') };
    });
    assert(gmRow.online && gmRow.hero.indexOf('卡米拉') >= 0, 'GM sees 艾莉 online with hero 卡米拉', gmRow);
    await gm.click('.room-gm-x');
    await gm.waitFor("document.querySelector('#room-gm-layer').hidden");
    console.log('ok - GM drawer shows player online and claim');

    // ------------------------------ GM 开始冲突 → 玩家桌实时当前行动者 ------------------------------
    await gm.click('.nav-item[data-page="combat"]');
    await gm.waitFor("!!document.querySelector('[data-action=\"combat-start\"]')", 5000);
    await gm.click('[data-action="combat-start"]');
    await gm.waitFor("!!document.querySelector('[data-action=\"combat-attack-open\"]')", 8000);
    const gmCombat = await gm.eval(() => {
      const body = document.querySelector('#page').textContent;
      return { active: true, hasStart: !!document.querySelector('[data-action="combat-attack-open"]') };
    });
    assert(gmCombat.hasStart, 'GM active combat page shown');
    await pl.waitFor("document.querySelector('#combat-body').textContent.indexOf('林间伏击') >= 0", 8000);
    await pl.waitFor("document.querySelector('#combat-body').textContent.indexOf('轮到你行动') >= 0", 5000);
    const playerCombat = await pl.eval(() => {
      const body = document.querySelector('#combat-body');
      return { text: body.textContent.replace(/\s+/g, ' ').trim(), heroCombat: !!document.querySelector('#heroes .tt-hero.is-mine .tt-hero-combat') };
    });
    assert(playerCombat.text.indexOf('当前行动者：卡米拉') >= 0, 'player table says current actor is 卡米拉');
    console.log('ok - GM starts combat; player table updates live: ' + playerCombat.text.slice(0, 90));
    await gm.shot('room-e2e-gm-combat.png');

    // ------------------------------ 玩家掷骰 → 公开掷骰流 ------------------------------
    const attrs = await pl.eval(() => Array.from(document.querySelectorAll('#roll-attr-a option')).map((o) => o.value));
    assert(attrs.length >= 2, 'roll attr options present', attrs);
    await pl.setValue('#roll-attr-a', attrs[0], 'change');
    await pl.setValue('#roll-attr-b', attrs[1], 'change');
    await pl.setValue('#roll-dl', '10', 'input');
    await pl.click('#roll-submit');
    await pl.waitFor("document.querySelector('#latest-panel').textContent.indexOf('对 DL 10') >= 0", 8000);
    let rolls = [];
    for (let i = 0; i < 30; i++) {
      const r = await (await fetch(base + '/api/room?code=' + code)).json();
      rolls = r.rolls || [];
      if (rolls.length >= 1) break;
      await sleep(100);
    }
    assert(rolls.length >= 1 && rolls[0].title.indexOf('卡米拉') === 0 && rolls[0].actor.name === '艾莉', 'roll broadcast stores actor and hero', rolls[0]);
    await pl.waitFor("document.querySelector('#feed').textContent.indexOf('艾莉') >= 0");
    const feedText = await pl.eval("document.querySelector('#feed').textContent.replace(/\\s+/g, ' ').trim()");
    assert(feedText.indexOf('卡米拉') >= 0, 'feed shows roll title');
    console.log('ok - player roll created: ' + rolls[0].result + ' / ' + rolls[0].detail);

    // 玩家桌桌面截图（冲突中，带「轮到你行动」）
    await pl.waitFor("document.querySelector('#latest-panel').textContent.length > 20");
    await pl.shot('room-e2e-table-desktop.png');

    // ------------------------------ 重载保留座位 ------------------------------
    await pl.reload();
    await pl.waitFor("document.querySelector('#who') && !document.querySelector('#who').hidden", 8000);
    await pl.waitFor("document.querySelector('#who-name').textContent === '艾莉'");
    await pl.waitFor("document.querySelector('#campaign-title') && document.querySelector('#campaign-title').textContent === '星落之岛'");
    await pl.waitFor("document.querySelector('#combat-body').textContent.indexOf('林间伏击') >= 0", 8000);
    await pl.waitFor("document.querySelector('#conn').dataset.state === 'online'", 8000);
    assert(!(await pl.eval("document.querySelector('#gate').open")), 'gate stays closed after reload with saved token');
    console.log('ok - reload keeps seat, claim, combat and connection');

    // ------------------------------ 玩家桌移动端截图 + 无横向溢出 ------------------------------
    await pl.setViewport({ width: 390, height: 844, mobile: true });
    await sleep(400);
    const mobileMetrics = await pl.eval(() => ({ cw: document.documentElement.clientWidth, iw: window.innerWidth, sw: document.documentElement.scrollWidth, bw: document.body.scrollWidth }));
    assert(mobileMetrics.iw === 390 && mobileMetrics.sw <= 390, 'player table mobile has no horizontal overflow', mobileMetrics);
    await pl.shot('room-e2e-table-mobile.png');
    console.log('ok - player table mobile 390px no overflow: ' + JSON.stringify(mobileMetrics));

    // ------------------------------ 玩家退出 ------------------------------
    await pl.click('#btn-exit');
    await pl.waitFor("document.querySelector('#leave-dialog') && document.querySelector('#leave-dialog').open");
    await pl.click('#leave-confirm');
    await pl.waitFor("document.querySelector('#gate') && document.querySelector('#gate').open", 8000);
    await pl.waitFor("!document.querySelector('#who') || document.querySelector('#who').hidden", 5000);
    const playersAfter = await (await fetch(base + '/api/room?code=' + code + '&token=' + encodeURIComponent(rolls[0].actor ? '' : ''))).json();
    assert(playersAfter.players.length === 0, 'player left room', playersAfter.players);
    await gm.click('.room-gm-fab');
    await gm.waitFor("document.querySelectorAll('.room-gm-player').length === 0", 5000);
    await gm.waitFor("document.querySelector('#room-gm-fab-meta').textContent.indexOf('0 人在线') >= 0", 5000);
    console.log('ok - player exit via dialog; GM drawer updates to 0 players');

    assert(gm.errors.length === 0, 'GM page errors', gm.errors);
    assert(gm.consoleErrors.length === 0, 'GM console errors', gm.consoleErrors);
    assert(pl.errors.length === 0, 'player page errors', pl.errors);
    assert(pl.consoleErrors.length === 0, 'player console errors', pl.consoleErrors);
    console.log('\nROOM E2E FLOW OK');
  } finally {
    if (gm) { try { await gm.close(); } catch (e) {} }
    if (pl) { try { await pl.close(); } catch (e) {} }
    try { srv.child.kill(); } catch (e) {}
    await sleep(250);
  }
}

main().catch((err) => {
  console.error('\nROOM E2E FLOW FAILED');
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
