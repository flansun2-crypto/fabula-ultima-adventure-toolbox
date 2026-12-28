/* 核心规则回归测试：node test_core.js */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'data.json'), 'utf8'));
const { buildFU } = require('./core.js');
const FU = buildFU(data);

let passed = 0;
let failed = 0;
function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log('  ok   ' + name);
  } catch (err) {
    failed += 1;
    console.log('  FAIL ' + name);
    console.log('       ' + String(err && err.stack || err).split('\n').slice(0, 6).join('\n       '));
  }
}
function eq(a, b, msg) {
  assert.deepStrictEqual(a, b, msg);
}

function findProfile(unit, name) {
  return unit.profiles.find(function (p) { return p.name === name; });
}
function makeHero(over) {
  const base = {
    id: 'test-hero', name: '测试员', identity: '', origin: '', theme: '希望',
    attrs: { dex: 12, ins: 12, mig: 12, wlp: 12 },
    classes: [{ name: '元素师', ranks: { '元素魔法': 1 } }],
    spells: [], heroicSkills: [], quirks: [],
    gear: { weapons: [], armor: '无甲', shield: null, startingFunds: 0, extraSpend: 0 },
    extra: { hp: 0, mp: 0, ip: 0, pdef: 0, mdef: 0, init: 0 },
    bonds: [], notes: ''
  };
  return FU.normalizeHero(Object.assign(base, over || {}));
}
function makeDummy(over) {
  const m = Object.assign({
    id: 'dummy', name: '训练木桩', level: 5, species: '构装体',
    stats: { dex: 8, ins: 8, mig: 8, wlp: 8, hp: 200, mp: 100, init: 5 },
    def: 0, mdef: 0,
    attacks: [{ name: '木桩拍击', attrs: ['MIG', 'MIG'], hitBonus: 0, hrBonus: 5, damageType: '物理', description: '物理伤害', noDamage: false }],
    traits: [], specialRules: '', spells: []
  }, over || {});
  const u = FU.createFoeUnit(m, { id: m.id });
  u.hp = u.maxHp;
  u.mp = u.maxMp;
  return u;
}

console.log('\n[1] 数据包完整性');
test('数据包计数', function () {
  eq(data.classes.length, 28);
  eq(data.spells.length, 38);
  eq(data.arcana.length, 19);
  eq(data.heroSkills.length, 115);
  eq(data.quirks.length, 46);
  eq(data.equipment.length, 95);
  eq(data.equipment.filter(function (e) { return !e.rare; }).length, 32);
  eq(data.equipment.filter(function (e) { return e.kind === 'accessory'; }).length, 29);
  eq(data.equipment.filter(function (e) { return e.kind === 'armor' && e.rare; }).length, 22);
  eq(data.equipment.filter(function (e) { return e.kind === 'shield' && e.rare; }).length, 12);
  eq(data.traits.weapon.length, 16);
  eq(data.traits.armor.length, 13);
  eq(data.traits.accessory.length, 17);
  eq(data.bestiary.length, 56);
  eq(data.classes.reduce(function (s, c) { return s + c.skills.length; }, 0), 140);
  eq(data.classes.every(function (c) { return c.skills.every(function (s) { return !!s.desc; }); }), true);
  eq(data.spells.filter(function (s) { return s.attack; }).length, 21);
  eq(data.bestiary.reduce(function (s, b) { return s + b.attacks.length; }, 0), 78);
});
test('索引与职业资料', function () {
  eq(FU.classList.length, 28);
  eq(FU.classByName.get('武器大师').fixed.hp, 5);
  eq(FU.classByName.get('元素师').fixed.mp, 5);
  eq(FU.classByName.get('死灵法师').options.length, 2);
  eq(FU.weaponByName.get('刺剑').req, '近战武器');
  eq(FU.mobByName.get('灰吼').level, 5);
});
test('规则书校正：技能上限与名称', function () {
  function skillOf(cls, sk) {
    return FU.classByName.get(cls).skills.find(function (s) { return s.name === sk; });
  }
  eq(skillOf('元素师', '咒语之刃').max, 3);
  eq(skillOf('死灵法师', '恐惧为钥').max, 5);
  eq(skillOf('死灵法师', '丧钟为谁而鸣').max, 5);
  eq(skillOf('卡牌大师', '大还是小').max, 5);
  eq(skillOf('卡牌大师', '再调度').max, 2);
  eq(skillOf('卡牌大师', '陷阱卡').max, 2);
  eq(skillOf('唤灵师', '涟漪').max, 5);
  eq(skillOf('元素师', '咒语之刃').desc.indexOf('元素师法术') >= 0, true);
  eq(skillOf('狂怒斗士', '忍耐').desc.indexOf('5+') >= 0, true);
  eq(skillOf('旅人', '忠实伙伴').desc.indexOf('你等级的一半') >= 0, true);
  eq(skillOf('游荡者', '灵魂窃取').desc.indexOf('你能看见的敌人') >= 0, true);
  eq(skillOf('吟唱者', '谴责').desc.indexOf('听见且能够理解') >= 0, true);
});

console.log('\n[2] 检定');
test('普通成功与半值', function () {
  const r = FU.rollCheck({ dice: [8, 10], fixedDice: [7, 4], mod: 2, dl: 13 });
  eq(r.total, 13);
  eq(r.success, true);
  eq(r.outcome, 'success');
  eq(r.hr, 7);
});
test('大成功是两骰同点且 ≥6，不是只有双6', function () {
  const r55 = FU.rollCheck({ dice: [8, 10], fixedDice: [5, 5], dl: 20 });
  eq(r55.crit, false);
  eq(r55.success, false);
  const r66 = FU.rollCheck({ dice: [8, 10], fixedDice: [6, 6], dl: 20 });
  eq(r66.crit, true);
  eq(r66.success, true);
  eq(r66.total, 12);
  const r12 = FU.rollCheck({ dice: [12, 12], fixedDice: [12, 12], dl: 99 });
  eq(r12.crit, true);
  eq(r12.success, true);
});
test('大失败是双1，自动失败并覆盖难度', function () {
  const r = FU.rollCheck({ dice: [8, 8], fixedDice: [1, 1], mod: 99, dl: 2 });
  eq(r.fumble, true);
  eq(r.crit, false);
  eq(r.success, false);
  eq(r.outcome, 'fumble');
});
test('自由检定不设 DL：只出总计，不判成败；大成功与大失败照常', function () {
  const r = FU.rollCheck({ dice: [8, 10], fixedDice: [7, 4], mod: 2, dl: 30, free: true });
  eq(r.free, true);
  eq(r.dl, null);
  eq(r.total, 13);
  eq(r.success, null);
  eq(r.outcome, 'free');
  const crit = FU.rollCheck({ dice: [8, 10], fixedDice: [6, 6], dl: 30, free: true });
  eq(crit.crit, true);
  eq(crit.success, true);
  eq(crit.outcome, 'crit');
  const fumble = FU.rollCheck({ dice: [8, 8], fixedDice: [1, 1], mod: 99, dl: 2, free: true });
  eq(fumble.fumble, true);
  eq(fumble.success, false);
  eq(fumble.outcome, 'fumble');
});
test('骰面夹取与 rng', function () {
  const r = FU.rollCheck({ dice: [6, 12], fixedDice: [99, 99], dl: 20 });
  eq(r.a, 6);
  eq(r.b, 12);
  const rng = function () { return 0; };
  const r2 = FU.rollCheck({ dice: [8, 8], rng: rng, dl: 10 });
  eq(r2.a, 1);
  eq(r2.b, 1);
  eq(r2.fumble, true);
});

console.log('\n[3] 状态与属性骰');
test('状态降阶、叠加上限与别名', function () {
  const base = { dex: 12, ins: 12, mig: 12, wlp: 6 };
  const e1 = FU.effectiveAttrs(base, ['angry', 'slow']);
  eq(e1.DEX, 8);
  eq(e1.INS, 10);
  eq(e1.MIG, 12);
  eq(e1.WLP, 6);
  const e2 = FU.effectiveAttrs(base, ['poisoned']);
  eq(e2.MIG, 10);
  eq(e2.WLP, 6);
  eq(FU.normalizeStatusId('激怒'), 'angry');
  eq(FU.normalizeStatusId('迟缓'), 'slow');
  eq(FU.normalizeStatuses(['激怒', 'angry', '缓慢', 'slow', 'nope']).join(','), 'angry,slow');
  eq(FU.effectiveAttrs({ dex: 6, ins: 6, mig: 6, wlp: 6 }, ['dazed', 'angry', 'poisoned']).INS, 6);
});
test('状态添加与移除：同一状态不叠加', function () {
  const u = { statuses: [] };
  eq(FU.addStatus(u, '眩晕'), true);
  eq(FU.addStatus(u, 'dazed'), false);
  eq(u.statuses.length, 1);
  eq(FU.removeStatus(u, '眩晕'), true);
  eq(u.statuses.length, 0);
  eq(FU.removeStatus(u, 'dazed'), false);
  eq(FU.addStatus(u, '不存在'), false);
});

