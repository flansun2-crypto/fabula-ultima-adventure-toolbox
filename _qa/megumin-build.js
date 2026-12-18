'use strict';
/* 用工具箱的规则引擎生成 20 级慧慧：单英雄 JSON + 可导入备份。 */
const fs = require('fs');
const path = require('path');

const APP = path.resolve(__dirname, '..');
const OUT = path.resolve(APP, '..');
const FU = require(path.join(APP, 'core.js')).buildFU(require(path.join(APP, 'data.json')));

const hero = {
  id: 'hero-megumin',
  name: '慧慧',
  identity: '红魔族的天才爆裂魔法师',
  origin: '红魔族之里',
  theme: '野心',
  attrs: { dex: 6, ins: 12, mig: 6, wlp: 10 },
  classes: [
    { name: '元素师', option: null, ranks: { '元素魔法': 5, '灾难': 3, '魔法炮击': 2 } },
    { name: '博学士', option: null, ranks: { '集中': 5, '快速评估': 3, '灵光一闪': 2 } }
  ],
  spells: ['焰流', '炎弹', '闪电击', '元素幕障', '元素武器'],
  heroicSkills: ['火山', '强效法术'],
  quirks: [],
  arcana: [],
  inventions: [],
  gear: {
    weapons: ['法杖'],
    armor: '贤者长袍',
    shield: null,
    startingFunds: 70,
    extraSpend: 0
  },
  // 集中 5 级：最大 MP +15。工具箱不会自动套用职业被动，所以手动记入 extra.mp。
  extra: { hp: 0, mp: 15, ip: 0, pdef: 0, mdef: 0, init: 0 },
  bonds: [
    { name: '佐藤和真', emotions: ['赞赏', '喜爱', '忠诚'] },
    { name: '芸芸', emotions: ['赞赏', '喜爱'] },
    { name: '爆裂魔法', emotions: ['喜爱', '忠诚', '赞赏'] },
    { name: '红魔族', emotions: ['忠诚', '喜爱'] }
  ],
  notes: '红魔族的天才魔法师，自称“惠惠”。把元素师的究极法术“火山”改名为“爆裂魔法”。每天都要来一发，然后倒头就睡（一天只能用一次哦）。卡面已手动计入集中 +15 MP；强效法术、灾难的加值需在施法时手动结算。'
};

const clean = FU.normalizeHero(hero);
const d = FU.deriveHero(clean);
const warnings = FU.heroWarnings(clean);

// 单英雄 JSON
const heroOut = Object.assign({}, clean);
heroOut.state = { hp: d.maxHp, mp: d.maxMp, ip: d.maxIp, fp: 3 };
fs.writeFileSync(path.join(OUT, '慧慧-20级英雄.json'), JSON.stringify(heroOut, null, 2) + '\n', 'utf8');

// 可导入备份：3 位示例英雄 + 慧慧，保留示例战役
const state = FU.normalizeState(FU.initialState());
state.heroes = [heroOut].concat(state.heroes.filter(h => h.id !== heroOut.id));
const backup = {
  app: '最终物语 · 冒险工具箱',
  format: 'fu-adventure-toolbox-backup',
  version: 1,
  exportedAt: new Date().toISOString(),
  state: state
};
fs.writeFileSync(path.join(OUT, '慧慧-20级-完整存档.json'), JSON.stringify(backup, null, 2) + '\n', 'utf8');

console.log(JSON.stringify({
  level: d.level,
  attrs: clean.attrs,
  maxHp: d.maxHp, maxMp: d.maxMp, maxIp: d.maxIp,
  pdef: d.pdef, mdef: d.mdef, init: d.init, crisis: d.crisis,
  budget: d.budget, spent: d.spent, wallet: d.wallet,
  state: heroOut.state,
  warnings,
  spells: clean.spells,
  heroicSkills: clean.heroicSkills,
  breakdown: d.breakdown
}, null, 2));
