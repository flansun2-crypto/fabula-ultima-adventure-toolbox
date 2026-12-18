'use strict';

/*
 * 酒馆悄悄话端到端：
 *   GM 与单个玩家私聊：玩家只看到自己的悄悄话，其他玩家收不到；
 *   双向实时、GM 未读徽章 / 玩家页签徽章、舞台气泡不泄露；
 *   定向删除、刷新恢复、API 权限与历史隔离、移动端与截图。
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

async function req(base, method, url, body, tokenQuery) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(base + url + (tokenQuery ? (url.indexOf('?') >= 0 ? '&' : '?') + 'token=' + encodeURIComponent(tokenQuery) : ''), {
    method: method,
    headers: headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  let json = null;
  try { json = await res.json(); } catch (e) {}
  return { status: res.status, json: json };
}

async function tokenOf(session) {
  const token = await session.eval(() => {
    const prefix = 'fu-room-token:';
    const key = Object.keys(localStorage).find((k) => k.indexOf(prefix) === 0);
    return key ? localStorage.getItem(key) : null;
  });
  assert(typeof token === 'string' && token.length > 10, 'player token stored', token);
  return token;
}

async function joinPlayer(session, playerUrl, name, heroName) {
  await session.navigate(playerUrl);
  await session.waitFor("!!document.querySelector('#gate') && document.querySelector('#gate').open");
  await session.waitFor("document.querySelectorAll('#join-hero option').length >= 2");
  const hero = await session.eval((wanted) => {
    const opts = Array.from(document.querySelectorAll('#join-hero option'));
    const o = opts.find((x) => x.textContent.indexOf(wanted) >= 0);
    return o ? o.value : null;
  }, heroName);
  assert(hero, 'join dialog offers ' + heroName, hero);
  await session.setValue('#join-name', name, 'input');
  await session.setValue('#join-hero', hero, 'change');
  await session.click('#gate-submit');
  await session.waitFor("document.querySelector('#who-name') && document.querySelector('#who-name').textContent === '" + name + "'");
  await session.waitFor("document.querySelector('#conn').dataset.state === 'online'", 8000);
  await session.waitFor("!!document.querySelector('#tab-tavern')");
  await session.waitFor("document.querySelector('#tab-tavern-badge') && getComputedStyle(document.querySelector('#tab-tavern-badge')).display === 'none'", 5000);
}

async function main() {
  const srv = await spawnServer();
  const base = 'http://127.0.0.1:' + srv.info.port;
  const code = srv.info.code;
  const gmToken = srv.info.gmToken;
  const playerUrl = base + '/p/' + code;
  let gm = null;
  let p1 = null;
  let p2 = null;
  try {
    const gmUrl = srv.info.gmUrl.replace('localhost', '127.0.0.1');

    async function gmLogAtBottom(label) {
      const box = await gm.eval(() => {
        const log = document.querySelector('#gm-tavern-log');
        return { st: log.scrollTop, sh: log.scrollHeight, ch: log.clientHeight, rows: log.children.length };
      });
      assert(box.sh - box.st - box.ch <= 4, 'GM tavern log pins to the newest message (' + label + ')', box);
    }

    // ------------------------------ GM 控制台 ------------------------------
    gm = await createSession({ name: 'roomwhisper-gm', viewport: { width: 1440, height: 1000, mobile: false } });
    await gm.navigate(gmUrl);
    await gm.waitFor("window.FUApp && document.querySelector('#room-gm-drawer') && !document.querySelector('#room-gm-layer').hidden");
    await gm.waitFor("document.querySelector('#room-gm-sync-state').textContent.indexOf('已同步') >= 0", 8000);
    await gm.click('.room-gm-x');
    await gm.waitFor("document.querySelector('#room-gm-layer').hidden");
    console.log('ok - GM page opens');

    // ------------------------------ 两位玩家加入 ------------------------------
    p1 = await createSession({ name: 'roomwhisper-p1', viewport: { width: 1440, height: 1000, mobile: false } });
    await joinPlayer(p1, playerUrl, '艾莉', '卡米拉');
    const token1 = await tokenOf(p1);
    p2 = await createSession({ name: 'roomwhisper-p2', viewport: { width: 1440, height: 1000, mobile: false } });
    await joinPlayer(p2, playerUrl, '测试玩家', '伊瑟琳');
    const token2 = await tokenOf(p2);
    console.log('ok - two players join and claim different heroes');

    const roomRes = await req(base, 'GET', '/api/room?code=' + code + '&token=' + encodeURIComponent(token1));
    assert(roomRes.status === 200 && roomRes.json && roomRes.json.ok, 'room payload available', roomRes);
    const p1Info = roomRes.json.players.find((p) => p.name === '艾莉');
    const p2Info = roomRes.json.players.find((p) => p.name === '测试玩家');
    assert(p1Info && p2Info && p1Info.id !== p2Info.id, 'player ids present', roomRes.json.players);

    // ------------------------------ 舞台背景（方便验证气泡不泄露） ------------------------------
    const bg = fs.readFileSync(path.join(__dirname, 'fixtures', 'stage-bg.png'));
    const assetRes = await fetch(base + '/api/asset?code=' + code + '&token=' + encodeURIComponent(gmToken) + '&kind=background', {
      method: 'POST', headers: { 'Content-Type': 'image/png' }, body: bg
    });
    let assetJson = null;
    try { assetJson = await assetRes.json(); } catch (e) {}
    assert(assetRes.status === 200 && assetJson && assetJson.ok, 'GM places a stage background', assetJson);
    await p1.waitFor("document.querySelector('#stage-frame').classList.contains('has-scene')", 8000);
    await p2.waitFor("document.querySelector('#stage-frame').classList.contains('has-scene')", 8000);
    await p1.click('#tab-tavern');
    await p2.click('#tab-tavern');
    await p1.waitFor("!document.querySelector('#pane-tavern').hidden");
    await p2.waitFor("!document.querySelector('#pane-tavern').hidden");
    console.log('ok - stage background syncs to both players');

    // ------------------------------ 公开消息：IC + GM 旁白 ------------------------------
    await p1.click('#tavern-mode-ic');
    await p1.setValue('#tavern-input', '炉火边还有空位，坐下歇会儿吧。');
    await p1.click('#tavern-send');
    await p2.waitFor("document.querySelector('#tavern-log').textContent.indexOf('炉火边还有空位') >= 0", 8000);
    await p1.waitFor("(function(){var b=document.querySelector('#stage-bubble');return !!b && !b.hidden && b.textContent.indexOf('炉火边还有空位')>=0;})()", 8000);
    await p2.click('#tavern-mode-ic');
    await p2.setValue('#tavern-input', '那就打扰了。');
    await p2.click('#tavern-send');
    await p1.waitFor("document.querySelector('#tavern-log').textContent.indexOf('那就打扰了') >= 0", 8000);

    await gm.click('.nav-item[data-page="tavern"]');
    await gm.waitFor("!!document.querySelector('#gm-tavern-root .gm-tavern')");
    await gm.waitFor("document.querySelectorAll('#gm-tavern-whisper-to option').length >= 3", 8000);
    await gm.setValue('#gm-tavern-input', '炉火低低地响着。');
    await gm.click('#gm-tavern-send');
    await p1.waitFor("document.querySelector('#tavern-log').textContent.indexOf('炉火低低地响着') >= 0", 8000);
    await p2.waitFor("document.querySelector('#tavern-log').textContent.indexOf('炉火低低地响着') >= 0", 8000);
    await p1.waitFor("(function(){var b=document.querySelector('#stage-bubble');return !!b && !b.hidden && b.textContent.indexOf('炉火低低地响着')>=0;})()", 8000);
    const bubbleBefore = await p1.eval(() => document.querySelector('#stage-bubble').textContent.replace(/\s+/g, ' ').trim());
    console.log('ok - public IC and GM narration sync and set the stage bubble');

    // ------------------------------ 玩家→GM 悄悄话（GM 在别页，验证徽章） ------------------------------
    await gm.click('.nav-item[data-page="dashboard"]');
    await gm.waitFor("!document.querySelector('#gm-tavern-root')");
    await p1.click('#tavern-mode-whisper');
    await p1.waitFor("document.querySelector('#tavern-mode-whisper').getAttribute('aria-pressed') === 'true'");
    await p1.waitFor("document.querySelector('#tavern-as').textContent.indexOf('GM') >= 0");
    await p1.setValue('#tavern-input', '这枚徽章是假的。');
    await p1.click('#tavern-send');
    await p1.waitFor("(function(){var rows=document.querySelectorAll('#tavern-log .tt-chat-row.is-whisper');return Array.from(rows).some(function(r){return r.textContent.indexOf('这枚徽章是假的')>=0 && r.textContent.indexOf('→ GM')>=0 && r.textContent.indexOf('卡米拉')>=0;});})()", 8000);
    await p2.waitFor("document.querySelector('#tavern-log').textContent.indexOf('这枚徽章是假的') < 0", 5000);
    assert(!(await p2.eval("!!document.querySelector('#tavern-log .tt-chat-row.is-whisper')")), 'P2 has no whisper rows yet');
    await gm.waitFor("(function(){var b=document.querySelector('.nav-item[data-page=\"tavern\"] [data-tavern-badge]');return !!b && !b.hidden && b.textContent==='1';})()", 8000);
    console.log('ok - player whisper reaches only GM and increments the GM tavern badge');

    await gm.click('.nav-item[data-page="tavern"]');
    await gm.waitFor("document.querySelector('#gm-tavern-log').textContent.indexOf('这枚徽章是假的') >= 0", 8000);
    await gm.waitFor("document.querySelector('.nav-item[data-page=\"tavern\"] [data-tavern-badge]').hidden", 5000);
    await gmLogAtBottom('after opening');
    const gmSees = await gm.eval(() => {
      const row = Array.from(document.querySelectorAll('#gm-tavern-log .tt-chat-row.is-whisper')).find((x) => x.textContent.indexOf('这枚徽章是假的') >= 0);
      return row ? row.textContent.replace(/\s+/g, ' ').trim() : null;
    });
    assert(gmSees && gmSees.indexOf('艾莉') >= 0 && gmSees.indexOf('卡米拉') >= 0 && gmSees.indexOf('→ GM') >= 0, 'GM whisper row names the player and target', gmSees);

    // ------------------------------ GM→艾莉 悄悄话 ------------------------------
    await gm.click('#gm-tavern-mode-whisper');
    await gm.waitFor("!document.querySelector('#gm-tavern-whisper-field').hidden");
    await gmLogAtBottom('after switching to whisper mode');
    await gm.setValue('#gm-tavern-whisper-to', p1Info.id, 'change');
    await gm.waitFor("document.querySelector('#gm-tavern-as').textContent.indexOf('艾莉') >= 0", 5000);
    await gm.setValue('#gm-tavern-input', '别让别人看见这行字。');
    await gm.click('#gm-tavern-send');
    await p1.waitFor("(function(){var rows=document.querySelectorAll('#tavern-log .tt-chat-row.is-whisper');return Array.from(rows).some(function(r){return r.textContent.indexOf('别让别人看见这行字')>=0 && r.textContent.indexOf('→ 你')>=0 && r.textContent.indexOf('GM')>=0;});})()", 8000);
    await p2.waitFor("document.querySelector('#tavern-log').textContent.indexOf('别让别人看见这行字') < 0", 5000);
    await gm.waitFor("(function(){var rows=document.querySelectorAll('#gm-tavern-log .tt-chat-row.is-whisper');return Array.from(rows).some(function(r){return r.textContent.indexOf('别让别人看见这行字')>=0 && r.textContent.indexOf('→ 艾莉')>=0;});})()", 8000);
    await gmLogAtBottom('after sending');

    const bubbleAfter = await p1.eval(() => document.querySelector('#stage-bubble').textContent.replace(/\s+/g, ' ').trim());
    assert(bubbleAfter === bubbleBefore && bubbleAfter.indexOf('别让别人看见') < 0, 'whisper does not replace the stage bubble', { bubbleBefore: bubbleBefore, bubbleAfter: bubbleAfter });
    console.log('ok - GM whisper reaches only its target and stays out of the stage bubble');

    // ------------------------------ GM→测试玩家 悄悄话，测试玩家→GM ------------------------------
    await gm.setValue('#gm-tavern-whisper-to', p2Info.id, 'change');
    await gm.setValue('#gm-tavern-input', '你的回合，悄悄准备法术。');
    await gm.click('#gm-tavern-send');
    await p2.waitFor("(function(){var rows=document.querySelectorAll('#tavern-log .tt-chat-row.is-whisper');return Array.from(rows).some(function(r){return r.textContent.indexOf('你的回合，悄悄准备法术')>=0 && r.textContent.indexOf('→ 你')>=0;});})()", 8000);
    await p1.waitFor("document.querySelector('#tavern-log').textContent.indexOf('你的回合，悄悄准备法术') < 0", 5000);

    await p2.click('#tavern-mode-whisper');
    await p2.setValue('#tavern-input', '收到，我准备好了。');
    await p2.click('#tavern-send');
    await gm.waitFor("(function(){var rows=document.querySelectorAll('#gm-tavern-log .tt-chat-row.is-whisper');return Array.from(rows).some(function(r){return r.textContent.indexOf('收到，我准备好了')>=0 && r.textContent.indexOf('测试玩家')>=0 && r.textContent.indexOf('→ GM')>=0;});})()", 8000);
    await p1.waitFor("document.querySelector('#tavern-log').textContent.indexOf('收到，我准备好了') < 0", 5000);
    console.log('ok - second player exchanges whispers with GM privately');

    // ------------------------------ 玩家在牌桌时的未读徽章 ------------------------------
    await p1.click('#tab-table');
    await p1.waitFor("!document.querySelector('#pane-table').hidden");
    await gm.setValue('#gm-tavern-whisper-to', p1Info.id, 'change');
    await gm.setValue('#gm-tavern-input', '别回头。');
    await gm.click('#gm-tavern-send');
    await p1.waitFor("(function(){var b=document.querySelector('#tab-tavern-badge');return !!b && !b.hidden && b.textContent==='1' && getComputedStyle(b).display!=='none';})()", 8000);
    await p2.waitFor("document.querySelector('#tavern-log').textContent.indexOf('别回头') < 0", 5000);
    assert(await p2.eval("document.querySelector('#tab-tavern-badge').hidden"), 'P2 badge stays hidden (no leaked whisper)');

    await p1.click('#tab-tavern');
    await p1.waitFor("document.querySelector('#tavern-log').textContent.indexOf('别回头') >= 0", 8000);
    await p1.waitFor("document.querySelector('#tab-tavern-badge').hidden", 5000);
    console.log('ok - a whisper to a player on the table raises only their tavern badge');

    await p1.setValue('#tavern-input', '知道了，我不回头。');
    await p1.click('#tavern-send');
    await gm.waitFor("document.querySelector('#gm-tavern-log').textContent.indexOf('知道了，我不回头') >= 0", 8000);
    await p2.waitFor("document.querySelector('#tavern-log').textContent.indexOf('知道了，我不回头') < 0", 5000);
    console.log('ok - the player answers in whisper and only GM sees it');

    await gmLogAtBottom('after the player answer');

    // ------------------------------ 桌面截图 ------------------------------
    await sleep(400);
    await gm.shot('room-whisper-gm.png');
    await p1.shot('room-whisper-player.png');
    console.log('ok - desktop whisper screenshots captured');

    // ------------------------------ GM 删除悄悄话（定向） ------------------------------
    const deletedId = await gm.eval(() => {
      const rows = Array.from(document.querySelectorAll('#gm-tavern-log .tt-chat-row'));
      const row = rows.find((x) => x.textContent.indexOf('别回头。') >= 0);
      const btn = row ? row.querySelector('.tt-chat-msg-delete') : null;
      if (!btn) return null;
      const id = btn.getAttribute('data-tavern-delete');
      btn.click();
      return id;
    });
    assert(deletedId, 'GM finds the delete button for the whisper', deletedId);
    await gm.waitFor("document.querySelector('#gm-tavern-log').textContent.indexOf('别回头。') < 0", 8000);
    await p1.waitFor("document.querySelector('#tavern-log').textContent.indexOf('别回头。') < 0", 8000);
    await sleep(250);
    assert(await p2.eval("document.querySelector('#tavern-log').textContent.indexOf('别回头') < 0"), 'P2 never receives the deleted whisper');
    console.log('ok - deleting a whisper removes it for GM and the recipient only');

    // ------------------------------ API：历史隔离 ------------------------------
    async function chatOf(token) {
      const r = await req(base, 'GET', '/api/chat?code=' + code + '&token=' + encodeURIComponent(token));
      assert(r.status === 200 && r.json && r.json.ok, 'chat history fetch', r);
      return r.json.messages;
    }
    const has = (list, s) => list.some((m) => String(m.text || '').indexOf(s) >= 0);
    const h1 = await chatOf(token1);
    const h2 = await chatOf(token2);
    const hgm = await chatOf(gmToken);
    assert(has(h1, '这枚徽章是假的') && has(h1, '别让别人看见这行字') && has(h1, '知道了，我不回头') && !has(h1, '你的回合，悄悄准备法术') && !has(h1, '收到，我准备好了。'), 'P1 history contains only own whispers', h1.map((m) => m.kind + ':' + m.text));
    assert(has(h2, '你的回合，悄悄准备法术') && has(h2, '收到，我准备好了。') && !has(h2, '这枚徽章是假的') && !has(h2, '别让别人看见这行字') && !has(h2, '知道了，我不回头'), 'P2 history contains only own whispers', h2.map((m) => m.kind + ':' + m.text));
    assert(has(hgm, '这枚徽章是假的') && has(hgm, '别让别人看见这行字') && has(hgm, '你的回合，悄悄准备法术') && has(hgm, '收到，我准备好了。') && has(hgm, '知道了，我不回头'), 'GM history contains all whispers');
    assert(has(h1, '炉火低低地响着') && has(h2, '炉火低低地响着'), 'public narration remains in both histories');
    const gmWhisper = hgm.find((m) => m.kind === 'whisper' && m.text === '别让别人看见这行字。');
    assert(gmWhisper && gmWhisper.toPlayerId === p1Info.id && gmWhisper.toPlayerName === '艾莉' && gmWhisper.toHeroName === '卡米拉', 'GM whisper carries recipient fields', gmWhisper);
    console.log('ok - chat history API filters whispers per viewer');

    // ------------------------------ API：玩家不能选定其他玩家 ------------------------------
    const forced = await req(base, 'POST', '/api/chat', { token: token2, kind: 'whisper', text: '强制收件人测试', to: p1Info.id });
    assert(forced.status === 200 && forced.json && forced.json.message && forced.json.message.kind === 'whisper' && forced.json.message.toPlayerId === 'gm', 'player whisper is forced to GM', forced.json);
    const h1b = await chatOf(token1);
    assert(!has(h1b, '强制收件人测试'), 'forced-target whisper does not leak to the other player');
    await p1.waitFor("document.querySelector('#tavern-log').textContent.indexOf('强制收件人测试') < 0", 3000);
    await gm.waitFor("document.querySelector('#gm-tavern-log').textContent.indexOf('强制收件人测试') >= 0", 8000);
    console.log('ok - players cannot whisper to each other by picking a target');

    // ------------------------------ API：校验与权限 ------------------------------
    assert((await req(base, 'POST', '/api/chat?token=' + encodeURIComponent(gmToken), { kind: 'whisper', text: 'x' })).status === 400, 'GM whisper without target rejected');
    assert((await req(base, 'POST', '/api/chat?token=' + encodeURIComponent(gmToken), { kind: 'whisper', text: 'x', to: 'no-such-player' })).status === 400, 'GM whisper to unknown player rejected');
    assert((await req(base, 'POST', '/api/chat', { token: token1, kind: 'gm', text: 'x' })).status === 403, 'player cannot send GM narration');
    assert((await req(base, 'POST', '/api/chat', { token: token1, kind: 'whisper', text: '' })).status === 400, 'empty whisper rejected');
    assert((await req(base, 'POST', '/api/chat', { token: token1, kind: 'whisper', text: 'a'.repeat(2001) })).status === 400, '2001-char whisper rejected');
    const badDelete = await req(base, 'DELETE', '/api/chat/whatever', undefined, token1);
    assert(badDelete.status === 403 || badDelete.status === 404, 'player cannot delete chat messages', badDelete);
    console.log('ok - whisper API permissions and length checks hold');

    // ------------------------------ API：GM 定向删除 ------------------------------
    const gdel = await req(base, 'POST', '/api/chat?token=' + encodeURIComponent(gmToken), { kind: 'whisper', text: 'API 删除测试', to: p2Info.id });
    assert(gdel.status === 200 && gdel.json && gdel.json.ok, 'GM API whisper created', gdel.json);
    const gid = gdel.json.message.id;
    const gdelete = await req(base, 'DELETE', '/api/chat/' + gid, undefined, gmToken);
    assert(gdelete.status === 200, 'GM deletes a whisper by id', gdelete);
    const h2c = await chatOf(token2);
    assert(!has(h2c, 'API 删除测试'), 'deleted whisper leaves the recipient history');
    const hgm2 = await chatOf(gmToken);
    assert(!has(hgm2, 'API 删除测试'), 'deleted whisper leaves GM history');
    console.log('ok - whisper delete is GM-only and targeted');

    // ------------------------------ 刷新恢复 ------------------------------
    await p1.reload();
    await p1.waitFor("document.querySelector('#conn') && document.querySelector('#conn').dataset.state === 'online'", 8000);
    await p1.click('#tab-tavern');
    await p1.waitFor("document.querySelector('#tavern-log').textContent.indexOf('这枚徽章是假的') >= 0", 8000);
    assert(await p1.eval("!!document.querySelector('#tavern-log .tt-chat-row.is-whisper')"), 'own whisper survives reload');
    assert(!(await p1.eval("document.querySelector('#tavern-log').textContent.indexOf('你的回合') >= 0")), 'other player whisper stays hidden after reload');
    await p1.click('#tavern-mode-whisper');

    await p2.reload();
    await p2.waitFor("document.querySelector('#conn') && document.querySelector('#conn').dataset.state === 'online'", 8000);
    await p2.click('#tab-tavern');
    await p2.waitFor("document.querySelector('#tavern-log').textContent.indexOf('你的回合，悄悄准备法术') >= 0", 8000);
    assert(!(await p2.eval("document.querySelector('#tavern-log').textContent.indexOf('这枚徽章是假的') >= 0")), 'no leak to P2 after reload');
    console.log("ok - reload restores each player's own whisper history only");

    // ------------------------------ 移动端 ------------------------------
    await p1.setViewport({ width: 390, height: 844, mobile: true });
    await sleep(500);
    const pm = await p1.eval(() => ({
      iw: window.innerWidth, sw: document.documentElement.scrollWidth, bw: document.body.scrollWidth,
      mode: !!document.querySelector('#tavern-mode-whisper'),
      pressed: document.querySelector('#tavern-mode-whisper') ? document.querySelector('#tavern-mode-whisper').getAttribute('aria-pressed') : null,
      rows: document.querySelectorAll('#tavern-log .tt-chat-row.is-whisper').length,
      composer: !!document.querySelector('#tavern-form')
    }));
    assert(pm.iw === 390 && pm.sw <= 390 && pm.bw <= 390, 'player whisper mobile has no horizontal overflow', pm);
    assert(pm.mode && pm.pressed === 'true' && pm.rows >= 1 && pm.composer, 'player whisper composer and rows visible on mobile', pm);
    await p1.shot('room-whisper-player-mobile.png');
    await p1.setViewport({ width: 1440, height: 1000, mobile: false });

    await gm.setViewport({ width: 390, height: 844, mobile: true });
    await sleep(500);
    const gmm = await gm.eval(() => ({
      iw: window.innerWidth, sw: document.documentElement.scrollWidth, bw: document.body.scrollWidth,
      mode: !!document.querySelector('#gm-tavern-mode-whisper'),
      select: !!document.querySelector('#gm-tavern-whisper-to'),
      revealed: document.querySelector('#gm-tavern-whisper-field') ? !document.querySelector('#gm-tavern-whisper-field').hidden : false,
      options: document.querySelectorAll('#gm-tavern-whisper-to option').length
    }));
    assert(gmm.iw === 390 && gmm.sw <= 390 && gmm.bw <= 390, 'GM whisper mobile has no horizontal overflow', gmm);
    assert(gmm.mode && gmm.select && gmm.revealed && gmm.options >= 3, 'GM whisper recipient select is usable on mobile', gmm);
    await gm.shot('room-whisper-gm-mobile.png');
    await gm.setViewport({ width: 1440, height: 1000, mobile: false });
    console.log('ok - mobile whisper views have no horizontal overflow');

    assert(gm.errors.length === 0, 'GM page errors', gm.errors);
    assert(gm.consoleErrors.length === 0, 'GM console errors', gm.consoleErrors);
    assert(p1.errors.length === 0, 'player1 page errors', p1.errors);
    assert(p1.consoleErrors.length === 0, 'player1 console errors', p1.consoleErrors);
    assert(p2.errors.length === 0, 'player2 page errors', p2.errors);
    assert(p2.consoleErrors.length === 0, 'player2 console errors', p2.consoleErrors);
    console.log('\nROOM WHISPER FLOW OK');
  } finally {
    if (gm) { try { await gm.close(); } catch (e) {} }
    if (p1) { try { await p1.close(); } catch (e) {} }
    if (p2) { try { await p2.close(); } catch (e) {} }
    try { srv.child.kill(); } catch (e) {}
    await sleep(250);
  }
}

main().catch((err) => {
  console.error('\nROOM WHISPER FLOW FAILED');
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
