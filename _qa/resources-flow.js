'use strict';
/* 职业资源流程：资料库「职业资源」页签、职业卡关联、编辑器记录、角色卡展示与持久化 */
const { createSession } = require('./lib');

let pass = 0;
let fail = 0;
function check(label, ok, extra) {
  if (ok) { pass += 1; console.log('PASS', label); }
  else { fail += 1; console.log('FAIL', label, extra === undefined ? '' : JSON.stringify(extra)); }
}

const HERO_A_CLASSES = ['符印使', '咏唱师', '舞者', '变种人', '念力师'];
const HERO_B_CLASSES = ['园艺师', '唤灵师', '美食家', '死灵法师', '商人'];
const CLICKS_A = [['sigils', '咒缚符印'], ['tones', '火焰'], ['timbres', '沉静'], ['dances', '天使之舞'], ['beastForms', '两栖型'], ['psychicGifts', '大气念动']];

/* 规则书：非精通职业（职业等级 < 10）最多 3 个。要加第 4、5 个职业，先把一个职业练到 10 级（精通）。 */
async function masterFirstUnmastered(S) {
  for (let step = 0; step < 14; step++) {
    const status = await S.eval(() => {
      const cards = Array.from(document.querySelectorAll('.class-card'));
      const targets = cards.filter(c => {
        const lv = c.querySelector('.class-level');
        return lv && lv.innerText.indexOf('已精通') < 0;
      });
      if (!targets.length) return 'all-done';
      const card = targets[0];
      const plus = Array.from(card.querySelectorAll('[data-action="editor-skill"][data-delta="1"]')).filter(b => !b.disabled)[0];
      if (!plus) return 'stuck';
      plus.click();
      return 'clicked';
    });
    if (status !== 'clicked') return status;
    await S.sleep(70);
  }
  return 'timeout';
}

async function makeBlankHero(S, name, classes) {
  await S.click('#page .head-actions [data-action="new-hero-blank"]');
  await S.waitFor("document.querySelector('.editor-panel')");
  await S.setValue('#editor-name', name, 'input');
  await S.click('.modal-subbar .tab[data-tab="classes"]');
  await S.sleep(250);
  for (const cls of classes) {
    const hasSelect = await S.eval(() => !!document.querySelector('#editor-class-select'));
    if (!hasSelect) {
      const mastered = await masterFirstUnmastered(S);
      if (mastered !== 'all-done' && mastered !== 'stuck') await S.sleep(150);
    }
    await S.setValue('#editor-class-select', cls, 'change');
    await S.click('[data-action="editor-add-class"]');
    await S.sleep(140);
  }
  await S.sleep(250);
}

