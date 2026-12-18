'use strict';

/*
 * GM 替 NPC / 敌方掷骰端到端：
 *   控制台卡片与总览快捷入口 → 掷骰页 NPC 模式 → 记录公开检定历史
 *   → 玩家牌桌公开掷骰流收到「GM」记录；电脑与手机布局。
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
  if (!cond) throw new Error('ASSERT: ' + msg + (extra !== undefined ? (' — ' + JSON.stringify(extra)) : ''));
}

function spawnServer() {
  const port = 24000 + Math.floor(Math.random() * 14000);
  const child = spawn(process.execPath, [SERVER, '--port', String(port), '--host', '127.0.0.1', '--no-color'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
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
    child.on('exit', (code) => { if (code !== null && code !== 0) { clearTimeout(timer); reject(new Error('server exit ' + code + '\n' + out)); } });
  });
}

async function joinSpectator(session, playerUrl, name) {
  await session.navigate(playerUrl);
  await session.waitFor("!!document.querySelector('#gate') && document.querySelector('#gate').open");
  await session.waitFor("document.querySelectorAll('#join-hero option').length >= 2");
  await session.setValue('#join-name', name, 'input');
  await session.setValue('#join-hero', '', 'change');
  await session.click('#gate-submit');
  await session.waitFor("document.querySelector('#who-name') && document.querySelector('#who-name').textContent === " + JSON.stringify(name));
  await session.waitFor("document.querySelector('#conn') && document.querySelector('#conn').dataset.state === 'online'", 8000);
  await session.waitFor("!!document.querySelector('#tab-tavern')");
  await session.waitFor("!!document.querySelector('#feed')");
}

async function main() {
  const srv = await spawnServer();
  const base = 'http://127.0.0.1:' + srv.info.port;
  const code = srv.info.code;
  const gmUrl = srv.info.gmUrl.replace('localhost', '127.0.0.1');
  const playerUrl = base + '/p/' + code;
  let gm = null;
  let player = null;
  let mobile = null;
  try {
    gm = await createSession({ name: 'roomnpcgm', viewport: { width: 1440, height: 1000, mobile: false } });
    await gm.navigate(gmUrl);
    await gm.waitFor("window.FUApp && document.querySelector('#room-gm-drawer') && !document.querySelector('#room-gm-layer').hidden");
    await gm.waitFor("document.querySelector('#room-gm-sync-state') && document.querySelector('#room-gm-sync-state').textContent.indexOf('已同步') >= 0", 8000);

    // ------------------------------ GM 控制台入口 ------------------------------
    const consoleCard = await gm.eval(() => {
      const card = document.querySelector('.room-gm-roll-card');
      const btn = card ? card.querySelector('[data-room-gm-roll]') : null;
      return card ? { text: card.innerText.replace(/\s+/g, ' ').trim(), mode: btn ? btn.getAttribute('data-room-gm-roll') : null, visible: !!card.offsetParent } : null;
    });
    assert(consoleCard && consoleCard.visible, 'GM console NPC roll card is visible', consoleCard);
    assert(consoleCard.mode === 'npc', 'GM console NPC roll button targets npc mode', consoleCard.mode);
    assert(consoleCard.text.indexOf('替 NPC / 敌方掷骰') >= 0 && consoleCard.text.indexOf('公开掷骰流') >= 0, 'GM console NPC roll card explains where the result goes', consoleCard.text);
    await gm.shot('npc-roll-console.png');
    console.log('ok - GM console shows the NPC roll card');

    // ------------------------------ 总览快捷入口 ------------------------------
    await gm.click('.room-gm-x');
    await gm.waitFor("document.querySelector('#room-gm-layer').hidden");
    await gm.click('.nav-item[data-page="dashboard"]');
    await gm.waitFor("!!document.querySelector('.quick-card[data-action=\"open-npc-roll\"]')");
    const quick = await gm.eval(() => ({
      count: document.querySelectorAll('.quick-card').length,
      text: document.querySelector('.quick-card[data-action="open-npc-roll"]').innerText.replace(/\s+/g, ' ').trim(),
      overflow: document.documentElement.scrollWidth - window.innerWidth
    }));
    assert(quick.count === 5, 'overview has five quick cards', quick.count);
    assert(quick.text.indexOf('NPC / 敌方掷骰') >= 0, 'overview quick card names NPC rolling', quick.text);
    assert(quick.overflow <= 1, 'overview with five quick cards has no horizontal overflow', quick.overflow);
    await gm.shot('npc-roll-dashboard.png');
    console.log('ok - overview quick card advertises NPC rolls');

    await gm.click('.quick-card[data-action="open-npc-roll"]');
    await gm.waitFor("!!document.querySelector('[data-action=\"dice-mode\"][data-mode=\"npc\"][aria-pressed=\"true\"]')");
    await gm.waitFor("!!document.querySelector('#dice-npc-name')");
    const focused = await gm.eval(() => document.activeElement ? document.activeElement.id : null);
    assert(focused === 'dice-npc-name', 'NPC mode focuses the name field', focused);
    console.log('ok - dashboard quick card opens dice in NPC mode');

    // ------------------------------ 控制台按钮也能直达 ------------------------------
    await gm.click('.nav-item[data-page="dashboard"]');
    await gm.waitFor("!!document.querySelector('.room-gm-fab')");
    await gm.click('.room-gm-fab');
    await gm.waitFor("!document.querySelector('#room-gm-layer').hidden");
    await gm.click('[data-room-gm-roll="npc"]');
    await gm.waitFor("document.querySelector('#room-gm-layer').hidden");
    await gm.waitFor("!!document.querySelector('[data-action=\"dice-mode\"][data-mode=\"npc\"][aria-pressed=\"true\"]')");
    await gm.waitFor("!!document.querySelector('#dice-npc-name')");
    console.log('ok - GM console button opens dice in NPC mode');

    // ------------------------------ 玩家加入牌桌 ------------------------------
    player = await createSession({ name: 'roomnpcplayer', viewport: { width: 1440, height: 1000, mobile: false } });
    await joinSpectator(player, playerUrl, '测试玩家');
    console.log('ok - player table joined');

    // ------------------------------ 掷骰：NPC 名称与骰面 ------------------------------
    const suggestions = await gm.eval(() => Array.from(document.querySelectorAll('#dice-npc-names option')).map((o) => o.value));
    assert(suggestions.length >= 1, 'campaign NPC names are suggested', suggestions);
    const resourcesBefore = await gm.eval(() => JSON.stringify(window.FUApp.getState().heroes.map((h) => [h.state.hp, h.state.mp, h.state.ip, h.state.fp])));
    await gm.eval(() => { window.__origRandom = Math.random; Math.random = () => 0.999; });
    await gm.setValue('#dice-npc-name', '灰吼 A', 'input');
    await gm.setValue('#dice-manual-a', '8', 'change');
    await gm.setValue('#dice-manual-b', '10', 'change');
    await gm.click('[data-action="dice-dl"][data-dl="10"]');
    await sleep(150);
    await gm.click('[data-action="dice-roll"]');
    await gm.waitFor("document.querySelector('.dice-stage') && document.querySelector('.dice-stage').innerText.indexOf('NPC / 敌方 · 灰吼 A') >= 0");
    const gmRoll = await gm.eval(() => {
      const st = window.FUApp.getState();
      const h = st.history && st.history[0];
      return {
        title: h && h.title,
        result: h && h.result,
        detail: h && h.detail,
        resources: JSON.stringify(st.heroes.map((hero) => [hero.state.hp, hero.state.mp, hero.state.ip, hero.state.fp]))
      };
    });
    assert(gmRoll.title === 'NPC · 灰吼 A · d8 + d10 检定', 'NPC history title', gmRoll.title);
    assert(gmRoll.result && /成功|失败/.test(gmRoll.result), 'NPC history has a result line', gmRoll.result);
    assert(gmRoll.resources === resourcesBefore, 'NPC roll does not change hero resources', { before: resourcesBefore, after: gmRoll.resources });
    await gm.shot('npc-roll-gm.png');
    console.log('ok - NPC roll recorded in GM history: ' + gmRoll.title);

    // ------------------------------ 玩家公开掷骰流 ------------------------------
    await player.waitFor("document.querySelector('#feed') && document.querySelector('#feed').innerText.indexOf('NPC · 灰吼 A · d8 + d10 检定') >= 0", 10000);
    const feed = await player.eval(() => {
      const cards = Array.from(document.querySelectorAll('#feed .tt-roll'));
      const card = cards.find((c) => c.innerText.indexOf('NPC · 灰吼 A') >= 0);
      return {
        count: document.querySelector('#feed-count').textContent,
        text: card ? card.innerText.replace(/\s+/g, ' ').trim() : null,
        gmChip: card ? !!card.querySelector('.tt-actor-chip.is-gm') : false
      };
    });
    assert(feed.text && /18 对 DL 10/.test(feed.text) && feed.text.indexOf('成功') >= 0, 'player feed shows the NPC roll result', feed.text);
    assert(feed.gmChip, 'player feed marks the roll as GM public record');
    assert(feed.count === '共 1 条', 'player feed count reflects the GM roll', feed.count);
    await player.eval(() => { const el = document.querySelector('#feed-panel'); if (el) el.scrollIntoView({ block: 'center' }); });
    await sleep(400);
    await player.shot('npc-roll-player.png');
    console.log('ok - player public feed receives the GM NPC roll');

    // ------------------------------ 手机：控制台入口与 NPC 表单 ------------------------------
    mobile = await createSession({ name: 'roomnpcgmobile', viewport: { width: 390, height: 844, mobile: true } });
    await mobile.navigate(gmUrl);
    await mobile.waitFor("window.FUApp && document.querySelector('#room-gm-layer') && !document.querySelector('#room-gm-layer').hidden", 10000);
    await mobile.waitFor("document.querySelector('#room-gm-sync-state') && document.querySelector('#room-gm-sync-state').textContent.indexOf('已同步') >= 0", 8000);
    await mobile.shot('npc-roll-console-mobile.png');
    await mobile.click('[data-room-gm-roll="npc"]');
    await mobile.waitFor("!!document.querySelector('[data-action=\"dice-mode\"][data-mode=\"npc\"][aria-pressed=\"true\"]')");
    const mobileCheck = await mobile.eval(() => ({
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      modes: document.querySelectorAll('.dice-mode-btn').length,
      name: !!document.querySelector('#dice-npc-name'),
      send: (document.querySelector('[data-action="dice-roll"]') || {}).textContent || ''
    }));
    assert(mobileCheck.overflow <= 1, 'mobile GM dice page has no horizontal overflow', mobileCheck.overflow);
    assert(mobileCheck.modes === 3 && mobileCheck.name, 'mobile NPC mode exposes name and three modes', mobileCheck);
    assert(mobileCheck.send.indexOf('为 NPC 掷骰') >= 0, 'mobile roll button reads 为 NPC 掷骰', mobileCheck.send);
    await mobile.eval(() => { const el = document.querySelector('.dice-mode-row'); if (el) el.scrollIntoView({ block: 'center' }); });
    await sleep(400);
    await mobile.shot('npc-roll-gm-mobile.png');
    console.log('ok - mobile GM console and NPC dice mode layout');

    await gm.eval(() => { Math.random = window.__origRandom; });
    assert(gm.errors.length === 0, 'GM page errors', gm.errors);
    assert(gm.consoleErrors.length === 0, 'GM console errors', gm.consoleErrors);
    assert(player.errors.length === 0, 'player page errors', player.errors);
    assert(player.consoleErrors.length === 0, 'player console errors', player.consoleErrors);
    assert(mobile.errors.length === 0, 'mobile page errors', mobile.errors);
    assert(mobile.consoleErrors.length === 0, 'mobile console errors', mobile.consoleErrors);
    console.log('\nROOM NPC ROLL FLOW OK');
  } finally {
    if (mobile) { try { await mobile.close(); } catch (e) {} }
    if (player) { try { await player.close(); } catch (e) {} }
    if (gm) { try { await gm.close(); } catch (e) {} }
    try { srv.child.kill(); } catch (e) {}
    await sleep(250);
  }
}

main().catch((err) => {
  console.error('\nROOM NPC ROLL FLOW FAILED');
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
