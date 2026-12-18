'use strict';

/* Player table QA against the real room-server.js + headless Edge (via ../lib.js). */

const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const { createSession, sleep } = require('../lib.js');

const ROOT = path.resolve(__dirname, '..', '..');
const PORT = 8917;
const BASE = 'http://127.0.0.1:' + PORT;
const results = [];
function check(name, ok, extra) {
  results.push({ name, ok: !!ok, extra: extra || '' });
  console.log((ok ? '[PASS] ' : '[FAIL] ') + name + (extra ? ' — ' + extra : ''));
}

function startRoomServer() {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['room-server.js', '--port', String(PORT), '--host', '127.0.0.1'], {
      cwd: ROOT,
      stdio: ['ignore', 'pipe', 'pipe']
    });
    let buf = '';
    const timer = setTimeout(() => { try { child.kill(); } catch (e) {} reject(new Error('room-server start timeout: ' + buf)); }, 12000);
    child.stdout.on('data', (chunk) => {
      buf += chunk.toString('utf8');
      const m = /__FU_ROOM__ (\{.*\})/.exec(buf);
      if (m) {
        clearTimeout(timer);
        resolve({ child, info: JSON.parse(m[1]) });
      }
    });
    child.stderr.on('data', (chunk) => { buf += chunk.toString('utf8'); });
    child.on('exit', (code) => { clearTimeout(timer); reject(new Error('room-server exited early: ' + code + '\n' + buf)); });
  });
}

async function gmPost(gmToken, where, state) {
  const res = await fetch(BASE + '/api/gm/state?token=' + encodeURIComponent(gmToken), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ state })
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error('gm state failed: ' + res.status + ' ' + (data && data.error));
  return data;
}

