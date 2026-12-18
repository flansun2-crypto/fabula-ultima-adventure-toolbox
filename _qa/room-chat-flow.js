'use strict';

/*
 * 冒险酒馆（文本聊天）端到端：
 *   权限 API → 玩家桌「牌桌 / 冒险酒馆」切换 → 角色 / 场外发言 →
 *   GM 页旁白与 NPC 发言 → 公开检定自动进酒馆 → 未读徽章 →
 *   刷新保留历史 → 删除 / 清空 → 移动端无横向溢出 + 截图。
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

async function waitForFetch(base, url, predicate, timeout) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const r = await (await fetch(base + url)).json();
    if (predicate(r)) return r;
    await sleep(120);
  }
  throw new Error('fetch condition timeout: ' + url);
}

async function main() {
  const srv = await spawnServer();
  const base = 'http://127.0.0.1:' + srv.info.port;
  const code = srv.info.code;
  const gmToken = srv.info.gmToken;
  const playerUrl = base + '/p/' + code;
  let gm = null;
  let pl = null;
  try {
    const gmUrl = srv.info.gmUrl.replace('localhost', '127.0.0.1');

    // ------------------------------ 玩家权限（API） ------------------------------
    const joinLobby = await req(base, 'POST', '/api/join', { code: code, name: '旁观者' });
    assert(joinLobby.status === 200 && joinLobby.json && joinLobby.json.token, 'lobby player joins without hero', joinLobby);
    const lobbyToken = joinLobby.json.token;

    let r = await req(base, 'POST', '/api/chat', { token: lobbyToken, kind: 'ic', text: '先认领英雄再说话' });
    assert(r.status === 409, 'unclaimed hero cannot speak as ic', r);
    r = await req(base, 'POST', '/api/chat', { token: lobbyToken, kind: 'gm', text: '冒充旁白' });
    assert(r.status === 403, 'player cannot speak as gm', r);
    r = await req(base, 'POST', '/api/chat', { token: lobbyToken, kind: 'npc', name: '老葛', text: '冒充 NPC' });
    assert(r.status === 403, 'player cannot speak as npc', r);
    r = await req(base, 'POST', '/api/chat', { token: lobbyToken, kind: 'system', text: '冒充系统' });
    assert(r.status === 403, 'player cannot speak as system', r);
    r = await req(base, 'POST', '/api/chat', { token: lobbyToken, kind: 'ooc', text: '场外先打个招呼。' });
    assert(r.status === 200 && r.json.ok && r.json.message.kind === 'ooc' && r.json.message.name === '旁观者', 'player can speak ooc', r);
    assert(typeof r.json.message.id === 'string' && typeof r.json.message.time === 'number', 'ooc message has id and time', r.json.message);
    r = await req(base, 'POST', '/api/chat', { token: lobbyToken, kind: 'ooc', text: '   ' });
    assert(r.status === 400, 'blank text rejected', r);
    r = await req(base, 'POST', '/api/chat', { token: lobbyToken, kind: 'ooc', text: '长'.repeat(2001) });
    assert(r.status === 400, '2001-char text rejected', r);
    r = await req(base, 'DELETE', '/api/chat', undefined, lobbyToken);
    assert(r.status === 403, 'player cannot clear chat', r);
    r = await req(base, 'DELETE', '/api/chat/msg-nonexistent', undefined, lobbyToken);
    assert(r.status === 403, 'player cannot delete chat message', r);
    console.log('ok - player chat permissions enforced (ic before claim / gm / npc / system / length / delete / clear)');

    // ------------------------------ GM 权限（API） ------------------------------
    r = await req(base, 'POST', '/api/chat', { kind: 'ic', text: 'GM 冒充玩家' }, gmToken);
    assert(r.status === 403, 'gm cannot speak as ic', r);
    r = await req(base, 'POST', '/api/chat', { kind: 'ooc', text: 'GM 冒充玩家' }, gmToken);
    assert(r.status === 403, 'gm cannot speak as ooc', r);
    r = await req(base, 'POST', '/api/chat', { kind: 'gm', text: '夜色沉下来，星落岛的灯火在远处闪动。' }, gmToken);
    assert(r.status === 200 && r.json.message.kind === 'gm' && r.json.message.name === 'GM', 'gm narration accepted', r);
    r = await req(base, 'POST', '/api/chat', { kind: 'npc', name: '', text: '没有名字' }, gmToken);
    assert(r.status === 400, 'npc without name rejected', r);
    r = await req(base, 'POST', '/api/chat', { kind: 'npc', name: '酒'.repeat(41), text: '名字太长' }, gmToken);
    assert(r.status === 400, 'npc name over 40 chars rejected', r);
    r = await req(base, 'POST', '/api/chat', { kind: 'npc', name: '酒保老葛', text: '客官，喝点什么？' }, gmToken);
    assert(r.status === 200 && r.json.message.kind === 'npc' && r.json.message.name === '酒保老葛', 'gm npc message accepted', r);
    const history = await waitForFetch(base, '/api/chat?code=' + code + '&token=' + encodeURIComponent(gmToken), (x) => x && x.ok && x.messages && x.messages.length >= 3, 4000);
    assert(history.messages[0].kind === 'npc' && history.messages[0].name === '酒保老葛', 'chat history is newest first', history.messages.map((m) => m.kind));
    r = await req(base, 'DELETE', '/api/chat', undefined, gmToken);
    assert(r.status === 200 && r.json.ok, 'gm clears chat', r);
    const empty = await waitForFetch(base, '/api/chat?code=' + code + '&token=' + encodeURIComponent(gmToken), (x) => x && x.ok && x.messages.length === 0, 4000);
    assert(empty.messages.length === 0, 'chat history empty after clear', empty);
    console.log('ok - gm chat permissions and clear enforced, history newest-first');

    // ------------------------------ GM 控制台 ------------------------------
    gm = await createSession({ name: 'roomchat-gm', viewport: { width: 1440, height: 1000, mobile: false } });
    await gm.navigate(gmUrl);
    await gm.waitFor("window.FUApp && document.querySelector('#room-gm-drawer') && !document.querySelector('#room-gm-layer').hidden");
    await gm.waitFor("document.querySelector('#room-gm-sync-state').textContent.indexOf('已同步') >= 0", 8000);
    await gm.click('.room-gm-x');
    await gm.waitFor("document.querySelector('#room-gm-layer').hidden");
    assert(await gm.eval("!!document.querySelector('.nav-item[data-page=\"tavern\"]')"), 'GM sidebar has 冒险酒馆 entry');
    await gm.click('.nav-item[data-page="tavern"]');
    await gm.waitFor("!!document.querySelector('#gm-tavern-root .gm-tavern')", 8000);
    await gm.waitFor("!!document.querySelector('#gm-tavern-log .tt-chat-empty')", 8000);
    assert(await gm.eval("document.querySelector('#page-title') ? document.querySelector('#page-title').textContent.indexOf('冒险酒馆') >= 0 : true"), 'GM tavern page rendered');
    assert(await gm.eval("getComputedStyle(document.querySelector('.nav-item[data-page=\"tavern\"] [data-tavern-badge]')).display === 'none'"), 'GM tavern badge is visually hidden at zero unread');
    console.log('ok - GM tavern page opens with empty state');

    // ------------------------------ 玩家加入并进入酒馆 ------------------------------
    pl = await createSession({ name: 'roomchat-player', viewport: { width: 1440, height: 1000, mobile: false } });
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
    await pl.waitFor("document.querySelector('#conn').dataset.state === 'online'", 8000);
    await pl.waitFor("!!document.querySelector('#tab-tavern')");
    await pl.click('#tab-tavern');
    await pl.waitFor("!document.querySelector('#pane-tavern').hidden && document.querySelector('#pane-table').hidden");
    await pl.waitFor("document.querySelector('#tavern-as').textContent.indexOf('卡米拉') >= 0");
    const asText = await pl.eval("document.querySelector('#tavern-as').textContent.replace(/\\s+/g, ' ').trim()");
    assert(asText.indexOf('卡米拉') >= 0, 'composer says which hero the player speaks as', asText);
    await pl.waitFor("!!document.querySelector('#tavern-log .tt-chat-empty')", 8000);
    console.log('ok - player opens tavern tab, composer bound to 卡米拉 / 艾莉: ' + asText);

    // 角色发言
    await pl.setValue('#tavern-input', '“有人吗？”卡米拉推开酒馆的门。');
    await pl.click('#tavern-send');
    await pl.waitFor("document.querySelector('#tavern-log').textContent.indexOf('推开酒馆的门') >= 0", 8000);
    await pl.waitFor("!!document.querySelector('#tavern-log .tt-chat-row.is-ic')");
    const icMeta = await pl.eval(() => {
      const row = document.querySelector('#tavern-log .tt-chat-row.is-ic');
      return { meta: row.querySelector('.tt-chat-meta').textContent.replace(/\s+/g, ' ').trim(), cls: row.className };
    });
    assert(icMeta.meta.indexOf('卡米拉') >= 0 && icMeta.meta.indexOf('艾莉') >= 0, 'ic row shows hero and player', icMeta);
    const inputAfter = await pl.eval("document.querySelector('#tavern-input').value");
    assert(inputAfter === '', 'chat input cleared after send', inputAfter);
    // 场外发言
    await pl.click('#tavern-mode-ooc');
    await pl.waitFor("document.querySelector('#tavern-mode-ooc').getAttribute('aria-pressed') === 'true'");
    await pl.setValue('#tavern-input', '我先查一下规则。');
    await pl.click('#tavern-send');
    await pl.waitFor("!!document.querySelector('#tavern-log .tt-chat-row.is-ooc')", 8000);
    const oocText = await pl.eval("document.querySelector('#tavern-log .tt-chat-row.is-ooc').textContent.replace(/\\s+/g, ' ').trim()");
    assert(oocText.indexOf('艾莉') >= 0 && oocText.indexOf('场外') >= 0 && oocText.indexOf('我先查一下规则') >= 0, 'ooc row shows player name and 场外', oocText);
    await pl.click('#tavern-mode-ic');
    console.log('ok - player sends ic and ooc messages; rows labelled correctly');

    // GM 收到跨端消息
    await gm.waitFor("document.querySelector('#gm-tavern-log').textContent.indexOf('推开酒馆的门') >= 0", 8000);
    await gm.waitFor("document.querySelector('#gm-tavern-log').textContent.indexOf('我先查一下规则') >= 0", 8000);
    await gm.waitFor("document.querySelector('#gm-tavern-people').textContent.indexOf('艾莉') >= 0", 8000);
    const gmPeople = await gm.eval("document.querySelector('#gm-tavern-people').textContent.replace(/\\s+/g, ' ').trim()");
    assert(gmPeople.indexOf('卡米拉') >= 0, 'GM tavern shows player hero', gmPeople);
    console.log('ok - GM tavern receives player messages live, people card shows 艾莉 / 卡米拉');

    // GM 旁白
    await gm.setValue('#gm-tavern-input', '夜色沉下来，酒馆的炉火轻轻爆了一声。');
    await gm.click('#gm-tavern-send');
    await gm.waitFor("!!document.querySelector('#gm-tavern-log .tt-chat-row.is-gm')", 8000);
    await pl.waitFor("document.querySelector('#tavern-log').textContent.indexOf('炉火轻轻爆了一声') >= 0", 8000);
    // GM NPC 发言
    await gm.click('#gm-tavern-mode-npc');
    await gm.waitFor("!document.querySelector('#gm-tavern-npc-field').hidden");
    await gm.setValue('#gm-tavern-npc', '酒保老葛');
    await gm.setValue('#gm-tavern-input', '客官，喝点什么？');
    await gm.click('#gm-tavern-send');
    await gm.waitFor("!!document.querySelector('#gm-tavern-log .tt-chat-row.is-npc')", 8000);
    await pl.waitFor("document.querySelector('#tavern-log').textContent.indexOf('酒保老葛') >= 0", 8000);
    const npcRow = await pl.eval(() => {
      const row = document.querySelector('#tavern-log .tt-chat-row.is-npc');
      return row ? { text: row.textContent.replace(/\s+/g, ' ').trim(), bubble: !!row.querySelector('.tt-chat-bubble.is-npc') } : null;
    });
    assert(npcRow && npcRow.bubble && npcRow.text.indexOf('客官，喝点什么') >= 0, 'npc row uses warm npc bubble', npcRow);
    await gm.click('#gm-tavern-mode-gm');
    console.log('ok - GM narration and NPC speech reach the player live');

    // ------------------------------ 纯文本渲染 ------------------------------
    await pl.setValue('#tavern-input', '别把 <b id="chat-xss">粗体</b> 当按钮，也别执行 <img src=x onerror="window.__chatXss=1">。');
    await pl.click('#tavern-send');
    await gm.waitFor("document.querySelector('#gm-tavern-log').textContent.indexOf('别把') >= 0", 8000);
    await pl.waitFor("document.querySelector('#tavern-log').textContent.indexOf('别把') >= 0", 8000);
    const xssGm = await gm.eval(() => ({
      injected: !!document.querySelector('#gm-tavern-log #chat-xss') || !!document.querySelector('#gm-tavern-log img'),
      flag: window.__chatXss === 1
    }));
    const xssPl = await pl.eval(() => ({
      injected: !!document.querySelector('#tavern-log #chat-xss') || !!document.querySelector('#tavern-log img'),
      flag: window.__chatXss === 1
    }));
    assert(!xssGm.injected && !xssGm.flag, 'chat renders user text as plain text on GM side', xssGm);
    assert(!xssPl.injected && !xssPl.flag, 'chat renders user text as plain text on player side', xssPl);
    console.log('ok - chat text is rendered as plain text (no HTML/script injection)');

    // ------------------------------ 公开检定进酒馆 ------------------------------
    await pl.click('#tab-table');
    await pl.waitFor("!document.querySelector('#pane-table').hidden");
    const attrs = await pl.eval(() => Array.from(document.querySelectorAll('#roll-attr-a option')).map((o) => o.value));
    assert(attrs.length >= 2, 'roll attr options present', attrs);
    await pl.setValue('#roll-attr-a', attrs[0], 'change');
    await pl.setValue('#roll-attr-b', attrs[1], 'change');
    await pl.setValue('#roll-dl', '10', 'input');
    await pl.click('#roll-submit');
    await pl.waitFor("document.querySelector('#latest-panel').textContent.indexOf('对 DL 10') >= 0", 8000);
    await pl.click('#tab-tavern');
    await pl.waitFor("!!document.querySelector('#tavern-log .tt-chat-row.is-roll')", 8000);
    const rollRow = await pl.eval(() => {
      const row = document.querySelector('#tavern-log .tt-chat-row.is-roll');
      return row ? { text: row.textContent.replace(/\s+/g, ' ').trim(), tone: !!row.querySelector('.tt-chat-tone') } : null;
    });
    assert(rollRow && rollRow.text.indexOf('卡米拉') >= 0 && rollRow.text.indexOf('公开检定') >= 0, 'roll row shows hero and 公开检定', rollRow);
    await gm.waitFor("!!document.querySelector('#gm-tavern-log .tt-chat-row.is-roll')", 8000);
    console.log('ok - public roll lands in the tavern on both sides: ' + rollRow.text.slice(0, 80));

    // 截图：桌面 GM 酒馆 / 玩家酒馆
    await sleep(350);
    await gm.shot('room-tavern-gm.png');
    await pl.shot('room-tavern-player.png');

    // ------------------------------ 未读徽章 ------------------------------
    await gm.click('.nav-item[data-page="dashboard"]');
    await gm.waitFor("!document.querySelector('#gm-tavern-root')");
    await pl.setValue('#tavern-input', '我会在这里等你们。');
    await pl.click('#tavern-send');
    await gm.waitFor("(function(){var b=document.querySelector('.nav-item[data-page=\"tavern\"] [data-tavern-badge]');return !!b && !b.hidden && b.textContent==='1';})()", 8000);
    await gm.click('.nav-item[data-page="tavern"]');
    await gm.waitFor("document.querySelector('#gm-tavern-log').textContent.indexOf('我会在这里等你们') >= 0", 8000);
    await gm.waitFor("document.querySelector('.nav-item[data-page=\"tavern\"] [data-tavern-badge]').hidden", 5000);
    console.log('ok - tavern unread badge increments and clears when GM opens the tavern');

    // 玩家侧未读：玩家切回牌桌时，GM 说话应在「冒险酒馆」页签上出现徽章
    await pl.click('#tab-table');
    await pl.waitFor("!document.querySelector('#pane-table').hidden");
    await gm.setValue('#gm-tavern-input', '炉火又旺了一些，像是有人在添柴。');
    await gm.click('#gm-tavern-send');
    await pl.waitFor("(function(){var b=document.querySelector('#tab-tavern-badge');return !b.hidden && b.textContent==='1' && getComputedStyle(b).display!=='none';})()", 8000);
    await pl.click('#tab-tavern');
    await pl.waitFor("document.querySelector('#tavern-log').textContent.indexOf('炉火又旺了一些') >= 0", 8000);
    await pl.waitFor("document.querySelector('#tab-tavern-badge').hidden", 5000);
    console.log('ok - player tavern tab badge increments while on the table and clears when opened');

    // ------------------------------ 刷新保留历史 ------------------------------
    await pl.reload();
    await pl.waitFor("document.querySelector('#who') && !document.querySelector('#who').hidden", 8000);
    await pl.waitFor("document.querySelector('#conn').dataset.state === 'online'", 8000);
    await pl.waitFor("!!document.querySelector('#tab-tavern')");
    await pl.click('#tab-tavern');
    await pl.waitFor("!!document.querySelector('#pane-tavern') && !document.querySelector('#pane-tavern').hidden");
    await pl.waitFor("document.querySelector('#tavern-log').textContent.indexOf('推开酒馆的门') >= 0", 8000);
    await pl.waitFor("document.querySelector('#tavern-log').textContent.indexOf('酒保老葛') >= 0", 8000);
    assert(await pl.eval("!!document.querySelector('#tavern-log .tt-chat-row.is-roll')"), 'roll history still present after reload');
    console.log('ok - reload restores chat history and seat');

    // 删除单条
    const deleteTarget = await gm.eval(() => {
      const rows = Array.from(document.querySelectorAll('#gm-tavern-log .tt-chat-row'));
      const row = rows.find((x) => x.textContent.indexOf('我会在这里等你们') >= 0);
      const btn = row ? row.querySelector('.tt-chat-msg-delete') : null;
      return btn ? btn.getAttribute('data-tavern-delete') : null;
    });
    assert(deleteTarget, 'GM can locate delete button for a message', deleteTarget);
    await gm.eval((id) => {
      const rows = Array.from(document.querySelectorAll('#gm-tavern-log .tt-chat-row'));
      const row = rows.find((x) => x.textContent.indexOf('我会在这里等你们') >= 0);
      const btn = row.querySelector('.tt-chat-msg-delete');
      btn.click();
      return true;
    }, deleteTarget);
    await sleep(500);
    assert(!(await gm.eval("document.querySelector('#gm-tavern-log').textContent.indexOf('我会在这里等你们') >= 0")), 'GM log removes deleted message');
    await pl.waitFor("document.querySelector('#tavern-log').textContent.indexOf('我会在这里等你们') < 0", 8000);
    console.log('ok - GM deletes one message; both sides remove it live');

    // 清空
    await gm.click('#gm-tavern-clear');
    await sleep(500);
    await gm.waitFor("!!document.querySelector('#gm-tavern-log .tt-chat-empty')", 8000);
    await pl.waitFor("!!document.querySelector('#tavern-log .tt-chat-empty')", 8000);
    assert(!(await pl.eval("document.querySelector('#tavern-log').textContent.indexOf('酒保老葛') >= 0")), 'player chat cleared');
    console.log('ok - GM clears the tavern; both sides show the empty state');

    // ------------------------------ 移动端 ------------------------------
    await pl.setValue('#tavern-input', '炉火边还有空位，坐下歇会儿吧。');
    await pl.click('#tavern-send');
    await pl.waitFor("!!document.querySelector('#tavern-log .tt-chat-row.is-ic')", 8000);
    await pl.setViewport({ width: 390, height: 844, mobile: true });
    await sleep(500);
    const mobile = await pl.eval(() => ({
      cw: document.documentElement.clientWidth, iw: window.innerWidth,
      sw: document.documentElement.scrollWidth, bw: document.body.scrollWidth,
      tray: !!document.querySelector('#tavern-form'),
      logH: document.querySelector('#tavern-log') ? Math.round(document.querySelector('#tavern-log').getBoundingClientRect().height) : 0
    }));
    assert(mobile.iw === 390 && mobile.sw <= 390 && mobile.bw <= 390, 'player tavern mobile has no horizontal overflow', mobile);
    assert(mobile.tray && mobile.logH > 120, 'mobile tavern composer visible and log has height', mobile);
    assert(await pl.eval("getComputedStyle(document.querySelector('#tab-tavern-badge')).display === 'none'"), 'player tavern tab badge is visually hidden at zero unread');
    await pl.shot('room-tavern-player-mobile.png');
    await pl.setViewport({ width: 1440, height: 1000, mobile: false });
    console.log('ok - player tavern mobile 390px no overflow: ' + JSON.stringify(mobile));

    // GM 页在窄屏下也要可用
    await gm.setViewport({ width: 390, height: 844, mobile: true });
    await sleep(500);
    const gmMobile = await gm.eval(() => ({
      iw: window.innerWidth, sw: document.documentElement.scrollWidth, bw: document.body.scrollWidth,
      root: !!document.querySelector('#gm-tavern-root .gm-tavern'),
      input: !!document.querySelector('#gm-tavern-input')
    }));
    assert(gmMobile.iw === 390 && gmMobile.sw <= 390 && gmMobile.bw <= 390, 'GM tavern mobile has no horizontal overflow', gmMobile);
    assert(gmMobile.root && gmMobile.input, 'GM tavern still usable at 390px', gmMobile);
    await gm.shot('room-tavern-gm-mobile.png');
    await gm.setViewport({ width: 1440, height: 1000, mobile: false });
    console.log('ok - GM tavern mobile 390px no overflow: ' + JSON.stringify(gmMobile));

    assert(gm.errors.length === 0, 'GM page errors', gm.errors);
    assert(gm.consoleErrors.length === 0, 'GM console errors', gm.consoleErrors);
    assert(pl.errors.length === 0, 'player page errors', pl.errors);
    assert(pl.consoleErrors.length === 0, 'player console errors', pl.consoleErrors);
    console.log('\nROOM CHAT FLOW OK');
  } finally {
    if (gm) { try { await gm.close(); } catch (e) {} }
    if (pl) { try { await pl.close(); } catch (e) {} }
    try { srv.child.kill(); } catch (e) {}
    await sleep(250);
  }
}

main().catch((err) => {
  console.error('\nROOM CHAT FLOW FAILED');
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