(async () => {
  const S = await createSession({ name: 'resources' });
  try {
    await S.navigate(S.url);
    await S.waitFor("document.querySelector('#page .hero-banner')");
    await S.click('.nav-item[data-page="heroes"]');
    await S.sleep(250);

    // ---- 1. 英雄 A：符印使 / 咏唱师 / 舞者 / 变种人 / 念力师 ----
    await makeBlankHero(S, '职业资源测试', HERO_A_CLASSES);
    const editorA = await S.eval(() => ({
      labels: Array.from(document.querySelectorAll('.resource-block .resource-block-head b')).map(b => b.innerText.trim()),
      chipCount: document.querySelectorAll('.resource-chips .seg-btn').length,
      hasBrain: !!document.querySelector('#resource-brainClock')
    }));
    const labelsA = ['符印', '调式', '音色', '舞蹈', '野兽形态', '念力天赋', '脑波命刻'];
    check('编辑器职业页签出现 A 组职业的资源记录区', labelsA.every(t => editorA.labels.some(l => l.indexOf(t) === 0)), editorA.labels);
    check('A 组资源记录区含勾选与脑波命刻数字控件', editorA.chipCount >= 60 && editorA.hasBrain, editorA);

    for (const [key, name] of CLICKS_A) {
      await S.click('[data-action="editor-resource-toggle"][data-key="' + key + '"][data-name="' + name + '"]');
      await S.sleep(140);
    }
    await S.setValue('#resource-brainClock', '2', 'input');
    await S.sleep(200);
    const activeA = await S.eval(() => ({
      chips: Array.from(document.querySelectorAll('.resource-chips .seg-btn.active')).map(b => b.innerText.trim()),
      brain: document.querySelector('#resource-brainClock').value
    }));
    check('A 组勾选的 6 项资源保持高亮', activeA.chips.length === 6 && activeA.chips.some(c => c.indexOf('咒缚') >= 0) && activeA.chips.indexOf('大气念动') >= 0, activeA.chips);
    check('脑波命刻输入写入草稿', activeA.brain === '2', activeA.brain);
    await S.eval(() => { const b = document.querySelector('.resource-block'); if (b) b.scrollIntoView({ block: 'center' }); });
    await S.sleep(250);
    console.log('SHOT', await S.shot('resource-01-editor'));

    await S.click('[data-action="editor-save"]');
    await S.waitFor("!document.querySelector('.editor-panel')");
    await S.sleep(400);
    const savedA = await S.eval(() => {
      const st = window.FUApp.getState();
      const h = st.heroes.filter(x => x.name === '职业资源测试')[0];
      return {
        count: st.heroes.length,
        classes: h ? h.classes.map(c => c.name) : [],
        resources: h ? h.resources : null,
        rows: Array.from(document.querySelectorAll('.resource-sheet-row')).map(r => r.innerText.replace(/\s+/g, ' '))
      };
    });
    const resA = savedA.resources || {};
    check('英雄 A 保存后资源随存档保留', savedA.count === 4 && Array.isArray(resA.sigils) && resA.sigils[0] === '咒缚符印' &&
      resA.dances[0] === '天使之舞' && resA.tones[0] === '火焰' && resA.timbres[0] === '沉静' &&
      resA.beastForms[0] === '两栖型' && resA.psychicGifts[0] === '大气念动', savedA.resources);
    check('A 组数值池随存档保留（脑波命刻 2）', resA.brainClock === 2, resA);
    const sheetA = savedA.rows.join(' | ');
    check('英雄 A 角色卡「职业资源」卡显示已选资源与脑波命刻',
      sheetA.indexOf('符印') >= 0 && sheetA.indexOf('咒缚') >= 0 && sheetA.indexOf('脑波命刻') >= 0 && sheetA.indexOf('2 / 4 格') >= 0 &&
      sheetA.indexOf('调式') >= 0 && sheetA.indexOf('火焰') >= 0 && sheetA.indexOf('野兽形态') >= 0 && sheetA.indexOf('两栖型') >= 0, savedA.rows);

    // ---- 2. 英雄 B：园艺师 / 唤灵师 / 美食家 / 死灵法师 / 商人 ----
    await makeBlankHero(S, '职业资源测试二', HERO_B_CLASSES);
    const editorB = await S.eval(() => ({
      labels: Array.from(document.querySelectorAll('.resource-block .resource-block-head b')).map(b => b.innerText.trim()),
      hasFood: !!document.querySelector('.resource-ingredient-grid'),
      hasNecro: !!document.querySelector('#resource-necroPoints'),
      hasTrade: !!document.querySelector('#resource-tradePoints'),
      hint: document.body.innerText.indexOf('祈唤不单独学习') >= 0
    }));
    const labelsB = ['魔种', '食材', '悼亡点', '贸易点'];
    check('编辑器职业页签出现 B 组职业的资源记录区', labelsB.every(t => editorB.labels.some(l => l.indexOf(t) >= 0)), editorB.labels);
    check('B 组含食材计数、悼亡点、贸易点与祈唤说明', editorB.hasFood && editorB.hasNecro && editorB.hasTrade && editorB.hint, editorB);

    await S.click('[data-action="editor-resource-toggle"][data-key="seeds"][data-name="极地水仙"]');
    await S.sleep(140);
    await S.setValue('#resource-necroPoints', '3', 'input');
    await S.setValue('#resource-tradePoints', '4', 'input');
    await S.setValue('#resource-ingredients-bitter', '2', 'input');
    await S.setValue('#resource-ingredients-sweet', '1', 'input');
    await S.sleep(200);
    await S.eval(() => { const b = document.querySelector('.resource-ingredient-grid'); if (b) b.scrollIntoView({ block: 'center' }); });
    await S.sleep(250);
    console.log('SHOT', await S.shot('resource-02b-editor-numbers'));
    await S.click('[data-action="editor-save"]');
    await S.waitFor("!document.querySelector('.editor-panel')");
    await S.sleep(400);

    const savedB = await S.eval(() => {
      const st = window.FUApp.getState();
      const h = st.heroes.filter(x => x.name === '职业资源测试二')[0];
      return {
        count: st.heroes.length,
        resources: h ? h.resources : null,
        rows: Array.from(document.querySelectorAll('.resource-sheet-row')).map(r => r.innerText.replace(/\s+/g, ' '))
      };
    });
    const resB = savedB.resources || {};
    check('英雄 B 保存后资源与数值池随存档保留', savedB.count === 5 && Array.isArray(resB.seeds) && resB.seeds[0] === '极地水仙' &&
      resB.brainClock === 0 && resB.necroPoints === 3 && resB.tradePoints === 4 &&
      resB.ingredients && resB.ingredients.bitter === 2 && resB.ingredients.sweet === 1 && resB.ingredients.salty === 0, resB);
    const sheetB = savedB.rows.join(' | ');
    check('英雄 B 角色卡显示魔种、食材、悼亡点、贸易点与祈唤说明',
      sheetB.indexOf('魔种') >= 0 && sheetB.indexOf('极地水仙') >= 0 && sheetB.indexOf('悼亡点') >= 0 && sheetB.indexOf('3') >= 0 &&
      sheetB.indexOf('贸易点') >= 0 && sheetB.indexOf('4') >= 0 && sheetB.indexOf('食材') >= 0 && sheetB.indexOf('苦 2') >= 0 &&
      sheetB.indexOf('甜 1') >= 0 && sheetB.indexOf('祈唤') >= 0, savedB.rows);
    console.log('SHOT', await S.shot('resource-02-sheet', { fullPage: true }));

    // ---- 3. 重新载入后仍保留 ----
    await S.reload();
    await S.waitFor("document.querySelector('.sidebar')");
    await S.sleep(350);
    await S.click('.nav-item[data-page="heroes"]');
    await S.sleep(300);
    await S.eval(() => {
      const card = Array.from(document.querySelectorAll('.roster-card')).filter(c => c.innerText.indexOf('职业资源测试') >= 0 && c.innerText.indexOf('职业资源测试二') < 0)[0];
      if (card) card.click();
    });
    await S.sleep(300);
    const afterReload = await S.eval(() => {
      const h = window.FUApp.getState().heroes.filter(x => x.name === '职业资源测试')[0];
      return {
        rows: Array.from(document.querySelectorAll('.resource-sheet-row')).map(r => r.innerText.replace(/\s+/g, ' ')),
        sigils: h ? h.resources.sigils : null,
        brain: h ? h.resources.brainClock : null
      };
    });
    check('重新载入后资源记录仍显示在角色卡', afterReload.sigils && afterReload.sigils.some(s => s.indexOf('咒缚') >= 0) &&
      afterReload.brain === 2 && afterReload.rows.some(r => r.indexOf('脑波命刻') >= 0), afterReload);

    // ---- 4. 资料库：职业资源页签、筛选、搜索与职业卡关联 ----
    await S.click('.nav-item[data-page="compendium"]');
    await S.sleep(350);
    const tabs = await S.eval(() => Array.from(document.querySelectorAll('.compendium-tabs .tab')).map(t => t.innerText.replace(/\s+/g, ' ')));
    check('资料库出现「职业资源」页签并显示 148 条', tabs.some(t => t.indexOf('职业资源') >= 0 && t.indexOf('148') >= 0), tabs);

    await S.click('.compendium-tabs .tab[data-tab="resources"]');
    await S.sleep(350);
    const first = await S.eval(() => ({
      count: document.querySelector('#compendium-count').innerText,
      cards: document.querySelectorAll('#compendium-list .entry-card').length,
      filters: Array.from(document.querySelectorAll('.compendium-filterbar [data-key="resourceClass"]')).map(b => b.dataset.value),
      firstCard: document.querySelector('#compendium-list .entry-card').innerText.replace(/\s+/g, ' ')
    }));
    check('职业资源页签默认显示 24 / 148 条', first.count.indexOf('24 / 148') >= 0 && first.cards === 24, first.count);
    check('职业筛选包含 15 个职业', first.filters.length === 16 && first.filters.indexOf('舞者') >= 0 && first.filters.indexOf('修补匠') >= 0, first.filters);
    check('资源卡片包含职业与类别', first.firstCard.indexOf('符印使') >= 0 && first.firstCard.indexOf('符印') >= 0, first.firstCard);

    await S.click('.compendium-filterbar [data-action="compendium-filter"][data-key="resourceClass"][data-value="舞者"]');
    await S.sleep(300);
    const dance = await S.eval(() => ({
      count: document.querySelector('#compendium-count').innerText,
      cards: document.querySelectorAll('#compendium-list .entry-card').length,
      allDance: Array.from(document.querySelectorAll('#compendium-list .entry-card')).every(c => c.innerText.indexOf('舞蹈') >= 0)
    }));
    check('按舞者筛选只显示 17 条舞蹈', dance.count.indexOf('17 / 17') >= 0 && dance.cards === 17 && dance.allDance, dance);
    console.log('SHOT', await S.shot('resource-03-compendium'));

    await S.click('.compendium-filterbar [data-action="compendium-filter"][data-key="resourceClass"][data-value="all"]');
    await S.sleep(250);
    await S.setValue('#compendium-search', '符印', 'input');
    await S.sleep(300);
    const sigilSearch = await S.eval(() => ({
      count: document.querySelector('#compendium-count').innerText,
      cards: document.querySelectorAll('#compendium-list .entry-card').length,
      allSigil: Array.from(document.querySelectorAll('#compendium-list .entry-card')).every(c => c.innerText.indexOf('符印') >= 0)
    }));
    check('搜索「符印」只显示 19 条符印', sigilSearch.count.indexOf('19 / 19') >= 0 && sigilSearch.cards === 19 && sigilSearch.allSigil, sigilSearch);

    await S.setValue('#compendium-search', '调式', 'input');
    await S.sleep(300);
    const toneSearch = await S.eval(() => ({
      count: document.querySelector('#compendium-count').innerText,
      cards: Array.from(document.querySelectorAll('#compendium-list .entry-card')).map(c => c.innerText.replace(/\s+/g, ' '))
    }));
    check('搜索「调式」命中 15 条（8 调式 + 7 音色）且调式卡片带对应数值',
      toneSearch.count.indexOf('15 / 15') >= 0 && toneSearch.cards.length === 15 &&
      toneSearch.cards.filter(t => t.indexOf('咏唱师 · 调式') >= 0).length === 8 &&
      toneSearch.cards.some(t => t.indexOf('火焰') >= 0 && t.indexOf('火系') >= 0),
      { count: toneSearch.count, len: toneSearch.cards.length, tones: toneSearch.cards.filter(t => t.indexOf('咏唱师 · 调式') >= 0).length });

    await S.setValue('#compendium-search', '', 'input');
    await S.sleep(250);
    await S.click('.compendium-tabs .tab[data-tab="classes"]');
    await S.sleep(350);
    await S.eval(() => {
      const d = Array.from(document.querySelectorAll('#compendium-list details.class-details')).filter(x => x.querySelector('.entry-name') && x.querySelector('.entry-name').innerText === '符印使')[0];
      if (d) d.open = true;
    });
    await S.sleep(200);
    const linkExists = await S.eval(() => !!document.querySelector('[data-action="compendium-resources-class"][data-class="符印使"]'));
    check('职业卡上有「查看职业资源」入口', linkExists);
    await S.click('[data-action="compendium-resources-class"][data-class="符印使"]');
    await S.sleep(350);
    const linked = await S.eval(() => ({
      activeTab: document.querySelector('.compendium-tabs .tab.active').dataset.tab,
      count: document.querySelector('#compendium-count').innerText,
      activeFilter: document.querySelector('.compendium-filterbar [data-key="resourceClass"].active') ? document.querySelector('.compendium-filterbar [data-key="resourceClass"].active').innerText.trim() : ''
    }));
    check('从职业卡跳转到已筛选的职业资源页签', linked.activeTab === 'resources' && linked.count.indexOf('19 / 19') >= 0 && linked.activeFilter === '符印使', linked);

    // ---- 5. 手机布局：编辑器与资料库不横向溢出 ----
    await S.setViewport({ width: 390, height: 844, mobile: true });
    await S.click('.nav-item[data-page="heroes"]');
    await S.sleep(300);
    await S.eval(() => {
      const card = Array.from(document.querySelectorAll('.roster-card')).filter(c => c.innerText.indexOf('职业资源测试二') >= 0)[0];
      if (card) card.click();
    });
    await S.sleep(250);
    await S.click('.sheet-actions [data-action="edit-hero"]');
    await S.waitFor("document.querySelector('.editor-panel')");
    await S.click('.modal-subbar .tab[data-tab="classes"]');
    await S.sleep(300);
    const mobileEditor = await S.eval(() => ({
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      cols: getComputedStyle(document.querySelector('.resource-ingredient-grid')).gridTemplateColumns,
      blockWidth: Math.round(document.querySelector('.resource-block').getBoundingClientRect().width),
      viewport: window.innerWidth
    }));
    check('手机端编辑器资源记录区不横向溢出（食材两列）', mobileEditor.overflow <= 1 && mobileEditor.blockWidth <= mobileEditor.viewport &&
      mobileEditor.cols.split(' ').length === 2, mobileEditor);
    await S.eval(() => { const b = document.querySelector('.resource-ingredient-grid'); if (b) b.scrollIntoView({ block: 'center' }); });
    await S.sleep(250);
    console.log('SHOT', await S.shot('resource-04-mobile-editor'));

    await S.click('.modal-close');
    await S.sleep(300);
    if (await S.eval(() => !!document.querySelector('[data-action="confirm-accept"]'))) {
      await S.click('[data-action="confirm-accept"]');
      await S.sleep(300);
    }
    await S.click('.nav-item[data-page="compendium"]');
    await S.sleep(300);
    await S.click('.compendium-tabs .tab[data-tab="resources"]');
    await S.sleep(350);
    const mobileComp = await S.eval(() => ({
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      cards: document.querySelectorAll('#compendium-list .entry-card').length,
      width: Math.round(document.querySelector('#compendium-list .entry-card').getBoundingClientRect().width),
      viewport: window.innerWidth
    }));
    check('手机端职业资源页签不横向溢出', mobileComp.overflow <= 1 && mobileComp.cards === 24 && mobileComp.width <= mobileComp.viewport, mobileComp);
    console.log('SHOT', await S.shot('resource-05-mobile-compendium'));

    console.log('ERRORS', JSON.stringify(S.errors, null, 2));
    console.log('CONSOLE', JSON.stringify(S.consoleErrors, null, 2));
    console.log('RESULT passed=' + pass + ' failed=' + fail);
    if (fail) process.exitCode = 1;
  } catch (err) {
    console.error('RESOURCES FLOW FAILED', err);
    try { console.log('SHOT-ERR', await S.shot('resource-error')); } catch (e) {}
    process.exitCode = 1;
  } finally {
    await S.close();
  }
})();
