'use strict';
/* 角色体检、来源标注（职业/法术/装备/魔物/阿尔卡纳/职业资源）与角色卡打印/复制文本流程 */
const { createSession } = require('./lib');

let pass = 0;
let fail = 0;
function check(label, ok, extra) {
  if (ok) { pass += 1; console.log('PASS', label); }
  else { fail += 1; console.log('FAIL', label, extra === undefined ? '' : JSON.stringify(extra)); }
}

/* 把指定职业练到 10 级（点职业卡里的 + 按钮，每点一次等级 +1） */
async function masterClassByName(S, name) {
  for (let step = 0; step < 14; step++) {
    const state = await S.eval((clsName) => {
      const card = Array.from(document.querySelectorAll('.class-card')).filter(c => (c.querySelector('.class-card-title') || {}).innerText === clsName)[0];
      if (!card) return 'missing';
      const lv = card.querySelector('.class-level');
      if (lv && lv.innerText.indexOf('已精通') >= 0) return 'done';
      const plus = Array.from(card.querySelectorAll('[data-action="editor-skill"][data-delta="1"]')).filter(b => !b.disabled)[0];
      if (!plus) return 'stuck';
      plus.click();
      return 'clicked';
    }, name);
    if (state !== 'clicked') return state;
    await S.sleep(70);
  }
  return 'timeout';
}