console.log('\n[4] 英雄归一化与派生');
test('种子英雄与钱包', function () {
  const s = FU.initialState();
  const byName = {};
  s.heroes.forEach(function (h) { const d = FU.deriveHero(h); byName[h.name] = { h: h, d: d }; });
  eq(byName['卡米拉'].d.level, 5);
  eq(byName['卡米拉'].d.maxHp, 40);
  eq(byName['卡米拉'].d.maxMp, 50);
  eq(byName['卡米拉'].d.maxIp, 6);
  eq(byName['卡米拉'].d.pdef, 11);
  eq(byName['卡米拉'].d.mdef, 13);
  eq(byName['卡米拉'].d.init, -1);
  eq(byName['卡米拉'].d.wallet, 110);
  eq(byName['卡米拉'].d.training.join(','), '近战武器,盾牌');
  eq(byName['伊瑟琳'].d.maxHp, 35);
  eq(byName['伊瑟琳'].d.maxMp, 65);
  eq(byName['伊瑟琳'].d.pdef, 7);
  eq(byName['伊瑟琳'].d.mdef, 12);
  eq(byName['伊瑟琳'].d.init, -2);
  eq(byName['罗宾·灰羽'].d.maxHp, 50);
  eq(byName['罗宾·灰羽'].d.maxMp, 35);
  eq(byName['罗宾·灰羽'].d.maxIp, 8);
  eq(byName['罗宾·灰羽'].d.pdef, 13);
  eq(byName['罗宾·灰羽'].d.mdef, 9);
  eq(byName['罗宾·灰羽'].d.wallet, 150);
  eq(s.campaigns.length, 1);
  eq(s.campaigns[0].clocks.length, 3);
  eq(s.campaigns[0].npcs.length, 4);
  eq(s.combat, null);
});
test('五个模板的派生与警告', function () {
  const expected = {
    'tpl-guardian': [65, 45, 6, 12, 8, -2, 70],
    'tpl-elementalist': [35, 65, 6, 7, 12, -2, 250],
    'tpl-ranger': [50, 35, 8, 13, 9, -1, 150],
    'tpl-assassin': [50, 35, 8, 11, 9, -1, 150],
    'tpl-diplomat': [35, 60, 8, 8, 10, -1, 260]
  };
  FU.TEMPLATES.forEach(function (t) {
    const h = FU.createHeroFromTemplate(t.id);
    const d = FU.deriveHero(h);
    eq([d.maxHp, d.maxMp, d.maxIp, d.pdef, d.mdef, d.init, d.wallet], expected[t.id], t.name);
    eq(FU.heroWarnings(h), [], t.name);
  });
});
test('状态会改变英雄的动态防御', function () {
  const camila = FU.initialState().heroes[0];
  const d0 = FU.deriveHeroWithStatuses(camila, []);
  eq(d0.pdef, 11);
  const d1 = FU.deriveHeroWithStatuses(camila, ['angry']);
  eq(d1.effectiveAttrs.DEX, 6);
  eq(d1.pdef, 9);
  const d2 = FU.deriveHeroWithStatuses(camila, ['dazed']);
  eq(d2.mdef, 11);
  eq(d2.pdef, 11);
});
test('职业自选、固定加成与预算', function () {
  const hBase = makeHero({
    classes: [{ name: '死灵法师', ranks: { '超越死亡领域': 5, '恐惧为钥': 3, '墓穴之子': 1, '丧钟为谁而鸣': 1 } }],
    attrs: { dex: 8, ins: 8, mig: 8, wlp: 8 }
  });
  eq(FU.deriveHero(hBase).level, 10);
  eq(FU.deriveHero(hBase).maxHp, 50);
  eq(FU.deriveHero(hBase).budget, 750);
  const hHp = makeHero({ classes: [{ name: '死灵法师', option: 'hp', ranks: { '超越死亡领域': 5, '恐惧为钥': 3, '墓穴之子': 1, '丧钟为谁而鸣': 1 } }], attrs: { dex: 8, ins: 8, mig: 8, wlp: 8 } });
  eq(FU.deriveHero(hHp).maxHp, 55);
  eq(FU.deriveHero(hHp).maxMp, 50);
  const hMp = makeHero({ classes: [{ name: '死灵法师', option: 'mp', ranks: { '超越死亡领域': 5, '恐惧为钥': 3, '墓穴之子': 1, '丧钟为谁而鸣': 1 } }], attrs: { dex: 8, ins: 8, mig: 8, wlp: 8 } });
  eq(FU.deriveHero(hMp).maxHp, 50);
  eq(FU.deriveHero(hMp).maxMp, 55);
});
test('归一化：职业、武器、羁绊、状态', function () {
  const raw = {
    id: 'x', name: '  归一化测试  ',
    attrs: { dex: 10, ins: 99, mig: 6, wlp: 8 },
    classes: [
      { name: '武器大师', ranks: { '碎骨击': 99 } },
      { name: '不存在', ranks: { 'x': 2 } },
      { name: '浪客', ranks: { '阴狠手段': 0 } },
      { name: '元素师', ranks: { '元素魔法': 7 } },
      { name: '博学士', ranks: { '灵光一闪': 2 } },
      { name: '神射手', ranks: { '鹰眼': 1 } },
      { name: '旅人', ranks: { '酒馆闲聊': 1 } }
    ],
    gear: { weapons: ['巨剑', '铁锤'], armor: '不存在的甲', shield: '不存在', startingFunds: -50, extraSpend: -10 },
    spells: ['巨岩', '不存在', '巨岩'],
    bonds: [
      { name: 'A', emotions: ['赞赏', '自卑', '忠诚', '喜爱', '仇恨', 'x'] },
      { name: 'B', emotions: ['赞赏', '赞赏'] },
      { name: 'C', emotions: [] }, { name: 'D', emotions: [] }, { name: 'E', emotions: [] },
      { name: 'F', emotions: [] }, { name: 'G', emotions: [] }
    ],
    state: { hp: 999, mp: -10, ip: 0, fp: 500 }
  };
  const h = FU.normalizeHero(raw);
  eq(h.name, '归一化测试');
  eq(h.attrs.ins, 8);
  eq(h.classes.map(function (c) { return c.name; }).join(','), '武器大师,元素师,博学士,神射手,旅人');
  eq(h.classes.map(function (c) { return FU.deriveHero({ classes: [c], attrs: h.attrs }).level; }).join(','), '4,7,2,1,1');
  eq(h.gear.weapons.length, 1);
  eq(h.gear.weapons[0], '巨剑');
  eq(h.gear.armor, '无甲');
  eq(h.gear.shield, null);
  eq(h.gear.startingFunds, 0);
  eq(h.gear.extraSpend, 0);
  eq(h.spells.join(','), '巨岩');
  eq(h.bonds.length, 6);
  eq(h.bonds[0].emotions.join(','), '赞赏,忠诚,喜爱');
  eq(h.bonds[1].emotions.join(','), '赞赏');
  const d = FU.deriveHero(h);
  eq(h.state.hp, d.maxHp);
  eq(h.state.mp, 0);
  eq(h.state.ip, 0);
  eq(h.state.fp, 99);
  const c0 = h.classes.find(function (c) { return c.name === '游荡者'; });
  eq(c0, undefined);
});
test('旧版职业与技能名迁入规则书名称', function () {
  const h = makeHero({
    classes: [
      { name: '元素使', ranks: { '元素魔法': 2, '以械引咒': 2 } },
      { name: '博学家', ranks: { '灵光洞见': 2 } },
      { name: '浪客', ranks: { '阴狠手段': 2, '疾速身法': 1 } }
    ]
  });
  eq(h.classes.map(function (c) { return c.name; }).join(','), '元素师,博学士,游荡者');
  eq(h.classes[0].ranks['元素魔法'], 2);
  eq(h.classes[0].ranks['咒语之刃'], 2);
  eq(h.classes[0].ranks['以械引咒'], undefined);
  eq(h.classes[1].ranks['灵光一闪'], 2);
  eq(h.classes[2].ranks['偷袭'], 2);
  eq(h.classes[2].ranks['迅捷'], 1);
  eq(FU.classByName.get('元素师').aliases.indexOf('元素使') >= 0, true);
});
test('未受训警告与空职业警告', function () {
  const h1 = makeHero({
    classes: [{ name: '元素师', ranks: { '元素魔法': 1 } }],
    gear: { weapons: ['刺剑'], armor: '无甲', shield: null }
  });
  const w1 = FU.heroWarnings(h1);
  eq(w1.some(function (w) { return w.indexOf('未受训：刺剑') >= 0; }), true);
  const h2 = makeHero({ classes: [], gear: { weapons: [], armor: '无甲', shield: null } });
  const w2 = FU.heroWarnings(h2);
  eq(w2.some(function (w) { return w.indexOf('还没有选择任何职业') >= 0; }), true);
});

console.log('\n[5] 团队先攻');
test('领队成功、辅助各 +1、先攻修正计入', function () {
  const s = FU.initialState();
  const camila = s.heroes[0], yslene = s.heroes[1], robin = s.heroes[2];
  const fixed = {};
  fixed[camila.id] = [8, 9];
  fixed[yslene.id] = [6, 10];
  fixed[robin.id] = [1, 1];
  const r = FU.teamInitiative([camila, yslene, robin], camila.id, 17, { fixedDice: fixed });
  eq(r.lead.total, 16);
  eq(r.lead.crit, false);
  eq(r.lead.mod, -1);
  eq(r.supports.length, 2);
  eq(r.supports[0].bonus, 1);
  eq(r.supports[1].bonus, 0);
  eq(r.bonus, 1);
  eq(r.total, 17);
  eq(r.dl, 17);
  eq(r.success, true);
  eq(r.firstSide, 'hero');
  const r2 = FU.teamInitiative([camila, yslene, robin], camila.id, 18, { fixedDice: fixed });
  eq(r2.total, 17);
  eq(r2.success, false);
  eq(r2.firstSide, 'foe');
});
test('领队大成功/大失败优先于总数', function () {
  const s = FU.initialState();
  const camila = s.heroes[0], yslene = s.heroes[1];
  const fixedCrit = {}; fixedCrit[camila.id] = [6, 6]; fixedCrit[yslene.id] = [6, 6];
  const rc = FU.teamInitiative([camila, yslene], camila.id, 99, { fixedDice: fixedCrit });
  eq(rc.lead.crit, true);
  eq(rc.lead.total, 11);
  eq(rc.success, true);
  eq(rc.firstSide, 'hero');
  const fixedFumble = {}; fixedFumble[camila.id] = [1, 1]; fixedFumble[yslene.id] = [10, 10];
  const rf = FU.teamInitiative([camila, yslene], camila.id, 3, { fixedDice: fixedFumble });
  eq(rf.lead.fumble, true);
  eq(rf.success, false);
  eq(rf.firstSide, 'foe');
});

