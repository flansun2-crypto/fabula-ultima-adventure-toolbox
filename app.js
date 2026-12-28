/*!
 * 最终物语 · 冒险工具箱 — 界面与交互
 * 纯前端、无依赖。数据模型与规则计算全部在 core.js；本文件只负责排版、存取与交互。
 */
(function () {
  'use strict';

  var FU = window.buildFU(window.FU_DATA);
  var D = window.FU_DATA;
  var STORAGE_KEY = 'fu-adventure-toolbox-v1';
  var META_KEY = STORAGE_KEY + ':meta';
  var state = null;
  var ui = null;
  var GM_CONSOLE = (function () {
    try { return !!new URLSearchParams(window.location.search).get('gm'); } catch (err) { return false; }
  })();

  var NAV_ITEMS = [
    { id: 'dashboard', label: '冒险总览', icon: 'compass' },
    { id: 'heroes', label: '英雄名册', icon: 'users' },
    { id: 'dice', label: '掷骰检定', icon: 'dice' },
    { id: 'combat', label: '冲突指挥', icon: 'swords' },
    { id: 'design', label: '设计工坊', icon: 'sparkles' },
    { id: 'tavern', label: '冒险酒馆', icon: 'tavern', gmOnly: true },
    { id: 'campaign', label: 'GM 战役桌', icon: 'map' },
    { id: 'compendium', label: '资料库', icon: 'book' },
    { id: 'data', label: '数据与存档', icon: 'database' }
  ];

  function navItems() {
    return NAV_ITEMS.filter(function (item) { return !item.gmOnly || GM_CONSOLE; });
  }

  /* ------------------------------ tiny helpers ----------------------------- */

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch];
    });
  }
  function trimSlash(value) { return String(value == null ? '' : value).trim(); }
  function clip(text, max) {
    var s = String(text == null ? '' : text);
    if (!max || s.length <= max) return s;
    return s.slice(0, max).replace(/\s+\S*$/, '') + '…';
  }
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  function timeHM(ts) { var d = new Date(ts); return pad2(d.getHours()) + ':' + pad2(d.getMinutes()); }
  function timeFull(ts) {
    var d = new Date(ts);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  function todayISO() {
    var d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function hashStr(text) {
    var h = 0;
    for (var i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) >>> 0;
    return h;
  }
  function signed(n) { return (n > 0 ? '+' : '') + n; }
  function percent(value, max) {
    if (!max || max <= 0) return 0;
    return Math.max(0, Math.min(100, Math.round(value / max * 100)));
  }

  function readSavedState() {
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return { state: FU.initialState(), savedAt: 0, error: false };
      var parsed = JSON.parse(raw);
      var savedAt = 0;
      try {
        var meta = JSON.parse(window.localStorage.getItem(META_KEY) || 'null');
        if (meta && meta.savedAt) savedAt = Number(meta.savedAt) || 0;
      } catch (e) { /* 元数据缺失时忽略 */ }
      return { state: FU.normalizeState(parsed), savedAt: savedAt, error: false };
    } catch (err) {
      return { state: FU.initialState(), savedAt: 0, error: true };
    }
  }

  function makeUI() {
    return {
      page: 'dashboard',
      selectedHeroId: state.heroes[0] ? state.heroes[0].id : null,
      modal: null,
      confirm: null,
      editor: null,
      dice: makeDiceState(),
      combatSetup: null,
      design: makeDesignState(),
    compendium: { tab: 'classes', search: '', school: 'all', kind: 'hero', species: 'all', gearKind: 'all', resourceClass: 'all', classSource: 'all', limit: 24 },
      lastSaved: 0,
      storageBroken: false,
      lastRenderedModal: null
    };
  }

  function makeDiceState() {
    var first = state && state.heroes && state.heroes[0] ? state.heroes[0] : null;
    var firstProfiles = first ? FU.heroAttackProfiles(first) : [];
    return {
      heroId: first ? first.id : '',
      mode: 'hero',
      npcName: '',
      attrA: 'dex',
      attrB: 'ins',
      manualA: 8,
      manualB: 8,
      mod: 0,
      dl: 10,
      customDl: '',
      free: false,
      result: null,
      fresh: false,
      rollToken: 0,
      fpAwarded: false,
      attack: { heroId: first ? first.id : '', profileId: firstProfiles[0] ? firstProfiles[0].id : '', defense: 10, mod: 0, affinity: 'normal', guard: false },
      attackResult: null,
      attackFresh: false
    };
  }

  function saveLabel() {
    if (ui.storageBroken) return '仅保存在本次会话';
    if (ui.lastSaved) return '已保存 · ' + timeHM(ui.lastSaved);
    return '自动保存已开启';
  }

  function updateSaveIndicator() {
    var el = $('#save-state');
    if (el) el.textContent = saveLabel();
  }

  function persist() {
    ui.lastSaved = Date.now();
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      window.localStorage.setItem(META_KEY, JSON.stringify({ savedAt: ui.lastSaved }));
      ui.storageBroken = false;
    } catch (err) {
      ui.storageBroken = true;
    }
    updateSaveIndicator();
    try {
      window.dispatchEvent(new CustomEvent('fu:persist'));
    } catch (err) { /* 旧浏览器没有 CustomEvent 时静默忽略 */ }
  }

  /* -------------------------------- icons ---------------------------------- */

  var ICONS = {
    compass: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5 5-2Z"/>',
    users: '<path d="M16 20v-1.5a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4V20"/><circle cx="9" cy="7" r="3.2"/><path d="M22 20v-1.5a4 4 0 0 0-3-3.8"/><path d="M16.5 4.2a3.2 3.2 0 0 1 0 5.6"/>',
    dice: '<rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="8.4" cy="8.4" r=".9" fill="currentColor" stroke="none"/><circle cx="15.6" cy="8.4" r=".9" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r=".9" fill="currentColor" stroke="none"/><circle cx="8.4" cy="15.6" r=".9" fill="currentColor" stroke="none"/><circle cx="15.6" cy="15.6" r=".9" fill="currentColor" stroke="none"/>',
    swords: '<path d="M14.5 4.5 19.5 3l-1.5 5L7 19l-3-3L14.5 4.5Z"/><path d="m5 15 4 4"/><path d="m4.5 19.5-1.5 1.5"/><path d="M9.5 4.5 4.5 3 6 8l11 11 3-3L9.5 4.5Z"/><path d="m19 15-4 4"/><path d="m19.5 19.5 1.5 1.5"/>',
    map: '<path d="m9 4-6 2.5v13L9 17l6 2.5 6-2.5v-13L15 6.5 9 4Z"/><path d="M9 4v13"/><path d="M15 6.5v13"/>',
    book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15.5H6.5A2.5 2.5 0 0 0 4 21V5.5Z"/><path d="M4 18.5A2.5 2.5 0 0 1 6.5 16H20"/>',
    database: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v7c0 1.7 3.6 3 8 3s8-1.3 8-3V5"/><path d="M4 12v7c0 1.7 3.6 3 8 3s8-1.3 8-3v-7"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/>',
    copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>',
    trash: '<path d="M4 7h16"/><path d="M9 7V4.5h6V7"/><path d="m6 7 1 13h10l1-13"/><path d="M10 11v5M14 11v5"/>',
    shield: '<path d="M12 3 5 6v5c0 4.4 3 7.7 7 10 4-2.3 7-5.6 7-10V6l-7-3Z"/>',
    sparkles: '<path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z"/><path d="m19 16 .8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16Z"/>',
    heart: '<path d="M12 20.5s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.3a4.3 4.3 0 0 1 7.5 3c0 5.6-7.5 10.2-7.5 10.2Z"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.2 2"/>',
    scroll: '<path d="M6 4h11a2 2 0 0 1 2 2v12a2 2 0 0 0 2 2H8a2 2 0 0 1-2-2V4Z"/><path d="M6 4a2 2 0 0 0-2 2v1h2"/><path d="M9 8h6M9 12h6M9 16h4"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    download: '<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/>',
    upload: '<path d="M12 17V5"/><path d="m7 10 5-5 5 5"/><path d="M5 21h14"/>',
    rotate: '<path d="M20 11a8 8 0 1 0-2.3 6.2"/><path d="M20 4v7h-7"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
    chevron: '<path d="m9 5 7 7-7 7"/>',
    arrow: '<path d="M4 12h16"/><path d="m14 6 6 6-6 6"/>',
    x: '<path d="m6 6 12 12M18 6 6 18"/>',
    star: '<path d="m12 3 2.7 5.6 6.3.9-4.6 4.3 1.1 6.2L12 17l-5.5 3 1.1-6.2L3 9.5l6.3-.9L12 3Z"/>',
    flame: '<path d="M12 22c4 0 7-2.8 7-7 0-3-1.8-5.2-3.6-6.8C13.9 6.7 13.5 4 13.5 2c-2.8 2.2-5 4.7-5 8.2 0 1.2.3 2.2.8 3.1-1-.5-1.7-1.3-2.3-2.3C6.2 12.3 5 14 5 15c0 4.2 3 7 7 7Z"/>',
    swords2: '<path d="m5 4 6 6-2 2-6-6V4h2Z"/><path d="m19 4-6 6 2 2 6-6V4h-2Z"/><path d="m7 14 3 3"/><path d="m17 14-3 3"/><path d="m8 18 2-2-3-3-2 2 3 3Z"/><path d="m16 18-2-2 3-3 2 2-3 3Z"/>'
  };
  ICONS.wrench = '<path d="M14.7 6.3a4 4 0 0 0-5.3 5.3L4 17l3 3 5.4-5.4a4 4 0 0 0 5.3-5.3l-2.5 2.5-2.8-.4-.4-2.8 2.5-2.5Z"/>';
  ICONS.bookmark = '<path d="M6 4h12v17l-6-4-6 4V4Z"/>';
  ICONS.check = '<path d="m5 12 4.5 4.5L19 7"/>';
  ICONS.alert = '<path d="M12 3 2.8 20h18.4L12 3Z"/><path d="M12 9v5"/><circle cx="12" cy="17" r=".9" fill="currentColor" stroke="none"/>';
  ICONS.info = '<circle cx="12" cy="12" r="9"/><path d="M12 11v6"/><circle cx="12" cy="7.5" r=".9" fill="currentColor" stroke="none"/>';
  ICONS.target = '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>';
  ICONS.eye = '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/>';
  ICONS.eyeOff = '<path d="m3 3 18 18"/><path d="M10.6 5.7c.5-.1 1-.2 1.4-.2 6 0 9.5 6.5 9.5 6.5a17.7 17.7 0 0 1-3.2 4.2"/><path d="M6.2 6.9A17.7 17.7 0 0 0 2.5 12s3.5 6.5 9.5 6.5c1.1 0 2.1-.2 3-.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>';
  ICONS.printer = '<path d="M7 8V3h10v5"/><rect x="4" y="8" width="16" height="9" rx="2"/><path d="M7 14h10v7H7z"/>';
  ICONS.tavern = '<path d="M4 20h16"/><path d="M5 20V9h14v11"/><path d="M3 9h18l-2-4H5L3 9Z"/><path d="M9 20v-5h6v5"/><path d="M8 5V3M12 5V3M16 5V3"/>';

  function icon(name, cls) {
    return '<svg class="icon' + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[name] || ICONS.sparkles) + '</svg>';
  }

  /* ------------------------------- presenters ------------------------------ */

  var SIGIL_VARIANTS = ['', 'warm', 'cool', 'plum', 'rose', 'moss', 'dark'];
  function sigil(name, extra) {
    var raw = String(name || '✦').trim();
    var variant = SIGIL_VARIANTS[hashStr(raw) % SIGIL_VARIANTS.length];
    var first = Array.from(raw)[0] || '✦';
    return '<span class="sigil' + (variant ? ' sigil-' + variant : '') + (extra ? ' ' + extra : '') + '">' + esc(first.toUpperCase()) + '</span>';
  }

  function chip(text, kind, extra) {
    return '<span class="chip' + (kind ? ' chip-' + kind : '') + (extra ? ' ' + extra : '') + '">' + text + '</span>';
  }
  function tag(text, kind) {
    return '<span class="tag' + (kind ? ' tag-' + kind : '') + '">' + text + '</span>';
  }
  function fixedShort(fixed) {
    var out = [];
    if (fixed.hp) out.push('HP +' + fixed.hp);
    if (fixed.mp) out.push('MP +' + fixed.mp);
    if (fixed.ip) out.push('IP +' + fixed.ip);
    return out;
  }
  function classLevel(entry) {
    return Object.keys(entry.ranks || {}).reduce(function (sum, key) { return sum + (Number(entry.ranks[key]) || 0); }, 0);
  }
  function classSummary(entry) {
    return entry.name + ' ' + classLevel(entry);
  }
  function classesLine(hero) {
    var cls = (hero.classes || []).map(classSummary);
    return cls.length ? cls.join(' · ') : '尚未选择职业';
  }
  function bondStrength(bond) { return (bond && bond.emotions ? bond.emotions.length : 0); }
  function statusChips(ids) {
    if (!ids || !ids.length) return '<span class="chip chip-muted">无异常状态</span>';
    return ids.map(function (id) { return '<span class="chip chip-wine">' + esc(FU.statusName(id)) + '</span>'; }).join('');
  }
  function hpBar(current, max, extraClass) {
    var low = current <= Math.floor(max / 2);
    return '<div class="bar bar-hp' + (low ? ' low' : '') + (extraClass ? ' ' + extraClass : '') + '"><div class="bar-fill" style="width:' + percent(current, max) + '%"></div></div>';
  }
  function mpBar(current, max, extraClass) {
    return '<div class="bar bar-mp' + (extraClass ? ' ' + extraClass : '') + '"><div class="bar-fill" style="width:' + percent(current, max) + '%"></div></div>';
  }

  function pageHead(eyebrow, title, lead, actions) {
    return '<header class="page-head"><div class="page-head-copy"><div class="eyebrow">' + esc(eyebrow) + '</div><h1 class="page-title">' + title + '</h1><p class="page-lead">' + lead + '</p></div>' +
      (actions ? '<div class="head-actions">' + actions + '</div>' : '') + '</header>';
  }

  /* -------------------------------- domain --------------------------------- */

  function heroById(id) { return state.heroes.filter(function (h) { return h.id === id; })[0] || null; }
  function activeCampaign() {
    return state.campaigns.filter(function (c) { return c.id === state.activeCampaignId; })[0] || state.campaigns[0] || null;
  }
  function campaignById(id) { return state.campaigns.filter(function (c) { return c.id === id; })[0] || null; }
  function currentHero() {
    var hero = heroById(ui.selectedHeroId);
    if (!hero && state.heroes.length) {
      hero = state.heroes[0];
      ui.selectedHeroId = hero.id;
    }
    return hero || null;
  }
  function ensureSelectedHero() {
    if (!heroById(ui.selectedHeroId)) ui.selectedHeroId = state.heroes[0] ? state.heroes[0].id : null;
  }
  function heroInCombat(heroId) {
    return !!(state.combat && state.combat.units.some(function (u) { return u.kind === 'hero' && u.refId === heroId; }));
  }
  function mobById(id) {
    var custom = (state.customMobs || []).filter(function (m) { return m.id === id; })[0];
    if (custom) return custom;
    return D.bestiary.filter(function (m) { return m.id === id; })[0] || null;
  }

  /* ------------------------------- navigation ------------------------------ */

  function renderSidebar() {
    var root = $('#sidebar');
    if (!root) return;
    var camp = activeCampaign();
    var nav = navItems().map(function (item) {
      var badge = '';
      if (item.id === 'heroes' && state.heroes.length) badge = '<span class="nav-badge">' + state.heroes.length + '</span>';
      if (item.id === 'combat' && state.combat && !state.combat.result) badge = '<span class="nav-badge live">!</span>';
      if (item.id === 'tavern') {
        var unread = (window.FU_ROOM_TAVERN && typeof window.FU_ROOM_TAVERN.unread === 'function') ? window.FU_ROOM_TAVERN.unread() : 0;
        badge = '<span class="nav-badge live" data-tavern-badge' + (unread ? '' : ' hidden') + '>' + (unread > 99 ? '99+' : unread) + '</span>';
      }
      return '<button class="nav-item' + (ui.page === item.id ? ' active' : '') + '" data-action="navigate" data-page="' + item.id + '" type="button" aria-label="' + esc(item.label) + '" title="' + esc(item.label) + '"' + (ui.page === item.id ? ' aria-current="page"' : '') + '>' +
        '<span class="nav-icon">' + icon(item.icon) + '</span><span class="nav-text">' + item.label + '</span>' + badge + '</button>';
    }).join('');

    root.innerHTML =
      '<a class="brand" href="#" data-action="navigate" data-page="dashboard" aria-label="回到冒险总览">' +
        '<span class="brand-sigil">' + icon('sparkles') + '</span>' +
        '<span class="brand-copy"><span class="brand-sub">FABULA ULTIMA</span><span class="brand-name">最终物语</span><span class="brand-tag">玩家与 GM 的冒险工具箱</span></span>' +
      '</a>' +
      '<nav class="nav" aria-label="主导航"><div class="nav-label">冒险手册</div>' + nav + '</nav>' +
      '<div class="sidebar-foot">' +
        '<button class="campaign-pill" type="button" data-action="navigate" data-page="campaign" title="打开战役桌">' + icon('map') +
          '<span class="campaign-pill-copy"><span class="campaign-pill-label">当前战役</span><span class="campaign-pill-name">' + esc(camp ? camp.name : '尚未创建战役') + '</span></span>' + icon('chevron', 'icon-sm') +
        '</button>' +
        '<div class="save-state"><span class="save-dot"></span><span id="save-state">' + esc(saveLabel()) + '</span></div>' +
        '<p class="sidebar-quote">骰子决定发生了什么，你决定它意味着什么。</p>' +
      '</div>';
  }

  function pageHTML() {
    switch (ui.page) {
      case 'heroes': return renderHeroesPage();
      case 'dice': return renderDicePage();
      case 'combat': return renderCombatPage();
      case 'design': return renderDesignPage();
      case 'tavern': return renderTavernPage();
      case 'campaign': return renderCampaignPage();
      case 'compendium': return renderCompendiumPage();
      case 'data': return renderDataPage();
      case 'dashboard':
      default: return renderDashboardPage();
    }
  }

  function renderTavernPage() {
    return pageHead(
      'ADVENTURE TAVERN',
      '冒险酒馆',
      '读牌桌上的声音，也在这里落下旁白与 NPC 的对白。玩家在牌桌的「冒险酒馆」里实时收到你的消息。',
      ''
    ) + '<div id="gm-tavern-root"></div>';
  }

  function renderPage() {
    var root = $('#page');
    if (!root) return;
    root.innerHTML = pageHTML();
    if (ui.page === 'tavern' && window.FU_ROOM_TAVERN && typeof window.FU_ROOM_TAVERN.sync === 'function') {
      window.FU_ROOM_TAVERN.sync();
    }
    if (ui.page === 'dice' && ui.dice.fresh) {
      var token = ui.dice.rollToken;
      window.setTimeout(function () {
        $$('#page .dice-stage .die.rolling').forEach(function (el) { el.classList.remove('rolling'); });
        if (ui.dice.rollToken === token) ui.dice.fresh = false;
      }, 520);
    }
  }

  function renderAll() {
    ensureSelectedHero();
    renderSidebar();
    renderPage();
    renderModals();
  }

  function gotoPage(page) {
    var ok = navItems().some(function (item) { return item.id === page; });
    if (!ok) page = 'dashboard';
    ui.page = page;
    ui.modal = null;
    ui.confirm = null;
    ui.editor = null;
    ui.lastRenderedModal = null;
    window.scrollTo(0, 0);
    renderAll();
  }

  function commit(message, tone) {
    persist();
    var y = window.scrollY;
    renderSidebar();
    renderPage();
    renderModals();
    window.scrollTo(0, y);
    if (message) toast(message, tone || 'info');
  }

  /* --------------------------------- toast --------------------------------- */

  function toast(message, tone, ms) {
    var root = $('#toast-root');
    if (!root) return;
    while (root.children.length >= 3) root.removeChild(root.firstElementChild);
    var el = document.createElement('div');
    el.className = 'toast' + (tone ? ' ' + tone : '');
    el.textContent = message;
    root.appendChild(el);
    window.setTimeout(function () {
      el.classList.add('leaving');
      window.setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 280);
    }, ms || 2800);
  }

  /* --------------------------------- modal --------------------------------- */

  function openModal(modal) {
    ui.modal = modal;
    ui.confirm = null;
    renderModals();
  }

  function closeModal() {
    ui.modal = null;
    ui.confirm = null;
    if (ui.editor) ui.editor = null;
    renderModals();
  }

  function requestCloseModal() {
    if (!ui.modal) return;
    if (ui.editor && ui.editor.dirty) {
      openConfirm({
        icon: 'edit',
        title: '放弃未保存的修改？',
        text: '这张角色卡还有改动没有写入存档，关闭后将丢失。',
        confirmLabel: '放弃修改',
        cancelLabel: '继续编辑',
        danger: true,
        onConfirm: function () {
          ui.editor = null;
          ui.modal = null;
          ui.lastRenderedModal = null;
          renderModals();
        }
      });
      return;
    }
    closeModal();
  }

  function openConfirm(config) {
    ui.confirm = {
      title: '确认操作',
      text: '',
      confirmLabel: '确认',
      cancelLabel: '取消',
      danger: false,
      icon: 'sparkles',
      onConfirm: null
    };
    Object.keys(config || {}).forEach(function (key) { if (config[key] !== undefined) ui.confirm[key] = config[key]; });
    renderModals();
  }

  function cancelConfirm() {
    ui.confirm = null;
    renderModals();
  }

  function acceptConfirm() {
    var c = ui.confirm;
    if (!c) return;
    ui.confirm = null;
    try {
      if (typeof c.onConfirm === 'function') c.onConfirm();
    } catch (err) {
      console.error(err);
      toast('操作失败：' + (err && err.message ? err.message : err), 'error');
    } finally {
      renderModals();
    }
  }

  function confirmHTML(confirm) {
    return '<div class="modal-layer confirm-layer" data-action="confirm-backdrop">' +
      '<div class="modal-panel small-panel confirm-panel" role="alertdialog" aria-modal="true">' +
        '<div class="confirm-icon' + (confirm.danger ? ' danger' : '') + '">' + icon(confirm.icon || 'sparkles', 'icon-lg') + '</div>' +
        '<div class="confirm-title">' + esc(confirm.title) + '</div>' +
        '<div class="confirm-text">' + esc(confirm.text) + '</div>' +
        '<div class="confirm-actions">' +
          '<button class="btn btn-ghost" type="button" data-action="confirm-cancel">' + esc(confirm.cancelLabel) + '</button>' +
          '<button class="btn ' + (confirm.danger ? 'btn-danger' : 'btn-primary') + '" type="button" data-action="confirm-accept">' + esc(confirm.confirmLabel) + '</button>' +
        '</div>' +
      '</div>' +
    '</div>';
  }

  function renderModals() {
    var root = $('#modal-root');
    if (!root) return;
    if (ui.modal) {
      var prev = root.querySelector('.modal-panel .modal-body');
      var same = ui.lastRenderedModal === ui.modal;
      var scroll = same && prev ? prev.scrollTop : 0;
      ui._modalScroll = scroll;
    }
    var html = '';
    if (ui.modal) {
      var built = modalHTML(ui.modal);
      html += built || '';
    }
    if (ui.confirm) html += confirmHTML(ui.confirm);
    root.innerHTML = html;
    if (ui.modal) {
      var body = root.querySelector('.modal-panel .modal-body');
      if (body) body.scrollTop = ui._modalScroll || 0;
      ui.lastRenderedModal = ui.modal;
    } else {
      ui.lastRenderedModal = null;
    }
  }

  function modalHTML(modal) {
    if (!modal) return '';
    switch (modal.type) {
      case 'editor': return editorModalHTML();
      case 'templates': return templatesModalHTML();
      case 'attack': return attackModalHTML();
      case 'unit': return unitModalHTML();
      case 'campaign-item': return campaignItemModalHTML();
      case 'campaign-meta': return campaignMetaModalHTML();
      case 'mob': return mobModalHTML();
      default: return '';
    }
  }

  /* ------------------------------ event system ----------------------------- */

  var ACTIONS = Object.create(null);
  var INPUT_HANDLERS = Object.create(null);
  var CHANGE_HANDLERS = Object.create(null);
  function onAction(name, handler) { ACTIONS[name] = handler; }
  function onInput(name, handler) { INPUT_HANDLERS[name] = handler; }
  function onChange(name, handler) { CHANGE_HANDLERS[name] = handler; }

  function bindGlobalEvents() {
    document.addEventListener('click', function (event) {
      var el = event.target.closest ? event.target.closest('[data-action]') : null;
      if (!el) return;
      var action = el.dataset.action;
      if (action === 'modal-backdrop' || action === 'confirm-backdrop') {
        if (event.target !== el) return;
      }
      var handler = ACTIONS[action];
      if (!handler) return;
      if (el.disabled) return;
      event.preventDefault();
      handler(el, event);
    });
    document.addEventListener('input', function (event) {
      var el = event.target.closest ? event.target.closest('[data-input]') : null;
      if (!el) return;
      var handler = INPUT_HANDLERS[el.dataset.input];
      if (handler) handler(el, event);
    });
    document.addEventListener('change', function (event) {
      var el = event.target.closest ? event.target.closest('[data-change]') : null;
      if (!el) return;
      var handler = CHANGE_HANDLERS[el.dataset.change];
      if (handler) handler(el, event);
    });
    document.addEventListener('keydown', function (event) {
      if (event.key !== 'Escape') return;
      if (ui.confirm) { cancelConfirm(); return; }
      if (ui.modal) requestCloseModal();
    });
  }

  onAction('navigate', function (el) { gotoPage(el.dataset.page); });
  onAction('open-npc-roll', function () { openDiceRoller('npc'); });
  onAction('modal-close', requestCloseModal);
  onAction('modal-backdrop', requestCloseModal);
  onAction('confirm-cancel', cancelConfirm);
  onAction('confirm-backdrop', cancelConfirm);
  onAction('confirm-accept', acceptConfirm);

  /* ------------------------------- dashboard ------------------------------- */

  function bannerArtHTML() {
    return '<div class="banner-art" aria-hidden="true"><svg viewBox="0 0 520 320" preserveAspectRatio="xMidYMid slice">' +
      '<defs><radialGradient id="fuBannerGlow" cx="62%" cy="38%" r="68%"><stop offset="0" stop-color="#e6c88f" stop-opacity=".38"/><stop offset="1" stop-color="#e6c88f" stop-opacity="0"/></radialGradient></defs>' +
      '<circle cx="350" cy="122" r="190" fill="url(#fuBannerGlow)"/>' +
      '<g fill="none" stroke="#d9bd86">' +
        '<circle cx="350" cy="122" r="130" stroke-opacity=".4" stroke-dasharray="2 7"/>' +
        '<circle cx="350" cy="122" r="94" stroke-opacity=".22"/>' +
        '<path d="M128 286 Q 278 172 500 76" stroke-opacity=".25"/>' +
        '<path d="M250 18 Q 320 150 384 318" stroke-opacity=".18"/>' +
        '<path d="M236 208 302 158 372 176 426 118 478 150" stroke-opacity=".5" stroke-width="1.1"/>' +
        '<path d="M302 158 336 248 414 272" stroke-opacity=".35" stroke-width="1.1"/>' +
      '</g>' +
      '<g fill="#e9d3a3">' +
        '<circle cx="236" cy="208" r="3.1"/><circle cx="302" cy="158" r="4.2"/><circle cx="372" cy="176" r="2.6"/><circle cx="426" cy="118" r="3.6"/><circle cx="478" cy="150" r="2.2"/>' +
        '<circle cx="336" cy="248" r="2.4"/><circle cx="414" cy="272" r="2.8"/><circle cx="118" cy="92" r="1.8"/><circle cx="154" cy="146" r="2.2"/>' +
        '<circle cx="88" cy="228" r="1.6"/><circle cx="480" cy="54" r="1.8"/><circle cx="398" cy="62" r="1.4"/><circle cx="262" cy="70" r="1.6"/>' +
      '</g>' +
      '<g fill="none" stroke="#e8d3a6" stroke-width="1.2" stroke-linejoin="round">' +
        '<path d="M436 186 446 211 472 221 446 231 436 256 426 231 400 221 426 211Z" fill="#e8d3a6" fill-opacity=".13"/>' +
        '<path d="M104 104 111 121 128 128 111 135 104 152 97 135 80 128 97 121Z" fill="#e8d3a6" fill-opacity=".09"/>' +
      '</g>' +
    '</svg></div>';
  }

  function heroMiniHTML(hero) {
    var d = FU.deriveHero(hero);
    var st = hero.state || { hp: d.maxHp, mp: d.maxMp, ip: d.maxIp, fp: 3 };
    return '<button class="hero-mini" type="button" data-action="open-hero" data-hero-id="' + esc(hero.id) + '">' +
      sigil(hero.name, 'sigil-sm') +
      '<div class="hero-mini-copy">' +
        '<div class="hero-mini-name">' + esc(hero.name) + '</div>' +
        '<div class="hero-mini-meta">Lv.' + d.level + ' · ' + esc(classesLine(hero)) + '</div>' +
        '<div class="hero-mini-bars">' + hpBar(st.hp, d.maxHp, 'bar-thin') + mpBar(st.mp, d.maxMp, 'bar-thin') + '</div>' +
      '</div>' +
    '</button>';
  }

  function clockMiniRowHTML(camp, clock) {
    var segs = '';
    for (var i = 0; i < clock.segments; i++) {
      segs += '<button class="clock-seg' + (i < clock.filled ? ' filled' : '') + '" type="button" data-action="clock-set" data-campaign-id="' + esc(camp.id) + '" data-clock-id="' + esc(clock.id) + '" data-index="' + i + '" aria-label="' + esc(clock.name + ' 第 ' + (i + 1) + ' 格') + '"></button>';
    }
    return '<div class="clock-mini-row">' +
      '<span class="clock-mini-name" title="' + esc(clock.name) + '">' + esc(clock.name) + '</span>' +
      '<div class="clock-segments">' + segs + '</div>' +
      '<span class="clock-mini-count">' + clock.filled + '/' + clock.segments + '</span>' +
    '</div>';
  }

  function renderDashboardPage() {
    var camp = activeCampaign();
    var combat = state.combat;
    var topBanner = '';
    if (combat && !combat.result) {
      var current = combat.units.filter(function (u) { return u.id === combat.currentUnitId; })[0];
      topBanner = '<button class="active-combat-banner" type="button" data-action="navigate" data-page="combat" style="width:100%;text-align:left;font-family:inherit;cursor:pointer">' +
        icon('swords') + '<span style="flex:1"><b>冲突进行中：' + esc(combat.name) + '</b>　第 ' + combat.round + ' 轮' + (current ? ' · 轮到 ' + esc(current.name) : '') + '</span>' + icon('arrow', 'icon-sm') +
      '</button>';
    }

    var heroCount = state.heroes.length;
    var banner = '<section class="hero-banner">' +
      '<div class="banner-content">' +
        '<div>' +
          '<div class="banner-kicker">FABULA ULTIMA · 玩家与 GM 工具箱</div>' +
          '<h1 class="banner-title">把星辉装进口袋，<em>让冒险即刻开场</em></h1>' +
          '<p class="banner-text">角色卡、骰池、冲突回合与战役命刻都放在一张桌上。玩家可以专心跳进故事，GM 可以把世界的重量稳稳接住。</p>' +
          '<div class="banner-meta">' +
            '<span class="pill"><strong>小队</strong> ' + heroCount + ' 位英雄</span>' +
            '<span class="pill"><strong>战役</strong> ' + esc(camp ? camp.name : '还没有开场') + '</span>' +
            '<span class="pill">离线可用 · 自动保存</span>' +
          '</div>' +
        '</div>' +
        '<div class="banner-actions">' +
          '<button class="btn btn-gold" type="button" data-action="new-hero">' + icon('plus') + '新建英雄</button>' +
          '<button class="btn btn-ghost" type="button" data-action="navigate" data-page="dice">' + icon('dice') + '掷一次检定</button>' +
        '</div>' +
      '</div>' +
      bannerArtHTML() +
      '<div class="banner-seal" aria-hidden="true">' + esc((camp ? camp.name : '新的冒险').slice(0, 4)) + '</div>' +
    '</section>';

    var combatQuickTitle = combat && !combat.result ? '继续冲突' : '准备一场冲突';
    var combatQuickDesc = combat && !combat.result ? '第 ' + combat.round + ' 轮 · 接回当前回合' : '图鉴敌人、团队先攻与回合队列';
    var quick = '<div class="quick-grid">' +
      '<button class="quick-card" type="button" data-action="navigate" data-page="dice"><span class="quick-icon">' + icon('dice') + '</span><span class="quick-copy"><span class="quick-title">掷骰检定</span><span class="quick-desc">属性检定、命中与伤害，一按即出结果</span></span><span class="quick-arrow">' + icon('chevron') + '</span></button>' +
      '<button class="quick-card" type="button" data-action="navigate" data-page="combat"><span class="quick-icon">' + icon('swords') + '</span><span class="quick-copy"><span class="quick-title">' + combatQuickTitle + '</span><span class="quick-desc">' + combatQuickDesc + '</span></span><span class="quick-arrow">' + icon('chevron') + '</span></button>' +
      '<button class="quick-card" type="button" data-action="new-hero"><span class="quick-icon">' + icon('users') + '</span><span class="quick-copy"><span class="quick-title">创建英雄</span><span class="quick-desc">从模板开始，或自由填写角色卡</span></span><span class="quick-arrow">' + icon('chevron') + '</span></button>' +
      '<button class="quick-card" type="button" data-action="navigate" data-page="campaign"><span class="quick-icon">' + icon('map') + '</span><span class="quick-copy"><span class="quick-title">主持战役</span><span class="quick-desc">命刻、伏笔、NPC 与团记</span></span><span class="quick-arrow">' + icon('chevron') + '</span></button>' +
      '<button class="quick-card" type="button" data-action="open-npc-roll"><span class="quick-icon">' + icon('target') + '</span><span class="quick-copy"><span class="quick-title">NPC / 敌方掷骰</span><span class="quick-desc">替 NPC 与敌方掷属性检定，记录公开可查</span></span><span class="quick-arrow">' + icon('chevron') + '</span></button>' +
    '</div>';

    var teamHTML;
    if (state.heroes.length) {
      teamHTML = '<div class="hero-mini-grid">' + state.heroes.map(heroMiniHTML).join('') +
        '<button class="hero-mini-add" type="button" data-action="new-hero">' + icon('plus') + '新建英雄</button>' +
      '</div>';
    } else {
      teamHTML = '<div class="empty-state">' + sigil('✦') + '<h3>小队还没有英雄</h3><p>从五个风格各异的模板开始，或者按自己的构想手写一张角色卡。所有数值都会实时计算。</p>' +
        '<div class="btn-group"><button class="btn btn-primary" type="button" data-action="new-hero">' + icon('plus') + '从模板新建</button><button class="btn btn-ghost" type="button" data-action="new-hero-blank">直接手写</button></div></div>';
    }
    var teamCard = '<div class="card span-8">' +
      '<div class="card-head"><div><div class="card-kicker">THE PARTY</div><h2>小队成员</h2></div><span class="card-note">' + (heroCount ? heroCount + ' 位英雄正在书写故事' : '等待第一位英雄登场') + '</span></div>' +
      teamHTML +
    '</div>';

    var campaignCard;
    if (camp) {
      campaignCard = '<div class="card span-4">' +
        '<div class="card-head"><div><div class="card-kicker">CAMPAIGN</div><h2>当前战役</h2></div><button class="btn btn-link" type="button" data-action="navigate" data-page="campaign">打开战役桌</button></div>' +
        '<div class="mini-campaign-name">' + esc(camp.name) + '</div>' +
        '<div class="mini-campaign-summary">' + esc(camp.summary || '还没有写下这段冒险的开场……') + '</div>' +
        '<div class="campaign-counts">' +
          '<div class="campaign-count"><b>' + camp.clocks.length + '</b><span>命刻</span></div>' +
          '<div class="campaign-count"><b>' + camp.threads.length + '</b><span>线索</span></div>' +
          '<div class="campaign-count"><b>' + camp.npcs.length + '</b><span>NPC</span></div>' +
          '<div class="campaign-count"><b>' + camp.sessions.length + '</b><span>团记</span></div>' +
        '</div>' +
        (camp.clocks.length ? '<div class="clock-mini">' + camp.clocks.slice(0, 3).map(function (clock) { return clockMiniRowHTML(camp, clock); }).join('') + '</div>' :
          '<div class="soft-empty">' + icon('clock') + '<span>还没有命刻。打开战役桌，为倒计时或目标添加第一条进度。</span></div>') +
      '</div>';
    } else {
      campaignCard = '<div class="card span-4">' +
        '<div class="card-head"><div><div class="card-kicker">CAMPAIGN</div><h2>当前战役</h2></div></div>' +
        '<div class="soft-empty">' + icon('map') + '<span>还没有战役。创建一片星落之岛，开始收集你的命刻、伏笔与团记。</span>' +
          '<button class="btn btn-primary btn-sm mt-8" type="button" data-action="campaign-create">' + icon('plus') + '新建战役</button></div>' +
      '</div>';
    }

    var history = state.history || [];
    var historyCard = '<div class="card span-7">' +
      '<div class="card-head"><div><div class="card-kicker">LAST ROLLS</div><h2>最近检定</h2></div>' +
        (history.length ? '<button class="btn btn-link" type="button" data-action="clear-history">清空记录</button>' : '') +
      '</div>' +
      (history.length ?
        '<div class="history-list">' + history.slice(0, 6).map(function (item) {
          return '<div class="history-item"><span class="history-dot ' + esc(item.tone || 'info') + '"></span><div class="history-main"><div class="history-title">' + esc(item.title) + '</div><div class="history-result">' + esc(item.result) + '</div></div><span class="history-time">' + timeHM(item.time) + '</span></div>';
        }).join('') + '</div>' :
        '<div class="soft-empty">' + icon('dice') + '<span>还没有掷过骰子。从一次 DL 10 的检定开始，或者点开检定页试试手气。</span><button class="btn btn-ghost btn-sm mt-8" type="button" data-action="navigate" data-page="dice">' + icon('dice') + '去掷一次</button></div>') +
    '</div>';

    var tipCard = '<div class="card tip-card span-5">' +
      '<div class="card-head"><div><div class="card-kicker">STORYTELLER</div><h2>桌边提示</h2></div>' + icon('sparkles') + '</div>' +
      '<p class="tip-quote">“先让角色做出选择，再让骰子决定代价。”</p>' +
      '<div class="tip-sign">给新 GM 的三件小事</div>' +
      '<ul class="tip-list">' +
        '<li>把冲突的目标写在纸上，而不只是“打倒对面”。</li>' +
        '<li>让每个玩家都有一次说出角色台词或描述胜利的机会。</li>' +
        '<li>大成功与大失败都是故事的转折点，不是终点。</li>' +
      '</ul>' +
    '</div>';

    return topBanner + banner + quick + '<div class="dash-grid">' + teamCard + campaignCard + historyCard + tipCard + '</div>';
  }

  /* --------------------------------- heroes -------------------------------- */

  function rosterCardHTML(hero, active) {
    var d = FU.deriveHero(hero);
    var st = hero.state || { hp: d.maxHp, mp: d.maxMp };
    var warnings = FU.heroWarnings(hero);
    return '<button class="roster-card' + (active ? ' active' : '') + '" type="button" data-action="select-hero" data-hero-id="' + esc(hero.id) + '">' +
      sigil(hero.name, 'sigil-sm') +
      '<div class="roster-info">' +
        '<div class="roster-name">' + esc(hero.name) + ' ' + tag('Lv.' + d.level, 'gold') + '</div>' +
        '<div class="roster-sub">' + esc(classesLine(hero)) + '</div>' +
        '<div class="roster-tags">' + (hero.theme ? chip('主题 · ' + esc(hero.theme), 'gold') : '') + (warnings.length ? chip('待完善', 'amber') : '') + '</div>' +
        '<div class="roster-bars">' +
          '<div class="row"><span>HP</span>' + hpBar(st.hp, d.maxHp, 'bar-thin') + '</div>' +
          '<div class="row"><span>MP</span>' + mpBar(st.mp, d.maxMp, 'bar-thin') + '</div>' +
        '</div>' +
      '</div>' +
      (warnings.length ? '<span class="roster-warn" title="有需要留意的规则提示"></span>' : '') +
    '</button>';
  }

  function budgetHTML(d) {
    var over = d.spent > d.budget;
    var left = d.budget - d.spent;
    var rareNote = d.includeRare
      ? '已按自定义口径把稀有 / 自制 / 饰品的价格（' + d.rareCost + ' z）计入预算与钱包。'
      : '稀有与自制装备不计入预算' + (d.rareCost ? '（参考价值 ' + d.rareCost + ' z，未计入）' : '') + '。';
    return '<div class="budget">' +
      '<div class="budget-row"><span>装备预算花费</span><span><b class="' + (over ? 'over' : '') + '">' + d.spent + '</b> / ' + d.budget + ' z</span></div>' +
      '<div class="bar bar-gold"><div class="bar-fill" style="width:' + percent(Math.min(d.spent, d.budget), d.budget) + '%"></div></div>' +
      '<div class="meter-labels"><span>' + (over ? '超出预算 ' + (d.spent - d.budget) + ' z' : '预算结余 ' + left + ' z') + '</span><span>初始资金 +' + d.startingFunds + ' z</span></div>' +
      '<div class="budget-note"><b>钱包 ' + d.wallet + ' z</b>　初始角色预算 500 z，每超过 5 级 +50 z；预算结余与初始资金一起进入钱包，其他花费从钱包扣除。' + rareNote + '当前额外花费 ' + d.extraSpend + ' z。</div>' +
    '</div>';
  }

  function profileKindLabel(kind) {
    switch (kind) {
      case 'weapon': return ['武器', 'blue'];
      case 'spell': return ['法术', 'gold'];
      case 'unarmed': return ['徒手', 'muted'];
      case 'basic': return ['基础攻击', 'wine'];
      case 'special': return ['特殊动作', 'wine'];
      default: return ['攻击', 'muted'];
    }
  }

  function profileRowHTML(profile) {
    var kind = profileKindLabel(profile.kind);
    var bits = [profile.attrKeys.join(' + '), '命中 ' + signed(profile.hitBonus)];
    if (profile.resource === 'mp') {
      bits.push('削减 MP ' + signed(profile.hrBonus));
    } else if (profile.noDamage) {
      bits.push('无直接伤害');
    } else {
      bits.push('伤害 ' + signed(profile.hrBonus) + ' · ' + profile.damageType);
      bits.push(profile.defenseType === 'mdef' ? '对抗魔防' : '对抗物防');
    }
    return '<div class="profile-row">' +
      '<div class="profile-main">' +
        '<div class="profile-name">' + esc(profile.name) + ' ' + tag(kind[0], kind[1]) + '</div>' +
        '<div class="profile-formula">' + esc(bits.join(' · ')) + '</div>' +
      '</div>' +
      '<span class="profile-badge">' + (profile.noDamage ? tag('特殊', 'muted') : profile.resource === 'mp' ? tag('MP', 'blue') : tag(profile.damageType, 'gold')) + '</span>' +
    '</div>';
  }

  function heroSkillFold(skillName) {
    var sk = FU.heroSkillByName.get(skillName);
    if (!sk) return '';
    return '<details class="fold"><summary><span class="fold-title">' + esc(sk.name) +
      (sk.source ? tag(esc(sk.source), 'gold') : '') +
      (sk.tags || []).slice(0, 2).map(function (t) { return tag(esc(t), 'muted'); }).join('') +
      '</span></summary><div class="fold-body">' +
      (sk.prerequisite ? '<div class="muted mb-8">前提：' + esc(sk.prerequisite) + '</div>' : '') +
      '<div style="white-space:pre-line">' + esc(sk.content || '') + '</div></div></details>';
  }

  function quirkFold(quirkName) {
    var q = quirkInfoByName(quirkName);
    if (!q) {
      return '<details class="fold"><summary><span class="fold-title">' + esc(quirkName) + tag('未找到原文', 'muted') +
        '</span></summary><div class="fold-body"><div class="muted">这条奇能不在当前资料库里；可能是从别的存档导入的自创奇能。可以在英雄编辑器里更换，或回设计工坊补回同名自创奇能。</div></div></details>';
    }
    return '<details class="fold"><summary><span class="fold-title">' + esc(q.name) +
      (q.source ? tag(esc(q.source), 'gold') : '') +
      (q.tags || []).slice(0, 3).map(function (t) { return tag(esc(t), 'muted'); }).join('') +
      '</span></summary><div class="fold-body"><div style="white-space:pre-line">' + esc(q.content || '') + '</div></div></details>';
  }

  function spellSheetItem(sp) {
    return '<div class="spell-item">' +
      '<div class="spell-head"><span class="spell-name">' + esc(sp.name) + '</span>' + tag(sp.school || '法术', 'gold') + tag('MP ' + (sp.mpText != null ? sp.mpText : sp.mp), 'blue') + (sp.attack ? tag('攻击', 'wine') : '') + '</div>' +
      '<div class="profile-formula">目标：' + esc(sp.target || '—') + ' · 持续：' + esc(sp.duration || '—') + '</div>' +
      '<div class="spell-desc">' + esc(sp.description || '') + '</div>' +
    '</div>';
  }

  function inventionTierLabel(tiers, key) {
    var hit = (tiers || []).filter(function (t) { return t.key === key; })[0];
    return hit ? hit.label : '';
  }

  function inventionBuildText(build) {
    var b = build || {};
    var p = inventionTierLabel(FU.INVENTION_POWERS, b.power);
    var s = inventionTierLabel(FU.INVENTION_SCOPES, b.scope);
    var d = inventionTierLabel(FU.INVENTION_DURABILITIES, b.durability);
    if (!p || !s || !d) return '';
    return p + ' · ' + s + ' · ' + d + (b.flawed ? ' · 含缺陷' : '');
  }

  function inventionBuildPreviewHTML(inv) {
    var calc = null;
    try { calc = FU.inventionBuildCost((inv || {}).build); } catch (err) { calc = null; }
    if (!calc) return '选择效力、范围与耐久后，会按规则书表格估算工程价格与需求进度。';
    return '规则书估算：<b>' + calc.cost + ' z</b> 工程价格 · 需求进度 <b>' + calc.required + ' 格</b>' + (calc.flawed ? '（已计入缺陷 −25%）' : '') +
      '<br><span class="muted">每格进度需要 100 z 材料；材料清单、推进检定与完工效果仍由桌边裁定。</span>';
  }

  function inventionDailyInfo(ledger) {
    var l = ledger || {};
    var workers = Number(l.workers) || 0;
    var tinkerers = Number(l.tinkerers) || 0;
    var helpers = Number(l.helpers) || 0;
    return { workers: workers, tinkerers: tinkerers, helpers: helpers, daily: FU.inventionDailyProgress(l) };
  }

  function inventionLedgerPreviewHTML(inv) {
    var info = inventionDailyInfo((inv || {}).ledger);
    if (!info.daily) return '填写参与角色、其中有修补匠等级的人数和帮手数；每日进度 = 参与角色 + 修补匠 + 帮手。';
    var req = Number((inv || {}).required) || 0;
    var prog = Number((inv || {}).progress) || 0;
    var out = '每日可推进 <b>' + info.daily + ' 格</b>（参与 ' + info.workers + ' 人 + 修补匠 ' + info.tinkerers + ' 人 + 帮手 ' + info.helpers + ' 人）';
    if (req > 0) {
      var remaining = Math.max(0, req - prog);
      out += remaining <= 0 ? ' · <b>已达到需求进度</b>' : ' · 按当前人力还需约 <b>' + Math.ceil(remaining / info.daily) + ' 天</b>';
    }
    return out;
  }

  function inventionLedgerEntriesHTML(inv, index) {
    var ledger = (inv || {}).ledger || {};
    var entries = Array.isArray(ledger.entries) ? ledger.entries : [];
    if (!entries.length) return '<div class="ledger-empty muted small">还没有进度记录。每记一天，会把每日进度加到当前进度上。</div>';
    return '<div class="ledger-entries">' + entries.slice().reverse().map(function (entry) {
      return '<div class="ledger-row">' +
        '<span class="ledger-delta">+' + entry.delta + ' 格</span>' +
        '<span class="ledger-note">' + esc(entry.note || '一天的进度') + '</span>' +
        '<span class="ledger-time">' + esc(timeFull(entry.at)) + '</span>' +
        '<button class="btn-icon danger" type="button" data-action="editor-invention-ledger-remove" data-invention-index="' + index + '" data-entry-id="' + esc(entry.id) + '" title="移除这条记录并扣回进度" aria-label="移除这条进度记录">' + icon('x', 'icon-sm') + '</button>' +
      '</div>';
    }).join('') + '</div>';
  }

  function arcanaFold(a) {
    var canon = FU.arcanaByName ? FU.arcanaByName.get(a.name) : null;
    var source = canon && canon.source ? canon.source : '';
    return '<details class="fold arcana-fold"><summary><span class="fold-title">' + esc(a.name) +
      (a.active ? tag('显化中', 'gold') : '') +
      (a.domains ? tag(esc(a.domains), 'muted') : '') +
      (source ? tag(esc(source), 'muted') : '') +
      '</span></summary><div class="fold-body">' +
      '<div class="entry-section-title">连结 / 融合效果</div><div class="entry-desc arcana-effect">' + (a.merge ? esc(a.merge) : '<span class="muted">未填写</span>') + '</div>' +
      '<div class="entry-section-title">遣散效果</div><div class="entry-desc arcana-effect">' + (a.dismiss ? esc(a.dismiss) : '<span class="muted">未填写</span>') + '</div>' +
      '</div></details>';
  }

  function inventionSheetCard(inv) {
    var req = inv.required > 0 ? inv.required : 0;
    var prog = req ? Math.min(inv.progress, req) : inv.progress;
    var pct = req ? Math.round(prog / req * 100) : 0;
    var facts = [];
    if (inv.power) facts.push('<span>能效 <b>' + esc(inv.power) + '</b></span>');
    if (inv.scope) facts.push('<span>范围 <b>' + esc(inv.scope) + '</b></span>');
    if (inv.durability) facts.push('<span>耐久 <b>' + esc(inv.durability) + '</b></span>');
    facts.push('<span>价格 <b>' + inv.cost + ' z</b></span>');
    var buildText = inventionBuildText(inv.build);
    var info = inventionDailyInfo(inv.ledger);
    var entries = (inv.ledger && Array.isArray(inv.ledger.entries)) ? inv.ledger.entries : [];
    var progressChip = req ? (prog >= req ? chip('已完工', 'forest') : chip(prog + ' / ' + req + ' 格', 'gold')) : '';
    var ledgerSummary = '';
    if (info.daily > 0) {
      var remaining = req > 0 ? Math.max(0, req - prog) : 0;
      ledgerSummary = '<div class="invention-ledger-summary">' + icon('clock', 'icon-sm') + ' 每日 +' + info.daily + ' 格' +
        (req > 0 ? (remaining > 0 ? ' · 还需约 ' + Math.ceil(remaining / info.daily) + ' 天' : ' · 已完成') : '') + '</div>';
    }
    var ledgerFold = entries.length ? '<details class="fold invention-ledger-fold"><summary><span class="fold-title">进度记录 · ' + entries.length + ' 条</span></summary><div class="fold-body">' +
      entries.slice().reverse().map(function (entry) {
        return '<div class="ledger-row"><span class="ledger-delta">+' + entry.delta + ' 格</span><span class="ledger-note">' + esc(entry.note || '一天的进度') + '</span><span class="ledger-time">' + esc(timeFull(entry.at)) + '</span></div>';
      }).join('') + '</div></details>' : '';
    return '<div class="invention-card">' +
      '<div class="invention-card-head"><span class="invention-name">' + esc(inv.name) + '</span>' + progressChip + '</div>' +
      '<div class="invention-facts">' + facts.join('') + '</div>' +
      (buildText ? '<div class="invention-build-line">规则档位：<b>' + esc(buildText) + '</b></div>' : '') +
      (req ? '<div class="bar bar-gold"><div class="bar-fill" style="width:' + pct + '%"></div></div>' : '') +
      ledgerSummary + ledgerFold +
      (inv.effect ? '<div class="entry-section-title">具体效果</div><div class="entry-desc invention-effect">' + esc(inv.effect) + '</div>' : '') +
      (inv.flaw ? '<div class="entry-section-title">缺陷</div><div class="entry-desc invention-effect">' + esc(inv.flaw) + '</div>' : '') +
      (inv.note ? '<div class="entry-section-title">形象 / 说明</div><div class="entry-desc invention-note">' + esc(inv.note) + '</div>' : '') +
    '</div>';
  }

  function heroSheetHTML(hero) {
    var clean = normalizeHeroState(FU.clone(hero));
    var d = FU.deriveHero(clean);
    var st = clean.state;
    var warnings = FU.heroWarnings(clean);
    var profiles = FU.heroAttackProfiles(clean);
    var spells = clean.spells.map(function (name) { return FU.spellByName.get(name); }).filter(Boolean);
    var low = st.hp <= d.crisis;

    var head = '<div class="sheet-head">' +
      '<div class="sheet-id">' +
        sigil(clean.name, 'sigil-lg') +
        '<div>' +
          '<div class="sheet-name">' + esc(clean.name) + '</div>' +
          '<div class="sheet-sub">' + esc(clean.identity || '未填写身份') + ' · ' + esc(clean.origin || '未填写出身') + ' · 主题「' + esc(clean.theme || '未选择') + '」</div>' +
          '<div class="sheet-tags">' + chip('等级 ' + d.level, 'gold', 'chip-lg') +
            clean.classes.map(function (c) { return chip(esc(c.name) + ' ' + classLevel(c), 'forest'); }).join('') +
            (profiles.some(function (p) { return p.kind === 'spell'; }) ? chip('施法者', 'blue') : '') +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="sheet-actions">' +
        '<button class="btn btn-ghost btn-sm" type="button" data-action="edit-hero" data-hero-id="' + esc(clean.id) + '">' + icon('edit', 'icon-sm') + '编辑</button>' +
        '<button class="btn btn-ghost btn-sm" type="button" data-action="hero-library-save" data-hero-id="' + esc(clean.id) + '" title="把这份角色卡快照存入角色库">' + icon('bookmark', 'icon-sm') + '存入角色库</button>' +
        '<button class="btn btn-ghost btn-sm" type="button" data-action="hero-print" data-hero-id="' + esc(clean.id) + '" title="打印当前角色卡或另存为 PDF">' + icon('printer', 'icon-sm') + '打印 / 存 PDF</button>' +
        '<button class="btn btn-ghost btn-sm" type="button" data-action="hero-copy-text" data-hero-id="' + esc(clean.id) + '" title="把这份角色卡复制为纯文本">' + icon('copy', 'icon-sm') + '复制文本</button>' +
        '<button class="btn-icon" type="button" data-action="hero-export" data-hero-id="' + esc(clean.id) + '" title="导出角色文件（.json）" aria-label="导出角色文件">' + icon('download') + '</button>' +
        '<button class="btn-icon" type="button" data-action="duplicate-hero" data-hero-id="' + esc(clean.id) + '" title="复制英雄" aria-label="复制英雄">' + icon('copy') + '</button>' +
        '<button class="btn-icon danger" type="button" data-action="delete-hero" data-hero-id="' + esc(clean.id) + '" title="删除英雄" aria-label="删除英雄">' + icon('trash') + '</button>' +
      '</div>' +
    '</div>';

    var warnHTML = warnings.length ?
      '<div class="alert alert-warn mb-16">' + icon('sparkles') + '<div><b>需要留意</b><ul>' + warnings.map(function (w) { return '<li>' + esc(w) + '</li>'; }).join('') + '</ul></div></div>' : '';

    function vitalHTML(kind, label, field, current, max, footLeft, footRight, disabledPlus) {
      var minusDisabled = current <= 0;
      var plusDisabled = disabledPlus || (max != null && current >= max);
      return '<div class="vital ' + kind + (kind === 'hp' && low ? ' low' : '') + '">' +
        '<div class="vital-top"><span class="vital-label">' + label + '</span><div class="vital-steppers">' +
          '<button class="vital-btn" type="button" data-action="hero-vital" data-hero-id="' + esc(clean.id) + '" data-field="' + field + '" data-delta="-1" aria-label="减少' + label + '"' + (minusDisabled ? ' disabled' : '') + '>−</button>' +
          '<button class="vital-btn" type="button" data-action="hero-vital" data-hero-id="' + esc(clean.id) + '" data-field="' + field + '" data-delta="1" aria-label="增加' + label + '"' + (plusDisabled ? ' disabled' : '') + '>+</button>' +
        '</div></div>' +
        '<div class="vital-value"><b>' + current + '</b><span>/ ' + (max == null ? '—' : max) + '</span></div>' +
        (kind === 'hp' ? hpBar(current, d.maxHp) : kind === 'mp' ? mpBar(current, d.maxMp) : '<div class="bar bar-gold"><div class="bar-fill" style="width:' + (max ? percent(current, max) : 0) + '%"></div></div>') +
        '<div class="vital-foot"><span>' + footLeft + '</span><span>' + footRight + '</span></div>' +
      '</div>';
    }

    var vitals = '<div class="vitals">' +
      vitalHTML('hp', '生命 HP', 'hp', st.hp, d.maxHp, '危机 ' + d.crisis, st.hp === 0 ? '已倒下' : '当前生命') +
      vitalHTML('mp', '精神 MP', 'mp', st.mp, d.maxMp, '施法资源', '当前精神') +
      vitalHTML('ip', '道具点 IP', 'ip', st.ip, d.maxIp, '道具与装备', '上限 ' + d.maxIp) +
      vitalHTML('fp', '物语点 FP', 'fp', st.fp, null, '大失败 +1', '无上限', false) +
    '</div>';

    var resourceCard = '<div class="sheet-card span-8"><div class="sheet-card-title"><h3>生命与资源</h3>' + icon('heart') + '</div>' +
      vitals +
      '<div class="meter-labels mt-12"><span>生命与精神会随加减按钮实时记录；进入冲突时会按剩余值带入。</span><span>危机状态在生命 ≤ 危机值时生效</span></div>' +
    '</div>';

    var attrCard = '<div class="sheet-card span-4"><div class="sheet-card-title"><h3>属性与数值</h3>' + icon('compass') + '</div>' +
      '<div class="attr-grid">' + FU.ATTR_KEYS.map(function (key) {
        var a = FU.ATTRS[key];
        return '<div class="attr-tile"><span class="attr-code">' + a.upper + '</span><b>d' + clean.attrs[key] + '</b><span class="attr-name">' + a.name + '</span></div>';
      }).join('') + '</div>' +
      '<div class="stat-tiles">' +
        '<div class="stat-tile"><span class="stat-label">物防</span><span class="stat-value">' + d.pdef + '</span></div>' +
        '<div class="stat-tile"><span class="stat-label">魔防</span><span class="stat-value">' + d.mdef + '</span></div>' +
        '<div class="stat-tile"><span class="stat-label">先攻</span><span class="stat-value' + (d.init < 0 ? ' neg' : '') + '">' + signed(d.init) + '</span></div>' +
        '<div class="stat-tile"><span class="stat-label">钱包</span><span class="stat-value">' + d.wallet + '</span></div>' +
      '</div>' +
      '<div class="card-note mt-12">' + (d.training.length ? '受训：' + esc(d.training.join('、')) : '尚无装备训练，只能使用无门槛装备。') + '</div>' +
    '</div>';

    var combatCard = '<div class="sheet-card span-6"><div class="sheet-card-title"><h3>战斗档案</h3>' + icon('swords') + '</div>' +
      '<div class="sheet-list">' + profiles.map(profileRowHTML).join('') + '</div>' +
      '<div class="subhead">已习得法术</div>' +
      (spells.length ? '<div class="spell-list">' + spells.map(spellSheetItem).join('') + '</div>' :
        '<div class="soft-empty">' + icon('book') + '<span>还没有习得法术。需要时可在英雄编辑器中添加。</span></div>') +
    '</div>';

    function gearBadge(item) {
      if (!item) return '';
      if (item.custom) return tag('自制', 'gold');
      if (item.rare) return tag('稀有', 'wine');
      return '';
    }
    function gearTraitText(item) {
      var t = trimSlash(item && item.traits);
      return t ? '<div class="gear-trait">' + esc(t) + '</div>' : '';
    }
    var gearRows = d.weapons.map(function (w) {
      return '<div class="gear-row"><div class="gear-label">' + tag('武器', 'blue') + '<span class="gear-name">' + esc(w.name) + '</span>' + gearBadge(w) + '</div><span class="gear-meta">' + w.cost + ' z · ' + (w.hands === 2 ? '双手' : '单手') + ' · ' + esc(w.range) + '</span></div>' + gearTraitText(w);
    }).join('');
    if (!d.weapons.length) gearRows += '<div class="gear-row"><div class="gear-label">' + tag('武器', 'muted') + '<span class="gear-name muted">未装备武器（徒手打击仍可用）</span></div><span class="gear-meta">—</span></div>';
    gearRows += '<div class="gear-row"><div class="gear-label">' + tag('防具', 'gold') + '<span class="gear-name">' + esc(d.armor.name) + '</span>' + gearBadge(d.armor) + '</div><span class="gear-meta">' + d.armor.cost + ' z' + (d.armor.pdefMode === 'fixed' ? ' · 固定物防 ' + d.armor.pdefFixed : ' · 物防 +' + d.armor.pdefBonus) + '</span></div>' + gearTraitText(d.armor);
    gearRows += d.shield ? '<div class="gear-row"><div class="gear-label">' + tag('盾牌', 'wine') + '<span class="gear-name">' + esc(d.shield.name) + '</span>' + gearBadge(d.shield) + '</div><span class="gear-meta">' + d.shield.cost + ' z</span></div>' + gearTraitText(d.shield) :
      '<div class="gear-row"><div class="gear-label">' + tag('盾牌', 'muted') + '<span class="gear-name muted">未装备盾牌</span></div><span class="gear-meta">—</span></div>';
    gearRows += d.accessory ? '<div class="gear-row"><div class="gear-label">' + tag('饰品', 'forest') + '<span class="gear-name">' + esc(d.accessory.name) + '</span>' + gearBadge(d.accessory) + '</div><span class="gear-meta">' + d.accessory.cost + ' z</span></div>' + gearTraitText(d.accessory) :
      '<div class="gear-row"><div class="gear-label">' + tag('饰品', 'muted') + '<span class="gear-name muted">未佩戴饰品</span></div><span class="gear-meta">—</span></div>';

    var gearCard = '<div class="sheet-card span-6"><div class="sheet-card-title"><h3>装备与预算</h3>' + icon('shield') + '</div>' +
      '<div class="gear-list">' + gearRows + '</div>' +
      '<div class="chips mt-8">' + (d.training.length ? d.training.map(function (t) { return chip('受训 · ' + esc(t), 'forest'); }).join('') : chip('尚无装备训练', 'muted')) + '</div>' +
      budgetHTML(d) +
    '</div>';

    var bondList = clean.bonds.length ? '<div class="bond-list">' + clean.bonds.map(function (bond) {
      var strength = bondStrength(bond);
      var pips = '';
      for (var i = 0; i < 3; i++) pips += '<span class="bond-pip' + (i < strength ? ' on' : '') + '"></span>';
      return '<div class="bond-card">' +
        '<div class="bond-head"><span class="bond-name">' + esc(bond.name || '未命名羁绊') + '</span><span class="bond-strength"><span class="bond-pips">' + pips + '</span>强度 ' + strength + '</span></div>' +
        '<div class="bond-emotions">' + (bond.emotions.length ? bond.emotions.map(function (e) { return '<span class="emotion-chip">' + esc(e) + '</span>'; }).join('') : '<span class="muted small">尚未选择情感</span>') + '</div>' +
      '</div>';
    }).join('') + '</div>' :
      '<div class="soft-empty">' + icon('heart') + '<span>还没有羁绊。休整场景或使用机会时，可以与人、国度或信念建立联系。</span></div>';

    var bondsCard = '<div class="sheet-card span-6"><div class="sheet-card-title"><h3>羁绊</h3><span class="card-note">' + clean.bonds.length + ' / 6 段 · 每对情感择一</span></div>' + bondList +
      '<div class="card-note mt-12">羁绊强度等于已选择的情感数量（1–3）。花费 1 点物语点，可把一段羁绊的强度加到一次检定中。</div>' +
    '</div>';

    var identityCard = '<div class="sheet-card span-6"><div class="sheet-card-title"><h3>身份与笔记</h3>' + icon('scroll') + '</div>' +
      '<div class="identity-grid">' +
        '<div class="identity-item"><label>身份</label><span>' + esc(clean.identity || '—') + '</span></div>' +
        '<div class="identity-item"><label>出身</label><span>' + esc(clean.origin || '—') + '</span></div>' +
        '<div class="identity-item"><label>主题</label><span>' + esc(clean.theme || '—') + '</span></div>' +
        '<div class="identity-item"><label>等级 / 职业</label><span>Lv.' + d.level + ' · ' + esc(classesLine(clean)) + '</span></div>' +
      '</div>' +
      '<div class="notes-block">' + (clean.notes ? esc(clean.notes) : '<span class="muted">还没有写下笔记。</span>') + '</div>' +
    '</div>';

    var activeArcana = clean.arcana.filter(function (a) { return a.active; }).length;
    var arcanaCard = '<div class="sheet-card span-6"><div class="sheet-card-title"><h3>阿尔卡纳</h3><span class="card-note">' + clean.arcana.length + ' / ' + FU.ARCANA_MAX + ' 位' + (activeArcana ? ' · 显化中 ' + activeArcana : '') + '</span></div>' +
      (clean.arcana.length ? clean.arcana.map(arcanaFold).join('') :
        '<div class="soft-empty">' + icon('sparkles') + '<span>还没有记录阿尔卡纳。可在英雄编辑器的「阿尔卡纳与造物」中，从图鉴添加或自定义。</span></div>') +
      '<div class="card-note mt-12">又称「奥灵」。同一时间只能有 1 位「显化中」的已连结者：召唤通常需 1 动作与 40 MP；场景结束、倒下或离场会自动解除；遣散效果只在主动解除时触发。</div>' +
    '</div>';

    var inventionsCard = '<div class="sheet-card span-6"><div class="sheet-card-title"><h3>造物</h3><div class="sheet-card-tools"><span class="card-note">' + clean.inventions.length + ' / ' + FU.INVENTIONS_MAX + ' 件</span>' +
      '<button class="btn btn-ghost btn-sm" type="button" data-action="sheet-add-invention" data-hero-id="' + esc(clean.id) + '" title="打开编辑器添加造物，可用建造器估算价格与进度">' + icon('plus', 'icon-sm') + ' 添加造物</button></div></div>' +
      (clean.inventions.length ? '<div class="invention-list">' + clean.inventions.map(inventionSheetCard).join('') + '</div>' :
        '<div class="soft-empty">' + icon('flame') + '<span>还没有记录造物。可在编辑器中用建造器估算价格与进度，并记录每天投入的进度。</span></div>') +
      '<div class="card-note mt-12">工程价格与需求进度可按规则书建造器估算；每格进度需要 100 z 材料，进度账本记录每天的推进。材料、推进检定与完工效果仍由桌边裁定。</div>' +
    '</div>';

    var TRACKED_RESOURCE_CLASSES = ['符印使', '咏唱师', '舞者', '变种人', '念力师', '园艺师', '唤灵师', '美食家', '死灵法师', '商人', '修补匠'];
    var heroRes = clean.resources || {};
    var resRows = [];
    Object.keys(FU.RESOURCE_LISTS).forEach(function (key) {
      var list = heroRes[key] || [];
      if (list.length) resRows.push({ label: FU.RESOURCE_LISTS[key].label, value: list.join('、') });
    });
    function hasResClass(name) {
      return clean.classes.some(function (c) { return c.name === name; });
    }
    var hasResClasses = clean.classes.some(function (c) { return TRACKED_RESOURCE_CLASSES.indexOf(c.name) >= 0; });
    if (hasResClasses) {
      if (hasResClass('念力师')) resRows.push({ label: '脑波命刻', value: (heroRes.brainClock || 0) + ' / 4 格' });
      if (hasResClass('死灵法师')) resRows.push({ label: '悼亡点', value: String(heroRes.necroPoints || 0) });
      if (hasResClass('商人')) resRows.push({ label: '贸易点', value: String(heroRes.tradePoints || 0) });
      if (hasResClass('美食家')) {
        var ing = heroRes.ingredients || {};
        var ingText = Object.keys(FU.FOOD_INGREDIENT_LABELS).filter(function (k) { return ing[k]; }).map(function (k) {
          return FU.FOOD_INGREDIENT_LABELS[k] + ' ' + ing[k];
        }).join(' · ');
        resRows.push({ label: '食材', value: ingText || '尚无食材' });
      }
      if (hasResClass('唤灵师')) resRows.push({ label: '祈唤', value: '随「祈唤」技能等级解锁（见资料库）' });
      if (hasResClass('修补匠')) resRows.push({ label: '小工具', value: FU.gadgetList(heroRes) || '尚未选择装置增益' });
    }
    var resourcesCard = '';
    if (hasResClasses) {
      resourcesCard = '<div class="sheet-card span-6"><div class="sheet-card-title"><h3>职业资源</h3>' + icon('bookmark') + '</div>' +
        (resRows.length ? '<div class="resource-sheet-list">' + resRows.map(function (row) {
          return '<div class="resource-sheet-row"><span class="resource-sheet-label">' + esc(row.label) + '</span><span class="resource-sheet-value">' + esc(row.value) + '</span></div>';
        }).join('') + '</div>' : '<div class="soft-empty">' + icon('bookmark') + '<span>还没有记录职业资源。可在编辑器的「职业」页签中勾选已学会的符印 / 舞蹈 / 调式 / 音色等。</span></div>') +
        '<div class="card-note mt-12">职业资源只做记录与展示，规则效果由桌边按资料库原文裁定；完整列表在资料库「职业资源」页签。</div></div>';
    }

    var abilitiesCard = '<div class="sheet-card span-12"><div class="sheet-card-title"><h3>英雄技能与奇能</h3><div class="sheet-card-tools"><span class="card-note">已选 ' + clean.heroicSkills.length + ' 项英雄技能 · ' + clean.quirks.length + ' 项奇能</span>' +
      '<button class="btn btn-ghost btn-sm" type="button" data-action="sheet-add-quirk" data-hero-id="' + esc(clean.id) + '" title="打开英雄编辑器的奇能页签">' + icon('plus', 'icon-sm') + ' 添加奇能</button>' +
      '<button class="btn btn-ghost btn-sm" type="button" data-action="sheet-design-quirk" title="去设计工坊起草自创奇能">' + icon('sparkles', 'icon-sm') + ' 设计奇能</button></div></div>' +
      '<div class="subhead">英雄技能</div>' +
      (clean.heroicSkills.length ? clean.heroicSkills.map(heroSkillFold).join('') : '<div class="soft-empty">' + icon('sparkles') + '<span>通关职业精通后可以学习英雄技能，也可以先在这里预选。</span></div>') +
      '<div class="subhead">奇能</div>' +
      (clean.quirks.length ? clean.quirks.map(quirkFold).join('') : '<div class="soft-empty">' + icon('star') + '<span>还没有奇能。奇能让你在某方面突破凡人的界限，也带来独特的麻烦。</span></div>') +
    '</div>';

    var body = '<div class="sheet-body">' + warnHTML + '<div class="sheet-grid">' + resourceCard + attrCard + combatCard + gearCard + bondsCard + identityCard + arcanaCard + inventionsCard + resourcesCard + abilitiesCard + '</div></div>';
    return '<div class="sheet">' + head + body + '</div>';
  }

  /* --------------------- print & plain-text helpers ---------------------- */
  function openSheetDetailsForPrint() {
    var sheet = $('.sheet');
    if (!sheet) return;
    Array.prototype.forEach.call(sheet.querySelectorAll('details:not([open])'), function (d) {
      d.setAttribute('data-print-open', '1');
      d.open = true;
    });
  }

  function restoreSheetDetailsAfterPrint() {
    Array.prototype.forEach.call(document.querySelectorAll('.sheet details[data-print-open]'), function (d) {
      d.open = false;
      d.removeAttribute('data-print-open');
    });
  }

  function heroSheetText(hero) {
    var clean = normalizeHeroState(FU.clone(hero));
    var sheet = $('.sheet');
    if (!sheet) return '';
    var clone = sheet.cloneNode(true);
    Array.prototype.forEach.call(clone.querySelectorAll('button, select, input, .sheet-actions, .icon'), function (el) {
      el.parentNode.removeChild(el);
    });
    Array.prototype.forEach.call(clone.querySelectorAll('details'), function (d) { d.open = true; });
    var host = document.createElement('div');
    host.setAttribute('aria-hidden', 'true');
    host.style.cssText = 'position:absolute;left:-99999px;top:0;width:760px;visibility:hidden;pointer-events:none;';
    host.appendChild(clone);
    document.body.appendChild(host);
    var text = clone.innerText || clone.textContent || '';
    document.body.removeChild(host);
    text = text.replace(/\u200b/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    return '《最终物语》角色卡 · ' + clean.name + '\n\n' + text;
  }

  function copyPlainText(text) {
    function legacy() {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      document.body.removeChild(ta);
      return ok;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return legacy(); });
    }
    return Promise.resolve(legacy());
  }

  window.addEventListener('beforeprint', openSheetDetailsForPrint);
  window.addEventListener('afterprint', restoreSheetDetailsAfterPrint);

  function renderHeroesPage() {
    var actions = '<input class="sr-only" id="hero-import-file" type="file" accept="application/json,.json" data-change="import-hero-file">' +
      '<button class="btn btn-ghost" type="button" data-action="hero-import">' + icon('upload') + '导入角色</button>' +
      '<button class="btn btn-ghost" type="button" data-action="new-hero-blank">' + icon('edit') + '直接手写</button>' +
      '<button class="btn btn-primary" type="button" data-action="new-hero">' + icon('plus') + '新建英雄</button>';
    var head = pageHead('ADVENTURERS', '英雄名册', '把角色的等级、职业、装备、法术与羁绊放在同一张桌上，所有派生数值实时计算。', actions);

    if (!state.heroes.length) {
      var picks = FU.TEMPLATES.map(function (t) {
        return '<button class="template-pick" type="button" data-action="use-template" data-template-id="' + esc(t.id) + '"><b>' + esc(t.name) + '</b><span>' + esc(t.tag) + '</span><span>' + esc(t.blurb) + '</span></button>';
      }).join('');
      return head + '<div class="card"><div class="empty-state">' + sigil('✦', 'sigil-lg') +
        '<h3>小队还没有英雄</h3>' +
        '<p>从五个风格各异的模板开始——剑盾卫士、元素学者、游侠、暗影刺客或圆桌外交家——也可以直接手写一张空白角色卡。所有生命、防御、先攻与钱包都会自动计算。</p>' +
        '<div class="btn-group"><button class="btn btn-primary" type="button" data-action="new-hero">' + icon('users') + '浏览模板</button><button class="btn btn-ghost" type="button" data-action="new-hero-blank">' + icon('edit') + '从空白开始</button></div>' +
        '<div class="template-strip">' + picks + '</div>' +
      '</div></div>';
    }

    var hero = currentHero();
    var roster = state.heroes.map(function (h) { return rosterCardHTML(h, hero && h.id === hero.id); }).join('');
    var rosterHTML = '<aside class="hero-roster"><div class="roster-head"><h2>小队成员</h2><span class="muted small">' + state.heroes.length + ' 人</span></div>' +
      '<div class="roster-list">' + roster +
        '<button class="roster-add" type="button" data-action="new-hero">' + icon('plus') + '从模板或空白新建</button>' +
      '</div>' +
    '</aside>';
    return head + '<div class="hero-layout">' + rosterHTML + (hero ? heroSheetHTML(hero) : '') + '</div>';
  }

  /* ------------------------------ template modal ---------------------------- */

  function templatesModalHTML() {
    var cards = FU.TEMPLATES.map(function (t) {
      var p = t.preview;
      return '<button class="template-card" type="button" data-action="use-template" data-template-id="' + esc(t.id) + '">' +
        '<span class="template-head"><span class="template-name">' + esc(t.name) + '</span><span class="template-tag">' + esc(t.tag) + '</span></span>' +
        '<span class="template-blurb">' + esc(t.blurb) + '</span>' +
        '<span class="template-stats">' + chip('HP ' + p.maxHp, 'forest') + chip('MP ' + p.maxMp, 'blue') + chip('物防 ' + p.pdef, 'gold') + chip('魔防 ' + p.mdef, 'gold') + chip('先攻 ' + signed(p.init), 'muted') + chip('钱包 ' + p.wallet + ' z', 'muted') + '</span>' +
      '</button>';
    }).join('');
    return '<div class="modal-layer" data-action="modal-backdrop"><div class="modal-panel template-panel" role="dialog" aria-modal="true" aria-label="选择英雄模板">' +
      '<div class="modal-head"><div><div class="modal-kicker">QUICK START</div><div class="modal-title">从模板创建英雄</div><div class="modal-sub">每个模板都已经配好职业、属性、装备和法术；选中后还可以在编辑器里随意调整。</div></div>' +
        '<button class="modal-close" type="button" data-action="modal-close" aria-label="关闭">' + icon('x') + '</button></div>' +
      '<div class="modal-body"><div class="template-grid">' + cards +
        '<button class="template-blank" type="button" data-action="new-hero-blank"><span class="quick-icon">' + icon('plus') + '</span><span><b>从空白开始</b><span>不使用模板，按自己的节奏填写身份、职业与装备。</span></span></button>' +
      '</div></div>' +
      '<div class="modal-foot"><span class="card-note">模板只是起点。装备的「E」标记表示需要相应职业训练，保存前编辑器会提示未受训的搭配。</span>' +
        '<div class="btn-group"><button class="btn btn-ghost" type="button" data-action="modal-close">取消</button></div></div>' +
    '</div></div>';
  }

  /* ------------------------------ hero editor ------------------------------ */

  function setText(selector, value) {
    var el = $(selector);
    if (el) el.textContent = String(value);
  }

  function editorSectionHeadHTML(title, hint) {
    return '<div class="editor-section-head"><div><h3>' + esc(title) + '</h3>' + (hint ? '<p>' + hint + '</p>' : '') + '</div></div>';
  }

  function editorSubText(clean, d) {
    return (clean.name || '未命名英雄') + ' · 等级 ' + d.level + ' · 预算 ' + d.budget + ' z';
  }

  function draftPreviewHTML(d) {
    function stat(label, value) {
      return '<span class="draft-stat"><b>' + esc(String(value)) + '</b> ' + esc(label) + '</span>';
    }
    return [
      stat('HP', d.maxHp), stat('MP', d.maxMp), stat('IP', d.maxIp),
      stat('物防', d.pdef), stat('魔防', d.mdef), stat('先攻', signed(d.init)),
      stat('钱包', d.wallet + ' z')
    ].join('');
  }

  function editorStatusHTML(clean) {
    var warnings = FU.heroWarnings(clean);
    if (!warnings.length) return '<span class="ok-pill">' + icon('check', 'icon-sm') + ' 没有规则警告</span>';
    return '<div class="warn-list">' + warnings.map(function (w) { return '<span class="warn-pill">' + esc(w) + '</span>'; }).join('') + '</div>';
  }

  function updateEditorLive() {
    if (!ui.editor) return;
    var ed = ui.editor;
    ed.dirty = true;
    var clean = normalizeHeroState(FU.clone(ed.draft));
    var d = FU.deriveHero(clean);
    var preview = $('#editor-preview');
    if (preview) preview.innerHTML = draftPreviewHTML(d);
    setText('#editor-head-sub', editorSubText(clean, d));
    var status = $('#editor-status');
    if (status) status.innerHTML = editorStatusHTML(clean);
    setText('#editor-count-classes', ed.draft.classes.length);
    setText('#editor-count-skills', ed.draft.spells.length + ed.draft.heroicSkills.length + ed.draft.quirks.length);
    setText('#editor-count-arcana', ed.draft.arcana.length + ed.draft.inventions.length);
    setText('#editor-count-bonds', ed.draft.bonds.length);
    setText('#editor-spent', d.spent);
    setText('#editor-budget', d.budget);
    setText('#editor-wallet', d.wallet);
    setText('#editor-funds-label', d.startingFunds);
    setText('#editor-extra-note', '当前额外花费 ' + d.extraSpend + ' z。');
    setText('#editor-budget-left', d.spent > d.budget ? '超出预算 ' + (d.spent - d.budget) + ' z' : '预算结余 ' + (d.budget - d.spent) + ' z');
    var bar = $('#editor-budget-bar');
    if (bar) bar.style.width = Math.min(100, Math.max(0, d.budget > 0 ? d.spent / d.budget * 100 : 0)) + '%';
    setText('#editor-spell-count', '已选 ' + ed.draft.spells.length + ' 个');
    setText('#editor-selected-skill-count', '已选 ' + (ed.draft.heroicSkills.length + ed.draft.quirks.length) + ' 项');
  }

  function editorBasicHTML(ed, clean, d) {
    var a = ed.draft.attrs || {};
    var themeNames = FU.THEMES.map(function (t) { return t.name; });
    if (ed.draft.theme && themeNames.indexOf(ed.draft.theme) < 0) themeNames.push(ed.draft.theme);
    var themeOpts = '<option value="">尚未选择主题</option>' + themeNames.map(function (name) {
      return '<option value="' + esc(name) + '"' + (name === ed.draft.theme ? ' selected' : '') + '>' + esc(name) + '</option>';
    }).join('');
    var attrs = FU.ATTR_KEYS.map(function (key) {
      var def = FU.ATTRS[key];
      var cur = Number(a[key]) || 8;
      var buttons = FU.DIE_STEPS.map(function (die) {
        return '<button class="seg-btn' + (die === cur ? ' active' : '') + '" type="button" data-action="editor-attr" data-attr="' + key + '" data-die="' + die + '" aria-pressed="' + (die === cur ? 'true' : 'false') + '">d' + die + '</button>';
      }).join('');
      return '<div class="field"><div class="field-label">' + esc(def.upper) + ' · ' + esc(def.name) + '</div><div class="segmented" role="group" aria-label="' + esc(def.name) + '属性骰">' + buttons + '</div>' +
        (def.blurb ? '<div class="field-hint">' + esc(def.blurb) + '</div>' : '') + '</div>';
    }).join('');
    var combatWarn = (!ed.isNew && heroInCombat(ed.heroId)) ?
      '<div class="alert alert-warn mb-16">' + icon('alert') + '<div>该英雄正在一场冲突中：这里的改动不会改变当前战斗单位，将在下一场冲突生效。</div></div>' : '';
    return editorSectionHeadHTML('身份与属性', '姓名是唯一的必填项。当前总职业等级为 <b>' + d.level + '</b> 级；等级在「职业」页通过分配技能等级调整。') +
      combatWarn +
      '<div class="form-grid">' +
        '<div class="field"><label class="field-label" for="editor-name">英雄姓名 <span aria-hidden="true">*</span></label><input class="input" id="editor-name" type="text" maxlength="40" value="' + esc(ed.draft.name) + '" placeholder="例如：卡米拉·晨星" data-input="editor-field" data-field="name" autocomplete="off" aria-required="true"></div>' +
        '<div class="field"><label class="field-label" for="editor-theme">主题</label><select class="select" id="editor-theme" data-change="editor-field" data-field="theme">' + themeOpts + '</select><div class="field-hint">主题是推动角色前进的力量，也是物语点的扮演抓手。</div></div>' +
        '<div class="field span-2"><label class="field-label" for="editor-identity">身份</label><input class="input" id="editor-identity" type="text" maxlength="80" value="' + esc(ed.draft.identity) + '" placeholder="一句话说清 TA 是谁，例如：被星辉选中的流浪骑士" data-input="editor-field" data-field="identity" autocomplete="off"></div>' +
        '<div class="field span-2"><label class="field-label" for="editor-origin">出身</label><input class="input" id="editor-origin" type="text" maxlength="80" value="' + esc(ed.draft.origin) + '" placeholder="例如：没落骑士领的次子" data-input="editor-field" data-field="origin" autocomplete="off"></div>' +
      '</div>' +
      editorSectionHeadHTML('属性骰', '四项属性使用 d6 / d8 / d10 / d12。检定通常掷两项属性骰并相加；双骰点数相同且不低于 6 时是大成功，双 1 是大失败。') +
      '<div class="form-grid">' + attrs + '</div>' +
      editorSectionHeadHTML('角色记录', '写下背景、目标或任何想提醒自己的事。这些文字只保存在本地。') +
      '<div class="form-grid"><div class="field span-2"><label class="field-label" for="editor-notes">背景与备注</label><textarea class="textarea" id="editor-notes" rows="4" placeholder="背景故事、目标、怪癖，或者下一次想尝试的剧情……" data-input="editor-field" data-field="notes">' + esc(ed.draft.notes) + '</textarea></div></div>';
  }

  function classSourceList() {
    var list = Array.isArray(D.classSources) && D.classSources.length ? D.classSources.slice() : [];
    if (!list.length) {
      D.classes.forEach(function (c) {
        var src = c.source || '核心规则书';
        if (list.indexOf(src) < 0) list.push(src);
      });
    }
    return list;
  }

  function classSourceOf(cd) {
    return (cd && cd.source) || '核心规则书';
  }

  function classSourceChipKind(source) {
    return sourceChipKind(source);
  }

  function heroSkillSourceKind(source) {
    return sourceChipKind(source);
  }

  function sourceChipKind(source) {
    if (source === '高度奇幻' || source === '史诗奇幻') return 'gold';
    if (source === '科技奇幻') return 'blue';
    if (source === '自然奇幻') return 'forest';
    if (source === '奖励内容' || source === '节日扩展' || source === '万圣节' || source === '圣诞节') return 'wine';
    return 'muted';
  }

  function nonMasteredCount(classes) {
    return (classes || []).filter(function (c) { return FU.classLevel(c) < 10; }).length;
  }

  function classCardHTML(ed, entry, index) {
    var cd = FU.classByName.get(entry.name);
    if (!cd) return '';
    var ranks = entry.ranks || {};
    var total = 0;
    cd.skills.forEach(function (sk) { total += Number(ranks[sk.name]) || 0; });
    var maxTotal = 10; /* 每个职业最多 10 级，与 core 的归一化保持一致 */
    var meta = [chip('来源 · ' + classSourceOf(cd), classSourceChipKind(cd.source))];
    fixedShort(cd.fixed).forEach(function (t) { meta.push(chip(t, 'gold')); });
    if (entry.option) {
      var opt = (cd.options || []).filter(function (o) { return o.key === entry.option; })[0];
      if (opt) meta.push(chip(opt.label || ('自选 ' + opt.key), 'blue'));
    }
    (cd.training || []).forEach(function (t) { meta.push(chip('训练 · ' + t, 'muted')); });
    if (cd.ritual) meta.push(chip('可举行仪式', 'muted'));
    if (cd.engineering) meta.push(chip('可进行工程', 'muted'));
    if (!meta.length) meta.push(chip('无固定增益', 'muted'));
    var free = trimSlash(cd.freeText);
    var optionRow = '';
    if ((cd.options || []).length) {
      optionRow = '<div class="option-row"><span class="option-label">自选增益：</span>' + cd.options.map(function (o) {
        var active = entry.option === o.key;
        return '<button class="seg-btn' + (active ? ' active' : '') + '" type="button" data-action="editor-class-option" data-class-index="' + index + '" data-option="' + esc(o.key) + '" aria-pressed="' + (active ? 'true' : 'false') + '">' + esc(o.label || o.key) + '</button>';
      }).join('') + '</div>';
    }
    var skills = cd.skills.map(function (sk, skIndex) {
      var rank = Number(ranks[sk.name]) || 0;
      var canMinus = rank > 0;
      var canPlus = rank < sk.max && total < maxTotal;
      return '<div class="skill-row">' +
        '<div class="skill-info"><div class="skill-name">' + esc(sk.name) + (rank > 0 ? ' ' + tag('Lv.' + rank, 'gold') : '') + '</div><div class="skill-desc">' + esc(clip(sk.desc, 150)) + '</div></div>' +
        '<div class="skill-ctrl"><span class="skill-max">上限 ' + sk.max + '</span>' +
          '<div class="stepper"><button class="step-btn" type="button" data-action="editor-skill" data-class-index="' + index + '" data-skill-index="' + skIndex + '" data-delta="-1" aria-label="降低 ' + esc(sk.name) + '"' + (canMinus ? '' : ' disabled') + '>' + icon('minus', 'icon-sm') + '</button>' +
          '<span class="step-value" aria-live="polite">' + rank + '</span>' +
          '<button class="step-btn" type="button" data-action="editor-skill" data-class-index="' + index + '" data-skill-index="' + skIndex + '" data-delta="1" aria-label="提升 ' + esc(sk.name) + '"' + (canPlus ? '' : ' disabled') + '>' + icon('plus', 'icon-sm') + '</button></div>' +
        '</div>' +
      '</div>';
    }).join('');
    return '<div class="class-card">' +
      '<div class="class-card-head"><div><div class="class-card-title">' + esc(entry.name) + '</div><div class="class-card-meta">' + meta.join('') + '</div></div>' +
        '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><span class="class-level">职业等级 ' + total + ' / ' + maxTotal + (total >= maxTotal ? ' · 已精通' : '') + '</span><button class="btn btn-ghost btn-sm" type="button" data-action="editor-remove-class" data-class-index="' + index + '">' + icon('trash', 'icon-sm') + ' 移除</button></div></div>' +
      (free ? '<div class="field-hint mt-8">' + esc(free) + '</div>' : '') +
      optionRow +
      skills +
    '</div>';
  }

  function resourceKindNames(kind) {
    return (D.resources || []).filter(function (r) { return r.kind === kind; }).map(function (r) { return r.name; });
  }

  function resourceChipRow(key, kind) {
    var ed = ui.editor;
    var list = (ed && ed.draft.resources && ed.draft.resources[key]) || [];
    return resourceKindNames(kind).map(function (name) {
      var active = list.indexOf(name) >= 0;
      return '<button class="seg-btn' + (active ? ' active' : '') + '" type="button" data-action="editor-resource-toggle" data-key="' +
        key + '" data-name="' + esc(name) + '" aria-pressed="' + (active ? 'true' : 'false') + '">' + esc(name) + '</button>';
    }).join('');
  }

  function resourceNumberHTML(key, label, value, max) {
    var id = 'resource-' + key.replace('.', '-');
    return '<div class="resource-number-row"><label for="' + id + '">' + esc(label) + '</label>' +
      '<input id="' + id + '" class="input resource-number" type="number" min="0" max="' + max + '" step="1" data-input="editor-resource-number" data-key="' +
      key + '" value="' + (Number(value) || 0) + '"></div>';
  }

  function editorResourcesHTML(ed) {
    var hero = ed.draft;
    var has = {};
    (hero.classes || []).forEach(function (c) { has[c.name] = true; });
    var r = hero.resources || {};
    var blocks = [];
    function chipBlock(title, kind, key, hint) {
      var row = resourceChipRow(key, kind);
      if (!row) return;
      blocks.push('<div class="resource-block"><div class="resource-block-head"><b>' + esc(title) + '</b>' +
        (hint ? '<span class="field-hint">' + esc(hint) + '</span>' : '') + '</div>' +
        '<div class="segmented resource-chips">' + row + '</div></div>');
    }
    if (has['符印使']) chipBlock('符印（已学会）', '符印', 'sigils', '每级「符印术」学习 2 个；同一生物同时最多承受 1 个符印。');
    if (has['咏唱师']) {
      chipBlock('调式（已学会）', '调式', 'tones', '使用魔法咏唱时选择 1 个调式与 1 个音色。');
      chipBlock('音色（已学会）', '音色', 'timbres');
    }
    if (has['舞者']) chipBlock('舞蹈（已学会）', '舞蹈', 'dances');
    if (has['变种人']) chipBlock('野兽形态（已选择）', '野兽形态', 'beastForms');
    if (has['园艺师']) chipBlock('花园中的魔种', '魔种', 'seeds', '魔种的「生长命刻」刻度效果见资料库。');
    if (has['念力师']) {
      chipBlock('念力天赋（已学会）', '念力天赋', 'psychicGifts', '每个触发事件只能选择 1 种天赋；每次使用后脑波命刻填充 1 格。');
      blocks.push('<div class="resource-block"><div class="resource-block-head"><b>脑波命刻</b><span class="field-hint">每场冲突开始时清空；使用时 MP 消耗为 5 + 已填充格数 × 5。</span></div>' +
        resourceNumberHTML('brainClock', '已填充格数（0–4）', r.brainClock, 4) + '</div>');
    }
    if (has['死灵法师']) {
      blocks.push('<div class="resource-block"><div class="resource-block-head"><b>悼亡点</b><span class="field-hint">上限 = 「超越死亡领域」技能等级 + 1；生命值降至 0 时失去所有悼亡点。</span></div>' +
        resourceNumberHTML('necroPoints', '当前悼亡点', r.necroPoints, 999) + '</div>');
    }
    if (has['商人']) {
      blocks.push('<div class="resource-block"><div class="resource-block-head"><b>贸易点</b><span class="field-hint">上限 = 「贸易之风」技能等级 + 3；休息时按规则书获得。</span></div>' +
        resourceNumberHTML('tradePoints', '当前贸易点', r.tradePoints, 999) + '</div>');
    }
    if (has['美食家']) {
      var ing = r.ingredients || {};
      blocks.push('<div class="resource-block"><div class="resource-block-head"><b>食材</b><span class="field-hint">按口味计数；「万能」可当作任意口味。制作菜肴时按资料库的 15 个口味组合选用。</span></div>' +
        '<div class="resource-ingredient-grid">' + Object.keys(FU.FOOD_INGREDIENT_LABELS).map(function (k) {
          return resourceNumberHTML('ingredients.' + k, FU.FOOD_INGREDIENT_LABELS[k], ing[k], 99);
        }).join('') + '</div></div>');
    }
    if (has['唤灵师']) {
      blocks.push('<div class="field-hint resource-hint">祈唤不单独学习：解锁条件由「祈唤」技能的等级决定（1 级元素爆发、2 级元素诅咒、3 级其余祈唤），列表见资料库「职业资源」。</div>');
    }
    if (has['修补匠']) {
      var gd = r.gadgets || {};
      var gRank = 0;
      (hero.classes || []).forEach(function (c) { if (c.name === '修补匠') gRank = Number(c.ranks && c.ranks['小工具']) || 0; });
      var gRows = FU.GADGET_TYPES.map(function (t) {
        var tier = Number(gd[t.key]) || 0;
        return '<div class="gadget-row"><span class="gadget-name">' + esc(t.label) + '</span>' +
          '<div class="segmented resource-chips">' + FU.GADGET_TIER_LABELS.map(function (label, i) {
            return '<button class="seg-btn' + (tier === i ? ' active' : '') + '" type="button" data-action="editor-resource-gadget" data-key="' +
              t.key + '" data-tier="' + i + '" aria-pressed="' + (tier === i ? 'true' : 'false') + '">' + esc(label) + '</button>';
          }).join('') + '</div></div>';
      }).join('');
      var gWarn = FU.gadgetMismatchText(r, gRank);
      blocks.push('<div class="resource-block"><div class="resource-block-head"><b>小工具（装置增益）</b>' +
        '<span class="field-hint">每级「小工具」选 1 项：新类型的「基础」、已有「基础」的「进阶」、已有「进阶」的「顶级」。已选 ' +
        FU.gadgetPicks(r) + ' 项 / 小工具 ' + gRank + ' 级。</span></div>' +
        '<div class="gadget-grid">' + gRows + '</div>' +
        (gWarn ? '<div class="field-hint gadget-warn">' + esc(gWarn) + '</div>' : '') +
        '<div class="field-hint">增益原文见资料库「职业资源」→ 修补匠 · 小工具。</div></div>');
    }
    return '<div class="divider mt-20"></div>' +
      editorSectionHeadHTML('职业资源记录', '记录各职业专属的附表资源与数值池；只做记录与展示，不自动结算规则。完整的符印 / 舞蹈 / 调式 / 音色 / 魔种 / 祈唤列表见资料库「职业资源」页签。') +
      (blocks.length ? blocks.join('') : '<div class="field-hint">当前职业没有可记录的附表资源（阿尔卡纳与造物分别在「阿尔卡纳与造物」页签记录）。</div>');
  }

  function editorClassesHTML(ed) {
    var used = {};
    ed.draft.classes.forEach(function (entry) { used[entry.name] = true; });
    var unused = FU.classList.filter(function (c) { return !used[c.name]; });
    var cards = ed.draft.classes.map(function (entry, i) { return classCardHTML(ed, entry, i); }).join('');
    var addRow = '';
    var nonMastered = nonMasteredCount(ed.draft.classes);
    var ruleHint = '起始规则建议以 2–3 个职业开始；非精通职业最多 3 个（职业等级达到 10 才算精通）。';
    if (nonMastered >= 3) {
      addRow = '<div class="field-hint mt-12">' + esc(ruleHint) + '你目前有 3 个非精通职业：先把其中一个练到 10 级，或移除一个，再添加新职业。</div>';
    } else if (unused.length) {
      var groups = classSourceList().map(function (src) {
        var list = unused.filter(function (c) { return classSourceOf(c) === src; });
        if (!list.length) return '';
        return '<optgroup label="' + esc(src) + '">' + list.map(function (c) {
          return '<option value="' + esc(c.name) + '">' + esc(c.name) + '</option>';
        }).join('') + '</optgroup>';
      }).join('');
      addRow = '<div class="class-add-row"><select class="select" id="editor-class-select" aria-label="选择要添加的职业">' +
        '<option value="">选择要添加的职业…</option>' + groups + '</select>' +
        '<button class="btn btn-soft" type="button" data-action="editor-add-class">' + icon('plus', 'icon-sm') + ' 添加职业</button></div>' +
        '<div class="field-hint mt-8">' + esc(ruleHint) + '当前非精通职业 ' + nonMastered + ' / 3。</div>';
    }
    var body = cards || '<div class="soft-empty"><p>还没有选择职业。先添加一个职业，再用 + / − 分配每个技能的等级。</p></div>';
    return editorSectionHeadHTML('职业与技能等级', '每个职业的技能等级之和不能超过 10 级；总职业等级就是英雄等级。起始建议 2–3 个职业，非精通职业最多 3 个。每张职业卡都标了来源扩展，供你和 GM 核对。') +
      body + addRow +
      '<div class="field-hint mt-12">技能的具体效果都在资料库里，装备编辑器里的人也可以之后随时回来重新分配等级。</div>' +
      editorResourcesHTML(ed);
  }

  function weaponOptionLabel(w) {
    return w.name + ' · ' + w.cost + ' z · ' + (w.hands === 2 ? '双手' : '单手') + ' · ' + w.range + (w.exclusive && w.req ? ' · 需' + w.req + '训练' : '');
  }

  function armorOptionLabel(a) {
    if (a.name === '无甲') return '无甲 · 物防 = 灵巧骰，魔防 = 洞察骰';
    var parts = [a.name, a.cost + ' z'];
    parts.push(a.pdefMode === 'fixed' ? '固定物防 ' + a.pdefFixed : '物防 +' + a.pdefBonus);
    parts.push('魔防 +' + (a.mdefBonus || 0));
    parts.push('先攻 ' + signed(a.init || 0));
    if (a.exclusive && a.req) parts.push('需' + a.req + '训练');
    return parts.join(' · ');
  }

  function shieldOptionLabel(s) {
    return s.name + ' · ' + s.cost + ' z · 物防 +' + (s.pdefBonus || 0) + ' · 魔防 +' + (s.mdefBonus || 0) + (s.exclusive && s.req ? ' · 需' + s.req + '训练' : '');
  }

  function accessoryOptionLabel(a) {
    var text = a.name + ' · ' + (a.cost || 0) + ' z';
    var traits = trimSlash(a.traits);
    if (traits) text += ' · ' + (traits.length > 26 ? traits.slice(0, 26) + '…' : traits);
    return text;
  }

  function gearKindName(kind) {
    return kind === 'weapon' ? '武器' : kind === 'armor' ? '防具' : kind === 'shield' ? '盾牌' : '饰品';
  }

  function gearOptionLabel(kind, item) {
    if (kind === 'weapon') return weaponOptionLabel(item);
    if (kind === 'armor') return armorOptionLabel(item);
    if (kind === 'shield') return shieldOptionLabel(item);
    return accessoryOptionLabel(item);
  }

  function gearOptionItemHTML(kind, item, selected, training) {
    var untrained = item.exclusive && item.req && training.indexOf(item.req) < 0;
    var disabled = untrained && item.name !== selected;
    return '<option value="' + esc(item.name) + '"' + (item.name === selected ? ' selected' : '') + (disabled ? ' disabled' : '') + '>' +
      esc(gearOptionLabel(kind, item)) + (untrained && item.name === selected ? '（未受训）' : '') + '</option>';
  }

  function gearOptionsHTML(kind, selected, ctx) {
    var c = ctx || {};
    var training = c.training || [];
    var g = c.gear || {};
    var allowedHands = c.allowedHands || 0;
    var emptyLabel = kind === 'weapon' ? (allowedHands === 1 ? '未装备副手武器' : '未装备武器') : kind === 'shield' ? '未装备盾牌' : kind === 'accessory' ? '未佩戴饰品' : '';
    var catalog = FU.equipmentList.filter(function (e) { return e.kind === kind; });
    function handOk(e) { return kind !== 'weapon' || allowedHands === 0 || e.hands === 1; }
    var base = catalog.filter(function (e) { return e.buyable && handOk(e); });
    var rare = catalog.filter(function (e) { return e.rare === true && handOk(e); });
    var improvised = kind === 'weapon'
      ? catalog.filter(function (e) { return !e.buyable && !e.rare && e.name !== '徒手打击' && handOk(e); })
      : [];
    var custom = (Array.isArray(g.customItems) ? g.customItems : []).filter(function (e) { return e && e.kind === kind && handOk(e); });
    var out = emptyLabel ? '<option value="">' + esc(emptyLabel) + '</option>' : '';
    if (kind === 'armor') {
      var unarmored = catalog.filter(function (e) { return e.name === '无甲'; })[0];
      if (unarmored) out += gearOptionItemHTML('armor', unarmored, selected, training);
      base = base.filter(function (e) { return e.name !== '无甲'; });
    }
    function group(label, list) {
      if (!list.length) return '';
      return '<optgroup label="' + label + '">' + list.map(function (it) { return gearOptionItemHTML(kind, it, selected, training); }).join('') + '</optgroup>';
    }
    out += group('基础装备', base);
    if (kind === 'weapon') out += group('临时武器', improvised);
    out += group(kind === 'accessory' ? '稀有饰品' : '稀有装备', rare);
    out += group('自制装备', custom);
    if (selected) {
      var known = base.concat(rare, custom, improvised).some(function (it) { return it.name === selected; }) || (kind === 'armor' && selected === '无甲');
      if (!known) out += '<option value="' + esc(selected) + '" selected>当前：' + esc(selected) + '</option>';
    }
    return out;
  }

  /* --------------------------- equipment workshop -------------------------- */

  function workshopTraitCatalog(kind) {
    if (!FU.traitCatalogs) return [];
    return kind === 'weapon' ? FU.traitCatalogs.weapon : kind === 'accessory' ? FU.traitCatalogs.accessory : FU.traitCatalogs.armor;
  }

  function workshopTraitOf(kind, id) {
    return workshopTraitCatalog(kind).filter(function (t) { return t.id === id; })[0] || null;
  }

  function syncWorkshopTrait(spec) {
    var t = workshopTraitOf(spec.kind, spec.traitId);
    if (!t || !t.param) { spec.p1 = ''; spec.p2 = ''; return; }
    var opts = FU.traitParamOptions(t.param);
    if (opts.indexOf(spec.p1) < 0) spec.p1 = opts[0] || '';
    if (t.param === 'dmg2' || t.param === 'species2') {
      if (opts.indexOf(spec.p2) < 0 || spec.p2 === spec.p1) {
        spec.p2 = opts.filter(function (o) { return o !== spec.p1; })[0] || spec.p1;
      }
    } else {
      spec.p2 = '';
    }
  }

  function defaultWorkshopSpec(kind) {
    var k = ['weapon', 'armor', 'shield', 'accessory'].indexOf(kind) >= 0 ? kind : 'weapon';
    var spec = {
      kind: k, name: '', base: '', damageType: '物理', hands: 1, hitPlus: 0, hrPlus: 0,
      attrs: ['DEX', 'MIG'], traitId: '', p1: '', p2: '', traitName: '', traitText: '', traitCost: 0
    };
    if (k === 'weapon') {
      var wb = FU.weaponByName.get('青铜剑') || FU.equipmentList.filter(function (e) { return e.kind === 'weapon' && e.buyable; })[0];
      if (wb) { spec.base = wb.name; spec.hands = wb.hands; spec.attrs = (wb.attrs || ['DEX', 'MIG']).slice(); }
      spec.damageType = '物理';
    } else if (k === 'armor') {
      var ab = FU.equipmentList.filter(function (e) { return e.kind === 'armor' && e.buyable && e.name !== '无甲'; })[0];
      spec.base = ab ? ab.name : '';
    } else if (k === 'shield') {
      var sb = FU.equipmentList.filter(function (e) { return e.kind === 'shield' && e.buyable; })[0];
      spec.base = sb ? sb.name : '';
    } else {
      spec.traitId = workshopTraitOf('accessory', 'initiative') ? 'initiative' : ((workshopTraitCatalog('accessory')[0] || {}).id || '');
    }
    syncWorkshopTrait(spec);
    return spec;
  }

  function workshopTraitOptionsHTML(spec) {
    var cat = workshopTraitCatalog(spec.kind);
    var out = spec.kind === 'accessory' ? '' : '<option value="">不添加特性</option>';
    var groups = [];
    cat.forEach(function (t) { var gn = t.group || '特性'; if (groups.indexOf(gn) < 0) groups.push(gn); });
    groups.forEach(function (gn) {
      out += '<optgroup label="' + esc(gn) + '">' + cat.filter(function (t) { return (t.group || '特性') === gn; }).map(function (t) {
        return '<option value="' + esc(t.id) + '"' + (t.id === spec.traitId ? ' selected' : '') + '>' + esc(t.name + ' · ' + t.cost + ' z') + '</option>';
      }).join('') + '</optgroup>';
    });
    out += '<optgroup label="自定义"><option value="custom"' + (spec.traitId === 'custom' ? ' selected' : '') + '>自定义特性（自行填写效果与加价）</option></optgroup>';
    return out;
  }

  function workshopPreviewHTML(ed) {
    var spec = ed.workshop ? ed.workshop.spec : null;
    if (!spec) return '';
    var res = FU.designItem(spec);
    if (!res.ok) {
      return '<div class="alert alert-warn">' + icon('alert') + '<div><b>还不能保存</b><p>' + esc(res.error || '请完善设计参数。') + '</p></div></div>';
    }
    var item = res.item;
    var rows = (res.breakdown || []).map(function (b) {
      return '<div class="workshop-row"><span>' + esc(b.label) + '</span><b>' + (b.amount >= 0 ? '+' : '') + b.amount + ' z</b></div>';
    }).join('');
    var notes = [];
    if (item.exclusive) notes.push('本品为职业' + (item.kind === 'weapon' ? '武器' : '装备') + '：需要「' + esc(item.req || '对应') + '」训练才能装备；最终伤害加值达到 +10 的武器会自动视为职业武器。');
    notes.push('稀有与自制装备默认不计入初始装备预算；获取方式与实际花费由桌边决定，也可在装备页的「预算口径」里勾选计入。');
    notes.push('数值型特性（物防、魔防、先攻、命中、施法）会自动计入派生；抗性、免疫与条件类效果只以文字呈现，由桌边结算。');
    return compGearCard(item) +
      '<div class="workshop-rows">' + rows + '<div class="workshop-row workshop-total"><span>合计</span><b>' + item.cost + ' z</b></div></div>' +
      '<ul class="workshop-notes">' + notes.map(function (n) { return '<li>' + n + '</li>'; }).join('') + '</ul>';
  }

  function workshopHTML(ed) {
    var spec = ed.workshop.spec;
    var kind = spec.kind;
    var editing = ed.workshop.editing >= 0;
    var kindOptions = [['weapon', '武器'], ['armor', '防具'], ['shield', '盾牌'], ['accessory', '饰品']].map(function (k) {
      return '<option value="' + k[0] + '"' + (kind === k[0] ? ' selected' : '') + '>' + k[1] + '</option>';
    }).join('');
    function field(label, id, control, hint) {
      return '<div class="field"><label class="field-label" for="' + id + '">' + label + '</label>' + control +
        (hint ? '<div class="field-hint">' + hint + '</div>' : '') + '</div>';
    }
    var baseField = '';
    if (kind === 'weapon') {
      var wbases = FU.equipmentList.filter(function (e) { return e.kind === 'weapon' && e.buyable; });
      baseField = field('基底武器', 'workshop-base', '<select class="select" id="workshop-base" data-change="workshop-field" data-field="base">' +
        wbases.map(function (b) {
          return '<option value="' + esc(b.name) + '"' + (b.name === spec.base ? ' selected' : '') + '>' +
            esc(b.name + ' · ' + b.cost + ' z · ' + (b.hands === 2 ? '双手' : '单手') + ' · ' + (b.attrs || []).join('+') + ' · 命中' + signed(b.hitBonus || 0) + ' / 伤害' + signed(b.hrBonus || 0)) + '</option>';
        }).join('') + '</select>', '基底只能从规则书的基础武器中选，且不能是徒手或临时武器。');
    } else if (kind === 'armor' || kind === 'shield') {
      var bases = FU.equipmentList.filter(function (e) { return e.kind === kind && e.buyable && e.name !== '无甲'; });
      baseField = field('基底' + (kind === 'shield' ? '盾牌' : '防具'), 'workshop-base', '<select class="select" id="workshop-base" data-change="workshop-field" data-field="base">' +
        bases.map(function (b) {
          return '<option value="' + esc(b.name) + '"' + (b.name === spec.base ? ' selected' : '') + '>' + esc(gearOptionLabel(kind, b)) + '</option>';
        }).join('') + '</select>');
    } else {
      baseField = '<div class="field"><div class="field-label">基底</div><div class="field-hint">饰品没有基础版本：选择 1 个特性，参考价格就是该特性的价格（规则书 p.284–285）。</div></div>';
    }
    var nameField = field('装备名称（可选）', 'workshop-name', '<input class="input" id="workshop-name" type="text" maxlength="60" value="' + esc(spec.name || '') + '" data-input="workshop-field" data-field="name" placeholder="例如：星陨长剑">', '留空时自动命名为「自制」+ 基底名或特性名；重名会自动追加「·自制」。');
    var weaponFields = '';
    if (kind === 'weapon') {
      var base0 = FU.weaponByName.get(spec.base) || { attrs: ['DEX', 'MIG'], hitBonus: 0 };
      var canHit = !(Number(base0.hitBonus) > 0);
      var dmgOpts = ['物理'].concat(FU.DESIGN_DAMAGE_TYPES).map(function (dm) {
        return '<option value="' + dm + '"' + (dm === spec.damageType ? ' selected' : '') + '>' + dm + '</option>';
      }).join('');
      var attrOpts = function (sel) {
        return FU.DESIGN_ATTRS.map(function (a) { return '<option value="' + a + '"' + (a === sel ? ' selected' : '') + '>' + a + '</option>'; }).join('');
      };
      weaponFields =
        field('伤害类型', 'workshop-dmg', '<select class="select" id="workshop-dmg" data-change="workshop-field" data-field="damageType">' + dmgOpts + '</select>', '改为非物理伤害：+100 z。') +
        field('持握方式', 'workshop-hands', '<select class="select" id="workshop-hands" data-change="workshop-field" data-field="hands"><option value="1"' + (Number(spec.hands) === 1 ? ' selected' : '') + '>单手</option><option value="2"' + (Number(spec.hands) === 2 ? ' selected' : '') + '>双手</option></select>', '双手基底改单手：伤害 −4；单手基底改双手（格斗、匕首、投掷武器除外）：伤害 +4。') +
        field('命中属性 ①', 'workshop-attr1', '<select class="select" id="workshop-attr1" data-change="workshop-field" data-field="attr1">' + attrOpts((spec.attrs || [])[0] || 'DEX') + '</select>') +
        field('命中属性 ②', 'workshop-attr2', '<select class="select" id="workshop-attr2" data-change="workshop-field" data-field="attr2">' + attrOpts((spec.attrs || [])[1] || 'MIG') + '</select>', '两栏选择同一属性 → 单一属性，价格 +50 z。') +
        '<div class="field"><div class="field-label">数值调整</div><div class="workshop-checks">' +
          '<label class="workshop-check' + (canHit ? '' : ' is-disabled') + '"><input type="checkbox" data-change="workshop-field" data-field="hitPlus"' + (spec.hitPlus ? ' checked' : '') + (canHit ? '' : ' disabled') + '> 命中检定 +1（+100 z）</label>' +
          '<label class="workshop-check"><input type="checkbox" data-change="workshop-field" data-field="hrPlus"' + (spec.hrPlus ? ' checked' : '') + '> 伤害 +4（+200 z）</label>' +
        '</div><div class="field-hint">' + (canHit ? '「命中 +1」只能用于原本没有命中加值的基底。' : '该基底已有命中加值，不能选择「命中 +1」。') + '</div></div>';
    }
    var trait = workshopTraitOf(kind, spec.traitId);
    var traitFields =
      field('特性', 'workshop-trait', '<select class="select" id="workshop-trait" data-change="workshop-field" data-field="traitId">' + workshopTraitOptionsHTML(spec) + '</select>', '每件稀有装备通常是「基底 + 1 个特性」；也可以不选，或改用自定义特性。') +
      (spec.traitId === 'custom'
        ? field('特性名称', 'workshop-trait-name', '<input class="input" id="workshop-trait-name" type="text" maxlength="40" value="' + esc(spec.traitName || '') + '" data-input="workshop-field" data-field="traitName" placeholder="例如：先攻提高">') +
          field('特性效果', 'workshop-trait-text', '<textarea class="textarea" id="workshop-trait-text" rows="2" maxlength="400" data-input="workshop-field" data-field="traitText" placeholder="描述这个特性的效果（仅供展示，不会自动结算）">' + esc(spec.traitText || '') + '</textarea>') +
          field('特性加价（z）', 'workshop-trait-cost', '<input class="input" id="workshop-trait-cost" type="number" min="0" max="99999" step="50" value="' + (Number(spec.traitCost) || 0) + '" data-input="workshop-field" data-field="traitCost">')
        : trait && trait.param
          ? field('特性参数', 'workshop-p1', '<select class="select" id="workshop-p1" data-change="workshop-field" data-field="p1">' +
              FU.traitParamOptions(trait.param).map(function (o) { return '<option value="' + esc(o) + '"' + (o === spec.p1 ? ' selected' : '') + '>' + esc(o) + '</option>'; }).join('') + '</select>') +
            ((trait.param === 'dmg2' || trait.param === 'species2')
              ? field('特性参数 ②', 'workshop-p2', '<select class="select" id="workshop-p2" data-change="workshop-field" data-field="p2">' +
                  FU.traitParamOptions(trait.param).map(function (o) { return '<option value="' + esc(o) + '"' + (o === spec.p2 ? ' selected' : '') + '>' + esc(o) + '</option>'; }).join('') + '</select>', '两个参数不能相同。')
              : '')
          : '');
    return '<div class="workshop-card" id="workshop-card">' +
      '<div class="workshop-head"><div><div class="card-kicker">EQUIPMENT WORKSHOP</div><h3>' + (editing ? '编辑自制装备' : '设计新装备') + ' · ' + gearKindName(kind) + '</h3>' +
        '<p class="field-hint">按核心规则书「设计稀有装备」口径（p.266–287）：选基底、调整数值，再挑一个特性。价格是估算，实际获取由桌边决定。</p></div>' +
        '<button class="btn-icon" type="button" data-action="workshop-close" title="关闭工坊" aria-label="关闭工坊">' + icon('x') + '</button></div>' +
      '<div class="workshop-grid">' +
        '<div class="workshop-form"><div class="form-grid">' +
          field('装备类型', 'workshop-kind', '<select class="select" id="workshop-kind" data-change="workshop-field" data-field="kind"' + (editing ? ' disabled' : '') + '>' + kindOptions + '</select>', editing ? '编辑时不能更改类型；需要另一种类型请关闭后新建。' : '') +
          baseField + nameField + weaponFields + traitFields +
        '</div></div>' +
        '<div class="workshop-preview" id="workshop-preview">' + workshopPreviewHTML(ed) + '</div>' +
      '</div>' +
      '<div class="workshop-actions">' +
        '<button class="btn btn-primary" type="button" data-action="workshop-save" data-equip="1">' + icon('check') + ' 保存并装备</button>' +
        '<button class="btn btn-ghost" type="button" data-action="workshop-save" data-equip="0">仅保存</button>' +
        '<span class="field-hint">成品保存到当前英雄的自制装备中；稀有与自制装备默认不计入初始装备预算（可在装备页「预算口径」勾选计入）。</span>' +
      '</div>' +
    '</div>';
  }

  function updateWorkshopLive() {
    if (!ui.editor || !ui.editor.workshop) return;
    var box = $('#workshop-preview');
    if (box) box.innerHTML = workshopPreviewHTML(ui.editor);
  }

  function uniqueCustomName(base, g, skipIndex) {
    var used = {};
    FU.equipmentList.forEach(function (e) { used[e.name] = true; });
    used['徒手打击'] = true;
    (g && Array.isArray(g.customItems) ? g.customItems : []).forEach(function (it, i) {
      if (i !== skipIndex && it && it.name) used[it.name] = true;
    });
    var name = String(base || '自制装备').trim().slice(0, 52) || '自制装备';
    var guard = 0;
    while (used[name] && guard < 20) {
      name = name.slice(0, 48) + '·自制';
      guard += 1;
    }
    return name;
  }

  function equipGearItem(g, item) {
    if (!Array.isArray(g.weapons)) g.weapons = [];
    if (item.kind === 'weapon') {
      if (item.hands === 2) {
        g.weapons = [item.name];
        return;
      }
      var cur0 = FU.resolveGearItem(g, 'weapon', g.weapons[0]);
      if (!cur0 || cur0.hands === 2) {
        g.weapons = [item.name];
      } else {
        g.weapons = [g.weapons[0], item.name];
      }
    } else if (item.kind === 'armor') {
      g.armor = item.name;
    } else if (item.kind === 'shield') {
      g.shield = item.name;
    } else if (item.kind === 'accessory') {
      g.accessory = item.name;
    }
  }

  function saveWorkshop(equip) {
    var ed = ui.editor;
    if (!ed || !ed.workshop) return;
    var ws = ed.workshop;
    var res = FU.designItem(ws.spec);
    if (!res.ok) {
      toast(res.error || '装备设计还不完整。', 'warn');
      return;
    }
    var item = res.item;
    var g = ed.draft.gear;
    if (!Array.isArray(g.customItems)) g.customItems = [];
    var idx = ws.editing;
    var old = idx >= 0 ? g.customItems[idx] : null;
    var oldName = old ? old.name : '';
    item.name = uniqueCustomName(item.name, g, idx);
    if (item.design) item.design.name = item.name;
    item.custom = true;
    if (idx >= 0) g.customItems[idx] = item; else g.customItems.push(item);
    if (oldName && oldName !== item.name) {
      if (Array.isArray(g.weapons)) g.weapons = g.weapons.map(function (n) { return n === oldName ? item.name : n; });
      if (g.armor === oldName) g.armor = item.name;
      if (g.shield === oldName) g.shield = item.name;
      if (g.accessory === oldName) g.accessory = item.name;
    }
    if (equip) equipGearItem(g, item);
    var clean = normalizeHeroState(FU.clone(ed.draft));
    ed.draft.gear = clean.gear;
    ed.workshop = null;
    markEditorDirty();
    renderModals();
    toast((equip ? '已保存并装备：' : '已保存到自制装备：') + item.name, 'success');
  }

  function editorGearHTML(ed, clean, d) {
    var g = ed.draft.gear || { weapons: [], armor: '无甲', shield: null, accessory: null, customItems: [], startingFunds: 0, extraSpend: 0 };
    if (!Array.isArray(g.customItems)) g.customItems = [];
    var weapons = g.weapons || [];
    var w0 = weapons[0] || '';
    var w0def = FU.resolveGearItem(g, 'weapon', w0);
    var secondAllowed = !!(w0def && w0def.hands === 1);
    var w1 = secondAllowed ? (weapons[1] || '') : '';
    var armor = g.armor || '无甲';
    var shield = g.shield || '';
    var accessory = g.accessory || '';
    var training = d.training || [];
    var ctx = { training: training, gear: g };
    var trainingChips = training.length ? training.map(function (t) { return chip(t, 'forest'); }).join('') : '<span class="muted small">还没有装备训练</span>';
    var funds = Number(g.startingFunds) || 0;
    var extraSpend = Number(g.extraSpend) || 0;
    var barWidth = Math.min(100, Math.max(0, d.budget > 0 ? d.spent / d.budget * 100 : 0));
    var left = d.spent > d.budget ? '超出预算 ' + (d.spent - d.budget) + ' z' : '预算结余 ' + (d.budget - d.spent) + ' z';
    var customList = g.customItems.length ? '<div class="custom-item-list">' + g.customItems.map(function (it, i) {
      return '<div class="custom-item-row"><span class="tag tag-gold">' + esc(gearKindName(it.kind)) + '</span>' +
        '<span class="custom-item-name">' + esc(it.name) + '</span>' +
        '<span class="custom-item-cost">' + (it.cost || 0) + ' z' + (it.trait ? ' · ' + esc(it.trait) : '') + '</span>' +
        '<button class="btn-icon" type="button" data-action="workshop-edit" data-index="' + i + '" title="在工坊中编辑" aria-label="编辑自制装备 ' + esc(it.name) + '">' + icon('edit', 'icon-sm') + '</button>' +
        '<button class="btn-icon danger" type="button" data-action="workshop-remove" data-index="' + i + '" title="删除自制装备" aria-label="删除自制装备 ' + esc(it.name) + '">' + icon('trash', 'icon-sm') + '</button></div>';
    }).join('') + '</div>' : '<div class="field-hint">还没有自制装备。打开下方工坊，按规则书设计稀有武器、防具、盾牌或饰品，成品会跟着这名英雄一起保存。</div>';
    return editorSectionHeadHTML('武器与防具', '装备会改变攻击方式、防御和先攻。带「需 XX 训练」的装备只有具备相应职业训练时才能选用；未受训的现选装备会保留在列表中，方便调整。') +
      '<div class="two-pane">' +
        '<div class="pane"><div class="pane-title"><span>装备栏</span><span class="muted small">' + esc(clean.name || '未命名英雄') + '</span></div>' +
          '<div class="form-grid">' +
            '<div class="field span-2"><label class="field-label" for="editor-weapon0">主手 / 双手武器</label><select class="select" id="editor-weapon0" data-change="editor-gear" data-field="weapon0">' + gearOptionsHTML('weapon', w0, ctx) + '</select><div class="field-hint">徒手打击自动拥有，不占用装备栏；临时武器（0 z）需要用时可随时选上，攻击后按「攻击后损坏」由桌边处理。</div></div>' +
            '<div class="field span-2"><label class="field-label" for="editor-weapon1">副手武器</label><select class="select" id="editor-weapon1" data-change="editor-gear" data-field="weapon1"' + (secondAllowed ? '' : ' disabled') + '>' + gearOptionsHTML('weapon', w1, Object.assign({}, ctx, { allowedHands: 1 })) + '</select><div class="field-hint">' + (secondAllowed ? '主手是单手武器，可以再装备一把单手武器。' : '副手只能再装备一把单手武器；双手武器会占用两个武器位。') + '</div></div>' +
            '<div class="field"><label class="field-label" for="editor-armor">防具</label><select class="select" id="editor-armor" data-change="editor-gear" data-field="armor">' + gearOptionsHTML('armor', armor, ctx) + '</select></div>' +
            '<div class="field"><label class="field-label" for="editor-shield">盾牌</label><select class="select" id="editor-shield" data-change="editor-gear" data-field="shield">' + gearOptionsHTML('shield', shield, ctx) + '</select></div>' +
            '<div class="field span-2"><label class="field-label" for="editor-accessory">饰品（1 个栏位）</label><select class="select" id="editor-accessory" data-change="editor-gear" data-field="accessory">' + gearOptionsHTML('accessory', accessory, ctx) + '</select><div class="field-hint">饰品都是稀有装备；数值型特性（例如先攻 +4、物防/魔防 +1）会自动计入派生，其余效果以文字提示。</div></div>' +
          '</div>' +
          '<div class="field-hint mt-12">' + (secondAllowed ? '更换主手武器后，若新武器为双手，副手会自动卸下。' : '换成单手武器后，就可以选择副手武器了。') + ' 稀有与自制装备默认不计入预算，但会显示在资料库与角色卡上；需要计入时可在右侧「预算口径」勾选。</div>' +
          '<div class="custom-head"><div class="pane-title"><span>自制装备</span><span class="muted small">' + g.customItems.length + ' 件</span></div><button class="btn btn-soft btn-sm" type="button" data-action="workshop-open">' + icon('wrench', 'icon-sm') + ' 打开设计工坊</button></div>' + customList +
        '</div>' +
        '<div class="pane"><div class="pane-title"><span>训练与资金</span><span class="muted small">' + esc(clean.name || '未命名英雄') + '</span></div>' +
          '<div class="field"><div class="field-label">装备训练</div><div class="chips">' + trainingChips + '</div><div class="field-hint">训练来自职业的免费增益。武器与防具的自动计算已经应用到上方的防御和下方的预算中。</div></div>' +
          '<div class="field mt-12"><div class="field-label">初始资金（2d6 × 10，0–120 z）</div>' +
            '<div style="display:flex;gap:8px;align-items:center"><input class="input" id="editor-funds" type="number" min="0" max="120" step="10" value="' + funds + '" data-input="editor-field" data-field="startingFunds"><button class="btn btn-soft" type="button" data-action="editor-roll-funds">' + icon('dice') + ' 掷 2d6×10</button></div>' +
          '</div>' +
          '<div class="field mt-12"><label class="field-label" for="editor-extra">其他花费（可选）</label><input class="input" id="editor-extra" type="number" min="0" step="10" value="' + extraSpend + '" data-input="editor-field" data-field="extraSpend"><div class="field-hint">例如任务定金、法术材料等。会影响钱包余额，但不算作装备预算。</div></div>' +
          '<div class="field mt-12"><div class="field-label">预算口径（可选自定义规则）</div>' +
            '<label class="checkline"><input type="checkbox" id="editor-include-rare" data-change="editor-gear" data-field="includeRare"' + (d.includeRare ? ' checked' : '') + '> 把稀有、自制装备与饰品也计入装备预算</label>' +
            '<div class="field-hint">规则书默认：初始预算只用于基础武器、防具与盾牌；稀有 / 自制装备由团队讨论。若团队允许用预算购买，或高等级开团时直接计入，可勾选本项——它们（含饰品）的价格会进入「装备预算花费」，并按同样金额扣减钱包。当前稀有 / 自制 / 饰品参考合计 ' + d.rareCost + ' z。</div>' +
          '</div>' +
          '<div class="budget mt-16">' +
            '<div class="budget-row"><span>装备预算花费</span><span><b id="editor-spent">' + d.spent + '</b> / <span id="editor-budget">' + d.budget + '</span> z</span></div>' +
            '<div class="bar bar-gold"><div class="bar-fill" id="editor-budget-bar" style="width:' + barWidth + '%"></div></div>' +
            '<div class="meter-labels"><span id="editor-budget-left">' + esc(left) + '</span><span>初始资金 +<span id="editor-funds-label">' + d.startingFunds + '</span> z</span></div>' +
            '<div class="budget-note"><b>钱包 <span id="editor-wallet">' + d.wallet + '</span> z</b>　初始角色预算 500 z，每超过 5 级 +50 z。' + (d.includeRare ? '已按自定义口径计入稀有 / 自制 / 饰品（' + d.rareCost + ' z）。' : '稀有与自制装备不计入预算。') + '<span id="editor-extra-note">当前额外花费 ' + d.extraSpend + ' z，已从钱包扣除。</span></div>' +
          '</div>' +
          '<div class="field-hint mt-12">钱包 = 初始预算 − 装备预算花费 + 初始资金 − 其他花费。默认不把稀有与自制的价格计入预算；勾选「预算口径」后会按同样金额计入预算与钱包。</div>' +
        '</div>' +
      '</div>' +
      (ed.workshop ? workshopHTML(ed) : '') +
      '<div class="field-hint mt-12">未受训的装备会出现在页脚的规则警告里；在自由团里，你可以和 GM 讨论是否允许特例。这里不会阻止你保存。</div>';
  }

  function textMatches(haystack, query) {
    var hay = (Array.isArray(haystack) ? haystack.join(' ') : String(haystack == null ? '' : haystack)).toLowerCase();
    var words = String(query == null ? '' : query).toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return true;
    return words.every(function (w) { return hay.indexOf(w) >= 0; });
  }

  function editorPickerBoxHTML(picker, placeholder) {
    var ed = ui.editor;
    var q = ed && ed.search[picker] ? ed.search[picker] : '';
    return '<div class="picker-box"><div class="picker-top"><div class="search-box">' + icon('search') +
      '<input type="text" value="' + esc(q) + '" data-input="editor-picker-search" data-picker="' + picker + '" placeholder="' + esc(placeholder) + '" aria-label="' + esc(placeholder) + '" autocomplete="off"></div></div>' +
      '<div class="pick-list" id="editor-pick-list-' + picker + '">' + editorPickListHTML(picker) + '</div></div>';
  }

  function spellPickItemHTML(sp, checked) {
    return '<label class="pick-item"><input type="checkbox" data-change="editor-toggle-spell" data-name="' + esc(sp.name) + '"' + (checked ? ' checked' : '') + '>' +
      '<div class="pick-main"><div class="pick-name">' + esc(sp.name) + '</div>' +
      '<div class="pick-meta">' + chip(esc(sp.school || '法术'), 'gold') + chip('MP ' + esc(String(sp.mpText != null ? sp.mpText : sp.mp)), 'blue') + chip(sp.attack ? '攻击法术' : '辅助法术', sp.attack ? 'wine' : 'muted') + '</div>' +
      '<div class="pick-desc">' + esc(clip(sp.description || '', 115)) + '</div></div></label>';
  }

  function editorPickListHTML(picker) {
    var ed = ui.editor;
    if (!ed) return '';
    var q = (ed.search[picker] || '').trim();
    var html = '';
    if (picker === 'spells') {
      FU.spellList.forEach(function (sp) {
        if (!textMatches([sp.name, sp.school, sp.target, sp.description, sp.attack ? '攻击法术' : '辅助法术'].join(' '), q)) return;
        html += spellPickItemHTML(sp, ed.draft.spells.indexOf(sp.name) >= 0);
      });
    } else if (picker === 'hero') {
      FU.heroSkillList.forEach(function (sk) {
        if (!textMatches([sk.name, sk.source, sk.prerequisite, (sk.tags || []).join(' '), sk.content].join(' '), q)) return;
        var checked = ed.draft.heroicSkills.indexOf(sk.name) >= 0;
        var meta = tag(esc(sk.source || '英雄技能'), 'gold');
        if (sk.prerequisite && sk.prerequisite !== '无') meta += tag('前提：' + esc(clip(sk.prerequisite, 30)), 'muted');
        (sk.tags || []).slice(0, 2).forEach(function (t) { if (t) meta += tag(esc(t), 'muted'); });
        html += '<label class="pick-item"><input type="checkbox" data-change="editor-toggle-hero" data-name="' + esc(sk.name) + '"' + (checked ? ' checked' : '') + '>' +
          '<div class="pick-main"><div class="pick-name">' + esc(sk.name) + '</div><div class="pick-meta">' + meta + '</div>' +
          '<div class="pick-desc">' + esc(clip(sk.content || '', 115)) + '</div></div></label>';
      });
    } else if (picker === 'quirk') {
      customQuirkEntries().concat(FU.quirkList).forEach(function (qk) {
        if (!textMatches([qk.name, qk.source, (qk.tags || []).join(' '), qk.content].join(' '), q)) return;
        var checked = ed.draft.quirks.indexOf(qk.name) >= 0;
        var meta = tag(esc(qk.source || '奇能'), 'gold');
        (qk.tags || []).slice(0, 3).forEach(function (t) { if (t) meta += tag(esc(t), 'muted'); });
        html += '<label class="pick-item"><input type="checkbox" data-change="editor-toggle-quirk" data-name="' + esc(qk.name) + '"' + (checked ? ' checked' : '') + '>' +
          '<div class="pick-main"><div class="pick-name">' + esc(qk.name) + '</div><div class="pick-meta">' + meta + '</div>' +
          '<div class="pick-desc">' + esc(clip(qk.content || '', 115)) + '</div></div></label>';
      });
    }
    return html || '<div class="pick-empty">没有匹配的条目。试试更短或更常见的关键词。</div>';
  }

  function selectionItemHTML(name, metaHTML, action, attrs) {
    return '<div class="pick-item"><div class="pick-main"><div class="pick-name">' + esc(name) + '</div>' +
      (metaHTML ? '<div class="pick-meta">' + metaHTML + '</div>' : '') + '</div>' +
      '<button class="btn btn-ghost btn-sm" type="button" data-action="' + action + '" ' + (attrs || '') + ' aria-label="移除 ' + esc(name) + '">' + icon('x', 'icon-sm') + '</button></div>';
  }

  function selectedSpellListHTML(ed) {
    if (!ed.draft.spells.length) return '<div class="pick-empty">还没有选择法术。左侧可以搜索全部法术，勾选后就会出现在这里。</div>';
    return ed.draft.spells.map(function (name) {
      var sp = FU.spellByName.get(name);
      if (!sp) return '';
      return selectionItemHTML(name, chip(esc(sp.school || '法术'), 'gold') + chip('MP ' + esc(String(sp.mpText != null ? sp.mpText : sp.mp)), 'blue'), 'editor-remove-spell', 'data-name="' + esc(name) + '"');
    }).join('');
  }

  function selectedHeroSkillListHTML(ed) {
    if (!ed.draft.heroicSkills.length) return '<div class="pick-empty">还没有选择英雄技能。</div>';
    return ed.draft.heroicSkills.map(function (name) {
      var sk = FU.heroSkillByName.get(name);
      if (!sk) return '';
      return selectionItemHTML(name, tag(esc(sk.source || '英雄技能'), 'gold'), 'editor-remove-hero-skill', 'data-name="' + esc(name) + '"');
    }).join('');
  }

  function selectedQuirkListHTML(ed) {
    if (!ed.draft.quirks.length) return '<div class="pick-empty">还没有选择奇能。</div>';
    return ed.draft.quirks.map(function (name) {
      var qk = quirkInfoByName(name);
      var meta = qk ? tag(esc(qk.source || '奇能'), 'gold') : tag('未找到原文', 'muted');
      return selectionItemHTML(name, meta, 'editor-remove-quirk', 'data-name="' + esc(name) + '"');
    }).join('');
  }

  function editorSpellsHTML(ed) {
    return '<div class="two-pane">' +
      '<div class="pane"><div class="pane-title"><span>可用法术</span><span class="muted small">' + FU.spellList.length + ' 个 · 名称 / 学派 / 效果</span></div>' + editorPickerBoxHTML('spells', '搜索法术，例如：火、治愈、持续…') + '</div>' +
      '<div class="pane"><div class="pane-title"><span>已选法术</span><span class="muted small" id="editor-spell-count">已选 ' + ed.draft.spells.length + ' 个</span></div>' + selectedSpellListHTML(ed) +
        '<div class="field-hint mt-12">法术没有职业门槛上的硬校验；请依照你选择的职业与桌子的约定来挑选。</div></div>' +
    '</div>';
  }

  function editorSkillsHTML(ed) {
    var kind = ed.skillKind === 'quirk' ? 'quirk' : 'hero';
    var tabs = '<div class="tabs" style="margin-bottom:10px">' +
      '<button class="tab' + (kind === 'hero' ? ' active' : '') + '" type="button" data-action="editor-skill-kind" data-kind="hero">英雄技能 <span class="tab-count">' + FU.heroSkillList.length + '</span></button>' +
      '<button class="tab' + (kind === 'quirk' ? ' active' : '') + '" type="button" data-action="editor-skill-kind" data-kind="quirk">奇能 <span class="tab-count">' + (FU.quirkList.length + customQuirks().length) + '</span></button>' +
    '</div>';
    var picker = editorPickerBoxHTML(kind, kind === 'hero' ? '搜索英雄技能、来源或前提…' : '搜索奇能、来源或关键词…');
    return '<div class="two-pane">' +
      '<div class="pane"><div class="pane-title"><span>技能库</span><span class="muted small">' + (kind === 'hero' ? '英雄技能' : '奇能') + '</span></div>' + tabs + picker + '</div>' +
      '<div class="pane"><div class="pane-title"><span>已选技能与奇能</span><span class="muted small" id="editor-selected-skill-count">已选 ' + (ed.draft.heroicSkills.length + ed.draft.quirks.length) + ' 项</span></div>' +
        '<h4 class="subhead">英雄技能</h4>' + selectedHeroSkillListHTML(ed) +
        '<h4 class="subhead mt-12">奇能</h4>' + selectedQuirkListHTML(ed) +
        '<div class="field-hint mt-12">英雄技能通常来自精通职业或特殊剧情；奇能是扩展规则里的特殊天赋。这里可以自由预选，正式团请和 GM 确认。</div>' +
      '</div>' +
    '</div>';
  }

  function emotionGroupsHTML(bond, index) {
    return FU.BOND_PAIRS.map(function (pair, pairIndex) {
      return '<div class="emotion-group"><div class="emotion-pair-label">' + esc(pair[0]) + ' / ' + esc(pair[1]) + '</div><div class="emotion-pair-btns">' +
        pair.map(function (emotion) {
          var on = (bond.emotions || []).indexOf(emotion) >= 0;
          return '<button class="emotion-btn' + (on ? ' active' : '') + '" type="button" data-action="editor-emotion" data-bond-index="' + index + '" data-pair="' + pairIndex + '" data-emotion="' + esc(emotion) + '" aria-pressed="' + (on ? 'true' : 'false') + '">' + esc(emotion) + '</button>';
        }).join('') + '</div></div>';
    }).join('');
  }

  function bondEditorCardHTML(bond, index) {
    return '<div class="bond-editor">' +
      '<div class="bond-edit-head"><input class="input" type="text" maxlength="60" value="' + esc(bond.name) + '" placeholder="羁绊对象，例如：罗伯特·晨星" data-input="editor-bond-name" data-bond-index="' + index + '" aria-label="羁绊对象">' +
        '<span class="bond-strength">强度 <b>' + (bond.emotions || []).length + '</b></span>' +
        '<button class="btn btn-ghost btn-sm" type="button" data-action="editor-remove-bond" data-bond-index="' + index + '" aria-label="移除这条羁绊">' + icon('trash', 'icon-sm') + '</button></div>' +
      '<div class="emotion-groups">' + emotionGroupsHTML(bond, index) + '</div>' +
    '</div>';
  }

  function editorBondsHTML(ed) {
    var bonds = ed.draft.bonds || [];
    var disabled = bonds.length >= 6;
    var cards = bonds.map(function (b, i) { return bondEditorCardHTML(b, i); }).join('');
    return '<div class="editor-section-head"><div><h3>羁绊</h3><p>羁绊可以指向一个人、国家、组织或信念。每对情绪中最多选择一种，强度等于已选情绪的数量（1–3）。最多同时拥有 6 条羁绊。</p></div>' +
      '<button class="btn btn-soft btn-sm" type="button" data-action="editor-add-bond"' + (disabled ? ' disabled' : '') + '>' + icon('plus', 'icon-sm') + ' 添加羁绊</button></div>' +
      (cards || '<div class="soft-empty"><p>还没有羁绊。新羁绊会从一条情绪开始（强度 1）；在故事里通过休息场景或机会去强化它。</p></div>') +
      (disabled ? '<div class="field-hint mt-12">羁绊已达到 6 条上限。若要添加新的羁绊，请先移除一条。</div>' : '') +
      '<div class="field-hint mt-12">花费 1 点物语点，可以把一条羁绊的强度加到一次检定上；同一检定只能使用一次羁绊。</div>';
  }

  function arcanaEditorCardHTML(a, index) {
    return '<div class="arcana-editor">' +
      '<div class="arcana-edit-head">' +
        '<span class="arcana-edit-index">阿尔卡纳 ' + (index + 1) + '</span>' +
        '<input class="input" id="editor-arcana-name-' + index + '" type="text" maxlength="80" value="' + esc(a.name || '') + '" placeholder="名称，例如：熔炉奥灵" data-input="editor-arcana-field" data-arcana-index="' + index + '" data-field="name" aria-label="阿尔卡纳 ' + (index + 1) + ' 的名称" autocomplete="off">' +
        '<label class="arcana-link"><input type="checkbox" data-change="editor-arcana-active" data-arcana-index="' + index + '"' + (a.active ? ' checked' : '') + '> 显化中</label>' +
        '<button class="btn btn-ghost btn-sm" type="button" data-action="editor-remove-arcana" data-arcana-index="' + index + '" aria-label="移除第 ' + (index + 1) + ' 位阿尔卡纳">' + icon('trash', 'icon-sm') + '</button>' +
      '</div>' +
      '<div class="form-grid">' +
        '<div class="field span-2"><label class="field-label" for="editor-arcana-domains-' + index + '">领域</label>' +
          '<input class="input" id="editor-arcana-domains-' + index + '" type="text" maxlength="200" value="' + esc(a.domains || '') + '" placeholder="例如：火焰、热量、金属" data-input="editor-arcana-field" data-arcana-index="' + index + '" data-field="domains" autocomplete="off"></div>' +
        '<div class="field"><label class="field-label" for="editor-arcana-merge-' + index + '">连结 / 融合效果</label>' +
          '<textarea class="textarea" id="editor-arcana-merge-' + index + '" rows="3" maxlength="2000" placeholder="与该阿尔卡纳连结时获得的增益…" data-input="editor-arcana-field" data-arcana-index="' + index + '" data-field="merge">' + esc(a.merge || '') + '</textarea></div>' +
        '<div class="field"><label class="field-label" for="editor-arcana-dismiss-' + index + '">遣散效果</label>' +
          '<textarea class="textarea" id="editor-arcana-dismiss-' + index + '" rows="3" maxlength="2000" placeholder="主动解除显化 / 遣散时触发的效果…" data-input="editor-arcana-field" data-arcana-index="' + index + '" data-field="dismiss">' + esc(a.dismiss || '') + '</textarea></div>' +
      '</div>' +
    '</div>';
  }

  function inventionEditorCardHTML(inv, index) {
    function numField(field, label, value, max) {
      return '<div class="field"><label class="field-label" for="editor-invention-' + field + '-' + index + '">' + label + '</label>' +
        '<input class="input" id="editor-invention-' + field + '-' + index + '" type="number" min="0" max="' + max + '" step="1" inputmode="numeric" value="' + (Number(value) || 0) + '" data-input="editor-invention-field" data-invention-index="' + index + '" data-field="' + field + '"></div>';
    }
    function tierSelect(field, label, tiers, current) {
      var opts = '<option value="">选择…</option>' + (tiers || []).map(function (t) {
        var meta = t.cost != null ? '（' + t.cost + ' z）' : (t.multiplier != null ? '（×' + t.multiplier + '）' : '');
        return '<option value="' + esc(t.key) + '"' + (current === t.key ? ' selected' : '') + '>' + esc(t.label) + ' ' + meta + '</option>';
      }).join('');
      return '<div class="field"><label class="field-label" for="editor-invention-build-' + field + '-' + index + '">' + label + '</label>' +
        '<select class="select" id="editor-invention-build-' + field + '-' + index + '" data-change="editor-invention-build-field" data-invention-index="' + index + '" data-build-field="' + field + '">' + opts + '</select></div>';
    }
    function ledField(field, label) {
      var val = inv.ledger && inv.ledger[field] != null ? inv.ledger[field] : 0;
      return '<div class="field"><label class="field-label" for="editor-invention-ledger-' + field + '-' + index + '">' + label + '</label>' +
        '<input class="input" id="editor-invention-ledger-' + field + '-' + index + '" type="number" min="0" max="40" step="1" inputmode="numeric" value="' + (Number(val) || 0) + '" data-input="editor-invention-ledger-field" data-invention-index="' + index + '" data-ledger-field="' + field + '"></div>';
    }
    var build = inv.build || {};
    return '<div class="invention-editor">' +
      '<div class="invention-edit-head">' +
        '<span class="invention-edit-index">造物 ' + (index + 1) + '</span>' +
        '<input class="input" id="editor-invention-name-' + index + '" type="text" maxlength="80" value="' + esc(inv.name || '') + '" placeholder="名称，例如：滑翔翼" data-input="editor-invention-field" data-invention-index="' + index + '" data-field="name" aria-label="造物 ' + (index + 1) + ' 的名称" autocomplete="off">' +
        '<button class="btn btn-ghost btn-sm" type="button" data-action="editor-remove-invention" data-invention-index="' + index + '" aria-label="移除第 ' + (index + 1) + ' 件造物">' + icon('trash', 'icon-sm') + '</button>' +
      '</div>' +
      '<div class="form-grid form-grid-3">' +
        '<div class="field"><label class="field-label" for="editor-invention-power-' + index + '">能效</label><input class="input" id="editor-invention-power-' + index + '" type="text" maxlength="80" value="' + esc(inv.power || '') + '" placeholder="例如：2" data-input="editor-invention-field" data-invention-index="' + index + '" data-field="power" autocomplete="off"></div>' +
        '<div class="field"><label class="field-label" for="editor-invention-scope-' + index + '">作用范围</label><input class="input" id="editor-invention-scope-' + index + '" type="text" maxlength="120" value="' + esc(inv.scope || '') + '" placeholder="例如：自身 / 单体 / 半径 2 格" data-input="editor-invention-field" data-invention-index="' + index + '" data-field="scope" autocomplete="off"></div>' +
        '<div class="field"><label class="field-label" for="editor-invention-durability-' + index + '">耐久性</label><input class="input" id="editor-invention-durability-' + index + '" type="text" maxlength="80" value="' + esc(inv.durability || '') + '" placeholder="例如：3 次 / 永久" data-input="editor-invention-field" data-invention-index="' + index + '" data-field="durability" autocomplete="off"></div>' +
        numField('cost', '工程价格（z）', inv.cost, 999999) +
        numField('required', '需求进度（格）', inv.required, 999) +
        numField('progress', '当前进度（格）', inv.progress, 999) +
        '<div class="field span-2"><label class="field-label" for="editor-invention-flaw-' + index + '">缺陷</label><input class="input" id="editor-invention-flaw-' + index + '" type="text" maxlength="1000" value="' + esc(inv.flaw || '') + '" placeholder="使用时的代价、限制或副作用…" data-input="editor-invention-field" data-invention-index="' + index + '" data-field="flaw" autocomplete="off"></div>' +
      '</div>' +
      '<div class="form-grid mt-12">' +
        '<div class="field"><label class="field-label" for="editor-invention-effect-' + index + '">具体效果</label><textarea class="textarea" id="editor-invention-effect-' + index + '" rows="3" maxlength="2000" placeholder="造物能做什么、如何判定…" data-input="editor-invention-field" data-invention-index="' + index + '" data-field="effect">' + esc(inv.effect || '') + '</textarea></div>' +
        '<div class="field"><label class="field-label" for="editor-invention-note-' + index + '">造物形象或文字说明</label><textarea class="textarea" id="editor-invention-note-' + index + '" rows="3" maxlength="2000" placeholder="外观、来历、草图的文字描述…" data-input="editor-invention-field" data-invention-index="' + index + '" data-field="note">' + esc(inv.note || '') + '</textarea></div>' +
      '</div>' +
      '<div class="invention-builder">' +
        '<div class="invention-subhead"><span class="subhead">建造器</span><span class="field-hint">按规则书表格估算工程价格与需求进度；可随时手动改写上方数字</span></div>' +
        '<div class="form-grid form-grid-3">' +
          tierSelect('power', '效力', FU.INVENTION_POWERS, build.power) +
          tierSelect('scope', '范围', FU.INVENTION_SCOPES, build.scope) +
          tierSelect('durability', '耐久', FU.INVENTION_DURABILITIES, build.durability) +
        '</div>' +
        '<div class="invention-build-actions">' +
          '<label class="checkline"><input type="checkbox" data-change="editor-invention-build-field" data-invention-index="' + index + '" data-build-field="flawed"' + (build.flawed ? ' checked' : '') + '> 包含 1 项缺陷（工程价格 −25%）</label>' +
          '<button class="btn btn-soft btn-sm" type="button" data-action="editor-invention-apply-build" data-invention-index="' + index + '">' + icon('check', 'icon-sm') + ' 填入价格与需求</button>' +
        '</div>' +
        '<div class="builder-preview" id="builder-preview-' + index + '">' + inventionBuildPreviewHTML(inv) + '</div>' +
      '</div>' +
      '<div class="invention-ledger">' +
        '<div class="invention-subhead"><span class="subhead">进度账本</span><span class="field-hint">每格进度需 100 z 材料；每日进度 = 参与角色 + 有修补匠等级者 + 帮手；帮手通常需付半价酬劳</span></div>' +
        '<div class="form-grid form-grid-3">' +
          ledField('workers', '参与角色') +
          ledField('tinkerers', '其中有修补匠等级') +
          ledField('helpers', '帮手') +
        '</div>' +
        '<div class="ledger-preview" id="ledger-preview-' + index + '">' + inventionLedgerPreviewHTML(inv) + '</div>' +
        '<div class="ledger-add">' +
          '<label class="sr-only" for="editor-invention-ledger-note-' + index + '">今日进度备注</label>' +
          '<input class="input" id="editor-invention-ledger-note-' + index + '" type="text" maxlength="160" placeholder="今日备注（可选），例如：全员赶工" autocomplete="off">' +
          '<button class="btn btn-soft btn-sm" type="button" data-action="editor-invention-ledger-add" data-invention-index="' + index + '">' + icon('plus', 'icon-sm') + ' 记一天</button>' +
        '</div>' +
        inventionLedgerEntriesHTML(inv, index) +
      '</div>' +
    '</div>';
  }

  function editorArcanaInventionsHTML(ed) {
    var arcana = ed.draft.arcana || [];
    var inventions = ed.draft.inventions || [];
    var arcanaFull = arcana.length >= FU.ARCANA_MAX;
    var inventionFull = inventions.length >= FU.INVENTIONS_MAX;
    var arcanaOptions = '<option value="">从图鉴选择一位阿尔卡纳…</option>' + FU.arcanaList.map(function (a) {
      return '<option value="' + esc(a.name) + '">' + esc(a.name) + ' · ' + esc(a.domains || '') + ' · ' + esc(a.source || '核心规则书') + '</option>';
    }).join('') + '<option value="__custom__">自定义 / 未列出的阿尔卡纳…</option>';
    var arcanaCards = arcana.map(function (a, i) { return arcanaEditorCardHTML(a, i); }).join('');
    var inventionCards = inventions.map(function (inv, i) { return inventionEditorCardHTML(inv, i); }).join('');
    return '<div class="editor-section-head"><div><h3>阿尔卡纳</h3><p>记录角色与阿尔卡纳之间的牵连；数据里也把这一栏称作「奥灵」。可从图鉴载入 ' + FU.arcanaList.length + ' 位现成条目，或添加自定义条目。同一时间只能勾选 1 位「显化中」的已连结者；召唤通常需要 1 动作与 40 MP，融合收益与遣散效果由桌边按规则书结算。</p></div></div>' +
      '<div class="editor-add-row">' +
        '<select class="select" id="editor-arcana-pick" aria-label="从图鉴选择阿尔卡纳">' + arcanaOptions + '</select>' +
        '<button class="btn btn-soft btn-sm" type="button" data-action="editor-add-arcana"' + (arcanaFull ? ' disabled' : '') + '>' + icon('plus', 'icon-sm') + ' 添加</button>' +
      '</div>' +
      (arcanaCards ? '<div class="arcana-editor-list">' + arcanaCards + '</div>' : '<div class="soft-empty">' + icon('sparkles') + '<span>还没有记录阿尔卡纳。从上面的图鉴选择一位，或添加一个自定义条目。</span></div>') +
      (arcanaFull ? '<div class="field-hint mt-12">已记录 ' + FU.ARCANA_MAX + ' 位阿尔卡纳，达到当前上限。若要更换，请先移除一位。</div>' : '<div class="field-hint mt-12">自动角色卡为阿尔卡纳预留了 6 个位置；没有列在图鉴里的内容可以自定义填写。</div>') +
      '<div class="divider mt-20"></div>' +
      '<div class="editor-section-head"><div><h3>造物</h3><p>照自动角色卡的栏目记录造物：名称、能效、作用范围、耐久性、工程价格、当前进度、需求进度、缺陷、具体效果与形象说明。建造器会按规则书表格估算价格与需求进度，进度账本记录每天投入；实际检定与效果仍由桌边裁定。</p></div>' +
        '<button class="btn btn-soft btn-sm" type="button" data-action="editor-add-invention"' + (inventionFull ? ' disabled' : '') + '>' + icon('plus', 'icon-sm') + ' 添加造物</button></div>' +
      (inventionCards ? '<div class="invention-editor-list">' + inventionCards + '</div>' : '<div class="soft-empty">' + icon('flame') + '<span>还没有记录造物。添加后可以填写工程价格、进度格子与缺陷。</span></div>') +
      (inventionFull ? '<div class="field-hint mt-12">已记录 ' + FU.INVENTIONS_MAX + ' 件造物，达到当前上限。若要添加，请先移除一件。</div>' : '<div class="field-hint mt-12">自动角色卡为造物预留了 8 个位置；需求进度大于 0 时会在角色卡上显示进度条。</div>');
  }

  function editorModalHTML() {
    if (!ui.editor) return '';
    var ed = ui.editor;
    var clean = normalizeHeroState(FU.clone(ed.draft));
    var d = FU.deriveHero(clean);
    var body = '';
    if (ed.tab === 'classes') body = editorClassesHTML(ed);
    else if (ed.tab === 'gear') body = editorGearHTML(ed, clean, d);
    else if (ed.tab === 'skills') body = editorSpellsHTML(ed) + '<div class="divider mt-20"></div>' + editorSkillsHTML(ed);
    else if (ed.tab === 'arcana') body = editorArcanaInventionsHTML(ed);
    else if (ed.tab === 'bonds') body = editorBondsHTML(ed);
    else body = editorBasicHTML(ed, clean, d);
    var tabDefs = [
      ['basic', '基础', null, ''],
      ['classes', '职业', ed.draft.classes.length, 'editor-count-classes'],
      ['gear', '装备', null, ''],
      ['skills', '技能与法术', ed.draft.spells.length + ed.draft.heroicSkills.length + ed.draft.quirks.length, 'editor-count-skills'],
      ['arcana', '阿尔卡纳与造物', ed.draft.arcana.length + ed.draft.inventions.length, 'editor-count-arcana'],
      ['bonds', '羁绊', ed.draft.bonds.length, 'editor-count-bonds']
    ];
    var tabs = tabDefs.map(function (t) {
      return '<button class="tab' + (ed.tab === t[0] ? ' active' : '') + '" type="button" data-action="editor-tab" data-tab="' + t[0] + '">' + t[1] +
        (t[2] === null ? '' : ' <span class="tab-count" id="' + t[3] + '">' + t[2] + '</span>') + '</button>';
    }).join('');
    return '<div class="modal-layer" data-action="modal-backdrop"><div class="modal-panel editor-panel" role="dialog" aria-modal="true" aria-label="' + (ed.isNew ? '创建英雄' : '编辑英雄') + '">' +
      '<div class="modal-head"><div><div class="modal-kicker">' + (ed.isNew ? 'NEW ADVENTURER' : 'EDIT ADVENTURER') + '</div><div class="modal-title">' + (ed.isNew ? '创建英雄' : '编辑英雄') + '</div><div class="modal-sub" id="editor-head-sub">' + editorSubText(clean, d) + '</div></div>' +
        '<button class="modal-close" type="button" data-action="modal-close" aria-label="关闭编辑器">' + icon('x') + '</button></div>' +
      '<div class="modal-subbar"><div class="tabs tabs-scroll" style="margin-bottom:10px">' + tabs + '</div><div class="draft-summary" id="editor-preview">' + draftPreviewHTML(d) + '</div></div>' +
      '<div class="modal-body editor-body" id="editor-body">' + body + '</div>' +
      '<div class="modal-foot"><div class="editor-foot-status" id="editor-status">' + editorStatusHTML(clean) + '</div>' +
        '<div class="btn-group"><button class="btn btn-ghost" type="button" data-action="modal-close">取消</button>' +
        '<button class="btn btn-primary" type="button" data-action="editor-save">' + icon('check') + ' 保存英雄</button></div></div>' +
    '</div></div>';
  }

  function makeBlankDraft() {
    var raw = {
      id: FU.uid('hero'), name: '', identity: '', origin: '', theme: '',
      attrs: { dex: 8, ins: 8, mig: 8, wlp: 8 },
      classes: [], spells: [], heroicSkills: [], quirks: [],
      arcana: [], inventions: [],
      gear: { weapons: [], armor: '无甲', shield: null, accessory: null, customItems: [], startingFunds: 0, extraSpend: 0 },
      extra: { hp: 0, mp: 0, ip: 0, pdef: 0, mdef: 0, init: 0 },
      bonds: [], notes: ''
    };
    var draft = normalizeHeroState(raw);
    draft.id = raw.id;
    draft.name = '';
    return draft;
  }

  function blankInventionDraft() {
    return {
      name: '', power: '', scope: '', durability: '', cost: 0, progress: 0, required: 4, flaw: '', effect: '', note: '',
      build: { power: '', scope: '', durability: '', flawed: false },
      ledger: { workers: 0, tinkerers: 0, helpers: 0, entries: [] }
    };
  }

  function openEditorDraft(raw, isNew, heroId, opts) {
    opts = opts || {};
    var draft = normalizeHeroState(FU.clone(raw));
    if (!raw || !raw.name || !String(raw.name).trim()) draft.name = '';
    if (isNew) draft.id = draft.id || FU.uid('hero');
    var id = isNew ? draft.id : (heroId || draft.id);
    var editTab = ['basic', 'classes', 'gear', 'skills', 'arcana', 'bonds'].indexOf(opts.tab) >= 0 ? opts.tab : 'basic';
    var skillKind = opts.skillKind === 'quirk' ? 'quirk' : 'hero';
    var addedInvention = false;
    if (opts.addInvention && Array.isArray(draft.inventions) && draft.inventions.length < FU.INVENTIONS_MAX) {
      draft.inventions.push(blankInventionDraft());
      addedInvention = true;
    }
    ui.editor = {
      isNew: !!isNew,
      heroId: id,
      draft: draft,
      tab: editTab,
      dirty: addedInvention,
      skillKind: skillKind,
      search: { spells: '', hero: '', quirk: '' }
    };
    ui.modal = { type: 'editor' };
    ui.confirm = null;
    ui.lastRenderedModal = null;
    renderModals();
    var focusEl = null;
    if (addedInvention) {
      var invInputs = $$('[data-input="editor-invention-field"][data-field="name"]');
      if (invInputs.length) focusEl = invInputs[invInputs.length - 1];
    } else if (editTab === 'skills' && skillKind === 'quirk') {
      focusEl = $('[data-input="editor-picker-search"][data-picker="quirk"]');
    } else if (editTab === 'basic') {
      focusEl = $('#editor-name');
    }
    if (focusEl) {
      focusEl.focus();
      if (focusEl.setSelectionRange) {
        var len = focusEl.value.length;
        focusEl.setSelectionRange(len, len);
      }
    }
  }

  function openEditorForHero(hero, opts) {
    if (!hero) return;
    openEditorDraft(FU.clone(hero), false, hero.id, opts);
  }

  function openBlankEditor() {
    openEditorDraft(makeBlankDraft(), true);
  }

  function openTemplates() {
    ui.modal = { type: 'templates' };
    ui.confirm = null;
    ui.lastRenderedModal = null;
    renderModals();
  }

  function useTemplate(templateId) {
    var tpl = FU.TEMPLATES.filter(function (t) { return t.id === templateId; })[0];
    if (!tpl) return;
    var raw = FU.createHeroFromTemplate(templateId);
    openEditorDraft(raw, true);
  }

  /* ------------------------- editor + hero handlers ------------------------ */

  function targetHero(el) {
    return (el && el.dataset && el.dataset.heroId && heroById(el.dataset.heroId)) || currentHero();
  }

  function markEditorDirty() {
    if (ui.editor) ui.editor.dirty = true;
  }

  function saveEditor() {
    var ed = ui.editor;
    if (!ed) return;
    var draft = ed.draft;
    if (!String(draft.name || '').trim()) {
      ed.tab = 'basic';
      markEditorDirty();
      renderModals();
      var nameInput = $('#editor-name');
      if (nameInput) nameInput.focus();
      toast('请填写英雄姓名。', 'warn');
      return;
    }
    var clean = normalizeHeroState(FU.clone(draft));
    if (!clean.classes.length) {
      ed.tab = 'classes';
      markEditorDirty();
      renderModals();
      toast('至少选择一个职业，并为它分配至少 1 级技能。', 'warn');
      return;
    }
    var d = FU.deriveHero(clean);
    var st = clean.state || { fp: 3 };
    clean.state = {
      hp: Math.max(0, Math.min(ed.isNew ? d.maxHp : Number(st.hp), d.maxHp)),
      mp: Math.max(0, Math.min(ed.isNew ? d.maxMp : Number(st.mp), d.maxMp)),
      ip: Math.max(0, Math.min(ed.isNew ? d.maxIp : Number(st.ip), d.maxIp)),
      fp: Math.max(0, Math.min(99, Number(st.fp)))
    };
    if (!Number.isFinite(clean.state.hp)) clean.state.hp = d.maxHp;
    if (!Number.isFinite(clean.state.mp)) clean.state.mp = d.maxMp;
    if (!Number.isFinite(clean.state.ip)) clean.state.ip = d.maxIp;
    if (!Number.isFinite(clean.state.fp)) clean.state.fp = 3;
    var idx = -1;
    for (var i = 0; i < state.heroes.length; i++) {
      if (state.heroes[i].id === clean.id) { idx = i; break; }
    }
    if (idx >= 0) state.heroes[idx] = clean; else state.heroes.push(clean);
    ui.selectedHeroId = clean.id;
    var wasNew = ed.isNew;
    ui.editor = null;
    ui.modal = null;
    ui.lastRenderedModal = null;
    if (wasNew) {
      ui.page = 'heroes';
      window.scrollTo(0, 0);
    }
    commit((wasNew ? '已创建英雄：' : '已保存英雄：') + clean.name);
  }

  onAction('open-hero', function (el) {
    var h = heroById(el.dataset.heroId);
    if (!h) return;
    ui.selectedHeroId = h.id;
    gotoPage('heroes');
  });

  onAction('select-hero', function (el) {
    var h = heroById(el.dataset.heroId);
    if (!h) return;
    ui.selectedHeroId = h.id;
    renderAll();
  });

  onAction('new-hero', openTemplates);
  onAction('new-hero-blank', openBlankEditor);
  onAction('use-template', function (el) { useTemplate(el.dataset.templateId); });

  onAction('edit-hero', function (el) {
    var h = targetHero(el);
    if (h) openEditorForHero(h);
  });

  onAction('sheet-add-quirk', function (el) {
    var h = targetHero(el);
    if (h) openEditorForHero(h, { tab: 'skills', skillKind: 'quirk' });
  });

  onAction('sheet-add-invention', function (el) {
    var h = targetHero(el);
    if (h) openEditorForHero(h, { tab: 'arcana', addInvention: true });
  });

  onAction('sheet-design-quirk', function () {
    ensureDesignState();
    ui.design.tab = 'quirk';
    gotoPage('design');
  });

  onAction('duplicate-hero', function (el) {
    var hero = targetHero(el);
    if (!hero) return;
    var copy = FU.clone(hero);
    copy.id = FU.uid('hero');
    copy.name = (String(hero.name || '英雄') + '（副本）').slice(0, 40);
    var clean = normalizeHeroState(copy);
    state.heroes.push(clean);
    ui.selectedHeroId = clean.id;
    commit('已复制英雄：' + clean.name);
  });

  onAction('delete-hero', function (el) {
    var hero = targetHero(el);
    if (!hero) return;
    if (heroInCombat(hero.id)) {
      toast('该英雄正在进行冲突，请先在冲突页结束冲突后再删除。', 'warn');
      return;
    }
    openConfirm({
      icon: 'trash',
      title: '删除英雄「' + hero.name + '」？',
      text: '这张角色卡的等级、装备、法术、羁绊与当前资源都会从本地存档中移除，且无法撤销。',
      confirmLabel: '删除英雄',
      cancelLabel: '保留',
      danger: true,
      onConfirm: function () {
        state.heroes = state.heroes.filter(function (h) { return h.id !== hero.id; });
        if (ui.selectedHeroId === hero.id) ui.selectedHeroId = state.heroes[0] ? state.heroes[0].id : null;
        commit('已删除英雄：' + hero.name);
      }
    });
  });

  onAction('hero-vital', function (el) {
    var hero = heroById(el.dataset.heroId) || currentHero();
    if (!hero) return;
    var field = el.dataset.field;
    if (['hp', 'mp', 'ip', 'fp'].indexOf(field) < 0) return;
    if (heroInCombat(hero.id)) {
      toast('该英雄正在冲突中，请在冲突页面调整当前资源。', 'warn');
      return;
    }
    var d = FU.deriveHero(hero);
    var delta = Number(el.dataset.delta) || 0;
    var current = Number(hero.state[field]) || 0;
    var max = field === 'hp' ? d.maxHp : field === 'mp' ? d.maxMp : field === 'ip' ? d.maxIp : 99;
    var next = Math.max(0, Math.min(max, current + delta));
    if (next === current) return;
    hero.state[field] = next;
    commit();
  });

  /* ---------------------------- editor actions ----------------------------- */

  onAction('editor-tab', function (el) {
    if (!ui.editor) return;
    ui.editor.tab = el.dataset.tab || 'basic';
    renderModals();
    var body = $('.editor-panel .modal-body');
    if (body) body.scrollTop = 0;
  });

  onAction('editor-attr', function (el) {
    var ed = ui.editor;
    if (!ed) return;
    var attr = el.dataset.attr;
    var die = Number(el.dataset.die);
    if (!(attr in ed.draft.attrs) || FU.DIE_STEPS.indexOf(die) < 0) return;
    ed.draft.attrs[attr] = die;
    markEditorDirty();
    renderModals();
  });

  onAction('editor-add-class', function () {
    var ed = ui.editor;
    if (!ed) return;
    var select = $('#editor-class-select');
    var name = select ? select.value : '';
    if (!name) {
      toast('先在下拉框里选择一个职业。', 'warn');
      return;
    }
    if (nonMasteredCount(ed.draft.classes) >= 3) {
      toast('非精通职业已达 3 个（规则上限）：先把其中一个练到 10 级，或移除一个职业。', 'warn');
      return;
    }
    if (ed.draft.classes.some(function (c) { return c.name === name; })) return;
    var cd = FU.classByName.get(name);
    if (!cd) return;
    var entry = { name: cd.name, option: cd.options && cd.options.length ? cd.options[0].key : null, ranks: {} };
    entry.ranks[cd.skills[0].name] = 1;
    ed.draft.classes.push(entry);
    markEditorDirty();
    renderModals();
  });

  onAction('editor-remove-class', function (el) {
    var ed = ui.editor;
    if (!ed) return;
    var index = Number(el.dataset.classIndex);
    if (!(index >= 0 && index < ed.draft.classes.length)) return;
    ed.draft.classes.splice(index, 1);
    markEditorDirty();
    renderModals();
  });

  onAction('editor-class-option', function (el) {
    var ed = ui.editor;
    if (!ed) return;
    var index = Number(el.dataset.classIndex);
    var entry = ed.draft.classes[index];
    if (!entry) return;
    var cd = FU.classByName.get(entry.name);
    var key = el.dataset.option;
    if (!cd || !(cd.options || []).some(function (o) { return o.key === key; })) return;
    entry.option = key;
    markEditorDirty();
    renderModals();
  });

  onAction('editor-resource-toggle', function (el) {
    var ed = ui.editor;
    if (!ed) return;
    var key = el.dataset.key;
    var name = el.dataset.name;
    if (!FU.RESOURCE_LISTS[key]) return;
    var list = ed.draft.resources[key] || [];
    var at = list.indexOf(name);
    if (at >= 0) list.splice(at, 1);
    else list.push(name);
    ed.draft.resources = FU.normalizeResources(ed.draft.resources);
    markEditorDirty();
    renderModals();
  });

  onAction('editor-resource-gadget', function (el) {
    var ed = ui.editor;
    if (!ed) return;
    var key = el.dataset.key;
    var tier = Number(el.dataset.tier);
    if (!isFinite(tier)) return;
    if (!FU.GADGET_TYPES.some(function (t) { return t.key === key; })) return;
    ed.draft.resources = ed.draft.resources || {};
    ed.draft.resources.gadgets = ed.draft.resources.gadgets || {};
    ed.draft.resources.gadgets[key] = Math.max(0, Math.min(3, Math.round(tier)));
    ed.draft.resources = FU.normalizeResources(ed.draft.resources);
    markEditorDirty();
    renderModals();
  });

  onAction('editor-skill', function (el) {
    var ed = ui.editor;
    if (!ed) return;
    var ci = Number(el.dataset.classIndex);
    var si = Number(el.dataset.skillIndex);
    var delta = Number(el.dataset.delta) || 0;
    var entry = ed.draft.classes[ci];
    if (!entry) return;
    var cd = FU.classByName.get(entry.name);
    if (!cd) return;
    var sk = cd.skills[si];
    if (!sk) return;
    var total = classLevel(entry);
    var rank = Number(entry.ranks[sk.name]) || 0;
    var next = rank + delta;
    if (next < 0 || next > sk.max) return;
    if (delta > 0 && total >= 10) {
      toast('每个职业最多 10 级。', 'warn');
      return;
    }
    if (next === 0) delete entry.ranks[sk.name]; else entry.ranks[sk.name] = next;
    var after = classLevel(entry);
    if (after <= 0) {
      ed.draft.classes.splice(ci, 1);
      toast('已移除等级归零的职业：' + entry.name, 'info');
    }
    markEditorDirty();
    renderModals();
  });

  onAction('editor-roll-funds', function () {
    var ed = ui.editor;
    if (!ed) return;
    var roll = FU.rollDie(6) + FU.rollDie(6);
    ed.draft.gear.startingFunds = roll * 10;
    markEditorDirty();
    renderModals();
    toast('掷出 ' + roll + '（2d6），初始资金 ' + (roll * 10) + ' z。', 'info', 2200);
  });

  onAction('editor-add-bond', function () {
    var ed = ui.editor;
    if (!ed || ed.draft.bonds.length >= 6) return;
    ed.draft.bonds.push({ name: '', emotions: [] });
    markEditorDirty();
    renderModals();
    var inputs = $$('[data-input="editor-bond-name"]');
    if (inputs.length) inputs[inputs.length - 1].focus();
  });

  onAction('editor-remove-bond', function (el) {
    var ed = ui.editor;
    if (!ed) return;
    var index = Number(el.dataset.bondIndex);
    if (!(index >= 0 && index < ed.draft.bonds.length)) return;
    ed.draft.bonds.splice(index, 1);
    markEditorDirty();
    renderModals();
  });

  onAction('editor-add-arcana', function () {
    var ed = ui.editor;
    if (!ed) return;
    if (ed.draft.arcana.length >= FU.ARCANA_MAX) {
      toast('最多记录 ' + FU.ARCANA_MAX + ' 位阿尔卡纳。', 'warn');
      return;
    }
    var select = $('#editor-arcana-pick');
    var name = select ? select.value : '';
    if (!name) {
      toast('先在下拉框里选择一位阿尔卡纳。', 'warn');
      return;
    }
    var entry;
    if (name === '__custom__') {
      entry = { name: '', domains: '', merge: '', dismiss: '', active: false };
    } else {
      var canon = FU.arcanaByName.get(name);
      if (!canon) return;
      if (ed.draft.arcana.some(function (a) { return a.name === canon.name; })) {
        toast('「' + canon.name + '」已经在列表里。', 'info');
        return;
      }
      entry = { name: canon.name, domains: canon.domains || '', merge: canon.merge || '', dismiss: canon.dismiss || '', active: false };
    }
    ed.draft.arcana.push(entry);
    markEditorDirty();
    renderModals();
    var inputs = $$('[data-input="editor-arcana-field"][data-field="name"]');
    if (inputs.length) inputs[inputs.length - 1].focus();
    toast(name === '__custom__' ? '已添加自定义阿尔卡纳，请填写名称。' : '已添加阿尔卡纳：' + entry.name, 'info', 2200);
  });

  onAction('editor-remove-arcana', function (el) {
    var ed = ui.editor;
    if (!ed) return;
    var index = Number(el.dataset.arcanaIndex);
    if (!(index >= 0 && index < ed.draft.arcana.length)) return;
    ed.draft.arcana.splice(index, 1);
    markEditorDirty();
    renderModals();
  });

  onAction('editor-add-invention', function () {
    var ed = ui.editor;
    if (!ed) return;
    if (ed.draft.inventions.length >= FU.INVENTIONS_MAX) {
      toast('最多记录 ' + FU.INVENTIONS_MAX + ' 件造物。', 'warn');
      return;
    }
    ed.draft.inventions.push(blankInventionDraft());
    markEditorDirty();
    renderModals();
    var inputs = $$('[data-input="editor-invention-field"][data-field="name"]');
    if (inputs.length) inputs[inputs.length - 1].focus();
  });

  onAction('editor-remove-invention', function (el) {
    var ed = ui.editor;
    if (!ed) return;
    var index = Number(el.dataset.inventionIndex);
    if (!(index >= 0 && index < ed.draft.inventions.length)) return;
    ed.draft.inventions.splice(index, 1);
    markEditorDirty();
    renderModals();
  });

  onAction('editor-invention-apply-build', function (el) {
    var ed = ui.editor;
    if (!ed) return;
    var index = Number(el.dataset.inventionIndex);
    var inv = ed.draft.inventions[index];
    if (!inv) return;
    var calc = null;
    try { calc = FU.inventionBuildCost(inv.build); } catch (err) { calc = null; }
    if (!calc) {
      toast('先选择效力、范围与耐久。', 'warn');
      return;
    }
    function tier(tiers, key) {
      return (tiers || []).filter(function (t) { return t.key === key; })[0] || null;
    }
    var p = tier(FU.INVENTION_POWERS, inv.build.power);
    var s = tier(FU.INVENTION_SCOPES, inv.build.scope);
    var d = tier(FU.INVENTION_DURABILITIES, inv.build.durability);
    if (p) inv.power = p.label;
    if (s) inv.scope = s.label;
    if (d) inv.durability = d.label;
    inv.cost = calc.cost;
    inv.required = calc.required;
    if (inv.required > 0 && inv.progress > inv.required) inv.progress = inv.required;
    markEditorDirty();
    renderModals();
    toast('已按规则书填入工程价格与需求进度。', 'success');
  });

  onAction('editor-invention-ledger-add', function (el) {
    var ed = ui.editor;
    if (!ed) return;
    var index = Number(el.dataset.inventionIndex);
    var inv = ed.draft.inventions[index];
    if (!inv) return;
    if (!inv.ledger || typeof inv.ledger !== 'object') inv.ledger = { workers: 0, tinkerers: 0, helpers: 0, entries: [] };
    var entries = Array.isArray(inv.ledger.entries) ? inv.ledger.entries : [];
    if (entries.length >= 40) {
      toast('进度记录最多保留 40 条。', 'warn');
      return;
    }
    var daily = FU.inventionDailyProgress(inv.ledger);
    if (daily <= 0) {
      toast('先填写今天的参与角色、修补匠等级人数或帮手。', 'warn');
      return;
    }
    var noteEl = $('#editor-invention-ledger-note-' + index);
    var note = noteEl ? noteEl.value.trim() : '';
    entries.push({ id: FU.uid('prg'), at: Date.now(), delta: daily, note: note });
    inv.ledger.entries = entries;
    inv.progress = Math.min(999, (Number(inv.progress) || 0) + daily);
    if (inv.required > 0 && inv.progress > inv.required) inv.progress = inv.required;
    markEditorDirty();
    renderModals();
    toast('已记下今天的进度：+' + daily + ' 格。', 'success');
  });

  onAction('editor-invention-ledger-remove', function (el) {
    var ed = ui.editor;
    if (!ed) return;
    var index = Number(el.dataset.inventionIndex);
    var inv = ed.draft.inventions[index];
    if (!inv || !inv.ledger || !Array.isArray(inv.ledger.entries)) return;
    var entryId = el.dataset.entryId;
    var entry = inv.ledger.entries.filter(function (x) { return x.id === entryId; })[0];
    if (!entry) return;
    inv.ledger.entries = inv.ledger.entries.filter(function (x) { return x.id !== entryId; });
    inv.progress = Math.max(0, (Number(inv.progress) || 0) - (Number(entry.delta) || 0));
    markEditorDirty();
    renderModals();
    toast('已移除进度记录并扣回 ' + entry.delta + ' 格。', 'info');
  });

  onAction('editor-emotion', function (el) {
    var ed = ui.editor;
    if (!ed) return;
    var bi = Number(el.dataset.bondIndex);
    var pi = Number(el.dataset.pair);
    var emotion = el.dataset.emotion;
    var bond = ed.draft.bonds[bi];
    var pair = FU.BOND_PAIRS[pi];
    if (!bond || !pair || pair.indexOf(emotion) < 0) return;
    var emotions = bond.emotions || [];
    var current = emotions.indexOf(emotion);
    if (current >= 0) {
      emotions.splice(current, 1);
    } else {
      pair.forEach(function (other) {
        var at = emotions.indexOf(other);
        if (at >= 0) emotions.splice(at, 1);
      });
      emotions.push(emotion);
    }
    bond.emotions = emotions;
    markEditorDirty();
    renderModals();
  });

  onAction('editor-remove-spell', function (el) {
    var ed = ui.editor;
    if (!ed) return;
    var name = el.dataset.name;
    ed.draft.spells = ed.draft.spells.filter(function (x) { return x !== name; });
    markEditorDirty();
    renderModals();
  });

  onAction('editor-remove-hero-skill', function (el) {
    var ed = ui.editor;
    if (!ed) return;
    var name = el.dataset.name;
    ed.draft.heroicSkills = ed.draft.heroicSkills.filter(function (x) { return x !== name; });
    markEditorDirty();
    renderModals();
  });

  onAction('editor-remove-quirk', function (el) {
    var ed = ui.editor;
    if (!ed) return;
    var name = el.dataset.name;
    ed.draft.quirks = ed.draft.quirks.filter(function (x) { return x !== name; });
    markEditorDirty();
    renderModals();
  });

  onAction('editor-skill-kind', function (el) {
    var ed = ui.editor;
    if (!ed) return;
    ed.skillKind = el.dataset.kind === 'quirk' ? 'quirk' : 'hero';
    renderModals();
  });

  onAction('editor-save', saveEditor);

  onInput('editor-field', function (el) {
    var ed = ui.editor;
    if (!ed) return;
    var field = el.dataset.field;
    var d = ed.draft;
    if (field === 'startingFunds' || field === 'extraSpend') {
      var limit = field === 'startingFunds' ? 120 : 999999;
      var raw = el.value;
      var n = Math.round(Number(raw));
      if (raw === '' || !isFinite(n)) n = 0;
      n = Math.max(0, Math.min(limit, n));
      if (raw !== '' && String(n) !== raw) el.value = String(n);
      d.gear[field] = n;
    } else if (field === 'name' || field === 'identity' || field === 'origin' || field === 'theme' || field === 'notes') {
      d[field] = el.value;
    } else {
      return;
    }
    markEditorDirty();
    updateEditorLive();
  });

  onInput('editor-resource-number', function (el) {
    var ed = ui.editor;
    if (!ed) return;
    var key = el.dataset.key;
    var max = key === 'brainClock' ? 4 : key.indexOf('ingredients.') === 0 ? 99 : 999;
    var n = Math.round(Number(el.value));
    if (el.value === '' || !isFinite(n)) n = 0;
    n = Math.max(0, Math.min(max, n));
    if (el.value !== '' && String(n) !== el.value) el.value = String(n);
    if (key.indexOf('ingredients.') === 0) {
      ed.draft.resources.ingredients[key.slice('ingredients.'.length)] = n;
    } else if (key === 'brainClock' || key === 'necroPoints' || key === 'tradePoints') {
      ed.draft.resources[key] = n;
    }
    markEditorDirty();
  });

  onChange('editor-field', function (el) {
    var ed = ui.editor;
    if (!ed) return;
    var field = el.dataset.field;
    if (field === 'theme') {
      ed.draft.theme = el.value;
      markEditorDirty();
      updateEditorLive();
    }
  });

  onChange('editor-gear', function (el) {
    var ed = ui.editor;
    if (!ed) return;
    var field = el.dataset.field;
    var g = ed.draft.gear;
    if (!Array.isArray(g.weapons)) g.weapons = [];
    if (field === 'weapon0') {
      if (el.value) g.weapons[0] = el.value; else g.weapons = [];
    } else if (field === 'weapon1') {
      if (el.value) g.weapons[1] = el.value; else g.weapons = g.weapons.slice(0, 1);
    } else if (field === 'armor') {
      g.armor = el.value || '无甲';
    } else if (field === 'shield') {
      g.shield = el.value || null;
    } else if (field === 'accessory') {
      g.accessory = el.value || null;
    } else if (field === 'includeRare') {
      g.includeRare = !!el.checked;
    }
    var clean = normalizeHeroState(FU.clone(ed.draft));
    ed.draft.gear = clean.gear;
    markEditorDirty();
    renderModals();
  });

  onAction('workshop-open', function () {
    var ed = ui.editor;
    if (!ed) return;
    if (!ed.workshop) {
      ed.workshop = { editing: -1, spec: defaultWorkshopSpec('weapon') };
      renderModals();
    }
    var card = $('#workshop-card');
    if (card && card.scrollIntoView) card.scrollIntoView({ block: 'start', behavior: 'smooth' });
  });

  onAction('workshop-edit', function (el) {
    var ed = ui.editor;
    if (!ed || !ed.draft.gear) return;
    var idx = Number(el.dataset.index);
    var item = ed.draft.gear.customItems && ed.draft.gear.customItems[idx];
    if (!item || !item.design) return;
    var spec = Object.assign(defaultWorkshopSpec(item.kind), item.design);
    if (Array.isArray(spec.attrs) && spec.attrs.length < 2) spec.attrs = (spec.attrs || []).concat(['DEX']).slice(0, 2);
    syncWorkshopTrait(spec);
    ed.workshop = { editing: idx, spec: spec };
    renderModals();
  });

  onAction('workshop-remove', function (el) {
    var ed = ui.editor;
    if (!ed || !ed.draft.gear) return;
    var idx = Number(el.dataset.index);
    var list = ed.draft.gear.customItems || [];
    var item = list[idx];
    if (!item) return;
    openConfirm({
      icon: 'trash',
      title: '删除自制装备',
      text: '确定删除「' + item.name + '」吗？如果它当前正装备着，会同时从装备栏卸下。',
      confirmLabel: '删除',
      danger: true,
      onConfirm: function () {
        var g = ed.draft.gear;
        g.customItems = (g.customItems || []).filter(function (it) { return it.name !== item.name; });
        if (Array.isArray(g.weapons)) g.weapons = g.weapons.filter(function (n) { return n !== item.name; });
        if (g.armor === item.name) g.armor = '无甲';
        if (g.shield === item.name) g.shield = null;
        if (g.accessory === item.name) g.accessory = null;
        if (ed.workshop && ed.workshop.editing === idx) ed.workshop = null;
        else if (ed.workshop && ed.workshop.editing > idx) ed.workshop.editing -= 1;
        var clean = normalizeHeroState(FU.clone(ed.draft));
        ed.draft.gear = clean.gear;
        markEditorDirty();
        renderModals();
        toast('已删除自制装备：' + item.name, 'success');
      }
    });
  });

  onAction('workshop-close', function () {
    var ed = ui.editor;
    if (!ed) return;
    ed.workshop = null;
    renderModals();
  });

  onAction('workshop-save', function (el) {
    saveWorkshop(el.dataset.equip === '1');
  });

  onChange('workshop-field', function (el) {
    var ed = ui.editor;
    if (!ed || !ed.workshop) return;
    var spec = ed.workshop.spec;
    var field = el.dataset.field;
    if (field === 'kind') {
      if (ed.workshop.editing >= 0) { el.value = spec.kind; return; }
      ed.workshop.spec = defaultWorkshopSpec(el.value);
      renderModals();
      return;
    }
    if (field === 'base') {
      spec.base = el.value;
      var base = FU.resolveGearItem(ed.draft.gear, spec.kind, spec.base);
      if (spec.kind === 'weapon' && base) {
        spec.hands = base.hands;
        spec.attrs = (base.attrs || ['DEX', 'MIG']).slice(0, 2);
        if (Array.isArray(spec.attrs) && spec.attrs.length < 2) spec.attrs = spec.attrs.concat(['DEX']).slice(0, 2);
        if (Number(base.hitBonus) > 0) spec.hitPlus = 0;
      }
      renderModals();
      return;
    }
    if (field === 'hands') {
      spec.hands = Number(el.value) === 2 ? 2 : 1;
    } else if (field === 'damageType') {
      spec.damageType = el.value || '物理';
    } else if (field === 'attr1') {
      spec.attrs[0] = el.value;
    } else if (field === 'attr2') {
      spec.attrs[1] = el.value;
    } else if (field === 'hitPlus') {
      spec.hitPlus = el.checked ? 1 : 0;
    } else if (field === 'hrPlus') {
      spec.hrPlus = el.checked ? 1 : 0;
    } else if (field === 'traitId') {
      spec.traitId = el.value;
      syncWorkshopTrait(spec);
      renderModals();
      return;
    } else if (field === 'p1') {
      spec.p1 = el.value;
      if (spec.p2 === spec.p1) {
        var keep = spec.p2;
        syncWorkshopTrait(spec);
        if (spec.p2 === spec.p1) spec.p2 = keep;
      }
    } else if (field === 'p2') {
      spec.p2 = el.value;
    }
    updateWorkshopLive();
  });

  onInput('workshop-field', function (el) {
    var ed = ui.editor;
    if (!ed || !ed.workshop) return;
    var spec = ed.workshop.spec;
    var field = el.dataset.field;
    if (field === 'name') {
      spec.name = el.value;
    } else if (field === 'traitName') {
      spec.traitName = el.value;
    } else if (field === 'traitText') {
      spec.traitText = el.value;
    } else if (field === 'traitCost') {
      var n = Math.round(Number(el.value));
      if (el.value === '' || !isFinite(n)) n = 0;
      spec.traitCost = Math.max(0, Math.min(99999, n));
    } else {
      return;
    }
    updateWorkshopLive();
  });

  function toggleEditorList(el, key) {
    var ed = ui.editor;
    if (!ed) return;
    var name = el.dataset.name;
    var list = ed.draft[key] || [];
    var at = list.indexOf(name);
    if (el.checked) {
      if (at < 0) list.push(name);
    } else if (at >= 0) {
      list.splice(at, 1);
    }
    ed.draft[key] = list;
    markEditorDirty();
    renderModals();
  }

  onChange('editor-toggle-spell', function (el) { toggleEditorList(el, 'spells'); });
  onChange('editor-toggle-hero', function (el) { toggleEditorList(el, 'heroicSkills'); });
  onChange('editor-toggle-quirk', function (el) { toggleEditorList(el, 'quirks'); });

  onInput('editor-picker-search', function (el) {
    var ed = ui.editor;
    if (!ed) return;
    var picker = el.dataset.picker;
    if (!picker) return;
    ed.search[picker] = el.value;
    var box = el.closest('.picker-box');
    var list = box ? box.querySelector('.pick-list') : null;
    if (list) list.innerHTML = editorPickListHTML(picker);
  });

  onInput('editor-bond-name', function (el) {
    var ed = ui.editor;
    if (!ed) return;
    var index = Number(el.dataset.bondIndex);
    var bond = ed.draft.bonds[index];
    if (!bond) return;
    bond.name = el.value;
    markEditorDirty();
    updateEditorLive();
  });

  onInput('editor-arcana-field', function (el) {
    var ed = ui.editor;
    if (!ed) return;
    var index = Number(el.dataset.arcanaIndex);
    var item = ed.draft.arcana[index];
    if (!item) return;
    var field = el.dataset.field;
    if (['name', 'domains', 'merge', 'dismiss'].indexOf(field) < 0) return;
    item[field] = el.value;
    markEditorDirty();
    updateEditorLive();
  });

  onChange('editor-arcana-active', function (el) {
    var ed = ui.editor;
    if (!ed) return;
    var index = Number(el.dataset.arcanaIndex);
    var on = !!el.checked;
    ed.draft.arcana.forEach(function (a, i) { a.active = !!(on && i === index); });
    markEditorDirty();
    renderModals();
  });

  onChange('editor-invention-build-field', function (el) {
    var ed = ui.editor;
    if (!ed) return;
    var index = Number(el.dataset.inventionIndex);
    var inv = ed.draft.inventions[index];
    if (!inv) return;
    if (!inv.build || typeof inv.build !== 'object') inv.build = {};
    var field = el.dataset.buildField;
    if (field === 'flawed') inv.build.flawed = !!el.checked;
    else if (['power', 'scope', 'durability'].indexOf(field) >= 0) inv.build[field] = el.value || '';
    else return;
    markEditorDirty();
    var preview = $('#builder-preview-' + index);
    if (preview) preview.innerHTML = inventionBuildPreviewHTML(inv);
  });

  onInput('editor-invention-field', function (el) {
    var ed = ui.editor;
    if (!ed) return;
    var index = Number(el.dataset.inventionIndex);
    var inv = ed.draft.inventions[index];
    if (!inv) return;
    var field = el.dataset.field;
    if (['cost', 'required', 'progress'].indexOf(field) >= 0) {
      var n = parseInt(el.value, 10);
      if (!Number.isFinite(n)) n = 0;
      if (field === 'cost') {
        n = Math.max(0, Math.min(999999, n));
        if (String(n) !== el.value) el.value = String(n);
        inv.cost = n;
      } else if (field === 'required') {
        n = Math.max(0, Math.min(999, n));
        if (String(n) !== el.value) el.value = String(n);
        inv.required = n;
        if (n > 0 && inv.progress > n) {
          inv.progress = n;
          var progressEl = $('#editor-invention-progress-' + index);
          if (progressEl) progressEl.value = String(n);
        }
      } else {
        n = Math.max(0, Math.min(999, n));
        if (inv.required > 0) n = Math.min(n, inv.required);
        if (String(n) !== el.value) el.value = String(n);
        inv.progress = n;
      }
    } else if (['name', 'power', 'scope', 'durability', 'flaw', 'effect', 'note'].indexOf(field) >= 0) {
      inv[field] = el.value;
    } else {
      return;
    }
    markEditorDirty();
    updateEditorLive();
  });

  onInput('editor-invention-ledger-field', function (el) {
    var ed = ui.editor;
    if (!ed) return;
    var index = Number(el.dataset.inventionIndex);
    var inv = ed.draft.inventions[index];
    if (!inv) return;
    if (!inv.ledger || typeof inv.ledger !== 'object') inv.ledger = { workers: 0, tinkerers: 0, helpers: 0, entries: [] };
    var field = el.dataset.ledgerField;
    if (['workers', 'tinkerers', 'helpers'].indexOf(field) < 0) return;
    var n = parseInt(el.value, 10);
    if (!Number.isFinite(n)) n = 0;
    n = Math.max(0, Math.min(40, n));
    if (String(n) !== el.value) el.value = String(n);
    inv.ledger[field] = n;
    markEditorDirty();
    var preview = $('#ledger-preview-' + index);
    if (preview) preview.innerHTML = inventionLedgerPreviewHTML(inv);
  });

  /* --------------------------------- dice ---------------------------------- */

  var DICE_ATTR_KEYS = ['dex', 'ins', 'mig', 'wlp'];
  var DICE_MODES = ['hero', 'npc', 'manual'];
  var DICE_AFFINITIES = [
    { id: 'normal', label: '正常' },
    { id: 'weak', label: '弱点（×2）' },
    { id: 'resist', label: '抵抗（½）' },
    { id: 'immune', label: '免疫（0）' },
    { id: 'absorb', label: '吸收（回复等量）' }
  ];

  function diceInt(value, fallback) {
    var n = Number(value);
    return isFinite(n) ? Math.round(n) : fallback;
  }

  function diceProfileKind(kind) {
    var map = { unarmed: '徒手', weapon: '武器', spell: '法术', basic: '基础攻击', special: '特殊动作' };
    return map[kind] || '攻击';
  }

  function diceOutcomeLabel(outcome) {
    var map = { crit: '大成功', fumble: '大失败', success: '成功', failure: '失败', free: '自由检定' };
    return map[outcome] || '结果';
  }

  function diceOutcomePill(outcome) {
    var map = { crit: 'is-crit', fumble: 'is-fumble', success: 'is-success', failure: 'is-failure', free: 'is-free' };
    return 'result-pill ' + (map[outcome] || '');
  }

  function diceOutcomeTone(outcome) {
    if (outcome === 'crit') return 'crit';
    if (outcome === 'fumble') return 'fumble';
    if (outcome === 'free') return 'info';
    return outcome === 'success' ? 'success' : 'fail';
  }

  function diceFormula(r) {
    var bits = ['d' + r.dice[0] + '(' + r.a + ')', 'd' + r.dice[1] + '(' + r.b + ')'];
    if (Number(r.mod)) bits.push((Number(r.mod) > 0 ? '+ ' : '− ') + Math.abs(Number(r.mod)));
    return bits.join(' ');
  }

  function ensureDiceDefaults() {
    var d = ui.dice;
    var a = d.attack;
    if (d.heroId && !heroById(d.heroId)) d.heroId = '';
    if (DICE_MODES.indexOf(d.mode) < 0) d.mode = state.heroes.length ? 'hero' : 'manual';
    if (d.mode === 'hero' && !state.heroes.length) d.mode = 'manual';
    if (d.mode === 'hero' && !d.heroId) d.heroId = state.heroes[0] ? state.heroes[0].id : '';
    if (typeof d.npcName !== 'string') d.npcName = '';
    if (a.heroId && !heroById(a.heroId)) { a.heroId = ''; a.profileId = ''; }
    if (DICE_ATTR_KEYS.indexOf(d.attrA) < 0) d.attrA = 'dex';
    if (DICE_ATTR_KEYS.indexOf(d.attrB) < 0) d.attrB = 'ins';
    if (FU.DIE_STEPS.indexOf(Number(d.manualA)) < 0) d.manualA = 8;
    if (FU.DIE_STEPS.indexOf(Number(d.manualB)) < 0) d.manualB = 8;
    d.mod = diceInt(d.mod, 0);
    d.dl = Math.max(0, diceInt(d.dl, 10));
    if (d.customDl == null) d.customDl = '';
    d.free = d.free === true;
    if (!DICE_AFFINITIES.some(function (x) { return x.id === a.affinity; })) a.affinity = 'normal';
    var hero = a.heroId ? heroById(a.heroId) : null;
    if (hero) {
      var profiles = FU.heroAttackProfiles(hero);
      if (!profiles.some(function (p) { return p.id === a.profileId; })) a.profileId = profiles[0] ? profiles[0].id : '';
    } else {
      a.profileId = '';
    }
    a.defense = Math.max(0, diceInt(a.defense, 10));
    a.mod = diceInt(a.mod, 0);
    if (d.result && d.result.heroId && !heroById(d.result.heroId)) {
      d.result = null;
      d.fpAwarded = false;
      d.fresh = false;
    }
  }

  function dicePool() {
    var d = ui.dice;
    var mode = DICE_MODES.indexOf(d.mode) >= 0 ? d.mode : 'manual';
    if (mode === 'hero') {
      var hero = d.heroId ? heroById(d.heroId) : null;
      if (!hero && state.heroes.length) hero = state.heroes[0];
      if (hero) {
        var sides = [Number(hero.attrs[d.attrA]) || 8, Number(hero.attrs[d.attrB]) || 8];
        return { mode: 'hero', hero: hero, npcName: '', sides: sides, labels: [FU.ATTRS[d.attrA].upper, FU.ATTRS[d.attrB].upper] };
      }
      mode = 'manual';
    }
    var manualA = diceInt(d.manualA, 8);
    var manualB = diceInt(d.manualB, 8);
    if (mode === 'npc') {
      return { mode: 'npc', hero: null, npcName: String(d.npcName || '').trim(), sides: [manualA, manualB], labels: ['d' + manualA, 'd' + manualB] };
    }
    return { mode: 'manual', hero: null, npcName: '', sides: [manualA, manualB], labels: ['d' + manualA, 'd' + manualB] };
  }

  function diceHeroOptionsHTML(selectedId) {
    return state.heroes.map(function (h) {
      return '<option value="' + esc(h.id) + '"' + (h.id === selectedId ? ' selected' : '') + '>' + esc(h.name) + '</option>';
    }).join('');
  }

  function diceNpcNameSuggestions() {
    var names = [];
    function add(value) {
      var name = String(value || '').trim();
      if (name && names.indexOf(name) < 0) names.push(name);
    }
    var camp = activeCampaign();
    if (camp && camp.npcs) camp.npcs.forEach(function (npc) { if (npc) add(npc.name); });
    var combat = state.combat;
    if (combat && combat.units) combat.units.forEach(function (unit) { if (unit && unit.kind === 'foe') add(unit.name); });
    return names.slice(0, 40);
  }

  function diceAttrOptionsHTML(hero, selected) {
    return DICE_ATTR_KEYS.map(function (key) {
      var attr = FU.ATTRS[key];
      var label = attr.upper + ' ' + attr.name + ' · d' + (Number(hero.attrs[key]) || 8);
      return '<option value="' + key + '"' + (key === selected ? ' selected' : '') + '>' + esc(label) + '</option>';
    }).join('');
  }

  function diceSideOptionsHTML(selected) {
    var sel = diceInt(selected, 8);
    return FU.DIE_STEPS.map(function (n) {
      return '<option value="' + n + '"' + (Number(n) === sel ? ' selected' : '') + '>d' + n + '</option>';
    }).join('');
  }

  function diceFpNoteHTML(r) {
    if (!r || r.outcome !== 'fumble' || !r.heroId) return '';
    var hero = heroById(r.heroId);
    if (!hero) return '';
    if (heroInCombat(hero.id)) return '<span class="stage-hero">该英雄正处于冲突中，请在冲突页为对应单位调整物语点。</span>';
    if (ui.dice.fpAwarded) return '<span class="stage-hero">已为 ' + esc(hero.name) + ' 记入 1 点物语点。</span>';
    return '<button class="btn btn-gold btn-sm" type="button" data-action="dice-fp" data-hero-id="' + esc(hero.id) + '">' + icon('sparkles') + ' 物语点 +1</button>';
  }

  function diceStageHTML() {
    var d = ui.dice;
    var r = d.result;
    var pool = dicePool();
    if (!r) {
      var emptyHead;
      if (pool.mode === 'npc') {
        emptyHead = 'NPC / 敌方 · ' + esc(pool.npcName || '未命名 NPC') + ' · ' + esc(pool.labels[0]) + ' + ' + esc(pool.labels[1]);
      } else if (pool.hero) {
        emptyHead = esc(pool.hero.name) + ' · ' + esc(pool.labels[0]) + ' + ' + esc(pool.labels[1]);
      } else {
        emptyHead = '手动骰面 · ' + esc(pool.labels[0]) + ' + ' + esc(pool.labels[1]);
      }
      return '<div class="dice-stage">' +
        '<div class="stage-head"><span class="stage-label">检定结果</span><span class="stage-hero"' + (pool.mode === 'npc' ? ' id="dice-empty-head"' : '') + '>' + emptyHead + '</span></div>' +
        '<div class="stage-empty">' + icon(pool.mode === 'npc' ? 'target' : 'dice') + '<br>还没有结果。调整参数后掷骰，结果会显示在这里。</div>' +
      '</div>';
    }
    var head = r.rollKind === 'npc'
      ? 'NPC / 敌方 · ' + esc(r.npcName || '未命名 NPC') + ' · d' + r.dice[0] + ' + d' + r.dice[1]
      : r.heroId
        ? esc(r.heroName || '') + ' · ' + esc(r.labelA || '') + ' + ' + esc(r.labelB || '')
        : '手动骰面 · d' + r.dice[0] + ' + d' + r.dice[1];
    var note = r.outcome === 'crit'
      ? (r.free ? '大成功：两骰同点且结果不低于 6，可以使用一个机会。' : '大成功：检定自动成功，并且可以使用一个机会。')
      : r.outcome === 'fumble'
        ? '大失败：检定自动失败；敌方可能获得一个机会。'
        : r.outcome === 'free'
          ? '自由检定不设 DL：只看两枚骰子加修正值的总计，成败由 GM 与剧情决定。'
          : r.outcome === 'success'
            ? '总计达到 DL，检定成功。'
            : '总计低于 DL，检定失败。';
    var rolling = d.fresh ? ' rolling' : '';
    var dieA = '<span class="die' + (r.crit ? ' is-crit' : r.fumble ? ' is-fumble' : '') + rolling + '"><span class="die-face">' + r.a + '</span><span class="die-sides">d' + r.dice[0] + '</span></span>';
    var dieB = '<span class="die' + (r.crit ? ' is-crit' : r.fumble ? ' is-fumble' : '') + rolling + '"><span class="die-face">' + r.b + '</span><span class="die-sides">d' + r.dice[1] + '</span></span>';
    var dlHead = r.free ? '自由检定' : 'DL ' + r.dl;
    var dlTotal = r.free ? '不设 DL' : '对 DL ' + r.dl;
    return '<div class="dice-stage">' +
      '<div class="stage-head"><span class="stage-label">检定结果 · ' + dlHead + '</span><span class="stage-hero">' + head + '</span></div>' +
      '<div class="stage-dice">' + dieA + '<span class="die-sep">+</span>' + dieB +
        '<div class="stage-result"><div class="stage-total">' + r.total + ' <small>' + dlTotal + '</small></div><div class="stage-sum">' + esc(diceFormula(r)) + '</div></div>' +
      '</div>' +
      '<div class="stage-meta"><span class="' + diceOutcomePill(r.outcome) + '">' + diceOutcomeLabel(r.outcome) + '</span>' + diceFpNoteHTML(r) + '</div>' +
      '<div class="stage-note">' + note + '</div>' +
    '</div>';
  }

  function diceCheckFormHTML() {
    var d = ui.dice;
    var pool = dicePool();
    var hero = pool.hero;
    var mode = pool.mode;
    var modeButtons = [
      { id: 'hero', label: '英雄', iconName: 'user', disabled: !state.heroes.length },
      { id: 'npc', label: 'NPC / 敌方', iconName: 'target', disabled: false },
      { id: 'manual', label: '手动骰面', iconName: 'dice', disabled: false }
    ].map(function (item) {
      var active = mode === item.id;
      return '<button class="seg-btn dice-mode-btn' + (active ? ' active' : '') + '" type="button" data-action="dice-mode" data-mode="' + item.id + '" aria-pressed="' + (active ? 'true' : 'false') + '"' + (item.disabled ? ' disabled' : '') + '>' + icon(item.iconName) + ' ' + item.label + '</button>';
    }).join('');
    var modeTip = mode === 'hero'
      ? '用英雄的两项属性骰'
      : mode === 'npc'
        ? 'GM 替 NPC / 敌方掷属性检定，可自由输入名字'
        : '不依赖英雄，自由选择两枚骰子';
    var topFields;
    if (mode === 'hero' && hero) {
      topFields = '<div class="field"><label class="field-label" for="dice-hero">英雄</label>' +
          '<select class="select" id="dice-hero" data-change="dice-hero">' + diceHeroOptionsHTML(d.heroId) + '</select></div>' +
        '<div class="field"><label class="field-label" for="dice-attr-a">属性 A</label>' +
          '<select class="select" id="dice-attr-a" data-change="dice-attr-a">' + diceAttrOptionsHTML(hero, d.attrA) + '</select></div>' +
        '<div class="field"><label class="field-label" for="dice-attr-b">属性 B</label>' +
          '<select class="select" id="dice-attr-b" data-change="dice-attr-b">' + diceAttrOptionsHTML(hero, d.attrB) + '</select></div>';
    } else if (mode === 'npc') {
      topFields = '<div class="field"><label class="field-label" for="dice-npc-name">NPC / 敌方 <small>可输入任意名字</small></label>' +
          '<input class="input" id="dice-npc-name" type="text" maxlength="40" value="' + esc(String(d.npcName || '')) + '" placeholder="例如：灰吼 A / 酒保老葛" list="dice-npc-names" autocomplete="off" data-input="dice-npc-name">' +
          '<datalist id="dice-npc-names">' + diceNpcNameSuggestions().map(function (name) { return '<option value="' + esc(name) + '"></option>'; }).join('') + '</datalist></div>' +
        '<div class="field"><label class="field-label" for="dice-manual-a">骰子 A</label>' +
          '<select class="select" id="dice-manual-a" data-change="dice-manual-a">' + diceSideOptionsHTML(d.manualA) + '</select></div>' +
        '<div class="field"><label class="field-label" for="dice-manual-b">骰子 B</label>' +
          '<select class="select" id="dice-manual-b" data-change="dice-manual-b">' + diceSideOptionsHTML(d.manualB) + '</select></div>';
    } else {
      topFields = '<div class="field"><label class="field-label" for="dice-manual-a">骰子 A</label>' +
          '<select class="select" id="dice-manual-a" data-change="dice-manual-a">' + diceSideOptionsHTML(d.manualA) + '</select></div>' +
        '<div class="field"><label class="field-label" for="dice-manual-b">骰子 B</label>' +
          '<select class="select" id="dice-manual-b" data-change="dice-manual-b">' + diceSideOptionsHTML(d.manualB) + '</select></div>';
    }
    var chips = [7, 10, 13, 16].map(function (n) {
      var active = !d.free && Number(d.dl) === n && !trimSlash(d.customDl);
      return '<button class="dl-chip' + (active ? ' active' : '') + '" type="button" data-action="dice-dl" data-dl="' + n + '" aria-pressed="' + (active ? 'true' : 'false') + '"><b>DL</b>' + n + '</button>';
    }).join('');
    var freeChip = '<button class="dl-chip dl-chip-free' + (d.free ? ' active' : '') + '" type="button" data-action="dice-free" aria-pressed="' + (d.free ? 'true' : 'false') + '"><b>自由</b>不设 DL</button>';
    var rollText = (mode === 'npc' ? '为 NPC 掷' : '掷') + (d.free ? '自由检定' : '骰');
    return '<div class="dice-form">' +
      '<div class="dice-mode-row"><span class="field-label">掷骰者</span><div class="segmented dice-mode-btns" role="group" aria-label="选择掷骰者">' + modeButtons + '</div><span class="dice-mode-tip">' + esc(modeTip) + '</span></div>' +
      (mode === 'npc' ? '<p class="dice-mode-note">' + icon('info') + ' 结果会写入「公开检定记录」；在线网团中会同步到所有玩家的公开掷骰流。</p>' : '') +
      '<div class="' + (mode === 'manual' ? 'form-grid' : 'form-grid form-grid-3') + '">' + topFields + '</div>' +
      '<div class="mod-row mt-12">' +
        '<div class="field"><label class="field-label" for="dice-mod">修正值</label><input class="input" id="dice-mod" type="number" step="1" value="' + esc(String(d.mod)) + '" data-input="dice-mod"></div>' +
        '<div class="field"><label class="field-label" for="dice-custom-dl">自定义 DL</label><input class="input" id="dice-custom-dl" type="number" min="0" step="1" value="' + (d.free ? '' : esc(String(d.customDl))) + '" placeholder="' + (d.free ? '自由检定不使用 DL' : '留空则使用常用难度') + '"' + (d.free ? ' disabled' : '') + ' data-input="dice-custom-dl"></div>' +
      '</div>' +
      '<div class="field mt-12"><span class="field-label">常用难度 <small>DL = 难度等级；选「自由」则不设难度</small></span><div class="dl-chips">' + chips + freeChip + '</div></div>' +
      '<div class="roll-actions">' +
        '<span class="roll-hint">' + (d.free ? '自由检定：不设 DL，只看总计；大成功 / 大失败照常判定。' : '大成功：两骰同点且结果不低于 6；大失败：双 1。') + '</span>' +
        '<div class="btn-group">' +
          (hero ? '<button class="btn btn-soft" type="button" data-action="dice-fill-init">' + icon('compass') + ' 填入先攻修正</button>' : '') +
          '<button class="btn btn-primary" type="button" data-action="dice-roll">' + icon(mode === 'npc' ? 'target' : 'dice') + ' ' + rollText + '</button>' +
        '</div>' +
      '</div>' +
    '</div>';
  }

  function attackFormulaText(hero, profile) {
    var keys = profile.attrKeys && profile.attrKeys.length ? profile.attrKeys : ['DEX', 'INS'];
    var sides = keys.map(function (k) {
      var attr = FU.ATTRS[String(k).toLowerCase()];
      return (attr ? attr.upper : String(k).toUpperCase()) + ' d' + (Number(hero.attrs[String(k).toLowerCase()]) || 8);
    }).join(' + ');
    var hitBonus = diceInt(profile.hitBonus, 0);
    var hrBonus = diceInt(profile.hrBonus, 0);
    var text = '命中：' + sides + (hitBonus ? ' ' + signed(hitBonus) : '') + '。';
    if (profile.noDamage) {
      text += '伤害：命中后按描述结算。';
    } else if (profile.resource === 'mp') {
      text += '精神削减：HR' + (hrBonus ? ' + ' + hrBonus : '') + '（忽略相性与防御）。';
    } else {
      text += '伤害：HR' + (hrBonus ? ' + ' + hrBonus : '') + ' ' + (profile.damageType || '伤害') + '。';
    }
    text += '对抗' + (profile.defenseType === 'mdef' ? '魔防' : '物防') + '。';
    return text;
  }

  function simulateAttack(hero, profile, opts) {
    opts = opts || {};
    var keys = profile.attrKeys && profile.attrKeys.length ? profile.attrKeys : ['DEX', 'INS'];
    var sides = keys.map(function (k) { return Number(hero.attrs[String(k).toLowerCase()]) || 8; });
    var defense = Math.max(0, diceInt(opts.defense, 10));
    var mod = diceInt(opts.mod, 0);
    var hitBonus = diceInt(profile.hitBonus, 0);
    var hrBonus = diceInt(profile.hrBonus, 0);
    var noDamage = !!profile.noDamage;
    var resource = profile.resource === 'mp' ? 'mp' : 'hp';
    var check = FU.rollCheck({ dice: sides, mod: hitBonus + mod, dl: defense });
    var r = {
      heroId: hero.id,
      heroName: hero.name,
      profileId: profile.id,
      profileName: profile.name,
      profileKind: profile.kind,
      attrKeys: keys.slice(),
      dice: sides,
      defense: defense,
      defenseType: profile.defenseType === 'mdef' ? 'mdef' : 'pdef',
      hitBonus: hitBonus,
      hrBonus: hrBonus,
      mod: mod,
      check: check,
      hit: check.success,
      crit: check.crit,
      fumble: check.fumble,
      rawDamage: 0,
      amount: 0,
      effectMode: 'none',
      affinity: 'normal',
      resource: resource,
      guardApplied: false,
      drain: !!profile.drain,
      noDamage: noDamage,
      immune: false,
      damageType: profile.damageType || '伤害',
      notes: []
    };
    if (check.crit) r.notes.push('大成功：自动命中并忽略目标防御值。');
    if (check.fumble) r.notes.push('大失败：攻击自动失败。');
    if (!check.success) return r;
    r.rawDamage = check.hr + hrBonus;
    if (resource === 'mp') {
      r.amount = r.rawDamage;
      r.effectMode = 'damage';
      r.notes.push('精神削减无视伤害相性与防御。');
      return r;
    }
    if (noDamage) {
      r.amount = 0;
      r.effectMode = 'none';
      r.notes.push('该攻击没有固定伤害，命中后按描述结算。');
      return r;
    }
    var affinity = ['normal', 'weak', 'resist', 'immune', 'absorb'].indexOf(opts.affinity) >= 0 ? opts.affinity : 'normal';
    r.affinity = affinity;
    if (affinity === 'immune') {
      r.immune = true;
      r.amount = 0;
      r.notes.push('目标免疫该伤害类型。');
      return r;
    }
    if (affinity === 'absorb') {
      r.amount = r.rawDamage;
      r.effectMode = 'heal';
      r.notes.push('目标吸收这次伤害并恢复等量生命。');
      return r;
    }
    var weak = affinity === 'weak';
    var resist = affinity === 'resist';
    var guard = !!opts.useGuard;
    var cancel = weak && (resist || guard);
    if (weak) r.notes.push('弱点：伤害 ×2。');
    if (resist) r.notes.push('抵抗：伤害减半。');
    if (guard) r.notes.push('防御：伤害减半。');
    if (cancel) r.notes.push('增减效果相消，伤害回到原值。');
    r.amount = cancel ? r.rawDamage : weak ? r.rawDamage * 2 : (resist || guard ? Math.floor(r.rawDamage / 2) : r.rawDamage);
    r.effectMode = 'damage';
    r.guardApplied = guard;
    return r;
  }

  function attackOutcomeMeta(r) {
    if (r.crit) return { label: '大成功', kind: 'gold' };
    if (r.fumble) return { label: '大失败', kind: 'wine' };
    if (r.hit) return { label: '命中', kind: 'forest' };
    return { label: '未命中', kind: 'muted' };
  }

  function attackDamageSummary(r) {
    if (!r.hit) return { big: '—', small: '未命中' };
    if (r.noDamage) return { big: '效果', small: '命中后按描述结算' };
    if (r.resource === 'mp') return { big: String(r.amount), small: '点精神值削减' + (r.drain ? '，并按实际损失回复' : '') };
    if (r.effectMode === 'heal') return { big: '+' + r.amount, small: '点生命值恢复' };
    if (r.immune) return { big: '0', small: '点伤害（免疫）' };
    return { big: String(r.amount), small: '点' + r.damageType + '伤害' };
  }

  function attackDetailText(r) {
    var extra = r.hitBonus + r.mod;
    var parts = ['d' + r.dice[0] + '(' + r.check.a + ')', 'd' + r.dice[1] + '(' + r.check.b + ')'];
    if (extra) parts.push((extra > 0 ? '+ ' : '− ') + Math.abs(extra));
    var text = '命中：' + parts.join(' ') + ' = ' + r.check.total + ' 对 ' + (r.defenseType === 'mdef' ? '魔防 ' : '物防 ') + r.defense + '。';
    if (r.hit) text += ' 伤害：HR ' + r.check.hr + (r.hrBonus ? ' + ' + r.hrBonus : '') + ' = ' + r.rawDamage + '。';
    if (r.notes.length) text += ' ' + r.notes.join(' ');
    return text;
  }

  function attackHistoryResult(r) {
    if (!r.hit) return r.fumble ? '大失败' : '未命中';
    var prefix = r.crit ? '大成功 · ' : '';
    if (r.noDamage) return prefix + '命中 · 特殊效果';
    if (r.resource === 'mp') return prefix + '命中 · 削减 ' + r.amount + ' 精神';
    if (r.effectMode === 'heal') return prefix + '命中 · 吸收 ' + r.amount;
    if (r.immune) return prefix + '命中 · 免疫';
    return prefix + '命中 · 伤害 ' + r.amount;
  }

  function attackResultHTML() {
    var r = ui.dice.attackResult;
    if (!r) return '';
    var meta = attackOutcomeMeta(r);
    var dmg = attackDamageSummary(r);
    return '<div class="attack-preview">' +
      '<div class="preview-line"><span class="chip chip-' + meta.kind + '">' + meta.label + '</span>' +
        '<span class="strong">' + esc(r.heroName) + ' · ' + esc(r.profileName) + '</span>' +
        '<span>对抗' + (r.defenseType === 'mdef' ? '魔防' : '物防') + ' ' + r.defense + '</span></div>' +
      '<div class="preview-damage"><b>' + esc(dmg.big) + '</b><span>' + esc(dmg.small) + '</span></div>' +
      '<div class="preview-formula">' + esc(attackDetailText(r)) + '</div>' +
    '</div>';
  }

  function quickAttackCardHTML() {
    var a = ui.dice.attack;
    var hero = a.heroId ? heroById(a.heroId) : null;
    var profiles = hero ? FU.heroAttackProfiles(hero) : [];
    var profile = profiles.filter(function (p) { return p.id === a.profileId; })[0] || profiles[0] || null;
    if (profile) a.profileId = profile.id;
    var head = '<div class="card-head"><div><div class="card-kicker">QUICK ATTACK</div><h2>快速攻击</h2></div><span class="card-note">只掷骰与估算伤害，不改动资源</span></div>';
    if (!state.heroes.length) {
      return '<div class="card">' + head + '<div class="soft-empty">' + icon('swords') +
        '<span>还没有英雄。先创建一位英雄，才能预览武器与法术的攻击。</span>' +
        '<button class="btn btn-ghost btn-sm mt-8" type="button" data-action="new-hero">' + icon('plus') + ' 新建英雄</button></div></div>';
    }
    var heroOptions = '<option value="">选择英雄…</option>' + state.heroes.map(function (h) {
      return '<option value="' + esc(h.id) + '"' + (h.id === a.heroId ? ' selected' : '') + '>' + esc(h.name) + '</option>';
    }).join('');
    var profileOptions;
    if (profile) {
      profileOptions = profiles.map(function (p) {
        return '<option value="' + esc(p.id) + '"' + (p.id === profile.id ? ' selected' : '') + '>' + esc(p.name + ' · ' + diceProfileKind(p.kind)) + '</option>';
      }).join('');
    } else {
      profileOptions = '<option value="">' + (hero ? '这门档案不可用' : '先选择英雄') + '</option>';
    }
    var noProfile = !profile;
    var noEffect = noProfile || profile.resource === 'mp' || profile.noDamage;
    var affinityOptions = DICE_AFFINITIES.map(function (x) {
      return '<option value="' + x.id + '"' + (a.affinity === x.id ? ' selected' : '') + '>' + esc(x.label) + '</option>';
    }).join('');
    var disabled = noProfile ? ' disabled' : '';
    var preview = profile
      ? '<div class="attack-preview"><div class="preview-line"><span class="chip chip-gold">' + esc(diceProfileKind(profile.kind)) + '</span>' +
          '<span class="strong">' + esc(profile.name) + '</span></div>' +
          '<div class="preview-formula">' + esc(attackFormulaText(hero, profile)) + '</div></div>'
      : '<div class="attack-preview"><div class="preview-formula">选择一位英雄和攻击档案后，这里会显示命中与伤害公式。</div></div>';
    return '<div class="card">' + head +
      '<div class="form-grid form-grid-3">' +
        '<div class="field"><label class="field-label" for="dice-attack-hero">英雄</label>' +
          '<select class="select" id="dice-attack-hero" data-change="dice-attack-hero">' + heroOptions + '</select></div>' +
        '<div class="field"><label class="field-label" for="dice-attack-profile">攻击档案</label>' +
          '<select class="select" id="dice-attack-profile" data-change="dice-attack-profile"' + disabled + '>' + profileOptions + '</select></div>' +
        '<div class="field"><label class="field-label" for="dice-attack-defense">目标防御值</label>' +
          '<input class="input" id="dice-attack-defense" type="number" min="0" step="1" value="' + esc(String(a.defense)) + '" data-input="dice-attack-defense"' + disabled + '></div>' +
      '</div>' +
      '<div class="form-grid form-grid-3 mt-12">' +
        '<div class="field"><label class="field-label" for="dice-attack-mod">修正值</label>' +
          '<input class="input" id="dice-attack-mod" type="number" step="1" value="' + esc(String(a.mod)) + '" data-input="dice-attack-mod"' + disabled + '></div>' +
        '<div class="field"><label class="field-label" for="dice-attack-affinity">伤害相性</label>' +
          '<select class="select" id="dice-attack-affinity" data-change="dice-attack-affinity"' + (noEffect ? ' disabled' : '') + '>' + affinityOptions + '</select></div>' +
        '<div class="field"><span class="field-label">目标状态</span><label class="checkline"><input type="checkbox" data-change="dice-attack-guard"' + (a.guard ? ' checked' : '') + (noEffect ? ' disabled' : '') + '><span>' + (noEffect ? '不适用' : '目标处于防御（伤害减半）') + '</span></label></div>' +
      '</div>' +
      preview +
      '<div class="roll-actions">' +
        '<span class="roll-hint">大成功自动命中；大失败自动失手。' + (noProfile ? '' : (profile.resource === 'mp' ? '精神削减忽略相性与防御。' : profile.noDamage ? '这个档案没有固定伤害。' : '')) + '</span>' +
        '<div class="btn-group"><button class="btn btn-primary" type="button" data-action="dice-attack-roll"' + disabled + '>' + icon('swords') + ' 掷攻击检定</button></div>' +
      '</div>' +
      '<div id="dice-attack-result-wrap">' + attackResultHTML() + '</div>' +
    '</div>';
  }

  function historyItemHTML(item) {
    return '<div class="history-item">' +
      '<span class="history-dot ' + esc(item.tone || 'info') + '"></span>' +
      '<div class="history-main">' +
        '<div class="history-title">' + esc(item.title || '检定') + '</div>' +
        '<div class="history-result">' + esc(item.result || '') + '</div>' +
        (item.detail ? '<div class="history-detail">' + esc(item.detail) + '</div>' : '') +
      '</div>' +
      '<span class="history-time">' + esc(timeHM(item.time)) + '</span>' +
    '</div>';
  }

  function diceHistoryCardHTML() {
    var items = state.history || [];
    return '<div class="card"><div class="card-head"><div><div class="card-kicker">ROLL LOG</div><h2>最近检定</h2></div><span class="card-note">' + items.length + ' 条 · 上限 30 条</span></div>' +
      (items.length
        ? '<div class="history-list scroll">' + items.map(historyItemHTML).join('') + '</div>'
        : '<div class="soft-empty">' + icon('scroll') + '<span>还没有掷过骰子。从一次 DL 10 的检定开始吧。</span></div>') +
    '</div>';
  }

  function diceOpportunitiesCardHTML() {
    return '<div class="card"><div class="card-head"><div><div class="card-kicker">OPPORTUNITY</div><h2>大成功时的一个机会</h2></div><span class="card-note">大成功时选 1 项</span></div>' +
      '<div class="opp-list">' + FU.OPPORTUNITIES.map(function (o, i) {
        return '<div class="opp-item"><span class="opp-num">' + (i + 1) + '</span><div class="opp-text"><span class="opp-name">' + esc(o.name) + '</span><span class="opp-desc">' + esc(o.desc) + '</span></div></div>';
      }).join('') + '</div>' +
    '</div>';
  }

  function renderDicePage() {
    ensureDiceDefaults();
    var pool = dicePool();
    var actions = (state.history.length
      ? '<button class="btn btn-ghost" type="button" data-action="clear-history">' + icon('trash') + '清空记录</button>'
      : '') +
      '<button class="btn btn-primary" type="button" data-action="navigate" data-page="combat">' + icon('swords') + '前往冲突</button>';
    var checkNote = pool.mode === 'npc'
      ? 'NPC · ' + esc(pool.npcName || '未命名 NPC')
      : pool.hero ? esc(pool.hero.name) + ' · ' + esc(pool.labels.join(' + ')) : '手动骰面';
    return pageHead('DICE & CHECKS', '掷骰与检定',
      '属性检定、攻击命中与伤害预览。自动处理大成功、大失败与伤害相性；「掷骰者」可切换英雄、NPC / 敌方或手动骰面，结果会写入最近的检定记录。',
      actions) +
      '<div class="dice-grid">' +
        '<div class="dice-col">' +
          '<div class="card"><div class="card-head"><div><div class="card-kicker">ATTRIBUTE CHECK</div><h2>属性检定</h2></div><span class="card-note" id="dice-check-note">' + checkNote + '</span></div>' +
            '<div id="dice-stage-wrap">' + diceStageHTML() + '</div>' + diceCheckFormHTML() + '</div>' +
          quickAttackCardHTML() +
        '</div>' +
        '<div class="dice-col">' + diceHistoryCardHTML() + diceOpportunitiesCardHTML() + '</div>' +
      '</div>';
  }

  function resetDiceCheck() {
    var d = ui.dice;
    d.result = null;
    d.fpAwarded = false;
    d.fresh = false;
  }

  function clearDiceCheckVisual() {
    var d = ui.dice;
    if (!d.result) return;
    d.result = null;
    d.fpAwarded = false;
    d.fresh = false;
    var wrap = $('#dice-stage-wrap');
    if (wrap) wrap.innerHTML = diceStageHTML();
  }

  function clearDiceAttackVisual() {
    var d = ui.dice;
    d.attackResult = null;
    d.attackFresh = false;
    var wrap = $('#dice-attack-result-wrap');
    if (wrap) wrap.innerHTML = '';
  }

  onChange('dice-hero', function (el) {
    ui.dice.mode = 'hero';
    ui.dice.heroId = el.value;
    resetDiceCheck();
    renderPage();
  });

  onChange('dice-attr-a', function (el) {
    ui.dice.attrA = DICE_ATTR_KEYS.indexOf(el.value) >= 0 ? el.value : 'dex';
    resetDiceCheck();
    renderPage();
  });

  onChange('dice-attr-b', function (el) {
    ui.dice.attrB = DICE_ATTR_KEYS.indexOf(el.value) >= 0 ? el.value : 'ins';
    resetDiceCheck();
    renderPage();
  });

  onChange('dice-manual-a', function (el) {
    ui.dice.manualA = diceInt(el.value, 8);
    resetDiceCheck();
    renderPage();
  });

  onChange('dice-manual-b', function (el) {
    ui.dice.manualB = diceInt(el.value, 8);
    resetDiceCheck();
    renderPage();
  });

  onInput('dice-npc-name', function (el) {
    var d = ui.dice;
    d.npcName = String(el.value || '');
    d.result = null;
    d.fpAwarded = false;
    d.fresh = false;
    var wrap = $('#dice-stage-wrap');
    if (wrap) wrap.innerHTML = diceStageHTML();
    var note = $('#dice-check-note');
    if (note) note.textContent = 'NPC · ' + (d.npcName.trim() || '未命名 NPC');
  });

  onInput('dice-mod', function (el) {
    ui.dice.mod = diceInt(el.value, 0);
    clearDiceCheckVisual();
  });

  onInput('dice-custom-dl', function (el) {
    var d = ui.dice;
    d.free = false;
    d.customDl = el.value;
    if (!trimSlash(d.customDl)) {
      d.dl = 10;
    } else {
      var n = Number(d.customDl);
      if (isFinite(n)) d.dl = Math.max(0, Math.round(n));
    }
    var custom = !!trimSlash(d.customDl);
    $$('.dl-chip').forEach(function (chip) {
      var on = !custom && chip.dataset.dl !== undefined && Number(chip.dataset.dl) === Number(d.dl);
      chip.classList.toggle('active', on);
      chip.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    clearDiceCheckVisual();
  });

  onAction('dice-dl', function (el) {
    var n = diceInt(el.dataset.dl, 10);
    ui.dice.free = false;
    ui.dice.dl = n;
    ui.dice.customDl = '';
    resetDiceCheck();
    renderPage();
  });

  onAction('dice-free', function () {
    var d = ui.dice;
    d.free = d.free !== true;
    d.customDl = '';
    resetDiceCheck();
    renderPage();
  });

  onAction('dice-mode', function (el) {
    var mode = el.dataset.mode;
    if (DICE_MODES.indexOf(mode) < 0) return;
    if (mode === 'hero' && !state.heroes.length) {
      toast('还没有英雄，先用「NPC / 敌方」或「手动骰面」。');
      return;
    }
    ui.dice.mode = mode;
    if (mode === 'hero' && !heroById(ui.dice.heroId)) {
      ui.dice.heroId = state.heroes[0] ? state.heroes[0].id : '';
    }
    resetDiceCheck();
    renderPage();
    if (mode === 'npc') {
      var input = $('#dice-npc-name');
      if (input) { try { input.focus(); } catch (err) {} }
    }
  });

  onAction('dice-roll', function () {
    var d = ui.dice;
    ensureDiceDefaults();
    var pool = dicePool();
    var freeRoll = d.free === true;
    d.mod = diceInt(d.mod, 0);
    d.dl = Math.max(0, diceInt(d.dl, 10));
    var r = FU.rollCheck({ dice: pool.sides, mod: d.mod, dl: freeRoll ? null : d.dl, free: freeRoll });
    r.heroId = pool.hero ? pool.hero.id : null;
    r.heroName = pool.hero ? pool.hero.name : '';
    r.rollKind = pool.mode;
    r.npcName = pool.npcName || '';
    r.labelA = pool.labels[0];
    r.labelB = pool.labels[1];
    d.result = r;
    d.fpAwarded = false;
    d.fresh = true;
    d.rollToken += 1;
    var title;
    if (pool.mode === 'npc') {
      title = 'NPC · ' + (pool.npcName || '未命名 NPC') + ' · ' + pool.labels[0] + ' + ' + pool.labels[1] + ' 检定';
    } else if (pool.hero) {
      title = pool.hero.name + ' · ' + pool.labels[0] + ' + ' + pool.labels[1] + ' 检定';
    } else {
      title = '手动检定 · ' + pool.labels[0] + ' + ' + pool.labels[1];
    }
    FU.pushHistory(state, {
      type: 'check',
      title: title,
      result: freeRoll
        ? '自由检定 · 总计 ' + r.total + (r.crit ? ' · 大成功' : r.fumble ? ' · 大失败' : '')
        : r.total + ' 对 DL ' + r.dl + ' · ' + diceOutcomeLabel(r.outcome),
      tone: diceOutcomeTone(r.outcome),
      detail: diceFormula(r)
    });
    commit();
  });

  onAction('dice-fp', function (el) {
    var d = ui.dice;
    var hero = heroById(el.dataset.heroId);
    if (!hero || !d.result || d.fpAwarded) return;
    if (heroInCombat(hero.id)) {
      toast('该英雄正处于冲突中，请在冲突页为对应单位调整物语点。');
      return;
    }
    hero.state.fp = Math.min(99, Math.max(0, Number(hero.state.fp) || 0) + 1);
    d.fpAwarded = true;
    commit('已为 ' + hero.name + ' 记入 1 点物语点。');
  });

  onAction('dice-fill-init', function () {
    var pool = dicePool();
    if (!pool.hero) {
      toast('先选择一位英雄，再填入先攻修正。');
      return;
    }
    var derived = FU.deriveHero(pool.hero);
    ui.dice.mod = Number(derived.init) || 0;
    resetDiceCheck();
    commit('已填入 ' + pool.hero.name + ' 的先攻修正 ' + signed(ui.dice.mod) + '。');
  });

  onChange('dice-attack-hero', function (el) {
    var a = ui.dice.attack;
    a.heroId = el.value;
    a.profileId = '';
    var hero = a.heroId ? heroById(a.heroId) : null;
    if (hero) {
      var profiles = FU.heroAttackProfiles(hero);
      a.profileId = profiles[0] ? profiles[0].id : '';
    }
    ui.dice.attackResult = null;
    ui.dice.attackFresh = false;
    renderPage();
  });

  onChange('dice-attack-profile', function (el) {
    ui.dice.attack.profileId = el.value;
    ui.dice.attackResult = null;
    ui.dice.attackFresh = false;
    renderPage();
  });

  onChange('dice-attack-affinity', function (el) {
    ui.dice.attack.affinity = DICE_AFFINITIES.some(function (x) { return x.id === el.value; }) ? el.value : 'normal';
    ui.dice.attackResult = null;
    renderPage();
  });

  onChange('dice-attack-guard', function (el) {
    ui.dice.attack.guard = !!el.checked;
    ui.dice.attackResult = null;
    renderPage();
  });

  onInput('dice-attack-defense', function (el) {
    ui.dice.attack.defense = Math.max(0, diceInt(el.value, 10));
    clearDiceAttackVisual();
  });

  onInput('dice-attack-mod', function (el) {
    ui.dice.attack.mod = diceInt(el.value, 0);
    clearDiceAttackVisual();
  });

  onAction('dice-attack-roll', function () {
    var a = ui.dice.attack;
    var hero = a.heroId ? heroById(a.heroId) : null;
    if (!hero) {
      toast('先选择一位英雄，再掷攻击检定。');
      return;
    }
    var profiles = FU.heroAttackProfiles(hero);
    var profile = profiles.filter(function (p) { return p.id === a.profileId; })[0] || profiles[0] || null;
    if (!profile) {
      toast('这位英雄没有可用的攻击档案。');
      return;
    }
    a.profileId = profile.id;
    var r = simulateAttack(hero, profile, { defense: a.defense, mod: a.mod, affinity: a.affinity, useGuard: !!a.guard });
    ui.dice.attackResult = r;
    FU.pushHistory(state, {
      type: 'attack',
      title: hero.name + ' · ' + profile.name + ' 命中检定',
      result: attackHistoryResult(r),
      tone: r.crit ? 'crit' : r.fumble ? 'fumble' : r.hit ? 'attack' : 'fail',
      detail: attackDetailText(r)
    });
    commit();
  });

  onAction('clear-history', function () {
    if (!state.history.length) return;
    openConfirm({
      icon: 'trash',
      title: '清空检定记录？',
      text: '最近 30 条检定与攻击结果会从记录中移除，不影响英雄与战役数据。',
      confirmLabel: '清空记录',
      cancelLabel: '保留',
      danger: true,
      onConfirm: function () {
        state.history = [];
        commit('检定记录已清空。');
      }
    });
  });

  /* -------------------------------- combat -------------------------------- */

  var FOE_ROLE_ORDER = ['minion', 'elite', 'champion'];

  function refreshPage() {
    var y = window.scrollY;
    renderPage();
    window.scrollTo(0, y);
  }

  function combatUnit(combat, id) {
    if (!combat || !Array.isArray(combat.units)) return null;
    return combat.units.filter(function (u) { return u.id === id; })[0] || null;
  }

  function currentCombatUnit(combat) {
    return combat ? combatUnit(combat, combat.currentUnitId) : null;
  }

  function sideLabel(side) {
    return side === 'foe' ? '敌方' : '英雄方';
  }

  function foeSuffix(index) {
    var i = Math.max(0, diceInt(index, 0));
    var s = '';
    do {
      s = String.fromCharCode(65 + (i % 26)) + s;
      i = Math.floor(i / 26) - 1;
    } while (i >= 0);
    return s;
  }

  function bestiaryForSelect() {
    return (state.customMobs || []).concat(D.bestiary).sort(function (a, b) {
      return (a.level - b.level) || String(a.name).localeCompare(String(b.name), 'zh-Hans-CN');
    });
  }

  function presetFoeSpecs(preset) {
    var list = preset && Array.isArray(preset.foes) ? preset.foes : [];
    return list.filter(function (g) { return g && g.mob; }).map(function (g) {
      var role = FU.ROLE_INFO[g.role] ? g.role : 'minion';
      return {
        mobId: g.mob.id,
        role: role,
        count: Math.max(1, Math.min(8, diceInt(g.count, 1))),
        troops: role === 'champion' ? 2 : 1
      };
    });
  }

  function expandFoeSpecs(specs) {
    var out = [];
    (specs || []).forEach(function (spec) {
      var mob = spec ? mobById(spec.mobId) : null;
      if (!mob) return;
      var role = FU.ROLE_INFO[spec.role] ? spec.role : 'minion';
      var count = Math.max(1, Math.min(8, diceInt(spec.count, 1)));
      var troops = role === 'champion' ? Math.max(2, Math.min(12, diceInt(spec.troops, 2))) : 1;
      for (var i = 0; i < count; i++) out.push({ mob: mob, role: role, troops: troops });
    });
    return out;
  }

  function setupFoePreview() {
    var s = ui.combatSetup || { foeSpecs: [] };
    var list = expandFoeSpecs(s.foeSpecs);
    var maxInit = null;
    list.forEach(function (item) {
      var u = FU.createFoeUnit(item.mob, { id: 'preview', role: item.role, troops: item.troops });
      if (u && u.alive) maxInit = maxInit === null ? u.init : Math.max(maxInit, u.init);
    });
    return { units: list, count: list.length, maxInit: maxInit };
  }

  function defaultCombatSetup() {
    var preset = FU.PRESET_ENCOUNTERS[0] || null;
    var ids = state.heroes.map(function (h) { return h.id; });
    var sorted = bestiaryForSelect();
    return {
      heroIds: ids,
      presetId: preset ? preset.id : null,
      name: preset ? preset.name : '自定义遭遇',
      foeSpecs: presetFoeSpecs(preset),
      initLeadId: ids.length ? ids[0] : '',
      initResult: null,
      firstSide: 'hero',
      fullHeal: true,
      builderMobId: sorted.length ? sorted[0].id : '',
      builderRole: 'minion',
      builderQty: 1
    };
  }

  function ensureCombatSetup() {
    if (!ui.combatSetup) ui.combatSetup = defaultCombatSetup();
    var s = ui.combatSetup;
    var validHeroIds = state.heroes.map(function (h) { return h.id; });
    var list = Array.isArray(s.heroIds) ? s.heroIds : [];
    s.heroIds = list.filter(function (id, idx, arr) {
      return validHeroIds.indexOf(id) >= 0 && arr.indexOf(id) === idx;
    });
    s.foeSpecs = (Array.isArray(s.foeSpecs) ? s.foeSpecs : []).filter(function (spec) {
      return spec && mobById(spec.mobId) && FU.ROLE_INFO[spec.role];
    }).map(function (spec) {
      return {
        mobId: spec.mobId,
        role: spec.role,
        count: Math.max(1, Math.min(8, diceInt(spec.count, 1))),
        troops: spec.role === 'champion' ? Math.max(2, Math.min(12, diceInt(spec.troops, 2))) : 1
      };
    });
    s.fullHeal = s.fullHeal !== false;
    s.firstSide = s.firstSide === 'foe' ? 'foe' : 'hero';
    if (typeof s.name !== 'string') s.name = '自定义遭遇';
    if (s.heroIds.indexOf(s.initLeadId) < 0) s.initLeadId = s.heroIds.length ? s.heroIds[0] : '';
    if (s.initResult === undefined) s.initResult = null;
    var sorted = bestiaryForSelect();
    if (!s.builderMobId || !mobById(s.builderMobId)) s.builderMobId = sorted.length ? sorted[0].id : '';
    if (!FU.ROLE_INFO[s.builderRole]) s.builderRole = 'minion';
    s.builderQty = Math.max(1, Math.min(12, diceInt(s.builderQty, 1)));
    return s;
  }

  function setupHeroes() {
    var s = ensureCombatSetup();
    return state.heroes.filter(function (h) { return s.heroIds.indexOf(h.id) >= 0; });
  }

  function foesFromSetup() {
    var s = ensureCombatSetup();
    var list = expandFoeSpecs(s.foeSpecs);
    var counts = {};
    var seen = {};
    list.forEach(function (item) {
      counts[item.mob.name] = (counts[item.mob.name] || 0) + 1;
    });
    return list.map(function (item) {
      var base = item.mob.name;
      var name = base;
      if (counts[base] > 1) {
        var idx = seen[base] || 0;
        name = base + ' ' + foeSuffix(idx);
        seen[base] = idx + 1;
      }
      return FU.createFoeUnit(item.mob, {
        id: FU.uid('foe'), role: item.role, troops: item.troops, name: name
      });
    });
  }

  function rollDetailText(roll) {
    var dice = roll.dice || [6, 6];
    var parts = ['d' + dice[0] + '(' + roll.a + ')', 'd' + dice[1] + '(' + roll.b + ')'];
    if (roll.mod) parts.push((roll.mod > 0 ? '+ ' : '− ') + Math.abs(roll.mod));
    var text = parts.join(' ') + ' = ' + roll.total + ' 对 DL ' + roll.dl;
    if (roll.crit) text += ' · 大成功';
    if (roll.fumble) text += ' · 大失败';
    return text;
  }

  function initiativeResultHTML(r) {
    if (!r || !r.lead) return '';
    var rows = '<div class="init-log-row"><span>领队 · ' + esc(r.lead.name) + '</span><span>' + esc(rollDetailText(r.lead)) + '</span></div>';
    (r.supports || []).forEach(function (sp) {
      rows += '<div class="init-log-row"><span>支援 · ' + esc(sp.name) + '</span><span>' + esc(rollDetailText(sp)) + (sp.bonus ? ' · +1' : '') + '</span></div>';
    });
    if (!r.supports || !r.supports.length) {
      rows += '<div class="init-log-row"><span>支援</span><span>没有其他英雄参与</span></div>';
    }
    return '<div class="init-result">' +
      '<div><b>' + (r.success ? '英雄方先手' : '敌方先手') + '</b> · 合计 ' + r.total + ' 对 DL ' + r.dl + '（领队 ' + r.lead.total + ' + 支援 ' + r.bonus + '）</div>' +
      '<div class="init-log">' + rows + '</div>' +
    '</div>';
  }

  function foeRoleOptionsHTML(selected) {
    return FOE_ROLE_ORDER.map(function (role) {
      var info = FU.ROLE_INFO[role] || { name: role };
      var label = info.name + (role === 'elite' ? ' · 2 次行动' : role === 'champion' ? ' · 多动' : ' · 1 次行动');
      return '<option value="' + role + '"' + (role === selected ? ' selected' : '') + '>' + esc(label) + '</option>';
    }).join('');
  }

  function combatHeroPickHTML(hero, selected) {
    var d = FU.deriveHero(hero);
    var st = hero.state || { hp: d.maxHp, mp: d.maxMp };
    return '<button class="hero-pick' + (selected ? ' selected' : '') + '" type="button" data-action="setup-toggle-hero" data-hero-id="' + esc(hero.id) + '" aria-pressed="' + (selected ? 'true' : 'false') + '">' +
      '<span class="hero-pick-mark">' + (selected ? icon('check') : '') + '</span>' +
      '<span class="hero-pick-copy"><span class="hero-pick-name">' + esc(hero.name) + '</span>' +
        '<span class="hero-pick-meta">Lv.' + d.level + ' · ' + esc(classesLine(hero)) + ' · HP ' + st.hp + '/' + d.maxHp + '</span></span>' +
    '</button>';
  }

  function renderCombatSetupPage() {
    var s = ensureCombatSetup();
    var preview = setupFoePreview();
    var selectedHeroes = setupHeroes();
    var canInit = selectedHeroes.length > 0 && preview.maxInit !== null;
    var canStart = selectedHeroes.length > 0 && preview.count > 0;
    var sortedMobs = bestiaryForSelect();

    var heroPicks = state.heroes.map(function (h) {
      return combatHeroPickHTML(h, s.heroIds.indexOf(h.id) >= 0);
    }).join('');
    var heroEmpty = '<div class="soft-empty">' + icon('users') +
      '<span>还没有英雄。先创建一位英雄，才能组队开始冲突。</span>' +
      '<button class="btn btn-ghost btn-sm mt-8" type="button" data-action="new-hero">' + icon('plus') + ' 新建英雄</button></div>';
    var heroCard = '<div class="card"><div class="card-head"><div><div class="card-kicker">PARTY</div><h2>参战英雄</h2></div>' +
      (state.heroes.length
        ? '<div class="btn-group"><button class="btn btn-ghost btn-sm" type="button" data-action="setup-heroes-all">全选</button>' +
          '<button class="btn btn-ghost btn-sm" type="button" data-action="setup-heroes-none">清空</button></div>'
        : '') +
      '</div>' +
      (state.heroes.length ? '<div class="setup-hero-picks">' + heroPicks + '</div>' : heroEmpty) +
    '</div>';

    var presetCards = (FU.PRESET_ENCOUNTERS || []).map(function (p) {
      var foes = (p.foes || []).map(function (g) {
        var role = FU.ROLE_INFO[g.role] ? g.role : 'minion';
        var note = role === 'champion' ? ' · 冠名' : (role === 'elite' ? ' · 精英' : '');
        return chip(esc(g.mob.name + ' ×' + g.count + note));
      }).join('');
      return '<div class="preset-card"><div class="preset-head"><div class="preset-name">' + esc(p.name) + '</div>' +
        '<span class="preset-tag">' + esc(p.tag || '遭遇') + '</span></div>' +
        '<div class="preset-desc">' + esc(p.desc || '') + '</div>' +
        '<div class="preset-foes">' + foes + '</div>' +
        '<div class="btn-group"><button class="btn ' + (s.presetId === p.id ? 'btn-primary' : 'btn-soft') + ' btn-sm" type="button" data-action="setup-load-preset" data-preset-id="' + esc(p.id) + '">' +
          icon('swords') + (s.presetId === p.id ? '重新载入' : '载入遭遇') + '</button></div></div>';
    }).join('');
    var presetCard = '<div class="card"><div class="card-head"><div><div class="card-kicker">PRESETS</div><h2>预设遭遇</h2></div>' +
      '<span class="card-note">一键摆好敌人阵容，载入后仍可继续增删。</span></div>' +
      (presetCards ? '<div class="preset-grid">' + presetCards + '</div>' : '<div class="soft-empty">' + icon('swords') + '<span>还没有预设遭遇。</span></div>') +
    '</div>';

    var mobOptions = sortedMobs.map(function (m) {
      return '<option value="' + esc(m.id) + '"' + (m.id === s.builderMobId ? ' selected' : '') + '>' +
        esc(m.name + ' · Lv.' + m.level + ' ' + m.species) + '</option>';
    }).join('');
    var enemyRows = s.foeSpecs.map(function (spec, index) {
      var mob = mobById(spec.mobId);
      if (!mob) return '';
      var roleInfo = FU.ROLE_INFO[spec.role] || FU.ROLE_INFO.minion;
      var detail = roleInfo.name + (spec.role === 'champion'
        ? '（算作 ' + spec.troops + ' 小兵）'
        : (spec.role === 'elite' ? '（HP ×2，2 次行动）' : ''));
      return '<div class="enemy-row"><div class="enemy-row-main">' +
        '<span class="enemy-row-name">' + esc(mob.name) + '</span>' +
        '<span class="enemy-row-meta">' + esc('Lv.' + mob.level + ' ' + mob.species + ' · ×' + spec.count + ' · ' + detail) + '</span></div>' +
        '<button class="btn-icon danger" type="button" data-action="setup-remove-foe" data-index="' + index + '" aria-label="移除 ' + esc(mob.name) + '" title="移除">' + icon('x') + '</button>' +
      '</div>';
    }).join('');
    var enemyCard = '<div class="card"><div class="card-head"><div><div class="card-kicker">ENCOUNTER</div><h2>敌人</h2></div>' +
      (s.foeSpecs.length ? '<button class="btn btn-ghost btn-sm" type="button" data-action="setup-clear-foes">' + icon('trash') + '清空</button>' : '') +
      '</div>' +
      '<div class="builder-row">' +
        '<div class="field"><label class="field-label" for="foe-mob">魔物</label><select class="select" id="foe-mob">' + mobOptions + '</select></div>' +
        '<div class="field"><label class="field-label" for="foe-role">身份</label><select class="select" id="foe-role">' + foeRoleOptionsHTML(s.builderRole) + '</select></div>' +
        '<div class="field"><label class="field-label" for="foe-qty">数量</label><input class="input" id="foe-qty" type="number" min="1" max="12" step="1" value="' + esc(String(s.builderQty)) + '"></div>' +
        '<button class="btn btn-soft" type="button" data-action="setup-add-foe">' + icon('plus') + '加入</button>' +
      '</div>' +
      '<div class="builder-hint">普通敌人：数量是登场个数，每组最多 8 个。冠名敌人：数量表示它算作多少个小兵（2–12），每次生成 1 个冠名单位。当前敌方最高先攻：' +
        (preview.maxInit === null ? '—' : preview.maxInit) + '。</div>' +
      (enemyRows
        ? '<div class="enemy-list">' + enemyRows + '</div>'
        : '<div class="soft-empty">' + icon('swords') + '<span>还没有加入敌人。可以从上方预设开始，或在上面选择魔物加入。</span></div>') +
    '</div>';

    var leadOptions = selectedHeroes.map(function (h) {
      var d = FU.deriveHero(h);
      return '<option value="' + esc(h.id) + '"' + (s.initLeadId === h.id ? ' selected' : '') + '>' +
        esc(h.name + ' · DEX d' + h.attrs.dex + ' + INS d' + h.attrs.ins + ' · 先攻 ' + signed(d.init)) + '</option>';
    }).join('');
    var startHint;
    if (!selectedHeroes.length) startHint = '至少需要一位参战英雄。';
    else if (!preview.count) startHint = '至少需要一名敌人。';
    else startHint = '开始后英雄当前的 HP、MP、IP 与物语点会保存在冲突中，可随时结束冲突并写回角色卡。';
    var initCard = '<div class="card"><div class="card-head"><div><div class="card-kicker">INITIATIVE</div><h2>先攻与开场</h2></div>' +
      '<span class="card-note">先攻成功才由英雄方先行动；双方会轮流行动。</span></div>' +
      '<div class="init-controls">' +
        '<div class="form-grid">' +
          '<div class="field"><label class="field-label" for="setup-name">遭遇名称</label>' +
            '<input class="input" id="setup-name" type="text" maxlength="40" value="' + esc(s.name) + '" data-input="setup-name"></div>' +
          '<div class="field"><span class="field-label">开场状态</span>' +
            '<label class="checkline"><input type="checkbox" data-change="setup-fullheal"' + (s.fullHeal ? ' checked' : '') + '>' +
            '<span>英雄以满 HP / MP 开场</span></label></div>' +
        '</div>' +
        '<div class="init-lead-row">' +
          '<div class="field"><label class="field-label" for="setup-lead">先攻领队</label>' +
            '<select class="select" id="setup-lead" data-change="setup-lead"' + (selectedHeroes.length ? '' : ' disabled') + '>' +
            (leadOptions || '<option value="">没有可领队的英雄</option>') + '</select></div>' +
          '<div class="field"><label class="field-label" for="setup-dl">敌方先攻 DL</label>' +
            '<input class="input" id="setup-dl" type="text" value="' + (preview.maxInit === null ? '—' : preview.maxInit) + '" disabled></div>' +
        '</div>' +
        '<div class="turn-buttons"><div class="turn-buttons-left">' +
          '<button class="btn btn-soft" type="button" data-action="setup-roll-init"' + (canInit ? '' : ' disabled') + '>' + icon('dice') + ' 掷团队先攻</button>' +
          (s.initResult ? '<button class="btn btn-ghost" type="button" data-action="setup-clear-init">清除结果</button>' : '') +
        '</div>' +
        '<div class="turn-order-hint">领队做一次团队先攻检定；其余英雄各做 DL 10 支援，每成功一人 +1。大成功直接先手，大失败直接后手。</div></div>' +
        initiativeResultHTML(s.initResult) +
        '<div class="form-grid mt-16">' +
          '<div class="field"><span class="field-label">先手方 <small>掷骰后会更新，也可以手动调整</small></span>' +
            '<div class="segmented">' +
              '<button class="seg-btn' + (s.firstSide === 'hero' ? ' active' : '') + '" type="button" data-action="setup-first-side" data-side="hero">英雄方</button>' +
              '<button class="seg-btn' + (s.firstSide === 'foe' ? ' active' : '') + '" type="button" data-action="setup-first-side" data-side="foe">敌方</button>' +
            '</div></div>' +
          '<div class="field"><span class="field-label">当前配置</span>' +
            '<div class="turn-note">' + selectedHeroes.length + ' 位英雄 · ' + preview.count + ' 个敌人' +
              (preview.maxInit === null ? '' : ' · 敌方最高先攻 ' + preview.maxInit) + '</div></div>' +
        '</div>' +
        '<div class="turn-buttons"><div class="turn-buttons-left"><span class="turn-note">' + esc(startHint) + '</span></div>' +
          '<button class="btn btn-primary" type="button" data-action="combat-start"' + (canStart ? '' : ' disabled') + '>' + icon('swords') + ' 开始冲突</button>' +
        '</div>' +
      '</div>' +
    '</div>';

    return pageHead('CONFLICT SETUP', '准备冲突',
      '挑选参战英雄与敌人，掷一次团队先攻，再决定谁先行动。把一场遭遇从零摆到开战，或者载入预设后直接开始。',
      '<button class="btn btn-ghost" type="button" data-action="setup-reset">' + icon('rotate') + ' 重置准备</button>') +
      '<div class="stack">' + heroCard + presetCard + enemyCard + initCard + '</div>';
  }

  function combatModalShell(panelClass, kicker, title, sub, body, foot) {
    return '<div class="modal-layer" data-action="modal-backdrop">' +
      '<div class="modal-panel ' + panelClass + '" role="dialog" aria-modal="true">' +
        '<div class="modal-head"><div>' +
          '<div class="modal-kicker">' + kicker + '</div>' +
          '<h2 class="modal-title">' + title + '</h2>' +
          (sub ? '<div class="modal-sub">' + sub + '</div>' : '') +
        '</div><button class="modal-close" type="button" data-action="modal-close" aria-label="关闭">' + icon('x') + '</button></div>' +
        '<div class="modal-body">' + body + '</div>' +
        (foot ? '<div class="modal-foot">' + foot + '</div>' : '') +
      '</div>' +
    '</div>';
  }

  function unitBarHTML(value, max, kind) {
    return '<div class="bar bar-thin bar-' + kind + '"><div class="bar-fill" style="width:' + percent(value, max) + '%"></div></div>';
  }

  function unitMetaText(unit) {
    var bits = [];
    if (unit.kind === 'hero') {
      var h = heroById(unit.refId);
      bits.push('Lv.' + unit.level);
      bits.push(h ? classesLine(h) : '英雄');
    } else {
      bits.push('Lv.' + unit.level + ' ' + (unit.species || '魔物'));
      bits.push(unit.roleLabel || '敌人');
      if (unit.role === 'elite') bits.push('每轮 2 次行动');
      if (unit.role === 'champion') bits.push('算作 ' + unit.troops + ' 小兵 · 每轮 ' + unit.troops + ' 次行动');
    }
    return bits.join(' · ');
  }

  function unitCardHTML(unit, combat) {
    var isCurrent = !combat.result && unit.id === combat.currentUnitId;
    var tags = [];
    if (unit.guard) tags.push('<span class="guard-flag">' + icon('shield') + '防御中</span>');
    (unit.statuses || []).forEach(function (id) {
      tags.push('<span class="status-chip">' + esc(FU.statusName(id)) + '</span>');
    });
    if (!unit.alive) tags.push('<span class="chip chip-wine">倒下</span>');
    var cls = ['unit-card', unit.kind, isCurrent ? 'current' : '', unit.alive ? '' : 'dead'].filter(Boolean).join(' ');
    return '<button class="' + cls + '" type="button" data-action="combat-unit" data-unit-id="' + esc(unit.id) + '">' +
      '<div class="unit-row"><div class="unit-name">' + (isCurrent ? '<span class="cur-dot"></span>' : '') + esc(unit.name) + '</div>' +
        '<span class="unit-hp-num">' + unit.hp + '/' + unit.maxHp + '</span></div>' +
      '<div class="unit-meta">' + esc(unitMetaText(unit)) + '</div>' +
      '<div class="unit-bars">' + unitBarHTML(unit.hp, unit.maxHp, 'hp') + unitBarHTML(unit.mp, unit.maxMp, 'mp') + '</div>' +
      (tags.length ? '<div class="unit-flags">' + tags.join('') + '</div>' : '') +
    '</button>';
  }

  function rosterPanelHTML(title, units, combat, emptyText) {
    var alive = units.filter(function (u) { return u.alive; }).length;
    return '<div class="roster-panel"><div class="roster-side-title"><span>' + title + '</span><small>存活 ' + alive + ' / ' + units.length + '</small></div>' +
      (units.length
        ? '<div class="unit-list">' + units.map(function (u) { return unitCardHTML(u, combat); }).join('') + '</div>'
        : '<div class="soft-empty"><span>' + esc(emptyText) + '</span></div>') +
    '</div>';
  }

  function resultBannerHTML(combat) {
    var win = combat.result === 'victory';
    return '<div class="result-banner ' + (win ? 'victory' : 'defeat') + '">' +
      '<div class="result-banner-kicker">CONFLICT RESOLVED</div>' +
      '<div class="result-banner-title">' + (win ? '英雄方胜利' : '英雄方落败') + '</div>' +
      '<p>' + (win
        ? '敌人已经全部倒下。结束冲突后，英雄当前的 HP、MP、IP 与物语点会写回角色卡；在此之前仍可以查看战报与单位状态。'
        : '英雄方已经无法继续战斗。可以结束冲突保存当前资源，或与 GM 商议撤退、被俘与战败的后果。') + '</p>' +
    '</div>';
  }

  function combatLogCardHTML(combat) {
    var logs = Array.isArray(combat.log) ? combat.log : [];
    return '<div class="card"><div class="card-head"><div><div class="card-kicker">BATTLE LOG</div><h2>冲突日志</h2></div>' +
      '<span class="card-note">最新在前 · 上限 200 条</span></div>' +
      (logs.length
        ? '<div class="log-list">' + logs.map(function (e) {
            return '<div class="log-item ' + esc(e.tone || 'info') + '"><span class="log-dot"></span>' +
              '<div class="log-text">' + esc(e.text) + '</div>' +
              '<span class="log-time">' + esc(timeHM(e.time)) + '</span></div>';
          }).join('') + '</div>'
        : '<div class="log-empty">还没有战斗记录。</div>') +
    '</div>';
  }

  function turnCardHTML(combat, unit) {
    if (!unit) return '';
    var targets = (combat.units || []).filter(function (t) { return t.alive && t.side !== unit.side; });
    var targetOptions = targets.map(function (t) {
      return '<option value="' + esc(t.id) + '">' + esc(t.name + ' · HP ' + t.hp + '/' + t.maxHp + ' · 物防 ' + FU.unitDefense(t, 'pdef') + ' · 魔防 ' + FU.unitDefense(t, 'mdef')) + '</option>';
    }).join('');
    var profiles = unit.profiles || [];
    var profileOptions = profiles.length
      ? profiles.map(function (p) {
          var kind = profileKindLabel(p.kind);
          var extra = p.noDamage
            ? ' · 无直接伤害'
            : (p.resource === 'mp' ? ' · 削减 MP HR ' + signed(p.hrBonus) : ' · HR ' + signed(p.hrBonus));
          var hit = ' · 命中 ' + signed(p.hitBonus) + ' 对' + (p.defenseType === 'mdef' ? '魔防' : '物防');
          return '<option value="' + esc(p.id) + '">' + esc(p.name + ' · ' + kind[0] + hit + extra) + '</option>';
        }).join('')
      : '<option value="">没有可用的攻击档案</option>';
    var canAttack = targets.length > 0 && profiles.length > 0;
    var hero = unit.kind === 'hero' ? heroById(unit.refId) : null;
    var typeBits = [];
    if (unit.kind === 'hero') {
      typeBits.push(chip('Lv.' + unit.level));
      typeBits.push(chip(hero ? classesLine(hero) : '英雄'));
    } else {
      typeBits.push(chip(unit.roleLabel || '敌人'));
      typeBits.push(chip('Lv.' + unit.level + ' ' + (unit.species || '魔物')));
      if (unit.role === 'elite') typeBits.push(chip('每轮 2 次行动'));
      if (unit.role === 'champion') typeBits.push(chip('算作 ' + unit.troops + ' 小兵 · 每轮 ' + unit.troops + ' 次行动'));
    }
    var flagChips = [];
    if (unit.guard) flagChips.push('<span class="guard-flag">' + icon('shield') + '防御中</span>');
    (unit.statuses || []).forEach(function (id) {
      var def = FU.STATUS_BY_ID[id];
      flagChips.push('<span class="status-chip" title="' + esc(def ? (def.desc || '') : '') + '">' + esc(FU.statusName(id)) + '</span>');
    });
    if (!flagChips.length) flagChips.push('<span class="chip chip-muted">无异常状态</span>');

    var spellNames = [];
    if (unit.kind === 'hero') {
      (unit.spells || []).forEach(function (s) {
        var name = typeof s === 'string' ? s : (s && s.name ? s.name : '');
        if (name) spellNames.push(name);
      });
    }
    var activeArcana = null;
    if (hero && hero.arcana) {
      activeArcana = hero.arcana.filter(function (a) { return a.active; })[0] || null;
    }

    return '<div class="turn-card">' +
      '<div class="turn-head"><div class="turn-kicker"><span class="dot"></span>' + sideLabel(combat.currentSide) + ' · 第 ' + combat.round + ' 轮 · ' +
        (combat.firstSide === 'hero' ? '英雄方先手' : '敌方先手') + '</div>' +
        '<div class="turn-name">' + esc(unit.name) + '</div>' +
        '<div class="turn-sub">' + typeBits.join('') + '</div></div>' +
      '<div class="turn-body">' +
        '<div class="turn-vitals">' +
          '<div class="turn-vital"><span>生命</span><b>' + unit.hp + ' <small>/ ' + unit.maxHp + '</small></b>' + unitBarHTML(unit.hp, unit.maxHp, 'hp') + '</div>' +
          '<div class="turn-vital"><span>精神</span><b>' + unit.mp + ' <small>/ ' + unit.maxMp + '</small></b>' + unitBarHTML(unit.mp, unit.maxMp, 'mp') + '</div>' +
          '<div class="turn-vital"><span>道具</span><b>' + unit.ip + '</b></div>' +
          '<div class="turn-vital"><span>物语点</span><b>' + unit.fp + '</b></div>' +
        '</div>' +
        '<div class="turn-status-row">' + flagChips.join('') + '</div>' +
        (activeArcana
          ? '<div class="turn-arcana">' + icon('sparkles') +
              '<div class="turn-arcana-body"><b>显化中：' + esc(activeArcana.name) + '</b>' +
                '<span>召唤通常需 1 动作与 40 MP；场景结束、倒下或离场会自动解除。遣散效果只在主动解除时触发，由桌边按规则书结算。</span></div>' +
              '<button class="btn btn-ghost btn-sm" type="button" data-action="combat-arcana-dismiss">' + icon('x', 'icon-sm') + ' 主动解除</button>' +
            '</div>'
          : '') +
        (spellNames.length ? '<div class="turn-note">已准备法术：' + esc(spellNames.join('、')) + '</div>' : '') +
        '<div class="turn-actions">' +
          (canAttack
            ? '<div class="turn-form">' +
                '<div class="field"><label class="field-label" for="combat-target">目标 <small>存活对手</small></label>' +
                  '<select class="select" id="combat-target">' + targetOptions + '</select></div>' +
                '<div class="field"><label class="field-label" for="combat-profile">攻击档案 <small>武器 / 徒手 / 法术</small></label>' +
                  '<select class="select" id="combat-profile">' + profileOptions + '</select></div>' +
                '<button class="btn btn-primary" type="button" data-action="combat-attack-open">' + icon('swords') + ' 攻击</button>' +
              '</div>'
            : '<div class="alert alert-warn">没有可攻击的目标或档案，无法发起攻击。</div>') +
          '<div class="turn-buttons"><div class="turn-buttons-left">' +
            '<button class="btn btn-ghost" type="button" data-action="combat-guard"' + (unit.guard ? ' disabled' : '') + '>' + icon('shield') + (unit.guard ? ' 防御中' : ' 防御') + '</button>' +
            '<button class="btn btn-ghost" type="button" data-action="combat-unit" data-unit-id="' + esc(unit.id) + '">' + icon('users') + ' 单位面板</button>' +
          '</div>' +
          '<button class="btn btn-gold" type="button" data-action="combat-end-turn">' + icon('arrow') + (unit.side === 'hero' ? ' 结束回合' : ' 结束敌方回合') + '</button></div>' +
          '<div class="turn-note">每回合可做 1 次动作，不强制使用。防御会持续到该单位下个回合开始，期间对全部伤害具有抗性。资源与状态可在「单位面板」里手动调整。</div>' +
        '</div>' +
      '</div>' +
    '</div>';
  }

  function renderActiveCombatPage(combat) {
    var unit = currentCombatUnit(combat);
    var heroes = combat.units.filter(function (u) { return u.kind === 'hero'; });
    var foes = combat.units.filter(function (u) { return u.kind === 'foe'; });
    var statusBits = [chip('第 ' + combat.round + ' 轮'), chip('先手 · ' + sideLabel(combat.firstSide))];
    if (combat.result) statusBits.push(chip(combat.result === 'victory' ? '英雄方胜利' : '英雄方落败', 'gold'));
    else statusBits.push(chip('进行中', 'forest'));
    var main = '';
    if (combat.result) main += resultBannerHTML(combat);
    else if (unit) main += turnCardHTML(combat, unit);
    else main += '<div class="alert alert-warn">找不到当前行动的单位。可以结束冲突并保存当前进度。</div>';
    main += combatLogCardHTML(combat);
    var side = '<div class="combat-side">' +
      rosterPanelHTML('英雄方', heroes, combat, '这场冲突没有英雄参战。') +
      rosterPanelHTML('敌方', foes, combat, '这场冲突没有敌人。') +
    '</div>';
    return pageHead('CONFLICT', combat.result ? '冲突已结束' : '冲突指挥',
      '按回合推进。当前行动者可以攻击、防御或直接结束回合；点击任意单位卡可以手动调整资源与状态。',
      '<button class="btn btn-ghost" type="button" data-action="combat-end">' + icon('x') + ' 结束冲突</button>') +
      '<div class="stack"><div class="combat-shell">' +
        '<div class="combat-bar"><div class="combat-title-wrap"><div class="combat-title">' + esc(combat.name) + '</div>' +
          '<div class="combat-meta">' + statusBits.join('') + '</div></div></div>' +
        '<div class="combat-layout"><div class="combat-main">' + main + '</div>' + side + '</div>' +
      '</div></div>';
  }

  function renderCombatPage() {
    if (state.combat) return renderActiveCombatPage(state.combat);
    return renderCombatSetupPage();
  }

  function attackProfileOf(unit, profileId) {
    var list = unit && Array.isArray(unit.profiles) ? unit.profiles : [];
    return list.filter(function (p) { return p.id === profileId; })[0] || null;
  }

  function openAttackModal(attackerId, targetId, profileId) {
    var c = state.combat;
    if (!c || c.result) { toast('冲突已经结束。', 'info'); return; }
    var attacker = combatUnit(c, attackerId);
    var target = combatUnit(c, targetId);
    if (!attacker || !target) { toast('找不到攻击者或目标。', 'warn'); return; }
    if (!target.alive) { toast(target.name + ' 已经倒下了。', 'warn'); return; }
    if (!attackProfileOf(attacker, profileId)) { toast('找不到这个攻击档案。', 'warn'); return; }
    ui.modal = {
      type: 'attack', attackerId: attackerId, targetId: targetId, profileId: profileId,
      mod: 0, affinity: 'normal', useGuard: !!target.guard, result: null
    };
    renderModals();
  }

  function combatAffinityOptionsHTML(selected) {
    return DICE_AFFINITIES.map(function (x) {
      return '<option value="' + x.id + '"' + (x.id === selected ? ' selected' : '') + '>' + esc(x.label) + '</option>';
    }).join('');
  }

  function combatAttackFormula(attacker, target, profile, mod) {
    var attrs = FU.unitAttrs(attacker);
    var keys = (profile.attrKeys || ['DEX', 'MIG']).slice(0, 2);
    var sides = keys.map(function (k) {
      var key = String(k).toUpperCase();
      return key + ' d' + (attrs[key] || 8);
    }).join(' + ');
    var bonus = diceInt(profile.hitBonus, 0) + diceInt(mod, 0);
    var defenseName = profile.defenseType === 'mdef' ? '魔防' : '物防';
    var defense = FU.unitDefense(target, profile.defenseType);
    var text = '命中：' + sides + (bonus ? ' ' + signed(bonus) : '') + ' 对' + defenseName + ' ' + defense + '。';
    if (profile.noDamage) {
      text += ' 这个档案没有固定伤害；命中后按描述手动结算。';
    } else if (profile.resource === 'mp') {
      text += ' 精神削减：HR' + (profile.hrBonus ? ' ' + signed(profile.hrBonus) : '') + '，无视相性与防御。';
    } else {
      text += ' 伤害：HR' + (profile.hrBonus ? ' ' + signed(profile.hrBonus) : '') + ' 点' + (profile.damageType || '伤害') + '。';
    }
    return text;
  }

  function combatAttackNarrative(res, profile) {
    var parts = [];
    var defenseName = res.defenseType === 'mdef' ? '魔防' : '物防';
    if (res.check.crit) parts.push('大成功：自动命中，并忽略目标防御值。');
    if (res.check.fumble) parts.push('大失败：攻击自动失败。');
    if (!res.hit && !res.check.fumble) parts.push('命中总计没有达到目标' + defenseName + '。');
    if (res.hit) {
      if (res.noDamage) {
        parts.push('命中后按档案描述结算效果，本身没有固定伤害。');
      } else if (res.resource === 'mp') {
        parts.push('精神削减：HR ' + res.check.hr + ' + ' + diceInt(profile && profile.hrBonus, 0) + ' = ' + res.rawDamage + '；无视相性与防御。' +
          (res.drain ? '若目标仍有精神值，攻击者会回复实际损失的一半。' : ''));
      } else {
        parts.push('伤害：HR ' + res.check.hr + ' + ' + diceInt(profile && profile.hrBonus, 0) + ' = ' + res.rawDamage + '。');
        if (res.immune) {
          parts.push('目标免疫该伤害类型，实际伤害为 0。');
        } else if (res.effectMode === 'heal') {
          parts.push('目标吸收这次伤害，恢复 ' + res.amount + ' 点生命值。');
        } else {
          var edge = [];
          if (res.affinity === 'weak' && res.guardApplied) edge.push('弱点与防御抗性相消，伤害保持原值');
          else if (res.affinity === 'weak') edge.push('弱点：伤害 ×2');
          else if (res.affinity === 'resist' || res.guardApplied) {
            if (res.affinity === 'resist' && res.guardApplied) edge.push('抵抗与防御抗性不叠加，伤害只减半一次');
            else edge.push(res.affinity === 'resist' ? '抵抗：伤害减半' : '防御：伤害减半');
          }
          if (edge.length) parts.push(edge.join('；') + ' → ' + res.amount + ' 点。');
          else parts.push('最终造成 ' + res.amount + ' 点。');
        }
      }
    }
    return parts.join(' ');
  }

  function combatAttackResultHTML(attacker, target, profile, res) {
    var check = res.check;
    var defenseName = res.defenseType === 'mdef' ? '魔防' : '物防';
    var pill = check.crit ? 'is-crit' : (check.fumble ? 'is-fumble' : (res.hit ? 'is-success' : 'is-failure'));
    var pillText = check.crit ? '大成功' : (check.fumble ? '大失败' : (res.hit ? '命中' : '未命中'));
    var big;
    var small;
    if (!res.hit) { big = '—'; small = '未命中'; }
    else if (res.noDamage) { big = '效果'; small = '命中后按描述结算'; }
    else if (res.resource === 'mp') { big = String(res.amount); small = '点精神值削减' + (res.drain ? ' · 汲取' : ''); }
    else if (res.effectMode === 'heal') { big = '+' + res.amount; small = '点生命值恢复（吸收）'; }
    else if (res.immune) { big = '0'; small = '点伤害（免疫）'; }
    else { big = String(res.amount); small = '点' + (profile && profile.damageType ? profile.damageType : '') + '伤害'; }
    var dieCls = 'die' + (check.crit ? ' is-crit' : (check.fumble ? ' is-fumble' : ''));
    var dieA = '<span class="' + dieCls + '"><span class="die-face">' + check.a + '</span><span class="die-sides">d' + check.dice[0] + '</span></span>';
    var dieB = '<span class="' + dieCls + '"><span class="die-face">' + check.b + '</span><span class="die-sides">d' + check.dice[1] + '</span></span>';
    var kind = profileKindLabel(res.profileKind);
    var affChip = '';
    if (res.hit && res.resource === 'hp' && !res.noDamage) {
      var aff = DICE_AFFINITIES.filter(function (x) { return x.id === res.affinity; })[0];
      if (aff) affChip = chip('相性：' + aff.label, res.affinity === 'weak' ? 'gold' : (res.affinity === 'immune' ? 'wine' : ''));
    }
    return '<div class="dice-stage">' +
      '<div class="stage-head"><div><div class="stage-label">命中检定</div>' +
        '<div class="stage-hero">' + esc(attacker.name) + ' → ' + esc(target.name) + '</div></div>' +
        '<span class="result-pill ' + pill + '">' + pillText + '</span></div>' +
      '<div class="stage-dice">' + dieA + '<span class="die-sep">+</span>' + dieB +
        '<div class="stage-result"><div class="stage-total">' + check.total + ' <small>对 ' + defenseName + ' ' + res.defense + '</small></div>' +
          '<div class="stage-sum">' + esc(diceFormula(check)) + '</div></div></div>' +
      '<div class="attack-preview mt-12">' +
        '<div class="preview-line"><span class="strong">' + esc(res.profileName) + '</span>' + chip(kind[0], 'gold') + affChip +
          (res.guardApplied ? chip('目标防御中', 'blue') : '') + '</div>' +
        '<div class="preview-damage"><b>' + esc(big) + '</b><span>' + esc(small) + '</span></div>' +
        '<div class="preview-formula">' + esc(combatAttackNarrative(res, profile)) + '</div>' +
      '</div>' +
      '<div class="stage-note">' + (check.crit
        ? '大成功自动命中并忽略目标防御值；防御动作的伤害抗性仍会另行生效。'
        : (check.fumble ? '大失败自动失手；若攻击者是英雄，应用后会获得 1 点物语点。' : '确认无误后点击「应用结果」，资源才会真正变动。')) + '</div>' +
    '</div>';
  }

  function attackModalHTML() {
    var m = ui.modal;
    var c = state.combat;
    if (!m || m.type !== 'attack' || !c) return '';
    var attacker = combatUnit(c, m.attackerId);
    var target = combatUnit(c, m.targetId);
    var profile = attacker ? attackProfileOf(attacker, m.profileId) : null;
    var kicker = 'ATTACK';
    if (!attacker || !target || !profile) {
      return combatModalShell('attack-panel', kicker, '攻击资料失效', '',
        '<div class="alert alert-warn">找不到攻击者、目标或攻击档案。请关闭窗口后重新选择。</div>',
        '<div class="btn-group"><button class="btn btn-primary" type="button" data-action="modal-close">关闭</button></div>');
    }
    var title = esc(attacker.name) + ' → ' + esc(target.name);
    var sub = '第 ' + c.round + ' 轮 · ' + sideLabel(c.currentSide) + '行动中 · 目标 HP ' + target.hp + '/' + target.maxHp;
    var body;
    var foot;
    if (m.result) {
      body = '<div class="stack">' + combatAttackResultHTML(attacker, target, profile, m.result) +
        '<div class="alert alert-info">这只是预览，尚未写入战斗记录，也不会扣除资源。</div></div>';
      foot = '<span class="muted small">结果应用后会立即扣除资源并写入日志。</span><div class="btn-group">' +
        '<button class="btn btn-ghost" type="button" data-action="attack-back">' + icon('edit') + ' 返回修改</button>' +
        '<button class="btn btn-soft" type="button" data-action="attack-roll">' + icon('dice') + ' 重新掷骰</button>' +
        '<button class="btn btn-primary" type="button" data-action="attack-apply">' + icon('check') + ' 应用结果</button></div>';
    } else {
      var noEffect = profile.resource === 'mp' || profile.noDamage;
      body = '<div class="stack">' +
        '<div class="attack-preview">' +
          '<div class="preview-line"><span class="strong">' + esc(profile.name) + '</span>' +
            chip(profileKindLabel(profile.kind)[0], 'gold') +
            '<span>目标：' + esc(target.name) + '</span></div>' +
          '<div class="preview-formula">' + esc(combatAttackFormula(attacker, target, profile, m.mod)) + '</div>' +
          (profile.description ? '<div class="preview-formula">' + esc(profile.description) + '</div>' : '') +
        '</div>' +
        '<div class="form-grid form-grid-3">' +
          '<div class="field"><label class="field-label" for="attack-mod">环境修正 <small>只作用于这次命中</small></label>' +
            '<input class="input" id="attack-mod" type="number" step="1" value="' + esc(String(m.mod)) + '" data-input="attack-mod"></div>' +
          '<div class="field"><label class="field-label" for="attack-affinity">伤害相性</label>' +
            '<select class="select" id="attack-affinity" data-change="attack-affinity"' + (noEffect ? ' disabled' : '') + '>' +
            combatAffinityOptionsHTML(m.affinity) + '</select></div>' +
          '<div class="field"><span class="field-label">目标状态</span>' +
            '<label class="checkline"><input type="checkbox" data-change="attack-guard"' + (m.useGuard ? ' checked' : '') + (noEffect ? ' disabled' : '') + '>' +
            '<span>' + (noEffect ? '不适用' : '目标处于防御（伤害减半）') + '</span></label></div>' +
        '</div>' +
        (noEffect
          ? '<div class="alert alert-info">这个档案' + (profile.resource === 'mp' ? '直接削减目标精神值' : '只触发特殊效果') + '，伤害相性与防御状态不会影响结果。</div>'
          : '<div class="turn-note">大成功自动命中并忽略目标防御值；大失败自动失手。环境修正会计入命中检定。防御会让伤害减半，并与弱点相消。</div>') +
      '</div>';
      foot = '<span class="muted small">掷骰后先预览结果，再决定是否应用。</span><div class="btn-group">' +
        '<button class="btn btn-ghost" type="button" data-action="modal-close">取消</button>' +
        '<button class="btn btn-primary" type="button" data-action="attack-roll">' + icon('dice') + ' 掷骰并预览</button></div>';
    }
    return combatModalShell('attack-panel', kicker, title, esc(sub), body, foot);
  }

  function unitResourceFieldHTML(field, label, max, value, readOnly) {
    var maxVal = Math.max(0, diceInt(max, 0));
    return '<div class="field"><label class="field-label" for="unit-' + field + '">' + label + ' <small>上限 ' + maxVal + '</small></label>' +
      '<input class="input" id="unit-' + field + '" type="number" min="0" max="' + maxVal + '" step="1" value="' + esc(String(value)) + '" data-input="unit-field" data-field="' + field + '"' + (readOnly ? ' disabled' : '') + '></div>';
  }

  function unitModalHTML() {
    var m = ui.modal;
    var c = state.combat;
    if (!m || m.type !== 'unit' || !c) return '';
    var unit = combatUnit(c, m.unitId);
    if (!unit) {
      return combatModalShell('small-panel', 'UNIT', '找不到单位', '',
        '<div class="alert alert-warn">这个单位可能已经被移除。</div>',
        '<div class="btn-group"><button class="btn btn-primary" type="button" data-action="modal-close">关闭</button></div>');
    }
    var d = m.draft;
    var readOnly = !!c.result;
    var attrs = FU.unitAttrs(unit);
    var attrLine = ['dex', 'ins', 'mig', 'wlp'].map(function (k) {
      return FU.ATTRS[k].upper + ' d' + (attrs[k.toUpperCase()] || 6);
    }).join(' · ');
    var defLine = '物防 ' + FU.unitDefense(unit, 'pdef') + ' · 魔防 ' + FU.unitDefense(unit, 'mdef') + ' · 先攻 ' + signed(unit.init);
    var fields = '';
    if (unit.kind === 'hero') {
      fields += unitResourceFieldHTML('hp', '生命值 HP', unit.maxHp, d.hp, readOnly);
      fields += unitResourceFieldHTML('mp', '精神值 MP', unit.maxMp, d.mp, readOnly);
      fields += unitResourceFieldHTML('ip', '道具点 IP', unit.maxIp == null ? 99 : unit.maxIp, d.ip, readOnly);
      fields += unitResourceFieldHTML('fp', '物语点 FP', 99, d.fp, readOnly);
    } else {
      fields += unitResourceFieldHTML('hp', '生命值 HP', unit.maxHp, d.hp, readOnly);
      fields += unitResourceFieldHTML('mp', '精神值 MP', unit.maxMp, d.mp, readOnly);
    }
    var statusBtns = FU.STATUS_ORDER.map(function (id) {
      var def = FU.STATUS_BY_ID[id] || { name: id, desc: '' };
      var on = (d.statuses || []).indexOf(id) >= 0;
      return '<button class="status-chip' + (on ? '' : ' off') + '" type="button" data-action="unit-status" data-status="' + id + '" ' +
        'aria-pressed="' + (on ? 'true' : 'false') + '" title="' + esc(def.desc || '') + '"' + (readOnly ? ' disabled' : '') + '>' +
        esc(def.name || FU.statusName(id)) + '</button>';
    }).join('');
    var body = '<div class="stack">' +
      '<div class="attack-preview">' +
        '<div class="preview-line"><span class="strong">' + esc(unit.name) + '</span>' + chip(unitMetaText(unit)) +
          (unit.alive ? '' : chip('已倒下', 'wine')) + '</div>' +
        '<div class="preview-formula">' + esc(attrLine) + '</div>' +
        '<div class="preview-formula">' + esc(defLine) + '</div>' +
      '</div>' +
      (readOnly ? '<div class="alert alert-info">冲突已经结束。这里只能查看单位资料；点击“结束冲突”会把英雄当前资源写回角色卡。</div>' : '') +
      '<div class="form-grid">' + fields + '</div>' +
      '<div class="field"><span class="field-label">异常状态 <small>点击切换，再点“应用调整”才会生效</small></span>' +
        '<div class="turn-status-row">' + statusBtns + '</div></div>' +
      '<label class="checkline"><input type="checkbox" data-change="unit-guard"' + (d.guard ? ' checked' : '') + (readOnly ? ' disabled' : '') + '>' +
        '<span>处于防御状态（伤害抗性；对抗检定 +2；持续到该单位下个回合开始）</span></label>' +
      '<div class="turn-note">' + (readOnly
        ? '冲突结束后单位资料不可再改动。'
        : '把生命值设为 0 会让单位倒下；若单位已倒下且冲突尚未结束，把生命值设为至少 1 并应用即可让它重新站起。HP / MP 会被限制在各自上限内。') + '</div>' +
    '</div>';
    var foot = readOnly
      ? '<div class="btn-group"><button class="btn btn-primary" type="button" data-action="modal-close">关闭</button></div>'
      : '<span class="muted small">只会修改当前单位，不会自动结束回合。</span><div class="btn-group">' +
        '<button class="btn btn-ghost" type="button" data-action="modal-close">取消</button>' +
        '<button class="btn btn-primary" type="button" data-action="unit-apply">应用调整</button></div>';
    return combatModalShell('small-panel', 'UNIT', esc(unit.name), esc(unitMetaText(unit)), body, foot);
  }

  /* ----------------------------- combat handlers ---------------------------- */

  function clearSetupInitiative() {
    if (ui.combatSetup) ui.combatSetup.initResult = null;
  }

  function openUnitModal(unitId) {
    var c = state.combat;
    if (!c) return;
    var u = combatUnit(c, unitId);
    if (!u) { toast('找不到这个单位。', 'warn'); return; }
    ui.modal = {
      type: 'unit',
      unitId: unitId,
      draft: {
        hp: String(u.hp),
        mp: String(u.mp),
        ip: String(u.ip == null ? 0 : u.ip),
        fp: String(u.fp == null ? 0 : u.fp),
        guard: !!u.guard,
        statuses: (u.statuses || []).slice()
      }
    };
    renderModals();
  }

  onAction('setup-reset', function () {
    ui.combatSetup = defaultCombatSetup();
    refreshPage();
    toast('已按当前英雄与默认遭遇重置准备。', 'info');
  });

  onAction('setup-toggle-hero', function (el) {
    var s = ensureCombatSetup();
    var id = el.dataset.heroId;
    if (!id || !heroById(id)) return;
    var i = s.heroIds.indexOf(id);
    if (i >= 0) s.heroIds.splice(i, 1);
    else s.heroIds.push(id);
    s.initResult = null;
    ensureCombatSetup();
    refreshPage();
  });

  onAction('setup-heroes-all', function () {
    var s = ensureCombatSetup();
    s.heroIds = state.heroes.map(function (h) { return h.id; });
    s.initResult = null;
    ensureCombatSetup();
    refreshPage();
  });

  onAction('setup-heroes-none', function () {
    var s = ensureCombatSetup();
    s.heroIds = [];
    s.initLeadId = '';
    s.initResult = null;
    refreshPage();
  });

  onAction('setup-load-preset', function (el) {
    var preset = (FU.PRESET_ENCOUNTERS || []).filter(function (p) { return p.id === el.dataset.presetId; })[0];
    if (!preset) { toast('找不到这个预设遭遇。', 'warn'); return; }
    var s = ensureCombatSetup();
    s.foeSpecs = presetFoeSpecs(preset);
    s.presetId = preset.id;
    s.name = preset.name;
    s.initResult = null;
    refreshPage();
    toast('已载入遭遇「' + preset.name + '」，可以继续增删敌人。', 'success');
  });

  onAction('setup-add-foe', function () {
    var s = ensureCombatSetup();
    var mobEl = $('#foe-mob');
    var roleEl = $('#foe-role');
    var qtyEl = $('#foe-qty');
    var mob = mobEl ? mobById(mobEl.value) : null;
    var role = roleEl && FU.ROLE_INFO[roleEl.value] ? roleEl.value : 'minion';
    if (!mob) { toast('请选择要加入的魔物。', 'warn'); return; }
    var qty = qtyEl ? diceInt(qtyEl.value, 1) : 1;
    var spec;
    if (role === 'champion') {
      spec = { mobId: mob.id, role: role, count: 1, troops: Math.max(2, Math.min(12, qty)) };
    } else {
      spec = { mobId: mob.id, role: role, count: Math.max(1, Math.min(8, qty)), troops: 1 };
    }
    var existing = s.foeSpecs.filter(function (x) {
      return x.mobId === spec.mobId && x.role === spec.role && diceInt(x.troops, 1) === spec.troops;
    })[0];
    if (existing) {
      var merged = existing.count + spec.count;
      if (merged > 8) {
        existing.count = 8;
        toast('同一组最多 8 个单位；已把该组填满。', 'warn');
      } else {
        existing.count = merged;
      }
    } else {
      s.foeSpecs.push(spec);
    }
    s.presetId = null;
    s.initResult = null;
    refreshPage();
    toast('已加入 ' + mob.name + '。', 'success');
  });

  onAction('setup-remove-foe', function (el) {
    var s = ensureCombatSetup();
    var i = diceInt(el.dataset.index, -1);
    if (i < 0 || i >= s.foeSpecs.length) return;
    s.foeSpecs.splice(i, 1);
    s.presetId = null;
    s.initResult = null;
    refreshPage();
  });

  onAction('setup-clear-foes', function () {
    var s = ensureCombatSetup();
    s.foeSpecs = [];
    s.presetId = null;
    s.initResult = null;
    refreshPage();
  });

  onAction('setup-first-side', function (el) {
    var s = ensureCombatSetup();
    s.firstSide = el.dataset.side === 'foe' ? 'foe' : 'hero';
    refreshPage();
  });

  onAction('setup-clear-init', function () {
    var s = ensureCombatSetup();
    s.initResult = null;
    refreshPage();
  });

  onAction('setup-roll-init', function () {
    var s = ensureCombatSetup();
    var heroes = setupHeroes();
    var preview = setupFoePreview();
    if (!heroes.length) { toast('至少选择一位参战英雄。', 'warn'); return; }
    if (preview.maxInit === null) { toast('至少加入一名敌人，才能确定先攻 DL。', 'warn'); return; }
    if (s.heroIds.indexOf(s.initLeadId) < 0) s.initLeadId = heroes[0].id;
    var r = FU.teamInitiative(heroes, s.initLeadId, preview.maxInit);
    if (!r) { toast('无法结算团队先攻。', 'warn'); return; }
    s.initResult = r;
    s.firstSide = r.firstSide;
    refreshPage();
    toast(r.success ? '英雄方取得先手！' : '敌方取得先手。', r.success ? 'success' : 'info');
  });

  onInput('setup-name', function (el) {
    var s = ensureCombatSetup();
    s.name = el.value;
  });

  onChange('setup-fullheal', function (el) {
    var s = ensureCombatSetup();
    s.fullHeal = !!el.checked;
  });

  onChange('setup-lead', function (el) {
    var s = ensureCombatSetup();
    if (s.heroIds.indexOf(el.value) < 0) return;
    s.initLeadId = el.value;
    s.initResult = null;
    refreshPage();
  });

  onAction('combat-start', function () {
    if (state.combat) { toast('已经有一场进行中的冲突。', 'info'); return; }
    var s = ensureCombatSetup();
    var heroes = setupHeroes();
    if (!heroes.length) { toast('至少需要一位参战英雄。', 'warn'); return; }
    var preview = setupFoePreview();
    if (!preview.count) { toast('至少需要一名敌人。', 'warn'); return; }
    var foes = foesFromSetup();
    var combat;
    try {
      combat = FU.startCombat({
        heroes: heroes,
        foes: foes,
        firstSide: s.firstSide,
        name: (s.name || '').trim() || '遭遇战',
        fullHeal: s.fullHeal
      });
    } catch (err) {
      toast(err && err.message ? err.message : '无法开始冲突。', 'warn');
      return;
    }
    state.combat = combat;
    FU.syncCombatToHeroes(state, combat);
    s.initResult = null;
    ui.modal = null;
    ui.confirm = null;
    ui.lastRenderedModal = null;
    ui.page = 'combat';
    persist();
    renderAll();
    window.scrollTo(0, 0);
    toast('冲突开始：' + combat.name, 'success');
  });

  onAction('combat-end', function () {
    if (!state.combat) return;
    openConfirm({
      icon: 'swords',
      title: '结束这场冲突？',
      text: '英雄单位当前的 HP、MP、IP 与物语点会写回角色卡，战斗记录会关闭。若尚未分出胜负，结局由你们一起描述。',
      confirmLabel: '结束冲突',
      cancelLabel: '继续战斗',
      danger: false,
      onConfirm: function () {
        if (state.combat) FU.syncCombatToHeroes(state, state.combat);
        state.combat = null;
        ui.modal = null;
        ui.editor = null;
        ui.lastRenderedModal = null;
        persist();
        ui.page = 'combat';
        renderAll();
        window.scrollTo(0, 0);
        toast('冲突已结束，英雄资源已写回角色卡。', 'success');
      }
    });
  });

  onAction('combat-guard', function () {
    var c = state.combat;
    if (!c || c.result) return;
    var u = currentCombatUnit(c);
    if (!u || !u.alive) { toast('当前没有可以行动的单位。', 'warn'); return; }
    if (u.guard) { toast('这个单位已经处于防御状态。', 'info'); return; }
    u.guard = true;
    FU.addCombatLog(c, u.name + ' 采取防御动作：直到下个回合开始前，对全部伤害具有抗性，对抗检定 +2。', 'turn');
    persist();
    refreshPage();
    toast(u.name + ' 进入防御状态。', 'success');
  });

  onAction('combat-arcana-dismiss', function () {
    var c = state.combat;
    if (!c || c.result) return;
    var u = currentCombatUnit(c);
    if (!u || u.kind !== 'hero') return;
    var actor = heroById(u.refId);
    if (!actor) return;
    var active = (actor.arcana || []).filter(function (a) { return a.active; })[0];
    if (!active) { toast('当前没有显化中的阿尔卡纳。', 'info'); return; }
    openConfirm({
      icon: 'sparkles',
      title: '主动解除「' + active.name + '」的显化？',
      text: '这会在战斗日志中记下主动解除显化。解除不消耗动作，但规则通常要求在自己的回合、行动前后进行；遣散效果与任何消耗仍由桌边按规则书手动结算。',
      confirmLabel: '解除显化',
      cancelLabel: '继续显化',
      onConfirm: function () {
        active.active = false;
        FU.addCombatLog(c, u.name + ' 主动解除了「' + active.name + '」的显化（遣散效果由桌边按规则书结算）。', 'info');
        persist();
        refreshPage();
        toast('已解除「' + active.name + '」的显化。', 'success');
      }
    });
  });

  onAction('combat-end-turn', function () {
    var c = state.combat;
    if (!c || c.result) return;
    FU.endTurn(c);
    FU.syncCombatToHeroes(state, c);
    persist();
    refreshPage();
  });

  onAction('combat-unit', function (el) {
    openUnitModal(el.dataset.unitId);
  });

  onAction('combat-attack-open', function () {
    var c = state.combat;
    if (!c || c.result) return;
    var u = currentCombatUnit(c);
    if (!u) { toast('找不到当前行动的单位。', 'warn'); return; }
    var targetEl = $('#combat-target');
    var profileEl = $('#combat-profile');
    if (!targetEl || !profileEl) return;
    openAttackModal(u.id, targetEl.value, profileEl.value);
  });

  onAction('attack-roll', function () {
    var m = ui.modal;
    var c = state.combat;
    if (!m || m.type !== 'attack' || !c) return;
    try {
      m.result = FU.resolveAttack(c, m.attackerId, m.targetId, m.profileId, {
        mod: m.mod,
        affinity: m.affinity,
        useGuard: m.useGuard
      });
    } catch (err) {
      toast(err && err.message ? err.message : '无法结算这次攻击。', 'warn');
      return;
    }
    renderModals();
  });

  onAction('attack-back', function () {
    var m = ui.modal;
    if (!m || m.type !== 'attack') return;
    m.result = null;
    renderModals();
  });

  onAction('attack-apply', function () {
    var m = ui.modal;
    var c = state.combat;
    if (!m || m.type !== 'attack' || !c || !m.result) return;
    var attacker = combatUnit(c, m.attackerId);
    var target = combatUnit(c, m.targetId);
    var attackerName = attacker ? attacker.name : '攻击者';
    var targetName = target ? target.name : '目标';
    var res = m.result;
    try {
      FU.commitAttack(c, res);
    } catch (err) {
      toast(err && err.message ? err.message : '无法应用这次攻击。', 'warn');
      return;
    }
    FU.syncCombatToHeroes(state, c);
    var applied = res.applied || {};
    var actualLost = applied.lost == null ? res.amount : applied.lost;
    var actualHealed = applied.healed == null ? res.amount : applied.healed;
    var summary;
    if (!res.hit) summary = attackerName + ' 的攻击没有命中 ' + targetName + '。';
    else if (res.noDamage) summary = '已记录 ' + attackerName + ' 对 ' + targetName + ' 的特殊效果攻击。';
    else if (res.resource === 'mp') summary = '已削减 ' + targetName + ' ' + actualLost + ' 点精神值' + (res.drain ? '，并汲取了一半。' : '。');
    else if (res.effectMode === 'heal') summary = targetName + ' 吸收了伤害，恢复 ' + actualHealed + ' 点生命值。';
    else if (res.immune) summary = targetName + ' 免疫了这次伤害。';
    else summary = '已对 ' + targetName + ' 造成 ' + actualLost + ' 点伤害。';
    closeModal();
    persist();
    renderSidebar();
    refreshPage();
    renderModals();
    toast(summary, 'success');
  });

  onInput('attack-mod', function (el) {
    var m = ui.modal;
    if (!m || m.type !== 'attack') return;
    m.mod = diceInt(el.value, 0);
  });

  onChange('attack-affinity', function (el) {
    var m = ui.modal;
    if (!m || m.type !== 'attack') return;
    var ok = DICE_AFFINITIES.some(function (x) { return x.id === el.value; });
    m.affinity = ok ? el.value : 'normal';
  });

  onChange('attack-guard', function (el) {
    var m = ui.modal;
    if (!m || m.type !== 'attack') return;
    m.useGuard = !!el.checked;
  });

  onInput('unit-field', function (el) {
    var m = ui.modal;
    if (!m || m.type !== 'unit') return;
    var field = el.dataset.field;
    if (field !== 'hp' && field !== 'mp' && field !== 'ip' && field !== 'fp') return;
    m.draft[field] = el.value;
  });

  onChange('unit-guard', function (el) {
    var m = ui.modal;
    if (!m || m.type !== 'unit') return;
    m.draft.guard = !!el.checked;
  });

  onAction('unit-status', function (el) {
    var m = ui.modal;
    var c = state.combat;
    if (!m || m.type !== 'unit' || !c || c.result) return;
    var id = el.dataset.status;
    if (FU.STATUS_ORDER.indexOf(id) < 0) return;
    var list = m.draft.statuses || [];
    var i = list.indexOf(id);
    if (i >= 0) list.splice(i, 1);
    else list.push(id);
    m.draft.statuses = list;
    renderModals();
  });

  onAction('unit-apply', function () {
    var m = ui.modal;
    var c = state.combat;
    if (!m || m.type !== 'unit' || !c || c.result) return;
    var unit = combatUnit(c, m.unitId);
    if (!unit) { toast('找不到这个单位。', 'warn'); return; }
    var d = m.draft;
    function readDraft(field, fallback, min, max) {
      var raw = String(d[field] == null ? '' : d[field]).trim();
      var n = raw === '' ? fallback : diceInt(raw, fallback);
      return Math.max(min, Math.min(max, n));
    }
    var maxHp = Math.max(0, diceInt(unit.maxHp, 0));
    var maxMp = Math.max(0, diceInt(unit.maxMp, 0));
    var maxIp = unit.maxIp == null ? 99 : Math.max(0, diceInt(unit.maxIp, 0));
    var hp = readDraft('hp', unit.hp, 0, maxHp);
    var mp = readDraft('mp', unit.mp, 0, maxMp);
    var ip = readDraft('ip', unit.ip == null ? 0 : unit.ip, 0, maxIp);
    var fp = readDraft('fp', unit.fp == null ? 0 : unit.fp, 0, 99);
    var statuses = FU.normalizeStatuses(d.statuses);
    var guard = !!d.guard && hp > 0;
    var wasAlive = !!unit.alive;

    unit.statuses = statuses;
    if (unit.kind === 'hero') {
      unit.mp = mp;
      unit.ip = ip;
      unit.fp = fp;
    } else {
      unit.mp = mp;
    }

    if (wasAlive && hp === 0) {
      unit.hp = 0;
      unit.guard = false;
      FU.knockOutUnit(c, unit.id);
    } else if (!wasAlive && hp > 0) {
      unit.alive = true;
      unit.hp = hp;
      unit.guard = guard;
      if (c.remaining && Array.isArray(c.remaining[unit.side]) && c.remaining[unit.side].indexOf(unit.id) < 0) {
        c.remaining[unit.side].push(unit.id);
      }
      FU.addCombatLog(c, unit.name + ' 重新站起（HP ' + hp + '/' + maxHp + '）。', 'success');
    } else {
      unit.hp = wasAlive ? hp : 0;
      unit.guard = guard;
    }
    FU.syncCombatToHeroes(state, c);
    closeModal();
    persist();
    renderSidebar();
    refreshPage();
    renderModals();
    toast('单位状态已更新。', 'success');
  });

  /* -------------------------------- campaign ------------------------------- */

  var CAMPAIGN_ITEM_KINDS = {
    clock: { label: '命刻', kicker: 'CLOCK' },
    thread: { label: '线索', kicker: 'THREAD' },
    npc: { label: 'NPC', kicker: 'NPC' },
    session: { label: '团记', kicker: 'SESSION' }
  };

  function campaignList(camp, kind) {
    if (!camp) return [];
    if (kind === 'clock') return camp.clocks || [];
    if (kind === 'thread') return camp.threads || [];
    if (kind === 'npc') return camp.npcs || [];
    return camp.sessions || [];
  }

  function findCampaignItem(camp, kind, id) {
    return campaignList(camp, kind).filter(function (item) { return item.id === id; })[0] || null;
  }

  function nextSessionNumber(camp) {
    return (camp && camp.sessions ? camp.sessions.reduce(function (max, item) {
      return Math.max(max, Number(item.no) || 0);
    }, 0) : 0) + 1;
  }

  function blankCampaignItemDraft(camp, kind) {
    if (kind === 'clock') return { name: '', segments: '6', filled: '0', kind: 'goal', note: '', visible: false };
    if (kind === 'thread') return { name: '', detail: '', status: 'open', visible: false };
    if (kind === 'npc') return { name: '', role: '', note: '', design: blankNpcDesignFields(), visible: false };
    return { no: String(nextSessionNumber(camp)), date: todayISO(), title: '', summary: '', visible: false };
  }

  function campaignItemToDraft(kind, item) {
    if (kind === 'clock') {
      return { name: item.name || '', segments: String(item.segments == null ? 6 : item.segments), filled: String(item.filled == null ? 0 : item.filled), kind: item.kind === 'danger' ? 'danger' : 'goal', note: item.note || '', visible: item.visible !== false };
    }
    if (kind === 'thread') return { name: item.name || '', detail: item.detail || '', status: item.status === 'closed' ? 'closed' : 'open', visible: item.visible !== false };
    if (kind === 'npc') return { name: item.name || '', role: item.role || '', note: item.note || '', design: npcDesignFieldsFrom(item.design), visible: item.visible !== false };
    return { no: String(item.no == null ? 1 : item.no), date: item.date || todayISO(), title: item.title || '', summary: item.summary || '', visible: item.visible !== false };
  }

  function campaignAddButton(kind, label, extraClass) {
    return '<button class="btn btn-ghost btn-sm' + (extraClass ? ' ' + extraClass : '') + '" type="button" data-action="campaign-item-new" data-kind="' + kind + '">' + icon('plus') + esc(label) + '</button>';
  }

  function campaignEditButtons(kind, id) {
    return '<button class="btn-icon" type="button" data-action="campaign-item-edit" data-kind="' + kind + '" data-id="' + esc(id) + '" aria-label="编辑" title="编辑">' + icon('edit') + '</button>' +
      '<button class="btn-icon danger" type="button" data-action="campaign-item-delete" data-kind="' + kind + '" data-id="' + esc(id) + '" aria-label="删除" title="删除">' + icon('trash') + '</button>';
  }

  function campaignVisibilityButton(kind, item) {
    var visible = item.visible !== false;
    var stateText = visible ? '玩家可见，点击改为仅 GM 可见' : '仅 GM 可见，点击对玩家揭示';
    return '<button class="btn-icon vis-toggle' + (visible ? '' : ' off') + '" type="button" data-action="campaign-item-visibility" data-kind="' + kind + '" data-id="' + esc(item.id) + '" aria-pressed="' + (visible ? 'true' : 'false') + '" aria-label="' + stateText + '" title="' + stateText + '">' + icon(visible ? 'eye' : 'eyeOff') + '</button>';
  }

  function campaignClockHTML(camp, clock) {
    var segments = '';
    for (var i = 0; i < clock.segments; i++) {
      segments += '<button class="clock-seg' + (i < clock.filled ? ' filled' : '') + '" type="button" data-action="clock-set" data-campaign-id="' + esc(camp.id) + '" data-clock-id="' + esc(clock.id) + '" data-index="' + i + '" aria-label="' + esc(clock.name + ' 第 ' + (i + 1) + ' 格') + '"></button>';
    }
    return '<div class="clock-card' + (clock.kind === 'danger' ? ' danger' : '') + (clock.visible === false ? ' gm-hidden' : '') + '">' +
      '<div class="clock-top">' +
        '<div class="clock-name-wrap"><div class="clock-name">' + esc(clock.name) + '</div>' +
          (clock.note ? '<div class="clock-note">' + esc(clock.note) + '</div>' : '') +
        '</div>' +
        '<div class="clock-actions">' +
          '<span class="clock-kind ' + (clock.kind === 'danger' ? 'danger' : 'goal') + '">' + (clock.kind === 'danger' ? '危机' : '目标') + '</span>' +
          campaignVisibilityButton('clock', clock) +
          campaignEditButtons('clock', clock.id) +
        '</div>' +
      '</div>' +
      '<div class="clock-segments">' + segments + '</div>' +
      '<div class="clock-progress-label"><span>已填 ' + clock.filled + ' / ' + clock.segments + ' 格</span><span>' + (clock.segments - clock.filled) + ' 格未满</span></div>' +
    '</div>';
  }

  function renderCampaignPage() {
    var camp = activeCampaign();
    var head = pageHead('GM TABLE', 'GM 战役桌',
      '把命刻、线索、NPC 和已经发生的团记放在同一张桌上。点击命刻格子可以直接推进或回退，所有改动都会自动保存。',
      '<button class="btn btn-primary" type="button" data-action="campaign-create">' + icon('plus') + '新建战役</button>');

    if (!camp) {
      return head + '<div class="card"><div class="empty-state">' + sigil('星') +
        '<h3>战役还没有开场</h3>' +
        '<p>创建第一场战役，把即将爆发的危机、悬而未决的伏笔、重要的人物与每次冒险的团记收进同一张桌子。</p>' +
        '<div class="btn-group"><button class="btn btn-primary" type="button" data-action="campaign-create">' + icon('plus') + '新建战役</button></div>' +
      '</div></div>';
    }

    var switchOptions = state.campaigns.map(function (item) {
      return '<option value="' + esc(item.id) + '"' + (item.id === camp.id ? ' selected' : '') + '>' + esc(item.name) + '</option>';
    }).join('');
    var heroCard = '<section class="card campaign-hero">' +
      '<div class="campaign-hero-main">' +
        '<div class="eyebrow">CURRENT CAMPAIGN</div>' +
        '<h2 class="campaign-title">' + esc(camp.name) + '</h2>' +
        '<p class="campaign-summary">' + esc(camp.summary || '还没有写下这段战役的梗概……') + '</p>' +
      '</div>' +
      '<div class="campaign-switch">' +
        '<select class="select" data-change="campaign-switch" aria-label="切换战役">' + switchOptions + '</select>' +
        '<button class="btn btn-ghost btn-sm" type="button" data-action="campaign-edit">' + icon('edit') + '编辑</button>' +
        '<button class="btn btn-ghost btn-sm" type="button" data-action="campaign-delete">' + icon('trash') + '删除</button>' +
      '</div>' +
    '</section>';

    var clocksHTML;
    if (!camp.clocks.length) {
      clocksHTML = '<div class="soft-empty">' + icon('clock') +
        '<span>还没有命刻。为即将到来的危机、队伍的倒计时或长期目标添加一条进度。</span>' +
        campaignAddButton('clock', '添加第一条命刻', 'mt-8') +
      '</div>';
    } else {
      clocksHTML = '<div class="clock-list">' + camp.clocks.map(function (clock) { return campaignClockHTML(camp, clock); }).join('') + '</div>' +
        '<div class="clock-settings-hint">点击格子推进进度；点击当前已填的最后一格可回退一格。命刻填满时，由 GM 决定世界如何回应。</div>';
    }
    var clocksCard = '<section class="card span-7">' +
      '<div class="card-head"><div><div class="card-kicker">CLOCKS</div><h2>命刻</h2>' +
        '<div class="card-note">4–12 格一条，太长的倒计时可以拆成两段。</div></div>' +
        campaignAddButton('clock', '添加命刻') +
      '</div>' + clocksHTML +
    '</section>';

    var threadsHTML;
    if (!camp.threads.length) {
      threadsHTML = '<div class="soft-empty">' + icon('scroll') +
        '<span>还没有线索。记下一条传闻、一个未解的谜团，或玩家在酒馆里听到的那句话。</span>' +
        campaignAddButton('thread', '写下第一条线索', 'mt-8') +
      '</div>';
    } else {
      threadsHTML = '<div class="thread-list">' + camp.threads.map(function (thread) {
        var open = thread.status !== 'closed';
        return '<div class="thread-item' + (open ? '' : ' closed') + (thread.visible === false ? ' gm-hidden' : '') + '">' +
          '<div class="thread-main">' +
            '<div class="thread-name">' + esc(thread.name) + (open ? tag('进行中', 'gold') : tag('已了结', 'muted')) + '</div>' +
            (thread.detail ? '<div class="thread-detail">' + esc(thread.detail) + '</div>' : '') +
          '</div>' +
          '<div class="clock-actions">' +
            campaignVisibilityButton('thread', thread) +
            '<button class="btn-icon" type="button" data-action="thread-toggle" data-id="' + esc(thread.id) + '" aria-label="' + (open ? '标记已了结' : '重新开启') + '" title="' + (open ? '标记已了结' : '重新开启') + '">' + icon(open ? 'check' : 'rotate') + '</button>' +
            campaignEditButtons('thread', thread.id) +
          '</div>' +
        '</div>';
      }).join('') + '</div>';
    }
    var threadsCard = '<section class="card span-5">' +
      '<div class="card-head"><div><div class="card-kicker">THREADS</div><h2>线索与伏笔</h2>' +
        '<div class="card-note">已经了结的线索不会消失，只是退到背景里。</div></div>' +
        campaignAddButton('thread', '添加线索') +
      '</div>' + threadsHTML +
    '</section>';

    var sessionsHTML;
    if (!camp.sessions.length) {
      sessionsHTML = '<div class="soft-empty">' + icon('book') +
        '<span>还没有团记。每次冒险结束后，花两分钟记下发生了什么、谁记住了它、世界因此改变了什么。</span>' +
        campaignAddButton('session', '添加第一条团记', 'mt-8') +
      '</div>';
    } else {
      sessionsHTML = '<div class="session-list">' + camp.sessions.slice().sort(function (a, b) {
        return (Number(b.no) || 0) - (Number(a.no) || 0);
      }).map(function (session) {
        return '<div class="session-item' + (session.visible === false ? ' gm-hidden' : '') + '">' +
          '<div class="session-no">' + esc(String(session.no == null ? '·' : session.no)) + '</div>' +
          '<div class="session-main">' +
            '<div class="session-head"><div class="session-title">' + esc(session.title) + '</div><div class="session-date">' + esc(session.date || '') + '</div></div>' +
            (session.summary ? '<div class="session-summary">' + esc(session.summary) + '</div>' : '') +
          '</div>' +
          '<div class="clock-actions">' + campaignVisibilityButton('session', session) + campaignEditButtons('session', session.id) + '</div>' +
        '</div>';
      }).join('') + '</div>';
    }
    var sessionsCard = '<section class="card span-7">' +
      '<div class="card-head"><div><div class="card-kicker">SESSION LOG</div><h2>团记</h2>' +
        '<div class="card-note">新团记会出现在最上方；编号可以在编辑里修改。</div></div>' +
        campaignAddButton('session', '添加团记') +
      '</div>' + sessionsHTML +
    '</section>';

    var npcsHTML;
    if (!camp.npcs.length) {
      npcsHTML = '<div class="soft-empty">' + icon('users') +
        '<span>还没有人物。记下玩家会再次遇见的人：他们的名字、身份，以及一句能让你立刻想起来的备注。</span>' +
        campaignAddButton('npc', '添加第一位 NPC', 'mt-8') +
      '</div>';
    } else {
      npcsHTML = '<div class="npc-grid">' + camp.npcs.map(function (npc) {
        return '<div class="npc-card' + (npc.visible === false ? ' gm-hidden' : '') + '">' +
          '<div class="npc-head">' +
            '<div><div class="npc-name">' + esc(npc.name) + '</div>' +
              (npc.role ? '<div class="npc-role">' + esc(npc.role) + '</div>' : '') +
            '</div>' +
            '<div class="clock-actions">' + campaignVisibilityButton('npc', npc) + campaignEditButtons('npc', npc.id) + '</div>' +
          '</div>' +
          (npc.note ? '<div class="npc-note">' + esc(npc.note) + '</div>' : '') +
          npcDesignCardHTML(npc) +
          '<div class="npc-foot"><button class="btn btn-ghost btn-sm" type="button" data-action="design-open-npc" data-id="' + esc(npc.id) + '">' +
            icon('sparkles') + (npc.design ? '在工坊编辑设计' : '去设计工坊') + '</button></div>' +
        '</div>';
      }).join('') + '</div>';
    }
    var npcsCard = '<section class="card span-5">' +
      '<div class="card-head"><div><div class="card-kicker">CAST</div><h2>战役 NPC</h2>' +
        '<div class="card-note">名字、身份与一条 GM 备注；想写得更细，可以进「设计工坊」。</div></div>' +
        campaignAddButton('npc', '添加 NPC') +
      '</div>' + npcsHTML +
    '</section>';

    var visibilityHelp = '<div class="visibility-help">' + icon('eye') +
      '<div><b>玩家桌可见性</b>　睁眼表示这条内容会出现在网团玩家桌上；闭眼（虚线卡片）表示只留在 GM 战役桌。新条目默认对玩家隐藏，点击条目上的眼睛按钮即可揭示或隐藏。本地单机模式不受影响。</div>' +
    '</div>';
    return head + heroCard + visibilityHelp + '<div class="campaign-grid">' + clocksCard + threadsCard + sessionsCard + npcsCard + '</div>';
  }

  /* --------------------------- campaign modals ---------------------------- */

  function campaignVisibleFieldHTML(draft) {
    return '<div class="visibility-field"><label class="checkline" for="camp-item-visible">' +
      '<input type="checkbox" id="camp-item-visible" data-change="campaign-item-field" data-field="visible"' + (draft.visible !== false ? ' checked' : '') + '>' +
      '<span><b>对玩家桌可见</b>　<small class="muted">勾选后，网团玩家能在自己的牌桌上看到这条内容；不勾选则只留在 GM 战役桌。新条目默认隐藏，本地单机模式不受影响。</small></span></label></div>';
  }

  function campaignFieldHTML(label, field, value, options) {
    options = options || {};
    var id = 'camp-item-' + field;
    var span = options.span === 2 ? ' span-2' : '';
    var control;
    if (options.type === 'textarea') {
      control = '<textarea class="textarea" id="' + id + '" rows="' + (options.rows || 3) + '" data-input="campaign-item-field" data-field="' + field + '"' +
        (options.placeholder ? ' placeholder="' + esc(options.placeholder) + '"' : '') + '>' + esc(value) + '</textarea>';
    } else if (options.type === 'select') {
      control = '<select class="select" id="' + id + '" data-change="campaign-item-field" data-field="' + field + '">' +
        options.options.map(function (pair) {
          return '<option value="' + esc(pair[0]) + '"' + (String(value) === String(pair[0]) ? ' selected' : '') + '>' + esc(pair[1]) + '</option>';
        }).join('') + '</select>';
    } else {
      control = '<input class="input" id="' + id + '" type="' + esc(options.type || 'text') + '" data-input="campaign-item-field" data-field="' + field + '" value="' + esc(value == null ? '' : value) + '"' +
        (options.min != null ? ' min="' + options.min + '"' : '') + (options.max != null ? ' max="' + options.max + '"' : '') +
        (options.placeholder ? ' placeholder="' + esc(options.placeholder) + '"' : '') + '>';
    }
    return '<div class="field' + span + '"><label class="field-label" for="' + id + '">' + label +
      (options.hint ? '<small>' + esc(options.hint) + '</small>' : '') + '</label>' + control + '</div>';
  }

  function campaignMetaModalHTML() {
    var m = ui.modal;
    if (!m || m.type !== 'campaign-meta') return '';
    var isNew = m.mode === 'new';
    var d = m.draft || { name: '', summary: '' };
    var body = '<div class="form-grid">' +
      '<div class="field span-2"><label class="field-label" for="campaign-meta-name">战役名称</label>' +
        '<input class="input" id="campaign-meta-name" type="text" maxlength="60" autocomplete="off" data-input="campaign-meta-field" data-field="name" value="' + esc(d.name || '') + '" placeholder="例如：星落之岛"></div>' +
      '<div class="field span-2"><label class="field-label" for="campaign-meta-summary">战役梗概</label>' +
        '<textarea class="textarea" id="campaign-meta-summary" rows="6" data-input="campaign-meta-field" data-field="summary" placeholder="用几句话写下玩家们即将踏进的处境、冲突或承诺。">' + esc(d.summary || '') + '</textarea>' +
        '<span class="field-hint">名字和梗概会显示在战役桌与总览里，随时可以再回来修改。</span></div>' +
    '</div>';
    var foot = '<span class="card-note">命刻、线索、NPC 和团记会绑定在这场战役上。</span>' +
      '<div class="btn-group"><button class="btn btn-ghost" type="button" data-action="modal-close">取消</button>' +
      '<button class="btn btn-primary" type="button" data-action="campaign-meta-save">' + icon('check') + (isNew ? '创建战役' : '保存修改') + '</button></div>';
    return combatModalShell('small-panel', 'CAMPAIGN', isNew ? '新建战役' : '编辑战役',
      isNew ? '先给这场冒险起个名字，再慢慢把世界填满。' : '修改战役的名称与梗概。',
      body, foot);
  }

  function campaignItemModalHTML() {
    var m = ui.modal;
    if (!m || m.type !== 'campaign-item') return '';
    var meta = CAMPAIGN_ITEM_KINDS[m.kind] || CAMPAIGN_ITEM_KINDS.clock;
    var d = m.draft || {};
    var editing = !!m.itemId;
    var body;
    if (m.kind === 'clock') {
      body = '<div class="form-grid">' +
        campaignFieldHTML('命刻名称', 'name', d.name, { span: 2, placeholder: '例如：白吼的暴走' }) +
        campaignFieldHTML('类型', 'kind', d.kind, { type: 'select', options: [['goal', '目标 — 队伍想完成的事'], ['danger', '危机 — 正在逼近的坏事']] }) +
        campaignFieldHTML('格数', 'segments', d.segments, { type: 'number', min: 4, max: 12, hint: '4–12' }) +
        campaignFieldHTML('已填格数', 'filled', d.filled, { type: 'number', min: 0, max: 12, hint: '可稍后点击格子调整' }) +
        campaignFieldHTML('备注', 'note', d.note, { type: 'textarea', rows: 3, span: 2, placeholder: '填满时会发生什么？触发前有哪些征兆？' }) +
      '</div>';
    } else if (m.kind === 'thread') {
      body = '<div class="form-grid">' +
        campaignFieldHTML('线索名称', 'name', d.name, { span: 2, placeholder: '例如：白吼之夜' }) +
        campaignFieldHTML('状态', 'status', d.status, { type: 'select', options: [['open', '进行中'], ['closed', '已了结']] }) +
        campaignFieldHTML('详情', 'detail', d.detail, { type: 'textarea', rows: 4, span: 2, placeholder: '玩家知道什么、猜到了什么，还缺哪一块拼图？' }) +
      '</div>';
    } else if (m.kind === 'npc') {
      var dDesign = d.design && typeof d.design === 'object' ? d.design : {};
      var npcDesignFields = FU.NPC_DESIGN_FIELDS.map(function (f) {
        var key = f[0];
        var opts = { placeholder: DESIGN_NPC_PLACEHOLDERS[key] || '' };
        if (key === 'species') {
          opts.type = 'select';
          opts.options = [['', '（不设置）']].concat(FU.NPC_SPECIES.map(function (s) { return [s, s]; }));
        } else if (DESIGN_NPC_LONG[key]) {
          opts.type = 'textarea';
          opts.rows = 2;
          opts.span = 2;
        }
        return campaignFieldHTML(f[1], 'design.' + key, dDesign[key] || '', opts);
      }).join('');
      body = '<div class="form-grid">' +
        campaignFieldHTML('姓名', 'name', d.name, { placeholder: '例如：玛尔塔婆婆' }) +
        campaignFieldHTML('身份', 'role', d.role, { placeholder: '例如：星落村的草药师' }) +
        campaignFieldHTML('备注', 'note', d.note, { type: 'textarea', rows: 3, span: 2, placeholder: '外貌、说话方式、想要什么，或一句能让 GM 立刻想起他的话。' }) +
      '</div>' +
      '<details class="design-fold"' + (FU.npcDesignSummary(dDesign).length ? ' open' : '') + '><summary>' + icon('sparkles') +
        ' 设计工坊 · 人物细节 <span class="muted">可选</span></summary>' +
        '<div class="card-note">这些字段只保存在战役桌里；玩家桌只会看到姓名与身份。</div>' +
        '<div class="form-grid">' + npcDesignFields + '</div>' +
      '</details>';
    } else {
      body = '<div class="form-grid">' +
        campaignFieldHTML('编号', 'no', d.no, { type: 'number', min: 1, max: 9999 }) +
        campaignFieldHTML('日期', 'date', d.date, { type: 'date' }) +
        campaignFieldHTML('团记标题', 'title', d.title, { span: 2, placeholder: '例如：抵达星落村' }) +
        campaignFieldHTML('发生了什么', 'summary', d.summary, { type: 'textarea', rows: 5, span: 2, placeholder: '主要事件、玩家做出的选择、世界因此发生的变化。' }) +
      '</div>';
    }
    body += campaignVisibleFieldHTML(d);
    var titles = {
      clock: editing ? '编辑命刻' : '新增命刻',
      thread: editing ? '编辑线索' : '新增线索',
      npc: editing ? '编辑 NPC' : '新增 NPC',
      session: editing ? '编辑团记' : '新增团记'
    };
    var foot = '<span class="card-note">这些内容保存在当前战役的本地数据里。</span>' +
      '<div class="btn-group"><button class="btn btn-ghost" type="button" data-action="modal-close">取消</button>' +
      '<button class="btn btn-primary" type="button" data-action="campaign-item-save">' + icon('check') + '保存' + esc(meta.label) + '</button></div>';
    return combatModalShell('small-panel', 'CAMPAIGN · ' + meta.kicker, titles[m.kind] || '编辑',
      m.kind === 'clock' ? '填满的命刻通常会改变局面，也可能只是把坏消息推到玩家面前。' :
      m.kind === 'thread' ? '线索可以保持开放，等玩家亲手把它了结。' :
      m.kind === 'npc' ? '不需要写完整人物卡，一条能帮你在桌边想起他的备注就够了。' :
      '把今晚发生的事写成以后还能用上的东西。',
      body, foot);
  }

  function openCampaignMetaModal(mode) {
    var camp = mode === 'edit' ? activeCampaign() : null;
    if (mode === 'edit' && !camp) return;
    ui.modal = {
      type: 'campaign-meta',
      mode: mode,
      campaignId: camp ? camp.id : null,
      draft: { name: camp ? camp.name || '' : '', summary: camp ? camp.summary || '' : '' }
    };
    ui.confirm = null;
    ui.lastRenderedModal = null;
    renderModals();
  }

  function openCampaignItemModal(kind, item) {
    if (!CAMPAIGN_ITEM_KINDS[kind]) return;
    var camp = activeCampaign();
    if (!camp) { toast('请先创建一场战役。', 'warn'); return; }
    ui.modal = {
      type: 'campaign-item',
      kind: kind,
      itemId: item ? item.id : null,
      draft: item ? campaignItemToDraft(kind, item) : blankCampaignItemDraft(camp, kind)
    };
    ui.confirm = null;
    ui.lastRenderedModal = null;
    renderModals();
  }

  onAction('campaign-create', function () { openCampaignMetaModal('new'); });
  onAction('campaign-edit', function () { openCampaignMetaModal('edit'); });
  onAction('campaign-delete', function () {
    var camp = activeCampaign();
    if (!camp) return;
    openConfirm({
      icon: 'trash',
      title: '删除战役「' + camp.name + '」？',
      text: '这场战役里的命刻、线索、NPC 和团记都会从本地存档中移除，且无法撤销。英雄名册不会受影响。',
      confirmLabel: '删除战役',
      cancelLabel: '保留',
      danger: true,
      onConfirm: function () {
        state.campaigns = state.campaigns.filter(function (item) { return item.id !== camp.id; });
        if (state.activeCampaignId === camp.id) state.activeCampaignId = state.campaigns[0] ? state.campaigns[0].id : null;
        commit('已删除战役：' + camp.name);
      }
    });
  });
  onChange('campaign-switch', function (el) {
    var camp = campaignById(el.value);
    if (!camp || state.activeCampaignId === camp.id) return;
    state.activeCampaignId = camp.id;
    commit('已切换到「' + camp.name + '」。');
  });
  onInput('campaign-meta-field', function (el) {
    var m = ui.modal;
    if (!m || m.type !== 'campaign-meta') return;
    m.draft[el.dataset.field] = el.value;
  });
  onAction('campaign-meta-save', function () {
    var m = ui.modal;
    if (!m || m.type !== 'campaign-meta') return;
    var name = trimSlash(m.draft.name);
    if (!name) { toast('请为战役填写一个名字。', 'warn'); return; }
    var summary = trimSlash(m.draft.summary);
    if (m.mode === 'edit') {
      var camp = campaignById(m.campaignId) || activeCampaign();
      if (!camp) return;
      camp.name = name;
      camp.summary = summary;
      closeModal();
      ui.page = 'campaign';
      commit('战役资料已更新。', 'success');
      return;
    }
    var created = { id: FU.uid('camp'), name: name, summary: summary, clocks: [], threads: [], npcs: [], sessions: [] };
    state.campaigns.push(created);
    state.activeCampaignId = created.id;
    closeModal();
    ui.page = 'campaign';
    window.scrollTo(0, 0);
    commit('新的战役已开场。', 'success');
  });
  onAction('campaign-item-new', function (el) {
    openCampaignItemModal(el.dataset.kind, null);
  });
  onAction('campaign-item-edit', function (el) {
    var camp = activeCampaign();
    if (!camp) return;
    var item = findCampaignItem(camp, el.dataset.kind, el.dataset.id);
    if (item) openCampaignItemModal(el.dataset.kind, item);
  });
  onAction('campaign-item-delete', function (el) {
    var camp = activeCampaign();
    if (!camp) return;
    var kind = el.dataset.kind;
    var item = findCampaignItem(camp, kind, el.dataset.id);
    if (!item) return;
    var meta = CAMPAIGN_ITEM_KINDS[kind] || { label: '条目' };
    var label = kind === 'session' ? (item.title || '未命名团记') : (item.name || '未命名');
    openConfirm({
      icon: 'trash',
      title: '删除这条' + meta.label + '？',
      text: '「' + label + '」会从当前战役中移除，且无法撤销。其他命刻、线索和团记不会受影响。',
      confirmLabel: '删除' + meta.label,
      cancelLabel: '保留',
      danger: true,
      onConfirm: function () {
        if (kind === 'clock') camp.clocks = camp.clocks.filter(function (x) { return x.id !== item.id; });
        else if (kind === 'thread') camp.threads = camp.threads.filter(function (x) { return x.id !== item.id; });
        else if (kind === 'npc') camp.npcs = camp.npcs.filter(function (x) { return x.id !== item.id; });
        else camp.sessions = camp.sessions.filter(function (x) { return x.id !== item.id; });
        commit('已删除' + meta.label + '：' + label);
      }
    });
  });
  function updateCampaignItemField(el) {
    var m = ui.modal;
    if (!m || m.type !== 'campaign-item') return;
    var value = el.type === 'checkbox' ? !!el.checked : el.value;
    var path = String(el.dataset.field || '').split('.');
    var target = m.draft;
    for (var i = 0; i < path.length - 1; i++) {
      if (!target[path[i]] || typeof target[path[i]] !== 'object') target[path[i]] = {};
      target = target[path[i]];
    }
    target[path[path.length - 1]] = value;
  }
  onInput('campaign-item-field', updateCampaignItemField);
  onChange('campaign-item-field', updateCampaignItemField);
  onAction('campaign-item-save', function () {
    var m = ui.modal;
    if (!m || m.type !== 'campaign-item') return;
    var camp = activeCampaign();
    if (!camp) return;
    var kind = m.kind;
    var d = m.draft || {};
    var item;
    var message;
    var itemVisible = d.visible !== false;
    if (kind === 'clock') {
      var name = trimSlash(d.name);
      if (!name) { toast('请填写命刻名称。', 'warn'); return; }
      var segments = Math.round(Number(d.segments));
      if (!isFinite(segments)) segments = 6;
      segments = Math.max(4, Math.min(12, segments));
      var filled = Math.round(Number(d.filled));
      if (!isFinite(filled)) filled = 0;
      filled = Math.max(0, Math.min(segments, filled));
      var clockKind = d.kind === 'danger' ? 'danger' : 'goal';
      var note = trimSlash(d.note);
      if (m.itemId) {
        item = findCampaignItem(camp, 'clock', m.itemId);
        if (!item) return;
        item.name = name; item.segments = segments; item.filled = filled; item.kind = clockKind; item.note = note;
        item.visible = itemVisible;
      } else {
        camp.clocks.push({ id: FU.uid('clk'), name: name, segments: segments, filled: filled, kind: clockKind, note: note, visible: itemVisible });
      }
      message = '命刻已保存：' + name;
    } else if (kind === 'thread') {
      var threadName = trimSlash(d.name);
      if (!threadName) { toast('请填写线索名称。', 'warn'); return; }
      var threadStatus = d.status === 'closed' ? 'closed' : 'open';
      var detail = trimSlash(d.detail);
      if (m.itemId) {
        item = findCampaignItem(camp, 'thread', m.itemId);
        if (!item) return;
        item.name = threadName; item.detail = detail; item.status = threadStatus;
        item.visible = itemVisible;
      } else {
        camp.threads.push({ id: FU.uid('thr'), name: threadName, detail: detail, status: threadStatus, visible: itemVisible });
      }
      message = '线索已保存：' + threadName;
    } else if (kind === 'npc') {
      var npcName = trimSlash(d.name);
      if (!npcName) { toast('请填写 NPC 的名字。', 'warn'); return; }
      var role = trimSlash(d.role);
      var npcNote = trimSlash(d.note);
      var npcDesign = FU.normalizeNpcDesign(d.design);
      if (m.itemId) {
        item = findCampaignItem(camp, 'npc', m.itemId);
        if (!item) return;
        item.name = npcName; item.role = role; item.note = npcNote;
        if (npcDesign) item.design = npcDesign; else delete item.design;
        item.visible = itemVisible;
      } else {
        item = { id: FU.uid('npc'), name: npcName, role: role, note: npcNote, visible: itemVisible };
        if (npcDesign) item.design = npcDesign;
        camp.npcs.push(item);
      }
      if (ui.design && ui.design.editingNpcId === item.id && ui.page !== 'design') {
        ui.design.npc = npcDraftFromItem(item);
      }
      message = 'NPC 已保存：' + npcName;
    } else {
      var title = trimSlash(d.title);
      if (!title) { toast('请填写团记标题。', 'warn'); return; }
      var no = Math.round(Number(d.no));
      if (!isFinite(no)) no = nextSessionNumber(camp);
      no = Math.max(1, Math.min(9999, no));
      var date = trimSlash(d.date) || todayISO();
      var summary = trimSlash(d.summary);
      if (m.itemId) {
        item = findCampaignItem(camp, 'session', m.itemId);
        if (!item) return;
        item.no = no; item.date = date; item.title = title; item.summary = summary;
        item.visible = itemVisible;
      } else {
        camp.sessions.push({ id: FU.uid('ses'), no: no, title: title, date: date, summary: summary, visible: itemVisible });
      }
      message = '团记已保存：' + title;
    }
    closeModal();
    commit(message, 'success');
  });
  onAction('clock-set', function (el) {
    var camp = campaignById(el.dataset.campaignId) || activeCampaign();
    if (!camp) return;
    var clock = findCampaignItem(camp, 'clock', el.dataset.clockId);
    if (!clock) return;
    var index = Number(el.dataset.index);
    if (!isFinite(index)) return;
    var filled = index < clock.filled ? index : index + 1;
    if (filled === clock.filled) return;
    clock.filled = filled;
    commit();
  });
  onAction('thread-toggle', function (el) {
    var camp = activeCampaign();
    if (!camp) return;
    var thread = findCampaignItem(camp, 'thread', el.dataset.id);
    if (!thread) return;
    thread.status = thread.status === 'closed' ? 'open' : 'closed';
    commit(thread.status === 'closed' ? '线索已了结：' + thread.name : '线索已重新开启：' + thread.name);
  });
  onAction('campaign-item-visibility', function (el) {
    var camp = activeCampaign();
    if (!camp || !CAMPAIGN_ITEM_KINDS[el.dataset.kind]) return;
    var kind = el.dataset.kind;
    var item = findCampaignItem(camp, kind, el.dataset.id);
    if (!item) return;
    item.visible = item.visible === false;
    var label = kind === 'session' ? (item.title || '未命名团记') : (item.name || '未命名');
    commit((item.visible ? '已对玩家桌揭示：' : '已设为仅 GM 可见：') + label);
  });

  /* ------------------------------ compendium ------------------------------ */

  var COMPENDIUM_TABS = [
    { id: 'classes', label: '职业' },
    { id: 'spells', label: '法术' },
    { id: 'skills', label: '技能与奇能' },
    { id: 'gear', label: '装备' },
    { id: 'bestiary', label: '魔物图鉴' },
    { id: 'arcana', label: '阿尔卡纳' },
    { id: 'resources', label: '职业资源' },
    { id: 'rules', label: '规则速查' }
  ];
  var COMPENDIUM_PLACEHOLDERS = {
    classes: '搜索职业、技能或关键词…',
    spells: '搜索法术、学派或效果…',
    skills: '搜索技能、奇能、来源或效果…',
    gear: '搜索装备名称或特性…',
    bestiary: '搜索魔物、种类、攻击或规则…',
    arcana: '搜索阿尔卡纳（奥灵）、领域或效果…',
    resources: '搜索职业资源、符印、舞蹈、调式、音色、天赋、魔种、祈唤…'
  };

  function cleanPrivate(text) {
    return String(text == null ? '' : text).replace(/[\uE000-\uF8FF]/g, '·');
  }

  function compTabCount(tab) {
    if (tab === 'classes') return D.classes.length;
    if (tab === 'spells') return D.spells.length;
    if (tab === 'skills') return D.heroSkills.length + D.quirks.length;
    if (tab === 'gear') return D.equipment.length;
    if (tab === 'bestiary') return D.bestiary.length + (state.customMobs || []).length;
    if (tab === 'arcana') return D.arcana.length;
    if (tab === 'resources') return (D.resources || []).length;
    if (tab === 'rules') return FU.QUICK_RULES.length + FU.STATUS_DEFS.length + FU.OPPORTUNITIES.length;
    return 0;
  }

  function compMatches(parts, q) {
    if (!q) return true;
    var haystack = (parts || []).filter(function (p) { return p != null && p !== ''; }).join(' ').toLowerCase();
    return haystack.indexOf(q) >= 0;
  }

  function compEmpty(text) {
    return '<div class="entry-card entry-wide"><div class="soft-empty">' + icon('search') +
      '<span>' + esc(text) + '</span></div></div>';
  }

  function compMoreButton(hiddenCount) {
    return '<div class="load-more-row"><button class="btn btn-ghost btn-sm" type="button" data-action="compendium-more">' +
      icon('chevron') + ' 显示更多（还有 ' + hiddenCount + ' 条）</button></div>';
  }

  function compListResult(list, limit, unit, cardFn) {
    var shown = list.slice(0, limit);
    if (!shown.length) {
      return {
        countHTML: '没有匹配的条目',
        html: compEmpty('没有找到匹配的内容。试试更短的关键词，或调整筛选。')
      };
    }
    return {
      countHTML: '显示 ' + shown.length + ' / ' + list.length + ' ' + unit,
      html: '<div class="entry-grid">' + shown.map(cardFn).join('') + '</div>' +
        (list.length > shown.length ? compMoreButton(list.length - shown.length) : '')
    };
  }

  function compFilterGroup(key, options, current) {
    return '<div class="segmented" role="group" aria-label="筛选">' + options.map(function (opt) {
      return '<button class="seg-btn' + (opt[0] === current ? ' active' : '') + '" type="button" data-action="compendium-filter" data-key="' +
        key + '" data-value="' + esc(opt[0]) + '">' + esc(opt[1]) + '</button>';
    }).join('') + '</div>';
  }

  function compendiumFiltersHTML() {
    var c = ui.compendium;
    var opts;
    if (c.tab === 'spells') {
      opts = [['all', '全部学派']];
      var schools = [];
      D.spells.forEach(function (s) { if (s.school && schools.indexOf(s.school) < 0) schools.push(s.school); });
      schools.forEach(function (school) { opts.push([school, school]); });
      return compFilterGroup('school', opts, c.school);
    }
    if (c.tab === 'skills') {
      return compFilterGroup('kind', [['hero', '英雄技能'], ['quirk', '奇能']], c.kind === 'quirk' ? 'quirk' : 'hero');
    }
    if (c.tab === 'gear') {
      return compFilterGroup('gearKind', [['all', '全部'], ['weapon', '武器'], ['armor', '防具'], ['shield', '盾牌'], ['accessory', '饰品']], c.gearKind);
    }
    if (c.tab === 'bestiary') {
      opts = [['all', '全部种类']];
      (D.species || []).forEach(function (sp) { opts.push([sp, sp]); });
      return compFilterGroup('species', opts, c.species);
    }
    if (c.tab === 'resources') {
      opts = [['all', '全部职业']];
      var seenClasses = [];
      (D.resourceKinds || []).forEach(function (g) {
        if (g.class && seenClasses.indexOf(g.class) < 0) { seenClasses.push(g.class); opts.push([g.class, g.class]); }
      });
      return compFilterGroup('resourceClass', opts, c.resourceClass || 'all');
    }
    if (c.tab === 'classes') {
      opts = [['all', '全部来源']];
      classSourceList().forEach(function (src) { opts.push([src, src]); });
      return compFilterGroup('classSource', opts, c.classSource || 'all');
    }
    return '';
  }

  function compResourceCard(r) {
    var pairs = (r.rows || []).map(function (p) {
      return '<div class="stat-pair"><span>' + esc(p[0]) + '</span><b>' + esc(p[1]) + '</b></div>';
    }).join('');
    var source = r.source || classSourceOf(FU.classByName ? FU.classByName.get(r.class) : null);
    return '<article class="entry-card">' +
      '<div class="entry-head"><div><div class="entry-name">' + esc(r.name) + '</div>' +
      '<div class="entry-sub">' + esc(r.class) + ' · ' + esc(r.kind) + '</div></div>' + tag(esc(r.kind), 'gold') + '</div>' +
      '<div class="entry-tags">' + chip('来源 · ' + esc(source), sourceChipKind(source)) + '</div>' +
      (trimSlash(r.note) ? '<div class="entry-desc">' + esc(r.note) + '</div>' : '') +
      (trimSlash(r.text) ? '<div class="entry-desc">' + esc(r.text) + '</div>' : '') +
      (pairs ? '<div class="stat-pairs">' + pairs + '</div>' : '') +
      '</article>';
  }

  function compClassCard(c) {
    var chips = [];
    chips.push(chip('来源 · ' + esc(classSourceOf(c)), classSourceChipKind(c.source)));
    fixedShort(c.fixed).forEach(function (text) { chips.push(chip(esc(text), 'gold')); });
    if (c.training && c.training.length) chips.push(chip('职业受训：' + esc(c.training.join('、')), 'forest'));
    (c.options || []).forEach(function (opt) { chips.push(chip('自选：' + esc(opt.label), 'blue')); });
    var free = trimSlash(c.freeText);
    var skills = (c.skills || []).map(function (s) {
      return '<div class="skill-compendium-row"><div class="skill-compendium-head"><b>' + esc(s.name) + '</b>' +
        tag('最高 ' + s.max + ' 级', 'muted') + '</div><p>' + esc(s.desc) + '</p></div>';
    }).join('');
    var classResCount = (D.resources || []).filter(function (r) { return r.class === c.name; }).length;
    var resourceLink = classResCount
      ? '<div class="class-resource-link"><button class="btn btn-soft btn-sm" type="button" data-action="compendium-resources-class" data-class="' +
        esc(c.name) + '">' + icon('bookmark', 'icon-sm') + ' 查看「' + esc(c.name) + '」的职业资源（' + classResCount + ' 条）</button></div>'
      : '';
    var linked = FU.classHeroSkills ? FU.classHeroSkills(c.name) : [];
    var linkedExt = linked.filter(function (h) { return h.source && h.source !== '核心规则'; }).length;
    var heroLinks = '';
    if (linked.length) {
      heroLinks = '<div class="class-links">' +
        '<div class="class-links-head"><b>关联英雄技能</b><span class="field-hint">需精通「' + esc(c.name) + '」· 共 ' + linked.length + ' 条' +
          (linkedExt ? '（其中扩展 / 奖励内容 ' + linkedExt + ' 条）' : '') + '</span></div>' +
        '<div class="class-link-list">' + linked.map(function (h) {
          return '<div class="class-link-row"><span class="class-link-name">' + esc(h.name) + '</span>' +
            chip(esc(h.source || '资料'), heroSkillSourceKind(h.source)) + '</div>';
        }).join('') + '</div>' +
        '<div class="field-hint class-links-hint">英雄技能按各自前提学习，完整效果见「技能与奇能」页签。</div></div>';
    }
    return '<details class="entry-card class-details">' +
      '<summary><div><div class="entry-name">' + esc(c.name) + '</div>' +
      '<div class="entry-sub">' + (c.skills || []).length + ' 个职业技能 · 职业总等级上限 10</div></div></summary>' +
      (chips.length ? '<div class="entry-tags">' + chips.join('') + '</div>' : '') +
      (free && free !== '无' ? '<div class="entry-desc">免费增益：' + esc(free) + '</div>' : '') +
      skills + heroLinks + resourceLink + '</details>';
  }

  function compSpellCard(s) {
    var tags = [chip('MP ' + esc(s.mpText != null && s.mpText !== '' ? s.mpText : (s.mp != null ? s.mp : '—')), 'blue')];
    if (s.attack) {
      tags.push(chip('攻击', 'wine'));
      if (s.element) tags.push(chip(esc(s.element) + '系', 'amber'));
      if (s.hrBonus != null) tags.push(chip('HR +' + s.hrBonus, 'gold'));
    }
    tags.push(chip('来源 · ' + esc(s.source || '核心规则书'), sourceChipKind(s.source)));
    return '<article class="entry-card">' +
      '<div class="entry-head"><div><div class="entry-name">' + esc(s.name) + '</div>' +
      '<div class="entry-sub">目标：' + esc(s.target || '—') + ' · 持续：' + esc(s.duration || '—') + '</div></div>' +
      tag(esc(s.school), 'gold') + '</div>' +
      '<div class="entry-tags">' + tags.join('') + '</div>' +
      '<div class="entry-desc">' + esc(s.description) + '</div></article>';
  }

  function compSkillCard(item, kind) {
    var chips = [];
    var prerequisite = trimSlash(item.prerequisite);
    if (kind === 'hero' && prerequisite) chips.push(chip('前提：' + esc(prerequisite), 'wine'));
    var tags = (item.tags || []).map(function (t) { return tag(esc(t), 'muted'); });
    return '<article class="entry-card">' +
      '<div class="entry-head"><div><div class="entry-name">' + esc(item.name) + '</div>' +
      '<div class="entry-sub">' + (kind === 'hero' ? '英雄技能' : '奇能') + '</div></div>' +
      tag(esc(item.source || '资料'), 'gold') + '</div>' +
      (chips.length || tags.length ? '<div class="entry-tags">' + chips.join('') + tags.join('') + '</div>' : '') +
      '<div class="entry-desc">' + esc(item.content) + '</div></article>';
  }

  function compGearCard(item) {
    var kindLabel = item.kind === 'weapon' ? '武器' : item.kind === 'armor' ? '防具' : item.kind === 'shield' ? '盾牌' : '饰品';
    var sub;
    if (item.kind === 'weapon') {
      sub = (item.category || '武器') + ' · ' + (item.hands === 2 ? '双手' : '单手') + ' · ' + (item.range || '近战');
    } else if (item.kind === 'armor') {
      sub = item.name === '无甲' ? '不穿防具时的基础防御' : (item.pdefMode === 'fixed' ? '重型防具 · 固定物防' : '轻型防具 · 骰面物防');
    } else if (item.kind === 'accessory') {
      sub = '饰品 · 1 个栏位';
    } else {
      sub = '副手防御';
    }
    var tags = [chip('价格 ' + (item.cost || 0) + 'z', 'gold')];
    if (item.rare) tags.push(chip(item.custom ? '自制' : '稀有', item.custom ? 'forest' : 'wine'));
    if (item.exclusive && item.req) tags.push(chip('需受训：' + esc(item.req), 'wine'));
    if (item.buyable === false) tags.push(chip('非卖品', 'muted'));
    tags.push(chip('来源 · ' + esc(item.source || '核心规则书'), sourceChipKind(item.source)));
    var pairs;
    if (item.kind === 'weapon') {
      pairs = [['攻击属性', (item.attrs || []).join(' + ')], ['命中加值', signed(item.hitBonus || 0)], ['伤害加值', signed(item.hrBonus || 0)], ['伤害类型', item.damageType || '物理']];
    } else if (item.kind === 'armor') {
      pairs = [
        ['物防', item.pdefMode === 'fixed' ? '固定 ' + (item.pdefFixed || 0) : 'DEX ' + signed(item.pdefBonus || 0)],
        ['魔防', 'INS ' + signed(item.mdefBonus || 0)],
        ['先攻', signed(item.init || 0)]
      ];
    } else if (item.kind === 'accessory') {
      pairs = [['栏位', '饰品'], ['特性', item.trait || '—']];
    } else {
      pairs = [['物防', signed(item.pdefBonus || 0)], ['魔防', signed(item.mdefBonus || 0)], ['先攻', signed(item.init || 0)]];
    }
    var pairHTML = pairs.map(function (p) {
      return '<div class="stat-pair"><span>' + esc(p[0]) + '</span><b>' + esc(p[1]) + '</b></div>';
    }).join('');
    return '<article class="entry-card">' +
      '<div class="entry-head"><div><div class="entry-name">' + esc(item.name) + '</div>' +
      '<div class="entry-sub">' + esc(sub) + '</div></div>' + tag(esc(kindLabel), 'gold') + '</div>' +
      '<div class="entry-tags">' + tags.join('') + '</div>' +
      '<div class="stat-pairs">' + pairHTML + '</div>' +
      (trimSlash(item.traits) ? '<div class="entry-desc">' + esc(item.traits) + '</div>' : '') +
      '</article>';
  }

  function compMobCard(m) {
    var traits = (m.traits || []).slice(0, 4).map(function (t) { return tag(esc(t), 'muted'); }).join('');
    return '<button class="entry-card mob-card" type="button" data-action="open-mob" data-mob-id="' + esc(m.id) + '">' +
      '<div class="entry-head"><div><div class="entry-name">' + esc(m.name) + '<span class="mob-level">Lv.' + m.level + '</span></div>' +
      '<div class="entry-sub">' + esc(m.species || '魔物') + (m.page ? ' · 书页 ' + m.page : '') + ' · ' + esc(m.source || '核心规则书') + '</div></div>' + icon('chevron') + '</div>' +
      '<div class="mob-stats-row">' +
        '<div class="mob-stat"><span>生命</span><b>' + m.stats.hp + '</b></div>' +
        '<div class="mob-stat"><span>精神</span><b>' + m.stats.mp + '</b></div>' +
        '<div class="mob-stat"><span>先攻</span><b>' + m.stats.init + '</b></div>' +
        '<div class="mob-stat"><span>物防</span><b>' + m.def + '</b></div>' +
        '<div class="mob-stat"><span>魔防</span><b>' + m.mdef + '</b></div>' +
      '</div>' +
      (traits ? '<div class="entry-tags">' + traits + '</div>' : '') +
      '</button>';
  }

  function compArcanaCard(a) {
    var source = a.source || '核心规则书';
    return '<article class="entry-card arcana-card">' +
      '<div class="entry-head"><div><div class="entry-name">' + esc(a.name) + '</div>' +
      '<div class="entry-sub">' + esc(a.domains || '') + '</div></div>' + tag('阿尔卡纳', 'gold') + '</div>' +
      '<div class="entry-tags">' + chip('来源 · ' + esc(source), sourceChipKind(source)) + '</div>' +
      '<div class="entry-section-title">连结 / 融合效果</div><div class="entry-desc">' + esc(a.merge) + '</div>' +
      '<div class="entry-section-title">遣散效果</div><div class="entry-desc">' + esc(a.dismiss) + '</div>' +
      '</article>';
  }

  function statusModText(mods) {
    var order = ['DEX', 'INS', 'MIG', 'WLP'];
    var parts = order.filter(function (key) { return mods && mods[key]; }).map(function (key) {
      return key + ' ' + (mods[key] > 0 ? '+' : '−') + Math.abs(mods[key]);
    });
    return parts.length ? parts.join(' · ') : '无属性修正';
  }

  function compendiumRulesHTML() {
    var quickCards = FU.QUICK_RULES.map(function (rule) {
      return '<div class="quick-rule-card"><h3>' + esc(rule.title) + '</h3><ul class="rule-list">' +
        rule.items.map(function (item) { return '<li>' + esc(item) + '</li>'; }).join('') + '</ul></div>';
    }).join('');
    var statusTable = '<div class="status-table">' + FU.STATUS_DEFS.map(function (s) {
      return '<div class="status-def"><div class="status-def-name">' + esc(s.name) + '</div>' +
        '<div class="status-def-mod">' + esc(statusModText(s.mods)) + '</div>' +
        '<p>' + esc(s.desc) + '</p></div>';
    }).join('') + '</div>';
    var oppTable = '<div class="status-table">' + FU.OPPORTUNITIES.map(function (o) {
      return '<div class="status-def"><div class="status-def-name">' + esc(o.name) + '</div>' +
        '<p>' + esc(o.desc) + '</p></div>';
    }).join('') + '</div>';
    return '<div class="entry-grid">' + quickCards +
      '<div class="entry-card entry-wide"><div class="entry-head"><div><div class="entry-name">状态效果</div>' +
        '<div class="entry-sub">相同状态不会叠加；不同状态可以同时存在，涉及的骰子最低降到 d6。</div></div></div>' +
        statusTable + '</div>' +
      '<div class="entry-card entry-wide"><div class="entry-head"><div><div class="entry-name">大成功时的机会</div>' +
        '<div class="entry-sub">每次大成功选择 1 项；由触发大成功的一方决定具体效果。</div></div></div>' +
        oppTable + '</div>' +
      '</div>';
  }

  function compendiumView() {
    var c = ui.compendium;
    var q = trimSlash(c.search).toLowerCase();
    var limit = Math.max(24, diceInt(c.limit, 24));
    var list;
    if (c.tab === 'rules') {
      return {
        countHTML: FU.QUICK_RULES.length + ' 组规则 · ' + FU.STATUS_DEFS.length + ' 种状态 · ' + FU.OPPORTUNITIES.length + ' 个机会',
        html: compendiumRulesHTML()
      };
    }
    if (c.tab === 'spells') {
      list = D.spells.filter(function (s) {
        if (c.school && c.school !== 'all' && s.school !== c.school) return false;
        return compMatches([s.name, s.school, s.target, s.duration, s.description, s.element, s.mpText, s.attack ? '攻击法术' : '辅助法术', s.source || '核心规则书'], q);
      });
      return compListResult(list, limit, '条法术', compSpellCard);
    }
    if (c.tab === 'skills') {
      var kind = c.kind === 'quirk' ? 'quirk' : 'hero';
      var source = kind === 'quirk' ? D.quirks : D.heroSkills;
      list = source.filter(function (item) {
        return compMatches([item.name, item.source, item.prerequisite || '', (item.tags || []).join(' '), item.content], q);
      });
      return compListResult(list, limit, kind === 'quirk' ? '条奇能' : '条英雄技能', function (item) {
        return compSkillCard(item, kind);
      });
    }
    if (c.tab === 'gear') {
      var gearKind = ['weapon', 'armor', 'shield', 'accessory'].indexOf(c.gearKind) >= 0 ? c.gearKind : 'all';
      list = D.equipment.filter(function (item) {
        if (gearKind !== 'all' && item.kind !== gearKind) return false;
        return compMatches([item.name, item.category, item.req, item.traits, item.damageType,
          item.kind === 'weapon' ? '武器' : item.kind === 'armor' ? '防具' : item.kind === 'shield' ? '盾牌' : '饰品', item.trait || '', item.source || '核心规则书'], q);
      });
      return compListResult(list, limit, '件装备', compGearCard);
    }
    if (c.tab === 'bestiary') {
      var species = c.species || 'all';
      list = bestiaryForSelect().filter(function (m) {
        if (species !== 'all' && m.species !== species) return false;
        var parts = [m.name, m.species, m.source || '核心规则书', m.description, cleanPrivate(m.specialRules), cleanPrivate(m.otherActions), (m.traits || []).join(' ')];
        (m.attacks || []).forEach(function (a) { parts.push(a.name, a.damageType, cleanPrivate(a.description)); });
        parts = parts.concat(m.spells || []);
        return compMatches(parts, q);
      });
      return compListResult(list, limit, '种魔物', compMobCard);
    }
    if (c.tab === 'arcana') {
      list = D.arcana.filter(function (a) {
        return compMatches([a.name, a.domains, a.merge, a.dismiss, a.source || '核心规则书', '阿尔卡纳 奥灵 连结 融合 显化 遣散 解除'], q);
      });
      return compListResult(list, limit, '条阿尔卡纳', compArcanaCard);
    }
    if (c.tab === 'resources') {
      var resourceClass = c.resourceClass || 'all';
      list = (D.resources || []).filter(function (r) {
        if (resourceClass !== 'all' && r.class !== resourceClass) return false;
        var parts = [r.class, r.kind, r.name, r.text, r.note, r.source || '', '职业资源'];
        (r.rows || []).forEach(function (p) { parts.push(p[0], p[1]); });
        return compMatches(parts, q);
      });
      return compListResult(list, limit, '条职业资源', compResourceCard);
    }
    list = D.classes.filter(function (cls) {
      if ((c.classSource || 'all') !== 'all' && classSourceOf(cls) !== c.classSource) return false;
      var parts = [cls.name, cls.source || '核心规则书', cls.freeText || '', (cls.training || []).join(' '),
        (cls.options || []).map(function (o) { return o.label; }).join(' ')];
      (cls.skills || []).forEach(function (s) { parts.push(s.name, s.desc); });
      (FU.classHeroSkills ? FU.classHeroSkills(cls.name) : []).forEach(function (h) { parts.push(h.name); });
      return compMatches(parts, q);
    });
    return compListResult(list, limit, '个职业', compClassCard);
  }

  function renderCompendiumPage() {
    var c = ui.compendium;
    var known = COMPENDIUM_TABS.some(function (tab) { return tab.id === c.tab; });
    if (!known) c.tab = 'classes';
    var view = compendiumView();
    var tabs = COMPENDIUM_TABS.map(function (tab) {
      var active = tab.id === c.tab;
      return '<button class="tab' + (active ? ' active' : '') + '" type="button" role="tab" aria-selected="' +
        (active ? 'true' : 'false') + '" data-action="compendium-tab" data-tab="' + tab.id + '">' +
        esc(tab.label) + '<span class="tab-count">' + compTabCount(tab.id) + '</span></button>';
    }).join('');
    var search = '';
    if (c.tab !== 'rules') {
      search = '<div class="search-box">' + icon('search') +
        '<input id="compendium-search" type="search" autocomplete="off" spellcheck="false" data-input="compendium-search" placeholder="' +
        esc(COMPENDIUM_PLACEHOLDERS[c.tab] || '搜索…') + '" value="' + esc(c.search || '') + '" aria-label="在资料库中搜索"></div>';
    }
    var filters = compendiumFiltersHTML();
    var filterBar = (search || filters) ? '<div class="compendium-filterbar">' + search + filters + '</div>' : '';
    return pageHead('COMPENDIUM', '资料库',
      '把职业、法术、装备、职业资源、魔物与规则速查放在手边。搜索会即时筛选；点开魔物卡片，可以看到完整攻击与特殊规则。',
      '<button class="btn btn-ghost" type="button" data-action="compendium-tab" data-tab="rules">' + icon('scroll') + ' 规则速查</button>') +
      '<div class="compendium-top">' +
        '<div class="compendium-tabs" role="tablist" aria-label="资料库分类">' + tabs + '</div>' +
        filterBar +
      '</div>' +
      '<div class="result-meta"><span id="compendium-count">' + view.countHTML + '</span>' +
        '<span>资料来自核心规则、扩展速查与自动角色卡。</span></div>' +
      '<div id="compendium-list">' + view.html + '</div>';
  }

  function updateCompendiumList() {
    var view = compendiumView();
    var list = $('#compendium-list');
    var count = $('#compendium-count');
    if (list) list.innerHTML = view.html;
    if (count) count.textContent = view.countHTML;
  }

  function openMobModal(mobId) {
    var mob = mobById(mobId);
    if (!mob) { toast('找不到这只魔物。', 'warn'); return; }
    ui.modal = { type: 'mob', mobId: mob.id };
    ui.confirm = null;
    ui.lastRenderedModal = null;
    renderModals();
  }

  function mobAttackChipsHTML(a) {
    var chips = [];
    if (a.attrs && a.attrs.length) chips.push(chip(esc(a.attrs.join(' + ')), 'blue'));
    chips.push(chip('命中 ' + signed(a.hitBonus || 0), 'forest'));
    if (a.noDamage) {
      chips.push(chip('无直接伤害', 'muted'));
    } else {
      chips.push(chip('HR ' + signed(a.hrBonus || 0), 'wine'));
      if (a.damageType) chips.push(chip(esc(a.damageType), 'gold'));
    }
    return chips.join('');
  }

  function mobModalHTML() {
    var m = ui.modal;
    if (!m || m.type !== 'mob') return '';
    var mob = mobById(m.mobId);
    if (!mob) return '';
    var st = mob.stats || {};
    var detail = [
      ['DEX', 'd' + st.dex], ['INS', 'd' + st.ins], ['MIG', 'd' + st.mig], ['WLP', 'd' + st.wlp],
      ['生命', st.hp], ['危机值', st.crisis], ['精神', st.mp], ['先攻', st.init],
      ['物防', mob.def], ['魔防', mob.mdef]
    ];
    var detailHTML = '<div class="mob-detail-grid">' + detail.map(function (p) {
      return '<div class="stat-pair"><span>' + esc(p[0]) + '</span><b>' + esc(p[1]) + '</b></div>';
    }).join('') + '</div>';
    var traits = (mob.traits || []).map(function (t) { return tag(esc(t), 'muted'); }).join('');
    var body = '';
    if (trimSlash(mob.description)) body += '<div class="entry-desc">' + esc(cleanPrivate(mob.description)) + '</div>';
    body += detailHTML;
    if (traits) body += '<div class="entry-tags">' + traits + '</div>';
    if (mob.attacks && mob.attacks.length) {
      body += '<div class="mob-section"><h4>' + icon('swords') + '攻击</h4>' + mob.attacks.map(function (a) {
        return '<div class="mob-action"><div class="mob-action-name"><span>' + esc(a.name) + '</span>' +
          mobAttackChipsHTML(a) + '</div>' +
          (trimSlash(a.description) ? '<div class="mob-action-meta">' + esc(cleanPrivate(a.description)) + '</div>' : '') +
          '</div>';
      }).join('') + '</div>';
    }
    if (mob.spells && mob.spells.length) {
      body += '<div class="mob-section"><h4>' + icon('sparkles') + '法术</h4><ul class="rule-list">' +
        mob.spells.map(function (s) { return '<li>' + esc(cleanPrivate(s)) + '</li>'; }).join('') + '</ul></div>';
    }
    if (trimSlash(mob.otherActions)) {
      body += '<div class="mob-section"><h4>' + icon('scroll') + '其他动作</h4><div class="mob-rule">' +
        esc(cleanPrivate(mob.otherActions)) + '</div></div>';
    }
    if (trimSlash(mob.specialRules)) {
      body += '<div class="mob-section"><h4>' + icon('star') + '特殊规则</h4><div class="mob-rule">' +
        esc(cleanPrivate(mob.specialRules)) + '</div></div>';
    }
    var active = !!state.combat;
    var isCustom = !!mob.custom;
    var foot = '<span class="card-note">' + (active
      ? '当前有进行中的冲突；结束它之后才能把魔物加入下一场准备。'
      : '加入后会被放进冲突准备，默认是小兵；在那里可以改成精英或冠名。') + '</span>' +
      '<div class="btn-group"><button class="btn btn-ghost" type="button" data-action="modal-close">关闭</button>' +
      (isCustom ? '<button class="btn btn-ghost" type="button" data-action="design-edit-mob" data-id="' + esc(mob.id) + '">' + icon('edit') + ' 在工坊编辑</button>' : '') +
      (active
        ? '<button class="btn btn-primary" type="button" disabled title="请先结束当前冲突">' + icon('plus') + ' 加入冲突准备</button>'
        : '<button class="btn btn-primary" type="button" data-action="mob-to-setup" data-mob-id="' + esc(mob.id) + '">' + icon('plus') + ' 加入冲突准备</button>') +
      '</div>';
    return combatModalShell('mob-panel', (isCustom ? 'DESIGN · Lv.' : 'BESTIARY · Lv.') + mob.level, esc(mob.name),
      esc(mob.species || '魔物') + (mob.page ? ' · 书页 ' + mob.page : '') + ' · 资料来自' + esc(mob.source || '核心规则书'),
      body, foot);
  }

  onAction('compendium-tab', function (el) {
    var c = ui.compendium;
    var tab = el.dataset.tab;
    if (!COMPENDIUM_TABS.some(function (t) { return t.id === tab; })) return;
    c.tab = tab;
    c.search = '';
    c.school = 'all';
    c.kind = 'hero';
    c.species = 'all';
    c.gearKind = 'all';
    c.resourceClass = 'all';
    c.classSource = 'all';
    c.limit = 24;
    var y = window.scrollY;
    renderPage();
    window.scrollTo(0, y);
  });

  onAction('compendium-resources-class', function (el) {
    var c = ui.compendium;
    c.tab = 'resources';
    c.resourceClass = el.dataset.class || 'all';
    c.search = '';
    c.limit = 24;
    renderPage();
    window.scrollTo(0, 0);
  });

  onAction('compendium-filter', function (el) {
    var c = ui.compendium;
    var key = el.dataset.key;
    var value = el.dataset.value || '';
    if (key === 'school') c.school = value || 'all';
    else if (key === 'kind') c.kind = value === 'quirk' ? 'quirk' : 'hero';
    else if (key === 'gearKind') c.gearKind = value || 'all';
    else if (key === 'species') c.species = value || 'all';
    else if (key === 'resourceClass') c.resourceClass = value || 'all';
    else if (key === 'classSource') c.classSource = value || 'all';
    c.limit = 24;
    renderPage();
  });

  onAction('compendium-more', function () {
    ui.compendium.limit = Math.min(9999, diceInt(ui.compendium.limit, 24) + 24);
    updateCompendiumList();
  });

  onInput('compendium-search', function (el) {
    ui.compendium.search = el.value;
    ui.compendium.limit = 24;
    updateCompendiumList();
  });

  onAction('open-mob', function (el) {
    openMobModal(el.dataset.mobId);
  });

  onAction('mob-to-setup', function (el) {
    if (state.combat) { toast('请先结束当前冲突。', 'warn'); return; }
    var mob = mobById(el.dataset.mobId);
    if (!mob) return;
    var s = ensureCombatSetup();
    var existing = s.foeSpecs.filter(function (x) { return x.mobId === mob.id && x.role === 'minion'; })[0];
    if (existing) {
      if (existing.count >= 8) {
        toast('同一种小兵最多 8 个；可以在冲突页把其中一组改成精英或冠名。', 'warn');
        return;
      }
      existing.count += 1;
    } else {
      s.foeSpecs.push({ mobId: mob.id, role: 'minion', count: 1, troops: 1 });
    }
    s.presetId = null;
    s.initResult = null;
    closeModal();
    ui.page = 'combat';
    window.scrollTo(0, 0);
    persist();
    renderAll();
    toast('已把「' + mob.name + '」加入冲突准备。', 'success');
  });

  /* ----------------------------- design workshop ---------------------------- */

  var DESIGN_LEVEL_OPTIONS = [[5, 'Lv.5'], [10, 'Lv.10'], [15, 'Lv.15'], [20, 'Lv.20']];
  var DESIGN_DICE_OPTIONS = [['6', 'd6'], ['8', 'd8'], ['10', 'd10'], ['12', 'd12']];
  var DESIGN_ATTR_OPTIONS = [['DEX', 'DEX（灵巧）'], ['INS', 'INS（洞察）'], ['MIG', 'MIG（力量）'], ['WLP', 'WLP（意志）']];
  var DESIGN_DAMAGE_OPTIONS = [['物理', '物理'], ['火', '火'], ['冰', '冰'], ['风', '风'], ['土', '土'], ['毒', '毒'], ['光', '光'], ['暗', '暗']];
  var DESIGN_NPC_PLACEHOLDERS = {
    appearance: '一个让人记住的细节。',
    personality: '一两种说话或做事的习惯。',
    voice: '一句话就能进入角色的语气。',
    want: '他明面上想要什么？',
    fear: '他最怕失去或被发现什么？',
    secret: '只给 GM 看：他藏着什么？',
    relation: '和某个人、某个地方的牵连。',
    hook: '他可能主动抛给玩家的线索或请求。'
  };
  var DESIGN_NPC_LONG = { appearance: 1, secret: 1, hook: 1 };
  var DESIGN_DICE_ATTRS = [['DEX 灵巧', 'dex'], ['INS 洞察', 'ins'], ['MIG 力量', 'mig'], ['WLP 意志', 'wlp']];

  function makeDesignState() {
    return { tab: 'mob', mob: null, editingMobId: null, npc: null, editingNpcId: null, quirk: null, editingQuirkId: null };
  }

  function blankNpcDesignFields() {
    var out = {};
    FU.NPC_DESIGN_FIELDS.forEach(function (f) { out[f[0]] = ''; });
    return out;
  }

  function npcDesignFieldsFrom(design) {
    var src = design && typeof design === 'object' ? design : {};
    var out = {};
    FU.NPC_DESIGN_FIELDS.forEach(function (f) { out[f[0]] = src[f[0]] == null ? '' : String(src[f[0]]); });
    return out;
  }

  function npcDraftFromItem(npc) {
    var draft = FU.blankNpcDraft();
    var design = FU.normalizeNpcDesign(npc && npc.design) || {};
    draft.name = (npc && npc.name) || '';
    draft.role = (npc && npc.role) || '';
    draft.note = (npc && npc.note) || '';
    FU.NPC_DESIGN_FIELDS.forEach(function (f) {
      if (design[f[0]]) draft[f[0]] = design[f[0]];
    });
    return draft;
  }

  function ensureDesignState() {
    if (!ui.design) ui.design = makeDesignState();
    if (ui.design.tab !== 'npc' && ui.design.tab !== 'quirk') ui.design.tab = 'mob';
    if (!ui.design.mob) ui.design.mob = FU.blankMobDraft();
    if (!Array.isArray(ui.design.mob.attacks) || !ui.design.mob.attacks.length) ui.design.mob.attacks = [FU.blankMobAttack()];
    if (!ui.design.npc) ui.design.npc = FU.blankNpcDraft();
    if (!ui.design.quirk) ui.design.quirk = FU.blankQuirkDraft();
    if (!ui.design.editingQuirkId) ui.design.editingQuirkId = null;
  }

  function customMobs() {
    return Array.isArray(state.customMobs) ? state.customMobs : [];
  }

  function customQuirks() {
    return Array.isArray(state.customQuirks) ? state.customQuirks : [];
  }

  function stateQuirkNames() {
    return customQuirks().map(function (q) { return q.name; });
  }

  function normalizeHeroState(raw) {
    return FU.normalizeHero(raw, stateQuirkNames());
  }

  function customQuirkByName(name) {
    return customQuirks().filter(function (q) { return q.name === name; })[0] || null;
  }

  function quirkInfoByName(name) {
    var q = FU.quirkByName.get(name);
    if (q) return q;
    var cq = customQuirkByName(name);
    return cq ? FU.customQuirkEntry(cq) : null;
  }

  function customQuirkEntries() {
    return customQuirks().map(function (q) { return FU.customQuirkEntry(q); });
  }

  function designId(kind, field) {
    return 'design-' + kind + '-' + String(field).replace(/[^a-zA-Z0-9_-]/g, '-');
  }

  function designCtrl(kind, tag, field, value, opts) {
    opts = opts || {};
    var id = designId(kind, field);
    var ev = opts.ev === 'change' ? 'change' : 'input';
    var data = ' data-' + ev + '="design-' + kind + '-field" data-field="' + esc(field) + '"';
    if (tag === 'select') {
      return '<select class="select" id="' + id + '"' + data + '>' + (opts.options || []).map(function (o) {
        return '<option value="' + esc(o[0]) + '"' + (String(value) === String(o[0]) ? ' selected' : '') + '>' + esc(o[1]) + '</option>';
      }).join('') + '</select>';
    }
    if (tag === 'textarea') {
      return '<textarea class="textarea" id="' + id + '" rows="' + (opts.rows || 3) + '"' + data +
        (opts.placeholder ? ' placeholder="' + esc(opts.placeholder) + '"' : '') +
        (opts.maxlength ? ' maxlength="' + opts.maxlength + '"' : '') + '>' + esc(value == null ? '' : value) + '</textarea>';
    }
    return '<input class="input" id="' + id + '" type="' + esc(opts.type || 'text') + '"' + data +
      (opts.min != null ? ' min="' + opts.min + '"' : '') + (opts.max != null ? ' max="' + opts.max + '"' : '') +
      (opts.placeholder ? ' placeholder="' + esc(opts.placeholder) + '"' : '') +
      (opts.maxlength ? ' maxlength="' + opts.maxlength + '"' : '') +
      ' value="' + esc(value == null ? '' : value) + '">';
  }

  function designField(kind, label, field, control, opts) {
    opts = opts || {};
    return '<div class="field' + (opts.span === 2 ? ' span-2' : '') + '">' +
      '<label class="field-label" for="' + designId(kind, field) + '">' + label +
      (opts.hint ? '<small>' + esc(opts.hint) + '</small>' : '') + '</label>' + control + '</div>';
  }

  function mobAttackFormHTML(a, i) {
    var base = 'attack-' + i + '-';
    var attrs = Array.isArray(a.attrs) && a.attrs.length ? a.attrs : ['DEX', 'MIG'];
    return '<div class="design-attack">' +
      '<div class="design-attack-head"><span class="design-attack-no">攻击 ' + (i + 1) + '</span>' +
        '<button class="btn-icon danger" type="button" data-action="design-mob-remove-attack" data-index="' + i + '" aria-label="删除这项攻击" title="删除这项攻击">' + icon('trash') + '</button></div>' +
      '<div class="form-grid">' +
        designField('mob', '名称', base + 'name', designCtrl('mob', 'input', base + 'name', a.name || '', { placeholder: '例如：尾扫', maxlength: 20 })) +
        designField('mob', '命中修正', base + 'hitBonus', designCtrl('mob', 'number', base + 'hitBonus', a.hitBonus == null ? 0 : a.hitBonus, { min: -9, max: 20 })) +
        designField('mob', '属性 ①', base + 'attr0', designCtrl('mob', 'select', base + 'attr0', attrs[0] || 'DEX', { options: DESIGN_ATTR_OPTIONS, ev: 'change' })) +
        designField('mob', '属性 ②', base + 'attr1', designCtrl('mob', 'select', base + 'attr1', attrs[1] || 'MIG', { options: DESIGN_ATTR_OPTIONS, ev: 'change' })) +
        designField('mob', 'HR 加值', base + 'hrBonus', designCtrl('mob', 'number', base + 'hrBonus', a.hrBonus == null ? 0 : a.hrBonus, { min: 0, max: 40 })) +
        designField('mob', '伤害类型', base + 'damageType', designCtrl('mob', 'select', base + 'damageType', a.damageType || '物理', { options: DESIGN_DAMAGE_OPTIONS, ev: 'change' })) +
      '</div>' +
      '<label class="checkline"><input type="checkbox" data-change="design-mob-field" data-field="' + base + 'noDamage"' + (a.noDamage ? ' checked' : '') + '><span>不造成直接伤害</span></label>' +
      designField('mob', '效果描述', base + 'description', designCtrl('mob', 'textarea', base + 'description', a.description || '', { rows: 2, placeholder: '例如：毒属性伤害，且目标进入虚弱状态。', maxlength: 300 })) +
    '</div>';
  }

  function mobFormHTML() {
    var d = ui.design.mob;
    var speciesOptions = (D.species || []).map(function (s) { return [s, s]; });
    var archOptions = [['', '随机（不指定）']].concat(FU.MOB_ARCHETYPES.map(function (a) { return [a.id, a.name]; }));
    var editing = !!ui.design.editingMobId;
    return '<section class="card design-form-card">' +
      '<div class="card-head"><div><div class="card-kicker">MONSTER</div><h2>' + (editing ? '编辑魔物' : '设计一只魔物') + '</h2>' +
        '<div class="card-note">先定等级与种类，点「随机灵感」得到一份同级草稿，再按你的战役逐项修改。保存后它会出现在资料库和冲突准备里。</div></div>' +
        '<div class="btn-group"><button class="btn btn-ghost btn-sm" type="button" data-action="design-mob-roll">' + icon('rotate') + '随机灵感</button></div>' +
      '</div>' +
      '<div class="form-grid form-grid-3">' +
        designField('mob', '名称', 'name', designCtrl('mob', 'input', 'name', d.name || '', { placeholder: '例如：霜爪野猪', maxlength: 40 }), { span: 2 }) +
        designField('mob', '等级', 'level', designCtrl('mob', 'select', 'level', d.level, { options: DESIGN_LEVEL_OPTIONS, ev: 'change' })) +
        designField('mob', '种类', 'species', designCtrl('mob', 'select', 'species', d.species, { options: speciesOptions, ev: 'change' })) +
        designField('mob', '原型（用于随机灵感）', 'archetype', designCtrl('mob', 'select', 'archetype', d.archetype || '', { options: archOptions, ev: 'change' }), { span: 2, hint: '只影响草稿的倾向，不会写进卡里' }) +
      '</div>' +
      designField('mob', '描述', 'description', designCtrl('mob', 'textarea', 'description', d.description || '', { rows: 3, placeholder: '一两句话，让 GM 一读就能把这只魔物演出来。', maxlength: 600 })) +
      designField('mob', '特质', 'traits', designCtrl('mob', 'input', 'traits', d.traits || '', { placeholder: '用、或空格分隔，例如：狡猾、迅捷、领地意识（最多 8 个）', maxlength: 120 })) +
      '<div class="design-section-title">属性与防御</div>' +
      '<div class="form-grid design-dice-row">' +
        DESIGN_DICE_ATTRS.map(function (p) {
          return designField('mob', p[0], p[1], designCtrl('mob', 'select', p[1], d[p[1]], { options: DESIGN_DICE_OPTIONS, ev: 'change' }));
        }).join('') +
      '</div>' +
      '<div class="form-grid">' +
        designField('mob', '生命值', 'hp', designCtrl('mob', 'number', 'hp', d.hp, { min: 1, max: 999 }), { hint: '危机值自动取一半' }) +
        designField('mob', '精神值', 'mp', designCtrl('mob', 'number', 'mp', d.mp, { min: 0, max: 999 })) +
        designField('mob', '先攻', 'init', designCtrl('mob', 'number', 'init', d.init, { min: -9, max: 40 })) +
        designField('mob', '物防', 'def', designCtrl('mob', 'number', 'def', d.def, { min: 0, max: 30 })) +
        designField('mob', '魔防', 'mdef', designCtrl('mob', 'number', 'mdef', d.mdef, { min: 0, max: 30 })) +
      '</div>' +
      '<div class="design-section-title">攻击 <small class="muted">最多 6 项；每项用两枚属性骰命中</small></div>' +
      '<div class="design-attacks">' + d.attacks.map(function (a, i) { return mobAttackFormHTML(a, i); }).join('') + '</div>' +
      (d.attacks.length < 6 ? '<button class="btn btn-ghost btn-sm" type="button" data-action="design-mob-add-attack">' + icon('plus') + '添加攻击</button>' : '') +
      '<div class="design-section-title">法术、其他动作与特殊规则</div>' +
      designField('mob', '法术（每行一条）', 'spells', designCtrl('mob', 'textarea', 'spells', d.spells || '', { rows: 3, placeholder: '例如：寒雾壁垒 【INS + WLP】 +1 15 MP 一个生物 瞬发。目标受到【HR + 15】冰属性伤害。' })) +
      designField('mob', '其他动作', 'otherActions', designCtrl('mob', 'textarea', 'otherActions', d.otherActions || '', { rows: 2, placeholder: '非攻击性行动，例如移动、掩护、威吓。' })) +
      designField('mob', '特殊规则', 'specialRules', designCtrl('mob', 'textarea', 'specialRules', d.specialRules || '', { rows: 3, placeholder: '被动能力、触发条件或阶段变化。' })) +
      '<div class="design-form-actions">' +
        '<button class="btn btn-primary" type="button" data-action="design-mob-save">' + icon('check') + (editing ? '保存修改' : '保存魔物') + '</button>' +
        '<button class="btn btn-ghost" type="button" data-action="design-mob-new">' + icon('plus') + '新建草稿</button>' +
        (editing ? '<button class="btn btn-ghost" type="button" data-action="design-mob-clear-edit">' + icon('x') + '退出编辑</button>' : '') +
      '</div>' +
    '</section>';
  }

  function rangeText(range) {
    if (!range) return '—';
    return range[0] === range[1] ? String(range[0]) : range[0] + '–' + range[1];
  }

  function designDraftToMob(draft) {
    var d = draft || {};
    return FU.normalizeCustomMob({
      id: d.id,
      name: d.name,
      level: d.level,
      species: d.species,
      description: d.description,
      traits: d.traits,
      stats: { dex: d.dex, ins: d.ins, mig: d.mig, wlp: d.wlp, hp: d.hp, mp: d.mp, init: d.init },
      def: d.def,
      mdef: d.mdef,
      attacks: d.attacks,
      spells: d.spells,
      otherActions: d.otherActions,
      specialRules: d.specialRules
    });
  }

  function mobPreviewHTML() {
    var d = ui.design.mob;
    var mob = designDraftToMob(d);
    var st = mob.stats;
    var warnings = FU.mobDesignWarnings(mob);
    var ref = FU.mobReference(mob.level);
    var diceTags = DESIGN_DICE_ATTRS.map(function (p) {
      return '<span class="design-die-tag">' + p[0].split(' ')[0] + ' <b>d' + esc(st[p[1]]) + '</b></span>';
    }).join('');
    var traits = (mob.traits || []).map(function (t) { return tag(esc(t), 'muted'); }).join('');
    var attacks = (mob.attacks || []).map(function (a) {
      return '<div class="mob-action"><div class="mob-action-name"><span>' + esc(a.name) + '</span>' + mobAttackChipsHTML(a) + '</div>' +
        (trimSlash(a.description) ? '<div class="mob-action-meta">' + esc(a.description) + '</div>' : '') + '</div>';
    }).join('');
    var body = '<div class="card-kicker">PREVIEW</div>' +
      '<div class="design-preview-head"><h2 class="design-preview-name">' + esc(mob.name) + '</h2><span class="mob-level">Lv.' + mob.level + '</span></div>' +
      '<div class="entry-sub">' + esc(mob.species) + ' · ' + esc(mob.source) + '</div>' +
      (trimSlash(mob.description) ? '<div class="entry-desc">' + esc(mob.description) + '</div>' : '') +
      '<div class="design-dice-tags">' + diceTags + '</div>' +
      '<div class="design-stat-grid">' +
        '<div class="mob-stat"><span>生命</span><b>' + st.hp + '</b></div>' +
        '<div class="mob-stat"><span>危机</span><b>' + st.crisis + '</b></div>' +
        '<div class="mob-stat"><span>精神</span><b>' + st.mp + '</b></div>' +
        '<div class="mob-stat"><span>先攻</span><b>' + st.init + '</b></div>' +
        '<div class="mob-stat"><span>物防</span><b>' + mob.def + '</b></div>' +
        '<div class="mob-stat"><span>魔防</span><b>' + mob.mdef + '</b></div>' +
      '</div>' +
      (traits ? '<div class="entry-tags">' + traits + '</div>' : '') +
      (attacks ? '<div class="mob-section"><h4>' + icon('swords') + '攻击</h4>' + attacks + '</div>' : '') +
      (mob.spells.length ? '<div class="mob-section"><h4>' + icon('sparkles') + '法术</h4><ul class="rule-list">' + mob.spells.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ul></div>' : '') +
      (trimSlash(mob.otherActions) ? '<div class="mob-section"><h4>' + icon('scroll') + '其他动作</h4><div class="mob-rule">' + esc(mob.otherActions) + '</div></div>' : '') +
      (trimSlash(mob.specialRules) ? '<div class="mob-section"><h4>' + icon('star') + '特殊规则</h4><div class="mob-rule">' + esc(mob.specialRules) + '</div></div>' : '');
    var warnHTML = warnings.length
      ? '<div class="alert alert-warn design-warnings"><div><b>与同级样本不同：</b><ul>' + warnings.map(function (w) { return '<li>' + esc(w) + '</li>'; }).join('') + '</ul></div></div>'
      : '<div class="design-ok">' + icon('check') + ' 与 Lv.' + (ref ? ref.refLevel : mob.level) + ' 样本范围一致（参考范围是粗略护栏，不是平衡评分）。</div>';
    var refHTML = '';
    if (ref) {
      refHTML = '<div class="design-ref"><div class="design-ref-head">同级参考 · Lv.' + ref.refLevel + '（' + ref.count + ' 只样本）</div>' +
        '<div class="design-ref-grid">' +
          '<span>生命 ' + rangeText(ref.hp) + '</span>' +
          '<span>精神 ' + rangeText(ref.mp) + '</span>' +
          '<span>先攻 ' + rangeText(ref.init) + '</span>' +
          '<span>物防 ' + rangeText(ref.def) + '</span>' +
          '<span>魔防 ' + rangeText(ref.mdef) + '</span>' +
          '<span>属性骰总和 ' + ref.attrSum + '</span>' +
          '<span>命中 ' + rangeText(ref.hit) + '</span>' +
          '<span>HR ' + rangeText(ref.hr) + '</span>' +
          '<span>攻击数 ' + rangeText(ref.attackCount) + '</span>' +
        '</div>' +
        '<div class="card-note">样本：' + esc(ref.examples.join('、')) + (ref.count > ref.examples.length ? ' 等' : '') + '。范围只来自规则书样本；超出也不禁止，只是值得再看一眼。</div>' +
      '</div>';
    }
    var joinBtn = ui.design.editingMobId
      ? '<div class="design-preview-actions"><button class="btn btn-primary btn-sm" type="button" data-action="mob-to-setup" data-mob-id="' + esc(ui.design.editingMobId) + '">' + icon('plus') + '加入冲突准备</button><span class="card-note">使用已保存的版本</span></div>'
      : '';
    return '<section class="card design-preview-card">' + body + joinBtn + warnHTML + refHTML + '</section>';
  }

  function designSavedMobsHTML() {
    var list = customMobs();
    var head = '<div class="card-head"><div><div class="card-kicker">SAVED</div><h2>已保存的自制魔物 <span class="muted">' + list.length + '</span></h2>' +
      '<div class="card-note">保存在这个浏览器的本地存档里；「资料库」和「冲突指挥 → 冲突准备」都能用到它们。</div></div></div>';
    if (!list.length) {
      return '<section class="card design-saved-card">' + head + '<div class="soft-empty">' + icon('sparkles') +
        '<span>还没有自制魔物。写好一张卡并点「保存魔物」，它会出现在这里。</span></div></section>';
    }
    return '<section class="card design-saved-card">' + head + '<div class="design-saved-list">' + list.map(function (m) {
      var active = ui.design.editingMobId === m.id;
      return '<div class="design-saved-item' + (active ? ' active' : '') + '">' +
        '<button class="design-saved-open" type="button" data-action="design-mob-edit" data-id="' + esc(m.id) + '">' +
          '<span class="design-saved-name">' + esc(m.name) + '</span>' +
          '<span class="design-saved-meta">Lv.' + m.level + ' · ' + esc(m.species) + (active ? ' · 正在编辑' : '') + '</span>' +
        '</button>' +
        '<div class="clock-actions">' +
          '<button class="btn-icon" type="button" data-action="open-mob" data-mob-id="' + esc(m.id) + '" aria-label="打开魔物卡" title="打开魔物卡">' + icon('book') + '</button>' +
          '<button class="btn-icon" type="button" data-action="design-mob-copy" data-id="' + esc(m.id) + '" aria-label="复制为草稿" title="复制为草稿">' + icon('copy') + '</button>' +
          '<button class="btn-icon danger" type="button" data-action="design-mob-delete" data-id="' + esc(m.id) + '" aria-label="删除" title="删除">' + icon('trash') + '</button>' +
        '</div>' +
      '</div>';
    }).join('') + '</div></section>';
  }

  function designNpcColumnHTML() {
    var camp = activeCampaign();
    var d = ui.design.npc;
    var speciesOptions = [['', '（不设置）']].concat(FU.NPC_SPECIES.map(function (s) { return [s, s]; }));
    var archOptions = [['', '随机（不指定）']].concat(FU.NPC_ARCHETYPES.map(function (a) { return [a.id, a.name]; }));
    var editing = !!ui.design.editingNpcId;
    var designFields = FU.NPC_DESIGN_FIELDS.map(function (f) {
      var key = f[0];
      if (key === 'species') {
        return designField('npc', f[1], key, designCtrl('npc', 'select', key, d.species || '', { options: speciesOptions, ev: 'change' }));
      }
      var long = !!DESIGN_NPC_LONG[key];
      var control = designCtrl('npc', long ? 'textarea' : 'input', key, d[key] || '', {
        rows: 2,
        maxlength: 240,
        placeholder: DESIGN_NPC_PLACEHOLDERS[key] || ''
      });
      return designField('npc', f[1], key, control, { span: long ? 2 : 0 });
    }).join('');
    var form = '<section class="card design-form-card">' +
      '<div class="card-head"><div><div class="card-kicker">NPC</div><h2>' + (editing ? '编辑 NPC' : '设计一位 NPC') + '</h2>' +
        '<div class="card-note">NPC 保存在当前战役里，和战役桌的 NPC 卡片是同一份数据；写好的细节可以直接带进下一场团。</div></div>' +
        '<div class="btn-group"><button class="btn btn-ghost btn-sm" type="button" data-action="design-npc-roll">' + icon('rotate') + '随机灵感</button></div>' +
      '</div>' +
      '<div class="form-grid">' +
        designField('npc', '姓名', 'name', designCtrl('npc', 'input', 'name', d.name || '', { placeholder: '例如：玛尔塔婆婆', maxlength: 30 })) +
        designField('npc', '身份', 'role', designCtrl('npc', 'input', 'role', d.role || '', { placeholder: '例如：星落村的草药师', maxlength: 40 })) +
        designField('npc', '原型（用于随机灵感）', 'archetype', designCtrl('npc', 'select', 'archetype', d.archetype || '', { options: archOptions, ev: 'change' }), { span: 2, hint: '只影响草稿的倾向，不会写进卡里' }) +
      '</div>' +
      '<div class="design-section-title">人物细节 <small class="muted">全部可选</small></div>' +
      '<div class="form-grid">' + designFields + '</div>' +
      designField('npc', 'GM 备注', 'note', designCtrl('npc', 'textarea', 'note', d.note || '', { rows: 3, placeholder: '一句能帮你在桌边立刻想起他的话。', maxlength: 600 })) +
      '<div class="design-form-actions">' +
        (camp
          ? '<button class="btn btn-primary" type="button" data-action="design-npc-save">' + icon('check') + (editing ? '保存修改' : '保存到战役') + '</button>'
          : '<button class="btn btn-primary" type="button" data-action="navigate" data-page="campaign">' + icon('map') + '先去创建战役</button>') +
        '<button class="btn btn-ghost" type="button" data-action="design-npc-new">' + icon('plus') + '新建草稿</button>' +
        (editing ? '<button class="btn btn-ghost" type="button" data-action="design-npc-clear-edit">' + icon('x') + '退出编辑</button>' : '') +
      '</div>' +
    '</section>';
    var preview = '<div id="design-npc-preview">' + npcPreviewHTML() + '</div>';
    var saved = designSavedNpcsHTML();
    return '<div class="design-main">' + form + saved + '</div><div class="design-side">' + preview + '</div>';
  }

  function designMobColumnHTML() {
    return '<div class="design-main">' + mobFormHTML() + designSavedMobsHTML() + '</div>' +
      '<div class="design-side"><div id="design-mob-preview">' + mobPreviewHTML() + '</div></div>';
  }

  var QUIRK_PLACEHOLDERS = {
    name: '例如：被雨淋湿的骑士',
    concept: '你是什么人、什么东西？从哪来、为什么在这里？',
    questions: '每行一个，例如：\n你为何离开家乡？\n你最不想让谁知道这件事？',
    mechanic: '规则上到底能给什么？例如：每场游戏限一次，你可以……',
    cost: '例如：每场游戏限一次；GM 可给你 1 点物语点让它惹麻烦。',
    ending: '例如：当……时，你可以失去这项奇能，换一个英雄技能。'
  };
  var QUIRK_LONG_FIELDS = { questions: 1, mechanic: 1, concept: 1 };

  function quirkGuideHTML() {
    var s = FU.quirkSampleStats();
    var qd = FU.quirkPanelDist();
    return '<section class="card design-form-card quirk-handbook-card">' +
      '<div class="card-head"><div><div class="card-kicker">QUIRK HANDBOOK</div><h2>奇能设计手册</h2>' +
      '<div class="card-note">奇能（Quirk，资料里也译作「金手指」「怪癖」「特殊身份」）是《最终物语》的可选高级规则：它给角色一项写进人设的叙事能力，同时给 GM 一个能用物语点制造麻烦的抓手。</div></div>' +
      '<div class="btn-group"><button class="btn btn-ghost btn-sm" type="button" data-action="design-quirk-browse">' + icon('book') + '看 46 条官方样本</button></div></div>' +
      '<div class="quirk-guide">' +
        '<div class="design-section-title">1. 它是什么</div>' +
        '<p>三本风格扩展开篇把它叫「金手指 Quirk」，并说它应该被视为玩家角色人设塑造和剧情发展的「血与骨」与「催化剂」——写进身份、关系与命运的一项能力或负担，而不是单纯堆数值的外挂。</p>' +
        '<ul>' +
          '<li>每位玩家角色限定一种；</li>' +
          '<li>推荐开局时每人一个，同一个团队里的两个角色不应拥有同样的奇能；</li>' +
          '<li>拥有奇能的队伍可以挑战更有难度的冲突与难题；</li>' +
          '<li>因剧情发展或人物弧光需要，可以和团队讨论失去旧奇能、换上新奇能；</li>' +
          '<li>玩家可以自由选择不拿奇能；GM 量力而行。</li>' +
        '</ul>' +
        '<div class="design-section-title">2. 官方边界</div>' +
        '<p><b>该用来：</b>为故事提供趣味，让角色面临独特困境，提供额外做出决定的因素和动机。</p>' +
        '<p><b>别用来：</b>让角色比团队其他人更强、霸占叙事聚光灯、把让其他玩家不适的敏感话题带进游戏。</p>' +
        '<p>很多样本把代价写成一个 GM 抓手：「每场游戏限一次，GM 可以给你 1 点物语点，让这项奇能带来麻烦」。起草时记得留这个口子。</p>' +
        '<div class="design-section-title">3. 46 条官方样本的结构</div>' +
        '<p>样本平均约 ' + s.avgQuestions + ' 个引导问题（' + s.withQuestions + '/' + s.count + ' 条有）；' + s.options + ' 条含选择项，' + s.storyPoints + ' 条提到物语点，' + s.resist + ' 条涉及抗性/弱点，' + s.spells + ' 条给法术或仪式，' + s.items + ' 条涉及物品/装备/载具，' + s.frequency + ' 条写明了使用频率，' + s.lose + ' 条写了失去奇能的可能，' + s.heroSkills + ' 条提到换英雄技能，' + s.team + ' 条要求与团队或其他玩家互动。</p>' +
        '<p>样本正文最短 172、平均 409、最长 804 字。写清规则比写得长更重要。</p>' +
        '<div class="design-section-title">4. 起草的六格模板</div>' +
        '<ol>' +
          '<li><b>名称：</b>一个能让人联想到画面或反差的短名，如「堕落天使」「受缚之心」。</li>' +
          '<li><b>概念与身份：</b>你是什么人、什么东西？从哪来、为什么在这里？把身份与它带来的处境一起写出来。</li>' +
          '<li><b>引导问题：</b>2–5 个可直接抛给玩家的问题，问来历、现在、关系与代价，而不是确认规则。</li>' +
          '<li><b>核心机制：</b>规则上到底能给什么？常见写法：选择一项、持续加值、抗性与弱点、法术/仪式、与一名队友绑定的关系、会推进的计数器。</li>' +
          '<li><b>代价与限制：</b>频率（每场/每章节限一次、每场景限一次……）、要付出什么、会得罪谁，以及「GM 花 1 点物语点让它惹麻烦」。</li>' +
          '<li><b>终局与成长：</b>什么条件会失去它、能否换成英雄技能、会换来什么成长或新麻烦；也可以留白让 GM 与玩家共创。</li>' +
        '</ol>' +
        '<div class="design-section-title">5. 强度基准（来自 46 条样本的粗略护栏）</div>' +
        '<ul>' +
          '<li>带 “+N” 写法的数值加值：官方样本里最高是 <b>+4</b>（只有 1 条），其余为 +1~+3；</li>' +
          '<li>多数是「选择一项」而不是全部给；</li>' +
          '<li>较大的永久数值（如最大精神值 +10）常伴随代价、诅咒或终局条件；</li>' +
          '<li>限制越少、加值越高，就越需要代价；拿不准时先写低一档，再和团队一起调。</li>' +
        '</ul>' +
        '<div class="design-section-title">6. 自检清单</div>' +
        '<ul>' +
          '<li>把它念给一个没看过草稿的人，他能说出这个角色大概想演什么吗？</li>' +
          '<li>问题和机制是否落在同一个人设上，而不是各写各的？</li>' +
          '<li>每次使用时，玩家和 GM 各多了什么选择？</li>' +
          '<li>它会不会抢走队友的高光，或让另一个角色的戏没处放？</li>' +
          '<li>它有没有把不舒服的话题硬塞进游戏？</li>' +
          '<li>失去它的那一刻，故事会往哪走？</li>' +
        '</ul>' +
        '<div class="design-section-title">7. 面板参考分怎么算</div>' +
        '<p>资料库的 46 条样本用同一把尺子打过一遍：中位 <b>' + qd.p50 + '</b>，P25–P75 为 ' + qd.p25 + '–' + qd.p75 + '，P90 为 ' + qd.p90 + '，最高 ' + qd.max + '。你的草稿右侧会实时显示净分（收益 − 代价）与四类得分。</p>' +
        '<ul>' +
          '<li><b>数值：</b>所有「+N」合计每点 0.8（计入上限 +12）；额外伤害每点 0.7；最大生命/精神值每点 0.5；999 点伤害 +12；忽略消耗 +3；重掷 +1.5；获得物语点每点 0.3。</li>' +
          '<li><b>防护：</b>免疫每个 +2（最多 3 个）；抵抗/吸收每个 +1.5（最多 3 个）；飞行 +2.5；无视抗性 +2；变身/形态 +3。</li>' +
          '<li><b>功能：</b>法术、仪式 +2.5 起；物品、载具、神器 +2.5 起（按价格最多 +2）；向 GM 提问 +2.5；羁绊 +1.5；伪装 +2.5；眷属伙伴 +4。</li>' +
          '<li><b>终局：</b>英雄技能 +4；全恢复 +3；羁绊强度 +1 +2；解除异常 +1。</li>' +
          '<li><b>代价</b>（从收益里扣）：限次 −1.5/次；每场结束结算 −1；GM 可令你获得物语点 −1.2；弱点 −2；主题限制 −2；主题锁定 −1.5；无法装备 −1.5；角色退场 −4；失去奇能 −2；牺牲/放弃抵抗风险 −1.5。</li>' +
          '<li><b>多选项折扣：</b>「选择一项」「从以下选项」之类只拿一个，按总收益 ×0.9 计。</li>' +
        '</ul>' +
        '<p>怎么读：落在 <b>P25–P75</b> 就是官方中段；到 <b>P75 以上</b> 偏强；到 <b>P90 以上</b> 属于官方里也很离谱的一档，团队都同意才用，并确认代价写得实在；到 <b>P25 以下</b> 偏保守，不算错。</p>' +
        '<p class="card-note">这套权重是本工具从 46 条样本的写法里归纳出来的非官方量表；它只数「文本里写得出来的机制」，读不出的特殊效果（例如与队友绑定的剧情、需要 GM 配合的开关）可能被低估。用右侧「检出词条」核对你的机制有没有被数到，最后仍由团队同意与 GM 定夺。</p>' +
        '<p class="card-note">统计来自本工具「资料库 → 技能与奇能」的 46 条样本，本手册不修改官方数据。三本扩展开篇写明：只有团队其他成员同意时才应使用自创金手指；最终平衡由你的桌子和 GM 决定。</p>' +
      '</div>' +
    '</section>';
  }

  function quirkDraftFormHTML() {
    var d = ui.design.quirk;
    var fields = FU.QUIRK_DESIGN_FIELDS.map(function (f) {
      var key = f[0];
      var long = !!QUIRK_LONG_FIELDS[key];
      var control = key === 'name'
        ? designCtrl('quirk', 'input', key, d[key] || '', { placeholder: QUIRK_PLACEHOLDERS[key], maxlength: f[2] })
        : designCtrl('quirk', 'textarea', key, d[key] || '', {
            rows: key === 'questions' || key === 'mechanic' ? 4 : 2,
            placeholder: QUIRK_PLACEHOLDERS[key] || '',
            maxlength: f[2]
          });
      return designField('quirk', f[1], key, control, { span: long ? 2 : 0, hint: key === 'questions' ? '每行一个，2–5 个' : '' });
    }).join('');
    var editing = !!ui.design.editingQuirkId;
    return '<section class="card design-form-card">' +
      '<div class="card-head"><div><div class="card-kicker">QUIRK DRAFT</div><h2>起草自己的奇能' + (editing ? ' <span class="muted small">正在编辑已保存条目</span>' : '') + '</h2>' +
      '<div class="card-note">这不是官方奇能条目。「保存为自创奇能」会写进这个浏览器的本地存档，之后能在英雄编辑器里勾选、出现在角色卡上；不保存的话只留在这个页面。也可以只复制文本，贴进战役笔记或发给团队过目。</div></div>' +
      '<div class="btn-group"><button class="btn btn-ghost btn-sm" type="button" data-action="design-quirk-new">' + icon('rotate') + '清空重写</button></div></div>' +
      '<div class="form-grid">' + fields + '</div>' +
      '<div class="design-form-actions">' +
        '<button class="btn btn-primary" type="button" data-action="design-quirk-save">' + icon('check') + (editing ? '更新自创奇能' : '保存为自创奇能') + '</button>' +
        '<button class="btn btn-ghost" type="button" data-action="design-quirk-copy">' + icon('copy') + '复制奇能文本</button>' +
      '</div>' +
    '</section>';
  }

  function quirkPanelHTML(draft) {
    var dist = FU.quirkPanelDist();
    var hasContent = !!(draft.concept || draft.questions || draft.mechanic || draft.cost || draft.ending);
    if (!hasContent) {
      return '<div class="quirk-panel-sec"><h4>强度参考分</h4>' +
        '<div class="card-note">写下概念、机制与代价后，这里会用同一把尺子算出参考分（官方 46 条样本中位 ' + dist.p50 + '，P25–P75 为 ' + dist.p25 + '–' + dist.p75 + '）。</div></div>';
    }
    var p = FU.quirkPanelForDraft(draft);
    var v = FU.quirkPanelVerdict(p.net);
    var dims = [['numeric', '数值'], ['defense', '防护'], ['utility', '功能'], ['ending', '终局']];
    var maxDim = 1;
    dims.forEach(function (d) { maxDim = Math.max(maxDim, p.dims[d[0]]); });
    var bars = dims.map(function (d) {
      var val = p.dims[d[0]];
      var w = Math.max(0, Math.min(100, Math.round(val / maxDim * 100)));
      return '<div class="qp-dim"><span class="qp-dim-label">' + d[1] + '</span>' +
        '<span class="qp-dim-track"><span class="qp-dim-fill" style="width:' + w + '%"></span></span>' +
        '<span class="qp-dim-val">' + val + '</span></div>';
    }).join('');
    var hits = p.hits.length
      ? '<details class="qp-hits"><summary>检出词条（' + p.hits.length + '）</summary><ul>' + p.hits.map(function (h) {
          var sign = h.pts > 0 ? '+' : '';
          return '<li class="qp-hit-' + (h.pts > 0 ? 'plus' : 'minus') + '"><span>' + esc(h.label) + '</span><b>' + sign + h.pts + '</b></li>';
        }).join('') + '</ul></details>'
      : '<div class="card-note">还没检出可计分的机制词条；试着写出「每场限一次」「+2 精准」「法术」「弱点」这类具体写法。</div>';
    return '<div class="quirk-panel-sec">' +
      '<div class="qp-head"><h4>强度参考分</h4><span class="qp-tag">本工具自创量表 · 非官方</span></div>' +
      '<div class="qp-score"><div class="qp-net">' + p.net + '</div>' +
        '<div class="qp-score-meta"><div class="qp-verdict qp-' + v.band + '">' + esc(v.label) + '</div>' +
        '<div class="qp-sub">收益 ' + p.benefit + ' − 代价 ' + p.cost + ' · 官方中位 ' + dist.p50 + '（P25–P75：' + dist.p25 + '–' + dist.p75 + '）</div></div></div>' +
      '<div class="qp-dims">' + bars + '</div>' +
      hits +
      '<div class="card-note qp-note">' + esc(v.note) + ' 同一把尺子，最后由团队同意与 GM 定夺。</div>' +
    '</div>';
  }

  function quirkPreviewHTML() {
    var draft = FU.normalizeQuirkDraft(ui.design.quirk);
    var qs = FU.quirkDraftQuestions(draft.questions);
    var warnings = FU.quirkDraftWarnings(draft);
    var panelHTML = quirkPanelHTML(draft);
    function sec(label, text) {
      return text ? '<div class="quirk-preview-sec"><h4>' + esc(label) + '</h4><div class="entry-desc">' + esc(text) + '</div></div>' : '';
    }
    var warnHTML = warnings.length
      ? '<div class="alert alert-warn design-warnings"><div><b>还可以再补一补：</b><ul>' + warnings.map(function (w) { return '<li>' + esc(w) + '</li>'; }).join('') + '</ul></div></div>'
      : '<div class="design-ok">' + icon('check') + ' 六格都写了；再按左侧手册自检一遍，就可以复制给团队过目。</div>';
    return '<section class="card design-preview-card">' +
      '<div class="card-kicker">QUIRK PREVIEW</div>' +
      '<div class="design-preview-head"><h2 class="design-preview-name">' + esc(draft.name || '未命名奇能') + '</h2></div>' +
      (draft.concept ? '<div class="entry-desc quirk-concept">' + esc(draft.concept) + '</div>' : '') +
      (qs.length ? '<div class="quirk-preview-sec"><h4>引导问题</h4><ol class="quirk-questions">' + qs.map(function (q) { return '<li>' + esc(q) + '</li>'; }).join('') + '</ol></div>' : '') +
      sec('核心机制', draft.mechanic) + sec('代价与限制', draft.cost) + sec('终局与成长', draft.ending) +
      warnHTML + panelHTML +
      '<div class="card-note design-preview-hint">点「保存为自创奇能」会写进本地存档，可在英雄编辑器与角色卡使用；也可以只复制文本。量表的算法说明在左侧手册第 7 节。</div>' +
    '</section>';
  }

  function designSavedQuirksHTML() {
    var list = customQuirks();
    var hero = currentHero();
    var head = '<div class="card-head"><div><div class="card-kicker">SAVED</div><h2>已保存的自创奇能 <span class="muted">' + list.length + '</span></h2>' +
      '<div class="card-note">保存在这个浏览器的本地存档里。英雄编辑器的「奇能」页签能勾选它们；角色卡上会显示你写下的原文。</div></div></div>';
    if (!list.length) {
      return '<section class="card design-saved-card">' + head + '<div class="soft-empty">' + icon('sparkles') +
        '<span>还没有保存过自创奇能。写完草稿后点「保存为自创奇能」，它会出现在这里。</span></div></section>';
    }
    return '<section class="card design-saved-card">' + head + '<div class="design-saved-list">' + list.map(function (q) {
      var active = ui.design.editingQuirkId === q.id;
      var qs = FU.quirkDraftQuestions(q.questions);
      return '<div class="design-saved-item' + (active ? ' active' : '') + '">' +
        '<button class="design-saved-open" type="button" data-action="design-quirk-edit" data-id="' + esc(q.id) + '">' +
          '<span class="design-saved-name">' + esc(q.name) + '</span>' +
          '<span class="design-saved-meta">自创 · ' + qs.length + ' 个引导问题' + (active ? ' · 正在编辑' : '') + '</span>' +
        '</button>' +
        '<div class="clock-actions">' +
          '<button class="btn-icon" type="button" data-action="design-quirk-to-hero" data-id="' + esc(q.id) + '" aria-label="加入角色卡" title="' + (hero ? '加入当前角色卡：' + esc(hero.name) : '加入角色卡') + '">' + icon('star') + '</button>' +
          '<button class="btn-icon" type="button" data-action="design-quirk-duplicate" data-id="' + esc(q.id) + '" aria-label="复制为草稿" title="复制为草稿">' + icon('copy') + '</button>' +
          '<button class="btn-icon danger" type="button" data-action="design-quirk-delete" data-id="' + esc(q.id) + '" aria-label="删除" title="删除">' + icon('trash') + '</button>' +
        '</div>' +
      '</div>';
    }).join('') + '</div></section>';
  }

  function designQuirkColumnHTML() {
    var preview = '<div id="design-quirk-preview">' + quirkPreviewHTML() + '</div>';
    return '<div class="design-main">' + quirkGuideHTML() + quirkDraftFormHTML() + designSavedQuirksHTML() + '</div>' +
      '<div class="design-side">' + preview + '</div>';
  }

  function npcPreviewHTML() {
    var draft = ui.design.npc;
    var design = FU.normalizeNpcDesign(draft) || {};
    var rows = FU.NPC_DESIGN_FIELDS.filter(function (f) { return design[f[0]]; });
    return '<section class="card design-preview-card">' +
      '<div class="card-kicker">NPC PREVIEW</div>' +
      '<div class="design-preview-head"><h2 class="design-preview-name">' + esc(trimSlash(draft.name) || '未命名 NPC') + '</h2></div>' +
      (trimSlash(draft.role) ? '<div class="npc-role">' + esc(trimSlash(draft.role)) + '</div>' : '') +
      (rows.length ? '<div class="npc-design">' + rows.map(function (f) {
        return '<div class="npc-design-row' + (f[1] === '秘密' ? ' secret' : '') + '"><span class="npc-design-label">' + esc(f[1]) + '</span><span class="npc-design-value">' + esc(design[f[0]]) + '</span></div>';
      }).join('') + '</div>' : '<div class="card-note">还没有人物细节。可以先点「随机灵感」生成一份草稿，再按你的战役改。</div>') +
      (trimSlash(draft.note) ? '<div class="npc-note design-preview-note">' + esc(trimSlash(draft.note)) + '</div>' : '') +
      '<div class="card-note design-preview-hint">NPC 设计与备注保存在当前战役的 NPC 条目里；玩家桌只会看到姓名与身份。</div>' +
    '</section>';
  }

  function designSavedNpcsHTML() {
    var camp = activeCampaign();
    if (!camp) {
      return '<section class="card design-saved-card"><div class="card-head"><div><div class="card-kicker">CAMPAIGN</div><h2>战役 NPC</h2></div></div>' +
        '<div class="soft-empty">' + icon('map') + '<span>NPC 设计会保存在当前战役里。先到「GM 战役桌」创建一场战役，再回来写人物。</span>' +
        '<button class="btn btn-ghost btn-sm mt-8" type="button" data-action="navigate" data-page="campaign">' + icon('map') + '去战役桌</button></div></section>';
    }
    var list = camp.npcs || [];
    var head = '<div class="card-head"><div><div class="card-kicker">CAMPAIGN</div><h2>战役 NPC <span class="muted">' + list.length + '</span></h2>' +
      '<div class="card-note">和 GM 战役桌的 NPC 列表是同一份；在任意一处编辑，另一处同步更新。</div></div>' +
      campaignAddButton('npc', '添加 NPC') + '</div>';
    if (!list.length) {
      return '<section class="card design-saved-card">' + head + '<div class="soft-empty">' + icon('users') +
        '<span>这场战役还没有 NPC。写下第一位，之后再回来继续给他添细节。</span></div></section>';
    }
    return '<section class="card design-saved-card">' + head + '<div class="design-saved-list">' + list.map(function (npc) {
      var active = ui.design.editingNpcId === npc.id;
      var designCount = FU.npcDesignSummary(npc.design).length;
      return '<div class="design-saved-item' + (active ? ' active' : '') + '">' +
        '<button class="design-saved-open" type="button" data-action="design-npc-edit" data-id="' + esc(npc.id) + '">' +
          '<span class="design-saved-name">' + esc(npc.name) + '</span>' +
          '<span class="design-saved-meta">' + (npc.role ? esc(npc.role) + ' · ' : '') + (designCount ? designCount + ' 项细节' : '尚无设计细节') + (active ? ' · 正在编辑' : '') + '</span>' +
        '</button>' +
        '<div class="clock-actions">' +
          '<button class="btn-icon" type="button" data-action="campaign-item-edit" data-kind="npc" data-id="' + esc(npc.id) + '" aria-label="在战役桌弹窗里编辑" title="完整编辑">' + icon('edit') + '</button>' +
          '<button class="btn-icon danger" type="button" data-action="design-npc-delete" data-id="' + esc(npc.id) + '" aria-label="删除" title="删除">' + icon('trash') + '</button>' +
        '</div>' +
      '</div>';
    }).join('') + '</div></section>';
  }

  function npcDesignCardHTML(npc) {
    var rows = FU.npcDesignSummary(npc && npc.design);
    if (!rows.length) return '';
    var shown = rows.slice(0, 4);
    return '<div class="npc-design">' + shown.map(function (r) {
      return '<div class="npc-design-row' + (r.label === '秘密' ? ' secret' : '') + '"><span class="npc-design-label">' + esc(r.label) + '</span><span class="npc-design-value">' + esc(r.value) + '</span></div>';
    }).join('') +
      (rows.length > shown.length ? '<div class="npc-design-more">还有 ' + (rows.length - shown.length) + ' 项细节，在「设计工坊」或编辑里查看。</div>' : '') + '</div>';
  }

  function renderDesignPage() {
    ensureDesignState();
    var d = ui.design;
    var isNpc = d.tab === 'npc';
    var isQuirk = d.tab === 'quirk';
    var tabs = '<div class="tabs design-tabs" role="tablist">' +
      '<button class="tab' + (!isNpc && !isQuirk ? ' active' : '') + '" type="button" role="tab" aria-selected="' + (!isNpc && !isQuirk ? 'true' : 'false') + '" data-action="design-tab" data-tab="mob">' + icon('swords') + '魔物<span class="tab-count">' + (D.bestiary.length + customMobs().length) + '</span></button>' +
      '<button class="tab' + (isNpc ? ' active' : '') + '" type="button" role="tab" aria-selected="' + (isNpc ? 'true' : 'false') + '" data-action="design-tab" data-tab="npc">' + icon('users') + 'NPC<span class="tab-count">' + (activeCampaign() ? activeCampaign().npcs.length : 0) + '</span></button>' +
      '<button class="tab' + (isQuirk ? ' active' : '') + '" type="button" role="tab" aria-selected="' + (isQuirk ? 'true' : 'false') + '" data-action="design-tab" data-tab="quirk">' + icon('sparkles') + '奇能<span class="tab-count">' + (FU.quirkList.length + customQuirks().length) + '</span></button>' +
    '</div>';
    var head = pageHead('DESIGN WORKSHOP', '设计工坊',
      '给自制魔物、NPC 和奇能打一张能直接用的草稿：魔物与 NPC 先照规则书同级样本起个底；奇能按官方 46 条的结构与护栏，写出你自己的版本。随机灵感只是起点，所有数字和描述都能改。', '');
    return head + tabs + '<div class="design-grid">' + (isQuirk ? designQuirkColumnHTML() : (isNpc ? designNpcColumnHTML() : designMobColumnHTML())) + '</div>';
  }

  function refreshDesignPreview() {
    var mp = $('#design-mob-preview');
    if (mp) mp.innerHTML = mobPreviewHTML();
    var np = $('#design-npc-preview');
    if (np) np.innerHTML = npcPreviewHTML();
    var qp = $('#design-quirk-preview');
    if (qp) qp.innerHTML = quirkPreviewHTML();
  }

  function designCheckboxValue(el) { return !!el.checked; }

  function updateDesignMobField(el) {
    ensureDesignState();
    var draft = ui.design.mob;
    var key = el.dataset.field || '';
    var value = el.type === 'checkbox' ? !!el.checked : el.value;
    if (key.indexOf('attack-') === 0) {
      var m = /^attack-(\d+)-(.+)$/.exec(key);
      if (!m) return;
      var atk = draft.attacks[Number(m[1])];
      if (!atk) return;
      var prop = m[2];
      if (prop === 'attr0' || prop === 'attr1') {
        if (!Array.isArray(atk.attrs)) atk.attrs = ['DEX', 'MIG'];
        atk.attrs[prop === 'attr0' ? 0 : 1] = value;
      } else if (prop === 'hitBonus' || prop === 'hrBonus') {
        atk[prop] = value === '' ? 0 : (parseInt(value, 10) || 0);
      } else if (prop === 'noDamage') {
        atk.noDamage = !!value;
      } else if (prop === 'name' || prop === 'description' || prop === 'damageType') {
        atk[prop] = value;
      }
    } else if (key === 'level') {
      draft.level = parseInt(value, 10) || 5;
    } else if (key === 'dex' || key === 'ins' || key === 'mig' || key === 'wlp') {
      draft[key] = parseInt(value, 10) || 8;
    } else if (key === 'hp' || key === 'mp' || key === 'init' || key === 'def' || key === 'mdef') {
      draft[key] = value === '' ? 0 : (parseInt(value, 10) || 0);
    } else {
      draft[key] = value;
    }
    refreshDesignPreview();
  }

  function updateDesignNpcField(el) {
    ensureDesignState();
    ui.design.npc[el.dataset.field || ''] = el.type === 'checkbox' ? !!el.checked : el.value;
    refreshDesignPreview();
  }

  function updateDesignQuirkField(el) {
    ensureDesignState();
    ui.design.quirk[el.dataset.field || ''] = el.value;
    refreshDesignPreview();
  }

  onInput('design-mob-field', updateDesignMobField);
  onChange('design-mob-field', updateDesignMobField);
  onInput('design-npc-field', updateDesignNpcField);
  onChange('design-npc-field', updateDesignNpcField);
  onInput('design-quirk-field', updateDesignQuirkField);
  onChange('design-quirk-field', updateDesignQuirkField);

  onAction('design-tab', function (el) {
    ensureDesignState();
    ui.design.tab = el.dataset.tab === 'npc' ? 'npc' : (el.dataset.tab === 'quirk' ? 'quirk' : 'mob');
    renderPage();
  });

  function designMobDraftDirty() {
    var d = ui.design.mob || {};
    return !!(ui.design.editingMobId || trimSlash(d.name) || trimSlash(d.description));
  }

  function designNpcDraftDirty() {
    var d = ui.design.npc || {};
    if (ui.design.editingNpcId) return true;
    var any = trimSlash(d.name) || trimSlash(d.role) || trimSlash(d.note);
    if (any) return true;
    return FU.NPC_DESIGN_FIELDS.some(function (f) { return trimSlash(d[f[0]]); });
  }

  onAction('design-mob-roll', function () {
    ensureDesignState();
    var cur = ui.design.mob || {};
    var apply = function () {
      ui.design.mob = FU.rollMobDraft({ level: cur.level, species: cur.species, archetype: cur.archetype || '' });
      ui.design.editingMobId = null;
      renderPage();
      toast('已生成一份同级草稿；它还没保存，改完再点「保存魔物」。', 'info');
    };
    if (designMobDraftDirty()) {
      openConfirm({
        icon: 'rotate',
        title: '用随机灵感替换当前草稿？',
        text: '草稿里没保存的修改会被替换。已经保存的自制魔物不受影响。',
        confirmLabel: '替换草稿',
        cancelLabel: '保留当前',
        onConfirm: apply
      });
      return;
    }
    apply();
  });

  onAction('design-mob-new', function () {
    ensureDesignState();
    var reset = function () {
      ui.design.mob = FU.blankMobDraft();
      ui.design.editingMobId = null;
      renderPage();
      toast('已准备好一份空白草稿。', 'info');
    };
    if (designMobDraftDirty()) {
      openConfirm({
        icon: 'edit',
        title: '新建魔物草稿？',
        text: '当前草稿里没保存的修改会丢失。已保存的自制魔物不受影响。',
        confirmLabel: '清空并新建',
        cancelLabel: '保留当前',
        onConfirm: reset
      });
      return;
    }
    reset();
  });

  onAction('design-mob-clear-edit', function () {
    ensureDesignState();
    ui.design.editingMobId = null;
    renderPage();
    toast('已退出编辑；现在保存会生成一只新的魔物。', 'info');
  });

  onAction('design-mob-add-attack', function () {
    ensureDesignState();
    if (ui.design.mob.attacks.length >= 6) {
      toast('攻击最多 6 项；先删掉一项再添加。', 'warn');
      return;
    }
    ui.design.mob.attacks.push(FU.blankMobAttack());
    renderPage();
  });

  onAction('design-mob-remove-attack', function (el) {
    ensureDesignState();
    var idx = Number(el.dataset.index);
    if (!isFinite(idx) || !ui.design.mob.attacks[idx]) return;
    ui.design.mob.attacks.splice(idx, 1);
    if (!ui.design.mob.attacks.length) ui.design.mob.attacks.push(FU.blankMobAttack());
    renderPage();
  });

  onAction('design-mob-save', function () {
    ensureDesignState();
    var draft = ui.design.mob;
    var name = trimSlash(draft.name);
    if (!name) {
      toast('先给魔物起个名字，再保存。', 'warn');
      return;
    }
    var mob = designDraftToMob(draft);
    mob.name = name.slice(0, 40);
    var list = state.customMobs;
    if (!Array.isArray(list)) list = state.customMobs = [];
    var editId = ui.design.editingMobId;
    var replaced = false;
    if (editId) {
      for (var i = 0; i < list.length; i++) {
        if (list[i].id === editId) {
          mob.id = editId;
          list[i] = mob;
          replaced = true;
          break;
        }
      }
    }
    if (!replaced) {
      var dup = list.filter(function (m) { return m.name === mob.name; })[0];
      if (dup) {
        toast('已经有一只同名魔物了；换个名字，或在下方列表里编辑它。', 'warn');
        return;
      }
      list.push(mob);
    }
    ui.design.editingMobId = mob.id;
    ui.design.mob = FU.mobDraftFromMob(mob);
    commit((replaced ? '魔物已更新：' : '魔物已保存：') + mob.name, 'success');
  });

  onAction('design-mob-edit', function (el) {
    var mob = mobById(el.dataset.id);
    if (!mob || !mob.custom) return;
    ensureDesignState();
    ui.design.tab = 'mob';
    ui.design.mob = FU.mobDraftFromMob(mob);
    ui.design.editingMobId = mob.id;
    renderPage();
    window.scrollTo(0, 0);
  });

  onAction('design-edit-mob', function (el) {
    var mob = mobById(el.dataset.id);
    if (!mob || !mob.custom) return;
    ensureDesignState();
    ui.design.tab = 'mob';
    ui.design.mob = FU.mobDraftFromMob(mob);
    ui.design.editingMobId = mob.id;
    gotoPage('design');
  });

  onAction('design-mob-copy', function (el) {
    var mob = mobById(el.dataset.id);
    if (!mob || !mob.custom) return;
    ensureDesignState();
    ui.design.tab = 'mob';
    ui.design.mob = FU.mobDraftFromMob(mob);
    ui.design.mob.name = (trimSlash(mob.name) + ' 副本').slice(0, 40);
    ui.design.editingMobId = null;
    renderPage();
    window.scrollTo(0, 0);
    toast('已复制成草稿；保存后会成为独立的一只魔物。', 'info');
  });

  onAction('design-mob-delete', function (el) {
    var id = el.dataset.id;
    var mob = customMobs().filter(function (m) { return m.id === id; })[0];
    if (!mob) return;
    openConfirm({
      icon: 'trash',
      danger: true,
      title: '删除自制魔物？',
      text: '「' + mob.name + '」会从资料库、冲突准备和存档里移除；已经开始的冲突不受影响。',
      confirmLabel: '删除',
      cancelLabel: '保留',
      onConfirm: function () {
        state.customMobs = customMobs().filter(function (m) { return m.id !== id; });
        if (ui.design && ui.design.editingMobId === id) ui.design.editingMobId = null;
        closeModal();
        commit('已删除自制魔物：' + mob.name, 'success');
      }
    });
  });

  onAction('design-npc-roll', function () {
    ensureDesignState();
    var apply = function () {
      ui.design.npc = FU.rollNpcDraft({});
      ui.design.editingNpcId = null;
      renderPage();
      toast('已生成一份 NPC 草稿；它还没保存，改完再点「保存到战役」。', 'info');
    };
    if (designNpcDraftDirty()) {
      openConfirm({
        icon: 'rotate',
        title: '用随机灵感替换当前草稿？',
        text: '草稿里没保存的修改会被替换。已经保存的 NPC 不受影响。',
        confirmLabel: '替换草稿',
        cancelLabel: '保留当前',
        onConfirm: apply
      });
      return;
    }
    apply();
  });

  onAction('design-npc-new', function () {
    ensureDesignState();
    var reset = function () {
      ui.design.npc = FU.blankNpcDraft();
      ui.design.editingNpcId = null;
      renderPage();
      toast('已准备好一份空白 NPC 草稿。', 'info');
    };
    if (designNpcDraftDirty()) {
      openConfirm({
        icon: 'edit',
        title: '新建 NPC 草稿？',
        text: '当前 NPC 草稿里没保存的修改会丢失。已保存的人物不受影响。',
        confirmLabel: '清空并新建',
        cancelLabel: '保留当前',
        onConfirm: reset
      });
      return;
    }
    reset();
  });

  onAction('design-npc-clear-edit', function () {
    ensureDesignState();
    ui.design.editingNpcId = null;
    renderPage();
    toast('已退出编辑；现在保存会新建一位 NPC。', 'info');
  });

  onAction('design-npc-save', function () {
    ensureDesignState();
    var draft = ui.design.npc;
    var name = trimSlash(draft.name);
    if (!name) {
      toast('先给 NPC 起个名字，再保存。', 'warn');
      return;
    }
    var camp = activeCampaign();
    if (!camp) {
      toast('请先到「GM 战役桌」创建一场战役；NPC 保存在战役里。', 'warn');
      return;
    }
    var design = FU.normalizeNpcDesign(draft);
    var role = trimSlash(draft.role);
    var note = trimSlash(draft.note);
    var npc = ui.design.editingNpcId ? findCampaignItem(camp, 'npc', ui.design.editingNpcId) : null;
    var replaced = false;
    if (npc) {
      npc.name = name;
      npc.role = role;
      npc.note = note;
      if (design) npc.design = design;
      else delete npc.design;
      replaced = true;
    } else {
      var dup = (camp.npcs || []).filter(function (n) { return n.name === name; })[0];
      if (dup) {
        toast('这场战役里已经有同名 NPC 了；换个名字，或在下方列表里编辑它。', 'warn');
        return;
      }
      npc = { id: FU.uid('npc'), name: name, role: role, note: note, visible: false };
      if (design) npc.design = design;
      camp.npcs.push(npc);
    }
    ui.design.editingNpcId = npc.id;
    ui.design.npc = npcDraftFromItem(npc);
    commit((replaced ? 'NPC 已更新：' : 'NPC 已保存：') + name, 'success');
  });

  function openDesignNpc(id) {
    var camp = activeCampaign();
    if (!camp) {
      toast('请先创建一场战役。', 'warn');
      return;
    }
    var npc = findCampaignItem(camp, 'npc', id);
    if (!npc) return;
    ensureDesignState();
    ui.design.tab = 'npc';
    ui.design.npc = npcDraftFromItem(npc);
    ui.design.editingNpcId = npc.id;
    gotoPage('design');
  }

  onAction('design-npc-edit', function (el) { openDesignNpc(el.dataset.id); });
  onAction('design-open-npc', function (el) { openDesignNpc(el.dataset.id); });

  onAction('design-npc-delete', function (el) {
    var camp = activeCampaign();
    if (!camp) return;
    var npc = findCampaignItem(camp, 'npc', el.dataset.id);
    if (!npc) return;
    openConfirm({
      icon: 'trash',
      danger: true,
      title: '删除 NPC？',
      text: '「' + npc.name + '」会从当前战役和设计工坊里移除。',
      confirmLabel: '删除',
      cancelLabel: '保留',
      onConfirm: function () {
        camp.npcs = (camp.npcs || []).filter(function (n) { return n.id !== npc.id; });
        if (ui.design && ui.design.editingNpcId === npc.id) ui.design.editingNpcId = null;
        closeModal();
        commit('已删除 NPC：' + npc.name, 'success');
      }
    });
  });

  function designQuirkDraftDirty() {
    var d = ui.design.quirk || {};
    return FU.QUIRK_DESIGN_FIELDS.some(function (f) { return trimSlash(d[f[0]]); });
  }

  onAction('design-quirk-copy', function () {
    ensureDesignState();
    var text = FU.quirkDraftText(ui.design.quirk);
    copyPlainText(text).then(function (ok) {
      if (ok) toast('已复制奇能文本（' + text.length + ' 字）。', 'success');
      else toast('复制失败：浏览器不允许访问剪贴板，可以手动选中右侧预览文字复制。', 'warn');
    });
  });

  onAction('design-quirk-new', function () {
    ensureDesignState();
    var reset = function () {
      ui.design.quirk = FU.blankQuirkDraft();
      ui.design.editingQuirkId = null;
      renderPage();
      toast('已准备好一份空白奇能草稿。', 'info');
    };
    if (designQuirkDraftDirty()) {
      openConfirm({
        icon: 'edit',
        title: '清空奇能草稿？',
        text: '当前草稿里写的内容会丢失。它没有写进存档，清空后无法找回。',
        confirmLabel: '清空重写',
        cancelLabel: '保留当前',
        onConfirm: reset
      });
      return;
    }
    reset();
  });

  onAction('design-quirk-browse', function () {
    ui.compendium.tab = 'skills';
    ui.compendium.search = '';
    ui.compendium.limit = 24;
    gotoPage('compendium');
  });

  onAction('design-quirk-save', function () {
    ensureDesignState();
    var draft = FU.normalizeQuirkDraft(ui.design.quirk);
    if (!draft.name) {
      toast('先给奇能起个名字，再保存。', 'warn');
      var nameEl = $('#design-quirk-name');
      if (nameEl) nameEl.focus();
      return;
    }
    if (!Array.isArray(state.customQuirks)) state.customQuirks = [];
    var list = state.customQuirks;
    var editId = ui.design.editingQuirkId;
    var existing = editId ? list.filter(function (q) { return q.id === editId; })[0] : null;
    var conflict = FU.quirkByName.has(draft.name) || list.some(function (q) { return q.id !== editId && q.name === draft.name; });
    if (conflict) {
      toast('已经有同名的奇能（官方或自创）；换个名字，或在下方列表里编辑它。', 'warn');
      return;
    }
    var saved = FU.normalizeCustomQuirk({
      id: existing ? existing.id : undefined,
      name: draft.name, concept: draft.concept, questions: draft.questions,
      mechanic: draft.mechanic, cost: draft.cost, ending: draft.ending
    });
    if (existing) {
      for (var i = 0; i < list.length; i++) if (list[i].id === editId) { list[i] = saved; break; }
      if (existing.name !== saved.name) {
        [state.heroes, state.heroLibrary].forEach(function (arr) {
          (Array.isArray(arr) ? arr : []).forEach(function (h) {
            if (!Array.isArray(h.quirks)) return;
            h.quirks = h.quirks.map(function (n) { return n === existing.name ? saved.name : n; });
          });
        });
      }
    } else {
      list.push(saved);
    }
    ui.design.editingQuirkId = saved.id;
    ui.design.quirk = FU.normalizeQuirkDraft(saved);
    commit((existing ? '自创奇能已更新：' : '自创奇能已保存：') + saved.name, 'success');
  });

  onAction('design-quirk-edit', function (el) {
    var q = customQuirks().filter(function (x) { return x.id === el.dataset.id; })[0];
    if (!q) return;
    ensureDesignState();
    ui.design.tab = 'quirk';
    ui.design.quirk = FU.normalizeQuirkDraft(q);
    ui.design.editingQuirkId = q.id;
    renderPage();
    window.scrollTo(0, 0);
  });

  onAction('design-quirk-duplicate', function (el) {
    var q = customQuirks().filter(function (x) { return x.id === el.dataset.id; })[0];
    if (!q) return;
    ensureDesignState();
    ui.design.tab = 'quirk';
    var copy = FU.normalizeQuirkDraft(q);
    copy.name = (copy.name + ' 副本').slice(0, 30);
    ui.design.quirk = copy;
    ui.design.editingQuirkId = null;
    renderPage();
    window.scrollTo(0, 0);
    toast('已复制成草稿；保存后会成为一项独立的自创奇能。', 'info');
  });

  onAction('design-quirk-to-hero', function (el) {
    var q = customQuirks().filter(function (x) { return x.id === el.dataset.id; })[0];
    if (!q) return;
    var hero = currentHero();
    if (!hero) {
      toast('角色卡里还没有英雄；先在「英雄名册」新建或导入一张。', 'warn');
      return;
    }
    if (!Array.isArray(hero.quirks)) hero.quirks = [];
    if (hero.quirks.indexOf(q.name) >= 0) {
      toast('「' + hero.name + '」的角色卡里已经有这项奇能了。', 'info');
      return;
    }
    hero.quirks.push(q.name);
    commit('已把自创奇能「' + q.name + '」加入角色卡：' + hero.name + '（奇能通常每位角色一项，正式团请和 GM 确认）', 'success');
  });

  onAction('design-quirk-delete', function (el) {
    var id = el.dataset.id;
    var q = customQuirks().filter(function (x) { return x.id === id; })[0];
    if (!q) return;
    var used = 0;
    [state.heroes, state.heroLibrary].forEach(function (arr) {
      (Array.isArray(arr) ? arr : []).forEach(function (h) {
        if (Array.isArray(h.quirks) && h.quirks.indexOf(q.name) >= 0) used++;
      });
    });
    openConfirm({
      icon: 'trash',
      danger: true,
      title: '删除自创奇能？',
      text: '「' + q.name + '」会从存档移除' + (used ? '，并从 ' + used + ' 张角色卡里摘下同名奇能' : '') + '。已经复制成文本的草稿不受影响。',
      confirmLabel: '删除',
      cancelLabel: '保留',
      onConfirm: function () {
        state.customQuirks = customQuirks().filter(function (x) { return x.id !== id; });
        [state.heroes, state.heroLibrary].forEach(function (arr) {
          (Array.isArray(arr) ? arr : []).forEach(function (h) {
            if (Array.isArray(h.quirks)) h.quirks = h.quirks.filter(function (n) { return n !== q.name; });
          });
        });
        if (ui.design && ui.design.editingQuirkId === id) ui.design.editingQuirkId = null;
        if (ui.editor && Array.isArray(ui.editor.draft.quirks)) {
          ui.editor.draft.quirks = ui.editor.draft.quirks.filter(function (n) { return n !== q.name; });
        }
        closeModal();
        commit('已删除自创奇能：' + q.name, 'success');
      }
    });
  });

  /* --------------------------------- data --------------------------------- */

  function renderDataPage() {
    var saved = ui.lastSaved || 0;
    var savedTime = saved ? timeHM(saved) : '—';
    var savedDate = saved ? timeFull(saved).slice(0, 10) : '尚未写入本地存储';
    var sizeKb = (JSON.stringify(state).length / 1024).toFixed(1);
    var info = '<div class="info-grid">' +
      '<div class="info-tile"><div class="info-label">英雄</div><div class="info-value">' + state.heroes.length +
        '<small>位</small></div><div class="info-sub">角色卡与当前资源</div></div>' +
      '<div class="info-tile"><div class="info-label">战役</div><div class="info-value">' + state.campaigns.length +
        '<small>场</small></div><div class="info-sub">命刻、线索、NPC 与团记</div></div>' +
      '<div class="info-tile"><div class="info-label">检定记录</div><div class="info-value">' + state.history.length +
        '<small>条</small></div><div class="info-sub">最近 30 条掷骰摘要</div></div>' +
      '<div class="info-tile"><div class="info-label">最后保存</div><div class="info-value">' + esc(savedTime) +
        '</div><div class="info-sub">' + esc(savedDate) + '</div></div>' +
      '</div>';
    var saveCard = '<div class="card span-7"><div class="card-head"><div><div class="card-kicker">SAVE DATA</div>' +
      '<h2>存档概览</h2></div><span class="card-note">' + esc(saveLabel()) + '</span></div>' + info +
      '<div class="mt-16"><span class="info-label">浏览器存储键</span><div class="mt-6"><code class="storage-key">' +
      esc(STORAGE_KEY) + '</code></div>' +
      '<p class="info-sub mt-6">当前存档约 ' + esc(sizeKb) + ' KB。清除浏览器站点数据或换一个浏览器，这份存档就会消失；需要带走时请导出备份。</p></div></div>';
    var backupCard = '<div class="card span-5"><div class="card-head"><div><div class="card-kicker">BACKUP</div>' +
      '<h2>备份与迁移</h2></div>' + icon('database') + '</div>' +
      '<p class="entry-desc">把全部英雄、战役和检定记录导出为一个 JSON 文件，在另一台设备或另一个浏览器里导入即可继续。导入会覆盖当前存档。</p>' +
      '<div class="data-actions">' +
        '<button class="btn btn-primary" type="button" data-action="export-data">' + icon('download') + ' 导出备份</button>' +
        '<button class="btn btn-ghost" type="button" data-action="import-data">' + icon('upload') + ' 导入备份</button>' +
        '<button class="btn btn-danger" type="button" data-action="data-reset">' + icon('rotate') + ' 重置为示例存档</button>' +
      '</div>' +
      '<input type="file" id="import-file" class="sr-only" accept=".json,application/json" tabindex="-1" aria-hidden="true" data-change="import-data-file">' +
      '<p class="info-sub mt-12">导出文件只包含本机数据，不会上传到任何服务器。</p></div>';
    var library = Array.isArray(state.heroLibrary) ? state.heroLibrary : [];
    var libraryRows = library.map(function (entry) {
      var lh = normalizeHeroState(FU.clone(entry));
      var ld = FU.deriveHero(lh);
      return '<div class="library-row">' + sigil(lh.name) +
        '<div class="library-info"><div class="library-main">' + esc(lh.name) + ' ' + tag('Lv.' + ld.level, 'gold') + '</div>' +
        '<div class="library-sub">' + esc(classesLine(lh)) + (lh.identity ? ' · ' + esc(lh.identity) : '') + '</div></div>' +
        '<div class="library-actions">' +
          '<button class="btn btn-soft btn-sm" type="button" data-action="library-add" data-hero-id="' + esc(lh.id) + '">' + icon('plus') + ' 加入名册</button>' +
          '<button class="btn-icon" type="button" data-action="library-export" data-hero-id="' + esc(lh.id) + '" title="导出角色文件" aria-label="导出角色文件">' + icon('download') + '</button>' +
          '<button class="btn-icon danger" type="button" data-action="library-remove" data-hero-id="' + esc(lh.id) + '" title="从角色库移除" aria-label="从角色库移除">' + icon('trash') + '</button>' +
        '</div></div>';
    }).join('');
    var libraryCard = '<div class="card span-12"><div class="card-head"><div><div class="card-kicker">HERO LIBRARY</div>' +
      '<h2>角色库</h2></div>' + icon('bookmark') + '</div>' +
      '<p class="entry-desc">角色库保存英雄的存档快照，随时可以加入名册，或导出为单个角色文件交给朋友。角色库随整库备份一起迁移。</p>' +
      '<div class="data-actions">' +
        '<button class="btn btn-ghost" type="button" data-action="library-import">' + icon('upload') + ' 导入角色文件</button>' +
      '</div>' +
      '<input type="file" id="library-hero-file" class="sr-only" accept=".json,application/json" tabindex="-1" aria-hidden="true" data-change="library-hero-file">' +
      (libraryRows ? '<div class="library-list">' + libraryRows + '</div>' :
        '<div class="soft-empty">' + icon('bookmark') + '<span>角色库还是空的。在英雄名册的角色卡上点「存入角色库」，或导入一个角色文件。</span></div>') +
      '<p class="info-sub mt-12">已保存 ' + library.length + ' 位英雄。</p></div>';
    var limitations = [
      '已收录：28 个职业与 140 条职业技能、38 条法术、19 条阿尔卡纳（奥灵）、115 条英雄技能、46 条奇能、95 件装备（32 件基础、22 件稀有防具、12 件稀有盾牌、29 件稀有饰品）、56 种魔物与规则速查。',
        '装备：基础装备直接选用；稀有装备与自制装备在英雄编辑器的「装备」页选用或设计。稀有与自制装备默认不计入 500 z 初始装备预算，可在「预算口径」里按团队规则勾选计入；物防、魔防、先攻、命中、施法加值等数值特性自动汇总，抗性、免疫与条件类特性只显示文字，由桌边结算。',
      '会自动计算：属性检定、大成功与大失败、每轮先攻顺序、攻击命中与伤害、弱点/抵抗/免疫/吸收、护盾与防御、英雄资源变化、装备预算与受训提示。',
      '需要桌边裁决：机会的具体叙事效果、身份/羁绊/主题的调用、羁绊建立与改变、休整场景、命刻推进，以及多数职业被动。',
      '没有自动化：完整背包与物品清单、升级经验结算、完整 NPC 生成、阿尔卡纳召唤与遣散的完整流程；复合法术与技能效果只显示原文。',
      '角色文件：单角色导出（.json）只包含这一位英雄的完整存档（装备、自制装备、法术、羁绊等），可分享给朋友导入；导入角色只会追加，不会覆盖现有英雄。',
      '已知限制：魔物详情中的相性图标在原始资料里乱码，未纳入显示；若需相性信息请查阅规则书或自行记录。',
      '数据来源：你提供的《最终物语》自动角色卡（核心与扩展）、英雄技能与奇能速查 HTML、核心规则书 PDF（含稀有装备与饰品设计章节 p.266–287）。资料只保存在当前浏览器。'
    ];
    var scopeCard = '<div class="card span-12"><div class="card-head"><div><div class="card-kicker">SCOPE</div>' +
      '<h2>这个工具箱做什么、不做什么</h2></div><span class="card-note">把复杂计算交给工具，把讲故事留给桌边</span></div>' +
      '<ul class="limitation-list">' + limitations.map(function (text) { return '<li>' + esc(text) + '</li>'; }).join('') + '</ul></div>';
    return pageHead('ARCHIVE', '数据与存档',
      '这一页收纳你的存档：清楚看到本地存了什么，也可以导出带走、导入回来，或从示例存档重新开始。', '') +
      '<div class="data-grid">' + saveCard + backupCard + libraryCard + scopeCard + '</div>';
  }

  function mergeCustomQuirks(list) {
    if (!Array.isArray(list) || !list.length) return;
    if (!Array.isArray(state.customQuirks)) state.customQuirks = [];
    list.forEach(function (raw) {
      var q = FU.normalizeCustomQuirk(raw);
      if (FU.quirkByName.has(q.name)) return;
      if (state.customQuirks.some(function (x) { return x.name === q.name; })) return;
      if (state.customQuirks.some(function (x) { return x.id === q.id; })) q.id = FU.uid('cquirk');
      state.customQuirks.push(q);
    });
  }

  function readHeroFile(file, then) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var result = FU.importHero(String(reader.result));
      if (!result.ok) {
        toast(result.error || '这个文件不是可识别的角色文件。', 'error');
        return;
      }
      mergeCustomQuirks(result.customQuirks);
      then(result.hero);
    };
    reader.onerror = function () {
      toast('读取角色文件失败，请再试一次。', 'error');
    };
    reader.readAsText(file);
  }

  function safeFilePart(value) {
    var text = String(value == null ? '' : value).replace(/[\\/:*?"<>|\s]+/g, '-').replace(/^-+|-+$/g, '');
    return text.slice(0, 40) || 'hero';
  }

  function heroDownload(hero) {
    try {
      var now = new Date();
      var stamp = now.getFullYear() + pad2(now.getMonth() + 1) + pad2(now.getDate()) + '-' + pad2(now.getHours()) + pad2(now.getMinutes());
      var payload = FU.exportHero(hero, customQuirks());
      var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var link = document.createElement('a');
      link.href = url;
      link.download = 'fu-hero-' + safeFilePart(hero.name) + '-' + stamp + '.json';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(function () { URL.revokeObjectURL(url); }, 1200);
      toast('角色文件已导出：' + hero.name, 'success');
    } catch (err) {
      toast('导出失败：' + (err && err.message ? err.message : err), 'error');
    }
  }

  function findLibraryHero(id) {
    var list = Array.isArray(state.heroLibrary) ? state.heroLibrary : [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  function saveHeroToLibrary(hero) {
    if (!Array.isArray(state.heroLibrary)) state.heroLibrary = [];
    var snapshot = normalizeHeroState(FU.clone(hero));
    var replaced = false;
    for (var i = 0; i < state.heroLibrary.length; i++) {
      if (state.heroLibrary[i].id === snapshot.id) {
        state.heroLibrary[i] = snapshot;
        replaced = true;
        break;
      }
    }
    if (!replaced) state.heroLibrary.push(snapshot);
    state.heroLibrary = state.heroLibrary.slice(-200);
    return snapshot;
  }

  onAction('hero-export', function (el) {
    var hero = targetHero(el);
    if (!hero) return;
    heroDownload(hero);
  });

  onAction('hero-print', function (el) {
    var hero = targetHero(el);
    if (!hero) return;
    openSheetDetailsForPrint();
    if (typeof window.print === 'function') window.print();
  });

  onAction('hero-copy-text', function (el) {
    var hero = targetHero(el);
    if (!hero) return;
    var text = heroSheetText(hero);
    if (!text) { toast('当前角色卡还没有可复制的文本。', 'warn'); return; }
    copyPlainText(text).then(function (ok) {
      if (ok) toast('已复制角色卡文本（' + text.length + ' 字）。', 'success');
      else toast('复制失败：浏览器不允许访问剪贴板，可以改用「打印 / 存 PDF」。', 'warn');
    });
  });

  onAction('hero-library-save', function (el) {
    var hero = targetHero(el);
    if (!hero) return;
    var snapshot = saveHeroToLibrary(hero);
    persist();
    toast('已存入角色库：' + snapshot.name, 'success');
  });

  onAction('hero-import', function () {
    var input = $('#hero-import-file');
    if (!input) return;
    input.value = '';
    input.click();
  });

  onChange('import-hero-file', function (el) {
    var file = el.files && el.files[0];
    el.value = '';
    if (!file) return;
    readHeroFile(file, function (hero) {
      var copy = normalizeHeroState(FU.clone(hero));
      copy.id = FU.uid('hero');
      state.heroes.push(copy);
      ui.selectedHeroId = copy.id;
      ensureSelectedHero();
      persist();
      renderAll();
      toast('已导入角色：' + copy.name, 'success');
    });
  });

  onAction('library-import', function () {
    var input = $('#library-hero-file');
    if (!input) return;
    input.value = '';
    input.click();
  });

  onChange('library-hero-file', function (el) {
    var file = el.files && el.files[0];
    el.value = '';
    if (!file) return;
    readHeroFile(file, function (hero) {
      var snapshot = saveHeroToLibrary(hero);
      persist();
      renderAll();
      toast('已存入角色库：' + snapshot.name, 'success');
    });
  });

  onAction('library-add', function (el) {
    var entry = findLibraryHero(el.getAttribute('data-hero-id') || '');
    if (!entry) return;
    var result = FU.importHero({ format: FU.HERO_FILE_FORMAT, hero: entry }, { quirkNames: stateQuirkNames() });
    if (!result.ok) {
      toast(result.error || '无法从角色库加入这位英雄。', 'error');
      return;
    }
    state.heroes.push(result.hero);
    ui.selectedHeroId = result.hero.id;
    ensureSelectedHero();
    persist();
    renderAll();
    toast('已从角色库加入名册：' + result.hero.name, 'success');
  });

  onAction('library-export', function (el) {
    var entry = findLibraryHero(el.getAttribute('data-hero-id') || '');
    if (entry) heroDownload(entry);
  });

  onAction('library-remove', function (el) {
    var entry = findLibraryHero(el.getAttribute('data-hero-id') || '');
    if (!entry) return;
    openConfirm({
      icon: 'trash',
      title: '从角色库移除「' + entry.name + '」？',
      text: '只会移除角色库里的这份快照，名册里的英雄不受影响。',
      confirmLabel: '移除快照',
      cancelLabel: '保留',
      danger: true,
      onConfirm: function () {
        state.heroLibrary = (state.heroLibrary || []).filter(function (h) { return h.id !== entry.id; });
        persist();
        renderAll();
        toast('已从角色库移除。', 'success');
      }
    });
  });

  onAction('export-data', function () {
    try {
      var now = new Date();
      var stamp = now.getFullYear() + pad2(now.getMonth() + 1) + pad2(now.getDate()) + '-' + pad2(now.getHours()) + pad2(now.getMinutes());
      var payload = {
        app: '最终物语 · 冒险工具箱',
        format: 'fu-adventure-toolbox-backup',
        version: 1,
        exportedAt: now.toISOString(),
        state: state
      };
      var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var link = document.createElement('a');
      link.href = url;
      link.download = 'fu-toolbox-backup-' + stamp + '.json';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(function () { URL.revokeObjectURL(url); }, 1200);
      toast('备份已导出，请把文件放到安全的地方。', 'success');
    } catch (err) {
      toast('导出失败：' + (err && err.message ? err.message : err), 'error');
    }
  });

  onAction('import-data', function () {
    var input = $('#import-file');
    if (!input) return;
    input.value = '';
    input.click();
  });

  onChange('import-data-file', function (el) {
    var file = el.files && el.files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var parsed;
      try {
        parsed = JSON.parse(String(reader.result));
      } catch (err) {
        toast('读取失败：这个文件不是有效的 JSON。', 'error');
        el.value = '';
        return;
      }
      var incoming = null;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        if (parsed.state && typeof parsed.state === 'object') incoming = parsed.state;
        else if (Array.isArray(parsed.heroes) || Array.isArray(parsed.campaigns)) incoming = parsed;
      }
      if (!incoming) {
        toast('这不是可识别的工具箱备份文件。', 'error');
        el.value = '';
        return;
      }
      var next;
      try {
        next = FU.normalizeState(incoming);
      } catch (err) {
        toast('导入失败：' + (err && err.message ? err.message : err), 'error');
        el.value = '';
        return;
      }
      el.value = '';
      if (!next.heroes.length && !next.campaigns.length && !next.history.length && !next.combat) {
        toast('这份备份里没有任何英雄、战役或检定记录。', 'warn');
        return;
      }
      openConfirm({
        icon: 'upload',
        title: '导入这份备份？',
        text: '将用备份中的 ' + next.heroes.length + ' 位英雄、' + next.campaigns.length + ' 场战役与 ' + next.history.length +
          ' 条检定记录，替换当前浏览器里的数据。当前存档不会被自动另存，请先导出备份。',
        confirmLabel: '替换当前存档',
        cancelLabel: '取消',
        danger: true,
        onConfirm: function () {
          state = next;
          ui = makeUI();
          ui.lastSaved = Date.now();
          ensureSelectedHero();
          persist();
          renderAll();
          window.scrollTo(0, 0);
          toast('备份已导入，当前存档已被替换。', 'success');
        }
      });
    };
    reader.onerror = function () {
      toast('读取文件失败，请再试一次。', 'error');
      el.value = '';
    };
    reader.readAsText(file);
  });

  onAction('data-reset', function () {
    openConfirm({
      icon: 'rotate',
      title: '重置为示例存档？',
      text: '这会清空当前所有英雄、战役、冲突与检定记录，恢复为三张示例英雄与「星落之岛」示例战役。操作不可撤销。',
      confirmLabel: '重置为示例',
      cancelLabel: '保留当前数据',
      danger: true,
      onConfirm: function () {
        state = FU.initialState();
        ui = makeUI();
        ui.lastSaved = Date.now();
        ensureSelectedHero();
        persist();
        renderAll();
        window.scrollTo(0, 0);
        toast('已恢复为示例存档。', 'success');
      }
    });
  });

  /* --------------------------------- boot --------------------------------- */

  // 网团控制台（room-gm.js）读取当前状态、推送玩家可见快照，并在 GM 确认资源申请时调用 applyHeroResource。
  function roomHeroSheets() {
    var sheets = {};
    (state.heroes || []).forEach(function (hero) {
      try {
        var clean = normalizeHeroState(FU.clone(hero));
        clean.notes = '';
        var own = customQuirks().filter(function (q) { return (clean.quirks || []).indexOf(q.name) >= 0; });
        if (own.length) clean.customQuirks = own;
        sheets[String(clean.id)] = clean;
      } catch (err) { /* skip malformed hero */ }
    });
    return sheets;
  }

  function roomApplyHeroResource(heroId, field, delta) {
    var result = FU.adjustHeroResource(state, heroId, field, delta);
    if (result && result.changed) {
      commit('已按申请调整 ' + result.heroName + ' 的 ' + result.field.toUpperCase() + '：' + result.before + ' → ' + result.after + '。', 'success');
    }
    return result;
  }

  function openDiceRoller(mode) {
    if (DICE_MODES.indexOf(mode) < 0) mode = 'npc';
    if (mode === 'hero' && !state.heroes.length) mode = 'manual';
    ui.dice.mode = mode;
    if (mode === 'hero' && !heroById(ui.dice.heroId)) {
      ui.dice.heroId = state.heroes[0] ? state.heroes[0].id : '';
    }
    resetDiceCheck();
    gotoPage('dice');
    if (mode === 'npc') {
      var input = $('#dice-npc-name');
      if (input) { try { input.focus(); } catch (err) {} }
    }
  }

  window.FUApp = {
    getState: function () { return state; },
    getFU: function () { return FU; },
    toast: toast,
    navigate: gotoPage,
    openDiceRoller: openDiceRoller,
    buildHeroSheets: roomHeroSheets,
    applyHeroResource: roomApplyHeroResource
  };

  function bootApp() {
    var loaded = readSavedState();
    state = loaded.state;
    ui = makeUI();
    ui.lastSaved = loaded.savedAt || 0;
    if (!loaded.savedAt && !loaded.error) persist();
    bindGlobalEvents();
    renderAll();
    if (loaded.error) toast('浏览器里的存档读不出来，已经载入示例存档。', 'error', 4200);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootApp);
  } else {
    bootApp();
  }

})();