(async () => {
  const S = await createSession({ name: 'check-sheet' });
  try {
    await S.navigate(S.url);
    await S.waitFor("document.querySelector('#page .hero-banner')");
    await S.click('.nav-item[data-page="heroes"]');
    await S.sleep(250);

    // ---- 1. 编辑器：职业来源分组与非精通上限 ----
    await S.click('#page .head-actions [data-action="new-hero-blank"]');
    await S.waitFor("document.querySelector('.editor-panel')");
    await S.setValue('#editor-name', '体检与打印测试', 'input');
    await S.click('.modal-subbar .tab[data-tab="classes"]');
    await S.sleep(300);
    const groups = await S.eval(() => ({
      labels: Array.from(document.querySelectorAll('#editor-class-select optgroup')).map(g => g.label),
      values: Array.from(document.querySelectorAll('#editor-class-select option')).map(o => o.value).filter(Boolean)
    }));
    check('编辑器职业下拉按来源分成 5 组', JSON.stringify(groups.labels) === JSON.stringify(['核心规则书', '高度奇幻', '科技奇幻', '自然奇幻', '奖励内容']), groups.labels);
    check('下拉仍包含 28 个职业', groups.values.length === 28 && groups.values.indexOf('元素师') >= 0 && groups.values.indexOf('园艺师') >= 0, groups.values.length);

    await S.setValue('#editor-class-select', '元素师', 'change');
    await S.click('[data-action="editor-add-class"]');
    await S.sleep(220);
    const one = await S.eval(() => ({
      meta: (document.querySelector('.class-card .class-card-meta') || {}).textContent || '',
      status: (document.querySelector('#editor-status') || {}).innerText || ''
    }));
    check('职业卡显示「来源 · 核心规则书」', one.meta.indexOf('来源 · 核心规则书') >= 0, one.meta);
    check('只有 1 个职业时编辑器体检提示起始 2–3 个职业', one.status.indexOf('2–3 个职业') >= 0, one.status);

    for (const cls of ['守护者', '旅人']) {
      await S.setValue('#editor-class-select', cls, 'change');
      await S.click('[data-action="editor-add-class"]');
      await S.sleep(180);
    }
    const capped = await S.eval(() => ({
      hasSelect: !!document.querySelector('#editor-class-select'),
      cards: document.querySelectorAll('.class-card').length,
      hint: Array.from(document.querySelectorAll('.editor-panel .field-hint')).map(x => x.innerText).join(' | '),
      status: (document.querySelector('#editor-status') || {}).innerText || ''
    }));
    check('3 个非精通职业后隐藏添加下拉并提示先精通', !capped.hasSelect && capped.cards === 3 && capped.hint.indexOf('你目前有 3 个非精通职业') >= 0, capped);
    check('3 个职业时不再提示起始职业数', capped.status.indexOf('2–3 个职业') < 0, capped.status);
    await S.eval(() => { const c = document.querySelector('.editor-panel .field-hint.mt-12'); if (c) c.scrollIntoView({ block: 'center' }); });
    await S.sleep(250);
    console.log('SHOT', await S.shot('check-01-editor-limit'));

    const mastered = await masterClassByName(S, '元素师');
    await S.sleep(250);
    const masterState = await S.eval(() => ({
      hasSelect: !!document.querySelector('#editor-class-select'),
      card: Array.from(document.querySelectorAll('.class-card')).filter(c => (c.querySelector('.class-card-title') || {}).innerText === '元素师')[0].querySelector('.class-level').innerText,
      hint: Array.from(document.querySelectorAll('.editor-panel .field-hint')).map(x => x.innerText).join(' | ')
    }));
    check('把元素师练到 10 级后标记「已精通」且重新出现添加下拉', mastered === 'done' && masterState.hasSelect && masterState.card.indexOf('已精通') >= 0 && masterState.hint.indexOf('当前非精通职业 2 / 3') >= 0, { mastered, hasSelect: masterState.hasSelect, card: masterState.card });

    await S.setValue('#editor-class-select', '舞者', 'change');
    await S.click('[data-action="editor-add-class"]');
    await S.sleep(220);
    const four = await S.eval(() => ({
      cards: document.querySelectorAll('.class-card').length,
      hasSelect: !!document.querySelector('#editor-class-select'),
      names: Array.from(document.querySelectorAll('.class-card-title')).map(x => x.innerText)
    }));
    check('精通一个职业后可以加第 4 个职业（4 张职业卡）', four.cards === 4 && four.names.indexOf('舞者') >= 0 && !four.hasSelect, four);

    await S.click('[data-action="editor-save"]');
    await S.waitFor("!document.querySelector('.editor-panel')");
    await S.sleep(400);

    // ---- 2. 角色卡：新增按钮、体检结果、复制文本与打印 ----
    const sheet = await S.eval(() => ({
      name: (document.querySelector('.sheet-name') || {}).innerText || '',
      actions: Array.from(document.querySelectorAll('.sheet-actions [data-action]')).map(b => b.dataset.action),
      warnings: (document.querySelector('.sheet .alert-warn') || {}).innerText || '',
      chips: Array.from(document.querySelectorAll('.sheet-tags .chip')).map(c => c.innerText)
    }));
    check('角色卡头部出现「打印 / 存 PDF」与「复制文本」按钮', sheet.actions.indexOf('hero-print') >= 0 && sheet.actions.indexOf('hero-copy-text') >= 0, sheet.actions);
    check('角色卡显示 4 个职业且元素师为 10 级', sheet.chips.some(t => t.indexOf('元素师 10') >= 0) && sheet.chips.some(t => t.indexOf('舞者 1') >= 0), sheet.chips);
    check('4 个职业（1 精通 + 3 非精通）没有体检警告', sheet.name === '体检与打印测试' && sheet.warnings === '', sheet.warnings || sheet.name);
    console.log('SHOT', await S.shot('check-02-sheet', { fullPage: true }));

    await S.eval(() => {
      window.__copied = null;
      window.__printed = 0;
      try {
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: function (t) { window.__copied = t; return Promise.resolve(); } } });
      } catch (e) { window.__clipErr = String(e); }
      window.print = function () { window.__printed += 1; };
    });
    await S.click('.sheet-actions [data-action="hero-copy-text"]');
    await S.sleep(450);
    const copied = await S.eval(() => ({
      text: window.__copied || '',
      toast: (document.querySelector('#toast-root') || {}).innerText || '',
      err: window.__clipErr || ''
    }));
    check('复制文本包含角色卡抬头、姓名与职业', copied.text.indexOf('《最终物语》角色卡 · 体检与打印测试') === 0 && copied.text.indexOf('元素师') >= 0 && copied.text.indexOf('舞者') >= 0, { head: copied.text.slice(0, 80), len: copied.text.length, err: copied.err });
    check('复制文本不含按钮文案与编辑控件', copied.text.indexOf('打印 / 存 PDF') < 0 && copied.text.indexOf('存入角色库') < 0 && copied.text.length > 300, copied.text.length);
    check('复制成功后 toast 提示字数', copied.toast.indexOf('已复制角色卡文本') >= 0, copied.toast || copied.err);

    await S.click('.sheet-actions [data-action="hero-print"]');
    await S.sleep(300);
    const printed = await S.eval(() => ({ printed: window.__printed, opened: document.querySelectorAll('.sheet details[data-print-open]').length }));
    check('「打印 / 存 PDF」调用浏览器打印并先展开折叠块', printed.printed === 1, printed);

    await S.send('Emulation.setEmulatedMedia', { media: 'print' });
    await S.sleep(350);
    const printView = await S.eval(() => {
      const d = (sel) => { const el = document.querySelector(sel); return el ? getComputedStyle(el).display : 'missing'; };
      const sheetEl = document.querySelector('.sheet');
      return {
        sidebar: d('.sidebar'), pageHead: d('.page-head'), roster: d('.hero-roster'), actions: d('.sheet-actions'),
        sheet: d('.sheet'), width: Math.round(sheetEl.getBoundingClientRect().width), overflow: document.documentElement.scrollWidth - window.innerWidth
      };
    });
    check('打印媒体下隐藏外壳与操作按钮，只留角色卡', printView.sidebar === 'none' && printView.pageHead === 'none' && printView.roster === 'none' && printView.actions === 'none' && printView.sheet !== 'none', printView);
    check('打印布局横向不溢出', printView.overflow <= 1, printView);
    console.log('SHOT', await S.shot('check-03-print'));
    await S.send('Emulation.setEmulatedMedia', { media: '' });
    await S.sleep(250);

    // ---- 3. 资料库：职业来源筛选与搜索 ----
    await S.click('.nav-item[data-page="compendium"]');
    await S.sleep(350);
    const filter = await S.eval(() => ({
      chips: Array.from(document.querySelectorAll('.compendium-filterbar [data-key="classSource"]')).map(b => b.innerText.trim()),
      count: (document.querySelector('#compendium-count') || {}).innerText || ''
    }));
    check('职业页签出现来源筛选（全部来源 + 5 个来源）', filter.chips.length === 6 && filter.chips[0] === '全部来源' && filter.chips.indexOf('高度奇幻') >= 0 && filter.chips.indexOf('奖励内容') >= 0 && filter.chips.indexOf('节日扩展') < 0, filter.chips);
    check('默认显示 24 / 28 个职业', filter.count.indexOf('24 / 28') >= 0, filter.count);

    await S.click('.compendium-filterbar [data-action="compendium-filter"][data-key="classSource"][data-value="高度奇幻"]');
    await S.sleep(350);
    const high = await S.eval(() => ({
      count: (document.querySelector('#compendium-count') || {}).innerText || '',
      names: Array.from(document.querySelectorAll('#compendium-list .entry-name')).map(x => x.innerText),
      tags: Array.from(document.querySelectorAll('#compendium-list .entry-tags')).map(x => x.textContent || '')
    }));
    check('按高度奇幻筛选只显示 4 个职业', high.count.indexOf('4 / 4') >= 0 && high.names.length === 4 && ['符印使', '咏唱师', '舞者', '指挥官'].every(n => high.names.indexOf(n) >= 0), high.names);
    check('职业卡标签带「来源 · 高度奇幻」', high.tags.length === 4 && high.tags.every(t => t.indexOf('来源 · 高度奇幻') >= 0), high.tags);
    await S.eval(() => { const el = document.querySelector('#compendium-list .entry-card summary'); if (el) el.click(); });
    await S.sleep(200);
    console.log('SHOT', await S.shot('check-04-compendium-sources'));

    await S.click('.compendium-filterbar [data-action="compendium-filter"][data-key="classSource"][data-value="all"]');
    await S.sleep(300);
    await S.setValue('#compendium-search', '科技奇幻', 'input');
    await S.sleep(350);
    const tech = await S.eval(() => ({
      count: (document.querySelector('#compendium-count') || {}).innerText || '',
      names: Array.from(document.querySelectorAll('#compendium-list .entry-name')).map(x => x.innerText)
    }));
    check('搜索来源词「科技奇幻」命中 3 个职业', tech.count.indexOf('3 / 3') >= 0 && ['机师', '念力师', '变种人'].every(n => tech.names.indexOf(n) >= 0), { count: tech.count, names: tech.names });
    await S.setValue('#compendium-search', '', 'input');
    await S.sleep(300);

    // ---- 3b. 奖励内容来源与职业的关联英雄技能 ----
    await S.click('.compendium-filterbar [data-action="compendium-filter"][data-key="classSource"][data-value="奖励内容"]');
    await S.sleep(320);
    const bonus = await S.eval(() => ({
      count: (document.querySelector('#compendium-count') || {}).innerText || '',
      names: Array.from(document.querySelectorAll('#compendium-list .entry-name')).map(x => x.innerText),
      tags: Array.from(document.querySelectorAll('#compendium-list .entry-tags')).map(x => x.textContent || '')
    }));
    check('按奖励内容筛选只显示 2 个职业', bonus.count.indexOf('2 / 2') >= 0 && bonus.names.length === 2 && bonus.names.indexOf('死灵法师') >= 0 && bonus.names.indexOf('卡牌大师') >= 0, { count: bonus.count, names: bonus.names });
    check('奖励内容职业卡带「来源 · 奖励内容」而不是节日扩展', bonus.tags.length === 2 && bonus.tags.every(t => t.indexOf('来源 · 奖励内容') >= 0 && t.indexOf('节日扩展') < 0), bonus.tags);

    await S.click('.compendium-filterbar [data-action="compendium-filter"][data-key="classSource"][data-value="all"]');
    await S.sleep(280);
    await S.setValue('#compendium-search', '秘仪师', 'input');
    await S.sleep(350);
    await S.eval(() => { const el = document.querySelector('#compendium-list .entry-card summary'); if (el) el.click(); });
    await S.sleep(250);
    const links = await S.eval(() => {
      const card = document.querySelector('#compendium-list .class-details');
      if (!card) return null;
      const block = card.querySelector('.class-links');
      if (!block) return { missing: true };
      const rows = Array.from(block.querySelectorAll('.class-link-row')).map(r => ({
        name: (r.querySelector('.class-link-name') || {}).innerText || '',
        source: (r.querySelector('.chip') || {}).innerText || ''
      }));
      return { head: (block.querySelector('.class-links-head') || {}).innerText || '', rows: rows };
    });
    const expectedLinks = [
      ['大召唤术', '史诗奇幻'], ['辉光师折射', '自然奇幻'],
      ['奥灵献祭', '万圣节'], ['符咒精通', '万圣节'], ['封禁仪式', '圣诞节'],
      ['奥灵启示', '核心规则'], ['奥灵共鸣', '核心规则']
    ];
    const linkSet = (links && links.rows ? links.rows : []).map(r => r.name + '|' + r.source);
    check('秘仪师职业卡列出 7 条关联英雄技能（含出处）',
      !!links && !links.missing && links.rows.length === 7 && links.head.indexOf('关联英雄技能') >= 0 && links.head.indexOf('共 7 条') >= 0 && links.head.indexOf('扩展 / 奖励内容 5 条') >= 0 &&
      expectedLinks.every(pair => linkSet.indexOf(pair[0] + '|' + pair[1]) >= 0),
      links);
    await S.eval(() => { const el = document.querySelector('#compendium-list .class-details'); if (el) el.scrollIntoView({ block: 'start' }); });
    await S.sleep(250);
    console.log('SHOT', await S.shot('check-07-class-links'));

    await S.setValue('#compendium-search', '大召唤术', 'input');
    await S.sleep(350);
    const viaSkill = await S.eval(() => ({
      count: (document.querySelector('#compendium-count') || {}).innerText || '',
      names: Array.from(document.querySelectorAll('#compendium-list .entry-name')).map(x => x.innerText)
    }));
    check('搜索关联英雄技能名「大召唤术」能命中秘仪师', viaSkill.count.indexOf('1 / 1') >= 0 && viaSkill.names.length === 1 && viaSkill.names[0] === '秘仪师', viaSkill);
    await S.setValue('#compendium-search', '', 'input');
    await S.sleep(250);

    // ---- 3c. 其它资料片的来源标注：阿尔卡纳 / 法术 / 装备 / 魔物 / 职业资源 ----
    await S.click('.compendium-top [data-action="compendium-tab"][data-tab="arcana"]');
    await S.sleep(350);
    const arcanaView = await S.eval(() => ({
      count: (document.querySelector('#compendium-count') || {}).innerText || '',
      cards: document.querySelectorAll('#compendium-list .arcana-card').length,
      tags: Array.from(document.querySelectorAll('#compendium-list .arcana-card .entry-tags')).map(x => x.textContent || '')
    }));
    check('阿尔卡纳 19 条全部标注「来源 · 核心规则书」',
      arcanaView.count.indexOf('19 / 19') >= 0 && arcanaView.cards === 19 && arcanaView.tags.length === 19 && arcanaView.tags.every(t => t.indexOf('来源 · 核心规则书') >= 0),
      { count: arcanaView.count, cards: arcanaView.cards, first: arcanaView.tags.slice(0, 1) });
    console.log('SHOT', await S.shot('check-08-arcana-source'));

    await S.setValue('#compendium-search', '高度奇幻', 'input');
    await S.sleep(320);
    const arcanaNoExt = await S.eval(() => ({
      count: (document.querySelector('#compendium-count') || {}).innerText || '',
      cards: document.querySelectorAll('#compendium-list .arcana-card').length
    }));
    check('阿尔卡纳页签搜扩展来源词无结果（当前没有扩展阿尔卡纳）', arcanaNoExt.count.indexOf('没有匹配') >= 0 && arcanaNoExt.cards === 0, arcanaNoExt);
    await S.setValue('#compendium-search', '', 'input');
    await S.sleep(250);

    await S.click('.compendium-top [data-action="compendium-tab"][data-tab="spells"]');
    await S.sleep(320);
    const spellView = await S.eval(() => ({
      count: (document.querySelector('#compendium-count') || {}).innerText || '',
      cards: document.querySelectorAll('#compendium-list .entry-card').length,
      tags: Array.from(document.querySelectorAll('#compendium-list .entry-card .entry-tags')).map(x => x.textContent || '')
    }));
    check('法术 24 / 38 条并标注来源',
      spellView.count.indexOf('24 / 38') >= 0 && spellView.cards === 24 && spellView.tags.length === 24 && spellView.tags.every(t => t.indexOf('来源 · 核心规则书') >= 0),
      { count: spellView.count, first: spellView.tags.slice(0, 1) });
    await S.click('.compendium-filterbar [data-action="compendium-filter"][data-key="school"][data-value="熵师"]');
    await S.sleep(300);
    await S.setValue('#compendium-search', '核心规则书', 'input');
    await S.sleep(320);
    const spellSrc = await S.eval(() => ({
      count: (document.querySelector('#compendium-count') || {}).innerText || '',
      cards: document.querySelectorAll('#compendium-list .entry-card').length
    }));
    check('法术按熵师筛选后搜「核心规则书」命中 12 条', spellSrc.count.indexOf('12 / 12') >= 0 && spellSrc.cards === 12, spellSrc);
    await S.setValue('#compendium-search', '', 'input');
    await S.sleep(250);

    await S.click('.compendium-top [data-action="compendium-tab"][data-tab="gear"]');
    await S.sleep(320);
    const gearView = await S.eval(() => ({
      count: (document.querySelector('#compendium-count') || {}).innerText || '',
      cards: document.querySelectorAll('#compendium-list .entry-card').length,
      tags: Array.from(document.querySelectorAll('#compendium-list .entry-card .entry-tags')).map(x => x.textContent || '')
    }));
    check('装备 24 / 95 条并标注来源',
      gearView.count.indexOf('24 / 95') >= 0 && gearView.cards === 24 && gearView.tags.length === 24 && gearView.tags.every(t => t.indexOf('来源 · 核心规则书') >= 0),
      { count: gearView.count, first: gearView.tags.slice(0, 1) });
    await S.click('.compendium-filterbar [data-action="compendium-filter"][data-key="gearKind"][data-value="shield"]');
    await S.sleep(300);
    const gearShield = await S.eval(() => ({
      count: (document.querySelector('#compendium-count') || {}).innerText || '',
      tags: Array.from(document.querySelectorAll('#compendium-list .entry-card .entry-tags')).map(x => x.textContent || '')
    }));
    check('盾牌 14 / 14 条（2 基础 + 12 稀有）全部标注核心规则书', gearShield.count.indexOf('14 / 14') >= 0 && gearShield.tags.length === 14 && gearShield.tags.every(t => t.indexOf('来源 · 核心规则书') >= 0), gearShield.count);
    await S.setValue('#compendium-search', '核心规则书', 'input');
    await S.sleep(300);
    const gearSrc = await S.eval(() => (document.querySelector('#compendium-count') || {}).innerText || '');
    check('装备按盾牌筛选后搜「核心规则书」仍命中 14 条', gearSrc.indexOf('14 / 14') >= 0, gearSrc);
    await S.setValue('#compendium-search', '', 'input');
    await S.sleep(250);

    await S.click('.compendium-top [data-action="compendium-tab"][data-tab="bestiary"]');
    await S.sleep(320);
    const bestView = await S.eval(() => ({
      count: (document.querySelector('#compendium-count') || {}).innerText || '',
      subs: Array.from(document.querySelectorAll('#compendium-list .mob-card .entry-sub')).map(x => x.textContent || '')
    }));
    check('魔物 24 / 56 种并标注来源',
      bestView.count.indexOf('24 / 56') >= 0 && bestView.subs.length === 24 && bestView.subs.every(t => t.indexOf('核心规则书') >= 0),
      { count: bestView.count, first: bestView.subs.slice(0, 1) });
    await S.click('.compendium-filterbar [data-action="compendium-filter"][data-key="species"][data-value="野兽"]');
    await S.sleep(300);
    const beast = await S.eval(() => ({
      count: (document.querySelector('#compendium-count') || {}).innerText || '',
      subs: Array.from(document.querySelectorAll('#compendium-list .mob-card .entry-sub')).map(x => x.textContent || '')
    }));
    check('魔物按野兽筛选 8 / 8 种且都标注核心规则书', beast.count.indexOf('8 / 8') >= 0 && beast.subs.length === 8 && beast.subs.every(t => t.indexOf('核心规则书') >= 0), beast);

    await S.click('.compendium-top [data-action="compendium-tab"][data-tab="resources"]');
    await S.sleep(320);
    const resView = await S.eval(() => ({
      count: (document.querySelector('#compendium-count') || {}).innerText || '',
      tags: Array.from(document.querySelectorAll('#compendium-list .entry-tags')).map(x => x.textContent || '')
    }));
    check('职业资源首屏 24 条标注「来源 · 高度奇幻」',
      resView.count.indexOf('24 / 148') >= 0 && resView.tags.length === 24 && resView.tags.every(t => t.indexOf('来源 · 高度奇幻') >= 0),
      { count: resView.count, first: resView.tags.slice(0, 1) });
    await S.click('.compendium-filterbar [data-action="compendium-filter"][data-key="resourceClass"][data-value="死灵法师"]');
    await S.sleep(300);
    const resBonus = await S.eval(() => ({
      count: (document.querySelector('#compendium-count') || {}).innerText || '',
      tags: Array.from(document.querySelectorAll('#compendium-list .entry-tags')).map(x => x.textContent || '')
    }));
    check('死灵法师职业资源标注「来源 · 奖励内容」', resBonus.count.indexOf('1 / 1') >= 0 && resBonus.tags.length === 1 && resBonus.tags[0].indexOf('来源 · 奖励内容') >= 0, resBonus);
    await S.click('.compendium-filterbar [data-action="compendium-filter"][data-key="resourceClass"][data-value="变种人"]');
    await S.sleep(300);
    const resTech = await S.eval(() => ({
      count: (document.querySelector('#compendium-count') || {}).innerText || '',
      tags: Array.from(document.querySelectorAll('#compendium-list .entry-tags')).map(x => x.textContent || '')
    }));
    check('变种人职业资源标注「来源 · 科技奇幻」', resTech.count.indexOf('12 / 12') >= 0 && resTech.tags.length === 12 && resTech.tags.every(t => t.indexOf('来源 · 科技奇幻') >= 0), resTech.count);
    await S.click('.compendium-filterbar [data-action="compendium-filter"][data-key="resourceClass"][data-value="园艺师"]');
    await S.sleep(300);
    console.log('SHOT', await S.shot('check-09-resource-sources'));
    await S.click('.compendium-filterbar [data-action="compendium-filter"][data-key="resourceClass"][data-value="all"]');
    await S.sleep(250);

    // ---- 3d. 编辑器阿尔卡纳下拉的来源提示 ----
    await S.click('.nav-item[data-page="heroes"]');
    await S.sleep(350);
    await S.click('.sheet-actions [data-action="edit-hero"]');
    await S.waitFor("document.querySelector('.editor-panel')");
    await S.click('.editor-panel .tab[data-tab="arcana"]');
    await S.sleep(300);
    const arcOpts = await S.eval(() => Array.from(document.querySelectorAll('#editor-arcana-pick option')).map(o => o.textContent || ''));
    const arcNamed = arcOpts.filter(t => t.indexOf('核心规则书') >= 0);
    check('编辑器阿尔卡纳下拉 19 个图鉴选项都带来源', arcOpts.length === 21 && arcNamed.length === 19, arcOpts.slice(0, 3));
    await S.click('.editor-panel .modal-close');
    await S.sleep(300);

    // ---- 4. 手机布局 ----
    await S.setViewport({ width: 390, height: 844, mobile: true });
    await S.click('.nav-item[data-page="heroes"]');
    await S.sleep(350);
    await S.eval(() => { const card = Array.from(document.querySelectorAll('.roster-card')).filter(c => c.innerText.indexOf('体检与打印测试') >= 0)[0]; if (card) card.click(); });
    await S.sleep(300);
    const mobile = await S.eval(() => ({
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      printBtn: !!document.querySelector('.sheet-actions [data-action="hero-print"]'),
      copyBtn: !!document.querySelector('.sheet-actions [data-action="hero-copy-text"]'),
      actionsWidth: Math.round(document.querySelector('.sheet-actions').getBoundingClientRect().width),
      viewport: window.innerWidth
    }));
    check('手机端角色卡按钮不溢出且保留打印/复制入口', mobile.overflow <= 1 && mobile.printBtn && mobile.copyBtn && mobile.actionsWidth <= mobile.viewport, mobile);
    await S.eval(() => { const el = document.querySelector('.sheet'); if (el) el.scrollIntoView({ block: 'start' }); });
    await S.sleep(300);
    console.log('SHOT', await S.shot('check-05-mobile-sheet'));

    await S.click('.nav-item[data-page="compendium"]');
    await S.sleep(350);
    await S.click('.compendium-top [data-action="compendium-tab"][data-tab="classes"]');
    await S.sleep(320);
    const mobileComp = await S.eval(() => ({
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      chips: document.querySelectorAll('.compendium-filterbar [data-key="classSource"]').length,
      topWidth: Math.round(document.querySelector('.compendium-top').getBoundingClientRect().width),
      viewport: window.innerWidth
    }));
    const mobileCompChips = await S.eval(() => Array.from(document.querySelectorAll('.compendium-filterbar [data-key="classSource"]')).map(b => b.innerText.trim()));
    check('手机端职业来源筛选（6 个按钮）不横向溢出', mobileComp.overflow <= 1 && mobileComp.chips === 6 && mobileCompChips.indexOf('奖励内容') >= 0 && mobileComp.topWidth <= mobileComp.viewport, { mobileComp, mobileCompChips });
    console.log('SHOT', await S.shot('check-06-mobile-compendium'));

    console.log('ERRORS', JSON.stringify(S.errors, null, 2));
    console.log('CONSOLE', JSON.stringify(S.consoleErrors, null, 2));
    console.log('RESULT passed=' + pass + ' failed=' + fail);
    if (fail) process.exitCode = 1;
  } catch (err) {
    console.error('CHECK-SHEET FLOW FAILED', err);
    try { console.log('SHOT-ERR', await S.shot('check-error')); } catch (e) {}
    process.exitCode = 1;
  } finally {
    await S.close();
  }
})();
