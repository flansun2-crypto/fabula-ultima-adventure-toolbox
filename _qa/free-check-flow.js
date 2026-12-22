'use strict';

/*
 * 自由检定（不设 DL）端到端：
 *   GM 主应用掷骰页三种掷骰者都能选「自由」→ 结果与历史不带 DL、大成功 / 大失败照常；
 *   切回 DL 档位退出自由；玩家牌桌也能自由掷骰，服务端 /api/roll 接受并校验 free；
 *   桌面与手机布局。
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

function api(base, method, pathname, body) {
  return fetch(base + pathname, {
    method,
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body)
  }).then(async (res) => {
    let data = null;
    try { data = await res.json(); } catch (err) {}
    return { status: res.status, data };
  });
}

function gmStageState(session) {
  return session.eval(() => {
    const stage = document.querySelector('.dice-stage');
    const pill = stage ? stage.querySelector('.result-pill') : null;
    const label = stage ? stage.querySelector('.stage-label') : null;
    const total = stage ? stage.querySelector('.stage-total') : null;
    return {
      text: stage ? stage.innerText.replace(/\s+/g, ' ').trim() : '',
      label: label ? label.textContent.trim() : '',
      pill: pill ? { text: pill.textContent.trim(), cls: pill.className } : null,
      total: total ? total.textContent.replace(/\s+/g, ' ').trim() : '',
      empty: !!(stage && stage.querySelector('.stage-empty')),
      fpButton: !!document.querySelector('[data-action="dice-fp"]'),
      history: (window.FUApp.getState().history || [])[0] || null
    };
  });
}

async function joinPlayer(session, playerUrl, name, heroName) {
  await session.navigate(playerUrl);
  await session.waitFor("!!document.querySelector('#gate') && document.querySelector('#gate').open");
  await session.waitFor("document.querySelectorAll('#join-hero option').length >= 2");
  const heroOpt = await session.eval((wanted) => {
    const o = Array.from(document.querySelectorAll('#join-hero option')).find((x) => x.textContent.indexOf(wanted) >= 0);
    return o ? { value: o.value, label: o.textContent } : null;
  }, heroName);
  assert(heroOpt, 'join dialog offers ' + heroName, heroOpt);
  await session.setValue('#join-name', name, 'input');
  await session.setValue('#join-hero', heroOpt.value, 'change');
  await session.click('#gate-submit');
  await session.waitFor("document.querySelector('#who') && !document.querySelector('#who').hidden");
  await session.waitFor("document.querySelector('#who-name').textContent === " + JSON.stringify(name));
  await session.waitFor("document.querySelector('#conn').dataset.state === 'online'", 8000);
  await session.waitFor("!!document.querySelector('#tab-tavern')");
  await session.waitFor("!!document.querySelector('#roll-form')");
}

async function main() {
  const srv = await spawnServer();
  const base = 'http://127.0.0.1:' + srv.info.port;
  const code = srv.info.code;
  const gmUrl = srv.info.gmUrl.replace('localhost', '127.0.0.1');
  const playerUrl = base + '/p/' + code;
  let gm = null;
  let player = null;
  try {
    gm = await createSession({ name: 'freecheckgm', viewport: { width: 1440, height: 1000, mobile: false } });
    await gm.navigate(gmUrl);
    await gm.waitFor("window.FUApp && document.querySelector('#room-gm-drawer') && !document.querySelector('#room-gm-layer').hidden");
    await gm.waitFor("document.querySelector('#room-gm-sync-state') && document.querySelector('#room-gm-sync-state').textContent.indexOf('已同步') >= 0", 8000);
    await gm.click('.room-gm-x');
    await gm.waitFor("document.querySelector('#room-gm-layer').hidden");
    await gm.click('.nav-item[data-page="dice"]');
    await gm.waitFor("!!document.querySelector('.dice-form') && !!document.querySelector('[data-action=\"dice-free\"]')");
    await gm.eval(() => { window.__origRandom = Math.random; Math.random = () => 0.999; });
    await gm.setValue('#dice-mod', '0', 'input');

    // ------------------------------ GM：英雄 + 自由 ------------------------------
    await gm.click('[data-action="dice-free"]');
    await sleep(150);
    const freeUi = await gm.eval(() => ({
      freeActive: document.querySelector('[data-action="dice-free"]').getAttribute('aria-pressed'),
      freeText: document.querySelector('[data-action="dice-free"]').textContent.replace(/\s+/g, ' ').trim(),
      dlActive: document.querySelectorAll('.dl-chip.active[data-dl]').length,
      customDisabled: !!document.querySelector('#dice-custom-dl').disabled,
      customPlaceholder: document.querySelector('#dice-custom-dl').getAttribute('placeholder'),
      rollText: document.querySelector('[data-action="dice-roll"]').textContent.replace(/\s+/g, ' ').trim(),
      hint: (document.querySelector('.roll-hint') || {}).textContent || ''
    }));
    assert(freeUi.freeActive === 'true', '自由 chip is pressed', freeUi);
    assert(freeUi.freeText.indexOf('自由') >= 0 && freeUi.freeText.indexOf('不设 DL') >= 0, '自由 chip text', freeUi.freeText);
    assert(freeUi.dlActive === 0, 'no DL chip is active in free mode', freeUi.dlActive);
    assert(freeUi.customDisabled === true, 'custom DL input disabled in free mode', freeUi.customDisabled);
    assert(freeUi.customPlaceholder.indexOf('自由检定') >= 0, 'custom DL placeholder explains free mode', freeUi.customPlaceholder);
    assert(freeUi.rollText.indexOf('掷自由检定') >= 0, 'roll button says 掷自由检定', freeUi.rollText);
    assert(freeUi.hint.indexOf('自由检定') >= 0 && freeUi.hint.indexOf('不设 DL') >= 0, 'hint explains free check', freeUi.hint);
    await gm.click('[data-action="dice-roll"]');
    await gm.waitFor("document.querySelector('.dice-stage') && document.querySelector('.dice-stage').innerText.indexOf('自由检定') >= 0");
    const heroFree = await gmStageState(gm);
    assert(heroFree.label === '检定结果 · 自由检定', 'stage head shows 自由检定 without DL', heroFree.label);
    assert(heroFree.pill && heroFree.pill.text === '自由检定' && heroFree.pill.cls.indexOf('is-free') >= 0, 'free pill shown', heroFree.pill);
    assert(heroFree.text.indexOf('18') >= 0 && heroFree.text.indexOf('不设 DL') >= 0, 'stage shows total and 不设 DL', heroFree.text);
    assert(heroFree.text.indexOf('对 DL') < 0 && heroFree.text.indexOf('DL 10') < 0, 'stage does not mention any DL', heroFree.text);
    assert(heroFree.history && heroFree.history.result === '自由检定 · 总计 18' && heroFree.history.tone === 'info', 'hero free history line', heroFree.history);
    await gm.shot('free-01-gm-hero.png');
    console.log('ok - GM hero free check: ' + heroFree.history.result);

    // ------------------------------ GM：点 DL 档位退出自由 ------------------------------
    await gm.click('[data-action="dice-dl"][data-dl="10"]');
    await sleep(150);
    const afterDl = await gm.eval(() => ({
      freeActive: document.querySelector('[data-action="dice-free"]').getAttribute('aria-pressed'),
      dlActive: Array.from(document.querySelectorAll('.dl-chip.active[data-dl]')).map((c) => c.textContent.replace(/\s+/g, ' ').trim()),
      customDisabled: !!document.querySelector('#dice-custom-dl').disabled,
      rollText: document.querySelector('[data-action="dice-roll"]').textContent.replace(/\s+/g, ' ').trim(),
      empty: !!document.querySelector('.dice-stage .stage-empty')
    }));
    assert(afterDl.freeActive === 'false', 'free chip released after picking DL', afterDl);
    assert(afterDl.dlActive.length === 1 && afterDl.dlActive[0].indexOf('DL10') >= 0, 'DL10 chip active again', afterDl.dlActive);
    assert(afterDl.customDisabled === false, 'custom DL input enabled after leaving free', afterDl.customDisabled);
    assert(afterDl.rollText === '掷骰', 'roll button back to 掷骰', afterDl.rollText);
    assert(afterDl.empty === true, 'picking DL clears the old free result', afterDl.empty);
    console.log('ok - picking a DL chip leaves free mode and clears the stage');

    // ------------------------------ GM：NPC + 自由 ------------------------------
    await gm.click('[data-action="dice-mode"][data-mode="npc"]');
    await gm.waitFor("!!document.querySelector('#dice-npc-name')");
    await gm.setValue('#dice-npc-name', '灰吼 测试', 'input');
    await gm.setValue('#dice-manual-a', '8', 'change');
    await gm.setValue('#dice-manual-b', '10', 'change');
    await gm.click('[data-action="dice-free"]');
    await sleep(150);
    await gm.click('[data-action="dice-roll"]');
    await gm.waitFor("document.querySelector('.dice-stage') && document.querySelector('.dice-stage').innerText.indexOf('灰吼 测试') >= 0");
    const npcFree = await gmStageState(gm);
    assert(npcFree.label === '检定结果 · 自由检定', 'NPC free stage head', npcFree.label);
    assert(npcFree.pill && npcFree.pill.cls.indexOf('is-free') >= 0, 'NPC free pill', npcFree.pill);
    assert(npcFree.text.indexOf('18') >= 0 && npcFree.text.indexOf('对 DL') < 0, 'NPC free stage shows total 18 without DL', npcFree.text);
    assert(npcFree.history && npcFree.history.title === 'NPC · 灰吼 测试 · d8 + d10 检定' && npcFree.history.result === '自由检定 · 总计 18', 'NPC free history', npcFree.history);
    await gm.shot('free-02-gm-npc.png');
    console.log('ok - GM NPC free check: ' + npcFree.history.result);

    // ------------------------------ GM：英雄 + 自由大失败（物语点按钮照旧） ------------------------------
    await gm.click('[data-action="dice-mode"][data-mode="hero"]');
    await gm.waitFor("!!document.querySelector('#dice-hero')");
    await gm.setValue('#dice-mod', '0', 'input');
    await gm.eval(() => { Math.random = () => 0; });
    await gm.click('[data-action="dice-roll"]');
    await gm.waitFor("document.querySelector('.dice-stage') && document.querySelector('.dice-stage').innerText.indexOf('大失败') >= 0");
    const fumbleFree = await gmStageState(gm);
    assert(fumbleFree.pill && fumbleFree.pill.text === '大失败' && fumbleFree.pill.cls.indexOf('is-fumble') >= 0, 'free fumble pill', fumbleFree.pill);
    assert(fumbleFree.text.indexOf('不设 DL') >= 0 && fumbleFree.text.indexOf('大失败') >= 0, 'free fumble still shows 不设 DL', fumbleFree.text);
    assert(fumbleFree.history && fumbleFree.history.result === '自由检定 · 总计 2 · 大失败' && fumbleFree.history.tone === 'fumble', 'free fumble history', fumbleFree.history);
    assert(fumbleFree.fpButton === true, 'free fumble still offers 物语点 +1', fumbleFree.fpButton);
    await gm.shot('free-03-gm-fumble.png');
    console.log('ok - free fumble keeps fumble rules and FP button: ' + fumbleFree.history.result);

    // ------------------------------ GM：手动骰面 + 自由大成功 ------------------------------
    await gm.eval(() => { Math.random = () => 0.999; });
    await gm.click('[data-action="dice-mode"][data-mode="manual"]');
    await gm.waitFor("!!document.querySelector('#dice-manual-a')");
    await gm.setValue('#dice-manual-a', '6', 'change');
    await gm.setValue('#dice-manual-b', '6', 'change');
    const freeStill = await gm.eval(() => document.querySelector('[data-action="dice-free"]').getAttribute('aria-pressed'));
    assert(freeStill === 'true', 'free mode stays on across mode switches', freeStill);
    await gm.click('[data-action="dice-roll"]');
    await gm.waitFor("document.querySelector('.dice-stage') && document.querySelector('.dice-stage').innerText.indexOf('大成功') >= 0");
    const critFree = await gmStageState(gm);
    assert(critFree.label === '检定结果 · 自由检定', 'manual free crit head', critFree.label);
    assert(critFree.pill && critFree.pill.text === '大成功' && critFree.pill.cls.indexOf('is-crit') >= 0, 'free crit pill', critFree.pill);
    assert(critFree.text.indexOf('不设 DL') >= 0 && critFree.text.indexOf('可以使用一个机会') >= 0, 'free crit note still mentions 机会', critFree.text);
    assert(critFree.history && critFree.history.result === '自由检定 · 总计 12 · 大成功' && critFree.history.tone === 'crit', 'free crit history', critFree.history);
    await gm.shot('free-04-gm-crit.png');
    console.log('ok - free crit still counts as 大成功: ' + critFree.history.result);

    // ------------------------------ GM：回到 DL 检定（回归） ------------------------------
    await gm.click('[data-action="dice-dl"][data-dl="10"]');
    await sleep(150);
    await gm.setValue('#dice-manual-a', '8', 'change');
    await gm.setValue('#dice-manual-b', '10', 'change');
    await gm.click('[data-action="dice-roll"]');
    await gm.waitFor("document.querySelector('.dice-stage') && document.querySelector('.dice-stage').innerText.indexOf('对 DL 10') >= 0");
    const normal = await gmStageState(gm);
    assert(normal.label === '检定结果 · DL 10', 'normal roll still shows DL 10', normal.label);
    assert(normal.pill && normal.pill.text === '成功' && normal.pill.cls.indexOf('is-success') >= 0, 'normal roll success pill', normal.pill);
    assert(normal.history && normal.history.result === '18 对 DL 10 · 成功' && normal.history.tone === 'success', 'normal history line', normal.history);
    console.log('ok - ordinary DL check unchanged: ' + normal.history.result);

    // ------------------------------ 玩家牌桌：自由掷骰 ------------------------------
    player = await createSession({ name: 'freecheckplayer', viewport: { width: 1440, height: 1000, mobile: false } });
    await joinPlayer(player, playerUrl, '艾莉', '卡米拉');
    await player.waitFor("!document.querySelector('#roll-submit').disabled", 8000);
    const beforeFree = await player.eval(() => ({
      exists: !!document.querySelector('#roll-dl-free'),
      text: (document.querySelector('#roll-dl-free') || {}).textContent || '',
      pressed: document.querySelector('#roll-dl-free') ? document.querySelector('#roll-dl-free').getAttribute('aria-pressed') : null,
      dlDisabled: document.querySelector('#roll-dl').disabled,
      dlValue: document.querySelector('#roll-dl').value
    }));
    assert(beforeFree.exists, 'player table has the 自由 DL button', beforeFree);
    assert(beforeFree.text === '自由' && beforeFree.pressed === 'false', 'player 自由 button idle', beforeFree);
    assert(beforeFree.dlDisabled === false && beforeFree.dlValue === '10', 'player DL input enabled with default 10', beforeFree);

    await player.click('#roll-dl-free');
    await player.waitFor("document.querySelector('#roll-dl-free').getAttribute('aria-pressed') === 'true'");
    const freeTable = await player.eval(() => ({
      dlDisabled: document.querySelector('#roll-dl').disabled,
      dlValue: document.querySelector('#roll-dl').value,
      dlPlaceholder: document.querySelector('#roll-dl').placeholder,
      pressedQuick: Array.from(document.querySelectorAll('.tt-dl-btn[data-dl]')).filter((b) => b.getAttribute('aria-pressed') === 'true').length,
      preview: document.querySelector('#roll-preview').textContent.replace(/\s+/g, ' ').trim(),
      freePressed: document.querySelector('#roll-dl-free').getAttribute('aria-pressed'),
      submitText: document.querySelector('#roll-submit').textContent.trim()
    }));
    assert(freeTable.dlDisabled === true && freeTable.dlValue === '', 'DL input disabled and cleared while free', freeTable);
    assert(freeTable.dlPlaceholder === '不设 DL', 'disabled DL input says 不设 DL in free mode', freeTable.dlPlaceholder);
    assert(freeTable.pressedQuick === 0, 'no numeric DL button pressed while free', freeTable.pressedQuick);
    assert(freeTable.preview.indexOf('自由检定（不设 DL）') >= 0, 'player preview says 自由检定（不设 DL）', freeTable.preview);
    assert(freeTable.freePressed === 'true', 'player free button pressed', freeTable.freePressed);
    await player.eval(() => { const el = document.querySelector('#roller-panel'); if (el) el.scrollIntoView({ block: 'center' }); });
    await sleep(350);
    await player.shot('free-06-player-free.png');

    const rollsBefore = (await api(base, 'GET', '/api/room?code=' + code)).data.rolls.length;
    await player.click('#roll-submit');
    await player.waitFor("document.querySelector('#latest-panel').textContent.indexOf('自由检定') >= 0", 8000);
    let freeRoll = null;
    for (let i = 0; i < 30; i++) {
      const data = (await api(base, 'GET', '/api/room?code=' + code)).data;
      if ((data.rolls || []).length > rollsBefore) { freeRoll = data.rolls[0]; break; }
      await sleep(100);
    }
    assert(freeRoll && freeRoll.free === true && freeRoll.dl === null, 'server stored the free roll', freeRoll);
    assert(/^自由检定 · 总计 \d+/.test(freeRoll.result), 'free roll result line', freeRoll.result);
    assert(['info', 'crit', 'fumble'].indexOf(freeRoll.tone) >= 0, 'free roll tone', freeRoll.tone);
    const latestFree = await player.eval(() => ({
      text: document.querySelector('#latest-panel').textContent.replace(/\s+/g, ' ').trim(),
      feed: document.querySelector('#feed').textContent.replace(/\s+/g, ' ').trim(),
      freePressed: document.querySelector('#roll-dl-free').getAttribute('aria-pressed')
    }));
    assert(latestFree.text.indexOf('自由检定') >= 0 && latestFree.text.indexOf('对 DL') < 0, 'latest panel shows free result without DL', latestFree.text.slice(0, 160));
    assert(latestFree.feed.indexOf('自由检定') >= 0, 'public feed shows free result', latestFree.feed.slice(0, 160));
    assert(latestFree.freePressed === 'true', 'free mode stays selected after rolling', latestFree.freePressed);
    await player.shot('free-07-player-rolled.png');
    console.log('ok - player free roll stored and shown: ' + freeRoll.result);

    // ------------------------------ 玩家：再点「自由」退出 → 恢复之前的 DL 档位 ------------------------------
    await player.click('#roll-dl-free');
    await player.waitFor("document.querySelector('#roll-dl-free').getAttribute('aria-pressed') === 'false'");
    const exitFree = await player.eval(() => ({
      dlDisabled: document.querySelector('#roll-dl').disabled,
      dlValue: document.querySelector('#roll-dl').value,
      dlPlaceholder: document.querySelector('#roll-dl').placeholder,
      pressedQuick: Array.from(document.querySelectorAll('.tt-dl-btn[data-dl]')).filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.dataset.dl),
      preview: document.querySelector('#roll-preview').textContent.replace(/\s+/g, ' ').trim(),
      customEnabled: true
    }));
    assert(exitFree.dlDisabled === false && exitFree.dlValue === '10', 'leaving free restores the remembered DL 10', exitFree);
    assert(exitFree.dlPlaceholder === '', 'placeholder cleared after leaving free', exitFree.dlPlaceholder);
    assert(exitFree.pressedQuick.length === 1 && exitFree.pressedQuick[0] === '10', 'DL 10 chip highlighted after leaving free', exitFree.pressedQuick);
    assert(exitFree.preview.indexOf('DL 10') >= 0 && exitFree.preview.indexOf('自由检定') < 0, 'preview back to DL 10', exitFree.preview);

    await player.setValue('#roll-dl', '13', 'input');
    await player.click('#roll-submit');
    await player.waitFor("document.querySelector('#latest-panel').textContent.indexOf('对 DL 13') >= 0", 8000);
    const normalTable = await player.eval(() => ({
      latest: document.querySelector('#latest-panel').textContent.replace(/\s+/g, ' ').trim(),
      freePressed: document.querySelector('#roll-dl-free').getAttribute('aria-pressed')
    }));
    assert(normalTable.latest.indexOf('对 DL 13') >= 0 && normalTable.latest.indexOf('自由检定') < 0, 'normal DL 13 roll shown on table', normalTable.latest.slice(0, 160));
    assert(normalTable.freePressed === 'false', 'free stays off for DL roll', normalTable.freePressed);
    console.log('ok - leaving free restores DL 10 and a DL 13 roll works');

    // ------------------------------ 服务端 /api/roll 的自由检定校验 ------------------------------
    const token = await player.eval(() => {
      const prefix = 'fu-room-token:';
      const key = Object.keys(localStorage).find((k) => k.indexOf(prefix) === 0);
      return key ? localStorage.getItem(key) : null;
    });
    assert(typeof token === 'string' && token.length > 10, 'player token available for API checks', token);
    const heroId = freeRoll.heroId;
    assert(heroId, 'free roll carries heroId', freeRoll);

    const apiFree = await api(base, 'POST', '/api/roll', { token: token, heroId: heroId, attrA: 'dex', attrB: 'ins', mod: 1, dl: 5, free: true });
    assert(apiFree.status === 200 && apiFree.data && apiFree.data.roll, 'API accepts free:true (dl ignored)', apiFree);
    assert(apiFree.data.roll.free === true && apiFree.data.roll.dl === null, 'API free roll has dl null', apiFree.data.roll);
    assert(/^自由检定 · 总计 \d+/.test(apiFree.data.roll.result), 'API free roll result line', apiFree.data.roll.result);
    await player.waitFor("document.querySelector('#latest-panel').textContent.indexOf('自由检定') >= 0", 8000);

    const badFree = await api(base, 'POST', '/api/roll', { token: token, heroId: heroId, attrA: 'dex', attrB: 'ins', mod: 99, free: true });
    assert(badFree.status === 400 && /修正值/.test(badFree.data.error), 'free roll still validates modifier range', badFree);
    const badFreeMod = await api(base, 'POST', '/api/roll', { token: token, heroId: heroId, attrA: 'dex', attrB: 'ins', mod: 'abc', free: true });
    assert(badFreeMod.status === 400 && /修正值/.test(badFreeMod.data.error), 'free roll validates numeric modifier', badFreeMod);
    const badDl = await api(base, 'POST', '/api/roll', { token: token, heroId: heroId, attrA: 'dex', attrB: 'ins', mod: 0, dl: 99, free: false });
    assert(badDl.status === 400 && /难度 DL/.test(badDl.data.error), 'non-free roll still validates DL range', badDl);
    const stringFree = await api(base, 'POST', '/api/roll', { token: token, heroId: heroId, attrA: 'dex', attrB: 'ins', mod: 0, dl: 10, free: 'yes' });
    assert(stringFree.status === 200 && stringFree.data.roll.free === false && stringFree.data.roll.dl === 10, 'free must be an explicit boolean', stringFree);
    console.log('ok - /api/roll validates free and DL paths');

    // ------------------------------ 手机：GM 掷骰页自由模式 ------------------------------
    await gm.setViewport({ width: 390, height: 844, mobile: true });
    await sleep(350);
    await gm.click('.nav-item[data-page="dice"]');
    await gm.waitFor("!!document.querySelector('[data-action=\"dice-free\"]')");
    if ((await gm.eval(() => document.querySelector('[data-action="dice-free"]').getAttribute('aria-pressed'))) !== 'true') {
      await gm.click('[data-action="dice-free"]');
      await sleep(150);
    }
    const gmMobile = await gm.eval(() => {
      const btn = document.querySelector('[data-action="dice-free"]');
      const r = btn.getBoundingClientRect();
      return {
        overflow: document.documentElement.scrollWidth - window.innerWidth,
        pressed: btn.getAttribute('aria-pressed'),
        btnVisible: r.width > 0 && r.height > 0,
        rollText: document.querySelector('[data-action="dice-roll"]').textContent.replace(/\s+/g, ' ').trim()
      };
    });
    assert(gmMobile.pressed === 'true' && gmMobile.btnVisible, 'mobile GM free chip visible and pressed', gmMobile);
    assert(gmMobile.overflow <= 1, 'mobile GM dice page has no horizontal overflow', gmMobile.overflow);
    await gm.eval(() => { const el = document.querySelector('[data-action="dice-free"]'); if (el) el.scrollIntoView({ block: 'center' }); });
    await sleep(350);
    await gm.shot('free-05-gm-mobile.png');
    console.log('ok - mobile GM dice page free mode layout');

    // ------------------------------ 手机：玩家牌桌自由掷骰 ------------------------------
    await player.setViewport({ width: 390, height: 844, mobile: true });
    await sleep(350);
    const mobileUi = await player.eval(() => {
      const btn = document.querySelector('#roll-dl-free');
      const r = btn.getBoundingClientRect();
      return {
        exists: !!btn,
        pressed: btn.getAttribute('aria-pressed'),
        visible: r.width > 0 && r.height > 0,
        overflow: document.documentElement.scrollWidth - window.innerWidth
      };
    });
    assert(mobileUi.exists && mobileUi.visible, 'mobile table free button visible', mobileUi);
    assert(mobileUi.pressed === 'false', 'mobile table free button starts off after desktop DL roll', mobileUi);
    assert(mobileUi.overflow <= 1, 'mobile table has no horizontal overflow', mobileUi.overflow);
    await player.click('#roll-dl-free');
    await player.waitFor("document.querySelector('#roll-dl-free').getAttribute('aria-pressed') === 'true'");
    const rollsBeforeMobile = (await api(base, 'GET', '/api/room?code=' + code)).data.rolls.length;
    await player.click('#roll-submit');
    await player.waitFor("document.querySelector('#latest-panel').textContent.indexOf('自由检定') >= 0", 8000);
    let mobileRoll = null;
    for (let i = 0; i < 30; i++) {
      const data = (await api(base, 'GET', '/api/room?code=' + code)).data;
      if ((data.rolls || []).length > rollsBeforeMobile) { mobileRoll = data.rolls[0]; break; }
      await sleep(100);
    }
    assert(mobileRoll && mobileRoll.free === true && /^自由检定 · 总计 \d+/.test(mobileRoll.result), 'mobile free roll stored', mobileRoll);
    const mobileAfter = await player.eval(() => ({
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      preview: document.querySelector('#roll-preview').textContent.replace(/\s+/g, ' ').trim(),
      dlDisabled: document.querySelector('#roll-dl').disabled
    }));
    assert(mobileAfter.overflow <= 1, 'mobile table still has no horizontal overflow after free roll', mobileAfter.overflow);
    assert(mobileAfter.dlDisabled === true, 'mobile DL input stays disabled in free mode', mobileAfter.dlDisabled);
    await player.eval(() => { const el = document.querySelector('#roller-panel'); if (el) el.scrollIntoView({ block: 'center' }); });
    await sleep(350);
    await player.shot('free-08-player-mobile.png');
    console.log('ok - mobile player free roll: ' + mobileRoll.result);

    await gm.eval(() => { Math.random = window.__origRandom; });
    assert(gm.errors.length === 0, 'GM page errors', gm.errors);
    assert(gm.consoleErrors.length === 0, 'GM console errors', gm.consoleErrors);
    assert(player.errors.length === 0, 'player page errors', player.errors);
    assert(player.consoleErrors.length === 0, 'player console errors', player.consoleErrors);
    console.log('\nFREE CHECK FLOW OK');
  } finally {
    if (player) { try { await player.close(); } catch (e) {} }
    if (gm) { try { await gm.close(); } catch (e) {} }
    try { srv.child.kill(); } catch (e) {}
    await sleep(250);
  }
}

main().catch((err) => {
  console.error('\nFREE CHECK FLOW FAILED');
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
