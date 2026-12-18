'use strict';
const fs = require('fs');
const path = require('path');
const { createSession } = require('./lib');

(async () => {
  const S = await createSession({ name: 'compdata' });
  const TMP = path.join(__dirname, 'tmp');
  fs.rmSync(TMP, { recursive: true, force: true });
  fs.mkdirSync(TMP, { recursive: true });
  const countText = () => S.eval(() => document.getElementById('compendium-count').textContent);
  const num = (s) => { const m = String(s).match(/\d+/); return m ? m[0] : '?'; };
  const acceptConfirm = async () => {
    await S.waitFor("document.querySelector('.confirm-panel')");
    await S.click('.confirm-panel [data-action="confirm-accept"]');
    await S.sleep(320);
  };
  const clickFilter = async (key, value) => {
    const ok = await S.eval((key, value) => {
      const el = document.querySelector('.compendium-filterbar [data-action="compendium-filter"][data-key="' + key + '"][data-value="' + value + '"]');
      if (!el) return false;
      el.click();
      return true;
    }, key, value);
    if (!ok) throw new Error('filter not found: ' + key + '=' + value);
    await S.sleep(250);
  };
  try {
    await S.navigate(S.url);
    await S.waitFor("document.querySelector('.hero-banner')");
    await S.click('.nav-item[data-page="compendium"]');
    await S.waitFor("document.querySelector('#compendium-count')");

    // ---- classes ----
    console.log('CLASSES INIT', await countText(), await S.eval(() => ({
      cards: document.querySelectorAll('#compendium-list .entry-card').length,
      more: !!document.querySelector('[data-action="compendium-more"]'),
      tabs: Array.from(document.querySelectorAll('.compendium-tabs .tab')).map(t => t.innerText.replace(/\n/g, ' '))
    })));
    await S.setValue('#compendium-search', '元素魔法', 'input');
    console.log('CLASS SEARCH', await countText(), await S.eval(() => ({
      cards: Array.from(document.querySelectorAll('#compendium-list .class-details .entry-name')).map(e => e.innerText),
      expanded: Array.from(document.querySelectorAll('#compendium-list .class-details')).map(d => d.open)
    })));
    await S.eval(() => document.querySelector('#compendium-list .class-details summary').click());
    await S.sleep(200);
    console.log('CLASS OPEN', await S.eval(() => ({
      open: document.querySelector('#compendium-list .class-details').open,
      skills: document.querySelectorAll('#compendium-list .class-details .skill-compendium-row').length
    })));
    await S.setValue('#compendium-search', '', 'input');
    await S.click('#compendium-list [data-action="compendium-more"]');
    await S.sleep(260);
    console.log('CLASSES MORE', await countText(), await S.eval(() => document.querySelectorAll('#compendium-list .entry-card').length));

    // ---- spells ----
    await S.click('.compendium-tabs .tab[data-tab="spells"]');
    await S.sleep(260);
    console.log('SPELLS INIT', await countText());
    await clickFilter('school', '元素师');
    console.log('SPELL FILTER 元素师', await countText(), await S.eval(() => ({
      cards: document.querySelectorAll('#compendium-list .entry-card').length,
      allElementalist: Array.from(document.querySelectorAll('#compendium-list .entry-card')).every(c => c.innerText.includes('元素师'))
    })));
    await S.setValue('#compendium-search', '巨岩', 'input');
    console.log('SPELL SEARCH 巨岩', await countText(), await S.eval(() => ({
      names: Array.from(document.querySelectorAll('#compendium-list .entry-name')).map(e => e.innerText),
      tags: Array.from(document.querySelectorAll('#compendium-list .entry-card .tag')).map(e => e.innerText)
    })));
    await S.setValue('#compendium-search', '', 'input');
    await clickFilter('school', 'all');
    console.log('SPELL ALL', await countText());
    while (await S.eval(() => !!document.querySelector('[data-action="compendium-more"]'))) {
      await S.click('#compendium-list [data-action="compendium-more"]');
      await S.sleep(240);
    }
    console.log('SPELLS ALL LOADED', await countText(), await S.eval(() => document.querySelectorAll('#compendium-list .entry-card').length));

    // ---- skills ----
    await S.click('.compendium-tabs .tab[data-tab="skills"]');
    await S.sleep(260);
    console.log('SKILLS HERO INIT', await countText());
    await clickFilter('kind', 'quirk');
    console.log('SKILLS QUIRKS', await countText(), await S.eval(() => ({
      cards: document.querySelectorAll('#compendium-list .entry-card').length,
      more: !!document.querySelector('[data-action="compendium-more"]')
    })));
    await clickFilter('kind', 'hero');
    await S.setValue('#compendium-search', '残暴降临', 'input');
    console.log('SKILL SEARCH 残暴降临', await countText(), await S.eval(() => {
      const c = document.querySelector('#compendium-list .entry-card');
      return { name: c.querySelector('.entry-name').innerText, sub: (c.querySelector('.entry-sub') || {}).innerText || '', text: c.innerText.replace(/\n/g, ' | ').slice(0, 130) };
    }));
    await S.setValue('#compendium-search', '', 'input');

    // ---- gear ----
    await S.click('.compendium-tabs .tab[data-tab="gear"]');
    await S.sleep(260);
    console.log('GEAR INIT', await countText());
    for (const g of [['weapon', '武器'], ['armor', '防具'], ['shield', '盾牌'], ['accessory', '饰品'], ['all', '全部']]) {
      await clickFilter('gearKind', g[0]);
      console.log('GEAR FILTER', g[0], await countText(), await S.eval(() => ({
        cards: document.querySelectorAll('#compendium-list .entry-card').length,
        more: !!document.querySelector('[data-action="compendium-more"]')
      })));
    }
    await S.setValue('#compendium-search', '刺剑', 'input');
    console.log('GEAR SEARCH 刺剑', await countText(), await S.eval(() => {
      const c = document.querySelector('#compendium-list .entry-card');
      return c ? c.innerText.replace(/\n/g, ' | ') : 'none';
    }));
    await S.setValue('#compendium-search', '', 'input');

    // ---- bestiary + mob modal ----
    await S.click('.compendium-tabs .tab[data-tab="bestiary"]');
    await S.sleep(280);
    console.log('BESTIARY INIT', await countText());
    await clickFilter('species', '野兽');
    console.log('BESTIARY BEAST', await countText(), await S.eval(() => ({
      cards: document.querySelectorAll('#compendium-list .entry-card').length,
      allBeast: Array.from(document.querySelectorAll('#compendium-list .entry-card')).every(c => c.innerText.includes('野兽'))
    })));
    await S.setValue('#compendium-search', '灰吼', 'input');
    console.log('BESTIARY SEARCH 灰吼', await countText(), await S.eval(() => ({
      cards: Array.from(document.querySelectorAll('#compendium-list .entry-card')).map(c => c.querySelector('.entry-name').innerText),
      stats: Array.from(document.querySelectorAll('#compendium-list .entry-card .mob-stat')).slice(0, 5).map(e => e.innerText.replace(/\n/g, ' '))
    })));
    await S.click('#compendium-list [data-action="open-mob"]');
    await S.waitFor("document.querySelector('.modal-panel .mob-detail-grid')");
    console.log('MOB MODAL', await S.eval(() => ({
      title: document.querySelector('.modal-title').innerText,
      sub: document.querySelector('.modal-sub').innerText,
      stats: Array.from(document.querySelectorAll('.modal-panel .mob-detail-grid .stat-pair')).map(e => e.innerText.replace(/\n/g, '=')),
      sections: Array.from(document.querySelectorAll('.modal-panel .mob-section h4')).map(e => e.innerText.trim()),
      attackRows: document.querySelectorAll('.modal-panel .mob-action').length,
      actionText: (document.querySelector('.modal-panel .mob-action') || {}).innerText ? document.querySelector('.modal-panel .mob-action').innerText.replace(/\n/g, ' | ') : ''
    })));
    console.log('SHOT', await S.shot('compendium-mob-modal.png'));
    await S.click('.modal-panel [data-action="mob-to-setup"]');
    await S.sleep(400);
    console.log('MOB TO SETUP', await S.eval(() => ({
      page: document.querySelector('.nav-item.active') ? document.querySelector('.nav-item.active').dataset.page : '?',
      title: document.querySelector('#page .page-title') ? document.querySelector('#page .page-title').innerText : '',
      selectedPreset: (document.querySelector('.preset-card .btn') || {}).innerText || '',
      enemies: Array.from(document.querySelectorAll('.enemy-row')).map(e => e.innerText.replace(/\n/g, ' | '))
    })));
    console.log('SHOT', await S.shot('combat-setup-after-mob.png', { fullPage: true }));

    // ---- arcana ----
    await S.click('.nav-item[data-page="compendium"]');
    await S.waitFor("document.querySelector('.compendium-tabs')");
    await S.click('.compendium-tabs .tab[data-tab="arcana"]');
    await S.sleep(260);
    console.log('ARCANA INIT', await countText());
    await S.setValue('#compendium-search', '熔炉', 'input');
    console.log('ARCANA SEARCH 熔炉', await countText(), await S.eval(() => {
      const c = document.querySelector('#compendium-list .entry-card');
      return { name: c.querySelector('.entry-name').innerText, text: c.innerText.replace(/\n/g, ' | ').slice(0, 160) };
    }));

    // ---- rules ----
    await S.click('.compendium-tabs .tab[data-tab="rules"]');
    await S.sleep(300);
    console.log('RULES', await countText(), await S.eval(() => ({
      quickCards: document.querySelectorAll('.quick-rule-card').length,
      statusDefs: document.querySelectorAll('.status-def').length,
      statusNames: Array.from(document.querySelectorAll('.status-def-name')).map(e => e.innerText),
      searchVisible: !!document.querySelector('#compendium-search')
    })));
    console.log('SHOT', await S.shot('compendium-rules-detail.png', { fullPage: true }));

    // ---- data page: export ----
    await S.click('.nav-item[data-page="data"]');
    await S.waitFor("document.querySelector('.data-grid')");
    console.log('DATA INIT', await S.eval(() => ({
      tiles: Array.from(document.querySelectorAll('.info-tile')).map(e => e.innerText.replace(/\n/g, ' | ')),
      saved: (document.querySelector('.info-tile:nth-child(4) .info-sub') || {}).innerText || '',
      storageKey: (document.querySelector('.storage-key') || {}).innerText || '',
      hasFileInput: !!document.querySelector('#import-file')
    })));

    let downloadMode = '';
    try {
      await S.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: TMP, eventsEnabled: true });
      downloadMode = 'Browser';
    } catch (err) {
      try {
        await S.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: TMP });
        downloadMode = 'Page';
      } catch (err2) {
        downloadMode = 'none: ' + err.message;
      }
    }
    console.log('DOWNLOAD MODE', downloadMode);
    await S.click('[data-action="export-data"]');
    let exported = null;
    for (let i = 0; i < 40; i++) {
      await S.sleep(150);
      const files = fs.readdirSync(TMP).filter(f => /^fu-toolbox-backup-\d{8}-\d{4}\.json$/.test(f));
      if (files.length) { exported = path.join(TMP, files[0]); break; }
    }
    console.log('EXPORTED FILE', exported);
    if (exported) {
      const payload = JSON.parse(fs.readFileSync(exported, 'utf8'));
      console.log('EXPORT PAYLOAD', {
        app: payload.app, format: payload.format, version: payload.version,
        heroes: payload.state.heroes.length, campaigns: payload.state.campaigns.length,
        firstHero: payload.state.heroes[0].name, firstCampaign: payload.state.campaigns[0].name
      });
      // prepare a modified valid import
      payload.state.heroes[0].name = '导入测试英雄';
      payload.state.campaigns[0].name = '导入测试战役';
      const okFile = path.join(TMP, 'import-ok.json');
      fs.writeFileSync(okFile, JSON.stringify(payload, null, 2));
      const badFile = path.join(TMP, 'import-bad.json');
      fs.writeFileSync(badFile, '{ this is not valid json');

      // invalid import
      let setErr = null;
      try { await S.setFiles('#import-file', [badFile]); } catch (err) { setErr = String(err); }
      await S.sleep(500);
      console.log('BAD IMPORT', await S.eval(() => ({
        toast: Array.from(document.querySelectorAll('.toast')).map(e => e.innerText),
        buttons: !!document.querySelector('.confirm-panel'),
        title: (document.querySelector('#page .page-title') || {}).innerText || ''
      })), setErr ? 'SET-FILES-ERROR ' + setErr : '');

      // valid import
      try { await S.setFiles('#import-file', [okFile]); } catch (err) { console.log('SET FILES ERR', String(err)); }
      await S.waitFor("document.querySelector('.confirm-panel')");
      console.log('IMPORT CONFIRM', await S.eval(() => document.querySelector('.confirm-panel').innerText.replace(/\n/g, ' | ')));
      await S.click('.confirm-panel [data-action="confirm-accept"]');
      await S.sleep(450);
      console.log('AFTER IMPORT', await S.eval(() => ({
        heroNames: Array.from(document.querySelectorAll('.hero-mini-name')).map(e => e.innerText),
        campaign: (document.querySelector('.campaign-pill-name') || {}).innerText || '',
        toast: Array.from(document.querySelectorAll('.toast')).map(e => e.innerText).pop() || '',
        storedHero: JSON.parse(localStorage.getItem('fu-adventure-toolbox-v1')).heroes[0].name,
        storedCampaign: JSON.parse(localStorage.getItem('fu-adventure-toolbox-v1')).campaigns[0].name
      })));

      // reset
      await S.click('.nav-item[data-page="data"]');
      await S.waitFor("document.querySelector('.data-grid')");
      await S.click('[data-action="data-reset"]');
      await acceptConfirm();
      console.log('AFTER RESET', await S.eval(() => ({
        storedHeroes: JSON.parse(localStorage.getItem('fu-adventure-toolbox-v1')).heroes.map(h => h.name),
        storedCampaign: JSON.parse(localStorage.getItem('fu-adventure-toolbox-v1')).campaigns.map(c => c.name),
        toast: Array.from(document.querySelectorAll('.toast')).map(e => e.innerText).pop() || '',
        page: document.querySelector('.nav-item.active') ? document.querySelector('.nav-item.active').dataset.page : '?'
      })));
      await S.reload();
      await S.waitFor("document.querySelector('.hero-banner')");
      await S.click('.nav-item[data-page="data"]');
      await S.waitFor("document.querySelector('.data-grid')");
      console.log('AFTER RESET RELOAD', await S.eval(() => ({
        page: document.querySelector('.nav-item.active') ? document.querySelector('.nav-item.active').dataset.page : '?',
        tiles: Array.from(document.querySelectorAll('.info-tile')).slice(0, 3).map(e => e.innerText.replace(/\n/g, ' '))
      })));
    } else {
      console.log('EXPORT FILE NOT FOUND; files:', fs.readdirSync(TMP));
    }
    console.log('SHOT', await S.shot('data-flow-final.png', { fullPage: true }));
    console.log('ERRORS', JSON.stringify(S.errors));
    console.log('CONSOLE', JSON.stringify(S.consoleErrors));
    if (S.errors.length || S.consoleErrors.length) process.exitCode = 1;
  } catch (err) {
    console.error('COMPENDIUM/DATA FLOW FAILED', err);
    console.error('ERRORS', JSON.stringify(S.errors, null, 2));
    try { console.log('SHOT-ERR', await S.shot('compdata-flow-error.png', { fullPage: true })); } catch (e) {}
    process.exitCode = 1;
  } finally {
    await S.close();
  }
})();