function buildState(tweaks) {
  const now = Date.now();
  const base = {
    app: '最终物语 · 冒险工具箱',
    campaign: {
      name: '星落之岛',
      summary: '一座被星辉眷顾的小岛。旧灯塔停摆，森林深处传来巨狼的咆哮，而浮空学院寄来了一封语焉不详的信。',
      clocks: [
        { name: '白狼的暴走', segments: 8, filled: 3, kind: 'danger', note: '当它被填满时，白狼会袭击星落村。' },
        { name: '找回星落圣物', segments: 6, filled: 2, kind: 'goal', note: '' },
        { name: '重燃旧灯塔', segments: 4, filled: 0, kind: 'goal', note: '需要三枚星辉结晶。' }
      ],
      threads: [
        { name: '浮空学院的来信', detail: '信中提到灯塔下的封印正在松动。', status: 'open' },
        { name: '失踪的守塔人', detail: '最后被人看见是在北岸。', status: 'closed' }
      ],
      npcs: [
        { name: '村长 · 梅洛', role: '忧心忡忡的调停者' },
        { name: '灰羽商会的掌柜', role: '消息灵通，价码不低' }
      ],
      sessions: [
        { no: 1, title: '灯塔下的来客', date: '2026-12-01', summary: '小队在渡口遇到自称学院信使的少女，她带来了一封封蜡的信和半枚星辉结晶。' },
        { no: 2, title: '林间的爪痕', date: '2026-12-08', summary: '' }
      ]
    },
    heroes: [
      {
        id: 'h1', name: '卡米拉', identity: '流浪佣兵', origin: '星落之岛', theme: '守护',
        attrs: { dex: 8, ins: 6, mig: 10, wlp: 8 },
        classes: [{ name: '武器大师', level: 3 }, { name: '吟唱者', level: 2 }],
        state: { hp: 42, mp: 30, ip: 3, fp: 1 },
        derived: { level: 5, maxHp: 55, maxMp: 40, maxIp: 5, crisis: 27, pdef: 12, mdef: 10, init: 0 },
        bonds: [
          { name: '星落村的村民', emotions: ['信任', '担忧'] },
          { name: '伊瑟琳', emotions: ['仰慕'] }
        ]
      },
      {
        id: 'h2', name: '伊瑟琳', identity: '学院学徒', origin: '浮空学院', theme: '求知',
        attrs: { dex: 6, ins: 10, mig: 6, wlp: 8 },
        classes: [{ name: '元素师', level: 4 }, { name: '博学士', level: 1 }],
        state: { hp: 21, mp: 38, ip: 1, fp: 2 },
        derived: { level: 5, maxHp: 34, maxMp: 46, maxIp: 3, crisis: 17, pdef: 8, mdef: 14, init: 2 },
        bonds: [{ name: '导师 · 奥兰', emotions: ['亏欠'] }]
      },
      {
        id: 'h3', name: '罗宾·灰羽', identity: '边境猎人', origin: '雾林', theme: '自由',
        attrs: { dex: 10, ins: 8, mig: 8, wlp: 6 },
        classes: [{ name: '神射手', level: 3 }, { name: '旅人', level: 2 }],
        state: { hp: 33, mp: 20, ip: 2, fp: 0 },
        derived: { level: 5, maxHp: 44, maxMp: 28, maxIp: 4, crisis: 22, pdef: 10, mdef: 9, init: 3 },
        bonds: []
      }
    ],
    combat: {
      name: '林间伏击', round: 2, currentUnitId: 'u-h1', currentSide: 'hero', firstSide: 'hero', result: null,
      units: [
        { id: 'u-h1', kind: 'hero', side: 'hero', refId: 'h1', name: '卡米拉', roleLabel: '武器大师', level: 5, maxHp: 55, maxMp: 40, maxIp: 5, hp: 42, mp: 30, ip: 3, fp: 1, pdef: 12, mdef: 10, init: 12, guard: true, alive: true, statuses: ['dazed'] },
        { id: 'u-h2', kind: 'hero', side: 'hero', refId: 'h2', name: '伊瑟琳', roleLabel: '元素师', level: 5, maxHp: 34, maxMp: 46, maxIp: 3, hp: 21, mp: 38, ip: 1, fp: 2, pdef: 8, mdef: 14, init: 10, guard: false, alive: true, statuses: [] },
        { id: 'u-f1', kind: 'foe', side: 'foe', refId: null, name: '灰狼', roleLabel: '野兽', level: 3, maxHp: 30, maxMp: 0, maxIp: 0, hp: 18, mp: 0, ip: 0, fp: 0, pdef: 9, mdef: 7, init: 9, guard: false, alive: true, statuses: ['angry'] },
        { id: 'u-f2', kind: 'foe', side: 'foe', refId: null, name: '灰狼', roleLabel: '野兽', level: 3, maxHp: 30, maxMp: 0, maxIp: 0, hp: 0, mp: 0, ip: 0, fp: 0, pdef: 9, mdef: 7, init: 8, guard: false, alive: false, statuses: [] }
      ],
      log: [
        { id: 'l1', time: now - 300000, text: '卡米拉 举盾掩护伊瑟琳，获得防御状态。', tone: 'info' },
        { id: 'l2', time: now - 240000, text: '灰狼 扑向卡米拉，造成 8 点伤害。', tone: 'danger' },
        { id: 'l3', time: now - 180000, text: '卡米拉 击倒了一头灰狼。', tone: 'success' }
      ]
    },
    history: [
      { id: 'hx1', time: now - 600000, type: 'check', title: '卡米拉 · 潜行检定', result: '16 对 DL 13 · 成功', tone: 'success', detail: 'DEX d8(6) + INS d6(5) + 5' },
      { id: 'hx2', time: now - 420000, type: 'check', title: '罗宾 · 先攻检定', result: '9 对 DL 9 · 成功', tone: 'success', detail: 'DEX d10(4) + INS d8(4) + 1' },
      { id: 'hx3', time: now - 360000, type: 'attack', title: '灰狼 · 撕咬', result: '11 点伤害', tone: 'attack', detail: 'MIG d8(5) + MIG d8(4) + 2' },
      { id: 'hx4', time: now - 300000, type: 'check', title: '伊瑟琳 · 解析封印', result: '18 对 DL 16 · 成功', tone: 'success', detail: 'INS d10(8) + WLP d8(7) + 3' },
      { id: 'hx5', time: now - 250000, type: 'check', title: '罗宾 · 翻越断墙', result: '6 对 DL 10 · 失败', tone: 'fail', detail: 'DEX d10(2) + MIG d8(3) + 1' }
    ],
    statusLabels: { dazed: '眩晕', angry: '愤怒', poisoned: '中毒', shaken: '动摇', slow: '缓慢', weak: '虚弱' }
  };
  if (tweaks) tweaks(base);
  return base;
}

