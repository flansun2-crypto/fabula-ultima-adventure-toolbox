'use strict';

/*
 * 冒险酒馆 · 舞台端到端：
 *   图片权限 API（玩家只能传自己的立绘 / GM 才能布置舞台 / 图片校验）→
 *   GM 布置背景、CG、NPC 与英雄立绘 → 玩家实时看到舞台 → 立绘 + 气泡 →
 *   CG 收起 / 放大 → 玩家上传自己的立绘 → 刷新后舞台保留 →
 *   移动端无横向溢出 → GM 撤图 / 清空舞台 → 截图。
 */
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const { createSession, sleep } = require('./lib');

const ROOT = path.resolve(__dirname, '..');
const SERVER = path.join(ROOT, 'room-server.js');
const SHOTS = path.join(__dirname, 'shots');
const FIX = path.join(__dirname, 'fixtures');
if (!fs.existsSync(SHOTS)) fs.mkdirSync(SHOTS, { recursive: true });
const BG = path.join(FIX, 'stage-bg.png');
const CG = path.join(FIX, 'stage-cg.png');
const HERO = path.join(FIX, 'stage-hero.png');
const NPC = path.join(FIX, 'stage-npc.png');
for (const f of [BG, CG, HERO, NPC]) {
  if (!fs.existsSync(f)) throw new Error('缺少测试图片：' + f + '（先运行 node _qa/make-stage-fixtures.js）');
}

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

async function rawReq(base, method, url, buf, type) {
  const res = await fetch(base + url, { method: method, headers: type ? { 'Content-Type': type } : {}, body: buf });
  const ct = res.headers.get('content-type') || '';
  let json = null;
  let bytes = null;
  if (ct.indexOf('json') >= 0) {
    try { json = await res.json(); } catch (e) {}
  } else if (ct.indexOf('image/') === 0) {
    bytes = Buffer.from(await res.arrayBuffer());
  }
  return { status: res.status, json: json, type: ct, bytes: bytes };
}

async function stageOf(base, code) {
  const r = await (await fetch(base + '/api/room?code=' + encodeURIComponent(code))).json();
  return r && r.stage ? r.stage : null;
}

async function waitForStage(base, code, predicate, timeout) {
  const start = Date.now();
  let last = null;
  while (Date.now() - start < timeout) {
    last = await stageOf(base, code);
    if (last && predicate(last)) return last;
    await sleep(140);
  }
  throw new Error('stage condition timeout: ' + JSON.stringify(last));
}