console.log('\n[6] 攻击档案与敌人单位');
test('英雄攻击档案', function () {
  const s = FU.initialState();
  const camila = s.heroes[0];
  const p = FU.heroAttackProfiles(camila);
  eq(p.map(function (x) { return x.name; }).join(','), '徒手打击,刺剑');
  const rapier = p[1];
  eq(rapier.attrKeys.join(','), 'DEX,INS');
  eq(rapier.hitBonus, 1);
  eq(rapier.hrBonus, 6);
  const yslene = s.heroes[1];
  const py = FU.heroAttackProfiles(yslene);
  eq(py.some(function (x) { return x.name === '巨岩' && x.kind === 'spell' && x.defenseType === 'mdef'; }), true);
  eq(py.some(function (x) { return x.name === '元素幕障'; }), false);
  const sp = makeHero({ spells: ['精神汲取', '活力汲取', '终焉降临'] });
  const ps = FU.heroAttackProfiles(sp);
  eq(ps.some(function (x) { return x.name === '终焉降临'; }), false);
  const drain = ps.find(function (x) { return x.name === '精神汲取'; });
  eq(drain.resource, 'mp');
  eq(drain.defenseType, 'mdef');
  eq(drain.hrBonus, 20);
  eq(drain.drain, true);
  const hpDrain = ps.find(function (x) { return x.name === '活力汲取'; });
  eq(hpDrain.resource, 'hp');
  eq(hpDrain.damageType, '暗');
  eq(hpDrain.drain, true);
});
test('敌人角色倍率：小兵/精英/冠名', function () {
  const mob = FU.mobByName.get('灰吼');
  const minion = FU.createFoeUnit(mob, { role: 'minion', id: 'm1' });
  eq([minion.maxHp, minion.maxMp, minion.init, minion.turnsMax, minion.extraSkills, minion.countAs], [50, 35, 9, 1, 0, 1]);
  const elite = FU.createFoeUnit(mob, { role: 'elite', id: 'm2' });
  eq([elite.maxHp, elite.maxMp, elite.init, elite.turnsMax, elite.extraSkills, elite.countAs], [100, 35, 11, 2, 1, 2]);
  const champion = FU.createFoeUnit(mob, { role: 'champion', troops: 3, id: 'm3' });
  eq([champion.maxHp, champion.maxMp, champion.init, champion.turnsMax, champion.extraSkills, champion.countAs], [150, 70, 12, 3, 3, 3]);
  const champ2 = FU.createFoeUnit(mob, { role: 'champion', troops: 99, id: 'm4' });
  eq(champ2.turnsMax, 12);
  eq(champ2.maxHp, 600);
  const fallback = FU.createFoeUnit(mob, { role: '???', id: 'm5' });
  eq(fallback.role, 'minion');
});

console.log('\n[7] 冲突流程');
test('开始冲突、交替回合与轮次递增', function () {
  const s = FU.initialState();
  const h1 = s.heroes[0], h2 = s.heroes[1];
  const f1 = FU.createFoeUnit(FU.mobByName.get('灰吼'), { role: 'minion', id: 'f1' });
  const f2 = FU.createFoeUnit(FU.mobByName.get('灰吼'), { role: 'minion', id: 'f2' });
  const c = FU.startCombat({ heroes: [h1, h2], foes: [f1, f2], firstSide: 'hero', name: '测试战斗' });
  eq(c.units.length, 4);
  eq(c.round, 1);
  eq(c.firstSide, 'hero');
  eq(c.currentUnitId, 'hu-' + h1.id);
  eq(c.currentSide, 'hero');
  const seq = [c.currentUnitId];
  FU.endTurn(c); seq.push(c.currentUnitId);
  FU.endTurn(c); seq.push(c.currentUnitId);
  FU.endTurn(c); seq.push(c.currentUnitId);
  FU.endTurn(c);
  eq(seq, ['hu-' + h1.id, 'f1', 'hu-' + h2.id, 'f2']);
  eq(c.round, 2);
  eq(c.currentUnitId, 'hu-' + h1.id);
  eq(c.log[0].text.indexOf('轮到 卡米拉 行动') >= 0, true);
});
test('敌方先手与速度排序', function () {
  const s = FU.initialState();
  const h1 = s.heroes[0];
  const slow = FU.createFoeUnit(FU.mobByName.get('灰吼'), { role: 'minion', id: 'slow' });
  SlowSet(slow, 2);
  const fast = FU.createFoeUnit(FU.mobByName.get('灰吼'), { role: 'minion', id: 'fast' });
  FastSet(fast, 20);
  const c = FU.startCombat({ heroes: [h1], foes: [slow, fast], firstSide: 'foe' });
  eq(c.currentUnitId, 'fast');
  FU.endTurn(c);
  eq(c.currentUnitId, 'hu-' + h1.id);
  FU.endTurn(c);
  eq(c.currentUnitId, 'slow');
});
function SlowSet(u, init) { u.init = init; }
function FastSet(u, init) { u.init = init; }
test('精英每轮多回合仍与英雄交替', function () {
  const s = FU.initialState();
  const h1 = s.heroes[0];
  const elite = FU.createFoeUnit(FU.mobByName.get('灰吼'), { role: 'elite', id: 'elite' });
  const c = FU.startCombat({ heroes: [h1], foes: [elite], firstSide: 'hero' });
  const seq = [c.currentUnitId];
  for (let i = 0; i < 5; i++) { FU.endTurn(c); seq.push(c.currentUnitId); }
  eq(seq, ['hu-' + h1.id, 'elite', 'elite', 'hu-' + h1.id, 'elite', 'elite']);
  eq(c.round, 2);
});
test('防御在自己的下个回合开始时清除', function () {
  const s = FU.initialState();
  const h1 = s.heroes[0];
  const f1 = FU.createFoeUnit(FU.mobByName.get('灰吼'), { role: 'minion', id: 'f1' });
  const c = FU.startCombat({ heroes: [h1], foes: [f1], firstSide: 'hero' });
  const hero = c.units.find(function (u) { return u.id === 'hu-' + h1.id; });
  hero.guard = true;
  FU.endTurn(c); // foe
  eq(hero.guard, true);
  FU.endTurn(c); // round 2 hero begins
  eq(c.currentUnitId, 'hu-' + h1.id);
  eq(hero.guard, false);
});

