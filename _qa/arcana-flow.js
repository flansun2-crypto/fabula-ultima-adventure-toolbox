'use strict';
const { createSession } = require('./lib');

(async () => {
  const S = await createSession({ name: 'arcana' });
  try {
    await S.navigate(S.url);
    await S.waitFor("document.querySelector('#page .hero-banner')");
    await S.click('.nav-item[data-page="heroes"]');
    await S.sleep(250);

    // select 卡米拉, then open the editor
    await S.eval(() => {
      const card = Array.from(document.querySelectorAll('.roster-card[data-hero-id]')).find(c => (c.querySelector('.roster-name') || {}).innerText === '卡米拉');
      if (card) card.click();
    });
    await S.sleep(250);
    await S.click('.sheet-actions [data-action="edit-hero"]');
    await S.waitFor("document.querySelector('.editor-panel')");
    await S.sleep(250);

    const tabs = await S.eval(() => Array.from(document.querySelectorAll('.modal-subbar .tab')).map(t => t.innerText.replace(/\s+/g, ' ')));
    console.log('EDITOR TABS', JSON.stringify(tabs));
    if (!tabs.some(t => t.includes('阿尔卡纳与造物'))) throw new Error('missing arcana tab');

    await S.click('.modal-subbar .tab[data-tab="arcana"]');
    await S.sleep(300);
    const startInfo = await S.eval(() => ({
      heading: document.querySelector('#editor-body').innerText.replace(/\s+/g, ' ').slice(0, 200),
      count: document.querySelector('.modal-subbar .tab[data-tab="arcana"]').innerText.replace(/\s+/g, ' '),
      options: Array.from(document.querySelectorAll('#editor-arcana-pick option')).map(o => o.value),
      tabScroll: (function () {
        const bar = document.querySelector('.modal-subbar');
        const tabsEl = bar ? bar.querySelector('.tabs') : null;
        return { barSW: bar ? bar.scrollWidth : 0, barCW: bar ? bar.clientWidth : 0, tabsSW: tabsEl ? tabsEl.scrollWidth : 0, tabsCW: tabsEl ? tabsEl.clientWidth : 0 };
      })()
    }));
    console.log('ARCANA TAB', JSON.stringify(startInfo));
    console.log('SHOT', await S.shot('arcana-01-editor-empty'));

    // add a canonical arcana from the compendium
    const canonical = await S.eval(() => {
      const a = window.FUApp.getFU().arcanaByName.get('熔炉奥灵');
      return a ? { name: a.name, domains: a.domains, merge: a.merge, dismiss: a.dismiss } : null;
    });
    console.log('CANONICAL', JSON.stringify(canonical).slice(0, 200));
    if (!canonical) throw new Error('熔炉奥灵 not found in data');
    await S.setValue('#editor-arcana-pick', '熔炉奥灵', 'change');
    await S.click('[data-action="editor-add-arcana"]');
    await S.sleep(300);
    let arcanaHead = await S.eval(() => ({
      cards: document.querySelectorAll('.arcana-editor').length,
      name: document.querySelector('.arcana-editor [data-field="name"]').value,
      domains: document.querySelector('.arcana-editor [data-field="domains"]').value,
      merge: document.querySelector('.arcana-editor [data-field="merge"]').value,
      dismiss: document.querySelector('.arcana-editor [data-field="dismiss"]').value,
      count: document.querySelector('.modal-subbar .tab[data-tab="arcana"]').innerText.replace(/\s+/g, ' ')
    }));
    console.log('AFTER ADD 1', JSON.stringify(arcanaHead).slice(0, 300));
    if (arcanaHead.name !== '熔炉奥灵' || arcanaHead.merge !== canonical.merge || arcanaHead.domains !== canonical.domains) throw new Error('canonical fields not filled');

    // duplicate add should be prevented
    await S.setValue('#editor-arcana-pick', '熔炉奥灵', 'change');
    await S.click('[data-action="editor-add-arcana"]');
    await S.sleep(250);
    console.log('DUPLICATE', await S.eval(() => ({
      cards: document.querySelectorAll('.arcana-editor').length,
      toast: document.querySelector('#toast-root').innerText.replace(/\s+/g, ' ')
    })));
    if ((await S.eval(() => document.querySelectorAll('.arcana-editor').length)) !== 1) throw new Error('duplicate arcana was added');
    if (!(await S.eval(() => document.querySelector('#toast-root').innerText.includes('已经在列表里')))) throw new Error('duplicate warning was not shown');

    // add a second canonical and toggle active so only one stays linked
    await S.setValue('#editor-arcana-pick', '寒霜奥灵', 'change');
    await S.click('[data-action="editor-add-arcana"]');
    await S.sleep(300);
    const setChecked = async (idx, checked) => {
      await S.eval((i, on) => {
        const el = document.querySelector('[data-change="editor-arcana-active"][data-arcana-index="' + i + '"]');
        if (!el) return false;
        el.checked = on;
        el.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      }, idx, checked);
      await S.sleep(300);
    };
    await setChecked(1, true);
    console.log('ACTIVE 1', await S.eval(() => Array.from(document.querySelectorAll('[data-change="editor-arcana-active"]')).map(c => c.checked)));
    await setChecked(0, true);
    const activeStates = await S.eval(() => Array.from(document.querySelectorAll('[data-change="editor-arcana-active"]')).map(c => c.checked));
    console.log('ACTIVE 2', activeStates);
    if (!(activeStates[0] === true && activeStates[1] === false)) throw new Error('active arcana is not exclusive');

    // add a custom arcana
    await S.setValue('#editor-arcana-pick', '__custom__', 'change');
    await S.click('[data-action="editor-add-arcana"]');
    await S.sleep(300);
    await S.setValue('.arcana-editor:nth-of-type(3) [data-field="name"]', '星辉奥灵', 'input');
    await S.setValue('.arcana-editor:nth-of-type(3) [data-field="domains"]', '星辉、命运', 'input');
    await S.setValue('.arcana-editor:nth-of-type(3) [data-field="merge"]', '你可以看见微弱的星辉。', 'input');
    await S.setValue('.arcana-editor:nth-of-type(3) [data-field="dismiss"]', '遣散时，星辉会短暂照亮四周。', 'input');
    console.log('CUSTOM', await S.eval(() => ({
      cards: document.querySelectorAll('.arcana-editor').length,
      names: Array.from(document.querySelectorAll('.arcana-editor [data-field="name"]')).map(i => i.value)
    })));
    // remove the middle one (寒霜奥灵)
    await S.click('[data-action="editor-remove-arcana"][data-arcana-index="1"]');
    await S.sleep(300);
    console.log('AFTER REMOVE', await S.eval(() => Array.from(document.querySelectorAll('.arcana-editor [data-field="name"]')).map(i => i.value)));
    console.log('SHOT', await S.shot('arcana-02-editor-arcana'));

    // add an invention and probe numeric clamping
    await S.click('[data-action="editor-add-invention"]');
    await S.sleep(300);
    await S.setValue('#editor-invention-name-0', '磁力靴', 'input');
    await S.setValue('#editor-invention-power-0', '中', 'input');
    await S.setValue('#editor-invention-scope-0', '个体', 'input');
    await S.setValue('#editor-invention-durability-0', '永久', 'input');
    await S.setValue('#editor-invention-cost-0', '1000', 'input');
    await S.setValue('#editor-invention-required-0', '10', 'input');
    await S.setValue('#editor-invention-progress-0', '4', 'input');
    await S.setValue('#editor-invention-progress-0', '12', 'input');
    const clamped = await S.eval(() => ({
      progress: document.querySelector('#editor-invention-progress-0').value,
      required: document.querySelector('#editor-invention-required-0').value
    }));
    console.log('CLAMP', JSON.stringify(clamped));
    if (clamped.progress !== '10') throw new Error('progress was not clamped to required');
    await S.setValue('#editor-invention-progress-0', '4', 'input');
    await S.setValue('#editor-invention-flaw-0', '无', 'input');
    await S.setValue('#editor-invention-effect-0', '一双有磁力的靴子，可以让穿着者安全地附着在金属表面上，甚至能在墙壁或天花板上行走。', 'input');
    await S.setValue('#editor-invention-note-0', '规则书中的示例造物。', 'input');
    await S.sleep(250);
    console.log('INVENTION', await S.eval(() => ({
      cards: document.querySelectorAll('.invention-editor').length,
      name: document.querySelector('#editor-invention-name-0').value,
      cost: document.querySelector('#editor-invention-cost-0').value,
      count: document.querySelector('.modal-subbar .tab[data-tab="arcana"]').innerText.replace(/\s+/g, ' ')
    })));
    console.log('SHOT', await S.shot('arcana-03-editor-inventions'));

    // save, inspect sheet
    await S.click('[data-action="editor-save"]');
    await S.sleep(450);
    await S.eval(() => window.scrollTo(0, 0));
    await S.sleep(200);
    const sheet = await S.eval(() => {
      const cards = Array.from(document.querySelectorAll('#page .sheet-card'));
      const arcanaCard = cards.find(c => (c.querySelector('h3') || {}).innerText === '阿尔卡纳');
      const invCard = cards.find(c => (c.querySelector('h3') || {}).innerText === '造物');
      const bar = invCard ? invCard.querySelector('.bar-fill') : null;
      const data = window.FUApp.getState();
      const hero = data.heroes.find(h => h.name === '卡米拉');
      return {
        editorOpen: !!document.querySelector('.editor-panel'),
        arcanaText: arcanaCard ? arcanaCard.innerText.replace(/\s+/g, ' ').slice(0, 400) : null,
        invText: invCard ? invCard.innerText.replace(/\s+/g, ' ').slice(0, 400) : null,
        barWidth: bar ? bar.style.width : null,
        heroArcana: hero ? hero.arcana : null,
        heroInventions: hero ? hero.inventions : null,
        toast: document.querySelector('#toast-root').innerText.replace(/\s+/g, ' ')
      };
    });
    console.log('SHEET', JSON.stringify(sheet).slice(0, 1400));
    if (!sheet.arcanaText || !sheet.arcanaText.includes('熔炉奥灵') || !sheet.arcanaText.includes('星辉奥灵')) throw new Error('sheet arcana missing');
    if (!sheet.invText || !sheet.invText.includes('磁力靴') || sheet.barWidth !== '40%') throw new Error('sheet invention missing or wrong bar');
    if (!sheet.heroArcana || sheet.heroArcana.length !== 2) throw new Error('saved arcana mismatch');
    console.log('SHOT', await S.shot('arcana-04-sheet', { fullPage: true }));

    // reload persistence
    await S.reload();
    await S.waitFor("document.querySelector('#page .hero-banner')");
    await S.click('.nav-item[data-page="heroes"]');
    await S.sleep(300);
    await S.eval(() => {
      const card = Array.from(document.querySelectorAll('.roster-card[data-hero-id]')).find(c => (c.querySelector('.roster-name') || {}).innerText === '卡米拉');
      if (card) card.click();
    });
    await S.sleep(250);
    console.log('AFTER RELOAD', await S.eval(() => {
      const cards = Array.from(document.querySelectorAll('#page .sheet-card'));
      const arcanaCard = cards.find(c => (c.querySelector('h3') || {}).innerText === '阿尔卡纳');
      const invCard = cards.find(c => (c.querySelector('h3') || {}).innerText === '造物');
      return { arcana: arcanaCard ? arcanaCard.innerText.replace(/\s+/g, ' ').slice(0, 160) : null, invention: invCard ? invCard.innerText.replace(/\s+/g, ' ').slice(0, 160) : null };
    }));
    await S.sleep(200);
    console.log('SHOT', await S.shot('arcana-04b-sheet-clean', { fullPage: true }));

    // clean editor shots (after reload there is no toast)
    await S.click('.sheet-actions [data-action="edit-hero"]');
    await S.waitFor("document.querySelector('.editor-panel')");
    await S.sleep(300);
    await S.click('.modal-subbar .tab[data-tab="arcana"]');
    await S.sleep(300);
    await S.eval(() => { const b = document.querySelector('.modal-body'); if (b) b.scrollTop = 0; });
    await S.sleep(200);
    console.log('SHOT', await S.shot('arcana-04c-editor-arcana'));
    await S.eval(() => {
      const head = Array.from(document.querySelectorAll('.editor-section-head')).find(h => (h.querySelector('h3') || {}).innerText === '造物');
      if (head) head.scrollIntoView({ block: 'start' });
    });
    await S.sleep(300);
    console.log('SHOT', await S.shot('arcana-04d-editor-inventions'));
    await S.click('.modal-head [data-action="modal-close"]');
    await S.sleep(300);

    // compendium label / aliases / renamed headings
    await S.click('.nav-item[data-page="compendium"]');
    await S.sleep(300);
    console.log('COMP TABS', await S.eval(() => Array.from(document.querySelectorAll('[data-action="compendium-tab"]')).map(t => t.innerText.replace(/\s+/g, ' '))));
    await S.click('[data-action="compendium-tab"][data-tab="arcana"]');
    await S.sleep(250);
    await S.setValue('#compendium-search', '阿尔卡纳', 'input');
    await S.sleep(300);
    console.log('COMP SEARCH', await S.eval(() => ({
      result: document.querySelector('#compendium-count') ? document.querySelector('#compendium-count').innerText.replace(/\s+/g, ' ') : null,
      count: document.querySelectorAll('.arcana-card').length,
      first: document.querySelector('.arcana-card') ? document.querySelector('.arcana-card').innerText.replace(/\s+/g, ' ').slice(0, 220) : null
    })));
    console.log('SHOT', await S.shot('arcana-05-compendium'));

    // mobile sheet (editor replaced)
    await S.click('.nav-item[data-page="heroes"]');
    await S.sleep(250);
    await S.click('.roster-card[data-hero-id]');
    await S.sleep(200);
    await S.setViewport({ width: 390, height: 844, mobile: true });
    await S.sleep(300);
    console.log('MOBILE', await S.eval(() => ({
      cw: document.documentElement.clientWidth, sw: document.documentElement.scrollWidth,
      arcana: Array.from(document.querySelectorAll('#page .sheet-card h3')).map(h => h.innerText)
    })));
    console.log('SHOT', await S.shot('arcana-06-mobile-sheet'));

    console.log('ERRORS', JSON.stringify(S.errors));
    console.log('CONSOLE', JSON.stringify(S.consoleErrors));
    if (S.errors.length || S.consoleErrors.length) throw new Error('browser errors detected');
    console.log('ARCANA FLOW OK');
  } catch (err) {
    console.error('ARCANA FLOW FAILED', err);
    console.error('ERRORS', JSON.stringify(S.errors));
    console.error('CONSOLE', JSON.stringify(S.consoleErrors));
    try { console.log('SHOT-ERR', await S.shot('arcana-error')); } catch (e) {}
    process.exitCode = 1;
  } finally {
    await S.close();
  }
})();
