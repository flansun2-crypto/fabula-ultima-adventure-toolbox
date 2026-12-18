'use strict';

/*
 * 玩家端「我的英雄」与资源申请端到端：
 *   GM 角色卡私有下发（按玩家认领）→ 玩家查看完整角色卡 →
 *   玩家提交 HP/MP/IP/FP 变更申请 → GM 批准 / 拒绝 → 玩家撤回 →
 *   数值写入冲突单位与桌面快照 → 刷新恢复 → API 权限与隐私 →
 *   移动端无横向溢出 + 截图。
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
  while (Date.now() - start < (timeout || 5000)) {
    const r = await (await fetch(base + url)).json();
    if (predicate(r)) return r;
    await sleep(120);
  }
  throw new Error('fetch condition timeout: ' + url);
}

async function vital(session, field) {
  return session.eval((f) => {
    const tile = document.querySelector('#my-hero-vitals .tt-my-vital-' + f);
    if (!tile) return null;
    const num = tile.querySelector('.tt-my-vital-num');
    const text = num ? num.textContent.replace(/\s+/g, ' ').trim() : '';
    const m = text.match(/^(\d+)\s*\/\s*(\d+)/);
    return { text: text, cur: m ? Number(m[1]) : null, max: m ? Number(m[2]) : null };
  }, field);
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

    // ------------------------------ GM 控制台 ------------------------------
    gm = await createSession({ name: 'roomhero-gm', viewport: { width: 1440, height: 1000, mobile: false } });
    await gm.navigate(gmUrl);
    await gm.waitFor("window.FUApp && document.querySelector('#room-gm-drawer') && !document.querySelector('#room-gm-layer').hidden");
    await gm.waitFor("document.querySelector('#room-gm-sync-state').textContent.indexOf('已同步') >= 0", 8000);
    await gm.click('.room-gm-x');
    await gm.waitFor("document.querySelector('#room-gm-layer').hidden");
    console.log('ok - GM page opens and pushes hero sheets with the table state');

    // ------------------------------ 玩家加入 ------------------------------
    pl = await createSession({ name: 'roomhero-player', viewport: { width: 1440, height: 1000, mobile: false } });
    await pl.navigate(playerUrl);
    await pl.waitFor("!!document.querySelector('#gate') && document.querySelector('#gate').open");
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
    await pl.waitFor("!!document.querySelector('#my-hero-panel') && !document.querySelector('#my-hero-panel').hidden", 8000);
    await pl.waitFor("!!document.querySelector('#my-hero-body') && !document.querySelector('#my-hero-body').hidden", 8000);
    await pl.waitFor("document.querySelector('#my-hero-head').textContent.indexOf('卡米拉') >= 0", 8000);
    await pl.waitFor("document.querySelector('#my-hero-state').textContent.indexOf('角色卡已同步') >= 0", 8000);
    const heroInfo = await pl.eval(() => ({
      head: document.querySelector('#my-hero-head').textContent.replace(/\s+/g, ' ').trim(),
      sheet: (document.querySelector('#my-hero-sheet').textContent || '').replace(/\s+/g, ' ').trim(),
      label: (document.querySelector('label[for="claim-select"]') || {}).textContent || ''
    }));
    assert(heroInfo.head.indexOf('卡米拉') >= 0, 'hero panel names 卡米拉', heroInfo.head);
    assert(heroInfo.sheet.length > 120, 'full hero sheet is rendered', heroInfo.sheet.slice(0, 80));
    assert(heroInfo.label.indexOf('认领英雄') >= 0, 'claim select label renamed to 认领英雄', heroInfo.label);
    const token = await pl.eval(() => {
      const prefix = 'fu-room-token:';
      const key = Object.keys(localStorage).find((k) => k.indexOf(prefix) === 0);
      return key ? localStorage.getItem(key) : null;
    });
    assert(typeof token === 'string' && token.length > 10, 'player token stored', token);
    const hp0 = await vital(pl, 'hp');
    const mp0 = await vital(pl, 'mp');
    const fp0 = await vital(pl, 'fp');
    assert(hp0 && hp0.cur > 0 && hp0.max > 0, 'initial HP shown', hp0);
    console.log('ok - player sees their own full hero card and vitals: ' + JSON.stringify([hp0, mp0, fp0]));

    // 数值为 0 时不可提交；-3 时预览正确
    await pl.setValue('#my-request-field', 'hp', 'change');
    await pl.setValue('#my-request-delta', '0', 'input');
    assert(await pl.eval("document.querySelector('#my-request-submit').disabled"), 'zero delta disables submit');
    await pl.setValue('#my-request-delta', '-3', 'input');
    await pl.waitFor("document.querySelector('#my-request-preview').textContent.indexOf('将申请：生命 HP') >= 0", 4000);
    assert(!(await pl.eval("document.querySelector('#my-request-submit').disabled")), 'valid delta enables submit');
    console.log('ok - request form validates delta and previews the change');

    // ------------------------------ 玩家提交 HP -3 ------------------------------
    await pl.setValue('#my-request-note', '被灰吼抓伤', 'input');
    await pl.click('#my-request-submit');
    await pl.waitFor("(function(){var rows=document.querySelectorAll('#my-request-list .tt-request-item.is-pending');return Array.from(rows).some(function(r){return r.textContent.indexOf('生命 HP')>=0 && r.textContent.indexOf('等待 GM 确认')>=0;});})()", 8000);
    await pl.waitFor("document.querySelector('#my-request-delta').value === '' && document.querySelector('#my-request-note').value === ''");
    const count1 = await pl.eval("document.querySelector('#my-request-count').textContent");
    assert(count1.indexOf('1') >= 0, 'player pending count shows 1', count1);
    console.log('ok - player submits HP -3; it appears as pending and the composer resets');

    // GM 批准
    await gm.click('#room-gm-fab');
    await gm.waitFor("!document.querySelector('#room-gm-layer').hidden");
    await gm.waitFor("(function(){var rows=document.querySelectorAll('#room-gm-requests .room-gm-request.is-pending');return Array.from(rows).some(function(r){return r.textContent.indexOf('艾莉')>=0 && r.textContent.indexOf('卡米拉')>=0 && r.textContent.indexOf('生命 HP')>=0 && r.textContent.indexOf('-3')>=0;});})()", 8000);
    await gm.eval(() => {
      const host = document.querySelector('#room-gm-requests');
      if (host && host.scrollIntoView) host.scrollIntoView({ block: 'center' });
    });
    await sleep(350);
    await gm.shot('room-hero-gm.png');
    const approveId = await gm.eval(() => {
      const rows = Array.from(document.querySelectorAll('#room-gm-requests .room-gm-request.is-pending'));
      const row = rows.find((r) => r.textContent.indexOf('艾莉') >= 0 && r.textContent.indexOf('生命 HP') >= 0 && r.textContent.indexOf('-3') >= 0);
      if (!row) return null;
      const btn = row.querySelector('[data-request-action="approve"]');
      if (!btn || btn.disabled) return null;
      const id = btn.getAttribute('data-request-id');
      btn.click();
      return id;
    });
    assert(approveId, 'GM approve button clicked');
    const hp1 = { cur: hp0.cur - 3, max: hp0.max };
    await pl.waitFor("(function(){var n=document.querySelector('#my-hero-vitals .tt-my-vital-hp .tt-my-vital-num');return n && n.textContent.replace(/\\s+/g,' ').trim().indexOf('" + hp1.cur + "/') === 0;})()", 8000);
    await pl.waitFor("document.querySelector('#my-request-list').textContent.indexOf('已生效') >= 0", 8000);
    await gm.waitFor("(function(){var rows=Array.from(document.querySelectorAll('#room-gm-requests .room-gm-request'));return rows.some(function(r){return r.textContent.indexOf('艾莉')>=0 && r.textContent.indexOf('已批准')>=0;});})()", 8000);
    const roomAfter = await waitForFetch(base, '/api/room?code=' + code + '&token=' + encodeURIComponent(token), (r) => r && r.ok && r.hero && r.hero.sheet && r.hero.sheet.state && Number(r.hero.sheet.state.hp) === hp1.cur, 6000);
    assert(roomAfter.hero.sheet.state.hp === hp1.cur, 'approved HP reaches the private hero sheet', roomAfter.hero.sheet.state);
    console.log('ok - GM approves HP -3; player sheet, HP bar and private room payload all update');

    await pl.eval(() => {
      const panel = document.querySelector('#my-hero-panel');
      if (panel && panel.scrollIntoView) panel.scrollIntoView({ block: 'start' });
    });
    await sleep(350);
    await pl.shot('room-hero-player.png');

    // ------------------------------ 玩家提交 MP -2，GM 拒绝 ------------------------------
    await pl.setValue('#my-request-field', 'mp', 'change');
    await pl.setValue('#my-request-delta', '-2', 'input');
    await pl.setValue('#my-request-note', '施法消耗', 'input');
    await pl.click('#my-request-submit');
    await pl.waitFor("(function(){var rows=document.querySelectorAll('#my-request-list .tt-request-item.is-pending');return Array.from(rows).some(function(r){return r.textContent.indexOf('精神 MP')>=0;});})()", 8000);
    await gm.waitFor("(function(){var rows=document.querySelectorAll('#room-gm-requests .room-gm-request.is-pending');return Array.from(rows).some(function(r){return r.textContent.indexOf('精神 MP')>=0;});})()", 8000);
    const rejectClicked = await gm.eval(() => {
      const rows = Array.from(document.querySelectorAll('#room-gm-requests .room-gm-request.is-pending'));
      const row = rows.find((r) => r.textContent.indexOf('艾莉') >= 0 && r.textContent.indexOf('精神 MP') >= 0);
      const btn = row ? row.querySelector('[data-request-action="reject"]') : null;
      if (!btn || btn.disabled) return false;
      btn.click();
      return true;
    });
    assert(rejectClicked, 'GM reject button clicked');
    await gm.waitFor("(function(){var rows=Array.from(document.querySelectorAll('#room-gm-requests .room-gm-request'));return rows.some(function(r){return r.textContent.indexOf('艾莉')>=0 && r.textContent.indexOf('精神 MP')>=0 && r.textContent.indexOf('已拒绝')>=0;});})()", 8000);
    await pl.waitFor("document.querySelector('#my-request-list').textContent.indexOf('未同意') >= 0", 8000);
    const mp1 = await vital(pl, 'mp');
    assert(mp1.cur === mp0.cur, 'rejected request does not change MP', { mp0: mp0.cur, mp1: mp1.cur });
    console.log('ok - GM rejects MP -2; player sees 未同意 and MP is unchanged');

    // ------------------------------ 玩家提交 FP -1，自行撤回 ------------------------------
    await pl.setValue('#my-request-field', 'fp', 'change');
    await pl.setValue('#my-request-delta', '-1', 'input');
    await pl.setValue('#my-request-note', '训练时使用', 'input');
    await pl.click('#my-request-submit');
    await pl.waitFor("(function(){var rows=document.querySelectorAll('#my-request-list .tt-request-item.is-pending');return Array.from(rows).some(function(r){return r.textContent.indexOf('物语点 FP')>=0;});})()", 8000);
    await pl.eval(() => {
      const row = Array.from(document.querySelectorAll('#my-request-list .tt-request-item.is-pending'))
        .find((r) => r.textContent.indexOf('物语点 FP') >= 0);
      const btn = row ? row.querySelector('.tt-request-withdraw') : null;
      if (!btn) throw new Error('no withdraw button');
      btn.click();
    });
    await pl.waitFor("document.querySelector('#my-request-list').textContent.indexOf('已取消') >= 0", 8000);
    await gm.waitFor("(function(){var rows=Array.from(document.querySelectorAll('#room-gm-requests .room-gm-request'));return rows.some(function(r){return r.textContent.indexOf('物语点 FP')>=0 && r.textContent.indexOf('已取消')>=0;});})()", 8000);
    const fp1 = await vital(pl, 'fp');
    assert(fp1.cur === fp0.cur, 'withdrawn request does not change FP', { fp0: fp0.cur, fp1: fp1.cur });
    console.log('ok - player withdraws FP -1; both sides show 已取消 and FP is unchanged');

    // ------------------------------ 移动端 ------------------------------
    await pl.setViewport({ width: 390, height: 844, mobile: true });
    await sleep(500);
    const mobilePlayer = await pl.eval(() => ({
      iw: window.innerWidth, sw: document.documentElement.scrollWidth, bw: document.body.scrollWidth,
      panel: !document.querySelector('#my-hero-panel').hidden,
      tiles: document.querySelectorAll('#my-hero-vitals .tt-my-vital').length,
      form: !!document.querySelector('#my-request-form')
    }));
    assert(mobilePlayer.iw === 390 && mobilePlayer.sw <= 390 && mobilePlayer.bw <= 390, 'player hero panel mobile has no horizontal overflow', mobilePlayer);
    assert(mobilePlayer.panel && mobilePlayer.tiles === 4 && mobilePlayer.form, 'mobile shows hero vitals and request form', mobilePlayer);
    await pl.eval(() => {
      const panel = document.querySelector('#my-hero-panel');
      if (panel && panel.scrollIntoView) panel.scrollIntoView({ block: 'start' });
    });
    await sleep(350);
    await pl.shot('room-hero-player-mobile.png');
    await pl.setViewport({ width: 1440, height: 1000, mobile: false });
    console.log('ok - player hero panel mobile 390px no overflow: ' + JSON.stringify(mobilePlayer));

    await gm.setViewport({ width: 390, height: 844, mobile: true });
    await sleep(500);
    const mobileGm = await gm.eval(() => ({
      iw: window.innerWidth, sw: document.documentElement.scrollWidth, bw: document.body.scrollWidth,
      drawer: !document.querySelector('#room-gm-layer').hidden,
      requests: !!document.querySelector('#room-gm-requests'),
      requestRows: document.querySelectorAll('#room-gm-requests .room-gm-request').length
    }));
    assert(mobileGm.iw === 390 && mobileGm.sw <= 390 && mobileGm.bw <= 390, 'GM console mobile has no horizontal overflow', mobileGm);
    assert(mobileGm.drawer && mobileGm.requests && mobileGm.requestRows > 0, 'GM request card is visible on mobile', mobileGm);
    await gm.eval(() => {
      const host = document.querySelector('#room-gm-requests');
      if (host && host.scrollIntoView) host.scrollIntoView({ block: 'center' });
    });
    await sleep(350);
    await gm.shot('room-hero-gm-mobile.png');
    await gm.setViewport({ width: 1440, height: 1000, mobile: false });
    console.log('ok - GM request card mobile 390px no overflow: ' + JSON.stringify(mobileGm));

    await gm.click('.room-gm-x');
    await gm.waitFor("document.querySelector('#room-gm-layer').hidden");

    // ------------------------------ 刷新恢复 ------------------------------
    await pl.reload();
    await pl.waitFor("document.querySelector('#who') && !document.querySelector('#who').hidden", 8000);
    await pl.waitFor("document.querySelector('#conn').dataset.state === 'online'", 8000);
    await pl.waitFor("!!document.querySelector('#my-hero-panel') && !document.querySelector('#my-hero-panel').hidden", 8000);
    await pl.waitFor("document.querySelector('#my-hero-head').textContent.indexOf('卡米拉') >= 0", 8000);
    await pl.waitFor("(function(){var t=document.querySelector('#my-request-list').textContent;return t.indexOf('已生效')>=0 && t.indexOf('未同意')>=0 && t.indexOf('已取消')>=0;})()", 8000);
    const hpReload = await vital(pl, 'hp');
    assert(hpReload.cur === hp1.cur, 'HP survives reload', { hpReload: hpReload.cur, hp1: hp1.cur });
    console.log('ok - reload restores the private sheet, HP, and all three request states');

    // ------------------------------ API 隐私与权限 ------------------------------
    const joinP2 = await req(base, 'POST', '/api/join', { code: code, name: '接口测试' });
    assert(joinP2.status === 200 && joinP2.json && joinP2.json.token, 'second player joins', joinP2);
    const p2Token = joinP2.json.token;

    let r = await req(base, 'POST', '/api/request', { token: p2Token, field: 'hp', delta: -1 });
    assert(r.status === 409, 'unclaimed player cannot submit a resource request', r);

    const roomPublic = await (await fetch(base + '/api/room?code=' + code)).json();
    assert(roomPublic.ok && roomPublic.state && Array.isArray(roomPublic.state.heroes), 'anonymous room payload ok', roomPublic);
    assert(roomPublic.hero === null, 'anonymous room request gets no private hero', roomPublic.hero);
    assert(!('heroSheets' in roomPublic), 'room payload never exposes heroSheets (anonymous)', Object.keys(roomPublic));
    const otherHero = roomPublic.state.heroes.find((h) => String(h.name || '').indexOf('卡米拉') < 0);
    assert(otherHero, 'another hero available for the second player', roomPublic.state.heroes.map((h) => h.name));
    const brief = roomPublic.state.heroes[0];
    assert(!('notes' in brief) && !('spells' in brief), 'public snapshot heroes contain no notes/spells', Object.keys(brief));
    assert(!JSON.stringify(roomPublic).includes('被灰吼抓伤'), 'public room payload never contains private request notes');

    r = await req(base, 'POST', '/api/claim', { token: p2Token, heroId: otherHero.id });
    assert(r.status === 200 && r.json && r.json.ok, 'second player claims another hero', r);
    const roomP2 = await waitForFetch(base, '/api/room?code=' + code + '&token=' + encodeURIComponent(p2Token), (x) => x && x.ok && x.hero && x.hero.sheet, 4000);
    assert(String(roomP2.hero.heroId) === String(otherHero.id), 'p2 receives only their own hero', roomP2.hero);
    assert(String(roomP2.hero.sheet.id) === String(otherHero.id), 'p2 sheet is their claimed hero', roomP2.hero.sheet.id);
    assert(!roomP2.hero.sheet.notes, 'private sheet carries no GM notes', roomP2.hero.sheet.notes);
    assert(!('heroSheets' in roomP2), 'p2 room payload has no heroSheets container', Object.keys(roomP2));
    assert(String(roomP2.hero.heroId) !== String(heroOpt.value), 'p2 cannot see p1 hero sheet', roomP2.hero.heroId);
    assert(!JSON.stringify(roomP2).includes('被灰吼抓伤'), 'p2 cannot read p1 private request notes');
    console.log('ok - privacy enforced: public payloads expose no sheets, notes or other heroes\' data');

    // 非法参数
    r = await req(base, 'POST', '/api/request', { token: p2Token, field: 'xp', delta: 1 });
    assert(r.status === 400, 'unknown field rejected', r);
    r = await req(base, 'POST', '/api/request', { token: p2Token, field: 'hp', delta: 0 });
    assert(r.status === 400, 'zero delta rejected', r);
    r = await req(base, 'POST', '/api/request', { token: p2Token, field: 'hp', delta: 1.5 });
    assert(r.status === 400, 'non-integer delta rejected', r);
    r = await req(base, 'POST', '/api/request', { token: p2Token, field: 'hp', delta: 100 });
    assert(r.status === 400, 'delta over 99 rejected', r);
    r = await req(base, 'POST', '/api/request', { token: p2Token, field: 'hp', delta: -1, note: '长'.repeat(161) });
    assert(r.status === 400, 'note over 160 chars rejected', r);
    r = await req(base, 'POST', '/api/request', { field: 'hp', delta: -1 });
    assert(r.status === 403, 'request without player token rejected', r);
    console.log('ok - request validation rejects bad field, delta, length and missing auth');

    // 待处理上限 3 条，可撤回自己的申请
    const a1 = await req(base, 'POST', '/api/request', { token: p2Token, field: 'hp', delta: -1, note: '第一条' });
    const a2 = await req(base, 'POST', '/api/request', { token: p2Token, field: 'mp', delta: 2, note: '第二条' });
    const a3 = await req(base, 'POST', '/api/request', { token: p2Token, field: 'fp', delta: -1, note: '第三条' });
    assert(a1.status === 200 && a1.json.request && a1.json.request.status === 'pending', 'first pending request accepted', a1);
    assert(a2.status === 200 && a3.status === 200, 'second and third pending requests accepted', { a2: a2.status, a3: a3.status });
    r = await req(base, 'POST', '/api/request', { token: p2Token, field: 'ip', delta: 1, note: '第四条' });
    assert(r.status === 409, 'fourth pending request rejected', r);
    r = await req(base, 'POST', '/api/request/cancel', { token: token, id: a2.json.request.id });
    assert(r.status === 404, 'other player cannot cancel a request', r);
    r = await req(base, 'POST', '/api/request/cancel', { token: p2Token, id: a2.json.request.id });
    assert(r.status === 200 && r.json.request.status === 'cancelled', 'owner can cancel a pending request', r);
    r = await req(base, 'POST', '/api/request/cancel', { token: p2Token, id: a2.json.request.id });
    assert(r.status === 409, 'cannot cancel an already cancelled request', r);
    const a4 = await req(base, 'POST', '/api/request', { token: p2Token, field: 'ip', delta: 1, note: '第四条' });
    assert(a4.status === 200 && a4.json.request.status === 'pending', 'slot frees up after cancel', a4);
    console.log('ok - per-player pending limit, ownership and cancel rules enforced');

    // GM 权限与审核
    const info = await (await fetch(base + '/api/gm/info?token=' + encodeURIComponent(gmToken))).json();
    assert(info.ok && Array.isArray(info.requests) && info.requests.length >= 6, 'GM info includes request history', info.requests && info.requests.length);
    r = await req(base, 'POST', '/api/gm/request', { id: a1.json.request.id, action: 'approve' }, p2Token);
    assert(r.status === 403, 'player cannot approve via GM endpoint', r);
    r = await req(base, 'POST', '/api/gm/request', { id: a1.json.request.id, action: 'delete' }, gmToken);
    assert(r.status === 400, 'unknown GM action rejected', r);
    r = await req(base, 'POST', '/api/gm/request', { id: a1.json.request.id, action: 'approve' }, gmToken);
    assert(r.status === 200 && r.json.request.status === 'approved', 'GM approves a request', r);
    r = await req(base, 'POST', '/api/gm/request', { id: a1.json.request.id, action: 'reject' }, gmToken);
    assert(r.status === 409, 'already handled request cannot be handled again', r);
    r = await req(base, 'POST', '/api/gm/request', { id: a3.json.request.id, action: 'reject' }, gmToken);
    assert(r.status === 200 && r.json.request.status === 'rejected', 'GM rejects a request', r);
    r = await req(base, 'POST', '/api/gm/request', { id: a4.json.request.id, action: 'reject' }, gmToken);
    assert(r.status === 200 && r.json.request.status === 'rejected', 'GM rejects the fourth request', r);
    r = await req(base, 'POST', '/api/gm/request', { id: 'req-missing', action: 'approve' }, gmToken);
    assert(r.status === 404, 'unknown request rejected', r);
    const roomP2After = await waitForFetch(base, '/api/room?code=' + code + '&token=' + encodeURIComponent(p2Token), (x) => x && x.ok && Array.isArray(x.requests) && x.requests.some((q) => q.status === 'approved') && x.requests.some((q) => q.status === 'rejected') && x.requests.some((q) => q.status === 'cancelled'), 4000);
    assert(roomP2After.requests.every((q) => String(q.playerId) === String(joinP2.json.player.id)), 'p2 sees only their own requests', roomP2After.requests);
    assert(!roomPublic.requests || roomPublic.requests.length === 0, 'anonymous room request sees no requests', roomPublic.requests);
    console.log('ok - GM-only requests API approves/rejects once; players only see their own requests');

    assert(gm.errors.length === 0, 'GM page errors', gm.errors);
    assert(gm.consoleErrors.length === 0, 'GM console errors', gm.consoleErrors);
    assert(pl.errors.length === 0, 'player page errors', pl.errors);
    assert(pl.consoleErrors.length === 0, 'player console errors', pl.consoleErrors);
    console.log('\nROOM HERO FLOW OK');
  } finally {
    if (gm) { try { await gm.close(); } catch (e) {} }
    if (pl) { try { await pl.close(); } catch (e) {} }
    try { srv.child.kill(); } catch (e) {}
    await sleep(250);
  }
}

main().catch((err) => {
  console.error('\nROOM HERO FLOW FAILED');
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