console.log('\n[8] 攻击结算');
function setupAttack() {
  const hero = makeHero({ id: 'atk-hero', name: '攻击者' });
  const foe = makeDummy({ id: 'target', name: '目标', def: 0, mdef: 0 });
  const c = FU.startCombat({ heroes: [hero], foes: [foe], firstSide: 'hero' });
  return { c: c, hero: c.units[0], foe: c.units[1] };
}
test('防御抵消大成功命中并结算抗性', function () {
  const t = setupAttack();
  t.foe.pdef = 30;
  t.foe.guard = true;
  const res = FU.resolveAttack(t.c, t.hero.id, t.foe.id, 'unarmed', { fixedDice: [12, 12] });
  eq(res.check.crit, true);
  eq(res.hit, true);
  eq(res.rawDamage, 12);
  eq(res.amount, 6);
  eq(res.guardApplied, true);
  FU.commitAttack(t.c, res);
  eq(t.foe.hp, 194);
  eq(t.foe.alive, true);
});
test('相性：弱点×2、抵抗减半、免疫0、吸收回血', function () {
  let t = setupAttack();
  let res = FU.resolveAttack(t.c, t.hero.id, t.foe.id, 'unarmed', { fixedDice: [11, 12], affinity: 'weak' });
  eq([res.hit, res.amount, res.effectMode], [true, 24, 'damage']);
  FU.commitAttack(t.c, res);
  eq(t.foe.hp, 176);
  t = setupAttack();
  res = FU.resolveAttack(t.c, t.hero.id, t.foe.id, 'unarmed', { fixedDice: [11, 12], affinity: 'resist' });
  eq(res.amount, 6);
  t = setupAttack();
  t.foe.guard = true;
  res = FU.resolveAttack(t.c, t.hero.id, t.foe.id, 'unarmed', { fixedDice: [11, 12], affinity: 'weak' });
  eq(res.amount, 12);
  eq(res.affinity, 'weak');
  t = setupAttack();
  res = FU.resolveAttack(t.c, t.hero.id, t.foe.id, 'unarmed', { fixedDice: [11, 12], affinity: 'immune' });
  eq([res.hit, res.amount, res.effectMode], [true, 0, 'damage']);
  FU.commitAttack(t.c, res);
  eq(t.foe.hp, 200);
  t = setupAttack();
  t.foe.hp = 100;
  res = FU.resolveAttack(t.c, t.hero.id, t.foe.id, 'unarmed', { fixedDice: [11, 12], affinity: 'absorb' });
  eq([res.amount, res.effectMode], [12, 'heal']);
  FU.commitAttack(t.c, res);
  eq(t.foe.hp, 112);
});
test('大失败不造成伤害、给攻击英雄 +1 物语点', function () {
  const t = setupAttack();
  const fp0 = t.hero.fp;
  const res = FU.resolveAttack(t.c, t.hero.id, t.foe.id, 'unarmed', { fixedDice: [1, 1] });
  eq(res.hit, false);
  eq(res.check.fumble, true);
  FU.commitAttack(t.c, res);
  eq(t.foe.hp, 200);
  eq(t.hero.fp, fp0 + 1);
  eq(t.c.log[0].text.indexOf('大失败') >= 0, true);
});
test('未命中与命中不改变目标', function () {
  const t = setupAttack();
  t.foe.pdef = 20;
  const res = FU.resolveAttack(t.c, t.hero.id, t.foe.id, 'unarmed', { fixedDice: [2, 3] });
  eq(res.hit, false);
  FU.commitAttack(t.c, res);
  eq([t.foe.hp, t.foe.alive], [200, true]);
  eq(t.c.result, null);
});
test('精神汲取：扣 MP、无视相性与防御，按损失回蓝', function () {
  const hero = makeHero({ id: 'drain-hero', name: '汲魂者', spells: ['精神汲取'] });
  const foe = makeDummy({ id: 'drain-target', name: '法系木桩' });
  const c = FU.startCombat({ heroes: [hero], foes: [foe], firstSide: 'hero' });
  const hu = c.units[0], tu = c.units[1];
  hu.mp = 10;
  tu.mp = 60;
  const profile = findProfile(hu, '精神汲取');
  const res = FU.resolveAttack(c, hu.id, tu.id, profile.id, { fixedDice: [11, 12], affinity: 'immune' });
  eq([res.hit, res.rawDamage, res.amount, res.resource, res.effectMode], [true, 32, 32, 'mp', 'damage']);
  FU.commitAttack(c, res);
  eq(tu.mp, 28);
  eq(tu.hp, tu.maxHp);
  eq(hu.mp, 10 + 16);
});
test('精神汲取：目标 MP 归零时不回复', function () {
  const hero = makeHero({ id: 'drain2-hero', name: '汲魂者2', spells: ['精神汲取'] });
  const foe = makeDummy({ id: 'drain2-target', name: '干涸木桩' });
  const c = FU.startCombat({ heroes: [hero], foes: [foe], firstSide: 'hero' });
  const hu = c.units[0], tu = c.units[1];
  hu.mp = 10;
  tu.mp = 20;
  const profile = findProfile(hu, '精神汲取');
  const res = FU.resolveAttack(c, hu.id, tu.id, profile.id, { fixedDice: [11, 12] });
  eq(res.amount, 32);
  FU.commitAttack(c, res);
  eq(tu.mp, 0);
  eq(hu.mp, 10);
});
test('活力汲取：暗系伤害并按损失回血', function () {
  const hero = makeHero({ id: 'hp-drain-hero', name: '汲血者', spells: ['活力汲取'] });
  const foe = makeDummy({ id: 'hp-drain-target', name: '血肉木桩' });
  const c = FU.startCombat({ heroes: [hero], foes: [foe], firstSide: 'hero' });
  const hu = c.units[0], tu = c.units[1];
  hu.hp = 10;
  tu.hp = 100;
  const profile = findProfile(hu, '活力汲取');
  const res = FU.resolveAttack(c, hu.id, tu.id, profile.id, { fixedDice: [11, 12], affinity: 'weak' });
  eq([res.hit, res.rawDamage, res.amount], [true, 27, 54]);
  FU.commitAttack(c, res);
  eq(tu.hp, 46);
  eq(hu.hp, 10 + 27);
});
test('击倒与胜利/失败', function () {
  const t = setupAttack();
  t.foe.hp = 5;
  const res = FU.resolveAttack(t.c, t.hero.id, t.foe.id, 'unarmed', { fixedDice: [11, 12] });
  FU.commitAttack(t.c, res);
  eq(t.foe.hp, 0);
  eq(t.foe.alive, false);
  eq(t.c.result, 'victory');
  eq(t.c.log[0].text.indexOf('胜利') >= 0, true);

  const hero2 = makeHero({ id: 'lose-hero', name: '落败者' });
  const foe2 = makeDummy({ id: 'win-target', name: '胜利木桩' });
  const c2 = FU.startCombat({ heroes: [hero2], foes: [foe2], firstSide: 'hero' });
  FU.knockOutUnit(c2, c2.units[0].id);
  eq(c2.result, 'defeat');
  eq(c2.units[0].alive, false);
});
test('调整当前单位死亡时推进回合', function () {
  const s = FU.initialState();
  const h1 = s.heroes[0];
  const f1 = FU.createFoeUnit(FU.mobByName.get('灰吼'), { role: 'minion', id: 'f1' });
  const f2 = FU.createFoeUnit(FU.mobByName.get('灰吼'), { role: 'minion', id: 'f2' });
  f1.init = 99; f2.init = 1;
  const c = FU.startCombat({ heroes: [h1], foes: [f1, f2], firstSide: 'foe' });
  eq(c.currentUnitId, 'f1');
  FU.knockOutUnit(c, 'f1');
  eq(c.currentUnitId, 'hu-' + h1.id);
  eq(c.result, null);
});
test('同步回写英雄状态', function () {
  const s = FU.initialState();
  const hero = s.heroes[0];
  const foe = makeDummy({ id: 'sync-target', name: '同步木桩' });
  const c = FU.startCombat({ heroes: [hero], foes: [foe], firstSide: 'hero' });
  c.units[0].hp = 12;
  c.units[0].mp = 7;
  c.units[0].ip = 1;
  c.units[0].fp = 5;
  FU.syncCombatToHeroes(s, c);
  eq([hero.state.hp, hero.state.mp, hero.state.ip, hero.state.fp], [12, 7, 1, 5]);
});
test('不从当前 HP 开始：fullHeal=false', function () {
  const s = FU.initialState();
  const hero = s.heroes[0];
  hero.state.hp = 10;
  const foe = FU.createFoeUnit(FU.mobByName.get('灰吼'), { role: 'minion', id: 'f1' });
  const c = FU.startCombat({ heroes: [hero], foes: [foe], firstSide: 'hero', fullHeal: false });
  eq(c.units[0].hp, 10);
  eq(c.units[0].mp, 50);
});

console.log('\n[9] 存档归一化');
test('坏存档与战斗校验', function () {
  const empty = FU.normalizeState({});
  eq(empty.heroes.length, 0);
  eq(empty.combat, null);
  const s = FU.normalizeState({
    heroes: [],
    campaigns: [],
    combat: { units: [{ id: 'x' }] },
    history: [{ title: 'a' }, null, { title: 'b' }, 'bad']
  });
  eq(s.combat, null);
  eq(s.history.length, 2);
  eq(FU.normalizeState({ combat: { units: [] } }).combat, null);
});
test('pushHistory 截断至 30 条', function () {
  const s = FU.initialState();
  for (let i = 0; i < 40; i++) FU.pushHistory(s, { title: 't' + i });
  eq(s.history.length, 30);
  eq(s.history[0].title, 't39');
});
test('战役条目可见性：legacy 默认为玩家可见，可显式隐藏', function () {
  const c = FU.normalizeCampaign({
    name: '可见性测试',
    clocks: [{ name: '公开命刻' }, { name: '暗命刻', visible: false }],
    threads: [{ name: '公开线索' }, { name: '暗线索', visible: false }],
    npcs: [{ name: '公开 NPC' }, { name: '暗 NPC', visible: false }],
    sessions: [{ title: '公开团记' }, { title: '暗团记', visible: false }]
  });
  eq(c.clocks.map(function (x) { return x.visible; }), [true, false]);
  eq(c.threads.map(function (x) { return x.visible; }), [true, false]);
  eq(c.npcs.map(function (x) { return x.visible; }), [true, false]);
  eq(c.sessions.map(function (x) { return x.visible; }), [true, false]);
  const seed = FU.initialState().campaigns[0];
  eq(seed.clocks.every(function (x) { return x.visible === true; }), true);
});

console.log('\n[10] 阿尔卡纳与造物');
test('阿尔卡纳：图鉴填充、去重与唯一连结', function () {
  const list = FU.normalizeArcana([
    '熔炉奥灵',
    { name: '自定义奥灵', domains: '测试领域', merge: '融合效果', dismiss: '遣散效果', active: true },
    { name: '寒霜奥灵', active: true },
    { name: '熔炉奥灵' },
    { name: '', domains: '无效条目' }
  ]);
  eq(list.length, 3);
  eq(list[0].name, '熔炉奥灵');
  eq(list[0].domains, '火焰、热量、金属');
  eq(list[0].merge.length > 0 && list[0].dismiss.length > 0, true);
  eq(list[1].active, true);
  eq(list[2].active, false);
  eq(FU.normalizeHero({ name: '没有秘仪' }).arcana, []);
  const capped = FU.normalizeArcana(Array.from({ length: 10 }, function (_, i) { return { name: '奥灵' + i }; }));
  eq(capped.length, 6);
});
test('造物：字段归一化、进度夹取与上限', function () {
  const list = FU.normalizeInventions([
    { name: '滑翔翼', power: '2', scope: '自身', durability: '3', cost: '120', progress: '9', required: '4', flaw: '怕火', effect: '滑翔', note: '草图' },
    { name: '滑翔翼', cost: -5 },
    { name: '' }
  ]);
  eq(list.length, 2);
  eq(list[0].cost, 120);
  eq([list[0].progress, list[0].required], [4, 4]);
  eq([list[0].power, list[0].scope, list[0].durability], ['2', '自身', '3']);
  eq(list[1].cost, 0);
  const capped = FU.normalizeInventions(Array.from({ length: 12 }, function (_, i) { return { name: '造物' + i }; }));
  eq(capped.length, 8);
});
test('角色归一化保留阿尔卡纳与造物', function () {
  const h = makeHero({
    arcana: [{ name: '寒霜奥灵', active: true }],
    inventions: [{ name: '测试造物', progress: 2, required: 6 }]
  });
  eq(h.arcana.length, 1);
  eq(h.arcana[0].domains, '寒冷、冰冻、静默');
  eq(h.arcana[0].active, true);
  eq(h.inventions.length, 1);
  eq([h.inventions[0].progress, h.inventions[0].required], [2, 6]);
  const saved = FU.normalizeState({ heroes: [h], campaigns: [], activeCampaignId: null });
  eq(saved.heroes[0].arcana[0].name, '寒霜奥灵');
  eq(saved.heroes[0].inventions[0].name, '测试造物');
});
test('造物建造器：从文本推断档位并按规则计算成本与进度（含缺陷与最低 1 格）', function () {
  const inferred = FU.normalizeInventions([
    { name: '磁力靴', power: '中', scope: '个体', durability: '永久' },
    { name: '消耗品', power: '大', scope: '小型', durability: '消耗品', flaw: '只能用一次', build: { flawed: true } }
  ]);
  eq(inferred[0].build, { power: 'medium', scope: 'self', durability: 'permanent', flawed: false });
  eq(FU.inventionBuildCost(inferred[0].build), { cost: 1000, required: 10, flawed: false });
  eq(inferred[1].build, { power: 'large', scope: 'small', durability: 'consumable', flawed: true });
  eq(FU.inventionBuildCost(inferred[1].build), { cost: 600, required: 6, flawed: true });
  eq(FU.inventionBuildCost({ power: 'large', scope: 'self', durability: 'permanent', flawed: true }), { cost: 1500, required: 15, flawed: true });
  eq(FU.inventionBuildCost({ power: 'small', scope: 'self', durability: 'consumable', flawed: true }), { cost: 75, required: 1, flawed: true });
  eq(FU.inventionBuildCost({ power: 'unknown', scope: 'self', durability: 'permanent' }), null);
});
test('造物进度账本：每日进度、条目归一化与持久化', function () {
  const inv = FU.normalizeInventions([{
    name: '测试造物', required: 10, progress: 2, power: '中', scope: '个体', durability: '永久性',
    ledger: { workers: 2, tinkerers: 1, helpers: 2, entries: [{ delta: 5, note: '第 1 天', at: 1000 }, { delta: 0 }, null] }
  }])[0];
  eq(FU.inventionDailyProgress(inv.ledger), 5);
  eq(inv.ledger.entries.length, 1);
  eq([inv.ledger.entries[0].delta, inv.ledger.entries[0].note], [5, '第 1 天']);
  eq(inv.build.durability, 'permanent');
  const saved = FU.normalizeState({ heroes: [makeHero({ inventions: [inv] })], campaigns: [], activeCampaignId: null });
  eq(FU.inventionDailyProgress(saved.heroes[0].inventions[0].ledger), 5);
  eq(saved.heroes[0].inventions[0].ledger.entries[0].note, '第 1 天');
  eq(FU.normalizeInventionLedger({ workers: -3, tinkerers: 99, helpers: 2.9 }).workers, 0);
});

