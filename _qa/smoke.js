'use strict';
const { createSession } = require('./lib');

(async () => {
  const S = await createSession({ name: 'smoke' });
  try {
    await S.navigate(S.url);
    await S.waitFor("document.querySelector('#page .hero-banner')");
    await S.sleep(300);
    const info = await S.eval(() => ({
      title: document.title,
      bodyClass: document.body.className,
      nav: Array.from(document.querySelectorAll('.nav-item')).map(n => ({ text: n.innerText.replace(/\s+/g, ' ').trim(), page: n.dataset.page })),
      head: (document.querySelector('#page .page-head') || document.querySelector('#page .hero-banner')).innerText.replace(/\s+/g, ' ').trim().slice(0, 300),
      actions: Array.from(document.querySelectorAll('[data-action]')).slice(0, 30).map(e => e.dataset.action),
      sidebar: getComputedStyle(document.querySelector('.sidebar')).display,
      mainWidth: document.querySelector('.main').getBoundingClientRect().width
    }));
    console.log(JSON.stringify(info, null, 2));
    console.log('SHOT', await S.shot('smoke-dashboard', { fullPage: true }));
    console.log('ERRORS', JSON.stringify(S.errors, null, 2));
    console.log('CONSOLE', JSON.stringify(S.consoleErrors, null, 2));
  } catch (err) {
    console.error('SMOKE FAILED', err);
    console.error('ERRORS', JSON.stringify(S.errors, null, 2));
    console.error('CONSOLE', JSON.stringify(S.consoleErrors, null, 2));
    try { console.log('SHOT-ERR', await S.shot('smoke-error', { fullPage: true })); } catch (e) {}
    process.exitCode = 1;
  } finally {
    await S.close();
  }
})();
