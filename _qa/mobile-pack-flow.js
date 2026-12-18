'use strict';
/* 手机单文件版 QA：重新生成 → 静态自检 → file:// 离线打开 → 新建英雄 + 重载持久化 → 资料库 → 手机截图 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { pathToFileURL } = require('url');
const { createSession } = require('./lib');

const ROOT = path.resolve(__dirname, '..');
const FILE = path.join(ROOT, '最终物语冒险工具箱-手机版.html');

let pass = 0;
let fail = 0;
function check(label, ok, extra) {
  if (ok) { pass += 1; console.log('PASS', label); }
  else { fail += 1; console.log('FAIL', label, extra === undefined ? '' : JSON.stringify(extra)); }
}

(async () => {
  try {
    execFileSync('python', ['pack_mobile.py'], { cwd: ROOT, stdio: 'ignore' });
  } catch (err) {
    console.error('重新生成手机版失败：', err.message);
    process.exitCode = 1;
    return;
  }
  if (!fs.existsSync(FILE)) {
    console.error('没有生成手机单文件版：', FILE);
    process.exitCode = 1;
    return;
  }
  const html = fs.readFileSync(FILE, 'utf8');
  const kb = Math.round(fs.statSync(FILE).size / 1024);

  check('生成单文件（体积 600–1500 KB）', kb > 600 && kb < 1500, kb + ' KB');
  check('不含外链样式表 / 外部脚本标签', !/<link[^>]+rel="stylesheet"/.test(html) && !/<script[^>]+src=/.test(html));
  check('内联 4 段脚本（data / core / app / room-gm）', (html.match(/<script>/g) || []).length === 4, (html.match(/<script>/g) || []).length);
  check('无任何本地文件或远程资源引用', !/(?:src|href)="(?!data:|#)[^"]+"/.test(
    html.replace(/<a\b[^>]*>/g, '<a>') // 只检查资源型标签，a[href] 的页面锚点或下载链接不在此列
  ));
  check('含手机主屏 meta', html.indexOf('apple-mobile-web-app-capable') >= 0 && html.indexOf('theme-color') >= 0);
  check('业务代码与数据已内联', html.indexOf('fu-adventure-toolbox-v1') >= 0 && html.indexOf('resourceKinds') >= 0 && html.indexOf('designItem') >= 0);

  const S = await createSession({ name: 'mobile-pack', viewport: { width: 390, height: 844, mobile: true } });
  try {
    // 记录所有网络请求；用 offline 模拟证明 file:// 下不依赖网络
    const requests = [];
    const origOnMessage = S.onMessage.bind(S);
    S.onMessage = function (raw) {
      try {
        const m = JSON.parse(raw);
        if (m.method === 'Network.requestWillBeSent') requests.push(m.params.request.url);
      } catch (err) { /* ignore */ }
      origOnMessage(raw);
    };
    await S.send('Network.enable');
    await S.send('Network.emulateNetworkConditions', {
      offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0
    });

    const url = pathToFileURL(FILE).href;
    await S.navigate(url);
    await S.waitFor("document.querySelector('#page .hero-banner')");

    const boot = await S.eval(() => ({
      protocol: location.protocol,
      title: document.title,
      nav: document.querySelectorAll('.nav-item').length,
      heroes: window.FUApp.getState().heroes.length,
      campaigns: window.FUApp.getState().campaigns.length,
      equipment: window.FU_DATA.equipment.length,
      resources: window.FU_DATA.resources.length,
      inlineScripts: document.querySelectorAll('script[src]').length,
      storage: (() => { try { localStorage.setItem('__fu_probe', '1'); const v = localStorage.getItem('__fu_probe'); localStorage.removeItem('__fu_probe'); return v === '1' ? 'ok' : 'fail'; } catch (e) { return 'error:' + e.message; } })()
    }));
    check('file:// 直接打开，7 页导航与示例存档就位', boot.protocol === 'file:' && boot.title.indexOf('最终物语') >= 0 &&
      boot.nav === 7 && boot.heroes === 3 && boot.campaigns === 1, boot);
    check('内联数据完整（95 装备 / 148 职业资源）', boot.equipment === 95 && boot.resources === 148, boot);
    check('没有外部脚本标签残留', boot.inlineScripts === 0, boot.inlineScripts);
    check('file:// 下 localStorage 可写', boot.storage === 'ok', boot.storage);
    const remoteRequests = requests.filter(u => /^https?:/i.test(u));
    check('离线模式下没有发出任何 http(s) 请求', remoteRequests.length === 0, remoteRequests);

    // 新建英雄 → 保存 → 重载后仍在
    await S.click('.nav-item[data-page="heroes"]');
    await S.sleep(300);
    await S.click('#page .head-actions [data-action="new-hero-blank"]');
    await S.waitFor("document.querySelector('.editor-panel')");
    await S.setValue('#editor-name', '手机单机测试', 'input');
    await S.click('.modal-subbar .tab[data-tab="classes"]');
    await S.sleep(300);
    await S.setValue('#editor-class-select', '符印使', 'change');
    await S.click('[data-action="editor-add-class"]');
    await S.sleep(250);
    await S.click('[data-action="editor-resource-toggle"][data-key="sigils"][data-name="咒缚符印"]');
    await S.sleep(200);
    await S.click('[data-action="editor-save"]');
    await S.waitFor("!document.querySelector('.editor-panel')");
    await S.sleep(400);
    const saved = await S.eval(() => {
      const st = window.FUApp.getState();
      const h = st.heroes.filter(x => x.name === '手机单机测试')[0];
      return { count: st.heroes.length, sigils: h ? h.resources.sigils : null, classes: h ? h.classes.map(c => c.name) : [] };
    });
    check('手机单文件版里可以新建英雄并保存职业资源', saved.count === 4 && saved.classes[0] === '符印使' &&
      Array.isArray(saved.sigils) && saved.sigils[0] === '咒缚符印', saved);
    console.log('SHOT', await S.shot('mobile-pack-01-editor'));

    await S.reload();
    await S.waitFor("document.querySelector('#page .hero-banner') || document.querySelector('.roster-card')");
    await S.sleep(400);
    const afterReload = await S.eval(() => {
      const st = window.FUApp.getState();
      return { count: st.heroes.length, has: st.heroes.some(x => x.name === '手机单机测试') };
    });
    check('重新载入后新英雄仍保留（file:// localStorage）', afterReload.count === 4 && afterReload.has, afterReload);

    // 资料库：职业资源 148 条
    await S.click('.nav-item[data-page="compendium"]');
    await S.sleep(350);
    await S.click('.compendium-tabs .tab[data-tab="resources"]');
    await S.sleep(350);
    const comp = await S.eval(() => ({
      count: document.querySelector('#compendium-count').innerText,
      cards: document.querySelectorAll('#compendium-list .entry-card').length,
      overflow: document.documentElement.scrollWidth - window.innerWidth
    }));
    check('资料库职业资源 24 / 148 且手机端无横向溢出', comp.count.indexOf('24 / 148') >= 0 && comp.cards === 24 && comp.overflow <= 1, comp);
    console.log('SHOT', await S.shot('mobile-pack-02-compendium'));

    // 回到总览并截手机首屏
    await S.click('.nav-item[data-page="dashboard"]');
    await S.sleep(400);
    console.log('SHOT', await S.shot('mobile-pack-03-home'));

    check('无未捕获异常', S.errors.length === 0, S.errors);
    check('无控制台错误', S.consoleErrors.length === 0, S.consoleErrors);
    console.log('ERRORS', JSON.stringify(S.errors));
    console.log('CONSOLE', JSON.stringify(S.consoleErrors));
    console.log('RESULT passed=' + pass + ' failed=' + fail);
    if (fail) process.exitCode = 1;
  } catch (err) {
    console.error('MOBILE PACK FLOW FAILED', err);
    try { console.log('SHOT-ERR', await S.shot('mobile-pack-error')); } catch (e) {}
    process.exitCode = 1;
  } finally {
    await S.close();
  }
})();
