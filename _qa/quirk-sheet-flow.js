'use strict';

/*
 * 角色卡奇能 / 造物小工具端到端：
 *   角色卡按钮（+ 添加奇能 / 设计奇能 / + 添加造物）→ 编辑器对应页签与空白造物；
 *   设计工坊保存自创奇能 → 角色卡可加入并显示原文 → 编辑器奇能库可勾选；
 *   导出 / 导入携带自创奇能定义；删除清理；重载后仍在；手机布局无溢出。
 */
const path = require('path');
const fs = require('fs');
const { createSession, sleep } = require('./lib');

const SHOTS = path.join(__dirname, 'shots');
if (!fs.existsSync(SHOTS)) fs.mkdirSync(SHOTS, { recursive: true });

function assert(cond, msg, extra) {
  if (!cond) throw new Error('ASSERT: ' + msg + (extra !== undefined ? (' — ' + JSON.stringify(extra)) : ''));
}

async function main() {
  const s = await createSession({ name: 'quirk-sheet', viewport: { width: 1360, height: 900, mobile: false } });
  const shot = async (name, fullPage) => {
    const file = await s.shot(name, fullPage ? { fullPage: true } : {});
    console.log('   shot ' + path.basename(file) + (fullPage ? ' (full page)' : ''));
  };
  const state = () => s.eval(() => window.FUApp.getState());
  const sheetText = () => s.eval(() => (document.querySelector('#page') || {}).innerText || '');

  try {
    await s.navigate(s.url);
    await s.waitFor('window.FUApp && document.querySelector(".nav-item")');
    assert(s.errors.length === 0, 'boot page errors', s.errors);

    /* ---------------- 1. 建一张英雄卡 ---------------- */
    await s.click('button.nav-item[data-page="heroes"]');
    await sleep(200);
    await s.click('[data-action="new-hero"]');
    await s.waitFor('!!document.querySelector(".template-card")');
    await s.click('.template-card[data-template-id="tpl-ranger"]');
    await s.waitFor('!!document.querySelector("#editor-name")');
    await s.setValue('#editor-name', 'QA 巡林客', 'input');
    await s.click('[data-action="editor-save"]');
    await s.waitFor('!!document.querySelector(".sheet-head")');
    const heroId = await s.eval(() => {
      const hs = window.FUApp.getState().heroes;
      return (hs[hs.length - 1] || {}).id || '';
    });
    assert(heroId, 'hero created');
    console.log('ok - hero card created');

    /* ---------------- 2. 角色卡上出现三个小工具按钮 ---------------- */
    const sheet = await s.eval(() => {
      const cards = [...document.querySelectorAll('.sheet-card')];
      const byTitle = (t) => cards.find(c => { const h = c.querySelector('h3'); return h && h.textContent.trim() === t; });
      const inv = byTitle('造物');
      const sk = byTitle('英雄技能与奇能');
      return {
        addQuirk: !!document.querySelector('[data-action="sheet-add-quirk"]'),
        designQuirk: !!document.querySelector('[data-action="sheet-design-quirk"]'),
        addInv: !!document.querySelector('[data-action="sheet-add-invention"]'),
        invBtnInCard: !!(inv && inv.querySelector('[data-action="sheet-add-invention"]')),
        quirkBtnInCard: !!(sk && sk.querySelector('[data-action="sheet-add-quirk"]')),
        designBtnInCard: !!(sk && sk.querySelector('[data-action="sheet-design-quirk"]'))
      };
    });
    assert(sheet.addQuirk && sheet.quirkBtnInCard, 'quirk add button in the quirk card', sheet);
    assert(sheet.designQuirk && sheet.designBtnInCard, 'design quirk button in the quirk card', sheet);
    assert(sheet.addInv && sheet.invBtnInCard, 'add invention button in the invention card', sheet);
    await shot('quirk-sheet-tools.png', true);
    console.log('ok - sheet cards carry add/design tools');

    /* ---------------- 3. + 添加造物 → 编辑器造物页签 + 空白造物 ---------------- */
    await s.click('[data-action="sheet-add-invention"]');
    await s.waitFor('!!document.querySelector(".invention-editor")');
    const invEd = await s.eval(() => ({
      tab: (document.querySelector('.modal-subbar .tab.active') || {}).innerText.replace(/\s+/g, ' ').trim(),
      count: document.querySelectorAll('.invention-editor').length,
      focus: document.activeElement ? document.activeElement.id : ''
    }));
    assert(invEd.tab.indexOf('阿尔卡纳') >= 0, 'invention button opens arcana tab', invEd);
    assert(invEd.count === 1, 'a blank invention row was added', invEd);
    await s.setValue('#editor-invention-name-0', 'QA 滑翔翼', 'input');
    await sleep(200);
    await s.click('[data-action="editor-save"]');
    await s.waitFor('!!document.querySelector(".sheet-head")');
    const afterInv = await sheetText();
    assert(afterInv.indexOf('QA 滑翔翼') >= 0 && afterInv.indexOf('造物') >= 0, 'saved invention appears on the sheet', afterInv.slice(0, 80));
    await shot('quirk-sheet-invention.png', true);
    console.log('ok - add invention opens a blank invention row and saves back to the sheet');

    /* ---------------- 4. + 添加奇能 → 编辑器奇能库 ---------------- */
    await s.click('[data-action="sheet-add-quirk"]');
    await s.waitFor('!!document.querySelector("[data-action=\'editor-skill-kind\'][data-kind=\'quirk\']")');
    const ed = await s.eval(() => ({
      tab: (document.querySelector('.modal-subbar .tab.active') || {}).innerText.replace(/\s+/g, ' ').trim(),
      kind: !!document.querySelector('[data-action="editor-skill-kind"][data-kind="quirk"].active'),
      picker: !!document.querySelector('#editor-pick-list-quirk'),
      count: document.querySelectorAll('#editor-pick-list-quirk .pick-item').length
    }));
    assert(ed.tab.indexOf('技能') >= 0 && ed.kind && ed.picker, 'quirk button opens skills tab on quirk picker', ed);
    assert(ed.count === 46, 'picker lists the 46 official quirks for now', ed.count);
    await s.click('.modal-close');
    await sleep(250);
    const modalClosed = await s.eval(() => !document.querySelector('.modal'));
    assert(modalClosed, 'editor closes without dirty confirm', modalClosed);
    console.log('ok - add quirk opens the editor on the quirk picker');

    /* ---------------- 5. 设计奇能 → 设计工坊草稿，保存为自创奇能 ---------------- */
    await s.click('[data-action="sheet-design-quirk"]');
    await s.waitFor('!!document.querySelector("#design-quirk-name")');
    const designOpen = await s.eval(() => ({
      activeTab: (document.querySelector('.design-tabs .tab.active') || {}).innerText.replace(/\s+/g, ' ').trim(),
      hasForm: !!document.querySelector('#design-quirk-name')
    }));
    assert(designOpen.activeTab.indexOf('奇能') >= 0 && designOpen.hasForm, 'design-quirk button lands on the quirk tab', designOpen);
    await s.setValue('#design-quirk-name', 'QA 雨中守桥人');
    await s.setValue('#design-quirk-concept', '你在雨里守着一座桥，听桥下的低语。');
    await s.setValue('#design-quirk-questions', '桥为何而守？\n雨停之后你去哪？');
    await s.setValue('#design-quirk-mechanic', '每场游戏限一次，你可以在雨中重掷一次检定。');
    await s.setValue('#design-quirk-cost', '每次重掷后，GM 可以给你 1 点物语点。');
    await s.setValue('#design-quirk-ending', '当低语得到回答时，你可以失去这项奇能，换一个英雄技能。');
    await sleep(200);
    await s.click('[data-action="design-quirk-save"]');
    await sleep(350);
    const saved = await s.eval(() => ({
      custom: window.FUApp.getState().customQuirks.map(q => q.name),
      list: [...document.querySelectorAll('.design-saved-item .design-saved-name')].map(el => el.textContent),
      toast: (document.querySelector('.toast') || {}).innerText || '',
      saveLabel: (document.querySelector('[data-action="design-quirk-save"]') || {}).innerText || ''
    }));
    assert(saved.custom.length === 1 && saved.custom[0] === 'QA 雨中守桥人', 'custom quirk saved into state', saved);
    assert(saved.list.length === 1 && saved.list[0] === 'QA 雨中守桥人', 'saved list shows the custom quirk', saved.list);
    await shot('quirk-sheet-design.png', true);
    console.log('ok - quirk draft saves as a custom quirk');

    /* ---------------- 6. 同名冲突提示 ---------------- */
    await s.setValue('#design-quirk-name', '堕落天使');
    await s.click('[data-action="design-quirk-save"]');
    await sleep(250);
    const conflict = await s.eval(() => ({
      custom: window.FUApp.getState().customQuirks.map(q => q.name),
      toast: [...document.querySelectorAll('.toast')].map(t => t.innerText).join(' | ')
    }));
    assert(conflict.custom.length === 1 && conflict.custom[0] === 'QA 雨中守桥人', 'official-name conflict does not save', conflict);
    assert(conflict.toast.indexOf('同名') >= 0, 'conflict toast shown', conflict.toast);
    await s.click('[data-action="design-quirk-edit"]');
    await sleep(250);
    assert((await s.eval(() => document.querySelector('#design-quirk-name').value)) === 'QA 雨中守桥人', 'editing restores the saved quirk');
    console.log('ok - name conflict warns and the saved entry can be edited back');

    /* ---------------- 7. 加入当前角色卡 → 角色卡显示原文 ---------------- */
    await s.click('[data-action="design-quirk-to-hero"]');
    await sleep(350);
    const afterToHero = await s.eval((hid) => {
      const h = window.FUApp.getState().heroes.filter(x => x.id === hid)[0];
      return {
        quirks: h ? h.quirks : [],
        toasts: [...document.querySelectorAll('.toast')].map(t => t.innerText),
        custom: window.FUApp.getState().customQuirks.map(q => q.id + '|' + q.name)
      };
    }, heroId);
    assert(afterToHero.quirks.indexOf('QA 雨中守桥人') >= 0, 'quirk added to the current hero', afterToHero);
    await s.click('button.nav-item[data-page="heroes"]');
    await sleep(300);
    const sheetWithQuirk = await sheetText();
    assert(sheetWithQuirk.indexOf('QA 雨中守桥人') >= 0, 'sheet card lists the custom quirk name');
    await s.eval(() => {
      const d = [...document.querySelectorAll('details.fold')].find(x => (x.textContent || '').indexOf('QA 雨中守桥人') >= 0);
      if (d) d.open = true;
    });
    await sleep(150);
    const quirkText = await sheetText();
    assert(quirkText.indexOf('桥为何而守') >= 0 && quirkText.indexOf('引导问题') >= 0, 'sheet card shows the quirk full text');
    await shot('quirk-sheet-custom.png', true);
    console.log('ok - saved custom quirk joins the hero card and renders its full text');

    /* ---------------- 8. 编辑器奇能库出现自创条目且已勾选 ---------------- */
    await s.click('[data-action="sheet-add-quirk"]');
    await s.waitFor('!!document.querySelector("#editor-pick-list-quirk")');
    const picked = await s.eval(() => {
      const box = document.querySelector('[data-change="editor-toggle-quirk"][data-name="QA 雨中守桥人"]');
      const item = box ? box.closest('.pick-item') : null;
      return {
        tab: (document.querySelector('.modal-subbar .tab.active') || {}).innerText.replace(/\s+/g, ' ').trim(),
        exists: !!box,
        checked: box ? box.checked : false,
        meta: item ? item.innerText.replace(/\s+/g, ' ').slice(0, 120) : '',
        selected: [...document.querySelectorAll('.selected-quirk')].map(el => el.innerText.replace(/\s+/g, ' ')).join(' | ')
      };
    });
    assert(picked.exists && picked.checked, 'editor picker lists the custom quirk and it is checked', picked);
    assert(picked.meta.indexOf('自创') >= 0, 'custom quirk source marker shown in the picker', picked.meta);
    await shot('quirk-sheet-editor.png', false);
    await s.click('.modal-close');
    await sleep(250);
    console.log('ok - editor quirk library lists and checks the custom quirk');

    /* ---------------- 9. 重载后仍在 ---------------- */
    await s.reload();
    await s.waitFor('window.FUApp && document.querySelector(".nav-item")');
    await s.click('button.nav-item[data-page="heroes"]');
    await sleep(300);
    await s.click('[data-action="select-hero"][data-hero-id="' + heroId + '"]');
    await sleep(300);
    await s.waitFor('!!document.querySelector(".sheet-head")');
    const persisted = await s.eval((hid) => ({
      custom: window.FUApp.getState().customQuirks.map(q => q.name),
      quirks: (window.FUApp.getState().heroes.filter(h => h.id === hid)[0] || { quirks: [] }).quirks,
      text: (document.querySelector('#page') || {}).innerText || ''
    }), heroId);
    assert(persisted.custom.indexOf('QA 雨中守桥人') >= 0 && persisted.quirks.indexOf('QA 雨中守桥人') >= 0, 'custom quirk + hero link persist across reload', persisted.custom);
    assert(persisted.text.indexOf('QA 雨中守桥人') >= 0, 'sheet still shows the custom quirk after reload');
    console.log('ok - custom quirk persists across reload');

    /* ---------------- 10. 导出角色文件附带自创奇能定义 ---------------- */
    const exportCheck = await s.eval((hid) => {
      const FU = window.FUApp.getFU();
      const hero = window.FUApp.getState().heroes.filter(h => h.id === hid)[0];
      const file = FU.exportHero(hero, window.FUApp.getState().customQuirks);
      const back = FU.importHero(JSON.stringify(file));
      return {
        hasDefs: Array.isArray(file.customQuirks) && file.customQuirks.length === 1,
        defName: file.customQuirks && file.customQuirks[0] ? file.customQuirks[0].name : '',
        sameName: back.ok && back.hero.quirks.indexOf('QA 雨中守桥人') >= 0,
        backDefs: (back.customQuirks || []).length
      };
    }, heroId);
    assert(exportCheck.hasDefs && exportCheck.defName === 'QA 雨中守桥人', 'exported hero file carries the custom quirk definition', exportCheck);
    assert(exportCheck.sameName && exportCheck.backDefs === 1, 'importing the file restores the quirk + definition', exportCheck);
    console.log('ok - hero export/import carries the custom quirk definition');

    /* ---------------- 11. 手机布局 ---------------- */
    await s.setViewport({ width: 390, height: 844, mobile: true });
    await sleep(350);
    const mob = await s.eval(() => ({
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      tools: !!document.querySelector('[data-action="sheet-add-quirk"]'),
      inv: !!document.querySelector('[data-action="sheet-add-invention"]')
    }));
    assert(mob.overflow <= 1 && mob.tools && mob.inv, 'mobile sheet has the tools and no horizontal overflow', mob);
    await shot('quirk-sheet-mobile.png', true);
    await s.setViewport({ width: 1360, height: 900, mobile: false });
    await sleep(250);
    console.log('ok - mobile layout (tools visible, no overflow)');

    /* ---------------- 12. 删除自创奇能并清理角色卡 ---------------- */
    await s.click('button.nav-item[data-page="design"]');
    await s.waitFor('!!document.querySelector(".design-tabs")');
    await s.click('[data-action="design-tab"][data-tab="quirk"]');
    await sleep(200);
    await s.click('[data-action="design-quirk-delete"]');
    await s.waitFor('!!document.querySelector(".confirm-panel")');
    const confirmText = await s.eval(() => (document.querySelector('.confirm-panel') || {}).innerText || '');
    assert(confirmText.indexOf('QA 雨中守桥人') >= 0 && confirmText.indexOf('1 张角色卡') >= 0, 'delete confirm mentions the usage count', confirmText.slice(0, 160));
    await s.click('[data-action="confirm-accept"]');
    await sleep(350);
    const afterDelete = await s.eval((hid) => ({
      custom: window.FUApp.getState().customQuirks.map(q => q.name),
      quirks: (window.FUApp.getState().heroes.filter(h => h.id === hid)[0] || { quirks: [] }).quirks,
      list: [...document.querySelectorAll('.design-saved-item')].length,
      modal: !!document.querySelector('.confirm-panel')
    }), heroId);
    assert(afterDelete.custom.length === 0 && afterDelete.quirks.indexOf('QA 雨中守桥人') < 0, 'delete removes the definition and the hero link', afterDelete);
    assert(afterDelete.list === 0 && !afterDelete.modal, 'saved list empties and the confirm modal closes', afterDelete);
    await s.click('button.nav-item[data-page="heroes"]');
    await sleep(300);
    const sheetAfterDelete = await sheetText();
    assert(sheetAfterDelete.indexOf('QA 雨中守桥人') < 0, 'sheet no longer shows the deleted quirk');
    console.log('ok - delete removes the custom quirk and cleans hero cards');

    /* ---------------- 13. 无报错 ---------------- */
    assert(s.errors.length === 0, 'page errors', s.errors);
    assert(s.consoleErrors.length === 0, 'console errors', s.consoleErrors);
    console.log('\nQUIRK SHEET FLOW OK');
  } finally {
    try { await s.close(); } catch (e) {}
  }
}

main().catch((err) => {
  console.error('\nQUIRK SHEET FLOW FAILED');
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
