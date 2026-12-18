'use strict';
const { createSession } = require('./lib');

(async () => {
  const S = await createSession({ name: 'mobile', viewport: { width: 390, height: 844, mobile: true } });
  const overflow = () => S.eval(() => {
    const vw = window.innerWidth;
    const root = document.documentElement;
    const clipped = (el) => {
      let n = el.parentElement;
      while (n && n !== document.body) {
        const cs = getComputedStyle(n);
        if (/(auto|scroll|hidden|clip)/.test(cs.overflowX) && n.scrollWidth > n.clientWidth + 1) return true;
        n = n.parentElement;
      }
      return false;
    };
    const bad = [];
    document.querySelectorAll('#page *, .modal-panel *, .sidebar *').forEach(el => {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) return;
      if (r.right > vw + 2 && !clipped(el)) {
        const cs = getComputedStyle(el);
        if (cs.position === 'fixed') return;
        bad.push({ tag: el.tagName, cls: String(el.className).slice(0, 48), right: Math.round(r.right), w: Math.round(r.width) });
      }
    });
    return {
      clientW: root.clientWidth, innerW: innerWidth, docScrollW: root.scrollWidth, bodyScrollW: document.body.scrollWidth,
      expanded: innerWidth > root.clientWidth + 1, bad: bad.slice(0, 8)
    };
  });
  try {
    await S.navigate(S.url);
    await S.waitFor("document.querySelector('.hero-banner')");
    console.log('MOBILE INIT', await S.eval(() => ({
      vw: document.documentElement.clientWidth,
      sidebar: getComputedStyle(document.querySelector('.sidebar')).flexDirection,
      brandNameVisible: document.querySelector('.brand-name').offsetWidth > 0,
      navTextVisible: document.querySelector('.nav-text').offsetWidth > 0,
      navBounding: (() => { const r = document.querySelector('.nav').getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; })(),
      topbarH: Math.round(document.querySelector('.sidebar').getBoundingClientRect().height)
    })));
    console.log('NAV ITEMS', await S.eval(() => ({
      navClientW: document.querySelector('.nav').clientWidth,
      navScrollW: document.querySelector('.nav').scrollWidth,
      items: Array.from(document.querySelectorAll('.nav-item')).map(el => {
        const r = el.getBoundingClientRect();
        return { page: el.getAttribute('data-page'), x: Math.round(r.x), w: Math.round(r.width), right: Math.round(r.right), visible: r.right > 0 && r.x < innerWidth };
      })
    })));
    console.log('OVERFLOW dashboard', await overflow());
    console.log('SHOT', await S.shot('mobile-dashboard.png', { fullPage: false }));

    const pages = ['heroes', 'dice', 'combat', 'campaign', 'compendium', 'data'];
    for (const p of pages) {
      await S.eval((p) => document.querySelector('.nav-item[data-page="' + p + '"]').click(), p);
      await S.sleep(450);
      const ov = await overflow();
      console.log('PAGE', p, 'OVERFLOW', JSON.stringify(ov));
      console.log('SHOT', await S.shot('mobile-' + p + '.png', { fullPage: false }));
    }

    // heroes page: edit modal bottom sheet
    await S.eval(() => document.querySelector('.nav-item[data-page="heroes"]').click());
    await S.sleep(350);
    await S.click('.sheet-actions [data-action="edit-hero"]');
    await S.waitFor("document.querySelector('.editor-panel')");
    await S.sleep(350);
    console.log('MOBILE EDITOR', await S.eval(() => {
      const panel = document.querySelector('.editor-panel').getBoundingClientRect();
      return { panel: { x: Math.round(panel.x), y: Math.round(panel.y), w: Math.round(panel.width), h: Math.round(panel.height) }, clientW: document.documentElement.clientWidth, innerW: innerWidth, innerH: innerHeight, tabsOverflow: document.querySelector('.modal-subbar') ? document.querySelector('.modal-subbar').scrollWidth - document.querySelector('.modal-subbar').clientWidth : null };
    }));
    console.log('SHOT', await S.shot('mobile-editor.png', { fullPage: false }));
    await S.click('.modal-head [data-action="modal-close"]');
    await S.sleep(250);

    // active combat on mobile
    await S.eval(() => document.querySelector('.nav-item[data-page="combat"]').click());
    await S.sleep(350);
    await S.click('[data-action="combat-start"]');
    await S.sleep(450);
    console.log('MOBILE COMBAT ACTIVE', await S.eval(() => ({
      title: (document.querySelector('#page .page-title') || {}).innerText || '',
      gridCols: getComputedStyle(document.querySelector('.combat-layout')).gridTemplateColumns,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth
    })));
    console.log('SHOT', await S.shot('mobile-combat-active.png', { fullPage: false }));
    await S.click('[data-action="combat-attack-open"]');
    await S.waitFor("document.querySelector('.attack-panel')");
    await S.sleep(300);
    console.log('MOBILE ATTACK MODAL', await S.eval(() => {
      const r = document.querySelector('.attack-panel').getBoundingClientRect();
      return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), vw: document.documentElement.clientWidth, vh: innerHeight };
    }));
    console.log('SHOT', await S.shot('mobile-attack-modal.png', { fullPage: false }));
    await S.click('.modal-head [data-action="modal-close"]');
    await S.sleep(220);
    await S.click('[data-action="combat-end"]');
    await S.waitFor("document.querySelector('.confirm-panel')");
    console.log('SHOT', await S.shot('mobile-confirm.png', { fullPage: false }));
    await S.click('.confirm-panel [data-action="confirm-accept"]');
    await S.sleep(300);

    // compendium rules page on mobile (full page)
    await S.eval(() => document.querySelector('.nav-item[data-page="compendium"]').click());
    await S.sleep(300);
    await S.click('.compendium-tabs .tab[data-tab="rules"]');
    await S.sleep(300);
    console.log('MOBILE RULES OVERFLOW', await overflow());
    console.log('SHOT', await S.shot('mobile-rules-full.png', { fullPage: true }));
    console.log('ERRORS', JSON.stringify(S.errors));
    console.log('CONSOLE', JSON.stringify(S.consoleErrors));
    if (S.errors.length || S.consoleErrors.length) process.exitCode = 1;
  } catch (err) {
    console.error('MOBILE FLOW FAILED', err);
    console.error('ERRORS', JSON.stringify(S.errors, null, 2));
    try { console.log('SHOT-ERR', await S.shot('mobile-flow-error.png', { fullPage: true })); } catch (e) {}
    process.exitCode = 1;
  } finally {
    await S.close();
  }
})();