console.log('\n[11] 装备设计、角色库与单角色档案');
test('装备设计器：稀有武器价格、双手与职业武器', function () {
  const base = FU.designItem({ kind: 'weapon', base: '铁锤', name: '火锤', hitPlus: 1, hrPlus: 4, damageType: '火', attrs: ['DEX', 'MIG'] });
  eq(base.ok, true);
  eq(base.item.cost, 600);
  eq([base.item.hitBonus, base.item.hrBonus, base.item.damageType], [1, 10, '火']);
  eq(base.item.attrs, ['DEX', 'MIG']);
  eq([base.item.exclusive, base.item.req], [true, '近战武器']);
  eq([base.item.custom, base.item.buyable, base.item.rare], [true, false, true]);
  eq(base.item.design.base, '铁锤');
  eq(base.breakdown.some(function (b) { return b.label === '伤害+4' && b.amount === 200; }), true);
  const oneHand = FU.designItem({ kind: 'weapon', base: '链鞭', hands: 1 });
  eq([oneHand.ok, oneHand.item.hrBonus, oneHand.item.hands, oneHand.item.cost, oneHand.item.exclusive], [true, 4, 1, 150, false]);
  eq(FU.designItem({ kind: 'weapon', base: '手里剑', hands: 2 }).ok, false);
  eq(FU.designItem({ kind: 'weapon', base: '钢匕首', hitPlus: 1 }).ok, false);
  eq(FU.designItem({ kind: 'weapon', base: '徒手打击' }).ok, false);
  const single = FU.designItem({ kind: 'weapon', base: '法杖', attrs: ['INS', 'INS'] });
  eq([single.ok, single.item.cost], [true, 150]);
  eq(FU.designItem({ kind: 'weapon', base: '短弓', traitId: 'hunter', p1: '野兽' }).item.cost, 500);
});
test('装备设计器：防具、盾牌、饰品与特性参数', function () {
  const robe = FU.designItem({ kind: 'armor', base: '战斗束腰外衣', traitId: 'initiative' });
  eq([robe.ok, robe.item.cost, robe.item.init, robe.item.trait], [true, 650, 0, '先攻提高']);
  eq(robe.item.fx, { init: 4 });
  const resist = FU.designItem({ kind: 'shield', base: '青铜盾牌', traitId: 'resist', p1: '火' });
  eq([resist.ok, resist.item.cost, resist.item.traits], [true, 800, '你获得对火属性伤害的抗性。']);
  eq(FU.designItem({ kind: 'shield', base: '青铜盾牌', traitId: 'resist' }).ok, false);
  eq(FU.designItem({ kind: 'armor', base: '旅行装束', traitId: 'double-resist', p1: '火', p2: '火' }).ok, false);
  const acc = FU.designItem({ kind: 'accessory', name: '鹰眼护符', traitId: 'accuracy' });
  eq([acc.ok, acc.item.cost, acc.item.fx.hit, acc.item.kind, acc.item.req], [true, 1000, 1, 'accessory', null]);
  eq(FU.designItem({ kind: 'accessory' }).ok, false);
  const custom = FU.designItem({ kind: 'armor', base: '丝质衬衫', traitId: 'custom', traitName: '轻灵', traitText: '你的先攻+2。', traitCost: 200 });
  eq([custom.ok, custom.item.cost, custom.item.trait, custom.item.traits], [true, 300, '轻灵', '你的先攻+2。']);
});
test('自制装备与饰品：不计预算，特性自动计入派生与攻击档案', function () {
  const hammer = FU.designItem({ kind: 'weapon', base: '铁锤', name: '测试锤', hitPlus: 1, hrPlus: 4, damageType: '火' }).item;
  const coat = FU.designItem({ kind: 'armor', base: '战斗束腰外衣', name: '测试外衣', traitId: 'initiative' }).item;
  const belt = FU.designItem({ kind: 'accessory', name: '测试腰带', traitId: 'accuracy' }).item;
  const hero = makeHero({
    gear: { weapons: ['测试锤'], armor: '测试外衣', shield: null, accessory: '测试腰带',
      customItems: [hammer, coat, belt], startingFunds: 100, extraSpend: 50 }
  });
  eq([hero.gear.accessory, hero.gear.customItems.length], ['测试腰带', 3]);
  const d = FU.deriveHero(hero);
  eq([d.spent, d.wallet], [0, 550]);
  eq(d.itemFx, { pdef: 0, mdef: 0, init: 4, hit: 1, spell: 0 });
  eq([d.accessoryName, d.init], ['测试腰带', 4]);
  const p = FU.heroAttackProfiles(hero).find(function (x) { return x.name === '测试锤'; });
  eq([p.hitBonus, p.hrBonus, p.damageType], [2, 10, '火']);
  eq(FU.heroWarnings(hero).some(function (w) { return w.indexOf('未受训') >= 0 && w.indexOf('测试锤') >= 0; }), true);
  const saved = FU.normalizeHero(JSON.parse(JSON.stringify(hero)));
  eq(saved.gear.accessory, '测试腰带');
  eq(saved.gear.customItems[0].design.base, '铁锤');
  eq(FU.heroAttackProfiles(saved).find(function (x) { return x.name === '测试锤'; }).hitBonus, 2);
});
test('稀有范例装备：特性数值自动计入，预算只算基础装备', function () {
  const h = makeHero({ gear: { weapons: [], armor: '大法师长袍', shield: '金刚盾', accessory: '术士之戒', customItems: [] } });
  const d = FU.deriveHero(h);
  eq([d.spent, d.wallet], [0, 500]);
  eq(d.itemFx, { pdef: 0, mdef: 1, init: 0, hit: 0, spell: 1 });
  eq([d.accessoryName, d.init], ['术士之戒', -2]);
  const saved = FU.normalizeState({ heroes: [h], campaigns: [], heroLibrary: [] });
  eq(saved.heroes[0].gear.accessory, '术士之戒');
});
test('徒手打击自动拥有，临时武器可装备：0 z 且不占预算', function () {
  const free = makeHero({ gear: { weapons: ['临时武器(近战)'], armor: '无甲', shield: null } });
  eq(free.gear.weapons, ['临时武器(近战)']);
  const d = FU.deriveHero(free);
  eq([d.spent, d.wallet], [0, 500]);
  eq(FU.heroAttackProfiles(free).map(function (x) { return x.name; }), ['徒手打击', '临时武器(近战)']);
  const p = FU.heroAttackProfiles(free).find(function (x) { return x.name === '临时武器(近战)'; });
  eq([p.hrBonus, p.damageType, p.description], [2, '物理', '攻击后损坏']);
  const saved = FU.normalizeHero(JSON.parse(JSON.stringify(free)));
  eq(saved.gear.weapons, ['临时武器(近战)']);
  const unarmedOnly = makeHero({ gear: { weapons: ['徒手打击'], armor: '无甲', shield: null } });
  eq(unarmedOnly.gear.weapons, []);
  eq(FU.heroAttackProfiles(unarmedOnly).map(function (x) { return x.name; }), ['徒手打击']);
});
test('预算口径开关：默认不计稀有/自制/饰品，开启后计入预算并扣钱包', function () {
  const hammer = FU.designItem({ kind: 'weapon', base: '铁锤', name: '预算锤', hrPlus: 4 }).item;
  const coat = FU.designItem({ kind: 'armor', base: '战斗束腰外衣', name: '预算外衣', traitId: 'initiative' }).item;
  const belt = FU.designItem({ kind: 'accessory', name: '预算腰带', traitId: 'accuracy' }).item;
  const gearBase = { weapons: ['预算锤'], armor: '预算外衣', shield: null, accessory: '预算腰带',
    customItems: [hammer, coat, belt], startingFunds: 100, extraSpend: 50 };
  const rareSum = hammer.cost + coat.cost + belt.cost;
  const off = makeHero({ gear: Object.assign({}, gearBase, { includeRare: false }) });
  const dOff = FU.deriveHero(off);
  eq([dOff.spent, dOff.baseSpent, dOff.rareCost, dOff.wallet, dOff.includeRare], [0, 0, rareSum, 550, false]);
  const on = makeHero({ gear: Object.assign({}, gearBase, { includeRare: true }) });
  const dOn = FU.deriveHero(on);
  eq([dOn.spent, dOn.baseSpent, dOn.rareCost, dOn.wallet, dOn.includeRare], [rareSum, 0, rareSum, 550 - rareSum, true]);
  eq(FU.normalizeHero(JSON.parse(JSON.stringify(on))).gear.includeRare, true);
  eq(FU.heroWarnings(on).some(function (w) { return w.indexOf('超过初始预算') >= 0; }), true);
  eq(FU.normalizeHero(JSON.parse(JSON.stringify(off))).gear.includeRare, false);
  const withBase = makeHero({ gear: { weapons: ['青铜剑'], armor: '旅行装束', shield: '符文盾牌',
    includeRare: true, startingFunds: 0, extraSpend: 0 } });
  const dBase = FU.deriveHero(withBase);
  eq([dBase.spent, dBase.baseSpent, dBase.rareCost, dBase.wallet], [450, 450, 0, 50]);
});
test('角色库与单角色导出导入', function () {
  const hero = makeHero({ name: '库中角色' });
  const file = FU.exportHero(hero);
  eq(file.format, 'fu-adventure-toolbox-hero');
  eq(file.hero.name, '库中角色');
  const imported = FU.importHero(JSON.stringify(file));
  eq([imported.ok, imported.hero.name, imported.hero.id === hero.id], [true, '库中角色', false]);
  eq(FU.importHero(file, { keepId: true }).hero.id, hero.id);
  eq(FU.importHero('not json').ok, false);
  eq(FU.importHero({ nope: true }).ok, false);
  eq(FU.importHero({ format: 'fu-adventure-toolbox-backup', state: {} }).ok, false);
  const st = FU.normalizeState({ heroes: [], heroLibrary: [hero, hero, { name: '坏数据', classes: [] }], campaigns: [] });
  eq(st.heroLibrary.length, 3);
  eq(st.heroLibrary[0].id === st.heroLibrary[1].id, false);
  eq(st.heroLibrary[2].name, '坏数据');
  eq(FU.initialState().heroLibrary, []);
});
test('职业资源：列表校验、默认值与计数', function () {
  eq(FU.resourceList.length, 151);
  eq(FU.RESOURCE_LISTS.sigils.kind, '符印');
  const hero = makeHero({ resources: {
    sigils: ['咒缚符印', '咒缚符印', '不存在的符印'],
    dances: ['天使之舞'],
    tones: ['火焰', '不存在'],
    timbres: ['沉静'],
    beastForms: ['两栖型'],
    psychicGifts: ['千里眼'],
    seeds: ['极地水仙'],
    necroPoints: 7, tradePoints: 3, brainClock: 9,
    ingredients: { bitter: 2, salty: 1, any: 5 }
  } });
  eq(hero.resources.sigils, ['咒缚符印']);
  eq(hero.resources.dances, ['天使之舞']);
  eq(hero.resources.tones, ['火焰']);
  eq(hero.resources.timbres, ['沉静']);
  eq(hero.resources.beastForms, ['两栖型']);
  eq(hero.resources.psychicGifts, ['千里眼']);
  eq(hero.resources.seeds, ['极地水仙']);
  eq([hero.resources.necroPoints, hero.resources.tradePoints, hero.resources.brainClock], [7, 3, 4]);
  eq(hero.resources.ingredients, { bitter: 2, salty: 1, sour: 0, sweet: 0, umami: 0, any: 5 });
  const old = makeHero({});
  eq(old.resources.dances, []);
  eq(old.resources.ingredients.any, 0);
  eq(FU.resourceByName.get('魔种|极地水仙').class, '园艺师');
});

