'use strict';

// QA for this upgrade round:
//   1) GM desk visibility switches + hidden-by-default new items
//   2) invention builder + progress ledger in the hero editor and sheet
//   3) arcana manifestation reminder + voluntary dismissal in combat
//   4) key checks at a 390px mobile viewport
const { createSession } = require('./lib');

async function main() {
  const S = await createSession({ name: 'upgrade' });
  const log = (...args) => console.log(...args);
  const readState = () => S.eval(() => JSON.parse(localStorage.getItem('fu-adventure-toolbox-v1') || 'null'));
  const text = (sel) => S.eval((sel) => {
    const el = document.querySelector(sel);
    return el ? (el.innerText || '').replace(/\s+/g, ' ').trim() : null;
  }, sel);
  const forceRandom = (value) => S.eval((value) => {
    if (!window.__qaRandom) window.__qaRandom = Math.random;
    Math.random = () => value;
  }, value);

  async function waitText(sel, needle, timeout = 6000) {
    const start = Date.now();
    let last = '';
    while (Date.now() - start < timeout) {
      last = (await text(sel)) || '';
      if (last.includes(needle)) return last;
      await S.sleep(120);
    }
    throw new Error('Timed out waiting for ' + sel + ' to include ' + needle + '; last=' + last);
  }
  async function clickText(selector, needle) {
    const ok = await S.eval((selector, needle) => {
      const el = Array.from(document.querySelectorAll(selector)).find((n) => ((n.innerText || n.textContent || '') + '').includes(needle));
      if (!el || el.disabled) return false;
      el.click();
      return true;
    }, selector, needle);
    if (!ok) throw new Error('Could not click ' + selector + ' containing ' + needle);
    await S.sleep(220);
  }
  async function openCard(heroName) {
    await S.eval((name) => {
      const card = Array.from(document.querySelectorAll('.roster-card[data-hero-id]')).find((c) => ((c.querySelector('.roster-name') || {}).innerText || '').trim() === name);
      if (card) card.click();
    }, heroName);
    await S.sleep(250);
  }

  try {
    await S.navigate(S.url);
    await S.waitFor("document.querySelector('.hero-banner')");
    await S.sleep(200);

    // ---------------------------------------------------------------- campaign
    await S.click('.nav-item[data-page="campaign"]');
    await S.waitFor("document.querySelector('.campaign-grid')");
    const seedClock = await S.eval(() => {
      const c = window.FUApp.getState().campaigns[0];
      const clock = c.clocks[0];
      return { id: clock.id, name: clock.name, visible: clock.visible !== false };
    });
    log('SEED CLOCK', JSON.stringify(seedClock));
    if (seedClock.visible !== true) throw new Error('legacy seed clock should be visible');

    await S.click('.clock-card:first-child [data-action="campaign-item-visibility"]');
    await S.waitFor("window.FUApp.getState().campaigns[0].clocks[0].visible === false");
    await S.waitFor("document.querySelector('.clock-card:first-child').classList.contains('gm-hidden')");
    log('AFTER HIDE', JSON.stringify(await S.eval(() => ({
      pressed: document.querySelector('.clock-card:first-child [data-action="campaign-item-visibility"]').getAttribute('aria-pressed'),
      cls: document.querySelector('.clock-card:first-child').className,
      toast: (document.querySelector('#toast-root').innerText || '').replace(/\s+/g, ' ').trim()
    }))));
    if (!(await S.eval(() => (document.querySelector('#toast-root').innerText || '').includes('仅 GM 可见')))) throw new Error('hide toast missing');

    await S.reload();
    await S.waitFor("document.querySelector('.hero-banner')");
    await S.click('.nav-item[data-page="campaign"]');
    await S.waitFor("document.querySelector('.campaign-grid')");
    if (!(await S.eval(() => window.FUApp.getState().campaigns[0].clocks[0].visible === false))) throw new Error('hidden state did not survive reload');
    if (!(await S.eval(() => document.querySelector('.clock-card:first-child').classList.contains('gm-hidden')))) throw new Error('hidden card not marked after reload');

    // Reveal it again.
    await S.click('.clock-card:first-child [data-action="campaign-item-visibility"]');
    await S.waitFor("window.FUApp.getState().campaigns[0].clocks[0].visible === true");
    await S.waitFor("!document.querySelector('.clock-card:first-child').classList.contains('gm-hidden')");

    // A new item must default to hidden on the GM desk.
    await S.click('[data-action="campaign-item-new"][data-kind="clock"]');
    await S.waitFor("document.querySelector('#camp-item-visible')");
    const newDefault = await S.eval(() => ({
      visible: document.querySelector('#camp-item-visible').checked,
      title: (document.querySelector('.modal-title') || {}).innerText || ''
    }));
    log('NEW ITEM MODAL', JSON.stringify(newDefault));
    if (newDefault.visible !== false) throw new Error('new item visibility should default to off');
    await S.setValue('#camp-item-name', '升级测试：星港灯塔');
    await S.setValue('#camp-item-note', '只给 GM 看的隐藏备注');
    await S.click('[data-action="campaign-item-save"]');
    await S.waitFor("!document.querySelector('.modal-layer')");
    const newClock = await S.eval(() => {
      const c = window.FUApp.getState().campaigns[0];
      const clock = c.clocks[c.clocks.length - 1];
      return { id: clock.id, name: clock.name, visible: clock.visible, total: c.clocks.length };
    });
    log('NEW CLOCK SAVED', JSON.stringify(newClock));
    if (newClock.name !== '升级测试：星港灯塔' || newClock.visible !== false || newClock.total !== 4) throw new Error('new clock did not save as hidden');
    const newCardHidden = await S.eval(() => {
      const card = Array.from(document.querySelectorAll('.clock-card')).find((c) => (c.innerText || '').includes('升级测试：星港灯塔'));
      return card ? card.classList.contains('gm-hidden') : null;
    });
    if (newCardHidden !== true) throw new Error('new clock card is not marked as hidden');
    // Clean shot: clear transient toasts and scroll to the campaign board.
    await S.eval(() => {
      const t = document.querySelector('#toast-root'); if (t) t.innerHTML = '';
      const grid = document.querySelector('.campaign-grid');
      if (grid) window.scrollTo(0, Math.max(0, grid.getBoundingClientRect().top + window.scrollY - 16));
    });
    await S.sleep(180);
    log('SHOT', await S.shot('upgrade-01-campaign-visibility'));

    // Reveal the freshly created clock through its eye button.
    await S.eval(() => {
      const card = Array.from(document.querySelectorAll('.clock-card')).find((c) => (c.innerText || '').includes('升级测试：星港灯塔'));
      const btn = card && card.querySelector('[data-action="campaign-item-visibility"]');
      if (btn) btn.click();
    });
    await S.waitFor("window.FUApp.getState().campaigns[0].clocks[3].visible === true");
    await S.waitFor("!Array.from(document.querySelectorAll('.clock-card')).find((c) => (c.innerText || '').includes('升级测试：星港灯塔')).classList.contains('gm-hidden')");

    // ------------------------------------------------------- editor: arcana + invention
    await S.click('.nav-item[data-page="heroes"]');
    await S.waitFor("document.querySelector('.hero-layout')");
    await openCard('卡米拉');
    await S.click('.sheet-actions [data-action="edit-hero"]');
    await S.waitFor("document.querySelector('.editor-panel')");
    await S.sleep(250);
    await S.click('.modal-subbar .tab[data-tab="arcana"]');
    await S.waitFor("document.querySelector('#editor-arcana-pick')");

    // Add a canonical arcana and mark it as manifested.
    await S.setValue('#editor-arcana-pick', '熔炉奥灵', 'change');
    await S.click('[data-action="editor-add-arcana"]');
    await S.waitFor("document.querySelector('.arcana-editor')");
    await S.setValue('[data-change="editor-arcana-active"][data-arcana-index="0"]', true, 'change');
    await S.waitFor("document.querySelector('[data-change=\"editor-arcana-active\"][data-arcana-index=\"0\"]').checked");
    if (!(await S.eval(() => window.FUApp.getState().heroes.find((h) => h.name === '卡米拉')))) { /* draft not saved yet; no-op */ }

    // Add an invention and drive the builder with the rulebook tiers.
    await S.click('[data-action="editor-add-invention"]');
    await S.waitFor("document.querySelector('#editor-invention-name-0')");
    await S.setValue('#editor-invention-name-0', '测试造物：信标靴');
    await S.setValue('#editor-invention-build-power-0', 'medium', 'change');
    await S.setValue('#editor-invention-build-scope-0', 'self', 'change');
    await S.setValue('#editor-invention-build-durability-0', 'permanent', 'change');
    await S.setValue('[data-change="editor-invention-build-field"][data-invention-index="0"][data-build-field="flawed"]', true, 'change');
    await S.sleep(200);
    const preview = await text('#builder-preview-0');
    log('BUILDER PREVIEW', preview);
    if (!preview || !preview.includes('750 z') || !preview.includes('7 格')) throw new Error('builder preview did not show 750z / 7');
    await S.click('[data-action="editor-invention-apply-build"]');
    await S.sleep(250);
    const applied = await S.eval(() => ({
      cost: document.querySelector('#editor-invention-cost-0').value,
      required: document.querySelector('#editor-invention-required-0').value,
      power: document.querySelector('#editor-invention-power-0').value,
      scope: document.querySelector('#editor-invention-scope-0').value,
      durability: document.querySelector('#editor-invention-durability-0').value,
      flaw: document.querySelector('#editor-invention-flaw-0').value,
      preview: document.querySelector('#builder-preview-0').innerText.replace(/\s+/g, ' ').trim()
    }));
    log('BUILDER APPLIED', JSON.stringify(applied));
    if (applied.cost !== '750' || applied.required !== '7' || applied.power !== '中' || applied.scope !== '个体' || applied.durability !== '永久性') {
      throw new Error('builder values were not applied as expected');
    }
    await S.setValue('#editor-invention-flaw-0', '需要每轮结束时充能');
    await S.setValue('#editor-invention-effect-0', '测试用造物效果。');
    await S.setValue('#editor-invention-note-0', '规则书示例的变体。');

    // Ledger: 1 worker + 1 tinkerer + 2 helpers => +4/day.
    await S.setValue('#editor-invention-ledger-workers-0', '1');
    await S.setValue('#editor-invention-ledger-tinkerers-0', '1');
    await S.setValue('#editor-invention-ledger-helpers-0', '2');
    await S.sleep(150);
    const ledgerPreview = await text('#ledger-preview-0');
    log('LEDGER PREVIEW', ledgerPreview);
    if (!ledgerPreview || !ledgerPreview.includes('每日可推进 4 格')) throw new Error('ledger preview did not show +4/day');
    await S.setValue('#editor-invention-ledger-note-0', '全员赶工');
    await S.click('[data-action="editor-invention-ledger-add"]');
    await S.sleep(250);
    let ledgerState = await S.eval(() => ({
      progress: document.querySelector('#editor-invention-progress-0').value,
      rows: document.querySelectorAll('.ledger-row').length,
      preview: (document.querySelector('#ledger-preview-0').innerText || '').replace(/\s+/g, ' ').trim()
    }));
    log('AFTER LEDGER ADD', JSON.stringify(ledgerState));
    if (ledgerState.progress !== '4' || ledgerState.rows !== 1) throw new Error('ledger add did not raise progress to 4');
    // Removing the entry should roll progress back.
    await S.click('[data-action="editor-invention-ledger-remove"]');
    await S.sleep(250);
    ledgerState = await S.eval(() => ({ progress: document.querySelector('#editor-invention-progress-0').value, rows: document.querySelectorAll('.ledger-row').length }));
    log('AFTER LEDGER REMOVE', JSON.stringify(ledgerState));
    if (ledgerState.progress !== '0' || ledgerState.rows !== 0) throw new Error('ledger remove did not roll progress back');
    // Re-add so the saved sheet shows progress 4/7.
    await S.setValue('#editor-invention-ledger-note-0', '全员赶工');
    await S.click('[data-action="editor-invention-ledger-add"]');
    await S.sleep(250);

    // Scroll only the editor body (keep the modal header in place) for a readable screenshot.
    await S.eval(() => {
      const t = document.querySelector('#toast-root'); if (t) t.innerHTML = '';
      const body = document.querySelector('#editor-body');
      const el = document.querySelector('.invention-builder');
      if (body && el) body.scrollTop = el.getBoundingClientRect().top - body.getBoundingClientRect().top + body.scrollTop - 14;
    });
    await S.sleep(200);
    log('SHOT', await S.shot('upgrade-02-editor-builder'));
    await S.click('[data-action="editor-save"]');
    await S.waitFor("!document.querySelector('.editor-panel')");
    await S.sleep(350);

    const saved = await S.eval(() => {
      const h = window.FUApp.getState().heroes.find((x) => x.name === '卡米拉');
      const a = h.arcana[0];
      const inv = h.inventions[0];
      return {
        arcana: a && { name: a.name, active: a.active },
        inv: inv && { name: inv.name, cost: inv.cost, required: inv.required, progress: inv.progress, build: inv.build, ledger: inv.ledger },
        sheetArcana: (document.querySelector('.arcana-fold') || {}).innerText || '',
        sheetInvention: (document.querySelector('.invention-card') || {}).innerText || ''
      };
    });
    log('SAVED', JSON.stringify({ arcana: saved.arcana, inv: saved.inv ? { name: saved.inv.name, cost: saved.inv.cost, required: saved.inv.required, progress: saved.inv.progress } : null, sheetArcana: saved.sheetArcana.replace(/\s+/g, ' ').slice(0, 120) }));
    if (!saved.arcana || saved.arcana.name !== '熔炉奥灵' || saved.arcana.active !== true) throw new Error('arcana was not saved as manifested');
    if (!saved.inv || saved.inv.cost !== 750 || saved.inv.required !== 7 || saved.inv.progress !== 4) throw new Error('invention was not saved as expected');
    if (!saved.inv.build || saved.inv.build.power !== 'medium' || saved.inv.build.scope !== 'self' || saved.inv.build.durability !== 'permanent' || saved.inv.build.flawed !== true) throw new Error('invention build fields were not saved');
    if (!saved.inv.ledger || saved.inv.ledger.entries.length !== 1 || saved.inv.ledger.workers !== 1) throw new Error('invention ledger was not saved');
    if (!saved.sheetArcana.includes('显化中') || !saved.sheetArcana.includes('熔炉奥灵')) throw new Error('sheet arcana fold missing manifestation tag');
    if (!saved.sheetInvention.includes('750 z') || !saved.sheetInvention.includes('4 / 7 格')) throw new Error('sheet invention card missing price/progress');

    await S.eval(() => {
      const t = document.querySelector('#toast-root'); if (t) t.innerHTML = '';
      window.scrollTo(0, 0);
    });
    await S.sleep(200);
    log('SHOT', await S.shot('upgrade-03-sheet', { fullPage: true }));

    // Reload: saved arcana/invention must survive.
    await S.reload();
    await S.waitFor("document.querySelector('.hero-banner')");
    await S.click('.nav-item[data-page="heroes"]');
    await S.waitFor("document.querySelector('.hero-layout')");
    await openCard('卡米拉');
    const afterReload = await S.eval(() => ({
      arcana: (document.querySelector('.arcana-fold') || {}).innerText || '',
      inv: (document.querySelector('.invention-card') || {}).innerText || ''
    }));
    if (!afterReload.arcana.includes('显化中') || !afterReload.inv.includes('750 z')) throw new Error('arcana/invention did not survive reload');

    // -------------------------------------------------------------- combat
    await S.click('.nav-item[data-page="combat"]');
    await S.waitFor("document.querySelector('#foe-mob')");
    await S.click('[data-action="setup-load-preset"][data-preset-id="preset-forest"]');
    await S.sleep(250);
    await forceRandom(0.999);
    await S.click('[data-action="setup-roll-init"]');
    await S.sleep(350);
    const initText = await text('.init-result');
    log('INIT', initText);
    if (initText && !initText.includes('英雄方先手')) {
      // fall back to the explicit side toggle defensively
      await S.eval(() => { const btn = document.querySelector('[data-action="setup-first-side"][data-side="hero"]'); if (btn) btn.click(); });
      await S.sleep(200);
    }
    await S.click('[data-action="combat-start"]');
    await S.waitFor("document.querySelector('.turn-name')");
    const turnName = await text('.turn-name');
    log('TURN', turnName);
    if (turnName !== '卡米拉') throw new Error('expected combat to start with 卡米拉, got ' + turnName);
    await S.waitFor("document.querySelector('.turn-arcana')");
    const turnArcana = await text('.turn-arcana');
    log('TURN ARCANA', turnArcana);
    if (!turnArcana || !turnArcana.includes('显化中：熔炉奥灵') || !turnArcana.includes('40 MP')) throw new Error('turn arcana reminder missing or incomplete');
    await S.eval(() => { const t = document.querySelector('#toast-root'); if (t) t.innerHTML = ''; window.scrollTo(0, 0); });
    await S.sleep(180);
    log('SHOT', await S.shot('upgrade-04-combat-arcana'));
    await S.click('[data-action="combat-arcana-dismiss"]');
    await S.waitFor("document.querySelector('.confirm-panel')");
    await S.click('.confirm-panel [data-action="confirm-accept"]');
    await S.waitFor("!document.querySelector('.turn-arcana')");
    const dismissed = await S.eval(() => {
      const c = window.FUApp.getState().combat;
      const h = window.FUApp.getState().heroes.find((x) => x.name === '卡米拉');
      return {
        active: !!(h.arcana[0] && h.arcana[0].active),
        log: c.log.map((l) => l.text).filter((t) => t.includes('主动解除')).slice(0, 2)
      };
    });
    log('AFTER DISMISS', JSON.stringify(dismissed));
    if (dismissed.active !== false || !dismissed.log.length) throw new Error('arcana dismissal was not applied/logged');

    // --------------------------------------------------------- 390px mobile
    await S.setViewport({ width: 390, height: 844, mobile: true });
    await S.sleep(300);
    await S.click('.nav-item[data-page="campaign"]');
    await S.waitFor("document.querySelector('.campaign-grid')");
    const mobileCampaign = await S.eval(() => ({
      cw: document.documentElement.clientWidth,
      iw: window.innerWidth,
      sw: document.documentElement.scrollWidth,
      visButtons: document.querySelectorAll('[data-action="campaign-item-visibility"]').length
    }));
    log('MOBILE CAMPAIGN', JSON.stringify(mobileCampaign));
    if (mobileCampaign.iw !== 390 || mobileCampaign.sw > mobileCampaign.cw) throw new Error('campaign page overflows at 390px');
    await S.eval(() => {
      const t = document.querySelector('#toast-root'); if (t) t.innerHTML = '';
      const grid = document.querySelector('.campaign-grid');
      if (grid) window.scrollTo(0, Math.max(0, grid.getBoundingClientRect().top + window.scrollY - 12));
    });
    await S.sleep(180);
    log('SHOT', await S.shot('upgrade-05-campaign-mobile'));

    await S.click('.nav-item[data-page="heroes"]');
    await S.waitFor("document.querySelector('.hero-layout')");
    await openCard('卡米拉');
    await S.click('.sheet-actions [data-action="edit-hero"]');
    await S.waitFor("document.querySelector('.editor-panel')");
    await S.click('.modal-subbar .tab[data-tab="arcana"]');
    await S.waitFor("document.querySelector('#editor-invention-name-0')");
    const mobileEditor = await S.eval(() => ({
      cw: document.documentElement.clientWidth,
      iw: window.innerWidth,
      sw: document.documentElement.scrollWidth,
      panelW: Math.round(document.querySelector('.editor-panel').getBoundingClientRect().width),
      panelH: Math.round(document.querySelector('.editor-panel').getBoundingClientRect().height),
      tabsOverflow: (function () { const t = document.querySelector('.modal-subbar .tabs'); return t ? t.scrollWidth - t.clientWidth : 0; })()
    }));
    log('MOBILE EDITOR', JSON.stringify(mobileEditor));
    if (mobileEditor.iw !== 390 || mobileEditor.sw > mobileEditor.cw || mobileEditor.panelW !== 390) throw new Error('editor overflows at 390px');
    await S.eval(() => {
      const t = document.querySelector('#toast-root'); if (t) t.innerHTML = '';
      const body = document.querySelector('#editor-body');
      const el = document.querySelector('.invention-builder');
      if (body && el) body.scrollTop = el.getBoundingClientRect().top - body.getBoundingClientRect().top + body.scrollTop - 14;
    });
    await S.sleep(200);
    log('SHOT', await S.shot('upgrade-06-editor-mobile'));

    if (S.errors.length || S.consoleErrors.length) throw new Error('page errors: ' + JSON.stringify({ errors: S.errors, console: S.consoleErrors }));
    log('ALL UPGRADE ASSERTIONS PASSED');
  } finally {
    try { await S.close(); } catch (err) {}
  }
}

main().catch((err) => { console.error('FAIL:', err && err.stack || err); process.exit(1); });
