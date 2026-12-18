'use strict';
/* 规则书对齐回归：旧译名英雄存档迁移、资料库职业卡与技能上限。 */
const { createSession } = require('./lib');

(async () => {
  const S = await createSession({ name: 'rulebook' });
  const fails = [];
  const check = function (cond, label, extra) {
    if (cond) console.log('ok - ' + label);
    else {
      fails.push(label);
      console.log('FAIL - ' + label + (extra === undefined ? '' : ' :: ' + JSON.stringify(extra)));
    }
  };
  try {
    await S.navigate(S.url);
    await S.waitFor("document.querySelector('.nav-item[data-page=\"heroes\"]')");

    // 注入一份旧译名存档：旧职业名 + 旧技能名
    await S.eval(() => {
      const fu = window.buildFU(window.FU_DATA);
      const st = fu.initialState();
      st.heroes.push({
        id: 'legacy-name-test', name: '旧译名测试', identity: 'QA', origin: 'QA', theme: '希望',
        attrs: { dex: 8, ins: 8, mig: 8, wlp: 8 },
        classes: [
          { name: '元素使', ranks: { '元素魔法': 2, '以械引咒': 2 } },
          { name: '博学家', ranks: { '灵光洞见': 2 } },
          { name: '浪客', ranks: { '阴狠手段': 2 } }
        ],
        gear: { weapons: ['法杖'], armor: '无甲', shield: null, startingFunds: 0, extraSpend: 0 },
        state: { hp: 10, mp: 10, ip: 0, fp: 0 },
        spells: [], heroicSkills: [], quirks: [], bonds: [], notes: ''
      });
      localStorage.setItem('fu-adventure-toolbox-v1', JSON.stringify(st));
      localStorage.setItem('fu-adventure-toolbox-v1:meta', JSON.stringify({ savedAt: Date.now() }));
    });
    await S.reload();
    await S.click('.nav-item[data-page="heroes"]');
    await S.sleep(320);

    const heroId = await S.eval(() => {
      const card = Array.from(document.querySelectorAll('.roster-card[data-hero-id]')).find(c => c.innerText.indexOf('旧译名测试') >= 0);
      return card ? card.dataset.heroId : null;
    });
    check(heroId === 'legacy-name-test', '旧译名英雄存档仍能载入名册', heroId);

    if (heroId) {
      await S.click('.roster-card[data-hero-id="' + heroId + '"]');
      await S.sleep(360);
      const sheet = await S.eval(() => ({
        tags: Array.from(document.querySelectorAll('.sheet-tags .chip')).map(e => e.innerText.trim()),
        text: document.querySelector('#page').innerText
      }));
      console.log('SHEET TAGS', sheet.tags);
      check(sheet.tags.indexOf('元素师 4') >= 0, '旧「元素使」迁移为「元素师 4」', sheet.tags);
      check(sheet.tags.indexOf('博学士 2') >= 0, '旧「博学家」迁移为「博学士 2」', sheet.tags);
      check(sheet.tags.indexOf('游荡者 2') >= 0, '旧「浪客」迁移为「游荡者 2」', sheet.tags);
      check(!/元素使|博学家|浪客|以械引咒|灵光洞见|阴狠手段/.test(sheet.text), '角色卡不再出现旧职业名/旧技能名');
      console.log('SHOT', await S.shot('rulebook-01-legacy-migrated'));

      // 打开编辑器：职业卡里的技能名、等级与上限
      await S.click('.sheet-actions [data-action="edit-hero"]');
      await S.waitFor("document.querySelector('.editor-panel')");
      await S.click('.modal-subbar .tab[data-tab="classes"]');
      await S.sleep(260);
      const editor = await S.eval(() => ({
        titles: Array.from(document.querySelectorAll('.class-card .class-card-title')).map(e => e.innerText.trim()),
        skills: Array.from(document.querySelectorAll('.class-card .skill-row')).map(r => ({
          name: r.querySelector('.skill-name').innerText.replace(/\s*Lv\.\d+\s*$/, '').trim(),
          max: r.querySelector('.skill-max').innerText.trim(),
          rank: r.querySelector('.step-value').innerText.trim()
        })),
        addOptions: Array.from(document.querySelectorAll('#editor-class-select option')).map(o => o.innerText.trim()),
        text: document.querySelector('#editor-body').innerText
      }));
      console.log('EDITOR CLASSES', editor.titles, editor.skills.filter(s => s.rank !== '0'));
      check(editor.titles.join(',') === '元素师,博学士,游荡者', '编辑器职业卡显示规则书新名', editor.titles);
      const names = editor.skills.map(s => s.name);
      check(names.indexOf('咒语之刃') >= 0 && names.indexOf('灵光一闪') >= 0 && names.indexOf('偷袭') >= 0 && names.indexOf('元素学派仪式') >= 0, '编辑器技能行显示规则书新名', names);
      const bladeRow = editor.skills.find(s => s.name === '咒语之刃');
      check(!!bladeRow && bladeRow.rank === '2' && bladeRow.max === '上限 3', '旧「以械引咒 2」迁移为「咒语之刃 2」且上限 3', bladeRow);
      check(editor.addOptions.indexOf('元素使') < 0 && editor.addOptions.indexOf('浪客') < 0 && editor.addOptions.indexOf('拟兽使') < 0, '添加职业下拉不再出现旧职业名');
      check(!/元素使|博学家|浪客|以械引咒|灵光洞见|阴狠手段/.test(editor.text), '编辑器不再出现旧职业名/旧技能名');
      console.log('SHOT', await S.shot('rulebook-01b-editor-classes'));
      await S.click('.modal-head [data-action="modal-close"]');
      await S.sleep(260);
    }

    // 资料库职业卡：名称、技能列表、上限、描述引用
    await S.click('.nav-item[data-page="compendium"]');
    await S.waitFor("document.querySelector('#compendium-count')");
    await S.setValue('#compendium-search', '元素师', 'input');
    await S.sleep(320);
    await S.eval(() => { const s = document.querySelector('#compendium-list .class-details summary'); if (s) s.click(); });
    await S.sleep(280);
    const element = await S.eval(() => {
      const d = document.querySelector('#compendium-list .class-details');
      if (!d) return null;
      return {
        name: d.querySelector('.entry-name').innerText,
        skills: Array.from(d.querySelectorAll('.skill-compendium-row')).map(r => ({
          name: r.querySelector('b').innerText,
          tag: r.querySelector('.tag').innerText
        })),
        text: d.innerText
      };
    });
    check(!!element && element.name === '元素师', '资料库可搜索并展开「元素师」', element && element.name);
    if (element) {
      const names = element.skills.map(s => s.name).join(',');
      check(names === '灾难,元素魔法,魔法炮击,元素学派仪式,咒语之刃', '元素师 5 个技能与规则书名称一致', names);
      const blade = element.skills.find(s => s.name === '咒语之刃');
      check(!!blade && blade.tag === '最高 3 级', '咒语之刃上限为 3 级（v1.1）', blade);
      check(element.text.indexOf('元素师法术') >= 0, '咒语之刃描述引用新职业名「元素师」');
    }
    console.log('SHOT', await S.shot('rulebook-02-compendium-class'));

    // 旧技能名搜索不应再命中（技能名与描述已统一）
    await S.setValue('#compendium-search', '以械引咒', 'input');
    await S.sleep(320);
    const oldHits = await S.eval(() => document.querySelectorAll('#compendium-list .class-details').length);
    check(oldHits === 0, '旧技能名「以械引咒」不再出现在资料库搜索结果', oldHits);
    await S.setValue('#compendium-search', '', 'input');

    // 卡牌大师：v1.1 重做后的技能名与上限
    await S.setValue('#compendium-search', '卡牌大师', 'input');
    await S.sleep(320);
    await S.eval(() => { const s = document.querySelector('#compendium-list .class-details summary'); if (s) s.click(); });
    await S.sleep(280);
    const cards = await S.eval(() => {
      const d = document.querySelector('#compendium-list .class-details');
      if (!d) return null;
      return Array.from(d.querySelectorAll('.skill-compendium-row')).map(r => ({
        name: r.querySelector('b').innerText,
        tag: r.querySelector('.tag').innerText
      }));
    });
    console.log('CARD MASTER SKILLS', cards);
    const cardMap = {};
    (cards || []).forEach(s => { cardMap[s.name] = s.tag; });
    check(cardMap['大还是小'] === '最高 5 级', '大还是小上限 5 级（v1.1）', cardMap['大还是小']);
    check(cardMap['再调度'] === '最高 2 级', '再调度上限 2 级（v1.1）', cardMap['再调度']);
    check(cardMap['陷阱卡'] === '最高 2 级', '陷阱卡上限 2 级（v1.1）', cardMap['陷阱卡']);

    // 死灵法师 v1.1 上限
    await S.setValue('#compendium-search', '死灵法师', 'input');
    await S.sleep(320);
    await S.eval(() => { const s = document.querySelector('#compendium-list .class-details summary'); if (s) s.click(); });
    await S.sleep(280);
    const necro = await S.eval(() => Array.from(document.querySelectorAll('#compendium-list .class-details .skill-compendium-row')).map(r => ({
      name: r.querySelector('b').innerText,
      tag: r.querySelector('.tag').innerText
    })));
    console.log('NECROMANCER SKILLS', necro);
    const necroMap = {};
    (necro || []).forEach(s => { necroMap[s.name] = s.tag; });
    check(necroMap['恐惧为钥'] === '最高 5 级', '恐惧为钥上限 5 级（v1.1）', necroMap['恐惧为钥']);
    check(necroMap['丧钟为谁而鸣'] === '最高 5 级', '丧钟为谁而鸣上限 5 级（v1.1）', necroMap['丧钟为谁而鸣']);

    // 手机 390：旧名迁移后的角色卡不出横向溢出
    await S.click('.nav-item[data-page="heroes"]');
    await S.sleep(300);
    if (heroId) {
      await S.click('.roster-card[data-hero-id="' + heroId + '"]');
      await S.sleep(300);
    }
    await S.setViewport({ width: 390, height: 844, mobile: true });
    await S.sleep(300);
    const overflow = await S.eval(() => ({
      docScrollW: document.documentElement.scrollWidth,
      bodyScrollW: document.body.scrollWidth,
      inner: window.innerWidth
    }));
    check(overflow.docScrollW <= 390 && overflow.bodyScrollW <= 390, '手机 390 角色卡无横向溢出', overflow);
    console.log('SHOT', await S.shot('rulebook-03-mobile-legacy'));

    check(S.errors.length === 0, '无页面异常', S.errors);
    check(S.consoleErrors.length === 0, '无控制台错误', S.consoleErrors);
    console.log('\nSUMMARY: ' + (fails.length ? fails.length + ' FAILED' : 'ALL PASSED'));
    if (fails.length) process.exitCode = 1;
  } finally {
    await S.close();
  }
})().catch((err) => { console.error(err); process.exit(1); });