test('修补匠·小工具：装置增益归一化、层级与等级对照', function () {
  const hero = makeHero({ resources: { gadgets: { alchemy: 2, infusion: 1, magitech: 9, bogus: 3 } } });
  eq(hero.resources.gadgets, { alchemy: 2, infusion: 1, magitech: 3 });
  eq(FU.gadgetPicks(hero.resources), 6);
  eq(FU.gadgetList(hero.resources), '炼金装置·进阶、注魔装置·基础、魔导装置·顶级');
  eq(FU.gadgetMismatchText(hero.resources, 6), '');
  assert(FU.gadgetMismatchText(hero.resources, 5).indexOf('超过') >= 0, '多选时应提示多选了');
  assert(FU.gadgetMismatchText(hero.resources, 9).indexOf('还可选 3 项') >= 0, '少选时应提示少选了');
  eq(FU.gadgetList(makeHero({}).resources), '');
  eq(FU.gadgetMismatchText(makeHero({}).resources, 0), '');
  const g = FU.resourceList.filter(function (r) { return r.class === '修补匠' && r.kind === '小工具'; });
  eq(g.length, 3);
  eq(g.map(function (r) { return r.name; }), ['炼金装置', '注魔装置', '魔导装置']);
});

test('职业来源：28 个职业全部标注，且按扩展分组', function () {
  eq(data.classSources, ['核心规则书', '高度奇幻', '科技奇幻', '自然奇幻', '奖励内容']);
  eq(FU.classList.length, 28);
  eq(FU.classList.filter(function (c) { return !c.source; }).length, 0);
  const by = {};
  FU.classList.forEach(function (c) { by[c.source] = (by[c.source] || 0) + 1; });
  eq(by, { '核心规则书': 15, '高度奇幻': 4, '科技奇幻': 3, '自然奇幻': 4, '奖励内容': 2 });
  eq(FU.classByName.get('元素师').source, '核心规则书');
  eq(FU.classByName.get('符印使').source, '高度奇幻');
  eq(FU.classByName.get('机师').source, '科技奇幻');
  eq(FU.classByName.get('美食家').source, '自然奇幻');
  eq(FU.classByName.get('死灵法师').source, '奖励内容');
  eq(FU.classByName.get('卡牌大师').source, '奖励内容');
});

test('关联英雄技能：按职业标签索引，扩展与奖励内容都能查到', function () {
  const linked = FU.classHeroSkills('秘仪师');
  eq(linked.length, 7);
  eq(linked.map(function (h) { return h.name; }).sort(), ['奥灵启示', '奥灵共鸣', '奥灵献祭', '大召唤术', '封禁仪式', '符咒精通', '辉光师折射'].sort());
  const bySource = {};
  linked.forEach(function (h) { bySource[h.source] = (bySource[h.source] || 0) + 1; });
  eq(bySource, { '核心规则': 2, '万圣节': 2, '圣诞节': 1, '史诗奇幻': 1, '自然奇幻': 1 });
  assert(linked.every(function (h) { return (h.tags || []).indexOf('秘仪师') >= 0; }), '返回的技能都必须以该职业为前提');
  eq(FU.classHeroSkills('奥灵使').length, 7, '旧职业名别名也能查到关联技能');
  eq(FU.classHeroSkills('不存在的职业').length, 0);
  eq(FU.classHeroSkills('').length, 0);
  const withExt = FU.classList.filter(function (c) {
    return FU.classHeroSkills(c.name).some(function (h) { return h.source && h.source !== '核心规则'; });
  });
  assert(withExt.length > 0, '应至少有一个职业通过扩展获得英雄技能');
});

test('角色体检：起始 2–3 个职业、非精通职业不得超过 3 个，且不再截断第 6 个职业', function () {
  const one = makeHero({ classes: [{ name: '元素师', ranks: { '元素魔法': 1 } }] });
  eq(one.classes.length, 1);
  const oneWarns = FU.heroWarnings(one);
  assert(oneWarns.some(function (w) { return w.indexOf('2–3 个职业') >= 0; }), '单职业应提示起始 2–3 个职业');

  const sixRaw = makeHero({ classes: [
    { name: '元素师', ranks: { '元素魔法': 1 } },
    { name: '舞者', ranks: { '舞蹈': 1 } },
    { name: '咏唱师', ranks: { '魔法咏唱': 1 } },
    { name: '符印使', ranks: { '魔法符印': 1 } },
    { name: '美食家', ranks: { '烹饪': 1 } },
    { name: '商人', ranks: { '保质期': 1 } }
  ] });
  eq(sixRaw.classes.length, 6);
  eq(sixRaw.classes.map(function (c) { return c.name; }), ['元素师', '舞者', '咏唱师', '符印使', '美食家', '商人']);
  const sixWarns = FU.heroWarnings(sixRaw);
  assert(sixWarns.some(function (w) { return w.indexOf('非精通职业有 6 个') >= 0; }), '6 个非精通职业应被提示');
  assert(!sixWarns.some(function (w) { return w.indexOf('2–3 个职业') >= 0; }), '6 个职业不应提示起始职业数');

  const masterRaw = makeHero({ classes: [
    { name: '元素师', ranks: { '元素魔法': 10 } },
    { name: '舞者', ranks: { '舞蹈': 10 } },
    { name: '咏唱师', ranks: { '魔法咏唱': 10 } },
    { name: '美食家', ranks: { '烹饪': 1 } }
  ] });
  eq(masterRaw.classes.length, 4);
  eq(masterRaw.classes.map(function (c) { return FU.classLevel(c); }), [10, 10, 10, 1]);
  const masterWarns = FU.heroWarnings(masterRaw);
  assert(!masterWarns.some(function (w) { return w.indexOf('非精通职业') >= 0; }), '3 个精通 + 1 个非精通不应触发上限提示');
  eq(masterWarns.length, 0);
});

