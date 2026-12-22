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
      return out;
    }

    /* --------------------------- normalized hero ------------------------ */
    function normalizeHero(raw) {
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
      norm.spells = uniqValid(r.spells, spellByName);
      norm.heroicSkills = uniqValid(r.heroicSkills, heroSkillByName);
      norm.quirks = uniqValid(r.quirks, quirkByName);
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
        c.npcs.push({
          id: str(x.id) || uid('npc'),
          name: str(x.name).trim() || '未命名 NPC',
          role: str(x.role),
          note: str(x.note),
          visible: x.visible !== false
        });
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
        history: []
      };
      const seenHeroes = new Set();
      (Array.isArray(r.heroes) ? r.heroes : []).forEach(function (h) {
        const hero = normalizeHero(h);
        if (seenHeroes.has(hero.id)) hero.id = uid('hero');
        seenHeroes.add(hero.id);
        state.heroes.push(hero);
      });
      const seenLibrary = new Set();
      (Array.isArray(r.heroLibrary) ? r.heroLibrary : []).slice(0, 200).forEach(function (h) {
        const hero = normalizeHero(h);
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
      return state;
    }

    /* --------------------------- hero import/export --------------------- */
    const HERO_FILE_FORMAT = 'fu-adventure-toolbox-hero';

    function exportHero(hero) {
      return {
        app: '最终物语 · 冒险工具箱',
        format: HERO_FILE_FORMAT,
        version: 1,
        exportedAt: new Date().toISOString(),
        hero: normalizeHero(hero)
      };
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
      if (dataIn.format === HERO_FILE_FORMAT) src = dataIn.hero;
      if (!src || typeof src !== 'object' || Array.isArray(src)) return { ok: false, error: '文件里没有找到角色数据。' };
      if (!src.name && !Array.isArray(src.classes) && !src.attrs) return { ok: false, error: '这个文件看起来不是角色存档。' };
      const hero = normalizeHero(src);
      if (o.keepId !== true) hero.id = uid('hero');
      return { ok: true, hero: hero };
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
        history: []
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
      pushHistory: pushHistory, initialState: initialState
    };
    return api;
  }

  return { buildFU: buildFU };
});