async function main() {
  const { child, info } = await startRoomServer();
  console.log('room server:', info.port, info.code);
  check('server prints __FU_ROOM__', !!info.code && !!info.gmToken);
  let session = null;
  try {
    session = await createSession({ name: 'room-player', viewport: { width: 1440, height: 1000, mobile: false } });
    const gmToken = info.gmToken;
    const code = info.code;

    // ---------- 1. 404 room ----------
    await session.navigate(BASE + '/p/ZZZZ99');
    await session.waitFor("!document.getElementById('screen-missing').hidden", 6000);
    check('room 404 shows missing screen', true);
    check('gate closed on 404', await session.eval("!document.getElementById('gate').open"));
    await session.shot('room-player-404.png');

    // ---------- 2. gate before state ----------
    await session.navigate(BASE + '/p/' + code);
    await session.waitFor("document.getElementById('gate').open", 6000);
    await sleep(400);
    check('gate opens for valid room before state', true);
    check('gate shows waiting campaign copy', (await session.eval("document.getElementById('gate-campaign-name').textContent")).includes('尚未发牌'));
    check('desktop no horizontal overflow (gate)', await session.eval('document.documentElement.scrollWidth <= window.innerWidth + 1'), 'scrollWidth=' + await session.eval('document.documentElement.scrollWidth'));
    await session.shot('room-player-gate-desktop.png');

    // empty name validation
    await session.click('#gate-submit');
    await sleep(200);
    check('empty nickname rejected inline', await session.eval("!document.getElementById('gate-error').hidden && document.getElementById('gate-error').textContent.includes('昵称')"));

    // join as spectator while no state
    await session.setValue('#join-name', '小明');
    await session.click('#gate-submit');
    await session.waitFor("!document.getElementById('screen-table').hidden", 6000);
    await session.waitFor("document.getElementById('gate').open === false || !document.getElementById('gate').open", 3000).catch(() => {});
    check('join as spectator before state', await session.eval("!document.getElementById('screen-table').hidden && document.getElementById('gate').open === false"));
    check('waiting-for-GM panel visible before state', await session.eval("!document.getElementById('waiting-panel').hidden && document.getElementById('layout').hidden"));
    await session.waitFor("document.getElementById('conn').dataset.state === 'online'", 5000);
    check('SSE connected after join', true);
    check('who chip shows spectator', (await session.eval("document.getElementById('who-hero').textContent")).includes('旁观'));
    await sleep(300);
    await session.shot('room-player-waiting-desktop.png');

    // ---------- 3. GM pushes state, live update ----------
    const state = buildState();
    await gmPost(gmToken, 'state', state);
    await session.waitFor("!document.getElementById('layout').hidden && document.getElementById('waiting-panel').hidden", 6000);
    await session.waitFor("document.getElementById('heroes').children.length === 3", 6000);
    check('live state update fills campaign/combat/party', true);
    check('my-turn banner shows for claimed unit only after claim (spectator now)', await session.eval("!document.querySelector('.tt-turn-banner')"));
    check('spectator can still roll any hero (unclaimed = no my-turn banner)', await session.eval("!document.getElementById('roll-submit').disabled && document.getElementById('roll-locked').hidden && !document.querySelector('.tt-turn-banner')"));
    await sleep(400);
    await session.shot('room-player-table-desktop.png', { fullPage: true });

    // claim hero via party select
    await session.setValue('#claim-select', 'h1', 'change');
    await session.waitFor("document.querySelector('.tt-turn-banner') !== null", 5000);
    check('claim hero updates you + shows my-turn banner', (await session.eval("document.getElementById('who-hero').textContent")).includes('卡米拉'));
    check('roller unlocked after claim and default hero = mine', await session.eval("document.getElementById('roll-hero').value === 'h1' && !document.getElementById('roll-submit').disabled"));
    await sleep(300);
    await session.shot('room-player-table-desktop.png', { fullPage: true });
    await session.shot('room-player-myturn-desktop.png');
    const submitColor = await session.eval("getComputedStyle(document.getElementById('roll-submit')).color");
    const submitBg = await session.eval("getComputedStyle(document.getElementById('roll-submit')).backgroundColor");
    check('primary roll button text is cream on forest', submitColor === 'rgb(251, 244, 227)' && submitBg === 'rgb(31, 58, 49)', submitColor + ' on ' + submitBg);

    // ---------- 4. roller validation + roll ----------
    await session.setValue('#roll-dl', '99');
    await session.click('#roll-submit');
    await sleep(200);
    check('DL 99 rejected inline', await session.eval("!document.getElementById('roll-error').hidden && document.getElementById('roll-error').textContent.includes('DL')"));
    let rollReqSeen = false;
    await session.setValue('#roll-dl', '10');
    await session.click('.tt-dl-btn[data-dl="13"]');
    check('DL quick button sets 13 + aria-pressed', await session.eval("document.getElementById('roll-dl').value === '13' && document.querySelector('.tt-dl-btn[data-dl=\\'13\\']').getAttribute('aria-pressed') === 'true'"));
    await session.click('#roll-mod-inc');
    await session.click('#roll-mod-inc');
    check('mod stepper works', await session.eval("document.getElementById('roll-mod').value === '2'"));
    const firstFeedCount = await session.eval("document.querySelectorAll('#feed .tt-roll').length");
    await session.click('#roll-submit');
    await session.waitFor("document.querySelectorAll('#feed .tt-roll').length == " + (firstFeedCount + 1), 6000);
    await session.waitFor("document.getElementById('latest-panel').classList.contains('is-fresh') || !document.getElementById('latest-panel').classList.contains('is-empty')", 3000);
    check('player roll posted, appended to merged feed, latest updated', true);
    check('feed merged with GM history + sorted (first card is my roll)', await session.eval("(function(){var c=document.querySelectorAll('#feed .tt-roll');return c.length === 6 && c[0].textContent.indexOf('卡米拉') >= 0 && c[0].textContent.indexOf('小明') >= 0;})()"));
    check('feed has both GM and player chips', await session.eval("document.querySelectorAll('#feed .tt-actor-chip.is-gm').length >= 3 && document.querySelectorAll('#feed .tt-actor-chip.is-me').length >= 1"));
    check('latest result shows result text', await session.eval("document.querySelector('#latest-body .tt-latest-result') && document.querySelector('#latest-body .tt-latest-result').textContent.length > 3"), await session.eval("document.querySelector('#latest-body .tt-latest-result') ? document.querySelector('#latest-body .tt-latest-result').textContent : ''"));
    check('roll error hidden after success', await session.eval("document.getElementById('roll-error').hidden"));
    await session.shot('room-player-after-roll-desktop.png', { fullPage: true });

    // second roll: pending state (we can at least confirm the button busy toggles synchronously via submit interception)
    await session.eval("(function(){window.__realFetch=window.fetch;window.fetch=function(u,o){if(String(u).indexOf('/api/roll')===0){return new Promise(function(res){setTimeout(function(){res(window.__realFetch(u,o));},700);});}return window.__realFetch(u,o);};})()");
    await session.click('#roll-submit');
    await sleep(150);
    const pending = await session.eval("(function(){var b=document.getElementById('roll-submit');return b.textContent+'|'+b.disabled+'|'+document.getElementById('roll-form').getAttribute('aria-busy');})()");
    check('pending state shown while rolling', pending === '掷骰中…|true|true', pending);
    await session.waitFor("!document.getElementById('roll-submit').disabled", 6000);
    await session.eval("window.fetch=window.__realFetch; window.__realFetch=null;");

    // ---------- 5. live update with XSS payload in name ----------
    const state2 = buildState((s) => {
      s.heroes[2].name = '<img src=x onerror="window.__xss=1">罗宾';
      s.campaign.threads[0].detail = '<script>window.__xss=2<\/script> 线索文本';
      s.history.unshift({ id: 'hx0', time: Date.now() - 1000, type: 'check', title: '<b>GM</b> 的公开检定', result: '<img src=x onerror="window.__xss=3"> 结果', tone: 'crit', detail: '<svg onload="window.__xss=4">' });
    });
    await gmPost(gmToken, 'state', state2);
    await session.waitFor("document.getElementById('heroes').textContent.indexOf('<img src=x') >= 0", 6000);
    await sleep(300);
    check('XSS payload rendered as text', await session.eval("window.__xss === undefined && document.querySelectorAll('#heroes img, #heroes svg[onload], #threads script').length === 0"));
    check('feed shows GM crit history entry from snapshot', await session.eval("document.querySelector('#feed .tone-crit') !== null"));

    // ---------- 6. combat ends (result banner, turn banner removed) ----------
    const state3 = buildState((s) => {
      s.combat.result = 'victory';
      s.combat.currentUnitId = null;
      s.combat.units[2].alive = false;
      s.combat.units[2].hp = 0;
    });
    await gmPost(gmToken, 'state', state3);
    await session.waitFor("document.querySelector('.tt-result-banner') !== null", 6000);
    check('combat result banner appears, my-turn banner gone', await session.eval("!document.querySelector('.tt-turn-banner') && document.querySelector('.tt-result-banner').textContent.includes('英雄方获胜')"));

    // ---------- 7. reconnect banner (offline emulation) ----------
    await session.send('Network.enable');
    await session.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
    await session.waitFor("!document.getElementById('conn-strip').hidden", 6000);
    check('reconnect strip visible when offline', true);
    check('conn state not online', (await session.eval("document.getElementById('conn').dataset.state")) !== 'online', await session.eval("document.getElementById('conn').dataset.state"));
    check('data kept during disconnect', await session.eval("document.querySelectorAll('#heroes .tt-hero').length === 3"));
    await session.shot('room-player-reconnect-desktop.png');
    await session.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    await session.waitFor("document.getElementById('conn-strip').hidden && document.getElementById('conn').dataset.state === 'online'", 8000);
    check('auto reconnect restores online state', true);

    // offline roll error: go offline and click roll -> client fetch fails -> inline message
    await session.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
    await sleep(400);
    await session.click('#roll-submit');
    await session.waitFor("!document.getElementById('roll-error').hidden", 5000);
    check('roll network failure shows inline error', (await session.eval("document.getElementById('roll-error').textContent")).includes('网络'), await session.eval("document.getElementById('roll-error').textContent"));
    await session.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    await session.waitFor("document.getElementById('conn').dataset.state === 'online'", 8000);

    // ---------- 8. desktop overflow + reload persistence ----------
    check('desktop 1440 no horizontal overflow (table)', await session.eval('document.documentElement.scrollWidth <= window.innerWidth + 1'), 'scroll=' + await session.eval('document.documentElement.scrollWidth'));
    await session.reload();
    await session.waitFor("!document.getElementById('screen-table').hidden", 6000);
    await session.waitFor("document.querySelectorAll('#heroes .tt-hero').length === 3", 6000);
    check('token persistence: reload rejoins without gate', await session.eval("document.getElementById('gate').open === false"));
    await session.waitFor("document.getElementById('conn').dataset.state === 'online'", 6000);
    check('who chip restored after reload', (await session.eval("document.getElementById('who-hero').textContent")).includes('卡米拉'));

    // ---------- 9. removed (kicked) -> gate with notice ----------
    const gmInfo = await fetch(BASE + '/api/gm/info?token=' + encodeURIComponent(gmToken)).then((r) => r.json());
    const me = gmInfo.players.find((p) => p.name === '小明');
    check('GM info lists the player as online', !!me && me.online === true, JSON.stringify(gmInfo.players));
    await fetch(BASE + '/api/gm/kick?token=' + encodeURIComponent(gmToken), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ playerId: me.id }) });
    await session.waitFor("document.getElementById('gate').open", 6000);
    check('kicked player sees gate with notice', await session.eval("!document.getElementById('gate-notice').hidden && document.getElementById('gate-notice').textContent.includes('移出')"));
    await sleep(300);
    await session.shot('room-player-removed-desktop.png');

    // ---------- 10. mobile 390 rejoin ----------
    await session.setViewport({ width: 390, height: 844, mobile: true });
    await session.navigate(BASE + '/p/' + code);
    await session.waitFor("document.getElementById('gate').open", 6000);
    await sleep(500);
    check('mobile 390 gate no horizontal overflow', await session.eval('document.documentElement.scrollWidth <= window.innerWidth + 1'), 'scroll=' + await session.eval('document.documentElement.scrollWidth'));
    await session.shot('room-player-gate-mobile.png');
    await session.setValue('#join-name', '阿岚');
    await session.setValue('#join-hero', 'h3', 'change');
    await session.click('#gate-submit');
    await session.waitFor("!document.getElementById('screen-table').hidden", 6000);
    await session.waitFor("document.querySelectorAll('#heroes .tt-hero').length === 3", 6000);
    await session.waitFor("document.getElementById('conn').dataset.state === 'online'", 6000);
    await sleep(500);
    check('mobile join with hero claim', (await session.eval("document.getElementById('who-hero').textContent")).includes('罗宾'));
    check('mobile 390 table no horizontal overflow', await session.eval('document.documentElement.scrollWidth <= window.innerWidth + 1'), 'scroll=' + await session.eval('document.documentElement.scrollWidth') + ' inner=' + await session.eval('window.innerWidth'));
    // find any elements wider than viewport
    const overflowers = await session.eval("(function(){var out=[];document.querySelectorAll('#screen-table *').forEach(function(el){var r=el.getBoundingClientRect();if(!(r.width && r.right > window.innerWidth + 1)) return; if(getComputedStyle(el).position === 'fixed') return; var p=el.parentElement,clipped=false; while(p && p!==document.body){var s=getComputedStyle(p); if(['hidden','clip','auto','scroll'].indexOf(s.overflowX) >= 0){clipped=true;break;} p=p.parentElement;} if(!clipped) out.push((el.className||el.tagName)+':'+Math.round(r.right));});return out.slice(0,8);})()");
    check('no child element overflows viewport at 390', overflowers.length === 0, JSON.stringify(overflowers));
    await session.shot('room-player-table-mobile.png', { fullPage: true });
    await session.shot('room-player-table-mobile-top.png');

    // mobile turn state: give 阿岚's claimed hero a unit + make it their turn
    const stateM = buildState((s) => {
      s.combat.units.splice(2, 0, { id: 'u-h3', kind: 'hero', side: 'hero', refId: 'h3', name: '罗宾·灰羽', roleLabel: '神射手', level: 5, maxHp: 44, maxMp: 28, maxIp: 4, hp: 33, mp: 20, ip: 2, fp: 0, pdef: 10, mdef: 9, init: 11, guard: false, alive: true, statuses: [] });
      s.combat.currentUnitId = 'u-h3';
      s.combat.currentSide = 'hero';
      s.combat.result = null;
    });
    await gmPost(gmToken, 'state', stateM);
    await session.waitFor("document.querySelector('.tt-turn-banner') !== null", 6000);
    await sleep(350);
    const mob = await session.eval("(function(){var t=document.querySelector('.tt-turn-banner').getBoundingClientRect(),c=document.getElementById('combat-panel').getBoundingClientRect(),r=document.getElementById('roller-panel').getBoundingClientRect(),l=document.getElementById('latest-panel').getBoundingClientRect(),p=document.getElementById('party-panel').getBoundingClientRect();return {bannerTop:Math.round(t.top),vh:window.innerHeight,c:Math.round(c.top),r:Math.round(r.top),l:Math.round(l.top),p:Math.round(p.top)};})()");
    check('mobile: my-turn banner within first screen', mob.bannerTop < mob.vh, JSON.stringify(mob));
    check('mobile order: combat -> roller -> latest -> party', mob.c < mob.r && mob.r < mob.l && mob.l < mob.p, JSON.stringify(mob));
    await session.shot('room-player-myturn-mobile.png');
    await session.shot('room-player-table-mobile-turn.png', { fullPage: true });

    // mobile roll
    await session.click('#roll-submit');
    await sleep(900);
    check('mobile roll works', await session.eval("document.querySelector('#latest-body .tt-latest-result') !== null"));
    check('mobile 390 no overflow after roll', await session.eval('document.documentElement.scrollWidth <= window.innerWidth + 1'));

    // ---------- errors ----------
    const errs = session.errors.slice();
    console.log('runtime/log errors captured:', JSON.stringify(errs));
    const unexpected = errs.filter((e) => !/ERR_INTERNET_DISCONNECTED|ERR_NETWORK_CHANGED|Failed to load resource|net::ERR/i.test(e));
    check('no unexpected console/runtime errors', unexpected.length === 0, JSON.stringify(unexpected));
    check('no uncaught page exceptions in evaluation', session.consoleErrors.filter((e) => !/ERR_INTERNET|Failed to load resource/i.test(e)).length === 0, JSON.stringify(session.consoleErrors));
  } catch (err) {
    console.error('QA SCRIPT ERROR:', err && err.stack || err);
    results.push({ name: 'script completed', ok: false, extra: String(err && err.message || err) });
    if (session) { try { await session.shot('room-player-error-state.png'); } catch (e) {} }
  } finally {
    try { if (session) await session.close(); } catch (e) {}
    try { child.kill(); } catch (e) {}
  }
  const failed = results.filter((r) => !r.ok);
  console.log('\n===== SUMMARY: ' + (results.length - failed.length) + '/' + results.length + ' passed =====');
  failed.forEach((f) => console.log('FAILED: ' + f.name + ' ' + f.extra));
  fs.writeFileSync(path.join(__dirname, 'qa-player-results.json'), JSON.stringify({ at: new Date().toISOString(), results }, null, 2));
  process.exit(failed.length ? 1 : 0);
}

main();