test('来源标注：法术 / 装备 / 魔物 / 阿尔卡纳均来自核心规则书，职业资源随职业来源', function () {
  function onlyCore(list, label) {
    assert(list.length > 0, label + ' 列表不应为空');
    list.forEach(function (item) {
      eq(item.source, '核心规则书', label + '「' + item.name + '」应标注核心规则书');
    });
  }
  eq(FU.spellList.length, 38);
  eq(FU.equipmentList.length, 95);
  eq(FU.bestiaryList.length, 56);
  eq(FU.arcanaList.length, 19);
  onlyCore(FU.spellList, '法术');
  onlyCore(FU.equipmentList, '装备');
  onlyCore(FU.bestiaryList, '魔物');
  onlyCore(FU.arcanaList, '阿尔卡纳');
  eq(FU.arcanaByName.get('熔炉奥灵').source, '核心规则书');
  eq(FU.spellByName.get('巨岩').source, '核心规则书');

  const byClass = {};
  const bySource = {};
  FU.resourceList.forEach(function (r) {
    assert(r.source, '职业资源「' + r.name + '」应有来源');
    byClass[r.class] = r.source;
    bySource[r.source] = (bySource[r.source] || 0) + 1;
  });
  eq(FU.resourceList.length, 151);
  eq(byClass['符印使'], '高度奇幻');
  eq(byClass['咏唱师'], '高度奇幻');
  eq(byClass['念力师'], '科技奇幻');
  eq(byClass['园艺师'], '自然奇幻');
  eq(byClass['死灵法师'], '奖励内容');
  eq(byClass['秘仪师'], '核心规则书');
  assert(bySource['核心规则书'] > 0 && bySource['高度奇幻'] > 0 && bySource['奖励内容'] > 0, '职业资源应覆盖多种来源');
});

console.log('\n[12] 网团资源申请：服务端批准后的角色资源调整');
test('非冲突时调整 HP/MP/IP/FP 并夹到 0..上限', function () {
  const hero = makeHero({ id: 'res-hero', name: '资源测试' });
  const max = FU.deriveHero(hero);
  const s = { heroes: [hero], combat: null };
  let r = FU.adjustHeroResource(s, hero.id, 'hp', -5);
  eq(r.before, max.maxHp);
  eq(r.after, max.maxHp - 5);
  eq(r.changed, true);
  eq(r.inCombat, false);
  eq(r.clamped, false);
  eq(hero.state.hp, max.maxHp - 5);

  r = FU.adjustHeroResource(s, hero.id, 'hp', 99999);
  eq(r.after, max.maxHp);
  eq(r.clamped, true);
  eq(hero.state.hp, max.maxHp);

  r = FU.adjustHeroResource(s, hero.id, 'hp', -99999);
  eq(r.before, max.maxHp);
  eq(r.after, 0);
  eq(r.clamped, true);
  eq(hero.state.hp, 0);

  r = FU.adjustHeroResource(s, hero.id, 'hp', 1);
  eq(r.after, 1);
  eq(hero.state.hp, 1);

  r = FU.adjustHeroResource(s, hero.id, 'mp', -3);
  eq(r.field, 'mp');
  eq(r.after, max.maxMp - 3);
  eq(hero.state.mp, max.maxMp - 3);

  r = FU.adjustHeroResource(s, hero.id, 'ip', -2);
  eq(r.after, Math.max(0, max.maxIp - 2));
  eq(hero.state.ip, r.after);

  r = FU.adjustHeroResource(s, hero.id, 'fp', 999);
  eq(r.max, 99);
  eq(r.after, 99);
  eq(r.clamped, true);
  eq(hero.state.fp, 99);
});
test('关闭认领/非法参数会报错', function () {
  const hero = makeHero({ id: 'res-bad', name: '坏参数' });
  const s = { heroes: [hero], combat: null };
  assert.throws(function () { FU.adjustHeroResource(s, hero.id, 'xp', 1); }, /只能调整/);
  assert.throws(function () { FU.adjustHeroResource(s, hero.id, 'hp', 0); }, /非零整数/);
  assert.throws(function () { FU.adjustHeroResource(s, hero.id, 'hp', 1.5); }, /非零整数/);
  assert.throws(function () { FU.adjustHeroResource(s, 'nope', 'hp', 1); }, /找不到/);
  assert.throws(function () { FU.adjustHeroResource(null, hero.id, 'hp', 1); }, /英雄/);
});
test('冲突中 HP 以英雄单位为准，归零倒下、回升复活并写日志', function () {
  const hero = makeHero({ id: 'res-combat', name: '战斗资源' });
  const foe = FU.createFoeUnit(FU.mobByName.get('灰吼'), { role: 'minion', id: 'res-foe' });
  const c = FU.startCombat({ heroes: [hero], foes: [foe], firstSide: 'hero' });
  const unit = c.units.find(function (u) { return u.kind === 'hero'; });
  const s = { heroes: [hero], combat: c };
  hero.state.hp = 1;
  unit.hp = 5;
  let r = FU.adjustHeroResource(s, hero.id, 'hp', -10);
  eq(r.inCombat, true);
  eq(r.before, 5);
  eq(r.after, 0);
  eq(unit.alive, false);
  eq(unit.hp, 0);
  eq(hero.state.hp, 0);

  r = FU.adjustHeroResource(s, hero.id, 'hp', 3);
  eq(r.before, 0);
  eq(r.after, 3);
  eq(unit.alive, true);
  eq(unit.hp, 3);
  eq(hero.state.hp, 3);
  assert(c.remaining[unit.side].indexOf(unit.id) >= 0, '复活后应重新进入本轮的剩余行动');
  assert(c.log.some(function (entry) { return String(entry.text).indexOf('重新站起') >= 0; }), '复活应写入冲突日志');

  r = FU.adjustHeroResource(s, hero.id, 'mp', -4);
  eq(unit.mp, r.after);
  eq(hero.state.mp, r.after);
  eq(unit.alive, true);
});

