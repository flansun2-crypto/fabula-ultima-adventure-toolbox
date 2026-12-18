'use strict';
const { createSession } = require('./lib');

(async () => {
  const S = await createSession({ name: 'pages' });
  try {
    await S.navigate(S.url);
    await S.waitFor("document.querySelector('#page .hero-banner')");
    const pages = ['heroes', 'dice', 'combat', 'campaign', 'compendium', 'data'];
    for (const p of pages) {
      await S.click('.nav-item[data-page="' + p + '"]');
      await S.sleep(450);
      const info = await S.eval(() => ({
        page: document.querySelector('.nav-item.active') ? document.querySelector('.nav-item.active').dataset.page : '?',
        head: document.querySelector('#page .page-title') ? document.querySelector('#page .page-title').innerText : '(no page-title)',
        textLen: document.querySelector('#page').innerText.length,
        buttons: Array.from(document.querySelectorAll('#page [data-action]')).length
      }));
      console.log(JSON.stringify(info));
      console.log('SHOT', await S.shot('page-' + p, { fullPage: true }));
      console.log('ERRORS', S.errors.length, JSON.stringify(S.errors.slice(-4)));
    }
    await S.click('.nav-item[data-page="compendium"]');
    await S.sleep(300);
    for (const tab of ['spells', 'skills', 'gear', 'bestiary', 'arcana', 'rules', 'classes']) {
      await S.click('.compendium-tabs .tab[data-tab="' + tab + '"]');
      await S.sleep(220);
      console.log('TAB', tab, await S.eval(() => document.querySelector('#compendium-count').innerText + ' | error ' + (document.querySelector('#page').innerText.includes('undefined') ? 'yes' : 'no')));
      if (tab !== 'classes') console.log('TABSHOT', await S.shot('compendium-' + tab, { fullPage: true }));
    }
    console.log('FINAL ERRORS', JSON.stringify(S.errors, null, 2));
    console.log('console errors', JSON.stringify(S.consoleErrors, null, 2));
  } catch (err) {
    console.error('PAGES FAILED', err);
    console.error('ERRORS', JSON.stringify(S.errors, null, 2));
    try { console.log('SHOT-ERR', await S.shot('pages-error', { fullPage: true })); } catch (e) {}
    process.exitCode = 1;
  } finally {
    await S.close();
  }
})();
