/*!
 * 最终物语 · 冒险工具箱 — 核心规则与数据模型
 * 纯前端、无依赖。浏览器中挂载为 window.buildFU；
 * Node 中通过 require('./core.js').buildFU(data) 使用（供测试）。
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.FUFactory = api;
    root.buildFU = api.buildFU;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const DIE_STEPS = [6, 8, 10, 12];
  const ATTR_KEYS = ['dex', 'ins', 'mig', 'wlp'];
  const ATTRS = {
    dex: { key: 'dex', upper: 'DEX', name: '灵巧', blurb: '身法、精准与速度' },
    ins: { key: 'ins', upper: 'INS', name: '洞察', blurb: '感知、直觉与心智' },
    mig: { key: 'mig', upper: 'MIG', name: '力量', blurb: '体魄、力气与耐力' },
    wlp: { key: 'wlp', upper: 'WLP', name: '意志', blurb: '魅力、信念与心气' }
  };

  const STATUS_DEFS = [
    { id: 'dazed', name: '眩晕', en: 'Dazed', mods: { INS: -1 }, desc: '洞察骰降低一阶。' },
    { id: 'angry', name: '愤怒', en: 'Angry', aliases: ['激怒'], mods: { DEX: -1, INS: -1 }, desc: '灵巧与洞察骰各降低一阶。' },
    { id: 'poisoned', name: '中毒', en: 'Poisoned', mods: { MIG: -1, WLP: -1 }, desc: '力量与意志骰各降低一阶。' },
    { id: 'shaken', name: '动摇', en: 'Shaken', mods: { WLP: -1 }, desc: '意志骰降低一阶。' },
    { id: 'slow', name: '缓慢', en: 'Slow', aliases: ['迟缓'], mods: { DEX: -1 }, desc: '灵巧骰降低一阶。' },
    { id: 'weak', name: '虚弱', en: 'Weak', mods: { MIG: -1 }, desc: '力量骰降低一阶。' }
  ];
  const STATUS_BY_ID = {};
  const STATUS_ALIASES = {};
  STATUS_DEFS.forEach(function (s) {
    STATUS_BY_ID[s.id] = s;
    STATUS_ALIASES[s.name] = s.id;
    STATUS_ALIASES[s.en] = s.id;
    (s.aliases || []).forEach(function (a) { STATUS_ALIASES[a] = s.id; });
  });
  const STATUS_ORDER = ['dazed', 'angry', 'poisoned', 'shaken', 'slow', 'weak'];

  const BOND_PAIRS = [
    ['赞赏', '自卑'],
    ['忠诚', '怀疑'],
    ['喜爱', '仇恨']
  ];
  const BOND_ALL = BOND_PAIRS.reduce(function (a, p) { return a.concat(p); }, []);
  const ARCANA_MAX = 6;
  const INVENTIONS_MAX = 8;
  const INVENTION_POWERS = [
    { key: 'small', label: '小', cost: 100 },
    { key: 'medium', label: '中', cost: 200 },
    { key: 'large', label: '大', cost: 400 },
    { key: 'supreme', label: '强', cost: 800 }
  ];
  const INVENTION_SCOPES = [
    { key: 'self', label: '个体', multiplier: 1 },
    { key: 'small', label: '小型', multiplier: 2 },
    { key: 'large', label: '大型', multiplier: 3 },
    { key: 'huge', label: '巨型', multiplier: 4 }
  ];
  const INVENTION_DURABILITIES = [
    { key: 'consumable', label: '消耗品', aliases: ['一次性'], multiplier: 1 },
    { key: 'permanent', label: '永久性', aliases: ['永久'], multiplier: 5 }
  ];

  const THEMES = [
    { name: '野心', hint: '你想要证明什么？' },
    { name: '愤怒', hint: '什么让你无法释怀？' },
    { name: '归属', hint: '哪里才是你的家？' },
    { name: '怀疑', hint: '你还能相信谁？' },
    { name: '责任', hint: '你背负着怎样的承诺？' },
    { name: '内疚', hint: '你想弥补什么？' },
    { name: '希望', hint: '你相信明天会更好吗？' },
    { name: '正义', hint: '你愿意为公平付出什么？' },
    { name: '慈悲', hint: '你愿意为他人做到什么地步？' },
    { name: '复仇', hint: '你要向谁讨回什么？' }
  ];

  const OPPORTUNITIES = [
    { name: '优势', desc: '你或一名盟友的下一次检定获得 +4 修正值。' },
    { name: '苦难', desc: '你选择的一名生物获得眩晕、动摇、缓慢、虚弱之一。' },
    { name: '羁绊', desc: '你创建一个新羁绊，或为已有羁绊添加一种新情感。' },
    { name: '失言', desc: '你选择一名场景内的生物；其控制者就某事做出对你有利的妥协。' },
    { name: '亲睐', desc: '你赢得某人的支持、好感或帮助。' },
    { name: '线索', desc: '你发现一条有用的线索或一个关键细节。' },
    { name: '丢失', desc: '一件物品遗失、损坏或被夺走；具体物品由相关方确定。' },
    { name: '进展', desc: '一个命刻填充或擦除 2 格。' },
    { name: '情节转折', desc: '你选择一个合理的情节转折，并使其发生。' },
    { name: '扫描', desc: '你发现一个生物的一项弱点或特质。' },
    { name: '揭秘', desc: '你得知一个生物的目标与动机。' }
  ];

  const ROLE_INFO = {
    minion: {
      id: 'minion', name: '小兵', hpMult: 1, mpMult: 1, turns: 1, initBonus: 0, extraSkills: 0, countAs: 1,
      desc: '算作 1 个同等级小兵。每轮 1 个回合。'
    },
    elite: {
      id: 'elite', name: '精英', hpMult: 2, mpMult: 1, turns: 2, initBonus: 2, extraSkills: 1, countAs: 2,
      desc: '算作 2 个同等级小兵：HP ×2、额外 1 个技能、每轮 2 个回合、先攻 +2。'
    },
    champion: {
      id: 'champion', name: '冠名', hpMult: 'k', mpMult: 2, turns: 'k', initBonus: 'k', extraSkills: 'k', countAs: 'k',
      desc: '算作 k 个同等级小兵：HP ×k、MP ×2、额外 k 个技能、每轮 k 个回合、先攻 +k。'
    }
  };

  const TRAINING_ORDER = ['近战武器', '远程武器', '防具', '盾牌'];
  const ELEMENT_LABELS = {
    '火': '火系', '冰': '冰系', '雷': '雷系', '风': '风系', '土': '土系',
    '光': '光系', '暗': '暗系', '毒': '毒系', '物理': '物理', '精神': '精神'
  };

  function uid(prefix) {
    return (prefix || 'id') + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
  }
  function clone(v) {
    return v === undefined ? v : JSON.parse(JSON.stringify(v));
  }
  function clamp(n, min, max) {
    n = Number(n);
    if (!Number.isFinite(n)) n = min;
    return Math.min(max, Math.max(min, n));
  }
  function toInt(v, fallback) {
    const n = parseInt(v, 10);
    return Number.isFinite(n) ? n : (fallback === undefined ? 0 : fallback);
  }
  function str(v) {
    return v === null || v === undefined ? '' : String(v);
  }
  function dieVal(v) {
    const n = Number(v);
    return DIE_STEPS.indexOf(n) >= 0 ? n : 8;
  }
  function dieIndex(v) {
    const i = DIE_STEPS.indexOf(Number(v));
    return i >= 0 ? i : 1;
  }
  function normalizeStatusId(x) {
    if (x === null || x === undefined) return null;
    const s = String(x).trim();
    if (STATUS_BY_ID[s]) return s;
    return STATUS_ALIASES[s] || null;
  }
  function normalizeStatuses(list) {
    const out = [];
    (Array.isArray(list) ? list : []).forEach(function (x) {
      const id = normalizeStatusId(x);
      if (id && out.indexOf(id) < 0) out.push(id);
    });
    return out;
  }
  function statusName(id) {
    const s = STATUS_BY_ID[normalizeStatusId(id)];
    return s ? s.name : String(id);
  }
  function dlLabel(dl) {
    const n = Number(dl);
    if (!Number.isFinite(n)) return '自定义';
    if (n <= 7) return '简单';
    if (n <= 10) return '标准';
    if (n <= 13) return '困难';
    return '极难';
  }
  function damageTypeLabel(t) {
    const s = str(t).trim();
    if (!s) return '物理';
    if (ELEMENT_LABELS[s]) return ELEMENT_LABELS[s];
    if (/系$/.test(s) || s === '物理' || s === '精神') return s;
    if (/属性$/.test(s)) return s.replace(/属性$/, '系');
    return s + '系';
  }
  function rollDie(sides, rng) {
    const r = typeof rng === 'function' ? rng() : Math.random();
    return Math.floor(clamp(r, 0, 0.999999999) * Number(sides)) + 1;
  }

  function buildFU(data) {
    if (!data) throw new Error('缺少 FU_DATA 数据包');

    /* ------------------------------ indexes ------------------------------ */
    const classList = Array.isArray(data.classes) ? data.classes : [];
    const spellList = Array.isArray(data.spells) ? data.spells : [];
    const arcanaList = Array.isArray(data.arcana) ? data.arcana : [];
    const heroSkillList = Array.isArray(data.heroSkills) ? data.heroSkills : [];
    const quirkList = Array.isArray(data.quirks) ? data.quirks : [];
    const equipmentList = Array.isArray(data.equipment) ? data.equipment : [];
    const bestiaryList = Array.isArray(data.bestiary) ? data.bestiary : [];

    const classByName = new Map(classList.map(function (c) { return [c.name, c]; }));
    /* Old (pre-rulebook) class names stay loadable: saves written before the
       rulebook alignment store names such as 元素使 instead of 元素师. */
    const classAliasByName = new Map();
    classList.forEach(function (c) {
      (Array.isArray(c.aliases) ? c.aliases : []).forEach(function (alias) {
        if (alias && !classByName.has(alias) && !classAliasByName.has(alias)) classAliasByName.set(alias, c);
      });
    });
    const spellByName = new Map(spellList.map(function (s) { return [s.name, s]; }));
    const arcanaByName = new Map(arcanaList.map(function (a) { return [a.name, a]; }));
    const heroSkillByName = new Map(heroSkillList.map(function (s) { return [s.name, s]; }));
    const quirkByName = new Map(quirkList.map(function (q) { return [q.name, q]; }));
    const equipmentByName = new Map(equipmentList.map(function (e) { return [e.name, e]; }));
    const mobByName = new Map(bestiaryList.map(function (b) { return [b.name, b]; }));

    const weaponByName = new Map(equipmentList.filter(function (e) { return e.kind === 'weapon'; }).map(function (e) { return [e.name, e]; }));
    const armorByName = new Map(equipmentList.filter(function (e) { return e.kind === 'armor'; }).map(function (e) { return [e.name, e]; }));
    const shieldByName = new Map(equipmentList.filter(function (e) { return e.kind === 'shield'; }).map(function (e) { return [e.name, e]; }));
    const accessoryByName = new Map(equipmentList.filter(function (e) { return e.kind === 'accessory'; }).map(function (e) { return [e.name, e]; }));
    const noArmor = armorByName.get('无甲') || {
      name: '无甲', kind: 'armor', cost: 0, req: null, exclusive: false, pdefMode: 'dice',
      pdefBonus: 0, pdefFixed: null, mdefBonus: 0, init: 0, traits: '基础防御', buyable: false
    };

    /* ---------------------- class resources (compendium) ---------------- */
    const resourceList = Array.isArray(data.resources) ? data.resources : [];
    const resourceKinds = Array.isArray(data.resourceKinds) ? data.resourceKinds : [];
    const resourceByName = new Map(resourceList.map(function (r) { return [r.kind + '|' + r.name, r]; }));
    const RESOURCE_LISTS = {
      sigils: { kind: '符印', label: '符印' },
      dances: { kind: '舞蹈', label: '舞蹈' },
      tones: { kind: '调式', label: '调式' },
      timbres: { kind: '音色', label: '音色' },
      beastForms: { kind: '野兽形态', label: '野兽形态' },
      psychicGifts: { kind: '念力天赋', label: '念力天赋' },
      seeds: { kind: '魔种', label: '魔种' }
    };
    const resourceNameSets = {};
    Object.keys(RESOURCE_LISTS).forEach(function (key) {
      const kind = RESOURCE_LISTS[key].kind;
      if (!resourceNameSets[kind]) {
        resourceNameSets[kind] = new Set(resourceList.filter(function (r) { return r.kind === kind; })
          .map(function (r) { return r.name; }));
      }
    });
    const FOOD_INGREDIENT_LABELS = {
      bitter: '苦', salty: '咸', sour: '酸', sweet: '甜', umami: '鲜', any: '万能'
    };

    /* ---------------------- 修补匠「小工具」装置增益 ------------------- */
    const GADGET_TYPES = [
      { key: 'alchemy', label: '炼金装置' },
      { key: 'infusion', label: '注魔装置' },
      { key: 'magitech', label: '魔导装置' }
    ];
    const GADGET_TIER_LABELS = ['未选', '基础', '进阶', '顶级'];

    function normalizeGadgets(raw) {
      const g = raw && typeof raw === 'object' ? raw : {};
      const out = {};
      GADGET_TYPES.forEach(function (t) {
        out[t.key] = clamp(toInt(g[t.key], 0), 0, 3);
      });
      return out;
    }

    function gadgetPicks(resources) {
      const g = normalizeGadgets(resources && resources.gadgets);
      let n = 0;
      GADGET_TYPES.forEach(function (t) { n += g[t.key]; });
      return n;
    }

    function gadgetList(resources) {
      const g = normalizeGadgets(resources && resources.gadgets);
      return GADGET_TYPES.filter(function (t) { return g[t.key] > 0; }).map(function (t) {
        return t.label + '·' + GADGET_TIER_LABELS[g[t.key]];
      }).join('、');
    }

    function gadgetMismatchText(resources, skillRank) {
      const picks = gadgetPicks(resources);
      const rank = clamp(toInt(skillRank, 0), 0, 99);
      if (picks === rank) return '';
      if (picks > rank) return '已选 ' + picks + ' 项装置增益，超过「小工具」技能等级 ' + rank + '：请降低某项层级或提高技能等级。';
      return '「小工具」技能等级 ' + rank + ' 还可选 ' + (rank - picks) + ' 项装置增益（已选 ' + picks + ' 项）。';
    }

    /* ---------------------- equipment design (rulebook) ----------------- */
    const traitCatalogRaw = data.traits && typeof data.traits === 'object' ? data.traits : {};
    const traitCatalogs = {
      weapon: Array.isArray(traitCatalogRaw.weapon) ? traitCatalogRaw.weapon : [],
      armor: Array.isArray(traitCatalogRaw.armor) ? traitCatalogRaw.armor : [],
      accessory: Array.isArray(traitCatalogRaw.accessory) ? traitCatalogRaw.accessory : []
    };
    const DESIGN_DAMAGE_TYPES = ['火', '冰', '电', '风', '土', '光', '暗', '毒'];
    const DESIGN_STATUS_OPTIONS = ['眩晕', '动摇', '缓慢', '虚弱'];
    const DESIGN_STATUS_PLUS_OPTIONS = ['愤怒', '中毒'];
    const DESIGN_SPECIES = Array.isArray(data.species) && data.species.length
      ? data.species.slice()
      : ['野兽', '构装体', '恶魔', '元素生物', '类人生物', '魔兽', '植物', '不死生物'];
    const DESIGN_ATTRS = ['DEX', 'INS', 'MIG', 'WLP'];
    const DESIGN_WEAPON_EXCLUDED = ['格斗', '匕首', '投掷武器'];

    /* --------------------------- small helpers --------------------------- */
    function findClass(name) {
      return classByName.get(name) || classAliasByName.get(name) || null;
    }

    function classLevel(entry) {
      return Object.keys(entry.ranks || {}).reduce(function (s, k) { return s + toInt(entry.ranks[k], 0); }, 0);
    }

    /* Heroic skills whose prerequisite lists this class (they need the class
       mastered, per each skill's own text).  Used by the compendium class
       card to show what an expansion adds on top of the five class skills. */
    function classHeroSkills(name) {
      const cls = findClass(name);
      if (!cls) return [];
      return heroSkillList.filter(function (h) {
        return Array.isArray(h.tags) && h.tags.indexOf(cls.name) >= 0;
      });
    }

    function makeRankMap(cls, rawRanks, maxTotal) {
      const out = {};
      let remaining = maxTotal === undefined ? 10 : maxTotal;
      const raw = rawRanks && typeof rawRanks === 'object' ? rawRanks : {};
      for (let i = 0; i < cls.skills.length; i++) {
        const sk = cls.skills[i];
        let value = raw[sk.name];
        if (value === undefined && Array.isArray(sk.aliases)) {
          for (let a = 0; a < sk.aliases.length; a++) {
            if (raw[sk.aliases[a]] !== undefined) { value = raw[sk.aliases[a]]; break; }
          }
        }
        let r = clamp(toInt(value, 0), 0, sk.max);
        r = Math.min(r, remaining);
        if (r > 0) {
          out[sk.name] = r;
          remaining -= r;
        }
      }
      return out;
    }

    /* --------------------------- gear helpers --------------------------- */
    function resolveGearItem(pool, kind, name) {
      const key = str(name);
      if (!key) return null;
      const bag = pool && Array.isArray(pool.customItems)
        ? pool.customItems
        : (pool && pool.gear && Array.isArray(pool.gear.customItems) ? pool.gear.customItems : []);
      for (let i = 0; i < bag.length; i++) {
        const it = bag[i];
        if (it && it.name === key && it.kind === kind) return it;
      }
      if (kind === 'weapon') return weaponByName.get(key) || null;
      if (kind === 'armor') return armorByName.get(key) || null;
      if (kind === 'shield') return shieldByName.get(key) || null;
      if (kind === 'accessory') return accessoryByName.get(key) || null;
      return null;
    }

    function collectItemFx(items) {
      const fx = { pdef: 0, mdef: 0, init: 0, hit: 0, spell: 0 };
      (Array.isArray(items) ? items : []).forEach(function (it) {
        if (!it || !it.fx) return;
        ['pdef', 'mdef', 'init', 'hit', 'spell'].forEach(function (k) {
          if (Number.isFinite(Number(it.fx[k]))) fx[k] += Number(it.fx[k]);
        });
      });
      return fx;
    }

    function traitParamOptions(param) {
      switch (param) {
        case 'status': case 'statusBasic': return DESIGN_STATUS_OPTIONS.slice();
        case 'statusPlus': return DESIGN_STATUS_PLUS_OPTIONS.slice();
        case 'dmg': case 'dmg2': return DESIGN_DAMAGE_TYPES.slice();
        case 'dmgAll': return ['物理'].concat(DESIGN_DAMAGE_TYPES);
        case 'species': case 'species2': return DESIGN_SPECIES.slice();
        case 'weaponType': return ['近战', '远程'];
        default: return [];
      }
    }

    function resolveTrait(kind, spec) {
      const s = spec || {};
      if (s.traitId === 'custom') {
        const name = str(s.traitName).trim().slice(0, 40);
        const text = str(s.traitText).trim().slice(0, 400);
        const cost = clamp(toInt(s.traitCost, 0), 0, 99999);
        if (!name && !text) return { error: '自定义特性需要填写名称或效果。' };
        return { custom: true, name: name || '自定义特性', text: text, cost: cost, fx: {}, p1: '', p2: '' };
      }
      if (!s.traitId) return null;
      const catalog = kind === 'weapon' ? traitCatalogs.weapon : kind === 'accessory' ? traitCatalogs.accessory : traitCatalogs.armor;
      const t = catalog.find(function (x) { return x && x.id === s.traitId; });
      if (!t) return { error: '找不到这个特性。' };
      const options = traitParamOptions(t.param);
      let text = str(t.effect);
      let p1 = '', p2 = '';
      if (t.param === 'dmg2' || t.param === 'species2') {
        p1 = str(s.p1); p2 = str(s.p2);
        if (options.indexOf(p1) < 0 || options.indexOf(p2) < 0) return { error: '请为「' + t.name + '」选择两个参数。' };
        if (p1 === p2) return { error: '「' + t.name + '」的两个参数不能相同。' };
        text = text.replace('{p2}', p2).replace('{p}', p1);
      } else if (t.param) {
        p1 = str(s.p1);
        if (options.indexOf(p1) < 0) return { error: '请为「' + t.name + '」选择参数。' };
        text = text.replace('{p}', p1);
      }
      return {
        custom: false, id: t.id, name: t.name, text: text, cost: toInt(t.cost, 0),
        fx: Object.assign({}, t.fx || {}), p1: p1, p2: p2
      };
    }

    function designItem(spec) {
      const s = spec && typeof spec === 'object' ? spec : {};
      const kind = ['weapon', 'armor', 'shield', 'accessory'].indexOf(s.kind) >= 0 ? s.kind : null;
      if (!kind) return { ok: false, error: '请选择装备类型。' };
      const breakdown = [];
      function addFx(label, amount) { if (amount) breakdown.push({ label: label, amount: amount }); }
      const itemName = str(s.name).trim().slice(0, 60);

      if (kind === 'weapon') {
        const base = weaponByName.get(s.base);
        if (!base || !base.buyable) return { ok: false, error: '请选择一件基础武器作为基底（徒手与临时武器不能作为基底）。' };
        const dmg = str(s.damageType) || '物理';
        if (dmg !== '物理' && DESIGN_DAMAGE_TYPES.indexOf(dmg) < 0) return { ok: false, error: '伤害类型无效。' };
        const hands = toInt(s.hands, base.hands) === 2 ? 2 : 1;
        let hr = toInt(base.hrBonus, 0);
        if (base.hands >= 2) {
          if (hands === 1) hr -= 4;
        } else if (hands === 2) {
          if (DESIGN_WEAPON_EXCLUDED.indexOf(base.category) >= 0) return { ok: false, error: '「' + base.category + '」类武器不能改为双手武器。' };
          hr += 4;
        }
        const hitPlus = toInt(s.hitPlus, 0) > 0 ? 1 : 0;
        if (hitPlus && toInt(base.hitBonus, 0) > 0) return { ok: false, error: '该基底已有命中加值，不能应用「命中+1」。' };
        const hrPlus = toInt(s.hrPlus, 0) > 0 ? 4 : 0;
        const attrs = Array.isArray(s.attrs) && s.attrs.length === 2
          ? s.attrs.map(function (a) { return String(a).toUpperCase(); })
          : base.attrs.slice();
        if (attrs.length !== 2 || DESIGN_ATTRS.indexOf(attrs[0]) < 0 || DESIGN_ATTRS.indexOf(attrs[1]) < 0) {
          return { ok: false, error: '命中属性无效。' };
        }
        const attrsChanged = attrs[0] !== (base.attrs[0] || '') || attrs[1] !== (base.attrs[1] || '');
        const trait = resolveTrait('weapon', s);
        if (trait && trait.error) return { ok: false, error: trait.error };
        let cost = toInt(base.cost, 0);
        addFx('基础武器：' + base.name, toInt(base.cost, 0));
        if (dmg !== '物理') { cost += 100; addFx('伤害类型改为' + dmg, 100); }
        if (attrsChanged && attrs[0] === attrs[1]) { cost += 50; addFx('单一属性', 50); }
        if (hitPlus) { cost += 100; addFx('命中检定+1', 100); }
        if (hrPlus) { cost += 200; addFx('伤害+4', 200); }
        if (trait) { cost += trait.cost; addFx('特性：' + trait.name, trait.cost); }
        const finalHr = hr + hrPlus;
        const exclusive = !!base.exclusive || finalHr >= 10;
        const req = exclusive ? (base.req || (base.range === '远程' ? '远程武器' : '近战武器')) : null;
        const item = {
          name: itemName || ('自制' + base.name), kind: 'weapon', category: base.category, cost: cost,
          req: req, exclusive: exclusive, hands: hands, range: base.range,
          attrs: attrs, hitBonus: toInt(base.hitBonus, 0) + hitPlus, hrBonus: finalHr,
          damageType: dmg, traits: trait ? trait.text : '', buyable: false, rare: true, custom: true,
          base: base.name
        };
        if (trait) item.trait = trait.name;
        if (trait && trait.fx && Object.keys(trait.fx).length) item.fx = trait.fx;
        item.design = {
          kind: 'weapon', name: item.name, base: base.name, damageType: dmg, hands: hands,
          hitPlus: hitPlus, hrPlus: hrPlus, attrs: attrs, traitId: s.traitId || '',
          p1: trait ? trait.p1 : '', p2: trait ? trait.p2 : '',
          traitName: s.traitName || '', traitText: s.traitText || '', traitCost: toInt(s.traitCost, 0)
        };
        return { ok: true, item: item, breakdown: breakdown };
      }

      if (kind === 'armor' || kind === 'shield') {
        const base = kind === 'shield' ? shieldByName.get(s.base) : armorByName.get(s.base);
        if (!base || !base.buyable) return { ok: false, error: '请选择一件基础' + (kind === 'shield' ? '盾牌' : '防具') + '作为基底。' };
        const trait = resolveTrait('armor', s);
        if (trait && trait.error) return { ok: false, error: trait.error };
        let cost = toInt(base.cost, 0);
        addFx('基础' + (kind === 'shield' ? '盾牌' : '防具') + '：' + base.name, toInt(base.cost, 0));
        if (trait) { cost += trait.cost; addFx('特性：' + trait.name, trait.cost); }
        const item = {
          name: itemName || ('自制' + base.name), kind: kind, cost: cost,
          req: base.req || null, exclusive: !!base.exclusive, traits: trait ? trait.text : '',
          buyable: false, rare: true, custom: true, base: base.name
        };
        if (kind === 'armor') {
          item.pdefMode = base.pdefMode; item.pdefBonus = base.pdefBonus; item.pdefFixed = base.pdefFixed;
          item.mdefBonus = base.mdefBonus; item.init = base.init;
        } else {
          item.pdefBonus = base.pdefBonus; item.mdefBonus = base.mdefBonus; item.init = 0;
        }
        if (trait) item.trait = trait.name;
        if (trait && trait.fx && Object.keys(trait.fx).length) item.fx = trait.fx;
        item.design = {
          kind: kind, name: item.name, base: base.name, traitId: s.traitId || '',
          p1: trait ? trait.p1 : '', p2: trait ? trait.p2 : '',
          traitName: s.traitName || '', traitText: s.traitText || '', traitCost: toInt(s.traitCost, 0)
        };
        return { ok: true, item: item, breakdown: breakdown };
      }

      const trait = resolveTrait('accessory', s);
      if (trait && trait.error) return { ok: false, error: trait.error };
      if (!trait) return { ok: false, error: '饰品必须选择一个特性。' };
      addFx('特性：' + trait.name, trait.cost);
      const item = {
        name: itemName || ('自制饰品·' + trait.name), kind: 'accessory', cost: trait.cost,
        req: null, exclusive: false, traits: trait.text, trait: trait.name,
        buyable: false, rare: true, custom: true
      };
      if (trait.fx && Object.keys(trait.fx).length) item.fx = trait.fx;
      item.design = {
        kind: 'accessory', name: item.name, base: '', traitId: s.traitId || '',
        p1: trait.p1 || '', p2: trait.p2 || '', traitName: s.traitName || '',
        traitText: s.traitText || '', traitCost: toInt(s.traitCost, 0)
      };
      return { ok: true, item: item, breakdown: breakdown };
    }

    function normalizeCustomItem(raw) {
      if (!raw || typeof raw !== 'object') return null;
      const d = raw.design && typeof raw.design === 'object' ? raw.design : null;
      if (!d) return null;
      const res = designItem(clone(d));
      if (!res.ok) return null;
      const item = res.item;
      const wanted = str(raw.name || d.name).trim().slice(0, 60);
      if (wanted) item.name = wanted;
      item.custom = true;
      return item;
    }

    /* ------------------------------ dice -------------------------------- */
    function rollCheck(opts) {
      const o = opts || {};
      const dice = Array.isArray(o.dice) ? o.dice : [8, 8];
      const sidesA = Number(dice[0]) || 8;
      const sidesB = Number(dice[1]) || 8;
      let a, b;
      if (Array.isArray(o.fixedDice) && o.fixedDice.length >= 2) {
        a = clamp(toInt(o.fixedDice[0], 1), 1, sidesA);
        b = clamp(toInt(o.fixedDice[1], 1), 1, sidesB);
      } else {
        a = rollDie(sidesA, o.rng);
        b = rollDie(sidesB, o.rng);
      }
      const mod = toInt(o.mod, 0);
      const free = o.free === true;
      const dl = free ? null : (Number.isFinite(Number(o.dl)) ? Number(o.dl) : 10);
      const total = a + b + mod;
      const crit = a === b && a >= 6;
      const fumble = a === 1 && b === 1;
      const success = crit ? true : (fumble ? false : (free ? null : total >= dl));
      const outcome = crit ? 'crit' : (fumble ? 'fumble' : (free ? 'free' : (success ? 'success' : 'failure')));
      return {
        dice: [sidesA, sidesB],
        a: a, b: b, mod: mod, dl: dl, total: total,
        hr: Math.max(a, b),
        free: free, crit: crit, fumble: fumble, success: success, outcome: outcome
      };
    }

    function effectiveAttrs(attrs, statuses) {
      const a = attrs || {};
      const ids = normalizeStatuses(statuses);
      const out = {};
      for (let i = 0; i < ATTR_KEYS.length; i++) {
        const key = ATTR_KEYS[i];
        let idx = dieIndex(a[key]);
        for (let j = 0; j < ids.length; j++) {
          const mods = STATUS_BY_ID[ids[j]].mods;
          idx += mods[ATTRS[key].upper] || 0;
        }
        out[ATTRS[key].upper] = DIE_STEPS[clamp(idx, 0, DIE_STEPS.length - 1)];
      }
      return out;
    }

    function effectiveDie(attrs, statuses, key) {
      return effectiveAttrs(attrs, statuses)[String(key).toUpperCase()];
    }

    function addStatus(unit, id) {
      const sid = normalizeStatusId(id);
      if (!unit || !sid) return false;
      if (!Array.isArray(unit.statuses)) unit.statuses = [];
      if (unit.statuses.indexOf(sid) >= 0) return false;
      unit.statuses.push(sid);
      return true;
    }

    function removeStatus(unit, id) {
      const sid = normalizeStatusId(id);
      if (!unit || !sid || !Array.isArray(unit.statuses)) return false;
      const i = unit.statuses.indexOf(sid);
      if (i < 0) return false;
      unit.statuses.splice(i, 1);
      return true;
    }

    /* ------------------------------ bonds ------------------------------- */
    function normalizeBonds(list) {
      const out = [];
      (Array.isArray(list) ? list : []).forEach(function (b) {
        if (!b || out.length >= 6) return;
        const name = str(b.name).trim();
        if (!name) return;
        const rawEmo = Array.isArray(b.emotions) ? b.emotions : [];
        const emos = [];
        BOND_PAIRS.forEach(function (pair) {
          const hit = rawEmo.find(function (e) { return e === pair[0] || e === pair[1]; });
          if (hit) emos.push(hit);
        });
        out.push({ name: name, emotions: emos });
      });
      return out;
    }

    /* ----------------------- arcana / inventions ------------------------ */
    function normalizeArcana(list) {
      const out = [];
      let activeTaken = false;
      (Array.isArray(list) ? list : []).forEach(function (raw) {
        if (out.length >= ARCANA_MAX) return;
        const item = raw && typeof raw === 'object' ? raw : { name: raw };
        const name = str(item.name).trim().slice(0, 80);
        if (!name) return;
        if (out.some(function (x) { return x.name === name; })) return;
        const canon = arcanaByName.get(name);
        const domains = str(Object.prototype.hasOwnProperty.call(item, 'domains') ? item.domains : (canon ? canon.domains : '')).trim().slice(0, 200);
        const merge = str(Object.prototype.hasOwnProperty.call(item, 'merge') ? item.merge : (canon ? canon.merge : '')).trim().slice(0, 2000);
        const dismiss = str(Object.prototype.hasOwnProperty.call(item, 'dismiss') ? item.dismiss : (canon ? canon.dismiss : '')).trim().slice(0, 2000);
        const active = !!item.active && !activeTaken;
        if (active) activeTaken = true;
        out.push({ name: name, domains: domains, merge: merge, dismiss: dismiss, active: active });
      });
      return out;
    }

    function pickInventionTier(tiers, keyValue, labelValue) {
      const key = str(keyValue);
      if (tiers.some(function (t) { return t.key === key; })) return key;
      const label = str(labelValue).trim();
      const hit = tiers.find(function (t) { return t.label === label || (Array.isArray(t.aliases) && t.aliases.indexOf(label) >= 0); });
      return hit ? hit.key : null;
    }

    function normalizeInventionBuild(raw, item) {
      const b = raw && typeof raw === 'object' ? raw : {};
      const src = item && typeof item === 'object' ? item : {};
      return {
        power: pickInventionTier(INVENTION_POWERS, b.power, src.power),
        scope: pickInventionTier(INVENTION_SCOPES, b.scope, src.scope),
        durability: pickInventionTier(INVENTION_DURABILITIES, b.durability, src.durability),
        flawed: !!b.flawed
      };
    }

    function inventionBuildCost(build) {
      const b = build && typeof build === 'object' ? build : {};
      const power = INVENTION_POWERS.find(function (t) { return t.key === b.power; });
      const scope = INVENTION_SCOPES.find(function (t) { return t.key === b.scope; });
      const durability = INVENTION_DURABILITIES.find(function (t) { return t.key === b.durability; });
      if (!power || !scope || !durability) return null;
      const raw = power.cost * scope.multiplier * durability.multiplier;
      const cost = Math.round(raw * (b.flawed ? 0.75 : 1));
      return { cost: cost, required: Math.max(1, Math.floor(cost / 100)), flawed: !!b.flawed };
    }

    function normalizeInventionLedger(raw) {
      const r = raw && typeof raw === 'object' ? raw : {};
      const entries = [];
      (Array.isArray(r.entries) ? r.entries : []).forEach(function (e) {
        if (!e || entries.length >= 40) return;
        const delta = clamp(toInt(e.delta, 0), 0, 999);
        if (!delta) return;
        entries.push({
          id: str(e.id) || uid('invlog'),
          at: toInt(e.at, 0),
          delta: delta,
          note: str(e.note).trim().slice(0, 160)
        });
      });
      return {
        workers: clamp(toInt(r.workers, 0), 0, 40),
        tinkerers: clamp(toInt(r.tinkerers, 0), 0, 40),
        helpers: clamp(toInt(r.helpers, 0), 0, 40),
        entries: entries
      };
    }

    function inventionDailyProgress(ledger) {
      if (!ledger || typeof ledger !== 'object') return 0;
      return clamp(toInt(ledger.workers, 0), 0, 40) +
        clamp(toInt(ledger.tinkerers, 0), 0, 40) +
        clamp(toInt(ledger.helpers, 0), 0, 40);
    }

    function normalizeInventions(list) {
      const out = [];
      (Array.isArray(list) ? list : []).forEach(function (raw) {
        if (out.length >= INVENTIONS_MAX) return;
        const item = raw && typeof raw === 'object' ? raw : { name: raw };
        const name = str(item.name).trim().slice(0, 80);
        if (!name) return;
        const required = clamp(toInt(item.required, 0), 0, 999);
        let progress = clamp(toInt(item.progress, 0), 0, 999);
        if (required > 0 && progress > required) progress = required;
        const base = {
          name: name,
          power: str(item.power).trim().slice(0, 80),
          scope: str(item.scope).trim().slice(0, 120),
          durability: str(item.durability).trim().slice(0, 80),
          cost: clamp(toInt(item.cost, 0), 0, 999999),
          progress: progress,
          required: required,
          flaw: str(item.flaw).trim().slice(0, 1000),
          effect: str(item.effect).trim().slice(0, 2000),
          note: str(item.note).trim().slice(0, 2000)
        };
        base.build = normalizeInventionBuild(item.build, base);
        base.ledger = normalizeInventionLedger(item.ledger);
        out.push(base);
      });
      return out;
    }

    function normalizeResources(raw) {
      const r = raw && typeof raw === 'object' ? raw : {};
      const out = {};
      Object.keys(RESOURCE_LISTS).forEach(function (key) {
        const set = resourceNameSets[RESOURCE_LISTS[key].kind] || new Set();
        const seen = new Set();
        const list = [];
        (Array.isArray(r[key]) ? r[key] : []).forEach(function (x) {
          const nm = str(x);
          if (!seen.has(nm) && set.has(nm)) { seen.add(nm); list.push(nm); }
        });
        out[key] = list;
      });
      out.necroPoints = clamp(toInt(r.necroPoints, 0), 0, 999);
      out.tradePoints = clamp(toInt(r.tradePoints, 0), 0, 999);
      out.brainClock = clamp(toInt(r.brainClock, 0), 0, 4);
      const ing = r.ingredients && typeof r.ingredients === 'object' ? r.ingredients : {};
      out.ingredients = {};
      Object.keys(FOOD_INGREDIENT_LABELS).forEach(function (k) {
        out.ingredients[k] = clamp(toInt(ing[k], 0), 0, 99);
      });
      out.gadgets = normalizeGadgets(r.gadgets);
      return out;
    }

    /* --------------------------- normalized hero ------------------------ */
    function normalizeHero(raw, extraQuirks) {
      const r = raw && typeof raw === 'object' ? raw : {};
      const norm = {
        id: str(r.id) || uid('hero'),
        name: str(r.name).trim() || '未命名英雄',
        identity: str(r.identity).trim(),
        origin: str(r.origin).trim(),
        theme: str(r.theme).trim(),
        attrs: {
          dex: dieVal(r.attrs && r.attrs.dex),
          ins: dieVal(r.attrs && r.attrs.ins),
          mig: dieVal(r.attrs && r.attrs.mig),
          wlp: dieVal(r.attrs && r.attrs.wlp)
        },
        classes: [],
        spells: [],
        heroicSkills: [],
        quirks: [],
        arcana: [],
        inventions: [],
        resources: normalizeResources(r.resources),
        gear: { weapons: [], armor: '无甲', shield: null, startingFunds: 0, extraSpend: 0, includeRare: false },
        extra: { hp: 0, mp: 0, ip: 0, pdef: 0, mdef: 0, init: 0 },
        bonds: [],
        notes: str(r.notes),
        state: null
      };

      const seenClasses = new Set();
      (Array.isArray(r.classes) ? r.classes : []).forEach(function (entry) {
        if (!entry) return;
        const cls = findClass(entry.name);
        if (!cls || seenClasses.has(cls.name)) return;
        const ranks = makeRankMap(cls, entry.ranks, 10);
        if (!Object.keys(ranks).length) return;
        let option = null;
        if (entry.option && cls.options.some(function (o) { return o.key === entry.option; })) option = entry.option;
        seenClasses.add(cls.name);
        norm.classes.push({ name: cls.name, option: option, ranks: ranks });
      });

      function uniqValid(list, map) {
        const out = [];
        (Array.isArray(list) ? list : []).forEach(function (x) {
          const name = str(x);
          if (map.has(name) && out.indexOf(name) < 0) out.push(name);
        });
        return out;
      }
      let customQuirkNames = null;
      if (extraQuirks && typeof extraQuirks.has === 'function') customQuirkNames = extraQuirks;
      else if (Array.isArray(extraQuirks)) customQuirkNames = new Set(extraQuirks.map(function (x) { return str(x); }));
      norm.spells = uniqValid(r.spells, spellByName);
      norm.heroicSkills = uniqValid(r.heroicSkills, heroSkillByName);
      norm.quirks = uniqValid(r.quirks, customQuirkNames ? { has: function (name) { return quirkByName.has(name) || customQuirkNames.has(name); } } : quirkByName);
      norm.arcana = normalizeArcana(r.arcana);
      norm.inventions = normalizeInventions(r.inventions);

      const g = r.gear && typeof r.gear === 'object' ? r.gear : {};
      const rawCustom = (Array.isArray(g.customItems) ? g.customItems : [])
        .map(normalizeCustomItem).filter(Boolean).slice(0, 60);
      const usedNames = new Set(equipmentList.map(function (e) { return e.name; }).concat(['徒手打击']));
      const customItems = [];
      rawCustom.forEach(function (it) {
        let nm = it.name;
        while (usedNames.has(nm)) nm = nm + '·自制';
        usedNames.add(nm);
        it.name = nm;
        customItems.push(it);
      });
      const pool = { customItems: customItems };
      let weapons = [];
      (Array.isArray(g.weapons) ? g.weapons : []).forEach(function (x) {
        const name = str(x);
        const w = resolveGearItem(pool, 'weapon', name);
        if (w && w.name !== '徒手打击' && weapons.length < 2 && weapons.indexOf(name) < 0) weapons.push(name);
      });
      if (weapons.length === 2) {
        const w1 = resolveGearItem(pool, 'weapon', weapons[0]);
        const w2 = resolveGearItem(pool, 'weapon', weapons[1]);
        if (!w1 || !w2 || w1.hands >= 2 || w2.hands >= 2) weapons = [weapons[0]];
      }
      const armorItem = resolveGearItem(pool, 'armor', str(g.armor));
      const shieldItem = g.shield ? resolveGearItem(pool, 'shield', str(g.shield)) : null;
      const accessoryItem = g.accessory ? resolveGearItem(pool, 'accessory', str(g.accessory)) : null;
      norm.gear = {
        weapons: weapons,
        armor: armorItem ? armorItem.name : '无甲',
        shield: shieldItem ? shieldItem.name : null,
        accessory: accessoryItem ? accessoryItem.name : null,
        customItems: customItems,
        startingFunds: clamp(toInt(g.startingFunds, 0), 0, 999999),
        extraSpend: clamp(toInt(g.extraSpend, 0), 0, 999999),
        includeRare: g.includeRare === true
      };

      const e = r.extra && typeof r.extra === 'object' ? r.extra : {};
      ['hp', 'mp', 'ip', 'pdef', 'mdef', 'init'].forEach(function (k) {
        norm.extra[k] = clamp(toInt(e[k], 0), -9999, 9999);
      });

      norm.bonds = normalizeBonds(r.bonds);
      norm.state = null;

      const d = deriveHero(norm);
      const st = r.state && typeof r.state === 'object' ? r.state : null;
      if (st) {
        norm.state = {
          hp: clamp(toInt(st.hp, d.maxHp), 0, d.maxHp),
          mp: clamp(toInt(st.mp, d.maxMp), 0, d.maxMp),
          ip: clamp(toInt(st.ip, d.maxIp), 0, d.maxIp),
          fp: clamp(toInt(st.fp, 3), 0, 99)
        };
      } else {
        norm.state = { hp: d.maxHp, mp: d.maxMp, ip: d.maxIp, fp: 3 };
      }
      return norm;
    }

    function deriveHero(hero) {
      const h = hero || {};
      const attrs = h.attrs || {};
      const gear = h.gear || {};
      const e = h.extra || {};
      const extra = {
        hp: toInt(e.hp, 0), mp: toInt(e.mp, 0), ip: toInt(e.ip, 0),
        pdef: toInt(e.pdef, 0), mdef: toInt(e.mdef, 0), init: toInt(e.init, 0)
      };
      const classesInfo = [];
      const training = new Set();
      let level = 0, classHp = 0, classMp = 0, classIp = 0;
      let optionHp = 0, optionMp = 0, optionIp = 0;
      (Array.isArray(h.classes) ? h.classes : []).forEach(function (entry) {
        const cls = findClass(entry && entry.name);
        if (!cls) return;
        const lvl = classLevel(entry);
        if (lvl <= 0) return;
        level += lvl;
        classesInfo.push({
          name: cls.name, level: lvl, option: entry.option || null,
          maxRankTotal: cls.max_rank_total, ranks: Object.assign({}, entry.ranks)
        });
        classHp += cls.fixed.hp;
        classMp += cls.fixed.mp;
        classIp += cls.fixed.ip;
        cls.training.forEach(function (t) { training.add(t); });
        if (entry.option && Array.isArray(cls.options)) {
          const opt = cls.options.find(function (o) { return o.key === entry.option; });
          if (opt) {
            if (opt.key === 'hp') optionHp += opt.value;
            else if (opt.key === 'mp') optionMp += opt.value;
            else if (opt.key === 'ip') optionIp += opt.value;
          }
        }
      });

      const migDie = dieVal(attrs.mig);
      const wlpDie = dieVal(attrs.wlp);
      const dexDie = dieVal(attrs.dex);
      const insDie = dieVal(attrs.ins);

      const maxHp = Math.max(0, level + migDie * 5 + classHp + optionHp + extra.hp);
      const maxMp = Math.max(0, level + wlpDie * 5 + classMp + optionMp + extra.mp);
      const maxIp = Math.max(0, 6 + classIp + optionIp + extra.ip);

      const weaponNames = (Array.isArray(gear.weapons) ? gear.weapons : []).filter(function (n) {
        const w = resolveGearItem(h, 'weapon', n);
        return !!w && w.name !== '徒手打击';
      });
      const weapons = weaponNames.map(function (n) { return resolveGearItem(h, 'weapon', n); }).filter(Boolean);
      const armor = resolveGearItem(h, 'armor', gear.armor) || noArmor;
      const shield = gear.shield ? (resolveGearItem(h, 'shield', gear.shield) || null) : null;
      const accessory = gear.accessory ? (resolveGearItem(h, 'accessory', gear.accessory) || null) : null;
      const customItems = Array.isArray(gear.customItems) ? gear.customItems : [];
      const startingFunds = toInt(gear.startingFunds, 0);
      const extraSpend = Math.max(0, toInt(gear.extraSpend, 0));
      const includeRare = gear.includeRare === true;
      const weaponCost = weapons.reduce(function (s, w) { return s + (w.buyable ? (w.cost || 0) : 0); }, 0);
      const baseSpent = weaponCost
        + (armor.buyable ? (armor.cost || 0) : 0)
        + (shield && shield.buyable ? (shield.cost || 0) : 0);
      const rareCost = weapons.reduce(function (s, w) { return s + (w.buyable ? 0 : (w.cost || 0)); }, 0)
        + (armor.buyable ? 0 : (armor.cost || 0))
        + (shield && !shield.buyable ? (shield.cost || 0) : 0)
        + (accessory ? (accessory.cost || 0) : 0);
      const spent = baseSpent + (includeRare ? rareCost : 0);
      const budget = 500 + Math.max(0, level - 5) * 50;
      const wallet = budget - spent + startingFunds - extraSpend;
      const itemFx = collectItemFx(weapons.concat([armor], shield ? [shield] : [], accessory ? [accessory] : []));

      const pdefBase = armor.pdefMode === 'fixed'
        ? (armor.pdefFixed || 0) + (shield ? (shield.pdefBonus || 0) : 0)
        : dexDie + (armor.pdefBonus || 0) + (shield ? (shield.pdefBonus || 0) : 0);
      const mdefBase = insDie + (armor.mdefBonus || 0) + (shield ? (shield.mdefBonus || 0) : 0);
      const pdef = pdefBase + extra.pdef + itemFx.pdef;
      const mdef = mdefBase + extra.mdef + itemFx.mdef;
      const init = (armor.init || 0) + (shield ? (shield.init || 0) : 0) + extra.init + itemFx.init;

      return {
        level: level,
        classes: classesInfo,
        maxHp: maxHp, maxMp: maxMp, maxIp: maxIp,
        hp: maxHp, mp: maxMp, ip: maxIp,
        crisis: Math.floor(maxHp / 2),
        pdef: pdef, mdef: mdef, init: init,
        budget: budget, spent: spent, wallet: wallet,
        baseSpent: baseSpent, rareCost: rareCost, includeRare: includeRare,
        weaponCost: weaponCost, weapons: weapons, weaponNames: weaponNames,
        armor: armor, armorName: armor.name, shield: shield, shieldName: shield ? shield.name : null,
        accessory: accessory, accessoryName: accessory ? accessory.name : null,
        customItems: customItems, itemFx: itemFx,
        training: Array.from(training).sort(function (a, b) {
          return (TRAINING_ORDER.indexOf(a) + 1 || 99) - (TRAINING_ORDER.indexOf(b) + 1 || 99);
        }),
        extra: extra, startingFunds: startingFunds, extraSpend: extraSpend,
        breakdown: {
          hp: { level: level, mig: migDie * 5, classBonus: classHp, optionBonus: optionHp, extra: extra.hp },
          mp: { level: level, wlp: wlpDie * 5, classBonus: classMp, optionBonus: optionMp, extra: extra.mp },
          ip: { base: 6, classBonus: classIp, optionBonus: optionIp, extra: extra.ip }
        }
      };
    }

    function deriveHeroWithStatuses(hero, statuses) {
      const base = deriveHero(hero);
      const eff = effectiveAttrs(hero.attrs, statuses);
      const armor = base.armor;
      const shield = base.shield;
      const extra = base.extra;
      const itemFx = base.itemFx || { pdef: 0, mdef: 0 };
      const pdef = (armor.pdefMode === 'fixed'
        ? (armor.pdefFixed || 0) + (shield ? (shield.pdefBonus || 0) : 0)
        : eff.DEX + (armor.pdefBonus || 0) + (shield ? (shield.pdefBonus || 0) : 0)) + extra.pdef + (itemFx.pdef || 0);
      const mdef = eff.INS + (armor.mdefBonus || 0) + (shield ? (shield.mdefBonus || 0) : 0) + extra.mdef + (itemFx.mdef || 0);
      return Object.assign({}, base, { effectiveAttrs: eff, pdef: pdef, mdef: mdef });
    }

    /* ---------------------------- attack profiles ----------------------- */
    function spellResource(spell) {
      if (/失去[^。]*精神值/.test(str(spell.description))) return 'mp';
      return 'hp';
    }

    function heroAttackProfiles(hero) {
      const profiles = [];
      const itemFx = deriveHero(hero).itemFx || { hit: 0, spell: 0 };
      profiles.push({
        id: 'unarmed', name: '徒手打击', kind: 'unarmed', sourceName: '徒手打击',
        attrKeys: ['DEX', 'MIG'], hitBonus: itemFx.hit || 0, hrBonus: 0, damageType: '物理',
        resource: 'hp', defenseType: 'pdef', description: '自动拥有，无需装备。',
        noDamage: false, drain: false
      });
      ((hero.gear && hero.gear.weapons) || []).forEach(function (name, idx) {
        const w = resolveGearItem(hero, 'weapon', name);
        if (!w) return;
        profiles.push({
          id: 'weapon-' + idx + '-' + w.name, name: w.name, kind: 'weapon', sourceName: w.name,
          attrKeys: (w.attrs || ['DEX', 'MIG']).slice(0, 2),
          hitBonus: toInt(w.hitBonus, 0) + (itemFx.hit || 0), hrBonus: toInt(w.hrBonus, 0),
          damageType: w.damageType || '物理', resource: 'hp',
          defenseType: w.fx && w.fx.defenseType === 'mdef' ? 'mdef' : 'pdef',
          description: w.traits || '', noDamage: false, drain: false
        });
      });
      (hero.spells || []).forEach(function (name) {
        const s = spellByName.get(name);
        if (!s || !s.attack || s.hrBonus === null || s.hrBonus === undefined) return;
        const res = spellResource(s);
        profiles.push({
          id: 'spell-' + s.name, name: s.name, kind: 'spell', sourceName: s.name,
          attrKeys: ['INS', 'WLP'], hitBonus: itemFx.spell || 0, hrBonus: toInt(s.hrBonus, 0),
          damageType: res === 'mp' ? '精神' : (s.element || '特殊'),
          resource: res, defenseType: 'mdef', description: s.description || '',
          noDamage: false,
          drain: /恢复等同于目标此次损失(生命值|精神值)一半/.test(str(s.description)),
          mpText: s.mpText, school: s.school
        });
      });
      return profiles;
    }

    function foeAttackProfiles(mob) {
      const rawList = Array.isArray(mob.attacks) && mob.attacks.length
        ? mob.attacks
        : [{ name: '攻击', attrs: ['DEX', 'MIG'], hitBonus: 0, hrBonus: 0, damageType: '物理', description: '' }];
      return rawList.map(function (a, idx) {
        const keys = (Array.isArray(a.attrs) ? a.attrs : ['DEX', 'MIG']).slice(0, 2).map(function (k) {
          const u = String(k).toUpperCase();
          return ['DEX', 'INS', 'MIG', 'WLP'].indexOf(u) >= 0 ? u : 'DEX';
        });
        while (keys.length < 2) keys.push('DEX');
        const noDamage = !!a.noDamage;
        return {
          id: 'atk-' + idx + '-' + (a.name || 'attack'),
          name: a.name || ('攻击 ' + (idx + 1)),
          kind: a.kind || 'basic', sourceName: a.name || '',
          attrKeys: keys, hitBonus: toInt(a.hitBonus, 0),
          hrBonus: noDamage ? 0 : toInt(a.hrBonus, 0),
          damageType: a.damageType || '物理',
          resource: 'hp',
          defenseType: /魔防/.test(str(a.description)) ? 'mdef' : 'pdef',
          description: str(a.description), noDamage: noDamage, drain: false
        };
      });
    }

    function heroWarnings(hero) {
      const h = normalizeHero(hero);
      const d = deriveHero(h);
      const warns = [];
      if (!h.classes.length) {
        warns.push('还没有选择任何职业：至少选择 1 个职业并分配等级。');
      } else if (d.level < 5) {
        warns.push('新角色通常从 5 级开始；当前职业总等级为 ' + d.level + '。');
      }
      if (h.classes.length === 1) {
        warns.push('起始规则建议以 2–3 个职业开始；当前只有 1 个职业。');
      }
      const nonMastered = h.classes.filter(function (c) { return classLevel(c) < 10; }).length;
      if (nonMastered > 3) {
        warns.push('非精通职业有 ' + nonMastered + ' 个：规则书规定不能超过 3 个（职业等级达到 10 才算精通）。');
      }
      d.weapons.forEach(function (w) {
        if (w.req && d.training.indexOf(w.req) < 0) warns.push('未受训：' + w.name + ' 需要「' + w.req + '」训练。');
      });
      if (d.armor.req && d.training.indexOf(d.armor.req) < 0) warns.push('未受训：' + d.armor.name + ' 需要「' + d.armor.req + '」训练。');
      if (d.shield && d.shield.req && d.training.indexOf(d.shield.req) < 0) warns.push('未受训：' + d.shield.name + ' 需要「' + d.shield.req + '」训练。');
      if (d.accessory && d.accessory.req && d.training.indexOf(d.accessory.req) < 0) warns.push('未受训：' + d.accessory.name + ' 需要「' + d.accessory.req + '」训练。');
      if (d.spent > d.budget) warns.push('装备预算花费 ' + d.spent + ' z 超过初始预算 ' + d.budget + ' z。');
      if (d.wallet < 0) warns.push('钱包为负：' + d.wallet + ' z（初始预算 + 初始资金 − 装备预算花费 − 其他花费）。');
      h.bonds.forEach(function (b) {
        if (!b.emotions.length) warns.push('羁绊「' + b.name + '」还没有选择情感。');
      });
      return warns;
    }

    /* ------------------------------- team -------------------------------- */
    function teamInitiative(heroes, leadHeroId, foeMaxInit, opts) {
      const o = opts || {};
      const list = Array.isArray(heroes) ? heroes.filter(Boolean) : [];
      if (!list.length) return null;
      const lead = list.find(function (h) { return h.id === leadHeroId; }) || list[0];
      const dl = Number.isFinite(Number(foeMaxInit)) ? Number(foeMaxInit) : 10;
      const fixed = o.fixedDice || {};
      const leadDerived = deriveHero(lead);
      const leadRoll = rollCheck({
        dice: [lead.attrs.dex, lead.attrs.ins], mod: leadDerived.init, dl: dl,
        rng: o.rng, fixedDice: fixed[lead.id]
      });
      const supports = list.filter(function (h) { return h.id !== lead.id; }).map(function (h) {
        const d = deriveHero(h);
        const r = rollCheck({
          dice: [h.attrs.dex, h.attrs.ins], mod: d.init, dl: 10,
          rng: o.rng, fixedDice: fixed[h.id]
        });
        return Object.assign({ heroId: h.id, name: h.name, bonus: r.success ? 1 : 0 }, r);
      });
      const bonus = supports.reduce(function (s, x) { return s + x.bonus; }, 0);
      const total = leadRoll.total + bonus;
      let success;
      if (leadRoll.crit) success = true;
      else if (leadRoll.fumble) success = false;
      else success = total >= dl;
      return {
        lead: Object.assign({ heroId: lead.id, name: lead.name }, leadRoll),
        supports: supports,
        bonus: bonus, total: total, dl: dl, success: success,
        firstSide: success ? 'hero' : 'foe'
      };
    }

    /* ----------------------------- combat units -------------------------- */
    function createHeroUnit(hero, opts) {
      const o = opts || {};
      const h = normalizeHero(hero);
      const d = deriveHero(h);
      const full = o.fullHeal !== false;
      const hp = full ? d.maxHp : clamp(h.state.hp, 0, d.maxHp);
      const mp = full ? d.maxMp : clamp(h.state.mp, 0, d.maxMp);
      const ip = clamp(h.state.ip, 0, d.maxIp);
      const fp = clamp(h.state.fp, 0, 99);
      return {
        id: 'hu-' + h.id, kind: 'hero', side: 'hero', refId: h.id,
        name: h.name, role: 'hero', roleLabel: '英雄',
        level: d.level, species: '',
        attrs: { dex: h.attrs.dex, ins: h.attrs.ins, mig: h.attrs.mig, wlp: h.attrs.wlp },
        maxHp: d.maxHp, maxMp: d.maxMp, maxIp: d.maxIp,
        hp: hp, mp: mp, ip: ip, fp: fp,
        armorName: d.armorName, shieldName: d.shieldName,
        accessoryName: d.accessoryName,
        customItems: clone(h.gear.customItems || []),
        itemFx: Object.assign({ pdef: 0, mdef: 0, init: 0, hit: 0, spell: 0 }, d.itemFx),
        extra: Object.assign({}, d.extra),
        pdef: d.pdef, mdef: d.mdef, init: d.init,
        guard: false, statuses: [], alive: hp > 0,
        turnsMax: 1, turnsTaken: 0,
        profiles: heroAttackProfiles(h),
        spells: h.spells.slice(),
        specialRules: '', traits: [], description: ''
      };
    }

    function createFoeUnit(mob, opts) {
      const o = opts || {};
      if (!mob) throw new Error('缺少敌人数据');
      const role = ROLE_INFO[o.role] ? o.role : 'minion';
      const info = ROLE_INFO[role];
      let troops = 1;
      if (role === 'champion') troops = clamp(toInt(o.troops, 2), 2, 12);
      else if (role === 'elite') troops = 2;
      const k = role === 'champion' ? troops : (role === 'elite' ? 2 : 1);
      const hpMult = role === 'champion' ? k : (role === 'elite' ? 2 : 1);
      const mpMult = role === 'champion' ? 2 : 1;
      const initBonus = role === 'elite' ? 2 : (role === 'champion' ? k : 0);
      const turnsMax = role === 'elite' ? 2 : (role === 'champion' ? k : 1);
      const stats = mob.stats || {};
      const maxHp = toInt(stats.hp, 0) * hpMult;
      const maxMp = toInt(stats.mp, 0) * mpMult;
      const extraSkills = role === 'elite' ? 1 : (role === 'champion' ? k : 0);
      return {
        id: str(o.id) || uid('foe'), kind: 'foe', side: 'foe', refId: mob.id || null, mobId: mob.id || null,
        name: str(o.name).trim() || mob.name,
        role: role, roleLabel: info.name,
        troops: k, countAs: k,
        extraSkills: extraSkills,
        level: toInt(mob.level, 5), species: mob.species || '',
        attrs: {
          dex: dieVal(stats.dex), ins: dieVal(stats.ins),
          mig: dieVal(stats.mig), wlp: dieVal(stats.wlp)
        },
        maxHp: maxHp, maxMp: maxMp, maxIp: 0,
        hp: maxHp, mp: maxMp, ip: 0, fp: 0,
        pdef: toInt(mob.def, 0), mdef: toInt(mob.mdef, 0),
        init: toInt(stats.init, 0) + initBonus,
        guard: false, statuses: [], alive: maxHp > 0,
        turnsMax: turnsMax, turnsTaken: 0,
        profiles: foeAttackProfiles(mob),
        spells: Array.isArray(mob.spells) ? mob.spells.slice() : [],
        specialRules: mob.specialRules || '', traits: Array.isArray(mob.traits) ? mob.traits.slice() : [],
        description: mob.description || ''
      };
    }

    function unitAttrs(unit) {
      return effectiveAttrs(unit.attrs, unit.statuses);
    }

    function unitDefense(unit, type) {
      if (unit.kind === 'foe') return type === 'mdef' ? unit.mdef : unit.pdef;
      const eff = unitAttrs(unit);
      const pool = { customItems: Array.isArray(unit.customItems) ? unit.customItems : [] };
      const armor = resolveGearItem(pool, 'armor', unit.armorName) || noArmor;
      const shield = unit.shieldName ? (resolveGearItem(pool, 'shield', unit.shieldName) || null) : null;
      const extra = unit.extra || { pdef: 0, mdef: 0 };
      const fx = unit.itemFx || { pdef: 0, mdef: 0 };
      if (type === 'mdef') {
        return eff.INS + (armor.mdefBonus || 0) + (shield ? (shield.mdefBonus || 0) : 0) + (extra.mdef || 0) + (fx.mdef || 0);
      }
      const base = armor.pdefMode === 'fixed'
        ? (armor.pdefFixed || 0)
        : eff.DEX + (armor.pdefBonus || 0);
      return base + (shield ? (shield.pdefBonus || 0) : 0) + (extra.pdef || 0) + (fx.pdef || 0);
    }

    function addCombatLog(combat, text, tone) {
      if (!combat) return;
      if (!Array.isArray(combat.log)) combat.log = [];
      combat.log.unshift({
        id: uid('log'), time: Date.now(), text: String(text), tone: tone || 'info'
      });
      if (combat.log.length > 200) combat.log.length = 200;
    }

    function unitById(combat, id) {
      return combat.units.find(function (u) { return u.id === id; }) || null;
    }

    function makeRoundSlots(units) {
      const heroes = units.filter(function (u) { return u.kind === 'hero' && u.alive; }).map(function (u) { return u.id; });
      const foes = units.filter(function (u) { return u.kind === 'foe' && u.alive; })
        .map(function (u, i) { return { u: u, i: i }; })
        .sort(function (a, b) { return (b.u.init - a.u.init) || (a.i - b.i); });
      const foe = [];
      foes.forEach(function (x) {
        const n = Math.max(1, toInt(x.u.turnsMax, 1));
        for (let i = 0; i < n; i++) foe.push(x.u.id);
      });
      return { hero: heroes, foe: foe };
    }

    function shiftAlive(combat, side) {
      if (!combat.remaining[side]) combat.remaining[side] = [];
      const list = combat.remaining[side];
      while (list.length) {
        const id = list.shift();
        const u = unitById(combat, id);
        if (u && u.alive) return { id: id, side: side };
      }
      return null;
    }

    function removeFromRemaining(combat, unitId) {
      ['hero', 'foe'].forEach(function (side) {
        if (Array.isArray(combat.remaining[side])) {
          combat.remaining[side] = combat.remaining[side].filter(function (id) { return id !== unitId; });
        }
      });
    }

    function checkCombatEnd(combat) {
      const heroesAlive = combat.units.some(function (u) { return u.kind === 'hero' && u.alive; });
      const foesAlive = combat.units.some(function (u) { return u.kind === 'foe' && u.alive; });
      if (!heroesAlive && !foesAlive) {
        if (!combat.result) {
          combat.result = 'defeat';
          addCombatLog(combat, '冲突结束：双方同归于尽……', 'danger');
        }
      } else if (!foesAlive) {
        if (!combat.result) {
          combat.result = 'victory';
          addCombatLog(combat, '冲突结束：英雄方胜利！', 'success');
        }
      } else if (!heroesAlive) {
        if (!combat.result) {
          combat.result = 'defeat';
          addCombatLog(combat, '冲突结束：英雄方落败……', 'danger');
        }
      }
      return combat.result;
    }

    function advanceToNext(combat, prevSide) {
      if (combat.result) return null;
      const side = prevSide === 'foe' ? 'foe' : 'hero';
      const other = side === 'hero' ? 'foe' : 'hero';
      let pick = shiftAlive(combat, other);
      if (!pick) pick = shiftAlive(combat, side);
      if (!pick) {
        combat.round = Math.max(1, toInt(combat.round, 1)) + 1;
        combat.remaining = makeRoundSlots(combat.units);
        addCombatLog(combat, '第 ' + combat.round + ' 轮开始', 'round');
        pick = shiftAlive(combat, combat.firstSide) || shiftAlive(combat, combat.firstSide === 'hero' ? 'foe' : 'hero');
      }
      if (!pick) {
        combat.currentUnitId = null;
        combat.currentSide = null;
        return null;
      }
      const u = unitById(combat, pick.id);
      combat.currentUnitId = pick.id;
      combat.currentSide = pick.side;
      if (u) u.guard = false;
      addCombatLog(combat, '轮到 ' + (u ? u.name : '？') + ' 行动', 'turn');
      return pick;
    }

    function startCombat(opts) {
      const o = opts || {};
      const heroes = (Array.isArray(o.heroes) ? o.heroes : []).filter(Boolean);
      const foes = (Array.isArray(o.foes) ? o.foes : []).filter(function (f) {
        return f && f.kind === 'foe' && f.id;
      });
      const seenHeroes = new Set();
      const heroUnits = [];
      heroes.forEach(function (h) {
        if (seenHeroes.has(h.id)) return;
        seenHeroes.add(h.id);
        const u = createHeroUnit(h, { fullHeal: o.fullHeal });
        if (u.alive) heroUnits.push(u);
      });
      const foeUnits = [];
      const seenFoes = new Set();
      foes.forEach(function (f) {
        if (!f.alive || seenFoes.has(f.id)) return;
        seenFoes.add(f.id);
        const copy = clone(f);
        copy.hp = clamp(copy.hp, 0, copy.maxHp);
        copy.mp = clamp(copy.mp, 0, copy.maxMp);
        copy.alive = copy.hp > 0;
        copy.statuses = normalizeStatuses(copy.statuses);
        copy.guard = false;
        if (!Array.isArray(copy.profiles)) copy.profiles = [];
        if (copy.alive) foeUnits.push(copy);
      });
      if (!heroUnits.length || !foeUnits.length) {
        throw new Error('至少需要一名存活的英雄和一名敌人才能开始冲突。');
      }
      const firstSide = o.firstSide === 'foe' ? 'foe' : 'hero';
      const combat = {
        id: uid('combat'),
        name: str(o.name).trim() || '遭遇战',
        round: 1, firstSide: firstSide,
        currentUnitId: null, currentSide: null,
        remaining: { hero: [], foe: [] },
        units: heroUnits.concat(foeUnits),
        result: null,
        log: [],
        startedAt: Date.now()
      };
      combat.remaining = makeRoundSlots(combat.units);
      addCombatLog(combat, '冲突开始：' + combat.name + (firstSide === 'hero' ? '（英雄方先手）' : '（敌方先手）'), 'round');
      let pick = shiftAlive(combat, firstSide);
      if (!pick) pick = shiftAlive(combat, firstSide === 'hero' ? 'foe' : 'hero');
      if (pick) {
        combat.currentUnitId = pick.id;
        combat.currentSide = pick.side;
        const u = unitById(combat, pick.id);
        if (u) u.guard = false;
        addCombatLog(combat, '轮到 ' + (u ? u.name : '？') + ' 行动', 'turn');
      }
      return combat;
    }

    function endTurn(combat) {
      if (!combat || combat.result) return combat;
      const prev = combat.currentSide || combat.firstSide;
      advanceToNext(combat, prev);
      return combat;
    }

    function scoreLabel(score) {
      return score === 'pdef' ? '物防' : '魔防';
    }

    function resolveAttack(combat, attackerId, targetId, profileId, opts) {
      const o = opts || {};
      if (!combat || combat.result) throw new Error('冲突已结束。');
      const attacker = unitById(combat, attackerId);
      const target = unitById(combat, targetId);
      if (!attacker || !target) throw new Error('找不到攻击者或目标。');
      if (!attacker.alive) throw new Error(attacker.name + ' 已经倒下了。');
      if (!target.alive) throw new Error(target.name + ' 已经倒下了。');
      const profile = (attacker.profiles || []).find(function (p) { return p.id === profileId; });
      if (!profile) throw new Error('找不到这个攻击档案。');
      const attrs = unitAttrs(attacker);
      const dice = (profile.attrKeys || ['DEX', 'MIG']).slice(0, 2).map(function (key) {
        return attrs[String(key).toUpperCase()] || 8;
      });
      const defenseType = profile.defenseType === 'mdef' ? 'mdef' : 'pdef';
      const defense = unitDefense(target, defenseType);
      const check = rollCheck({
        dice: dice,
        mod: toInt(profile.hitBonus, 0) + toInt(o.mod, 0),
        dl: defense,
        rng: o.rng,
        fixedDice: o.fixedDice
      });
      const hit = check.success;
      const guardEffect = o.useGuard === undefined ? !!target.guard : !!o.useGuard;
      const affinity = ['normal', 'weak', 'resist', 'immune', 'absorb'].indexOf(o.affinity) >= 0 ? o.affinity : 'normal';
      const noDamage = !!profile.noDamage;
      const resource = profile.resource === 'mp' ? 'mp' : 'hp';
      const raw = hit ? (check.hr + toInt(profile.hrBonus, 0)) : 0;
      let amount = 0;
      let effectMode = 'none';
      let guardApplied = false;
      if (hit && !noDamage) {
        if (resource === 'mp') {
          amount = raw;
          effectMode = 'damage';
        } else if (affinity === 'immune') {
          amount = 0;
          effectMode = 'damage';
        } else if (affinity === 'absorb') {
          amount = raw;
          effectMode = 'heal';
        } else {
          const weak = affinity === 'weak';
          const resist = affinity === 'resist' || guardEffect;
          guardApplied = guardEffect;
          if (weak && resist) {
            amount = raw;
          } else if (weak) {
            amount = raw * 2;
          } else if (resist) {
            amount = Math.floor(raw / 2);
          } else {
            amount = raw;
          }
          effectMode = 'damage';
        }
      }
      return {
        attackerId: attackerId, targetId: targetId,
        profileId: profileId, profileName: profile.name, profileKind: profile.kind,
        defenseType: defenseType, defense: defense,
        check: check, hit: hit, rawDamage: raw, amount: amount,
        effectMode: effectMode, affinity: affinity, resource: resource,
        guardApplied: guardApplied, drain: !!profile.drain,
        noDamage: noDamage, immune: affinity === 'immune' && resource === 'hp' && hit,
        description: profile.description || ''
      };
    }

    function commitAttack(combat, resolution) {
      if (!combat || !resolution) throw new Error('缺少攻击结果。');
      const attacker = unitById(combat, resolution.attackerId);
      const target = unitById(combat, resolution.targetId);
      if (!attacker || !target) throw new Error('找不到攻击者或目标。');
      if (!target.alive) throw new Error(target.name + ' 已经倒下了。');
      const check = resolution.check || { total: 0, dl: 0, crit: false, fumble: false, hr: 0, a: 0, b: 0 };
      const hit = !!resolution.hit;
      const profile = (attacker.profiles || []).find(function (p) { return p.id === resolution.profileId; }) || null;
      const typeLabel = damageTypeLabel(profile ? (profile.damageType || (resolution.resource === 'mp' ? '精神' : '物理')) : '物理');
      const details = [];
      let applied = { lost: 0, healed: 0, dead: false, fpGained: 0 };
      let died = false;
      if (hit && !resolution.noDamage) {
        if (resolution.effectMode === 'damage') {
          const resource = resolution.resource === 'mp' ? 'mp' : 'hp';
          const before = target[resource];
          const after = Math.max(0, before - resolution.amount);
          target[resource] = after;
          applied.lost = before - after;
          if (resource === 'hp') {
            details.push('造成 ' + applied.lost + ' 点伤害（' + before + ' → ' + after + '）');
          } else {
            details.push('造成 ' + applied.lost + ' 点精神值损失（' + before + ' → ' + after + '）');
          }
          if (resolution.drain && applied.lost > 0 && target[resource] > 0) {
            const healAmt = Math.floor(applied.lost / 2);
            const atkBefore = attacker[resource];
            const atkMax = resource === 'hp' ? attacker.maxHp : attacker.maxMp;
            attacker[resource] = Math.min(atkMax, atkBefore + healAmt);
            const healed = attacker[resource] - atkBefore;
            applied.healed = healed;
            if (healed > 0) {
              details.push('汲取：' + attacker.name + ' 恢复 ' + healed + ' 点' + (resource === 'hp' ? '生命值' : '精神值'));
            }
          }
          if (resource === 'hp' && target.hp <= 0) {
            target.hp = 0;
            target.alive = false;
            died = true;
            removeFromRemaining(combat, target.id);
          }
        } else if (resolution.effectMode === 'heal') {
          const before = target.hp;
          const after = Math.min(target.maxHp, before + resolution.amount);
          target.hp = after;
          applied.healed = after - before;
          details.push('目标吸收伤害，恢复 ' + applied.healed + ' 点生命值（' + before + ' → ' + after + '）');
        }
      }
      let headline = attacker.name + ' 用「' + resolution.profileName + '」攻击 ' + target.name + '：';
      if (!hit) {
        headline += '未命中';
      } else if (resolution.noDamage) {
        headline += '命中（特殊效果，请按描述手动结算）';
      } else {
        headline += '命中，' + typeLabel + (resolution.effectMode === 'heal' ? ' ' : ' ') + (resolution.amount || 0) + ' 点';
      }
      headline += '（命中检定 ' + check.total + ' 对抗 ' + scoreLabel(resolution.defenseType) + ' ' + check.dl +
        (check.crit ? '，大成功' : (check.fumble ? '，大失败' : '')) + '）';
      if (hit && resolution.guardApplied) headline += '；目标处于防御动作，计入抗性';
      if (check.crit) headline += '；大成功：获得一个机会';
      if (check.fumble) headline += '；大失败：对方获得一个机会';
      if (check.fumble && attacker.kind === 'hero') {
        attacker.fp = toInt(attacker.fp, 0) + 1;
        applied.fpGained = 1;
        details.push(attacker.name + ' 因大失败获得 1 点物语点');
      }
      if (details.length) headline += '；' + details.join('；');
      const tone = check.fumble ? 'danger' : (check.crit ? 'crit' : (hit ? 'success' : 'miss'));
      addCombatLog(combat, headline, tone);
      if (died) {
        applied.dead = true;
        addCombatLog(combat, target.name + ' 倒下了', 'danger');
      }
      checkCombatEnd(combat);
      if (!combat.result && died && combat.currentUnitId === target.id) {
        advanceToNext(combat, combat.currentSide || combat.firstSide);
      }
      if (!resolution.applied) resolution.applied = applied;
      else Object.assign(resolution.applied, applied);
      return resolution;
    }

    function knockOutUnit(combat, unitId) {
      if (!combat || combat.result) return combat;
      const unit = unitById(combat, unitId);
      if (!unit || !unit.alive) return combat;
      unit.hp = 0;
      unit.alive = false;
      removeFromRemaining(combat, unit.id);
      addCombatLog(combat, unit.name + ' 倒下了', 'danger');
      checkCombatEnd(combat);
      if (!combat.result && combat.currentUnitId === unit.id) {
        advanceToNext(combat, combat.currentSide || combat.firstSide);
      }
      return combat;
    }

    function syncCombatToHeroes(state, combat) {
      if (!state || !combat || !Array.isArray(combat.units)) return state;
      combat.units.forEach(function (u) {
        if (u.kind !== 'hero' || !u.refId) return;
        const h = (state.heroes || []).find(function (x) { return x.id === u.refId; });
        if (!h) return;
        const d = deriveHero(h);
        h.state = h.state || {};
        h.state.hp = clamp(toInt(u.hp, 0), 0, d.maxHp);
        h.state.mp = clamp(toInt(u.mp, 0), 0, d.maxMp);
        h.state.ip = clamp(toInt(u.ip, 0), 0, d.maxIp);
        h.state.fp = clamp(toInt(u.fp, 0), 0, 99);
      });
      return state;
    }

    /* Adjust HP / MP / IP / FP outside the sheet editor (used by the online table's
     * GM-approved resource requests). In a conflict the hero unit is authoritative,
     * and HP changes go through the same KO / revive rules as the conflict page. */
    function adjustHeroResource(state, heroId, field, delta) {
      if (!state || !Array.isArray(state.heroes)) throw new Error('当前没有可调整的英雄。');
      if (['hp', 'mp', 'ip', 'fp'].indexOf(field) < 0) throw new Error('只能调整 HP、MP、IP 或 FP。');
      const amount = Number(delta);
      if (!Number.isFinite(amount) || Math.round(amount) !== amount || amount === 0) {
        throw new Error('变化量必须是非零整数。');
      }
      const hero = state.heroes.find(function (h) { return h && String(h.id) === String(heroId); });
      if (!hero) throw new Error('找不到这个英雄。');
      const d = deriveHero(hero);
      const combat = state.combat && typeof state.combat === 'object' ? state.combat : null;
      let unit = null;
      if (combat && Array.isArray(combat.units)) {
        unit = combat.units.find(function (u) {
          return u && u.kind === 'hero' && String(u.refId) === String(heroId);
        }) || null;
      }
      const maxKey = field === 'hp' ? 'maxHp' : field === 'mp' ? 'maxMp' : field === 'ip' ? 'maxIp' : '';
      const max = field === 'fp' ? 99 : clamp(toInt(unit && unit[maxKey] != null ? unit[maxKey] : d[maxKey], 0), 0, 999);
      const holder = unit || (hero.state || (hero.state = {}));
      const before = clamp(toInt(holder[field], 0), 0, max);
      const after = clamp(before + amount, 0, max);
      const result = {
        heroId: String(hero.id), heroName: str(hero.name), field: field, delta: amount,
        before: before, after: after, max: max, clamped: after !== before + amount,
        changed: after !== before, inCombat: !!unit
      };
      if (after === before) return result;
      if (unit) {
        if (field === 'hp') {
          const wasAlive = unit.alive !== false;
          if (wasAlive && after === 0) {
            unit.hp = 0;
            unit.guard = false;
            knockOutUnit(combat, unit.id);
          } else if (!wasAlive && after > 0) {
            unit.alive = true;
            unit.hp = after;
            unit.guard = false;
            if (combat.remaining && Array.isArray(combat.remaining[unit.side]) &&
                combat.remaining[unit.side].indexOf(unit.id) < 0) {
              combat.remaining[unit.side].push(unit.id);
            }
            addCombatLog(combat, unit.name + ' 重新站起（HP ' + after + '/' + max + '）。', 'success');
          } else {
            unit.hp = after;
          }
        } else {
          unit[field] = after;
        }
        syncCombatToHeroes(state, combat);
      } else {
        hero.state[field] = after;
      }
      return result;
    }

    function normalizeCombat(raw) {
      if (!raw || typeof raw !== 'object' || !Array.isArray(raw.units) || !raw.units.length) return null;
      const c = clone(raw);
      const validStatusIds = new Set(STATUS_ORDER);
      for (let i = 0; i < c.units.length; i++) {
        const u = c.units[i];
        if (!u || typeof u !== 'object' || !u.id || !u.name || !u.attrs || !Array.isArray(u.profiles)) return null;
        u.kind = u.kind === 'hero' ? 'hero' : 'foe';
        u.side = u.kind === 'hero' ? 'hero' : 'foe';
        u.maxHp = Math.max(0, toInt(u.maxHp, 0));
        u.maxMp = Math.max(0, toInt(u.maxMp, 0));
        u.maxIp = Math.max(0, toInt(u.maxIp, 0));
        u.hp = clamp(toInt(u.hp, 0), 0, u.maxHp);
        u.mp = clamp(toInt(u.mp, 0), 0, u.maxMp);
        u.ip = clamp(toInt(u.ip, 0), 0, u.maxIp);
        u.fp = clamp(toInt(u.fp, 0), 0, 99);
        u.statuses = normalizeStatuses(u.statuses);
        u.guard = !!u.guard;
        u.alive = !!u.alive && u.hp > 0;
        u.turnsMax = Math.max(1, toInt(u.turnsMax, 1));
        u.profiles = u.profiles.filter(function (p) { return p && p.id && p.name; });
        u.attrs = {
          dex: dieVal(u.attrs.dex), ins: dieVal(u.attrs.ins),
          mig: dieVal(u.attrs.mig), wlp: dieVal(u.attrs.wlp)
        };
        if (u.kind === 'foe') {
          u.pdef = toInt(u.pdef, 0);
          u.mdef = toInt(u.mdef, 0);
        }
      }
      c.name = str(c.name) || '遭遇战';
      c.round = Math.max(1, toInt(c.round, 1));
      c.firstSide = c.firstSide === 'foe' ? 'foe' : 'hero';
      c.result = c.result === 'victory' || c.result === 'defeat' ? c.result : null;
      const rem = c.remaining && typeof c.remaining === 'object' ? c.remaining : {};
      c.remaining = {
        hero: Array.isArray(rem.hero) ? rem.hero.filter(function (id) { return typeof id === 'string'; }) : [],
        foe: Array.isArray(rem.foe) ? rem.foe.filter(function (id) { return typeof id === 'string'; }) : []
      };
      c.currentUnitId = typeof c.currentUnitId === 'string' && unitById(c, c.currentUnitId) ? c.currentUnitId : null;
      if (!c.currentUnitId && !c.result) return null;
      if (c.currentUnitId) {
        const cu = unitById(c, c.currentUnitId);
        c.currentSide = cu.kind === 'hero' ? 'hero' : 'foe';
      } else {
        c.currentSide = null;
      }
      c.log = Array.isArray(c.log) ? c.log.filter(Boolean).slice(0, 200).map(function (l) {
        return {
          id: str(l.id) || uid('log'),
          time: toInt(l.time, Date.now()),
          text: str(l.text),
          tone: ['info', 'turn', 'round', 'success', 'miss', 'danger', 'crit'].indexOf(l.tone) >= 0 ? l.tone : 'info'
        };
      }) : [];
      c.id = str(c.id) || uid('combat');
      c.startedAt = toInt(c.startedAt, Date.now());
      return c;
    }

    /* ------------------------------ campaign ---------------------------- */
    function normalizeCampaign(raw) {
      const r = raw && typeof raw === 'object' ? raw : {};
      const c = {
        id: str(r.id) || uid('camp'),
        name: str(r.name).trim() || '未命名战役',
        summary: str(r.summary),
        clocks: [], threads: [], npcs: [], sessions: []
      };
      (Array.isArray(r.clocks) ? r.clocks : []).forEach(function (x) {
        if (!x) return;
        const segments = clamp(toInt(x.segments, 4), 1, 12);
        c.clocks.push({
          id: str(x.id) || uid('clk'),
          name: str(x.name).trim() || '未命名命刻',
          segments: segments,
          filled: clamp(toInt(x.filled, 0), 0, segments),
          kind: x.kind === 'danger' ? 'danger' : 'goal',
          note: str(x.note),
          visible: x.visible !== false
        });
      });
      (Array.isArray(r.threads) ? r.threads : []).forEach(function (x) {
        if (!x) return;
        c.threads.push({
          id: str(x.id) || uid('thr'),
          name: str(x.name).trim() || '未命名线索',
          detail: str(x.detail),
          status: x.status === 'closed' ? 'closed' : 'open',
          visible: x.visible !== false
        });
      });
      (Array.isArray(r.npcs) ? r.npcs : []).forEach(function (x) {
        if (!x) return;
        const npc = {
          id: str(x.id) || uid('npc'),
          name: str(x.name).trim() || '未命名 NPC',
          role: str(x.role),
          note: str(x.note),
          visible: x.visible !== false
        };
        const design = normalizeNpcDesign(x.design);
        if (design) npc.design = design;
        c.npcs.push(npc);
      });
      (Array.isArray(r.sessions) ? r.sessions : []).forEach(function (x, i) {
        if (!x) return;
        c.sessions.push({
          id: str(x.id) || uid('ses'),
          no: clamp(toInt(x.no, i + 1), 1, 9999),
          title: str(x.title).trim() || '未命名团记',
          date: str(x.date),
          summary: str(x.summary),
          visible: x.visible !== false
        });
      });
      return c;
    }

    function normalizeHistoryEntry(e) {
      if (!e || typeof e !== 'object') return null;
      const entry = {
        id: str(e.id) || uid('roll'),
        time: toInt(e.time, Date.now()),
        type: ['check', 'attack', 'free'].indexOf(e.type) >= 0 ? e.type : 'check',
        title: str(e.title).trim() || '检定',
        result: str(e.result),
        tone: ['success', 'fail', 'crit', 'fumble', 'info', 'attack'].indexOf(e.tone) >= 0 ? e.tone : 'info',
        detail: str(e.detail)
      };
      return entry;
    }

    function normalizeState(raw) {
      const r = raw && typeof raw === 'object' ? raw : {};
      const state = {
        version: 1,
        heroes: [],
        heroLibrary: [],
        campaigns: [],
        activeCampaignId: null,
        combat: null,
        history: [],
        customMobs: [],
        customQuirks: []
      };
      state.customQuirks = normalizeCustomQuirks(r.customQuirks);
      const quirkNames = state.customQuirks.map(function (q) { return q.name; });
      const seenHeroes = new Set();
      (Array.isArray(r.heroes) ? r.heroes : []).forEach(function (h) {
        const hero = normalizeHero(h, quirkNames);
        if (seenHeroes.has(hero.id)) hero.id = uid('hero');
        seenHeroes.add(hero.id);
        state.heroes.push(hero);
      });
      const seenLibrary = new Set();
      (Array.isArray(r.heroLibrary) ? r.heroLibrary : []).slice(0, 200).forEach(function (h) {
        const hero = normalizeHero(h, quirkNames);
        if (seenLibrary.has(hero.id)) hero.id = uid('hero');
        seenLibrary.add(hero.id);
        state.heroLibrary.push(hero);
      });
      (Array.isArray(r.campaigns) ? r.campaigns : []).forEach(function (c) {
        state.campaigns.push(normalizeCampaign(c));
      });
      const wanted = state.campaigns.find(function (c) { return c.id === r.activeCampaignId; });
      state.activeCampaignId = wanted ? wanted.id : (state.campaigns[0] ? state.campaigns[0].id : null);
      state.combat = r.combat ? normalizeCombat(r.combat) : null;
      state.history = (Array.isArray(r.history) ? r.history : [])
        .map(normalizeHistoryEntry).filter(Boolean).slice(0, 30);
      (Array.isArray(r.customMobs) ? r.customMobs : []).slice(0, 200).forEach(function (m) {
        if (!m || typeof m !== 'object') return;
        state.customMobs.push(normalizeCustomMob(m));
      });
      return state;
    }

    /* --------------------------- hero import/export --------------------- */
    const HERO_FILE_FORMAT = 'fu-adventure-toolbox-hero';

    function exportHero(hero, customQuirks) {
      const cqs = (Array.isArray(customQuirks) ? customQuirks : []).map(normalizeCustomQuirk);
      const names = cqs.map(function (q) { return q.name; });
      const clean = normalizeHero(hero, names);
      const used = clean.quirks.map(function (name) {
        return cqs.filter(function (q) { return q.name === name; })[0] || null;
      }).filter(Boolean);
      const out = {
        app: '最终物语 · 冒险工具箱',
        format: HERO_FILE_FORMAT,
        version: 1,
        exportedAt: new Date().toISOString(),
        hero: clean
      };
      if (used.length) out.customQuirks = used;
      return out;
    }

    function importHero(raw, opts) {
      const o = opts || {};
      let dataIn = raw;
      if (typeof raw === 'string') {
        try { dataIn = JSON.parse(raw); } catch (e) { return { ok: false, error: '角色文件不是有效的 JSON。' }; }
      }
      if (!dataIn || typeof dataIn !== 'object' || Array.isArray(dataIn)) {
        return { ok: false, error: '角色文件内容无效。' };
      }
      let src = dataIn;
      let customDefs = [];
      if (dataIn.format === HERO_FILE_FORMAT) {
        src = dataIn.hero;
        customDefs = normalizeCustomQuirks(dataIn.customQuirks);
      }
      if (!src || typeof src !== 'object' || Array.isArray(src)) return { ok: false, error: '文件里没有找到角色数据。' };
      if (!src.name && !Array.isArray(src.classes) && !src.attrs) return { ok: false, error: '这个文件看起来不是角色存档。' };
      const quirkNames = customDefs.map(function (q) { return q.name; });
      (Array.isArray(o.quirkNames) ? o.quirkNames : []).forEach(function (n) {
        const v = str(n);
        if (v && quirkNames.indexOf(v) < 0) quirkNames.push(v);
      });
      const hero = normalizeHero(src, quirkNames);
      if (o.keepId !== true) hero.id = uid('hero');
      return { ok: true, hero: hero, customQuirks: customDefs };
    }

    function pushHistory(state, entry) {
      if (!state) return null;
      if (!Array.isArray(state.history)) state.history = [];
      const full = Object.assign({
        id: uid('roll'), time: Date.now(), type: 'check', title: '检定',
        result: '', tone: 'info', detail: ''
      }, entry || {});
      const item = normalizeHistoryEntry(full);
      if (item) {
        state.history.unshift(item);
        state.history = state.history.slice(0, 30);
      }
      return item;
    }

    /* ------------------------- templates / seeds ------------------------ */
    const TEMPLATE_SPECS = [
      {
        id: 'tpl-guardian', name: '剑盾卫士', tag: '守护者 × 武器大师',
        blurb: '站在最前面，把危险挡在同伴之外。',
        spec: {
          name: '剑盾卫士', identity: '背负誓约的守卫', origin: '边境村庄', theme: '责任',
          attrs: { dex: 8, ins: 6, mig: 10, wlp: 8 },
          classes: [
            { name: '守护者', ranks: { '保镖': 1, '防守掌握': 1 } },
            { name: '武器大师', ranks: { '碎骨击': 1, '破甲击': 2 } }
          ],
          spells: [], heroicSkills: [], quirks: [],
          gear: { weapons: ['青铜剑'], armor: '锁子甲', shield: '符文盾牌', startingFunds: 70, extraSpend: 0 },
          bonds: [], notes: ''
        }
      },
      {
        id: 'tpl-elementalist', name: '元素学者', tag: '元素师 × 博学士',
        blurb: '用元素魔法控制战场，也能用知识找出弱点。',
        spec: {
          name: '元素学者', identity: '追索真理的学徒', origin: '浮空学院', theme: '希望',
          attrs: { dex: 6, ins: 10, mig: 6, wlp: 10 },
          classes: [
            { name: '元素师', ranks: { '元素魔法': 3, '魔法炮击': 1 } },
            { name: '博学士', ranks: { '灵光一闪': 1 } }
          ],
          spells: ['巨岩', '寒霜术', '元素幕障'], heroicSkills: [], quirks: [],
          gear: { weapons: ['法杖'], armor: '贤者长袍', shield: null, startingFunds: 50, extraSpend: 0 },
          bonds: [], notes: ''
        }
      },
      {
        id: 'tpl-ranger', name: '游侠', tag: '神射手 × 旅人',
        blurb: '远程火力与野外生存能力兼备。',
        spec: {
          name: '游侠', identity: '追踪暗影的猎手', origin: '森林边地', theme: '正义',
          attrs: { dex: 10, ins: 8, mig: 8, wlp: 6 },
          classes: [
            { name: '神射手', ranks: { '连续射击': 1, '交叉火力': 1, '鹰眼': 1 } },
            { name: '旅人', ranks: { '有备无患': 1, '酒馆闲聊': 1 } }
          ],
          spells: [], heroicSkills: [], quirks: [],
          gear: { weapons: ['短弓'], armor: '旅行装束', shield: '青铜盾牌', startingFunds: 50, extraSpend: 0 },
          bonds: [], notes: ''
        }
      },
      {
        id: 'tpl-assassin', name: '暗影刺客', tag: '暗黑之刃 × 游荡者',
        blurb: '以痛楚和速度换取爆发，在阴影中终结战斗。',
        spec: {
          name: '暗影刺客', identity: '在暗处行走的影子', origin: '被焚毁的街区', theme: '复仇',
          attrs: { dex: 10, ins: 8, mig: 8, wlp: 6 },
          classes: [
            { name: '暗黑之刃', ranks: { '苦痛': 1, '暗影突袭': 1 } },
            { name: '游荡者', ranks: { '偷袭': 2, '迅捷': 1 } }
          ],
          spells: [], heroicSkills: [], quirks: [],
          gear: { weapons: ['钢匕首', '手里剑'], armor: '旅行装束', shield: null, startingFunds: 50, extraSpend: 0 },
          bonds: [], notes: ''
        }
      },
      {
        id: 'tpl-diplomat', name: '圆桌外交家', tag: '吟唱者 × 商人',
        blurb: '用言语鼓舞同伴、动摇敌人，也能在旅途中找到稀缺资源。',
        spec: {
          name: '圆桌外交家', identity: '以言辞维系联盟的使节', origin: '港都商路', theme: '归属',
          attrs: { dex: 8, ins: 8, mig: 6, wlp: 10 },
          classes: [
            { name: '吟唱者', ranks: { '激励': 2, '谴责': 1 } },
            { name: '商人', ranks: { '我听说过！': 1, '贸易之风': 1 } }
          ],
          spells: [], heroicSkills: [], quirks: [],
          gear: { weapons: ['铁锤'], armor: '丝质衬衫', shield: null, startingFunds: 60, extraSpend: 0 },
          bonds: [], notes: ''
        }
      }
    ];
    const TEMPLATES = TEMPLATE_SPECS.map(function (t) {
      return {
        id: t.id, name: t.name, tag: t.tag, blurb: t.blurb, spec: t.spec,
        preview: deriveHero(t.spec)
      };
    });

    function createHeroFromTemplate(templateId, overrides) {
      const tpl = TEMPLATES.find(function (t) { return t.id === templateId; });
      if (!tpl) throw new Error('找不到这个英雄模板。');
      const o = overrides || {};
      const spec = clone(tpl.spec);
      delete spec.state;
      if (o.name) spec.name = o.name;
      if (o.id) spec.id = o.id;
      return normalizeHero(spec);
    }

    const SEED_HERO_SPECS = [
      {
        id: 'hero-camila', name: '卡米拉',
        identity: '被星辉选中的流浪骑士', origin: '没落骑士领', theme: '希望',
        attrs: { dex: 8, ins: 10, mig: 6, wlp: 8 },
        classes: [
          { name: '武器大师', ranks: { '破甲击': 2, '碎骨击': 1 } },
          { name: '吟唱者', ranks: { '激励': 1, '意外盟友': 1 } }
        ],
        spells: [], heroicSkills: [], quirks: [],
        gear: { weapons: ['刺剑'], armor: '旅行装束', shield: '符文盾牌', startingFunds: 60, extraSpend: 0 },
        extra: { hp: 0, mp: 0, ip: 0, pdef: 0, mdef: 0, init: 0 },
        bonds: [
          { name: '罗伯特·晨星', emotions: ['忠诚', '喜爱'] },
          { name: '星落岛的人民', emotions: ['赞赏', '忠诚', '喜爱'] }
        ],
        notes: '曾游历诸国，如今为了守护星落之岛而战。剑术与口才同样出色。',
        state: { hp: 40, mp: 50, ip: 6, fp: 3 }
      },
      {
        id: 'hero-yslene', name: '伊瑟琳',
        identity: '追索星辰谜团的学徒', origin: '浮空学院', theme: '野心',
        attrs: { dex: 6, ins: 10, mig: 6, wlp: 10 },
        classes: [
          { name: '元素师', ranks: { '元素魔法': 3, '魔法炮击': 1 } },
          { name: '博学士', ranks: { '灵光一闪': 1 } }
        ],
        spells: ['巨岩', '寒霜术', '元素幕障'], heroicSkills: [], quirks: [],
        gear: { weapons: ['法杖'], armor: '贤者长袍', shield: null, startingFunds: 70, extraSpend: 0 },
        extra: { hp: 0, mp: 0, ip: 0, pdef: 0, mdef: 0, init: 0 },
        bonds: [
          { name: '导师 阿尔温', emotions: ['赞赏', '怀疑'] }
        ],
        notes: '浮空学院最年轻的星象学徒。导师的来信把她带到了星落岛。',
        state: { hp: 35, mp: 65, ip: 6, fp: 3 }
      },
      {
        id: 'hero-robin', name: '罗宾·灰羽',
        identity: '追踪暗影的猎手', origin: '林间边地', theme: '正义',
        attrs: { dex: 10, ins: 8, mig: 8, wlp: 6 },
        classes: [
          { name: '神射手', ranks: { '连续射击': 1, '交叉火力': 1, '鹰眼': 1 } },
          { name: '旅人', ranks: { '有备无患': 1, '酒馆闲聊': 1 } }
        ],
        spells: [], heroicSkills: [], quirks: [],
        gear: { weapons: ['短弓'], armor: '旅行装束', shield: '青铜盾牌', startingFunds: 50, extraSpend: 0 },
        extra: { hp: 0, mp: 0, ip: 0, pdef: 0, mdef: 0, init: 0 },
        bonds: [
          { name: '妹妹 艾拉', emotions: ['忠诚', '喜爱'] }
        ],
        notes: '沉默寡言的猎手，带着妹妹亲手做的护身符。他相信森林里的异变另有隐情。',
        state: { hp: 50, mp: 35, ip: 8, fp: 3 }
      }
    ];

    const SEED_CAMPAIGN = {
      id: 'camp-starlight', name: '星落之岛',
      summary: '一座被星辉眷顾的小岛。旧灯塔停摆，森林深处传来巨狼的咆哮，而浮空学院寄来了一封语焉不详的信。',
      clocks: [
        { id: 'clk-whiteroar', name: '白吼的暴走', segments: 8, filled: 3, kind: 'danger', note: '她的痛苦正在撕裂岛屿的宁静。' },
        { id: 'clk-relic', name: '寻回星辉圣物', segments: 6, filled: 2, kind: 'goal', note: '传说它沉睡在岛屿中央的遗迹中。' },
        { id: 'clk-lighthouse', name: '重燃旧灯塔', segments: 4, filled: 0, kind: 'goal', note: '让迷航的船只有归途。' }
      ],
      threads: [
        { id: 'thr-whiteroar', name: '白吼之谜', detail: '她曾是小岛的守护者。是什么让她变成如今这副模样？', status: 'open' },
        { id: 'thr-letter', name: '浮空学院的来信', detail: '伊瑟琳的导师在信中写道：「星落」并非自然现象。', status: 'open' },
        { id: 'thr-tunnel', name: '灯塔下的密道', detail: '罗宾在悬崖下发现了一道被藤蔓遮住的铁门。', status: 'open' }
      ],
      npcs: [
        { id: 'npc-marta', name: '玛尔塔村长', role: '星落村村长', note: '务实而忧虑。她知道白吼的过去，但不愿主动说起。' },
        { id: 'npc-whiteroar', name: '白吼', role: '森林深处的巨狼', note: '她守护着岛屿，也被痛苦折磨。也许有办法让她平静下来。' },
        { id: 'npc-mo', name: '老莫', role: '旧灯塔看守人', note: '退役水手，知道灯塔的秘密。代价是一杯好酒。' },
        { id: 'npc-robert', name: '罗伯特·晨星', role: '卡米拉的童年挚友', note: '留在王都处理骑士团事务，定期寄来书信。' }
      ],
      sessions: [
        { id: 'ses-1', no: 1, title: '抵达星落村', date: '2026-12-08', summary: '众人乘船抵达星落岛。迎接他们的是反常的兽吼、停摆的旧灯塔，以及村口一道新鲜的爪痕。' }
      ]
    };

    const PRESET_SPECS = [
      {
        id: 'preset-forest', name: '林间伏击', tag: '轻松 · 3 位 5 级英雄',
        desc: '两头饥饿的灰吼挡住了去路。',
        foes: [{ name: '灰吼', role: 'minion', count: 2 }]
      },
      {
        id: 'preset-ruins', name: '废墟守门人', tag: '标准 · 3 位 5 级英雄',
        desc: '两名卫兵与一名狗头人巫师在遗迹入口严阵以待。',
        foes: [
          { name: '卫兵', role: 'minion', count: 2 },
          { name: '狗头人巫师', role: 'minion', count: 1 }
        ]
      },
      {
        id: 'preset-crypt', name: '地宫回响', tag: '困难 · 3 位 5 级英雄',
        desc: '强盗、骷髅法师与恐惧骨坛盘踞在墓道深处。',
        foes: [
          { name: '强盗', role: 'minion', count: 2 },
          { name: '骷髅法师', role: 'minion', count: 1 },
          { name: '恐惧骨坛', role: 'minion', count: 1 }
        ]
      }
    ];
    const PRESET_ENCOUNTERS = PRESET_SPECS.map(function (p) {
      return {
        id: p.id, name: p.name, tag: p.tag, desc: p.desc,
        foes: p.foes.map(function (f) {
          return { mob: mobByName.get(f.name) || null, role: f.role, count: f.count };
        }).filter(function (f) { return !!f.mob; })
      };
    });

    function initialState() {
      return normalizeState({
        version: 1,
        heroes: clone(SEED_HERO_SPECS),
        heroLibrary: [],
        campaigns: [clone(SEED_CAMPAIGN)],
        activeCampaignId: SEED_CAMPAIGN.id,
        combat: null,
        history: [],
        customMobs: [],
        customQuirks: []
      });
    }

    const QUICK_RULES = [
      {
        id: 'checks', title: '检定 · 难度 · 大成功',
        items: [
          '检定：掷两枚对应属性的骰子，加上修正值，与难度等级（DL）比较；结果 ≥ DL 即成功。',
          '难度参考：DL 7 简单 · 10 标准 · 13 困难 · 16 极难。',
          '高值（HR）：两枚骰中较高的一枚，用于计算伤害；武器与法术再加各自的伤害加值。',
          '大成功：两骰同点且点数 ≥ 6（双 6 至双 12）。自动成功并获得 1 个机会。',
          '大失败：两骰都是 1。自动失败；对方获得 1 个机会，玩家角色立即获得 1 点物语点。'
        ]
      },
      {
        id: 'fp', title: '物语点',
        items: [
          '每名玩家角色起始 3 点，无上限。',
          '获得：大失败 +1；场景开始时为 0 则 +1；反派登场每个玩家角色 +1；0 HP 投降 +2；也可主动让一次检定失败换取 +1。',
          '花费 1 点：触发一项特质，重掷一枚或两枚骰（大失败不可重掷）；或调用一项羁绊，将其强度加到一次检定结果上。每项每场检定限一次。'
        ]
      },
      {
        id: 'initiative', title: '先攻与回合',
        items: [
          '团队先攻：领队进行 DEX+INS 检定，DL 等于敌人中最高的先攻值；其他成员各自进行 DL 10 的辅助检定，每成功一人使领队结果 +1。领队和辅助都要加上自己的先攻修正。',
          '领队成功则每轮由英雄方先行动，失败则由敌方先行动。',
          '双方交替进行回合；人数占优的一方在轮流完毕后完成剩余回合。每回合一个行动，不能跳过。每轮同一方可以重新决定行动顺序。',
          '精英与冠名每轮有多个回合，但仍需与对方交替，直到对方全部行动完毕。'
        ]
      },
      {
        id: 'attack', title: '攻击与伤害',
        items: [
          '攻击目标必须在视野与射程内。命中检定对抗目标的物防（法术通常对抗魔防）。',
          '命中大成功自动命中，并无视目标用于防御的物防或魔防；大失败自动失手。',
          '伤害 = 高值 + 武器/法术加值。弱点 ×2、抵抗减半（向下取整）、免疫 0、吸收等量回复生命值。',
          '目标执行防御动作时，对全部伤害具有抗性；即使攻击方大成功，防御动作的抗性仍然生效。'
        ]
      },
      {
        id: 'actions', title: '冲突动作',
        items: [
          '防御：每回合限一次。直到自己下回合开始：对所有伤害类型具有抗性、所有对抗检定 +2；可掩护一名其他生物，使其不能成为近战攻击目标。掩护者倒下、离开或昏迷时效果结束。',
          '阻碍：固定 DL 10 的检定（属性对由 GM 决定）。成功使目标获得眩晕、动摇、缓慢、虚弱之一。',
          '装备：更换任意数量的武器、盾牌与物品，但不能更换防具（换防具需要一个动作）。',
          '调查：通常为 INS+INS 检定；施法、职业技能、使用库存、推进目标等按各自规则进行。'
        ]
      },
      {
        id: 'bonds', title: '羁绊与命刻',
        items: [
          '羁绊：最多 6 个。三对情感（赞赏/自卑、忠诚/怀疑、喜爱/仇恨）中每对最多选一种；强度等于情感数量，最高 3。',
          '新羁绊通常从一个情感（强度 1）开始；休息场景或机会可以调整情感。',
          '命刻：通常为 4–12 格。4 格代表次要目标，6–8 格代表主要目标，10–12 格代表解决问题或赢得冲突。',
          '机会可以推进或擦除命刻 2 格；阻碍、法术与职业技能也可能与命刻互动。'
        ]
      },
      {
        id: 'gear', title: '装备与预算',
        items: [
          '新建角色拥有 500 z 的装备预算；角色等级超过 5 级后，每多 1 级预算 +50 z。',
          '初始资金为 2d6 × 10 z，未花完的预算与初始资金一起进入钱包。',
          '职业限定装备（标注 E）需要对应训练：近战武器、远程武器、防具或盾牌。',
          '每名角色有 1 个饰品栏；稀有装备与自制装备不占用初始预算，基础装备才计入 500 z 预算。',
          '自制装备（武器 / 防具 / 盾牌 / 饰品）按规则书「设计稀有物品」的价格加值与特性表估算，数值型特性会自动汇总，条件类特性由桌边手动处理。',
          '轻甲在灵巧/洞察骰上增加物防/魔防；职业限定防具使用固定物防并取代灵巧骰，但盾牌加成仍然叠加。',
          '状态会降低属性骰；英雄的有效物防/魔防也会随之变化（固定物防不受灵巧降低影响）。'
        ]
      }
    ];

    /* =========================================================
       设计工坊 · 魔物与 NPC（自制内容，保存在存档里）
       ========================================================= */
    const CUSTOM_MOB_SOURCE = '自制 · 设计工坊';
    const DW_ATTACK_ATTRS = ['DEX', 'INS', 'MIG', 'WLP'];
    const MOB_STATUS_NAMES = ['眩晕', '愤怒', '中毒', '动摇', '缓慢', '虚弱'];

    const MOB_ARCHETYPES = [
      {
        id: 'brute', name: '强袭型', clause: '，它喜欢从正面扑上来，把最重的一击留给最先靠近的人。',
        weights: { DEX: 1.1, INS: 0.8, MIG: 1.5, WLP: 0.8 },
        hpBias: 0.7, mpBias: 0.35, pairs: [['DEX', 'MIG'], ['MIG', 'MIG']],
        dmg: ['物理'], hitBias: 0.6, hrBias: 0.85, attackBias: 0.6,
        spellChance: 0.1, riderChance: 0.35, statuses: ['虚弱', '动摇', '眩晕'],
        traits: ['强壮', '侵略性', '残忍', '勇敢', '沉重']
      },
      {
        id: 'skirmisher', name: '游击型', clause: '，它不会在原地久留，总在试探中寻找最薄弱的那个角度。',
        weights: { DEX: 1.5, INS: 1.1, MIG: 0.8, WLP: 0.8 },
        hpBias: 0.25, mpBias: 0.4, pairs: [['DEX', 'DEX'], ['DEX', 'INS'], ['DEX', 'WLP']],
        dmg: ['物理', '毒'], hitBias: 0.75, hrBias: 0.3, attackBias: 0.85,
        spellChance: 0.2, riderChance: 0.5, statuses: ['中毒', '缓慢', '动摇'],
        traits: ['迅捷', '狡猾', '警惕', '安静', '小型']
      },
      {
        id: 'caster', name: '术士型', clause: '，它习惯站在战团后方，把元素和低语当成自己的武器。',
        weights: { DEX: 0.8, INS: 1.4, MIG: 0.8, WLP: 1.5 },
        hpBias: 0.2, mpBias: 0.9, pairs: [['INS', 'INS'], ['INS', 'WLP'], ['WLP', 'WLP']],
        dmg: ['火', '冰', '风', '土', '光', '暗', '毒'], hitBias: 0.5, hrBias: 0.6, attackBias: 0.3,
        spellChance: 0.85, riderChance: 0.5, statuses: ['眩晕', '动摇', '虚弱'],
        traits: ['聪明', '博学', '神秘', '安静', '发光']
      },
      {
        id: 'bulwark', name: '壁垒型', clause: '，它不急着取胜，而是先让整个战场慢下来。',
        weights: { DEX: 0.8, INS: 0.9, MIG: 1.3, WLP: 1.2 },
        hpBias: 0.95, mpBias: 0.5, pairs: [['MIG', 'MIG'], ['MIG', 'WLP'], ['DEX', 'MIG']],
        dmg: ['物理', '土'], hitBias: 0.3, hrBias: 0.55, attackBias: 0.4,
        spellChance: 0.25, riderChance: 0.35, statuses: ['缓慢', '动摇', '虚弱'],
        traits: ['沉重', '强壮', '忠诚', '与地点绑定', '勇敢']
      },
      {
        id: 'trickster', name: '诡术型', clause: '，它享受把对手的节奏一点点拆散的过程。',
        weights: { DEX: 1.1, INS: 1.4, MIG: 0.7, WLP: 1.1 },
        hpBias: 0.3, mpBias: 0.7, pairs: [['DEX', 'INS'], ['INS', 'WLP'], ['DEX', 'WLP']],
        dmg: ['毒', '暗', '物理'], hitBias: 0.6, hrBias: 0.25, attackBias: 0.7,
        spellChance: 0.5, riderChance: 0.75, statuses: ['眩晕', '动摇', '中毒', '缓慢'],
        traits: ['狡猾', '调皮', '神秘', '受污染', '安静', '好奇']
      }
    ];

    const MOB_OPENINGS = {
      '野兽': '一只被饥饿和领地本能驱动的野兽，',
      '构装体': '一具被旧指令驱动的构装体，',
      '恶魔': '一个从裂隙边缘爬出来的恶魔，',
      '元素生物': '一团没有固定形状的元素生物，',
      '类人生物': '一名在荒野与城镇之间讨生活的类人生物，',
      '魔兽': '一头不太符合常理的魔兽，',
      '植物': '一株会走动的植物，',
      '不死生物': '一个没有被安葬的不死生物，'
    };

    const MOB_NAME_POOL = {
      '野兽': { prefixes: ['影鬃', '铁颚', '血纹', '雾牙', '苔背', '磷尾', '霜爪', '焦斑'], nouns: ['狼', '猫', '猎犬', '鬣狗', '熊', '狐', '野猪', '水獭'] },
      '构装体': { prefixes: ['锈铁', '古铜', '青瓷', '断弦', '齿轮', '石纹', '锡心', '玻璃'], nouns: ['机偶', '守卫', '傀儡', '钟像', '甲士', '齿轮兽', '风铃', '桥灵'] },
      '恶魔': { prefixes: ['低语', '灰烬', '紫瞳', '折角', '镣铐', '甜言', '裂隙', '暗焰'], nouns: ['使魔', '魔童', '堕影', '咒灵', '猎手', '仆从', '孽物', '骗子'] },
      '元素生物': { prefixes: ['灰云', '盐晶', '风铃', '磁石', '岩浆', '霜花', '碎焰', '雾'], nouns: ['精灵', '幼体', '游鱼', '飞蛾', '种子', '旋风', '浪花', '灯灵'] },
      '类人生物': { prefixes: ['红缨', '黑帆', '白榆', '铁砧', '灰隼', '长明', '断桥', '月桂'], nouns: ['佣兵', '斥候', '强盗', '卫兵', '猎人', '学徒', '祭司', '水手'] },
      '魔兽': { prefixes: ['绒耳', '独角', '六足', '斑纹', '石壳', '夜鸣', '长须', '软翼'], nouns: ['兔', '鹿', '猫头鹰', '蜥蜴', '甲虫', '鹿角兽', '鼹鼠', '雀'] },
      '植物': { prefixes: ['荆棘', '腐叶', '铜铃', '夜合', '猩红', '露珠', '枯藤', '月白'], nouns: ['藤蔓', '花苞', '菌群', '食人花', '树苗', '苔藓', '荆棘怪', '根须'] },
      '不死生物': { prefixes: ['枯骨', '苍白', '腐朽', '无面', '铜甲', '钟楼', '残页', '黑纱'], nouns: ['骷髅', '行尸', '怨灵', '尸巫', '裹尸布', '幽影', '骸骨骑士', '尸傀'] }
    };

    const MOB_ATTACK_NAMES = {
      '野兽': ['撕咬', '爪击', '扑倒', '尾扫', '冲撞', '低吼'],
      '构装体': ['铁臂重击', '齿轮碾轧', '盾撞', '电弧脉冲', '锁链横扫', '机关射击'],
      '恶魔': ['暗影爪', '低语侵蚀', '腐火球', '角撞', '诅咒凝视', '裂空斩'],
      '元素生物': ['焰流喷吐', '冰晶射击', '风刃', '石拳', '雷弧', '浪涌'],
      '类人生物': ['长剑斩', '短弓射击', '盾牌猛撞', '长矛突刺', '重锤挥砸', '匕首连刺'],
      '魔兽': ['角突', '飞扑', '啄击', '卷尾拍打', '冲刺踏撞', '毒腺喷射'],
      '植物': ['藤鞭抽击', '荆棘缠绞', '孢子喷散', '枝叶扑打', '根须缠绕', '酸液喷吐'],
      '不死生物': ['枯爪挥击', '骨刃劈砍', '阴冷触碰', '锁链横扫', '骨矛投掷', '嘶吼震击']
    };
    const MOB_CASTER_ATTACKS = ['奥术冲击', '元素飞弹', '咒言穿刺', '魂火弹', '霜环爆裂', '暗影喷涌'];
    const MOB_SPELL_IDEAS = ['崩岩回响', '寒雾壁垒', '血棘缠绕', '暮色低语', '熔火分歧', '风蚀陷阱', '幽光冲击', '腐朽祝福', '星屑落雨', '地脉震颤', '盐霜之拥', '雷光缚锁'];

    const NPC_DESIGN_FIELDS = [
      ['species', '种类'], ['appearance', '外貌'], ['personality', '性格'], ['voice', '说话方式'],
      ['want', '想要'], ['fear', '害怕'], ['secret', '秘密'], ['relation', '关系'], ['hook', '钩子']
    ];
    const NPC_DESIGN_LIMITS = { species: 30, appearance: 200, personality: 180, voice: 160, want: 200, fear: 180, secret: 240, relation: 200, hook: 240 };
    const NPC_NAME_POOL = {
      surnames: ['陈', '林', '周', '苏', '沈', '顾', '陆', '叶', '唐', '许', '白', '秦'],
      given: ['砚', '青禾', '栖迟', '若溪', '阿石', '小满', '景行', '照夜', '知微', '长风', '晚舟', '明烛']
    };
    const NPC_SPECIES = ['人类', '半精灵', '精灵', '矮人', '兽人', '龙裔', '妖灵', '其他'];
    const NPC_LOOKS = [
      '眼角有一道旧疤，笑起来的时候更明显。',
      '常年披着一件洗得发白的斗篷，袖口缝着几枚铜扣。',
      '手上总戴着半指皮手套，指甲修得很干净。',
      '左耳缺了一小块，说话时会下意识用头发去遮。',
      '个子不高但站得很稳，腰间挂着一串不知做什么用的钥匙。',
      '肤色被风晒成深蜜色，笑起来露出一颗虎牙。',
      '总是带着一股淡淡的墨水和旧书味。',
      '穿得比镇上同阶层的人体面一点，但鞋底磨得很薄。',
      '脖子上挂着一枚磨得发亮的木牌，上面刻着看不清的字。',
      '眼神喜欢在别人说话时落到对方的手上。'
    ];
    const NPC_RELATIONS = [
      '欠着镇上某户人家一个没能兑现的承诺。',
      '和另一个镇子的旧识保持着不太频繁的书信往来。',
      '曾在同一位雇主手下做事，对那段经历讳莫如深。',
      '有一个在冒险者公会里说得上话的亲戚，但不太愿意动用这层关系。',
      '和本地一家酒馆的老板是多年的老相识。',
      '替某位不常露面的大人物办过一件小事，从此多了一笔说不清的人情债。'
    ];

    const NPC_ARCHETYPES = [
      {
        id: 'keeper', name: '守望者',
        roles: ['守夜的更夫', '城门守卫', '关卡收费人'],
        personalities: ['少言寡语，但答应的事一定做到', '多疑，习惯先观察再开口', '嘴上刻薄，心肠并不硬', '温和，却对规矩异常执拗'],
        voices: ['说话慢，句子短，喜欢用“嗯”“行”收尾。', '声音低沉，习惯先清一下嗓子。', '措辞正式，像在念一份旧告示。'],
        wants: ['想让镇子这个冬天平安过去', '想攒够钱把儿子送进公会学堂', '想查清三年前那场火灾的真相'],
        fears: ['害怕夜里再去城墙上值守', '担心自己护不住信任他的人', '怕被人发现他私下收过钱'],
        secrets: ['他认得那伙劫匪里的一张脸，却没敢报告。', '他欠了地下钱庄一笔钱，每个月都在还。', '他的巡逻路线其实是某个人教他这么排的。'],
        hooks: ['凌晨巡逻时，他发现城门锁被人换过。', '他会请玩家帮忙把一封不敢署名的信送到城外。', '有人在他的更房里留下了半张烧焦的地图。'],
        notes: ['只要不碰“守夜”的规矩，他其实很好说话。']
      },
      {
        id: 'guide', name: '向导',
        roles: ['山道向导', '渡口船夫', '商队引路人', '林间采药人'],
        personalities: ['热情健谈，很会照顾陌生人', '精于计算，先谈价钱再谈交情', '随遇而安，什么事都不往心里去', '心思细，能从别人的话里听出真假'],
        voices: ['语速快，爱讲路上的见闻。', '说话总带着笑，句尾像是要抛出个问题。', '不紧不慢，偶尔用“你瞧”起头。'],
        wants: ['想换一条更安全的新路线', '想让商队别再克扣脚夫的钱', '想带弟弟离开这片山地'],
        fears: ['害怕雨季封路，困在山上', '担心自己带的队伍里混进不该带的人', '怕再有人问他那条老路的事'],
        secrets: ['那条“新路”其实通向一处塌方的旧矿。', '他收过另一伙人的钱，答应把商队带到某个岔口。', '他曾在山上走失七天，回来后就再也不提那几天。'],
        hooks: ['他手里有一张画着三条岔路的地图，其中一条被朱砂圈了起来。', '他主动提出带路，但要求天黑前必须过河。', '他偷偷问玩家是否听说过某种只在山里开的花。'],
        notes: ['收费公道，但不喜欢被压价。']
      },
      {
        id: 'merchant', name: '商人',
        roles: ['杂货铺老板', '行脚货郎', '当铺掌柜', '旧物贩子'],
        personalities: ['笑眯眯的，心里把每一笔账都记得清清楚楚', '嘴上爱占便宜，真遇上事反而爽快', '谨慎胆小，做生意绝不越界', '眼光毒辣，一眼就能估出东西的来历'],
        voices: ['说话热络，爱用“客官”“您瞧”招呼人。', '报价时声音压低，尾音带着试探。', '闲聊时什么都说，一谈价码就惜字如金。'],
        wants: ['想把这批来路不明的货尽快出手', '想挤掉镇上另一家铺子的生意', '想给远行的女儿攒一笔嫁妆'],
        fears: ['怕税吏来查账', '担心自己收的那件东西会招来灾祸', '怕老主顾们不来了'],
        secrets: ['他卖的一批货是替强盗销的赃。', '他收藏着一件不该出现在这里的遗物。', '铺子的真正主人另有其人。'],
        hooks: ['他主动压价卖出一件旧物，却不肯说清来路。', '他请玩家帮他“照看”一个不能放在店里的箱子。', '他悄悄打听有没有人见过某个特定的徽记。'],
        notes: ['对熟客会多送一点添头。']
      },
      {
        id: 'scholar', name: '学者',
        roles: ['镇上的抄书匠', '旅行学者', '旧书商', '学院学生'],
        personalities: ['专注到有些不通人情世故', '谦虚好学，对每个陌生人都充满好奇', '骄傲，听不得别人反驳他的结论', '表面随和，其实对学术争论寸步不让'],
        voices: ['说话爱引经据典，常把“按记载”挂在嘴边。', '语速中等，讲到感兴趣处会突然变快。', '语气温和，但从不让自己的结论被含糊带过。'],
        wants: ['想找到一份丢失的旧手稿', '想证明导师的结论是错的', '想弄清楚本地传说背后的真实历史'],
        fears: ['怕自己的研究被夺走', '担心某本书里写的东西是真的', '怕被学院召回'],
        secrets: ['他抄录的那份文献被他改过几行。', '他见过书里描述的某种生物，但不敢公开。', '他把一本禁书藏在了自己床板下面。'],
        hooks: ['他请玩家帮忙辨认一份残页上的文字。', '他声称村里有人“见过书上写的东西”。', '他愿意出钱买回一本被撕坏的旧书。'],
        notes: ['提对问题会让他打开话匣子。']
      },
      {
        id: 'artisan', name: '工匠',
        roles: ['铁匠', '木匠', '皮匠', '修钟表的'],
        personalities: ['沉默，只在谈自己的手艺时话多', '脾气火爆，对做坏的东西零容忍', '好面子，不肯承认自己不会', '老实本分，对街坊有求必应'],
        voices: ['话不多，句子短而直。', '一开口就离不开材料和工序。', '嗓门大，隔着半条街都能听见。'],
        wants: ['想凑齐一份稀有材料', '想把自己的铺子传给徒弟', '想修好一件祖传的旧物'],
        fears: ['怕战争断了原料来路', '担心徒弟会离开', '怕自己再也抡不动锤'],
        secrets: ['他年轻时替人打过一批不该打的兵器。', '他手里的图纸是从别家铺子“看”来的。', '他修好过一件会自己动的东西，后来把它藏了起来。'],
        hooks: ['他盯着玩家带来的某件装备看了很久。', '他缺一份材料，愿意用一件成品交换。', '他的学徒这两天突然不见了。'],
        notes: ['带上像样的材料，他会认真对待。']
      },
      {
        id: 'merc', name: '佣兵',
        roles: ['护卫', '退役老兵', '赏金猎人', '哨卡队长'],
        personalities: ['粗鲁直率，不喜欢拐弯抹角', '冷静克制，习惯先数清对方有几个人', '玩世不恭，用玩笑盖住警惕', '重义气，对同伴的承诺看得很重'],
        voices: ['说话带着行伍腔，爱用“弟兄”“活儿”这样的词。', '嗓音沙哑，常夹着几句脏话。', '语气懒散，可一谈到价钱就利落起来。'],
        wants: ['想攒够钱彻底金盆洗手', '想找到失散的旧部', '想给死去的同伴讨个说法'],
        fears: ['怕再被派去那种有去无回的任务', '担心自己手里的情报是假的', '怕旧日仇家找上门'],
        secrets: ['他曾经在关键时刻丢下过队伍。', '他现在接的活儿其实是在替强盗押货。', '他手里扣着一封没交上去的军令。'],
        hooks: ['他正缺一个信得过的临时搭档。', '他认出玩家身上的某样东西，眼神变了。', '他要求玩家帮他看一眼山上到底有没有埋伏。'],
        notes: ['谈钱要直接，别绕弯子。']
      },
      {
        id: 'priest', name: '祭司',
        roles: ['小礼拜堂的执事', '村里的草药婆婆', '巡行传道人', '守墓人'],
        personalities: ['慈悲温和，对每个受苦的人都耐心', '虔诚到有些固执，认为事情非此即彼', '安静寡言，只在必要时开口', '看似冷淡，其实把每个人的难处都记在心里'],
        voices: ['说话轻缓，喜欢用“孩子”“愿你平安”这类称呼。', '措辞庄重，爱引用祷词。', '声音温和，却能一句话让人安静下来。'],
        wants: ['想让礼拜堂重新有人来', '想找到失踪的朝圣者', '想守住某个不该被打开的墓'],
        fears: ['怕镇民彻底忘了旧日的约定', '担心自己在信仰上动摇了', '怕某个人的名字再被提起'],
        secrets: ['他偷偷给不该祈祷的人祈祷过。', '他知道墓里埋的不是大家以为的那个人。', '他把一件遗物当作“圣物”供了起来。'],
        hooks: ['他请求玩家在夜里陪他守一次灵。', '他提到某个坟头最近被人动过。', '他把一串旧钥匙交给了玩家，却说不出为什么。'],
        notes: ['在他面前提“神”要小心用词。']
      },
      {
        id: 'rogue', name: '游荡者',
        roles: ['集市上的扒手', '跑腿的信差', '黑市中间人', '赌坊的常客'],
        personalities: ['油嘴滑舌，三句话里有两句半在试探', '胆大心细，越危险的地方越想去', '冷漠自保，只信看得见的利益', '爱玩闹，但对说过的暗号很讲信用'],
        voices: ['语速快，话里夹着黑话和隐喻。', '声音轻，喜欢压低了调子说话。', '说话时总在打量周围，很少正眼看人。'],
        wants: ['想洗白身份重新做人', '想偷到那件大家都盯着的东西', '想带着妹妹离开这条街'],
        fears: ['怕被老大灭口', '担心自己哪句话说漏了底', '怕那个追债的人再出现'],
        secrets: ['他是某个团伙安在镇上的眼线。', '他偷的东西就藏在自己身上。', '他知道一条从地下水道出去的路。'],
        hooks: ['他塞给玩家一个捡来的钱袋，里面东西不对劲。', '他说能打听到镇上的一个秘密，但要先付定金。', '他约玩家在深夜的巷口见面。'],
        notes: ['别完全信他嘴上说的，留个心眼。']
      }
    ];

    function normalizeCustomMob(raw) {
      const r = raw && typeof raw === 'object' ? raw : {};
      const sp = Array.isArray(data.species) ? data.species : [];
      const species = sp.indexOf(str(r.species)) >= 0 ? str(r.species) : (sp[0] || '类人生物');
      const st = r.stats && typeof r.stats === 'object' ? r.stats : {};
      const hp = clamp(toInt(st.hp, 50), 1, 999);
      let traits = [];
      if (Array.isArray(r.traits)) {
        r.traits.forEach(function (t) { const v = str(t).trim(); if (v && traits.indexOf(v) < 0) traits.push(v); });
      } else {
        str(r.traits).split(/[,，、\s]+/).forEach(function (t) { const v = t.trim(); if (v && traits.indexOf(v) < 0) traits.push(v); });
      }
      traits = traits.slice(0, 8);
      const attacks = [];
      (Array.isArray(r.attacks) ? r.attacks : []).forEach(function (a, i) {
        if (!a || typeof a !== 'object') return;
        const noDamage = !!a.noDamage;
        let attrs = (Array.isArray(a.attrs) ? a.attrs : []).map(function (x) { return str(x).toUpperCase().trim(); }).filter(function (x) { return DW_ATTACK_ATTRS.indexOf(x) >= 0; });
        if (!attrs.length) attrs = ['DEX', 'MIG'];
        if (attrs.length === 1) attrs = [attrs[0], attrs[0]];
        attrs = attrs.slice(0, 2);
        let dtype = noDamage ? '' : str(a.damageType).trim();
        if (!noDamage) {
          if (dtype === '地') dtype = '土';
          const ok = ['物理', '火', '冰', '风', '土', '毒', '光', '暗'];
          if (ok.indexOf(dtype) < 0) dtype = '物理';
        }
        attacks.push({
          name: str(a.name).trim() || ('攻击 ' + (i + 1)),
          kind: 'basic', attrs: attrs,
          hitBonus: clamp(toInt(a.hitBonus, 0), -9, 20),
          hrBonus: noDamage ? 0 : clamp(toInt(a.hrBonus, 5), 0, 40),
          damageType: dtype,
          description: str(a.description).trim().slice(0, 300),
          parsed: true, noDamage: noDamage
        });
      });
      let spells = [];
      if (Array.isArray(r.spells)) {
        r.spells.forEach(function (s) { const v = str(s).trim(); if (v) spells.push(v.slice(0, 300)); });
      } else {
        str(r.spells).split(/\r?\n+/).forEach(function (s) { const v = s.trim(); if (v) spells.push(v.slice(0, 300)); });
      }
      spells = spells.slice(0, 12);
      return {
        id: str(r.id) || uid('cmob'),
        name: str(r.name).trim().slice(0, 40) || '未命名魔物',
        level: clamp(toInt(r.level, 5), 1, 99),
        species: species,
        page: '',
        description: str(r.description).trim().slice(0, 600),
        traits: traits,
        stats: {
          dex: dieVal(st.dex), ins: dieVal(st.ins), mig: dieVal(st.mig), wlp: dieVal(st.wlp),
          hp: hp, crisis: Math.floor(hp / 2),
          mp: clamp(toInt(st.mp, 40), 0, 999),
          init: clamp(toInt(st.init, 8), -9, 40)
        },
        def: clamp(toInt(r.def, 0), 0, 30),
        mdef: clamp(toInt(r.mdef, 0), 0, 30),
        attacks: attacks.slice(0, 6),
        spells: spells,
        otherActions: str(r.otherActions).trim().slice(0, 800),
        specialRules: str(r.specialRules).trim().slice(0, 1200),
        source: CUSTOM_MOB_SOURCE,
        custom: true
      };
    }

    function normalizeNpcDesign(raw) {
      const r = raw && typeof raw === 'object' ? raw : {};
      const out = {};
      let any = false;
      NPC_DESIGN_FIELDS.forEach(function (f) {
        const v = str(r[f[0]]).replace(/\s+/g, ' ').trim().slice(0, NPC_DESIGN_LIMITS[f[0]] || 200);
        out[f[0]] = v;
        if (v) any = true;
      });
      return any ? out : null;
    }

    function mobTraitsFor(species) {
      const out = [];
      bestiaryList.forEach(function (m) {
        if (!m || m.species !== species) return;
        (Array.isArray(m.traits) ? m.traits : []).forEach(function (t) {
          const v = str(t).trim();
          if (v && out.indexOf(v) < 0) out.push(v);
        });
      });
      return out;
    }

    function dwRangeOf(list) {
      let lo = Infinity, hi = -Infinity, any = false;
      list.forEach(function (v) { if (typeof v === 'number' && isFinite(v)) { any = true; if (v < lo) lo = v; if (v > hi) hi = v; } });
      return any ? [lo, hi] : null;
    }

    function mobReference(level) {
      const want = clamp(toInt(level, 5), 1, 99);
      const pool = bestiaryList.filter(function (m) { return m && m.stats; });
      if (!pool.length) return null;
      const levels = [];
      pool.forEach(function (m) { const lv = toInt(m.level, 0); if (lv > 0 && levels.indexOf(lv) < 0) levels.push(lv); });
      levels.sort(function (a, b) { return a - b; });
      let refLevel = want;
      let exact = levels.indexOf(want) >= 0;
      if (!exact) {
        refLevel = levels.reduce(function (best, lv) {
          return best === null || Math.abs(lv - want) < Math.abs(best - want) ? lv : best;
        }, null);
      }
      const group = pool.filter(function (m) { return toInt(m.level, 0) === refLevel; });
      if (!group.length) return null;
      const hits = [], hrs = [];
      group.forEach(function (m) {
        (m.attacks || []).forEach(function (a) {
          if (!a || a.noDamage) return;
          hits.push(toInt(a.hitBonus, 0));
          hrs.push(toInt(a.hrBonus, 0));
        });
      });
      const attrSums = group.map(function (m) { return dieVal(m.stats.dex) + dieVal(m.stats.ins) + dieVal(m.stats.mig) + dieVal(m.stats.wlp); });
      const attrAvg = Math.round(attrSums.reduce(function (a, b) { return a + b; }, 0) / attrSums.length);
      let attackCount = dwRangeOf(group.map(function (m) { return Array.isArray(m.attacks) ? m.attacks.length : 0; }));
      if (attackCount && attackCount[0] < 1) attackCount[0] = 1;
      return {
        level: want, refLevel: refLevel, exact: exact, count: group.length,
        hp: dwRangeOf(group.map(function (m) { return toInt(m.stats.hp, 0); })),
        mp: dwRangeOf(group.map(function (m) { return toInt(m.stats.mp, 0); })),
        init: dwRangeOf(group.map(function (m) { return toInt(m.stats.init, 0); })),
        def: dwRangeOf(group.map(function (m) { return toInt(m.def, 0); })),
        mdef: dwRangeOf(group.map(function (m) { return toInt(m.mdef, 0); })),
        attrSum: attrAvg,
        hit: dwRangeOf(hits), hr: dwRangeOf(hrs),
        attackCount: attackCount,
        examples: group.slice(0, 3).map(function (m) { return m.name; })
      };
    }

    function mobDesignWarnings(mob) {
      const out = [];
      const m = normalizeCustomMob(mob);
      const ref = mobReference(m.level);
      if (!ref) return out;
      const st = m.stats;
      const check = function (label, val, range) {
        if (!range) return;
        if (val < range[0] || val > range[1]) out.push(label + ' ' + val + ' 超出同级参考（' + range[0] + '–' + range[1] + '）。');
      };
      check('生命值', st.hp, ref.hp);
      check('精神值', st.mp, ref.mp);
      check('先攻', st.init, ref.init);
      check('物防', m.def, ref.def);
      check('魔防', m.mdef, ref.mdef);
      if (ref.attrSum) {
        const sum = dieVal(st.dex) + dieVal(st.ins) + dieVal(st.mig) + dieVal(st.wlp);
        if (Math.abs(sum - ref.attrSum) > 1) out.push('四属性骰总和为 ' + sum + '，同级参考为 ' + ref.attrSum + '。');
      }
      let hitLo = null, hitHi = null, hrLo = null, hrHi = null, damaged = 0;
      (m.attacks || []).forEach(function (a) {
        if (a.noDamage) return;
        damaged += 1;
        hitLo = hitLo == null ? a.hitBonus : Math.min(hitLo, a.hitBonus);
        hitHi = hitHi == null ? a.hitBonus : Math.max(hitHi, a.hitBonus);
        hrLo = hrLo == null ? a.hrBonus : Math.min(hrLo, a.hrBonus);
        hrHi = hrHi == null ? a.hrBonus : Math.max(hrHi, a.hrBonus);
      });
      if (ref.hit && hitHi != null && (hitLo < ref.hit[0] || hitHi > ref.hit[1])) {
        out.push('命中修正 ' + (hitLo === hitHi ? String(hitHi) : hitLo + '–' + hitHi) + ' 超出同级参考（' + ref.hit[0] + '–' + ref.hit[1] + '）。');
      }
      if (ref.hr && hrHi != null && (hrLo < ref.hr[0] || hrHi > ref.hr[1])) {
        out.push('伤害加值 ' + (hrLo === hrHi ? String(hrHi) : hrLo + '–' + hrHi) + ' 超出同级参考（' + ref.hr[0] + '–' + ref.hr[1] + '）。');
      }
      if (!damaged) out.push('没有任何会造成伤害的攻击：冲突时它只能依赖状态、法术或特殊规则。');
      return out;
    }

    function blankMobAttack() {
      return { name: '', attrs: ['DEX', 'MIG'], hitBonus: 0, hrBonus: 5, damageType: '物理', description: '', noDamage: false };
    }

    function blankMobDraft() {
      const sp = Array.isArray(data.species) ? data.species : [];
      return {
        name: '', level: 5, species: sp.indexOf('类人生物') >= 0 ? '类人生物' : (sp[0] || '类人生物'),
        archetype: '', description: '', traits: '',
        dex: 8, ins: 8, mig: 8, wlp: 8, hp: 50, mp: 40, init: 8, def: 1, mdef: 1,
        attacks: [blankMobAttack()], spells: '', otherActions: '', specialRules: ''
      };
    }

    function mobDraftFromMob(mob) {
      const m = normalizeCustomMob(mob);
      const st = m.stats;
      return {
        name: m.name, level: m.level, species: m.species, archetype: '', description: m.description,
        traits: (m.traits || []).join('、'),
        dex: st.dex, ins: st.ins, mig: st.mig, wlp: st.wlp, hp: st.hp, mp: st.mp, init: st.init,
        def: m.def, mdef: m.mdef,
        attacks: (m.attacks || []).map(function (a) {
          return {
            name: a.name, attrs: (a.attrs || ['DEX', 'MIG']).slice(), hitBonus: a.hitBonus, hrBonus: a.hrBonus,
            damageType: a.damageType || '物理', description: a.description || '', noDamage: !!a.noDamage
          };
        }),
        spells: (m.spells || []).join('\n'),
        otherActions: m.otherActions || '', specialRules: m.specialRules || ''
      };
    }

    function dwPick(list, rng) {
      if (!Array.isArray(list) || !list.length) return undefined;
      const r = typeof rng === 'function' ? rng() : Math.random();
      return list[Math.max(0, Math.min(list.length - 1, Math.floor(clamp(r, 0, 0.999999) * list.length)))];
    }

    function dwRangeValue(range, bias, step, rng) {
      if (!range) return null;
      const lo = Math.ceil(range[0] / step) * step;
      const hi = Math.floor(range[1] / step) * step;
      if (hi < lo) return Math.round((range[0] + range[1]) / 2);
      const target = lo + (hi - lo) * clamp(bias, 0, 1);
      let v = Math.round(target / step) * step;
      v += (dwPick([-1, 0, 1], rng) || 0) * step;
      if (v < lo) v = lo;
      if (v > hi) v = hi;
      return v;
    }

    function dwAttrDiceFor(sum, weights, rng) {
      const combos = [];
      for (let a = 0; a < 4; a++) for (let b = a; b < 4; b++) for (let c = b; c < 4; c++) for (let d = c; d < 4; d++) {
        const v = [DIE_STEPS[a], DIE_STEPS[b], DIE_STEPS[c], DIE_STEPS[d]];
        if (v[0] + v[1] + v[2] + v[3] === sum) combos.push(v);
      }
      if (!combos.length) return { dex: 8, ins: 8, mig: 8, wlp: 8 };
      const keys = ['dex', 'ins', 'mig', 'wlp'].slice().sort(function (x, y) {
        return ((weights && weights[y]) || 1) - ((weights && weights[x]) || 1) || (rng() - 0.5);
      });
      const scored = combos.map(function (v) {
        const desc = v.slice().sort(function (x, y) { return y - x; });
        let s = 0;
        for (let i = 0; i < 4; i++) s += desc[i] * ((weights && weights[keys[i]]) || 1);
        return { desc: desc, s: s };
      }).sort(function (x, y) { return y.s - x.s; });
      const top = scored.slice(0, Math.min(4, scored.length));
      const chosen = dwPick(top, rng).desc.slice();
      const out = {};
      for (let i = 0; i < 4; i++) out[keys[i]] = chosen[i];
      return out;
    }

    function rollMobDraft(opts) {
      const o = opts || {};
      const rng = typeof o.rng === 'function' ? o.rng : Math.random;
      const level = clamp(toInt(o.level, 5), 1, 99);
      const sp = Array.isArray(data.species) ? data.species : [];
      const species = sp.indexOf(str(o.species)) >= 0 ? str(o.species) : (dwPick(sp, rng) || '类人生物');
      const arch = MOB_ARCHETYPES.filter(function (a) { return a.id === o.archetype; })[0] || dwPick(MOB_ARCHETYPES, rng);
      const ref = mobReference(level) || {};
      const hp = dwRangeValue(ref.hp, arch.hpBias, 10, rng) || 50;
      const mp = dwRangeValue(ref.mp, arch.mpBias, 5, rng) || 40;
      const init = dwRangeValue(ref.init, 0.5, 1, rng) || 8;
      const def = dwRangeValue(ref.def, 0.45, 1, rng);
      const mdef = dwRangeValue(ref.mdef, 0.4, 1, rng);
      const attrs = dwAttrDiceFor(ref.attrSum || 32, arch.weights, rng);
      const count = dwRangeValue(ref.attackCount || [1, 2], arch.attackBias, 1, rng) || 1;
      const attacks = [];
      const usedNames = [];
      const attackPool = (arch.id === 'caster' && rng() < 0.6) ? MOB_CASTER_ATTACKS : (MOB_ATTACK_NAMES[species] || MOB_ATTACK_NAMES['类人生物']);
      for (let i = 0; i < Math.max(1, Math.min(6, count)); i++) {
        const pair = dwPick(arch.pairs, rng) || ['DEX', 'MIG'];
        let name = dwPick(attackPool, rng);
        if (usedNames.indexOf(name) >= 0) name = name + '·' + (i === 0 ? '二式' : '复式');
        usedNames.push(name);
        const noDamage = arch.id === 'trickster' && i > 0 && rng() < 0.45;
        const dmg = dwPick(arch.dmg, rng) || '物理';
        const rider = (!noDamage && rng() < arch.riderChance) ? dwPick(arch.statuses, rng) : '';
        const hit = dwRangeValue(ref.hit, arch.hitBias, 1, rng);
        const hr = dwRangeValue(ref.hr, arch.hrBias, 1, rng);
        let desc;
        if (noDamage) desc = '不造成伤害，目标进入' + (rider || '动摇') + '状态。';
        else desc = dmg + '属性伤害' + (rider ? '，且目标进入' + rider + '状态' : '') + '。';
        attacks.push({
          name: name, attrs: [pair[0], pair[1]],
          hitBonus: hit == null ? 0 : hit,
          hrBonus: noDamage ? 0 : (hr == null ? 5 : hr),
          damageType: noDamage ? '' : dmg,
          description: desc, noDamage: noDamage
        });
      }
      const spells = [];
      if (rng() < arch.spellChance) {
        const sName = dwPick(MOB_SPELL_IDEAS, rng);
        const elems = arch.dmg.filter(function (d) { return d !== '物理'; });
        const elem = dwPick(elems.length ? elems : ['火'], rng);
        const st = dwPick(arch.statuses, rng) || '眩晕';
        const cost = dwPick([10, 15, 20], rng);
        const bonus = level >= 15 ? 20 : 15;
        spells.push(sName + ' · 【INS + WLP】 +1 · ' + cost + ' MP · 一个生物 · 瞬发。目标受到【HR + ' + bonus + '】' + elem + '属性伤害，且进入' + st + '状态。');
      }
      const pool = mobTraitsFor(species);
      const prefs = (arch.traits || []).filter(function (t) { return pool.indexOf(t) >= 0; });
      const traits = [];
      for (let i = 0; i < prefs.length && traits.length < 2; i++) {
        const t = dwPick(prefs, rng);
        if (t && traits.indexOf(t) < 0) traits.push(t);
      }
      let guard = 0;
      while (traits.length < 4 && guard < 30 && pool.length) {
        guard++;
        const t = dwPick(pool, rng);
        if (t && traits.indexOf(t) < 0) traits.push(t);
      }
      const namePool = MOB_NAME_POOL[species] || MOB_NAME_POOL['类人生物'];
      const name = dwPick(namePool.prefixes, rng) + dwPick(namePool.nouns, rng);
      const opening = MOB_OPENINGS[species] || MOB_OPENINGS['类人生物'];
      return {
        name: name, level: level, species: species, archetype: arch.id,
        description: opening.replace(/[，,]\s*$/, '') + arch.clause,
        traits: traits.join('、'),
        dex: attrs.dex, ins: attrs.ins, mig: attrs.mig, wlp: attrs.wlp,
        hp: hp, mp: mp, init: init, def: def == null ? 0 : def, mdef: mdef == null ? 0 : mdef,
        attacks: attacks, spells: spells.join('\n'), otherActions: '', specialRules: ''
      };
    }

    function blankNpcDraft() {
      return {
        name: '', role: '', archetype: '', species: '', appearance: '', personality: '', voice: '',
        want: '', fear: '', secret: '', relation: '', hook: '', note: ''
      };
    }

    function rollNpcDraft(opts) {
      const o = opts || {};
      const rng = typeof o.rng === 'function' ? o.rng : Math.random;
      const arch = NPC_ARCHETYPES.filter(function (a) { return a.id === o.archetype; })[0] || dwPick(NPC_ARCHETYPES, rng);
      const name = dwPick(NPC_NAME_POOL.surnames, rng) + dwPick(NPC_NAME_POOL.given, rng);
      return {
        name: name,
        role: dwPick(arch.roles, rng) || '',
        archetype: arch.id,
        species: dwPick(NPC_SPECIES, rng) || '人类',
        appearance: dwPick(NPC_LOOKS, rng) || '',
        personality: dwPick(arch.personalities, rng) || '',
        voice: dwPick(arch.voices, rng) || '',
        want: dwPick(arch.wants, rng) || '',
        fear: dwPick(arch.fears, rng) || '',
        secret: dwPick(arch.secrets, rng) || '',
        relation: dwPick(NPC_RELATIONS, rng) || '',
        hook: dwPick(arch.hooks, rng) || '',
        note: dwPick(arch.notes, rng) || ''
      };
    }

    function npcDesignSummary(design) {
      const d = normalizeNpcDesign(design);
      if (!d) return [];
      return NPC_DESIGN_FIELDS.filter(function (f) { return d[f[0]]; }).map(function (f) {
        return { label: f[1], value: d[f[0]] };
      });
    }

    const QUIRK_DESIGN_FIELDS = [
      ['name', '名称', 30],
      ['concept', '概念与身份', 240],
      ['questions', '引导问题', 600],
      ['mechanic', '核心机制', 600],
      ['cost', '代价与限制', 300],
      ['ending', '终局与成长', 300]
    ];

    function blankQuirkDraft() {
      return { name: '', concept: '', questions: '', mechanic: '', cost: '', ending: '' };
    }

    function normalizeQuirkDraft(raw) {
      const r = raw && typeof raw === 'object' ? raw : {};
      const out = {};
      QUIRK_DESIGN_FIELDS.forEach(function (f) {
        out[f[0]] = str(r[f[0]]).trim().slice(0, f[2]);
      });
      return out;
    }

    function quirkDraftQuestions(text) {
      const out = [];
      str(text).replace(/\r\n?/g, '\n').split('\n').forEach(function (line) {
        const cleaned = line.replace(/^\s*(?:\d+\s*[\.、)）]|[-*•])\s*/, '').trim();
        if (!cleaned) return;
        let buf = '';
        for (let i = 0; i < cleaned.length; i++) {
          buf += cleaned[i];
          if (cleaned[i] === '？' || cleaned[i] === '?') {
            const q = buf.trim();
            if (q) out.push(q);
            buf = '';
          }
        }
        const rest = buf.trim();
        if (rest) out.push(rest);
      });
      return out.slice(0, 12);
    }

    function quirkDraftBody(raw) {
      const d = normalizeQuirkDraft(raw);
      const parts = [];
      if (d.concept) parts.push(d.concept);
      const qs = quirkDraftQuestions(d.questions);
      if (qs.length) {
        parts.push('引导问题：\n' + qs.map(function (q, i) { return (i + 1) + '. ' + q; }).join('\n'));
      }
      if (d.mechanic) parts.push('核心机制：\n' + d.mechanic);
      if (d.cost) parts.push('代价与限制：\n' + d.cost);
      if (d.ending) parts.push('终局与成长：\n' + d.ending);
      return parts.join('\n\n');
    }

    function quirkDraftText(raw) {
      const d = normalizeQuirkDraft(raw);
      const parts = ['【奇能 · ' + (d.name || '未命名奇能') + '】'];
      const body = quirkDraftBody(d);
      if (body) parts.push(body);
      parts.push('—— 自制奇能（《最终物语》· 设计工坊）');
      return parts.join('\n\n');
    }

    // ---- 自创奇能（第 20 轮）：写进存档，可被英雄编辑器与角色卡选用；不改官方 46 条数据 ----
    const CUSTOM_QUIRK_SOURCE = '自创 · 设计工坊';
    const CUSTOM_QUIRKS_MAX = 60;

    function normalizeCustomQuirk(raw) {
      const r = raw && typeof raw === 'object' ? raw : {};
      const d = normalizeQuirkDraft(r);
      return {
        id: str(r.id) || uid('cquirk'),
        name: d.name || '未命名奇能',
        concept: d.concept,
        questions: d.questions,
        mechanic: d.mechanic,
        cost: d.cost,
        ending: d.ending
      };
    }

    function normalizeCustomQuirks(list) {
      const out = [];
      const used = new Set(quirkList.map(function (q) { return q.name; }));
      (Array.isArray(list) ? list : []).forEach(function (raw) {
        if (out.length >= CUSTOM_QUIRKS_MAX) return;
        const q = normalizeCustomQuirk(raw);
        let name = q.name;
        if (used.has(name)) {
          const base = q.name.slice(0, 22);
          let n = 1;
          do { n++; name = base + '·自创' + n; } while (used.has(name));
        }
        q.name = name;
        used.add(name);
        out.push(q);
      });
      return out;
    }

    function customQuirkEntry(q) {
      const d = normalizeCustomQuirk(q);
      return {
        name: d.name,
        source: CUSTOM_QUIRK_SOURCE,
        tags: [],
        custom: true,
        content: quirkDraftBody(d)
      };
    }

    function quirkSampleStats() {
      const qs = quirkList;
      const count = qs.length;
      const out = {
        count: count, withQuestions: 0, avgQuestions: 0, options: 0, storyPoints: 0,
        resist: 0, spells: 0, items: 0, lose: 0, heroSkills: 0, frequency: 0,
        d20: 0, team: 0, numeric: 0
      };
      let questionTotal = 0;
      qs.forEach(function (q) {
        const c = str(q && q.content);
        const qn = (c.match(/[？?]/g) || []).length;
        if (qn) out.withQuestions++;
        questionTotal += qn;
        if (/选择一项|选择以下|以下选项|从以下选项|从下列选项|从以下/.test(c)) out.options++;
        if (/物语点/.test(c)) out.storyPoints++;
        if (/免疫|抵抗|抗性|弱点|易伤|吸收/.test(c)) out.resist++;
        if (/法术|仪式/.test(c)) out.spells++;
        if (/物品|装备|武器|载具/.test(c)) out.items++;
        if (/失去(这|此|该)?(项|个)?奇能/.test(c)) out.lose++;
        if (/英雄技能/.test(c)) out.heroSkills++;
        if (/每场游戏限一次|每章节限一次|每场景限一次|每个冲突场景限一次|每场游戏（大约四小时游戏时间）结束|每场游戏结束/.test(c)) out.frequency++;
        if (/2d20/.test(c)) out.d20++;
        if (/其他玩家|团友|队友|队伍|团队/.test(c)) out.team++;
        if (/[+＋]\s*\d+/.test(c)) out.numeric++;
      });
      out.avgQuestions = count ? Math.round(questionTotal / count * 10) / 10 : 0;
      return out;
    }

    function quirkDraftWarnings(raw) {
      const d = normalizeQuirkDraft(raw);
      const warnings = [];
      const stats = quirkSampleStats();
      if (!d.name) warnings.push('还没给奇能起名字。');
      if (!d.concept) warnings.push('还没写概念与身份：这项奇能会把角色变成什么样的人？');
      const qs = quirkDraftQuestions(d.questions);
      if (!qs.length) warnings.push('还没写引导问题：试着写 2–5 个能问出角色故事的问题。');
      else if (qs.length < 2) warnings.push('只有 1 个引导问题；官方样本大多有 2–5 个（平均约 ' + stats.avgQuestions + ' 个）。');
      else if (qs.length > 6) warnings.push('引导问题有 ' + qs.length + ' 个，偏多了；留下最想问的 2–5 个。');
      if (!d.mechanic) warnings.push('还没写核心机制：它在规则上让角色能做什么？');
      if (!d.cost) warnings.push('还没写代价与限制：何时会惹麻烦，或每场能用几次？');
      if (!d.ending) warnings.push('还没写终局与成长：什么情况下会失去或换掉这项奇能？');
      const tokens = (d.concept + '\n' + d.mechanic + '\n' + d.cost + '\n' + d.ending).match(/[+＋]\s*\d+/g) || [];
      const big = [];
      tokens.forEach(function (t) {
        const n = parseInt(t.replace(/[^\d]/g, ''), 10);
        if (n > 4 && big.indexOf(n) < 0) big.push(n);
      });
      if (big.length) {
        warnings.push('出现了 +' + big.join('、+') + ' 的数值加值；官方 46 条里带 +N 写法的最高是 +4（其余多为 +1~+3）。如果确实要更大，请配上明确代价，并让 GM 确认。');
      }
      return warnings;
    }

    // ---- 奇能面板参考分（第 19 轮）：从 46 条官方样本归纳出的透明权重，本工具自创、非官方规则 ----
    // 只用于给自创奇能一个「同一把尺子」的参照；最终仍由团队与 GM 决定。
    function quirkPanel(text) {
      const t = str(text);
      const tDef = t.replace(/无视[^。；\n]{0,24}/g, '').replace(/放弃抵抗/g, '').replace(/秘密弱点/g, '');
      const hits = [];
      const b = { numeric: 0, defense: 0, utility: 0, ending: 0 };
      let cost = 0;
      function gain(cat, label, pts) {
        if (!pts) return;
        b[cat] += pts;
        hits.push({ cat: cat, label: label, pts: Math.round(pts * 10) / 10 });
      }
      function neg(label, pts) {
        if (!pts) return;
        cost += pts;
        hits.push({ cat: 'limit', label: label, pts: -Math.round(pts * 10) / 10 });
      }
      function count(text, re) { const m = text.match(re); return m ? m.length : 0; }

      let plus = 0;
      (t.match(/[+＋]\s*(\d{1,3})/g) || []).forEach(function (s) { plus += parseInt(s.replace(/[^\d]/g, ''), 10); });
      if (plus) gain('numeric', '+' + plus + ' 数值修正', Math.min(plus, 12) * 0.8);

      let baseDmg = 0, upDmg = 0;
      (t.match(/造成[^。；\n]{0,14}?(\d+)\s*点额外伤害/g) || []).forEach(function (s) {
        const n = parseInt(s.replace(/[^\d]/g, ''), 10);
        if (n > baseDmg && n < 999) baseDmg = n;
      });
      (t.match(/额外伤害提升至\s*(\d+)\s*点/g) || []).forEach(function (s) {
        const n = parseInt(s.replace(/[^\d]/g, ''), 10);
        if (n > upDmg && n < 999) upDmg = n;
      });
      let dmg = baseDmg;
      if (upDmg) dmg = baseDmg ? baseDmg + (upDmg - baseDmg) * 0.5 : upDmg;
      if (dmg) gain('numeric', '额外伤害 ' + (upDmg ? baseDmg + '→' + upDmg : dmg), dmg * 0.7);
      if (/等同[^。；\n]{0,20}的额外伤害/.test(t)) gain('numeric', '成长型额外伤害', 2.5);
      if (/999\s*点伤害/.test(t)) gain('numeric', '999 点伤害', 12);

      const maxSeen = {};
      const maxRe = /(?:最大)?生命值和(?:最大)?精神值[^。；\n]{0,14}?(?:永久)?(?:提升|提高|增加)(\d+)\s*点|(?:最大)?(?:生命值|精神值)(?:和(?:最大)?(?:生命值|精神值))?[^。；\n]{0,14}?(?:永久)?(?:提升|提高|增加)(\d+)\s*点/g;
      let mm;
      while ((mm = maxRe.exec(t))) {
        if (maxSeen[mm[0]]) continue;
        maxSeen[mm[0]] = true;
        const both = /生命值和/.test(mm[0]);
        const n = parseInt(mm[1] || mm[2], 10);
        gain('numeric', both ? '生命/精神上限各 +' + n : '生命/精神上限 +' + n, n * (both ? 1 : 0.5));
      }

      let heal = 0, healUp = 0;
      (t.match(/额外恢复(?:量)?[^。；\n]{0,8}?(\d+)\s*点/g) || []).forEach(function (s) {
        const n = parseInt(s.replace(/[^\d]/g, ''), 10);
        if (n > heal && n < 999) heal = n;
      });
      (t.match(/提升至\s*(\d+)\s*点生命值和\/或精神值/g) || []).forEach(function (s) {
        const n = parseInt(s.replace(/[^\d]/g, ''), 10);
        if (n > healUp && n < 999) healUp = n;
      });
      let healDmg = heal;
      if (healUp) healDmg = heal ? heal + (healUp - heal) * 0.5 : healUp;
      if (healDmg) gain('numeric', '额外恢复 ' + (healUp ? heal + '→' + healUp : healDmg), healDmg * 0.4);
      if (/恢复(?:等同于|相当于)[^。；\n]{0,16}/.test(t)) gain('numeric', '恢复等同于资源/等级', 2.5);

      if (/骰子等级提升一级|视作d20/.test(t)) gain('numeric', '骰子等级提升 / 视作 d20', 2.5);
      if (/多重攻击/.test(t)) gain('numeric', '多重攻击', 3);
      if (/不会失去本轮的行动回合|行动改为让它执行一次行动|额外一次行动/.test(t)) gain('numeric', '行动经济', 2.5);
      if (/自动成功/.test(t)) gain('numeric', '自动成功', 2);
      const tRoll = t.replace(/无法重掷|不能重掷|不可重掷/g, '');
      if (/重掷/.test(tRoll)) gain('numeric', '重掷', 1.5);
      if (/忽略(?:该|此|这次)?(?:点)?(?:物资)?(?:的)?消耗/.test(t)) gain('numeric', '忽略消耗', 3);
      if (/改为消耗\s*\d+\s*点物语点|代替(?:该|这次|本次)?消耗|颠覆点来代替/.test(t)) gain('numeric', '以点数代替消耗', 2.5);
      if (/点数相同[^。；\n]{0,14}?(?:大成功|对抗检定)/.test(t)) gain('numeric', '平手大成功', 2);
      if (/参与[^。；\n]{0,14}?冲突场景[^。；\n]{0,16}?获得\s*\d*\s*点物语点|自动获得\s*\d*\s*点物语点/.test(t)) gain('numeric', '参与冲突获得物语点', 2);
      if (/自动变为大失败[^。；\n]{0,20}?获得\s*\d+\s*点物语点/.test(t)) gain('numeric', '主动大失败换物语点', 2.5);
      const spText = t.replace(/(?:可以)?令你获得\s*\d+\s*点物语点/g, '').replace(/消耗\s*\d+\s*点物语点/g, '');
      let sp = 0;
      (spText.match(/获得\s*(\d+)\s*点物语点/g) || []).forEach(function (s) { sp += parseInt(s.replace(/[^\d]/g, ''), 10); });
      if (sp) gain('numeric', '获得物语点', Math.min(sp, 8) * 0.3);
      if (/当前生命值永远不会低于\s*1\s*点/.test(t)) gain('numeric', '锁血', 3);
      if (/初始资金[^。；\n]{0,12}?(?:增加|提升)\s*(\d+)\s*金币/.test(t)) gain('numeric', '初始资金 +1000', 2);

      const imm = count(tDef, /免疫/g);
      if (imm) gain('defense', '免疫 ×' + Math.min(imm, 3), Math.min(imm, 3) * 2);
      const res = (tDef.match(/抵抗|抗性|吸收|吸收相性/g) || []).length;
      if (res) gain('defense', '抵抗/吸收 ×' + Math.min(res, 3), Math.min(res, 3) * 1.5);
      if (/无需[^。；\n]{0,16}?(?:呼吸|饮水|进食|睡眠)/.test(t)) gain('defense', '无需呼吸/饮水/进食', 1);
      if (/不(?:被)?视为活物/.test(t)) gain('defense', '不视为活物', 1.2);
      if (/飞行/.test(t)) gain('defense', '飞行', 2.5);
      if (/无法成为近战攻击的目标|无法被攻击/.test(t)) gain('defense', '无法被近战攻击', 2);
      if (/无视(?:抵抗|免疫)/.test(t)) gain('defense', '无视抗性/免疫', 2);
      if (/第二形态|最终形态|变身/.test(t)) gain('defense', '变身/形态', 3);

      if (/(?:法术列表|NPC\s*法术|习得[^。；\n]{0,8}?法术|学会[^。；\n]{0,8}?法术|获得[^。；\n]{0,8}?法术|施放[^。；\n]{0,6}?法术|一个法术|一项法术|两个法术)/.test(t)) {
        gain('utility', '法术', /两个法术|NPC\s*法术/.test(t) ? 3.5 : 2.5);
      }
      if (/(?:启动[^。；\n]{0,8}?仪式|仪式系|仪式列表|学会[^。；\n]{0,6}?仪式)/.test(t)) gain('utility', '仪式', 2.5);
      if (/(?:获得|拥有|得到|携带|偷得|你有一[辆件])[^。；\n]{0,22}?(?:物品|道具|武器|载具|交通工具|飞船|神器|装备)|创造[^。；\n]{0,20}?武器|创建[^。；\n]{0,20}?(?:核心|武器|物品|装备)|一件[^。；\n]{0,10}?神器/.test(t)) {
        let pts = 2.5;
        const price = t.match(/(?:价值|价格)[^。；\n]{0,10}?(\d{2,5})\s*金币/) || t.match(/(\d{2,5})\s*金币(?:或以下|或更少|以内)/);
        if (price) pts += Math.min(2, parseInt(price[1], 10) / 600);
        if (/飞空艇|飞船|载具|交通工具/.test(t)) pts += 0.5;
        if (/武装|用于载具战斗/.test(t)) pts += 1.5;
        gain('utility', '物品 / 载具 / 神器', pts);
      }
      if (/向(?:游戏主持人|GM)[^。；\n]{0,14}?(?:提出|问)|如实回答/.test(t)) gain('utility', '向 GM 提问 / 如实回答', /10\s*个问题/.test(t) ? 3.5 : 2.5);
      if (/关键线索/.test(t)) gain('utility', '关键线索', 1.5);
      if (/羁绊/.test(t)) gain('utility', '羁绊', 1.5);
      if (/伪装/.test(t)) gain('utility', '伪装', 2.5);
      if (/营地活动/.test(t)) gain('utility', '营地活动', 2);
      if (/工程|制作|发明/.test(t)) gain('utility', '工程 / 制作', 1.5);
      if (/心灵感应/.test(t)) gain('utility', '心灵感应', 1.5);
      if (/宿主|共生/.test(t)) gain('utility', '共生 / 宿主', 2);
      if (/眷属/.test(t)) gain('utility', '眷属伙伴', 4);
      if (/联络人|了解到当地人/.test(t)) gain('utility', '建立联络人/情报', 2.5);
      if (/言语交流|与[^。；\n]{0,10}(?:野兽|植物|元素)[^。；\n]{0,8}?交流/.test(t)) gain('utility', '与野兽/植物交流', 1.5);

      if (/英雄技能/.test(t)) gain('ending', '英雄技能', 4);
      if (/恢复所有生命值和精神值/.test(t)) gain('ending', '全恢复', 3);
      if (/羁绊[^。；\n]{0,16}?强度[^。；\n]{0,14}?高(?:出)?\s*1\s*点/.test(t)) gain('ending', '羁绊强度 +1', 2);
      if (/解除所有异常状态|解除所选(?:的)?异常状态|移除所有异常状态/.test(t)) gain('ending', '解除异常状态', 1);

      let sum = b.numeric + b.defense + b.utility + b.ending;
      if (/选择一项|选择以下|从以下选项|以下选项|从下列选项|从下列/.test(t)) {
        const disc = sum * 0.1;
        b.numeric -= disc;
        hits.push({ cat: 'adjust', label: '多选项折扣', pts: -Math.round(disc * 10) / 10 });
      }

      const once = count(t, /每场游戏限一次|每章节限一次|每场景限一次/g);
      if (once) neg('限次 ×' + Math.min(once, 2), Math.min(once, 2) * 1.5);
      const sceneOnce = count(t, /每(?:个)?冲突场景限一次/g);
      if (sceneOnce) neg('每冲突场景限一次', Math.min(sceneOnce, 2) * 1);
      if (/每场游戏[^。；\n]{0,16}?结束/.test(t)) neg('每场游戏结束结算', 1);
      if (/游戏主持人[^。；\n]{0,10}?令你获得/.test(t)) neg('GM 可令你获得物语点（麻烦）', 1.2);
      if (/秘密弱点/.test(t)) neg('秘密弱点', 2);
      if (/(?:具有|拥有|获得)[^。；\n]{0,8}?弱点|弱点相性/.test(t)) neg('弱点/易伤', 2);
      if (/只能在[^。；\n]{0,10}?主题|主题(?:是|为)[^。；\n]{0,10}?时选择此奇能|主题[^。；\n]{0,10}?为[^。；\n]{0,10}?选择此奇能/.test(t)) neg('主题限制', 2);
      if (/无法(?:再)?(?:更改|改变|改|更)主题|主题[^。；\n]{0,8}?无法改变/.test(t)) neg('主题锁定', 1.5);
      if (/无法装备任何物品/.test(t)) neg('无法装备普通物品', 1.5);
      if (/无法获得[^。；\n]{0,12}?职业|无法获得[^。；\n]{0,12}?技能/.test(t)) neg('互斥职业/技能', 1);
      if (/检定(?:中)?失败[^。；\n]{0,40}?(?:大失败|点数视为\s*1|掷出1)|自动视为两枚骰子均掷出1/.test(t)) neg('失败触发大失败', 2.5);
      if (/选择牺牲|必须牺牲|必须放弃抵抗|能够牺牲自己[^。；\n]{0,10}?你必须|因放弃抵抗而(?:遗失|遭窃|被盗|损毁)|牺牲自己[^。；\n]{0,8}?(?:解体|摧毁)/.test(t)) neg('牺牲/放弃抵抗风险', 1.5);
      if (/成为(?:一个)?(?:终极|次要或主要)反派|创建一个新的玩家角色/.test(t)) neg('角色退场（新角色）', 4);
      if (/失去(?:这|此|该)?(?:项|个)?奇能/.test(t)) neg('失去奇能', 2);
      if (/无法[^。；\n]{0,12}?(?:五感|感知外部|物理互动)/.test(t)) neg('无法正常感知/互动', 1.5);
      if (/不能用于战斗|不适合用于战斗/.test(t)) neg('不能用于战斗', 1);
      if (/消耗\s*\d+\s*点物语点[^。；\n]{0,3}?(?:来|以)/.test(t)) neg('需消耗物语点使用', 1.2);

      const dims = {
        numeric: Math.round(b.numeric * 10) / 10, defense: Math.round(b.defense * 10) / 10,
        utility: Math.round(b.utility * 10) / 10, ending: Math.round(b.ending * 10) / 10
      };
      const benefit = Math.round((dims.numeric + dims.defense + dims.utility + dims.ending) * 10) / 10;
      const costR = Math.round(cost * 10) / 10;
      const net = Math.round((benefit - costR) * 10) / 10;
      return { net: net, benefit: benefit, cost: costR, dims: dims, hits: hits };
    }

    function quirkPanelForDraft(raw) {
      const d = normalizeQuirkDraft(raw);
      return quirkPanel([d.concept, d.questions, d.mechanic, d.cost, d.ending].join('\n'));
    }

    function quirkSamplePanels() {
      return quirkList.map(function (q) {
        const p = quirkPanel(q.content);
        return { name: q.name, source: q.source, net: p.net, benefit: p.benefit, cost: p.cost, dims: p.dims };
      });
    }

    function quirkPanelDist() {
      const v = quirkSamplePanels().map(function (r) { return r.net; }).sort(function (a, b) { return a - b; });
      function p(q) { return v.length ? v[Math.floor((v.length - 1) * q / 100)] : 0; }
      return { min: v[0] || 0, p25: p(25), p50: p(50), p75: p(75), p90: p(90), max: v[v.length - 1] || 0 };
    }

    function quirkPanelVerdict(net) {
      const d = quirkPanelDist();
      if (net >= d.p90) return { band: 'high', label: '超过官方 P90', note: '强于九成官方样本。如果团队都同意，可以更强，但要写清代价与限制。' };
      if (net >= d.p75) return { band: 'above', label: '偏强（P75–P90）', note: '比多数官方样本强一些；先检查代价与限制是否写得够实在。' };
      if (net <= d.p25) return { band: 'low', label: '偏保守（≤P25）', note: '比多数官方样本弱一些；不是错误，需要的话可以加一点存在感。' };
      return { band: 'mid', label: '官方中段（P25–P75）', note: '与大半官方样本处于同一量级。' };
    }

    const api = {
      data: data,
      ATTRS: ATTRS, ATTR_KEYS: ATTR_KEYS, DIE_STEPS: DIE_STEPS,
      STATUS_DEFS: STATUS_DEFS, STATUS_BY_ID: STATUS_BY_ID, STATUS_ORDER: STATUS_ORDER,
      BOND_PAIRS: BOND_PAIRS, BOND_ALL: BOND_ALL,
      ARCANA_MAX: ARCANA_MAX, INVENTIONS_MAX: INVENTIONS_MAX,
      INVENTION_POWERS: INVENTION_POWERS, INVENTION_SCOPES: INVENTION_SCOPES, INVENTION_DURABILITIES: INVENTION_DURABILITIES,
      THEMES: THEMES, OPPORTUNITIES: OPPORTUNITIES, ROLE_INFO: ROLE_INFO,
      QUICK_RULES: QUICK_RULES,
      classList: classList, spellList: spellList, arcanaList: arcanaList,
      heroSkillList: heroSkillList, quirkList: quirkList, equipmentList: equipmentList,
      bestiaryList: bestiaryList,
      classByName: classByName, spellByName: spellByName, arcanaByName: arcanaByName,
      heroSkillByName: heroSkillByName, quirkByName: quirkByName,
      equipmentByName: equipmentByName, mobByName: mobByName,
      weaponByName: weaponByName, armorByName: armorByName, shieldByName: shieldByName,
      accessoryByName: accessoryByName,
      resourceList: resourceList, resourceKinds: resourceKinds, resourceByName: resourceByName,
      RESOURCE_LISTS: RESOURCE_LISTS, FOOD_INGREDIENT_LABELS: FOOD_INGREDIENT_LABELS,
      normalizeResources: normalizeResources,
      GADGET_TYPES: GADGET_TYPES, GADGET_TIER_LABELS: GADGET_TIER_LABELS,
      normalizeGadgets: normalizeGadgets, gadgetPicks: gadgetPicks, gadgetList: gadgetList,
      gadgetMismatchText: gadgetMismatchText,
      traitCatalogs: traitCatalogs, traitParamOptions: traitParamOptions,
      designItem: designItem, resolveTrait: resolveTrait,
      normalizeCustomItem: normalizeCustomItem, resolveGearItem: resolveGearItem,
      collectItemFx: collectItemFx,
      DESIGN_DAMAGE_TYPES: DESIGN_DAMAGE_TYPES, DESIGN_ATTRS: DESIGN_ATTRS,
      DESIGN_STATUS_OPTIONS: DESIGN_STATUS_OPTIONS, DESIGN_STATUS_PLUS_OPTIONS: DESIGN_STATUS_PLUS_OPTIONS,
      DESIGN_SPECIES: DESIGN_SPECIES,
      exportHero: exportHero, importHero: importHero, HERO_FILE_FORMAT: HERO_FILE_FORMAT,
      TEMPLATES: TEMPLATES, PRESET_ENCOUNTERS: PRESET_ENCOUNTERS,

      uid: uid, clone: clone, clamp: clamp, toInt: toInt,
      normalizeStatusId: normalizeStatusId, normalizeStatuses: normalizeStatuses,
      statusName: statusName, dlLabel: dlLabel, damageTypeLabel: damageTypeLabel,
      rollDie: rollDie, rollCheck: rollCheck,
      effectiveAttrs: effectiveAttrs, effectiveDie: effectiveDie,
      addStatus: addStatus, removeStatus: removeStatus,
      normalizeHero: normalizeHero, deriveHero: deriveHero, deriveHeroWithStatuses: deriveHeroWithStatuses,
      normalizeArcana: normalizeArcana, normalizeInventions: normalizeInventions,
      normalizeInventionBuild: normalizeInventionBuild, inventionBuildCost: inventionBuildCost,
      normalizeInventionLedger: normalizeInventionLedger, inventionDailyProgress: inventionDailyProgress,
      heroAttackProfiles: heroAttackProfiles, foeAttackProfiles: foeAttackProfiles,
      heroWarnings: heroWarnings, teamInitiative: teamInitiative,
      classLevel: classLevel,
      classHeroSkills: classHeroSkills,
      createHeroFromTemplate: createHeroFromTemplate,
      createHeroUnit: createHeroUnit, createFoeUnit: createFoeUnit,
      unitAttrs: unitAttrs, unitDefense: unitDefense,
      startCombat: startCombat, endTurn: endTurn,
      resolveAttack: resolveAttack, commitAttack: commitAttack, knockOutUnit: knockOutUnit,
      addCombatLog: addCombatLog, syncCombatToHeroes: syncCombatToHeroes,
      adjustHeroResource: adjustHeroResource,
      normalizeCampaign: normalizeCampaign, normalizeState: normalizeState,
      CUSTOM_MOB_SOURCE: CUSTOM_MOB_SOURCE, MOB_STATUS_NAMES: MOB_STATUS_NAMES,
      MOB_ARCHETYPES: MOB_ARCHETYPES, NPC_ARCHETYPES: NPC_ARCHETYPES, NPC_SPECIES: NPC_SPECIES,
      NPC_DESIGN_FIELDS: NPC_DESIGN_FIELDS,
      normalizeCustomMob: normalizeCustomMob, normalizeNpcDesign: normalizeNpcDesign,
      mobReference: mobReference, mobTraitsFor: mobTraitsFor, mobDesignWarnings: mobDesignWarnings,
      rollMobDraft: rollMobDraft, rollNpcDraft: rollNpcDraft,
      blankMobDraft: blankMobDraft, blankMobAttack: blankMobAttack, blankNpcDraft: blankNpcDraft,
      mobDraftFromMob: mobDraftFromMob, npcDesignSummary: npcDesignSummary,
      QUIRK_DESIGN_FIELDS: QUIRK_DESIGN_FIELDS,
      blankQuirkDraft: blankQuirkDraft, normalizeQuirkDraft: normalizeQuirkDraft,
      quirkDraftQuestions: quirkDraftQuestions, quirkDraftText: quirkDraftText, quirkDraftBody: quirkDraftBody,
      CUSTOM_QUIRK_SOURCE: CUSTOM_QUIRK_SOURCE, CUSTOM_QUIRKS_MAX: CUSTOM_QUIRKS_MAX,
      normalizeCustomQuirk: normalizeCustomQuirk, normalizeCustomQuirks: normalizeCustomQuirks,
      customQuirkEntry: customQuirkEntry,
      quirkDraftWarnings: quirkDraftWarnings, quirkSampleStats: quirkSampleStats,
      quirkPanel: quirkPanel, quirkPanelForDraft: quirkPanelForDraft,
      quirkSamplePanels: quirkSamplePanels, quirkPanelDist: quirkPanelDist,
      quirkPanelVerdict: quirkPanelVerdict,
      pushHistory: pushHistory, initialState: initialState
    };
    return api;
  }

  return { buildFU: buildFU };
});