test('设计工坊：自制魔物规范化、同级参考与 NPC 设计字段', function () {
  const raw = {
    name: '  自拟守夜犬  ', level: 999, species: '不存在的物种', description: 'x',
    traits: ['先手', '先手', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'],
    stats: { dex: 8, ins: 10, mig: 12, wlp: 6, hp: 9999, mp: -5, init: 99 },
    def: 99, mdef: 99,
    attacks: [
      { name: '撕咬', attrs: ['MIG', 'BAD', 'DEX'], hitBonus: 99, hrBonus: 99, damageType: '地', description: '咬' },
      { name: '扑击', attrs: [], hitBonus: 0, hrBonus: 9, damageType: '光', noDamage: true }
    ],
    spells: Array.from({ length: 14 }, function (_, i) { return '法术' + i; }),
    otherActions: 'x'.repeat(900), specialRules: 'y'.repeat(1300)
  };
  const m = FU.normalizeCustomMob(raw);
  eq(m.name, '自拟守夜犬');
  eq(m.level, 99);
  eq(m.species, data.species[0], '未知物种回退到资料里的第一个物种');
  eq(m.custom, true);
  eq(m.source, FU.CUSTOM_MOB_SOURCE);
  eq(m.source, '自制 · 设计工坊');
  eq(m.stats, { dex: 8, ins: 10, mig: 12, wlp: 6, hp: 999, crisis: 499, mp: 0, init: 40 });
  eq(m.def, 30);
  eq(m.mdef, 30);
  eq(m.traits, ['先手', 'A', 'B', 'C', 'D', 'E', 'F', 'G']);
  eq(m.attacks.length, 2);
  eq(m.attacks[0].attrs, ['MIG', 'DEX']);
  eq(m.attacks[0].hitBonus, 20);
  eq(m.attacks[0].hrBonus, 40);
  eq(m.attacks[0].damageType, '土');
  eq(m.attacks[0].noDamage, false);
  eq(m.attacks[1].attrs, ['DEX', 'MIG']);
  eq(m.attacks[1].noDamage, true);
  eq(m.attacks[1].damageType, '');
  eq(m.attacks[1].hrBonus, 0);
  eq(m.spells.length, 12);
  eq(m.otherActions.length, 800);
  eq(m.specialRules.length, 1200);

  const d = FU.normalizeCustomMob({});
  eq(d.name, '未命名魔物');
  eq(d.level, 5);
  eq(d.stats, { dex: 8, ins: 8, mig: 8, wlp: 8, hp: 50, crisis: 25, mp: 40, init: 8 });
  eq(d.attacks, []);

  const unit = FU.createFoeUnit(m);
  eq(unit.profiles.map(function (p) { return p.name; }), ['撕咬', '扑击']);
  eq(unit.hp, 999);
  eq(unit.init, 40);

  const ref = FU.mobReference(5);
  eq(ref.exact, true);
  eq(ref.hp, [40, 70]);
  eq(FU.mobReference(7).refLevel, 5, '没有 7 级样本时参考最近的 5 级');
  const warns = FU.mobDesignWarnings(m);
  assert(warns.some(function (w) { return w.indexOf('生命值') >= 0; }), '超界生命应给出设计提示');
  const blankWarns = FU.mobDesignWarnings({ stats: { dex: 8, ins: 8, mig: 8, wlp: 8, hp: 50, mp: 40, init: 8 }, level: 5 });
  eq(blankWarns.length, 1);
  assert(blankWarns[0].indexOf('没有任何会造成伤害的攻击') >= 0, '空白魔物应提示没有任何会造成伤害的攻击');

  const camp = FU.normalizeCampaign({ npcs: [
    { name: '守夜人', design: { species: ' 人类 ', appearance: 'a', personality: '', voice: '', want: '', fear: '', secret: 's', relation: '', hook: '', extra: 'zz' } },
    { name: '空洞', design: { species: ' ', appearance: '' } }
  ] });
  eq(camp.npcs[0].design.species, '人类');
  eq(camp.npcs[0].design.secret, 's');
  eq('extra' in camp.npcs[0].design, false);
  eq(camp.npcs[1].design, undefined, '全空白的 NPC 设计不写入');
  eq(FU.normalizeNpcDesign({ species: 'a'.repeat(400) }).species.length, 30, '种类截断到 30 字');
  eq(FU.normalizeNpcDesign({ appearance: 'a'.repeat(400) }).appearance.length, 200);
  eq(FU.normalizeNpcDesign({ secret: 'a'.repeat(400) }).secret.length, 240);
  eq(FU.normalizeNpcDesign({}), null);
  eq(FU.npcDesignSummary(camp.npcs[0].design).length > 0, true);

  const st = FU.normalizeState({
    customMobs: Array.from({ length: 201 }, function (_, i) { return { name: '甲' + i }; }),
    campaigns: [{ npcs: [{ name: 'x', design: { species: '精灵' } }] }]
  });
  eq(st.customMobs.length, 200);
  eq(st.customMobs[0].source, '自制 · 设计工坊');
  eq(st.campaigns[0].npcs[0].design.species, '精灵');
  eq(FU.normalizeState({}).customMobs, [], '旧存档自动补 customMobs');
});

test('设计工坊：奇能草稿规范化、提问拆分、样本统计与护栏提示', function () {
  eq(FU.quirkList.length, 46, '资料库里的奇能样本数');
  const st = FU.quirkSampleStats();
  eq(st.count, 46);
  eq(st.withQuestions, 45);
  eq(st.avgQuestions, 3.2);
  assert(st.options > 0 && st.storyPoints > 0 && st.lose > 0, '样本统计应覆盖常见结构');

  const blank = FU.blankQuirkDraft();
  eq(Object.keys(blank), ['name', 'concept', 'questions', 'mechanic', 'cost', 'ending']);
  eq(blank.name, '');
  eq(FU.normalizeQuirkDraft(null), blank);
  const norm = FU.normalizeQuirkDraft({ name: '  ' + '甲'.repeat(50) + '  ', concept: '乙'.repeat(400), questions: 'q'.repeat(700), extra: 'drop' });
  eq(norm.name.length, 30);
  eq(norm.concept.length, 240);
  eq(norm.questions.length, 600);
  eq('extra' in norm, false);

  eq(FU.quirkDraftQuestions('1. 你是谁？\n2. 为何离开？'), ['你是谁？', '为何离开？']);
  eq(FU.quirkDraftQuestions('- 第一问?\n第二问'), ['第一问?', '第二问']);
  eq(FU.quirkDraftQuestions(''), []);

  const text = FU.quirkDraftText({ name: '测试', concept: '身份', questions: '你是谁？\n为何离开？', mechanic: '每场一次', cost: '代价', ending: '终局' });
  assert(text.indexOf('【奇能 · 测试】') === 0, '文本以标题开头');
  assert(text.indexOf('1. 你是谁？') >= 0 && text.indexOf('2. 为何离开？') >= 0, '问题编号');
  assert(text.indexOf('核心机制：\n每场一次') >= 0 && text.indexOf('代价与限制：\n代价') >= 0, '分段文本');

  const blankWarns = FU.quirkDraftWarnings({});
  eq(blankWarns.length, 6);
  const oneQ = FU.quirkDraftWarnings({ name: 'x', concept: 'y', questions: '只有一问？', mechanic: 'm', cost: 'c', ending: 'e' });
  assert(oneQ.some(function (w) { return w.indexOf('只有 1 个引导问题') >= 0; }), '单问题提示');
  const tooMany = FU.quirkDraftWarnings({ name: 'x', concept: 'y', questions: '一？\n二？\n三？\n四？\n五？\n六？\n七？', mechanic: 'm', cost: 'c', ending: 'e' });
  assert(tooMany.some(function (w) { return w.indexOf('偏多') >= 0; }), '问题过多提示');
  const big = FU.quirkDraftWarnings({ name: 'x', concept: '+5 力量', questions: '一？\n二？', mechanic: '+3 精准', cost: 'c', ending: 'e' });
  assert(big.some(function (w) { return w.indexOf('+5') >= 0 && w.indexOf('+4') >= 0; }), '超出 +4 的加值提示');
  const ok = FU.quirkDraftWarnings({ name: 'x', concept: 'y', questions: '一？\n二？\n三？', mechanic: '+2 精准', cost: 'c', ending: 'e' });
  eq(ok, [], '完整且合规的草稿无提示');
});

test('设计工坊：奇能面板参考分（样本分布、权重、词条与判档）', function () {
  const dist = FU.quirkPanelDist();
  eq(dist, { min: 0.5, p25: 2, p50: 4, p75: 7.1, p90: 9.2, max: 14 });
  eq(FU.quirkSamplePanels().length, 46);
  const byNet = {};
  FU.quirkSamplePanels().forEach(function (r) { byNet[r.name] = r.net; });
  eq(byNet['逃亡实验体'], 0.5);
  eq(byNet['悠长梦境'], 0.8);
  eq(byNet['两手空空'], 6.4);
  eq(byNet['光辉命运'], 7.1);
  eq(byNet['誓言的枷锁'], 14);
  eq(byNet['悔罪执法者'], 11.7);

  const basic = FU.quirkPanel('你造成 999 点伤害，无视抵抗和免疫。');
  eq(basic.net, 14);
  eq(basic.benefit, 14);
  eq(basic.cost, 0);
  assert(basic.hits.some(function (h) { return h.cat === 'numeric' && h.label === '999 点伤害' && h.pts === 12; }), '数值词条');
  assert(basic.hits.some(function (h) { return h.cat === 'defense' && h.label === '无视抗性/免疫'; }), '防护词条');

  const disc = FU.quirkPanel('从以下选项中选择一项法术习得。每场游戏限一次。');
  eq(disc.benefit, 2.3, '多选项按 0.9 折');
  eq(disc.cost, 1.5);
  eq(disc.net, 0.8);
  assert(disc.hits.some(function (h) { return h.cat === 'adjust' && h.label === '多选项折扣'; }), '折扣词条');

  const draft = FU.quirkPanelForDraft({ mechanic: '每场游戏限一次，你造成的伤害+2。', cost: '你对火焰具有弱点。' });
  eq(draft.net, -1.9);
  eq(draft.cost, 3.5);
  eq(FU.quirkPanelForDraft({}).net, 0);
  eq(FU.quirkPanelForDraft(null).net, 0);

  eq(FU.quirkPanelVerdict(9.2).band, 'high');
  eq(FU.quirkPanelVerdict(7.1).band, 'above');
  eq(FU.quirkPanelVerdict(4).band, 'mid');
  eq(FU.quirkPanelVerdict(2).band, 'low');
  assert(FU.quirkPanelVerdict(4).label.indexOf('官方中段') >= 0);
});

test('自创奇能：存档归一化、角色卡解析与导出导入', function () {
  const cq = FU.normalizeCustomQuirk({ name: '雨中的守桥人', concept: '守桥', questions: '桥为何而守？\n雨停之后你去哪？', mechanic: '每场游戏限一次，可以重掷一次检定。', cost: 'GM 可给 1 点物语点。', ending: '换一个英雄技能。' });
  eq(cq.name, '雨中的守桥人');
  assert(cq.id.indexOf('cquirk') >= 0, '自创奇能有独立 id');
  eq(FU.normalizeCustomQuirk({}).name, '未命名奇能');
  const dupes = FU.normalizeCustomQuirks([{ name: '堕落天使' }, { name: '堕落天使' }, { name: '堕落天使' }]);
  eq(dupes.length, 3);
  eq(dupes[0].name, '堕落天使·自创2', '与官方同名时避让');
  eq(new Set(dupes.map(function (q) { return q.name; })).size, 3, '自创条目之间不重名');
  const many = FU.normalizeCustomQuirks(Array.from({ length: 61 }, function (_, i) { return { name: '自创' + i }; }));
  eq(many.length, FU.CUSTOM_QUIRKS_MAX);
  eq(FU.CUSTOM_QUIRKS_MAX, 60);

  const entry = FU.customQuirkEntry(cq);
  eq(entry.name, '雨中的守桥人');
  eq(entry.source, FU.CUSTOM_QUIRK_SOURCE);
  eq(entry.custom, true);
  assert(entry.content.indexOf('引导问题：') >= 0 && entry.content.indexOf('核心机制：') >= 0, '条目正文含引导问题与机制');
  eq(FU.quirkDraftBody(cq), entry.content);

  const st = FU.normalizeState({
    customQuirks: [cq],
    heroes: [{ name: '甲', quirks: ['雨中的守桥人', '不存在奇能', '堕落天使'] }]
  });
  eq(st.customQuirks.length, 1);
  eq(st.heroes[0].quirks, ['雨中的守桥人', '堕落天使'], '自创奇能名保留，未知丢弃');
  eq(FU.normalizeState({}).customQuirks, [], '旧存档自动补 customQuirks');
  eq(FU.normalizeHero({ quirks: ['雨中的守桥人'] }).quirks, [], '没有自创奇能名单时只认官方');
  eq(FU.normalizeHero({ quirks: ['雨中的守桥人'] }, ['雨中的守桥人']).quirks, ['雨中的守桥人'], '传入自创名单后保留');

  const hero = FU.normalizeHero({ name: '乙', quirks: ['雨中的守桥人'] }, ['雨中的守桥人']);
  const file = FU.exportHero(hero, [cq]);
  eq(file.customQuirks.length, 1, '导出文件附上用到的自创奇能');
  eq(file.customQuirks[0].name, '雨中的守桥人');
  const imported = FU.importHero(JSON.stringify(file));
  eq(imported.ok, true);
  eq(imported.hero.quirks, ['雨中的守桥人'], '导入后奇能名不被丢掉');
  eq(imported.customQuirks.length, 1, '导入返回自创奇能定义');
  const fileNoUse = FU.exportHero(FU.normalizeHero({ name: '丙', quirks: ['堕落天使'] }), [cq]);
  eq('customQuirks' in fileNoUse, false, '没用到自创奇能时不附带定义');
  const libImport = FU.importHero({ format: FU.HERO_FILE_FORMAT, hero: hero }, { quirkNames: ['雨中的守桥人'] });
  eq(libImport.hero.quirks, ['雨中的守桥人'], '角色库导入可传当前自创名单');
});

console.log('\n========== 结果 ==========');
console.log('通过 ' + passed + ' 项，失败 ' + failed + ' 项');
process.exitCode = failed ? 1 : 0;
