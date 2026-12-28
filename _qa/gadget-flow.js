'use strict';
/* 第二十一轮：修补匠「小工具」装置增益 —— 编辑器记录、超选提示、存档、角色卡、复制文本、资料库与手机布局 */
const { createSession } = require('./lib');

let pass = 0;
let fail = 0;
function check(label, ok, extra) {
  if (ok) { pass += 1; console.log('PASS', label); }
  else { fail += 1; console.log('FAIL', label, extra === undefined ? '' : JSON.stringify(extra)); }
}

async function bumpSkill(S, name, times) {
  for (let i = 0; i < times; i++) {
    const clicked = await S.eval((skillName) => {
      const row = Array.from(document.querySelectorAll('.class-card .skill-row')).filter(r => {
        const n = r.querySelector('.skill-name');
        return n && n.innerText.replace(/\s+/g, ' ').indexOf(skillName) === 0;
      })[0];
      if (!row) return false;
      const plus = row.querySelector('[data-action="editor-skill"][data-delta="1"]');
      if (!plus || plus.disabled) return false;
      plus.click();
      return true;
    }, name);
    if (!clicked) throw new Error('无法提升技能 ' + name);
    await S.sleep(160);
  }
}

(async () => {
  const S = await createSession({ name: 'gadget' });
  try {
    await S.navigate(S.url);
    await S.waitFor("document.querySelector('#page .hero-banner')");
    await S.click('.nav-item[data-page="heroes"]');
    await S.sleep(250);

    // ---- 1. 新建修补匠英雄，职业页签出现小工具装置增益区 ----
    await S.click('#page .head-actions [data-action="new-hero-blank"]');
    await S.waitFor("document.querySelector('.editor-panel')");
    await S.setValue('#editor-name', '小工具测试', 'input');
    await S.click('.modal-subbar .tab[data-tab="classes"]');
    await S.sleep(250);
    await S.setValue('#editor-class-select', '修补匠', 'change');
    await S.click('[data-action="editor-add-class"]');
    await S.sleep(300);

    const intro = await S.eval(() => ({
      hasSkillRow: Array.from(document.querySelectorAll('.skill-row .skill-name')).some(n => n.innerText.indexOf('小工具') === 0),
      block: !!document.querySelector('.gadget-grid'),
      buttons: document.querySelectorAll('.gadget-row .seg-btn').length,
      rows: Array.from(document.querySelectorAll('.gadget-row .gadget-name')).map(n => n.innerText.trim()),
      active: Array.from(document.querySelectorAll('.gadget-row .seg-btn.active')).map(b => b.innerText.trim())
    }));
    check('修补匠职业页签出现小工具装置增益区（3 类型 × 4 档）', intro.hasSkillRow && intro.block && intro.buttons === 12 &&
      intro.rows.join(',') === '炼金装置,注魔装置,魔导装置' && intro.active.length === 3 && intro.active.every(t => t === '未选'), intro);

    // ---- 2. 小工具技能升到 3 级，提示与等级对照 ----
    await bumpSkill(S, '小工具', 3);
    const rank3 = await S.eval(() => {
      const head = Array.from(document.querySelectorAll('.resource-block-head')).filter(h => h.innerText.indexOf('小工具') >= 0)[0];
      return {
        lv3: head ? head.innerText.indexOf('小工具 3 级') >= 0 : false,
        head: head ? head.innerText.replace(/\s+/g, ' ') : '',
        warn: (document.querySelector('.gadget-warn') || {}).innerText || ''
      };
    });
    check('小工具 3 级：显示已选 0 / 3 并提醒还可选 3 项', rank3.lv3 && rank3.head.indexOf('已选 0 项 / 小工具 3 级') >= 0 &&
      rank3.warn.indexOf('还可选 3 项') >= 0, rank3);

    // ---- 3. 选择装置增益：基础 / 进阶；超选时警示，降回后消失 ----
    await S.click('[data-action="editor-resource-gadget"][data-key="alchemy"][data-tier="1"]');
    await S.sleep(160);
    await S.click('[data-action="editor-resource-gadget"][data-key="infusion"][data-tier="2"]');
    await S.sleep(160);
    const atThree = await S.eval(() => ({
      active: Array.from(document.querySelectorAll('.gadget-row')).map(row => row.querySelector('.gadget-name').innerText.trim() + ':' +
        ((row.querySelector('.seg-btn.active') || {}).innerText || '').trim()),
      warn: (document.querySelector('.gadget-warn') || {}).innerText || '',
      pressed: Array.from(document.querySelectorAll('.gadget-row .seg-btn')).map(b => b.getAttribute('aria-pressed'))
    }));
    check('选择炼金基础 + 注魔进阶后高亮正确，3/3 无警示',
      atThree.active.join(',') === '炼金装置:基础,注魔装置:进阶,魔导装置:未选' && atThree.warn === '' &&
      atThree.pressed.filter(p => p === 'true').length === 3, atThree);

    await S.click('[data-action="editor-resource-gadget"][data-key="magitech"][data-tier="3"]');
    await S.sleep(180);
    const over = await S.eval(() => ({
      warn: (document.querySelector('.gadget-warn') || {}).innerText || '',
      head: (Array.from(document.querySelectorAll('.resource-block-head')).filter(h => h.innerText.indexOf('小工具') >= 0)[0] || {}).innerText || ''
    }));
    check('多选时警示超过小工具等级（已选 6 项 / 3 级）', over.warn.indexOf('超过') >= 0 && over.warn.indexOf('6') >= 0 && over.warn.indexOf('3') >= 0, over);

    await S.click('[data-action="editor-resource-gadget"][data-key="magitech"][data-tier="0"]');
    await S.sleep(160);
    await S.click('[data-action="editor-resource-gadget"][data-key="alchemy"][data-tier="2"]');
    await S.sleep(160);
    const stillOver = await S.eval(() => (document.querySelector('.gadget-warn') || {}).innerText || '');
    check('改炼金为进阶后仍超 1 项，继续警示', stillOver.indexOf('超过') >= 0 && stillOver.indexOf('4') >= 0, stillOver);

    await S.click('[data-action="editor-resource-gadget"][data-key="alchemy"][data-tier="1"]');
    await S.sleep(180);
    const settled = await S.eval(() => ({
      warn: (document.querySelector('.gadget-warn') || {}).innerText || '',
      active: Array.from(document.querySelectorAll('.gadget-row')).map(row => row.querySelector('.gadget-name').innerText.trim() + ':' +
        ((row.querySelector('.seg-btn.active') || {}).innerText || '').trim())
    }));
    check('降回 3 项后警示消失，最终为炼金基础 + 注魔进阶', settled.warn === '' &&
      settled.active.join(',') === '炼金装置:基础,注魔装置:进阶,魔导装置:未选', settled);

    await S.eval(() => { const g = document.querySelector('.gadget-grid'); if (g) g.scrollIntoView({ block: 'center' }); });
    await S.sleep(250);
    console.log('SHOT', await S.shot('gadget-editor'));

    // ---- 4. 保存：存档 gadgets、角色卡行、复制文本 ----
    await S.click('[data-action="editor-save"]');
    await S.waitFor("!document.querySelector('.editor-panel')");
    await S.sleep(450);
    const saved = await S.eval(() => {
      const st = window.FUApp.getState();
      const h = st.heroes.filter(x => x.name === '小工具测试')[0];
      return {
        gadgets: h ? h.resources.gadgets : null,
        rows: Array.from(document.querySelectorAll('.resource-sheet-row')).map(r => r.innerText.replace(/\s+/g, ' '))
      };
    });
    check('保存后 gadgets 随存档写入（炼金 1 / 注魔 2 / 魔导 0）', saved.gadgets &&
      saved.gadgets.alchemy === 1 && saved.gadgets.infusion === 2 && saved.gadgets.magitech === 0, saved.gadgets);
    const gadgetRow = saved.rows.filter(r => r.indexOf('小工具') >= 0)[0] || '';
    check('角色卡「职业资源」显示小工具：炼金装置·基础、注魔装置·进阶', gadgetRow.indexOf('炼金装置·基础') >= 0 &&
      gadgetRow.indexOf('注魔装置·进阶') >= 0 && gadgetRow.indexOf('魔导装置') < 0, saved.rows);

    await S.eval(() => {
      try {
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: function (t) { window.__copied = t; return Promise.resolve(); } } });
      } catch (e) { window.__clipErr = String(e); }
    });
    await S.click('.sheet-actions [data-action="hero-copy-text"]');
    await S.sleep(400);
    const copied = await S.eval(() => ({ text: window.__copied || '', err: window.__clipErr || '' }));
    check('复制角色卡文本含小工具与两项装置增益', copied.text.indexOf('小工具') >= 0 &&
      copied.text.indexOf('炼金装置·基础') >= 0 && copied.text.indexOf('注魔装置·进阶') >= 0, { err: copied.err, len: copied.text.length });
    await S.eval(() => { const r = Array.from(document.querySelectorAll('.resource-sheet-row')).filter(x => x.innerText.indexOf('小工具') >= 0)[0]; if (r) r.scrollIntoView({ block: 'center' }); });
    await S.sleep(250);
    console.log('SHOT', await S.shot('gadget-sheet'));

    // ---- 5. 重新载入后仍保留 ----
    await S.reload();
    await S.waitFor("document.querySelector('.sidebar')");
    await S.sleep(350);
    await S.click('.nav-item[data-page="heroes"]');
    await S.sleep(300);
    await S.eval(() => {
      const card = Array.from(document.querySelectorAll('.roster-card')).filter(c => c.innerText.indexOf('小工具测试') >= 0)[0];
      if (card) card.click();
    });
    await S.sleep(300);
    const afterReload = await S.eval(() => {
      const h = window.FUApp.getState().heroes.filter(x => x.name === '小工具测试')[0];
      return {
        gadgets: h ? h.resources.gadgets : null,
        row: (Array.from(document.querySelectorAll('.resource-sheet-row')).filter(r => r.innerText.indexOf('小工具') >= 0)[0] || {}).innerText || ''
      };
    });
    check('重新载入后 gadgets 与角色卡小工具行仍在', afterReload.gadgets && afterReload.gadgets.alchemy === 1 &&
      afterReload.gadgets.infusion === 2 && afterReload.row.indexOf('炼金装置·基础') >= 0 && afterReload.row.indexOf('注魔装置·进阶') >= 0, afterReload);

    // ---- 6. 资料库：职业资源 151 条，修补匠筛选与三条小工具资源 ----
    await S.click('.nav-item[data-page="compendium"]');
    await S.sleep(350);
    const tabs = await S.eval(() => Array.from(document.querySelectorAll('.compendium-tabs .tab')).map(t => t.innerText.replace(/\s+/g, ' ')));
    check('资料库职业资源页签显示 151 条', tabs.some(t => t.indexOf('职业资源') >= 0 && t.indexOf('151') >= 0), tabs);

    await S.click('.compendium-tabs .tab[data-tab="resources"]');
    await S.sleep(350);
    await S.click('.compendium-filterbar [data-key="resourceClass"][data-value="修补匠"]');
    await S.sleep(350);
    const comp = await S.eval(() => ({
      count: (document.querySelector('#compendium-count') || {}).innerText || '',
      cards: Array.from(document.querySelectorAll('#compendium-list .entry-card')).map(c => c.innerText.replace(/\s+/g, ' '))
    }));
    const compText = comp.cards.join(' | ');
    check('修补匠筛选出 4 条（造物 + 3 装置）并列出增益档位',
      comp.count.indexOf('显示 4 / 4 条职业资源') >= 0 && comp.cards.length === 4 &&
      compText.indexOf('炼金装置') >= 0 && compText.indexOf('注魔装置') >= 0 && compText.indexOf('魔导装置') >= 0 &&
      compText.indexOf('基础增益') >= 0 && compText.indexOf('进阶增益') >= 0 && compText.indexOf('顶级增益') >= 0, { count: comp.count, cards: comp.cards.length });
    check('装置资源正文写明物资点与增益档次', compText.indexOf('物资点') >= 0, compText.slice(0, 160));
    console.log('SHOT', await S.shot('gadget-compendium', { fullPage: true }));

    // ---- 7. 手机端角色卡不溢出 ----
    await S.setViewport({ width: 390, height: 844, mobile: true });
    await S.click('.nav-item[data-page="heroes"]');
    await S.sleep(300);
    await S.eval(() => {
      const card = Array.from(document.querySelectorAll('.roster-card')).filter(c => c.innerText.indexOf('小工具测试') >= 0)[0];
      if (card) card.click();
    });
    await S.sleep(300);
    const mob = await S.eval(() => ({
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      row: (Array.from(document.querySelectorAll('.resource-sheet-row')).filter(r => r.innerText.indexOf('小工具') >= 0)[0] || {}).innerText || ''
    }));
    check('手机端角色卡不横向溢出且显示小工具行', mob.overflow <= 1 && mob.row.indexOf('炼金装置·基础') >= 0 && mob.row.indexOf('注魔装置·进阶') >= 0, mob);
    await S.eval(() => { const r = Array.from(document.querySelectorAll('.resource-sheet-row')).filter(x => x.innerText.indexOf('小工具') >= 0)[0]; if (r) r.scrollIntoView({ block: 'center' }); });
    await S.sleep(250);
    console.log('SHOT', await S.shot('gadget-sheet-mobile'));

    console.log('ERRORS', JSON.stringify(S.errors, null, 2));
    console.log('CONSOLE', JSON.stringify(S.consoleErrors, null, 2));
    console.log('RESULT passed=' + pass + ' failed=' + fail);
    if (fail) process.exitCode = 1;
  } catch (err) {
    console.error('GADGET FLOW FAILED', err);
    try { console.log('SHOT-ERR', await S.shot('gadget-error')); } catch (e) {}
    process.exitCode = 1;
  } finally {
    await S.close();
  }
})();