async function main() {
  const srv = await spawnServer();
  const base = 'http://127.0.0.1:' + srv.info.port;
  const code = srv.info.code;
  const gmToken = srv.info.gmToken;
  const playerUrl = base + '/p/' + code;
  const gmUrl = srv.info.gmUrl.replace('localhost', '127.0.0.1');
  let gm = null;
  let pl = null;
  try {
    // ------------------------------ GM 打开控制台（同步战役） ------------------------------
    gm = await createSession({ name: 'roomstage-gm', viewport: { width: 1440, height: 1000, mobile: false } });
    await gm.navigate(gmUrl);
    await gm.waitFor("window.FUApp && document.querySelector('#room-gm-drawer') && !document.querySelector('#room-gm-layer').hidden");
    await gm.waitFor("document.querySelector('#room-gm-sync-state').textContent.indexOf('已同步') >= 0", 8000);
    await gm.click('.room-gm-x');
    await gm.waitFor("document.querySelector('#room-gm-layer').hidden");
    await gm.click('.nav-item[data-page="tavern"]');
    await gm.waitFor("!!document.querySelector('#gm-tavern-root .gm-tavern')", 8000);
    await gm.waitFor("document.querySelector('#gm-tavern-log .tt-chat-empty') || !!document.querySelector('#gm-tavern-log .tt-chat-row')", 8000);
    console.log('ok - GM tavern page renders');

    const room = await (await fetch(base + '/api/room?code=' + encodeURIComponent(code))).json();
    const heroes = room && room.state && Array.isArray(room.state.heroes) ? room.state.heroes : [];
    const kamira = heroes.find((h) => String(h.name || '').indexOf('卡米拉') >= 0);
    const yisel = heroes.find((h) => String(h.name || '').indexOf('伊瑟琳') >= 0);
    const robbin = heroes.find((h) => String(h.name || '').indexOf('罗宾') >= 0);
    assert(kamira && yisel && robbin, 'room state has 卡米拉 / 伊瑟琳 / 罗宾·灰羽', heroes.map((h) => h.name));
    assert(room.stage && typeof room.stage === 'object', '/api/room includes stage', room.stage);

    const playerJoin = await req(base, 'POST', '/api/join', { code: code, name: '测试玩家', heroId: robbin.id });
    assert(playerJoin.status === 200 && playerJoin.json && playerJoin.json.token, 'API player joins with 罗宾·灰羽', playerJoin);
    const pToken = playerJoin.json.token;

    // ------------------------------ 图片权限（API） ------------------------------
    const bgBuf = fs.readFileSync(BG);
    let r = await rawReq(base, 'POST', '/api/asset?code=' + code + '&token=' + encodeURIComponent(pToken) + '&kind=background', bgBuf, 'image/png');
    assert(r.status === 403, 'player cannot upload background', r);
    r = await rawReq(base, 'POST', '/api/asset?code=' + code + '&token=' + encodeURIComponent(pToken) + '&kind=portrait&heroId=' + encodeURIComponent(yisel.id), bgBuf, 'image/png');
    assert(r.status === 403, 'player cannot upload another hero portrait', r);
    r = await req(base, 'POST', '/api/gm/stage', { removeBackground: true }, pToken);
    assert(r.status === 403, 'player cannot call gm stage endpoint', r);
    r = await rawReq(base, 'POST', '/api/asset?code=' + code + '&token=' + encodeURIComponent(gmToken) + '&kind=background', Buffer.from('not-an-image'), 'image/png');
    assert(r.status === 400, 'invalid image bytes rejected', r);
    r = await rawReq(base, 'POST', '/api/asset?code=' + code + '&token=' + encodeURIComponent(gmToken) + '&kind=background', Buffer.alloc(1580000, 1), 'image/png');
    assert(r.status === 413, 'oversized image rejected', r);
    console.log('ok - asset permissions and image validation enforced');

    // 合法 GM 上传 + 读取图片（URL 必须带房间码）
    r = await rawReq(base, 'POST', '/api/asset?code=' + code + '&token=' + encodeURIComponent(gmToken) + '&kind=background', bgBuf, 'image/png');
    assert(r.status === 200 && r.json && r.json.ok && r.json.asset && r.json.asset.url && r.json.stage && r.json.stage.background, 'GM background upload accepted', r);
    const assetUrl = r.json.asset.url;
    r = await rawReq(base, 'GET', assetUrl, undefined, undefined);
    assert(r.status === 200 && r.type.indexOf('image/') === 0 && r.bytes && r.bytes.length === bgBuf.length, 'asset served to room member with code', { status: r.status, type: r.type, len: r.bytes ? r.bytes.length : 0 });
    r = await rawReq(base, 'GET', assetUrl.split('?')[0], undefined, undefined);
    assert(r.status === 400 || r.status === 403 || r.status === 404, 'asset requires room code', r);
    r = await req(base, 'POST', '/api/gm/stage', { removeBackground: true }, gmToken);
    assert(r.status === 200 && r.json && r.json.ok && r.json.stage && !r.json.stage.background, 'GM removes background', r);
    console.log('ok - GM upload / asset serving / stage removal via API');

    // ------------------------------ 玩家加入并进入酒馆 ------------------------------
    pl = await createSession({ name: 'roomstage-player', viewport: { width: 1440, height: 1000, mobile: false } });
    await pl.navigate(playerUrl);
    await pl.waitFor("!!document.querySelector('#gate') && document.querySelector('#gate').open");
    await pl.waitFor("document.querySelector('#room-code').textContent === " + JSON.stringify(code));
    await pl.waitFor("document.querySelectorAll('#join-hero option').length >= 2");
    const heroOpt = await pl.eval(() => {
      const opts = Array.from(document.querySelectorAll('#join-hero option'));
      const o = opts.find((x) => x.textContent.indexOf('卡米拉') >= 0);
      return o ? { value: o.value, label: o.textContent } : null;
    });
    assert(heroOpt && String(heroOpt.value) === String(kamira.id), 'join dialog offers 卡米拉', heroOpt);
    await pl.setValue('#join-name', '艾莉', 'input');
    await pl.setValue('#join-hero', heroOpt.value, 'change');
    await pl.click('#gate-submit');
    await pl.waitFor("document.querySelector('#who') && !document.querySelector('#who').hidden");
    await pl.waitFor("document.querySelector('#who-name').textContent === '艾莉'");
    await pl.waitFor("document.querySelector('#conn').dataset.state === 'online'", 8000);
    await pl.waitFor("!!document.querySelector('#tab-tavern')");
    await pl.click('#tab-tavern');
    await pl.waitFor("!document.querySelector('#pane-tavern').hidden && document.querySelector('#pane-table').hidden");
    await pl.waitFor("document.querySelector('#stage-frame') && document.querySelector('#stage-empty-text')", 8000);
    console.log('ok - player joins and opens tavern tab with stage placeholder');

    // ------------------------------ GM 布置舞台 ------------------------------
    await gm.click('#gm-stage-open');
    await gm.waitFor("document.querySelector('#gm-stage-dialog') && document.querySelector('#gm-stage-dialog').open", 4000);

    await gm.setFiles('#gm-stage-bg-file', [BG]);
    await waitForStage(base, code, (st) => !!st.background, 12000);
    await gm.waitFor("document.querySelector('#gm-stage-bg').style.backgroundImage.indexOf('/api/asset/') >= 0", 8000);
    await pl.waitFor("document.querySelector('#stage-bg').style.backgroundImage.indexOf('/api/asset/') >= 0", 8000);

    await gm.setValue('#gm-stage-npc-name', '酒保老葛', 'input');
    await gm.setFiles('#gm-stage-npc-file', [NPC]);
    await waitForStage(base, code, (st) => st.activeNpc === '酒保老葛' && !!(st.npcPortraits && st.npcPortraits['酒保老葛']), 12000);

    await gm.setValue('#gm-stage-cg-title', '夜潮灯塔', 'input');
    await gm.setValue('#gm-stage-cg-caption', '月光落在熄灭的灯塔上，潮声从远处漫来。', 'input');
    await gm.setFiles('#gm-stage-cg-file', [CG]);
    await waitForStage(base, code, (st) => !!(st.cg && st.cg.title === '夜潮灯塔'), 12000);
    await gm.waitFor("!document.querySelector('#gm-stage-cg').hidden && document.querySelector('#gm-stage-cg-img').naturalWidth > 0", 10000);
    await pl.waitFor("!document.querySelector('#stage-cg').hidden && document.querySelector('#stage-cg-img').naturalWidth > 0", 12000);
    await pl.waitFor("document.querySelector('#stage-caption-title').textContent === '夜潮灯塔'", 8000);

    await gm.eval((id) => {
      const s = document.querySelector('#gm-stage-hero');
      s.value = id;
      s.dispatchEvent(new Event('change', { bubbles: true }));
      return s.value;
    }, String(yisel.id));
    await gm.waitFor("document.querySelector('#gm-stage-hero').value === " + JSON.stringify(String(yisel.id)), 4000);
    await gm.setFiles('#gm-stage-hero-file', [HERO]);
    await waitForStage(base, code, (st) => st.portraits && !!st.portraits[String(yisel.id)], 12000);
    console.log('ok - GM uploads background, CG, NPC and hero portrait; stage broadcast');

    await sleep(450);
    await gm.shot('room-stage-gm-dialog.png');
    await gm.click('#gm-stage-done');
    await gm.waitFor("!document.querySelector('#gm-stage-dialog').open", 4000);

    // ------------------------------ 对话 + 舞台气泡 ------------------------------
    await pl.setValue('#tavern-input', '有人吗？卡米拉推开虚掩的门。');
    await pl.click('#tavern-send');
    await pl.waitFor("!!document.querySelector('#tavern-log .tt-chat-row.is-ic')", 8000);
    await gm.waitFor("document.querySelector('#gm-tavern-log').textContent.indexOf('卡米拉推开虚掩的门') >= 0", 8000);

    await gm.setValue('#gm-tavern-input', '炉火轻响，酒馆的灯火在夜里晃了一下。');
    await gm.click('#gm-tavern-send');
    await pl.waitFor("!!document.querySelector('#tavern-log .tt-chat-row.is-gm')", 8000);

    await gm.click('#gm-tavern-mode-npc');
    await gm.waitFor("!document.querySelector('#gm-tavern-npc-field').hidden");
    await gm.setValue('#gm-tavern-npc', '酒保老葛', 'input');
    await gm.setValue('#gm-tavern-input', '客官，喝点什么？');
    await gm.click('#gm-tavern-send');
    await pl.waitFor("document.querySelector('#tavern-log .tt-chat-row.is-npc') && document.querySelector('#tavern-log').textContent.indexOf('客官，喝点什么') >= 0", 8000);
    await gm.click('#gm-tavern-mode-gm');

    await pl.setValue('#tavern-input', '这盏灯，我认得。');
    await pl.click('#tavern-send');
    await pl.waitFor("document.querySelector('#tavern-log').textContent.indexOf('这盏灯，我认得') >= 0", 8000);
    await gm.waitFor("document.querySelector('#gm-tavern-log').textContent.indexOf('这盏灯，我认得') >= 0", 8000);
    console.log('ok - chat flows between GM and player');

    // 玩家看到 CG（对话完成后再截图，画面更完整）
    await pl.waitFor("document.querySelector('#stage-caption-text').textContent.indexOf('月光落在熄灭的灯塔上') >= 0", 8000);
    await sleep(450);
    await pl.shot('room-stage-player-cg.png');

    // CG 放大
    await pl.click('#stage-cg-zoom');
    await pl.waitFor("document.querySelector('#stage-lightbox') && document.querySelector('#stage-lightbox').open", 4000);
    await pl.waitFor("document.querySelector('#stage-lightbox-img').naturalWidth > 0", 8000);
    await sleep(350);
    await pl.shot('room-stage-player-lightbox.png');
    await pl.click('#stage-lightbox-close');
    await pl.waitFor("!document.querySelector('#stage-lightbox').open", 4000);

    // 玩家本地收起 CG → 立绘 + 气泡出现
    await pl.click('#stage-cg-toggle');
    await pl.waitFor("document.querySelector('#stage-cg').hidden && !document.querySelector('#stage-bubble').hidden", 5000);
    await pl.waitFor("document.querySelector('#stage-bubble-name').textContent === '卡米拉'", 5000);
    await pl.waitFor("document.querySelector('#stage-bubble-text').textContent.indexOf('这盏灯，我认得') >= 0", 5000);
    await pl.waitFor("document.querySelectorAll('#stage-cast .tt-stage-actor').length >= 2", 8000);
    const castBefore = await pl.eval(() => Array.from(document.querySelectorAll('#stage-cast .tt-stage-actor')).map((a) => a.textContent.trim()));
    assert(castBefore.some((x) => x.indexOf('伊瑟琳') >= 0) && castBefore.some((x) => x.indexOf('酒保老葛') >= 0), 'stage cast shows 伊瑟琳 and 酒保老葛', castBefore);
    console.log('ok - player stage shows CG, caption, and cast/bubble after dismissing CG: ' + JSON.stringify(castBefore));

    // ------------------------------ 玩家上传自己的立绘 ------------------------------
    await pl.setFiles('#stage-portrait-file', [HERO]);
    await waitForStage(base, code, (st) => st.portraits && !!st.portraits[String(kamira.id)], 12000);
    await pl.waitFor("document.querySelector('#stage-portrait-btn').textContent.indexOf('更换我的立绘') >= 0", 6000);
    await pl.waitFor("document.querySelector('#stage-cast').textContent.indexOf('卡米拉') >= 0", 8000);
    await pl.waitFor("Array.from(document.querySelectorAll('#stage-cast .tt-stage-actor img')).every(function (img) { return img.complete && img.naturalWidth > 0; })", 12000);
    const castAfter = await pl.eval(() => Array.from(document.querySelectorAll('#stage-cast .tt-stage-actor')).map((a) => a.textContent.trim()));
    assert(castAfter.indexOf('卡米拉') >= 0 && castAfter.length >= 3, 'player-uploaded hero portrait joins the cast', castAfter);
    await sleep(400);
    await pl.shot('room-stage-player.png');
    console.log('ok - player uploads own portrait; cast now ' + JSON.stringify(castAfter));

    // GM 预览（本地收起 CG，看得到立绘与气泡）
    await gm.click('#gm-stage-cg-toggle');
    await gm.waitFor("document.querySelector('#gm-stage-cg').hidden", 4000);
    await gm.waitFor("document.querySelector('#gm-stage-cast').textContent.indexOf('卡米拉') >= 0", 8000);
    await gm.waitFor("!document.querySelector('#gm-stage-bubble').hidden", 5000);
    await gm.waitFor("Array.from(document.querySelectorAll('#gm-stage-cast .tt-stage-actor img')).every(function (img) { return img.complete && img.naturalWidth > 0; })", 12000);
    const gmCast = await gm.eval(() => Array.from(document.querySelectorAll('#gm-stage-cast .tt-stage-actor')).map((a) => a.textContent.trim()));
    assert(gmCast.length >= 3, 'GM preview shows full cast', gmCast);
    await sleep(400);
    await gm.shot('room-stage-gm.png');
    console.log('ok - GM preview shows same cast/bubble');

    // ------------------------------ 刷新保留舞台 ------------------------------
    await pl.reload();
    await pl.waitFor("document.querySelector('#who') && !document.querySelector('#who').hidden", 8000);
    await pl.waitFor("document.querySelector('#conn').dataset.state === 'online'", 8000);
    await pl.click('#tab-tavern');
    await pl.waitFor("!document.querySelector('#pane-tavern').hidden", 5000);
    await pl.waitFor("document.querySelector('#stage-bg').style.backgroundImage.indexOf('/api/asset/') >= 0", 10000);
    await pl.waitFor("!document.querySelector('#stage-cg').hidden", 8000);
    await pl.waitFor("document.querySelector('#stage-caption-title').textContent === '夜潮灯塔'", 6000);
    await pl.click('#stage-cg-toggle');
    await pl.waitFor("document.querySelector('#stage-cg').hidden", 4000);
    await pl.waitFor("document.querySelector('#stage-cast').textContent.indexOf('卡米拉') >= 0", 8000);
    await pl.waitFor("document.querySelector('#stage-cast').textContent.indexOf('酒保老葛') >= 0", 8000);
    await pl.waitFor("Array.from(document.querySelectorAll('#stage-cast .tt-stage-actor img')).every(function (img) { return img.complete && img.naturalWidth > 0; })", 12000);
    console.log('ok - reload restores stage (background / CG / portraits) and seat');

    // ------------------------------ 移动端 ------------------------------
    await pl.setViewport({ width: 390, height: 844, mobile: true });
    await sleep(600);
    const mobile = await pl.eval(() => {
      const frame = document.querySelector('#stage-frame');
      return {
        iw: window.innerWidth, cw: document.documentElement.clientWidth,
        sw: document.documentElement.scrollWidth, bw: document.body.scrollWidth,
        stageH: frame ? Math.round(frame.getBoundingClientRect().height) : 0,
        stageW: frame ? Math.round(frame.getBoundingClientRect().width) : 0,
        actors: document.querySelectorAll('#stage-cast .tt-stage-actor').length,
        bubble: !!document.querySelector('#stage-bubble') && !document.querySelector('#stage-bubble').hidden
      };
    });
    assert(mobile.iw === 390 && mobile.sw <= 390 && mobile.bw <= 390, 'player stage mobile has no horizontal overflow', mobile);
    assert(mobile.stageH > 100 && mobile.stageW > 200 && mobile.actors >= 3, 'mobile stage frame visible with cast', mobile);
    await pl.shot('room-stage-player-mobile.png');
    await pl.setViewport({ width: 1440, height: 1000, mobile: false });
    console.log('ok - player tavern stage mobile 390px: ' + JSON.stringify(mobile));

    await gm.setViewport({ width: 390, height: 844, mobile: true });
    await sleep(600);
    const gmMobile = await gm.eval(() => ({
      iw: window.innerWidth, sw: document.documentElement.scrollWidth, bw: document.body.scrollWidth,
      stageH: document.querySelector('#gm-stage') ? Math.round(document.querySelector('#gm-stage').getBoundingClientRect().height) : 0,
      open: !!document.querySelector('#gm-stage-open')
    }));
    assert(gmMobile.iw === 390 && gmMobile.sw <= 390 && gmMobile.bw <= 390, 'GM tavern stage mobile has no horizontal overflow', gmMobile);
    assert(gmMobile.stageH > 100 && gmMobile.open, 'GM stage preview visible on mobile', gmMobile);
    await gm.shot('room-stage-gm-mobile.png');
    await gm.setViewport({ width: 1440, height: 1000, mobile: false });
    console.log('ok - GM stage mobile 390px: ' + JSON.stringify(gmMobile));

    // ------------------------------ GM 撤图 / 清空 ------------------------------
    await gm.click('#gm-stage-open');
    await gm.waitFor("document.querySelector('#gm-stage-dialog').open", 4000);
    await gm.click('#gm-stage-cg-clear');
    await waitForStage(base, code, (st) => !st.cg, 8000);
    await pl.waitFor("document.querySelector('#stage-cg').hidden", 8000);
    await pl.waitFor("document.querySelector('#stage-cg-toggle').hidden", 6000);
    await gm.click('#gm-stage-bg-clear');
    await waitForStage(base, code, (st) => !st.background, 8000);
    await pl.waitFor("document.querySelector('#stage-bg').style.backgroundImage === 'none'", 8000);
    await gm.click('#gm-stage-clear-all');
    await waitForStage(base, code, (st) => !st.background && !st.cg && !st.activeNpc && Object.keys(st.portraits || {}).length === 0 && Object.keys(st.npcPortraits || {}).length === 0, 8000);
    await pl.waitFor("document.querySelectorAll('#stage-cast .tt-stage-actor').length === 0", 8000);
    await pl.waitFor("!document.querySelector('#stage-frame').classList.contains('has-scene')", 6000);
    await pl.waitFor("document.querySelector('#stage-empty-text').textContent === 'GM 还没有布置舞台。'", 6000);
    await pl.waitFor("document.querySelector('#stage-portrait-btn').textContent.indexOf('上传立绘') >= 0", 6000);
    await gm.click('#gm-stage-done');
    await gm.waitFor("!document.querySelector('#gm-stage-dialog').open", 4000);
    console.log('ok - GM removes CG/background and clears the whole stage; player sees it');

    // ------------------------------ 图片总配额与清理 ------------------------------
    const quotaBuf = Buffer.alloc(1500000, 1);
    quotaBuf.write('\x89PNG\r\n\x1a\n', 0, 'latin1');
    let lastAsset = null;
    for (let i = 0; i < 16; i++) {
      r = await rawReq(base, 'POST', '/api/asset?code=' + code + '&token=' + encodeURIComponent(gmToken) + '&kind=npc&name=' + encodeURIComponent('配额' + i), quotaBuf, 'image/png');
      assert(r.status === 200 && r.json && r.json.stage && r.json.stage.npcPortraits['配额' + i], 'quota upload ' + i + ' accepted', { status: r.status, error: r.json && r.json.error });
      lastAsset = r.json.stage.npcPortraits['配额' + i];
    }
    r = await rawReq(base, 'POST', '/api/asset?code=' + code + '&token=' + encodeURIComponent(gmToken) + '&kind=npc&name=' + encodeURIComponent('配额溢出'), quotaBuf, 'image/png');
    assert(r.status === 413 && r.json && r.json.error && r.json.error.indexOf('24 MB') >= 0, 'total image quota enforced', r);
    r = await req(base, 'POST', '/api/gm/stage', { clear: 'all' }, gmToken);
    assert(r.status === 200 && r.json && r.json.ok && Object.keys(r.json.stage.npcPortraits || {}).length === 0, 'clear all frees quota images', r);
    r = await rawReq(base, 'GET', lastAsset, undefined, undefined);
    assert(r.status === 404, 'removed asset is no longer served', r);
    console.log('ok - total image quota enforced and cleared assets pruned');

    assert(gm.errors.length === 0, 'GM page errors', gm.errors);
    assert(gm.consoleErrors.length === 0, 'GM console errors', gm.consoleErrors);
    assert(pl.errors.length === 0, 'player page errors', pl.errors);
    assert(pl.consoleErrors.length === 0, 'player console errors', pl.consoleErrors);
    console.log('\nROOM STAGE FLOW OK');
  } finally {
    if (gm) { try { await gm.close(); } catch (e) {} }
    if (pl) { try { await pl.close(); } catch (e) {} }
    try { srv.child.kill(); } catch (e) {}
    await sleep(250);
  }
}

main().catch((err) => {
  console.error('\nROOM STAGE FLOW FAILED');
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
