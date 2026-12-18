'use strict';
/* 装备流程：稀有/自制装备、设计工坊、饰品、角色库、单角色导入导出 */
const fs = require('fs');
const path = require('path');
const { createSession } = require('./lib');
const data = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data.json'), 'utf8'));
const { buildFU } = require('../core.js');
const FUnode = buildFU(data);

let pass = 0;
let fail = 0;
function check(label, ok, extra) {
  if (ok) { pass += 1; console.log('PASS', label); }
  else { fail += 1; console.log('FAIL', label, extra === undefined ? '' : JSON.stringify(extra)); }
}

(async () => {
  const S = await createSession({ name: 'gear' });
  const tmpImport = path.join(__dirname, 'tmp-hero-import.json');
  try {
    await S.navigate(S.url);
    await S.waitFor("document.querySelector('#page .hero-banner')");
    await S.click('.nav-item[data-page="heroes"]');
    await S.sleep(250);

    // ---- 1. 从游侠模板打开编辑器，装备稀有防具与饰品 ----
    await S.click('#page .head-actions [data-action="new-hero"]');
    await S.waitFor("document.querySelector('.template-card')");
    await S.click('.template-card[data-template-id="tpl-ranger"]');
    await S.waitFor("document.querySelector('.editor-panel')");
    await S.click('.modal-subbar .tab[data-tab="gear"]');
    await S.sleep(250);
    console.log('SHOT', await S.shot('gear-01-editor-gear'));

    const opts = await S.eval(() => ({
      armor: Array.from(document.querySelectorAll('#editor-armor option')).map(o => o.value),
      accessory: Array.from(document.querySelectorAll('#editor-accessory option')).map(o => o.value),
      weapons: document.querySelectorAll('#editor-weapon0 option').length,
      weaponGroups: (function () {
        var g = {};
        document.querySelectorAll('#editor-weapon0 optgroup').forEach(function (og) {
          g[og.label] = Array.prototype.map.call(og.querySelectorAll('option'), function (o) { return o.value; });
        });
        return g;
      })(),
      weaponValues: Array.prototype.map.call(document.querySelectorAll('#editor-weapon0 option'), function (o) { return o.value; }),
      hasWorkshop: !!document.querySelector('[data-action="workshop-open"]'),
      hasCustomHead: !!document.querySelector('.custom-head')
    }));
    check('防具下拉含稀有防具 暗影服', opts.armor.indexOf('暗影服') >= 0);
    check('饰品下拉含 29 件稀有饰品 + 未佩戴', opts.accessory.indexOf('探索者腰带') >= 0 && opts.accessory[0] === '');
    check('武器下拉分组：临时武器单独成组，稀有装备组里只有稀有武器，徒手打击不出现',
      (opts.weaponGroups['临时武器'] || []).indexOf('临时武器(近战)') >= 0 &&
      (opts.weaponGroups['临时武器'] || []).indexOf('临时武器(远程)') >= 0 &&
      !(opts.weaponGroups['稀有装备'] || []).some(function (n) { return n === '徒手打击' || n.indexOf('临时武器') === 0; }) &&
      !(opts.weaponGroups['基础装备'] || []).some(function (n) { return n.indexOf('临时武器') === 0 || n === '徒手打击'; }) &&
      opts.weaponValues.indexOf('徒手打击') < 0, opts.weaponGroups);
    check('装备页有设计工坊入口与自制装备区', opts.hasWorkshop && opts.hasCustomHead);

    await S.setValue('#editor-armor', '暗影服', 'change');
    await S.setValue('#editor-accessory', '探索者腰带', 'change');
    await S.sleep(200);
    const preview1 = await S.eval(() => document.querySelector('#editor-preview').innerText.replace(/\s+/g, ' '));
    check('编辑器预览显示先攻加成后的数值', /先攻/.test(preview1), preview1);
    console.log('SHOT', await S.shot('gear-02-rare-equipped'));

    // ---- 2. 设计工坊：用短弓 + 多重 设计一件自制武器 ----
    await S.click('[data-action="workshop-open"]');
    await S.waitFor("document.querySelector('#workshop-card')");
    await S.setValue('#workshop-base', '短弓', 'change');
    await S.sleep(250);
    await S.setValue('#workshop-name', 'QA 风语弓', 'input');
    await S.setValue('#workshop-trait', 'multi', 'change');
    await S.sleep(250);
    const preview = await S.eval(() => document.querySelector('#workshop-preview').innerText.replace(/\s+/g, ' '));
    check('工坊预览名字与价格（短弓 200 + 多重 1000）', preview.indexOf('QA 风语弓') >= 0 && preview.indexOf('1200 z') >= 0, preview);
    console.log('SHOT', await S.shot('gear-03-workshop'));

    await S.click('[data-action="workshop-save"][data-equip="1"]');
    await S.sleep(350);
    const afterWorkshop = await S.eval(() => ({
      custom: document.querySelector('.custom-item-row') ? document.querySelector('.custom-item-row').innerText.replace(/\s+/g, ' ') : '',
      main: document.querySelector('#editor-weapon0') ? document.querySelector('#editor-weapon0').value : '',
      preview: document.querySelector('#editor-preview').innerText.replace(/\s+/g, ' ')
    }));
    check('工坊保存后自制装备出现在列表', afterWorkshop.custom.indexOf('QA 风语弓') >= 0 && afterWorkshop.custom.indexOf('多重') >= 0, afterWorkshop);
    check('工坊保存并装备后主手是自制武器', afterWorkshop.main === 'QA 风语弓', afterWorkshop.main);
    console.log('SHOT', await S.shot('gear-04-custom-equipped'));

    // ---- 3. 保存英雄，检查派生与预算（稀有/自制不计入预算） ----
    await S.click('[data-action="editor-save"]');
    await S.waitFor("!document.querySelector('.editor-panel')");
    await S.sleep(350);
    const heroState = await S.eval(() => {
      const st = window.FUApp.getState();
      const FU = window.FUApp.getFU();
      const h = st.heroes.filter(x => x.name === '游侠')[0];
      if (!h) return null;
      const d = FU.deriveHero(FU.normalizeHero(h));
      return {
        count: st.heroes.length, id: h.id,
        gear: h.gear,
        spent: d.spent, budget: d.budget, wallet: d.wallet,
        init: d.init, pdef: d.pdef, mdef: d.mdef,
        accessoryName: d.accessoryName,
        weaponNames: d.weapons.map(w => w.name),
        weaponTraits: d.weapons.map(w => w.traits),
        customCount: d.customItems.length,
        itemFx: d.itemFx
      };
    });
    check('英雄保存成功', !!heroState && heroState.count === 4, heroState && heroState.count);
    check('装备栏含稀有防具、饰品与自制武器', !!heroState && heroState.gear.armor === '暗影服' &&
      heroState.gear.accessory === '探索者腰带' && heroState.weaponNames[0] === 'QA 风语弓', heroState && heroState.gear);
    check('预算只计基础装备（盾牌 100）', !!heroState && heroState.spent === 100, heroState && heroState.spent);
    check('钱包 = 500 - 100 + 50 = 450', !!heroState && heroState.wallet === 450, heroState && heroState.wallet);
    check('饰品与防具的数值特性计入派生（先攻 8 / 物防 13 / 魔防 9）', !!heroState &&
      heroState.init === 8 && heroState.pdef === 13 && heroState.mdef === 9, heroState && { init: heroState.init, pdef: heroState.pdef, mdef: heroState.mdef });
    check('自制武器带有特性与 fx 汇总', !!heroState && heroState.customCount === 1 &&
      heroState.weaponTraits[0].indexOf('多重') >= 0 && heroState.itemFx && heroState.itemFx.init === 4, heroState);
    const sheet = await S.eval(() => ({
      rows: Array.from(document.querySelectorAll('.gear-row')).map(r => r.innerText.replace(/\s+/g, ' ')),
      traits: Array.from(document.querySelectorAll('.gear-trait')).map(r => r.innerText.replace(/\s+/g, ' ')),
      actions: Array.from(document.querySelectorAll('.sheet-actions [data-action]')).map(b => b.getAttribute('data-action'))
    }));
    check('角色卡装备区显示饰品与特性文字', sheet.rows.some(r => r.indexOf('探索者腰带') >= 0) && sheet.traits.length >= 3, sheet);
    check('角色卡有存入角色库与导出按钮', sheet.actions.indexOf('hero-library-save') >= 0 && sheet.actions.indexOf('hero-export') >= 0, sheet.actions);
    console.log('SHOT', await S.shot('gear-05-sheet', { fullPage: true }));

    // ---- 3b. 预算口径开关：把稀有 / 自制 / 饰品计入预算 ----
    await S.click('.sheet-actions [data-action="edit-hero"]');
    await S.waitFor("document.querySelector('.editor-panel')");
    await S.click('.modal-subbar .tab[data-tab="gear"]');
    await S.sleep(250);
    const toggleOff = await S.eval(() => {
      const el = document.querySelector('#editor-include-rare');
      return { exists: !!el, checked: el && el.checked,
        spent: document.querySelector('#editor-spent') ? document.querySelector('#editor-spent').innerText : '',
        wallet: document.querySelector('#editor-wallet') ? document.querySelector('#editor-wallet').innerText : '',
        hint: el ? el.closest('.field').innerText.replace(/\s+/g, ' ') : '' };
    });
    check('装备页有「预算口径」开关且默认关闭（spent 100 / wallet 450）', toggleOff.exists && toggleOff.checked === false &&
      toggleOff.spent === '100' && toggleOff.wallet === '450' && toggleOff.hint.indexOf('参考合计 2350') >= 0, toggleOff);
    await S.click('#editor-include-rare');
    await S.sleep(300);
    const toggleOn = await S.eval(() => ({
      checked: document.querySelector('#editor-include-rare').checked,
      spent: document.querySelector('#editor-spent').innerText,
      wallet: document.querySelector('#editor-wallet').innerText,
      note: document.querySelector('.editor-panel .budget-note').innerText.replace(/\s+/g, ' ')
    }));
    check('勾选后稀有/自制/饰品计入预算（2450 / 500，钱包 -1900）', toggleOn.checked && toggleOn.spent === '2450' &&
      toggleOn.wallet === '-1900' && toggleOn.note.indexOf('自定义口径') >= 0, toggleOn);
    await S.eval(() => { const el = document.querySelector('#editor-include-rare'); if (el) el.scrollIntoView({ block: 'center' }); });
    await S.sleep(200);
    console.log('SHOT', await S.shot('gear-11-include-rare-on'));
    await S.click('[data-action="editor-save"]');
    await S.waitFor("!document.querySelector('.editor-panel')");
    await S.sleep(350);
    const included = await S.eval(() => {
      const st = window.FUApp.getState();
      const FU = window.FUApp.getFU();
      const h = st.heroes.filter(x => x.name === '游侠')[0];
      const d = FU.deriveHero(FU.normalizeHero(h));
      return { includeRare: h.gear.includeRare, spent: d.spent, baseSpent: d.baseSpent, rareCost: d.rareCost, wallet: d.wallet,
        sheetNote: document.querySelector('.sheet .budget-note') ? document.querySelector('.sheet .budget-note').innerText.replace(/\s+/g, ' ') : '',
        warnings: FU.heroWarnings(h) };
    });
    check('保存开关后按自定义口径计算（spent 2450 / wallet -1900 / rareCost 2350）', included.includeRare === true &&
      included.spent === 2450 && included.baseSpent === 100 && included.rareCost === 2350 && included.wallet === -1900, included);
    check('角色卡提示已按自定义口径计入并出现超预算警告', included.sheetNote.indexOf('已按自定义口径') >= 0 &&
      included.warnings.some(w => w.indexOf('超过初始预算') >= 0), included);
    console.log('SHOT', await S.shot('gear-12-include-rare-sheet'));
    await S.click('.sheet-actions [data-action="edit-hero"]');
    await S.waitFor("document.querySelector('.editor-panel')");
    await S.click('.modal-subbar .tab[data-tab="gear"]');
    await S.sleep(250);
    await S.click('#editor-include-rare');
    await S.sleep(250);
    await S.click('[data-action="editor-save"]');
    await S.waitFor("!document.querySelector('.editor-panel')");
    await S.sleep(300);
    const offAgain = await S.eval(() => {
      const st = window.FUApp.getState();
      const FU = window.FUApp.getFU();
      const h = st.heroes.filter(x => x.name === '游侠')[0];
      const d = FU.deriveHero(FU.normalizeHero(h));
      return { includeRare: h.gear.includeRare, spent: d.spent, wallet: d.wallet };
    });
    check('关闭开关后恢复默认口径（spent 100 / wallet 450）', offAgain.includeRare === false &&
      offAgain.spent === 100 && offAgain.wallet === 450, offAgain);

    // ---- 4. 角色库：存入、查看、加入名册、移除 ----
    await S.click('.sheet-actions [data-action="hero-library-save"]');
    await S.sleep(300);
    let lib = await S.eval(() => window.FUApp.getState().heroLibrary.length);
    check('存入角色库', lib === 1, lib);

    await S.click('.nav-item[data-page="data"]');
    await S.waitFor("document.querySelector('.library-row')");
    const libRow = await S.eval(() => document.querySelector('.library-row').innerText.replace(/\s+/g, ' '));
    check('数据页角色库显示刚存入的游侠', libRow.indexOf('游侠') >= 0 && libRow.indexOf('暗影服') < 0, libRow);
    console.log('SHOT', await S.shot('gear-06-library'));

    await S.click('.library-row [data-action="library-add"]');
    await S.sleep(350);
    const addState = await S.eval(() => {
      const st = window.FUApp.getState();
      const h = st.heroes.filter(x => x.name === '游侠')[0];
      return { count: st.heroes.length, ids: st.heroes.map(x => x.id), lib: st.heroLibrary.length };
    });
    check('从角色库加入名册生成新英雄', addState.count === 5 && new Set(addState.ids).size === 5 && addState.lib === 1, addState);

    await S.click('.library-row [data-action="library-remove"]');
    await S.waitFor("document.querySelector('[data-action=\"confirm-accept\"]')");
    await S.click('[data-action="confirm-accept"]');
    await S.sleep(300);
    lib = await S.eval(() => window.FUApp.getState().heroLibrary.length);
    const rowsAfter = await S.eval(() => document.querySelectorAll('.library-row').length);
    check('从角色库移除快照（名册保留）', lib === 0 && rowsAfter === 0, { lib, rowsAfter });

    // ---- 5. 单角色文件导入（名册与角色库） ----
    const st = await S.eval(() => window.FUApp.getState());
    const exported = FUnode.exportHero(st.heroes.filter(x => x.name === '游侠')[0]);
    fs.writeFileSync(tmpImport, JSON.stringify(exported, null, 2));
    await S.click('.nav-item[data-page="heroes"]');
    await S.sleep(250);
    await S.setFiles('#hero-import-file', [tmpImport]);
    await S.sleep(500);
    let imported = await S.eval(() => {
      const s = window.FUApp.getState();
      return { count: s.heroes.length, names: s.heroes.map(h => h.name), selected: document.querySelector('.roster-card.active .roster-name') ? document.querySelector('.roster-card.active .roster-name').innerText : '' };
    });
    check('导入角色文件追加到名册（不覆盖）', imported.count === 6 && imported.names.filter(n => n === '游侠').length === 3, imported);
    console.log('SHOT', await S.shot('gear-07-hero-imported', { fullPage: true }));

    await S.click('.nav-item[data-page="data"]');
    await S.sleep(250);
    await S.setFiles('#library-hero-file', [tmpImport]);
    await S.sleep(500);
    const libAfterImport = await S.eval(() => ({ lib: window.FUApp.getState().heroLibrary.length, rows: document.querySelectorAll('.library-row').length }));
    check('导入角色文件到角色库', libAfterImport.lib === 1 && libAfterImport.rows === 1, libAfterImport);

    // ---- 6. 资料库：饰品分类与卡片 ----
    await S.click('.nav-item[data-page="compendium"]');
    await S.sleep(300);
    await S.click('.compendium-tabs .tab[data-tab="gear"]');
    await S.sleep(300);
    await S.click('.compendium-filterbar [data-action="compendium-filter"][data-key="gearKind"][data-value="accessory"]');
    await S.sleep(300);
    const comp = await S.eval(() => ({
      count: document.querySelector('#compendium-count') ? document.querySelector('#compendium-count').innerText : '',
      first: document.querySelector('#compendium-list .entry-card') ? document.querySelector('#compendium-list .entry-card').innerText.replace(/\s+/g, ' ') : '',
      cards: document.querySelectorAll('#compendium-list .entry-card').length
    }));
    check('资料库饰品分类只显示稀有饰品', comp.cards === 24 && comp.first.indexOf('饰品') >= 0 && comp.first.indexOf('稀有') >= 0 && comp.count.indexOf('29') >= 0, comp);
    console.log('SHOT', await S.shot('gear-08-compendium-accessory'));

    // ---- 7. 手机布局：工作坊与角色库不横向溢出 ----
    await S.setViewport({ width: 390, height: 844, mobile: true });
    await S.click('.nav-item[data-page="heroes"]');
    await S.sleep(300);
    await S.click('.sheet-actions [data-action="edit-hero"]');
    await S.waitFor("document.querySelector('.editor-panel')");
    await S.click('.modal-subbar .tab[data-tab="gear"]');
    await S.sleep(250);
    await S.click('[data-action="workshop-open"]');
    await S.waitFor("document.querySelector('#workshop-card')");
    await S.sleep(300);
    const mobileShop = await S.eval(() => ({
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      gridCols: getComputedStyle(document.querySelector('.workshop-grid')).gridTemplateColumns,
      cardWidth: Math.round(document.querySelector('#workshop-card').getBoundingClientRect().width),
      viewport: window.innerWidth
    }));
    check('手机端设计工坊不横向溢出', mobileShop.overflow <= 1 && mobileShop.cardWidth <= mobileShop.viewport, mobileShop);
    console.log('SHOT', await S.shot('gear-09-mobile-workshop'));

    await S.reload();
    await S.waitFor("document.querySelector('.sidebar')");
    await S.click('.nav-item[data-page="data"]');
    await S.sleep(300);
    const mobileLib = await S.eval(() => ({
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      rows: document.querySelectorAll('.library-row').length,
      width: Math.round(document.querySelector('.library-row').getBoundingClientRect().width),
      viewport: window.innerWidth
    }));
    check('手机端角色库不横向溢出', mobileLib.overflow <= 1 && mobileLib.rows === 1 && mobileLib.width <= mobileLib.viewport, mobileLib);
    console.log('SHOT', await S.shot('gear-10-mobile-library'));

    console.log('ERRORS', JSON.stringify(S.errors, null, 2));
    console.log('CONSOLE', JSON.stringify(S.consoleErrors, null, 2));
    console.log('RESULT passed=' + pass + ' failed=' + fail);
    if (fail) process.exitCode = 1;
  } catch (err) {
    console.error('GEAR FLOW FAILED', err);
    try { console.log('SHOT-ERR', await S.shot('gear-error')); } catch (e) {}
    process.exitCode = 1;
  } finally {
    try { fs.unlinkSync(tmpImport); } catch (e) {}
    await S.close();
  }
})();
