'use strict';

(function () {
  'use strict';
  const FU = (typeof window !== 'undefined' && typeof window.buildFU === 'function' && window.FU_DATA)
    ? window.buildFU(window.FU_DATA)
    : null;
  const ATTRS = [
    { key: 'dex', name: '灵巧', en: 'DEX' },
    { key: 'ins', name: '洞察', en: 'INS' },
    { key: 'mig', name: '力量', en: 'MIG' },
    { key: 'wlp', name: '意志', en: 'WLP' }
  ];
  const ATTR_MAP = {};
  ATTRS.forEach(function (a) { ATTR_MAP[a.key] = a; });
  const DICE = [6, 8, 10, 12];
  const TONES = ['success', 'fail', 'crit', 'fumble', 'info', 'attack'];
  const TONE_META = {
    success: { label: '成功', icon: 'check' },
    fail: { label: '失败', icon: 'x' },
    crit: { label: '大成功', icon: 'star' },
    fumble: { label: '大失败', icon: 'alert' },
    info: { label: '记录', icon: 'scroll' },
    attack: { label: '攻击', icon: 'swords' }
  };
  const COMBAT_ENDINGS = {
    victory: { text: '结局：英雄方获胜', cls: 'is-victory' },
    defeat: { text: '结局：英雄方落败', cls: 'is-defeat' },
    ended: { text: '结局：冲突告一段落', cls: '' }
  };
  const ICON_PATHS = {
    spark: '<path d="M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2z"/>',
    dice: '<rect x="3.5" y="3.5" width="17" height="17" rx="4"/><circle cx="8.5" cy="8.5" r="1.1" fill="currentColor" stroke="none"/><circle cx="15.5" cy="15.5" r="1.1" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.1" fill="currentColor" stroke="none"/><circle cx="15.5" cy="8.5" r="1.1" fill="currentColor" stroke="none"/><circle cx="8.5" cy="15.5" r="1.1" fill="currentColor" stroke="none"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    flag: '<path d="M5 21V4"/><path d="M5 4h11l-2 4 2 4H5"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.5.5l2-2a5 5 0 0 0-7-7l-1.2 1.2"/><path d="M14 11a5 5 0 0 0-7.5-.5l-2 2a5 5 0 0 0 7 7l1.2-1.2"/>',
    mask: '<circle cx="12" cy="8" r="3.6"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/>',
    book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M4 20.5A2.5 2.5 0 0 0 6.5 18H20v3H6.5A2.5 2.5 0 0 0 4 20.5z"/>',
    feather: '<path d="M20 4C12 4 7 9 7 17l-2 3"/><path d="M7 17c5 0 10-3 13-13"/><path d="M4 21h9"/>',
    refresh: '<path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 4v5h-5"/>',
    alert: '<path d="M12 3.5L22 20H2z"/><path d="M12 10v4.5"/><circle cx="12" cy="17.4" r=".9" fill="currentColor" stroke="none"/>',
    exit: '<path d="M10 4H5v16h5"/><path d="M14 8l4 4-4 4"/><path d="M18 12H9"/>',
    swords: '<path d="M4 4l12 12"/><path d="M20 4L8 16"/><path d="M15 19l5-5"/><path d="M4 15l5 5"/>',
    shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/>',
    star: '<path d="M12 2.8l2.8 5.8 6.4.9-4.6 4.5 1.1 6.4L12 17.4 6.3 20.4l1.1-6.4L2.8 9.5l6.4-.9z"/>',
    check: '<path d="M20 6L9 17l-5-5"/>',
    x: '<path d="M18 6L6 18"/><path d="M6 6l12 12"/>',
    scroll: '<path d="M6 4h11a2 2 0 0 1 2 2v12a2 2 0 0 0 2 2H7a3 3 0 0 1-3-3V6a2 2 0 0 1 2-2z"/><path d="M8 8h7"/><path d="M8 12h7"/>'
  };

  const state = {
    code: '', token: null, you: null, joined: false, room: null,
    snapshot: null, players: [], gmKnown: false, gmOnline: false,
    rolls: [], es: null, conn: 'idle', missing: false, removed: false,
    loading: false, joining: false, claiming: false, rolling: false,
    rollFree: false, rollDlMemo: 10,
    gateOffline: false, gateError: '', gateNotice: '', gateFocused: false,
    latest: null, latestFresh: false, newRollIds: new Set(),
    recheckTimer: null, claimError: '',
    rollerHeroSig: '', rollerAttrSig: '', openSessions: new Map(),
    view: 'table', chat: [], chatLoaded: false, chatUnread: 0,
    chatMode: 'ic', chatSending: false, chatError: '', chatFresh: new Set(),
    stage: null, stageLoaded: false, stageCgDismissed: null, stageUploading: false, stageNoteTimer: null,
    myHero: null, myHeroLoaded: false, myRequests: [], myRequestsLoaded: false,
    heroRequestSending: false, heroRequestError: ''
  };
  let els = {};

  /* ------------------------------- helpers ------------------------------- */

  function $(id) { return document.getElementById(id); }

  function h(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = String(text);
    return node;
  }

  function add(parent) {
    for (let i = 1; i < arguments.length; i++) {
      const child = arguments[i];
      if (child == null || child === false) continue;
      parent.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
    }
    return parent;
  }

  function clear(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
    return node;
  }

  function svgIcon(name) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" focusable="false" aria-hidden="true">' + (ICON_PATHS[name] || ICON_PATHS.spark) + '</svg>';
  }

  function icon(name) {
    const span = document.createElement('span');
    span.className = 'tt-ico';
    span.setAttribute('aria-hidden', 'true');
    span.innerHTML = svgIcon(name);
    return span;
  }

  function emptyBox(iconName, text) {
    const box = h('div', 'tt-empty');
    box.appendChild(icon(iconName));
    box.appendChild(h('span', null, text));
    return box;
  }

  function asArray(v) { return Array.isArray(v) ? v : []; }
  function str(v) { return v == null ? '' : String(v); }

  function firstChar(v) {
    const chars = Array.from(str(v).trim());
    return chars.length ? chars[0] : '✦';
  }

  function safeAssetUrl(v) {
    const s = str(v);
    return /^\/api\/asset\/[A-Za-z0-9_-]+\?code=[A-Za-z0-9]+$/.test(s) ? s : '';
  }

  function dieOf(v) {
    const n = Number(v);
    return DICE.indexOf(n) >= 0 ? n : null;
  }

  function parseStrictInt(v) {
    const s = str(v).trim();
    if (!/^-?\d+$/.test(s)) return null;
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  }

  function toTime(v) {
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    if (typeof v === 'string' && v.trim()) {
      const n = Number(v);
      if (Number.isFinite(n)) return n;
      const d = Date.parse(v);
      if (Number.isFinite(d)) return d;
    }
    return 0;
  }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function fmtTime(v) {
    const t = toTime(v);
    if (!t) return '';
    const d = new Date(t);
    if (isNaN(d.getTime())) return '';
    return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  function heroList() {
    return asArray(state.snapshot && state.snapshot.heroes).filter(function (hero) { return hero && typeof hero === 'object' && hero.id != null; });
  }

  function campaignOf() {
    const c = state.snapshot && state.snapshot.campaign;
    return c && typeof c === 'object' ? c : {};
  }

  function statusLabel(id) {
    const labels = state.snapshot && state.snapshot.statusLabels;
    const label = labels && typeof labels === 'object' ? labels[id] : null;
    return label != null ? String(label) : str(id);
  }

  function myHeroName() {
    const y = state.you;
    if (!y) return '—';
    if (!y.heroId) return '旁观';
    if (y.heroName) return String(y.heroName);
    const hero = heroList().find(function (item) { return String(item.id) === String(y.heroId); });
    return hero ? str(hero.name) || '已认领英雄' : '已认领英雄';
  }

  /* ------------------------------- network ------------------------------- */

  async function fetchJSON(url, opts) {
    const options = opts || {};
    const init = { method: options.method || 'GET', headers: {} };
    if (options.body !== undefined) {
      init.headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(options.body);
    }
    let res;
    try {
      res = await fetch(url, init);
    } catch (err) {
      const e = new Error('network');
      e.network = true;
      throw e;
    }
    let data = null;
    try { data = await res.json(); } catch (err) { data = null; }
    return { ok: res.ok, status: res.status, data: data && typeof data === 'object' ? data : null };
  }

  const TOKEN_PREFIX = 'fu-room-token:';

  function readToken() {
    try { return window.localStorage.getItem(TOKEN_PREFIX + state.code) || null; } catch (err) { return null; }
  }

  function saveToken(token) {
    try { window.localStorage.setItem(TOKEN_PREFIX + state.code, token); } catch (err) { /* storage unavailable */ }
  }

  function clearToken() {
    try { window.localStorage.removeItem(TOKEN_PREFIX + state.code); } catch (err) { /* storage unavailable */ }
  }

  /* ------------------------------- rolls --------------------------------- */

  function rollKey(raw, source) {
    if (raw && raw.id != null && String(raw.id) !== '') return String(raw.id);
    return (source || 'roll') + '-' + toTime(raw && raw.time) + '-' + str(raw && raw.title);
  }

  function normalizeRoll(raw, source) {
    const r = raw && typeof raw === 'object' ? raw : {};
    const src = source || 'player';
    const tone = TONES.indexOf(r.tone) >= 0 ? r.tone : 'info';
    let actor = null;
    if (r.actor && typeof r.actor === 'object' && (r.actor.name != null || r.actor.id != null)) {
      actor = { id: r.actor.id != null ? String(r.actor.id) : '', name: str(r.actor.name) };
    }
    let result = '—';
    if (r.result != null) result = String(r.result) === '' ? '—' : String(r.result);
    return {
      id: rollKey(r, src),
      time: toTime(r.time),
      type: str(r.type) || 'check',
      title: str(r.title) || '检定',
      result: result,
      tone: tone,
      detail: str(r.detail),
      actor: actor,
      source: src
    };
  }

  function mergedFeed() {
    const map = new Map();
    function collect(list, source) {
      for (const raw of asArray(list)) {
        if (!raw || typeof raw !== 'object') continue;
        const roll = normalizeRoll(raw, source);
        if (!map.has(roll.id)) map.set(roll.id, roll);
      }
    }
    collect(state.rolls, 'player');
    collect(state.snapshot && state.snapshot.history, 'gm');
    return Array.from(map.values()).sort(function (a, b) { return b.time - a.time; }).slice(0, 30);
  }

  function syncLatestToFeed() {
    const feed = mergedFeed();
    if (!feed.length) return;
    if (!state.latest || state.latest.id !== feed[0].id) {
      state.latest = feed[0];
      state.latestFresh = false;
    }
  }

  function toneBadge(tone) {
    const meta = TONE_META[tone] || TONE_META.info;
    const badge = h('span', 'tt-tone tone-' + (TONE_META[tone] ? tone : 'info'));
    badge.appendChild(icon(meta.icon));
    badge.appendChild(h('span', null, meta.label));
    return badge;
  }

  function actorChip(roll) {
    if (roll.actor && roll.actor.name) {
      const mine = state.you && roll.actor.id && String(roll.actor.id) === String(state.you.id);
      const chip = h('span', 'tt-actor-chip' + (mine ? ' is-me' : ''));
      chip.appendChild(icon('user'));
      chip.appendChild(h('span', null, roll.actor.name + (mine ? '（你）' : '')));
      return chip;
    }
    if (roll.source === 'gm') {
      const chip = h('span', 'tt-actor-chip is-gm');
      chip.appendChild(icon('feather'));
      chip.appendChild(h('span', null, 'GM'));
      return chip;
    }
    return null;
  }

  function rollCard(roll, isNew) {
    const card = h('article', 'tt-roll tone-' + roll.tone + (isNew ? ' is-new' : ''));
    const mark = h('span', 'tt-roll-mark');
    mark.setAttribute('aria-hidden', 'true');
    mark.appendChild(icon((TONE_META[roll.tone] || TONE_META.info).icon));
    card.appendChild(mark);
    const body = h('div', 'tt-roll-body');
    const head = h('div', 'tt-roll-head');
    head.appendChild(h('span', 'tt-roll-title', roll.title));
    const time = fmtTime(roll.time);
    if (time) head.appendChild(h('time', 'tt-roll-time', time));
    body.appendChild(head);
    body.appendChild(h('p', 'tt-roll-result', roll.result));
    if (roll.detail) body.appendChild(h('p', 'tt-roll-detail', roll.detail));
    const meta = h('div', 'tt-roll-meta');
    meta.appendChild(toneBadge(roll.tone));
    const actor = actorChip(roll);
    if (actor) meta.appendChild(actor);
    body.appendChild(meta);
    card.appendChild(body);
    return card;
  }

  function renderFeed() {
    const feed = mergedFeed();
    els.feedCount.textContent = feed.length ? (feed.length >= 30 ? '最近 30 条' : '共 ' + feed.length + ' 条') : '';
    const wrap = clear(els.feed);
    const fresh = new Set(state.newRollIds);
    state.newRollIds.clear();
    if (!feed.length) {
      wrap.appendChild(emptyBox('dice', '还没有公开掷骰。掷出第一颗骰子，或等 GM 公开一次检定。'));
      return;
    }
    for (const roll of feed) wrap.appendChild(rollCard(roll, fresh.has(roll.id)));
  }

  function renderLatest() {
    const roll = state.latest;
    const body = clear(els.latestBody);
    if (!roll) {
      els.latestPanel.className = 'tt-latest is-empty';
      const head = h('div', 'tt-latest-head');
      add(head, h('p', 'tt-latest-kicker', 'LATEST RESULT'), h('span', 'tt-tone', '等待掷骰'));
      body.appendChild(head);
      body.appendChild(h('p', 'tt-latest-placeholder', '还没有掷骰结果。选好英雄、属性与难度，掷出你的第一颗骰子。'));
      return;
    }
    const fresh = state.latestFresh;
    state.latestFresh = false;
    els.latestPanel.className = 'tt-latest tone-' + roll.tone + (fresh ? ' is-fresh' : '');
    const head = h('div', 'tt-latest-head');
    add(head, h('p', 'tt-latest-kicker', 'LATEST RESULT'), toneBadge(roll.tone));
    body.appendChild(head);
    body.appendChild(h('p', 'tt-latest-title', roll.title));
    body.appendChild(h('p', 'tt-latest-result', roll.result));
    if (roll.detail) body.appendChild(h('p', 'tt-latest-detail', roll.detail));
    const foot = h('div', 'tt-latest-foot');
    const actor = actorChip(roll);
    if (actor) foot.appendChild(actor);
    const time = fmtTime(roll.time);
    if (time) foot.appendChild(h('span', null, time));
    foot.appendChild(h('span', null, roll.source === 'gm' ? 'GM 公开记录' : '公开检定'));
    body.appendChild(foot);
  }

  /* ------------------------------ connection ------------------------------ */

  function setConn(next) {
    state.conn = next;
    const labels = { idle: '未连接', connecting: '连接中…', online: '已连接', reconnecting: '重连中…', offline: '已断开' };
    if (els.conn) {
      els.conn.dataset.state = next;
      els.connText.textContent = labels[next] || labels.connecting;
    }
    updateConnStrip();
    updateTavernLive();
  }

  function updateConnStrip() {
    const show = state.joined && !state.missing && (state.conn === 'reconnecting' || state.conn === 'offline');
    els.connStrip.hidden = !show;
    if (!show) return;
    els.connStrip.dataset.state = state.conn;
    if (state.conn === 'offline') {
      els.connStripIco.innerHTML = svgIcon('alert');
      els.connStripText.textContent = '与牌桌的连接已断开。当前显示的内容仍然保留，刷新页面可以重新连接。';
    } else {
      els.connStripIco.innerHTML = svgIcon('refresh');
      els.connStripText.textContent = '连接中断，正在自动重连……当前显示的内容会保留。';
    }
  }

  function closeEvents() {
    if (state.recheckTimer) {
      clearTimeout(state.recheckTimer);
      state.recheckTimer = null;
    }
    const es = state.es;
    state.es = null;
    if (es) {
      try { es.close(); } catch (err) { /* already closed */ }
    }
  }

  function recheckUrl() {
    return '/api/room?code=' + encodeURIComponent(state.code) + (state.token ? '&token=' + encodeURIComponent(state.token) : '');
  }

  function scheduleRecheck(delay) {
    if (state.recheckTimer) return;
    state.recheckTimer = setTimeout(async function () {
      state.recheckTimer = null;
      if (!state.joined || state.missing) return;
      let res;
      try {
        res = await fetchJSON(recheckUrl());
      } catch (err) {
        // Still no network: keep probing while the player is disconnected.
        if (state.joined && !state.missing && state.conn !== 'online') scheduleRecheck(3500);
        return;
      }
      if (!state.joined || state.missing) return;
      if (res.status === 404) {
        showMissing();
        return;
      }
      if (res.ok && res.data) {
        if (state.token && !res.data.you) {
          seatLost();
          return;
        }
        // Network is back but we are not marked online: always rebuild the stream.
        // An EventSource can stay readyState 1 while the connection is actually dead
        // (e.g. an interface flap or proxy drop), so a healthy fetch means the right
        // moment to force a fresh connection instead of looping on the old stream.
        if (state.conn !== 'online') {
          connectEvents();
          return;
        }
      } else if (state.conn !== 'online') {
        scheduleRecheck(3500);
      }
    }, delay || 1500);
  }

  function bindEvent(es, name, handler) {
    es.addEventListener(name, function (ev) {
      if (state.es !== es) return;
      let data = null;
      try { data = JSON.parse(ev.data); } catch (err) { return; }
      try { handler(data); } catch (err) { console.warn('牌桌事件处理失败：' + name, err); }
    });
  }

  function connectEvents() {
    closeEvents();
    if (!state.joined || !state.token || state.missing) return;
    setConn('connecting');
    let es;
    try {
      es = new EventSource('/api/events?code=' + encodeURIComponent(state.code) + '&token=' + encodeURIComponent(state.token));
    } catch (err) {
      setConn('offline');
      scheduleRecheck();
      return;
    }
    state.es = es;
    es.onopen = function () {
      if (state.es !== es) return;
      if (state.recheckTimer) {
        clearTimeout(state.recheckTimer);
        state.recheckTimer = null;
      }
      setConn('online');
    };
    es.onerror = function () {
      if (state.es !== es) return;
      if (state.removed || state.missing || !state.joined) return;
      setConn(es.readyState === 2 ? 'offline' : 'reconnecting');
      scheduleRecheck();
    };
    bindEvent(es, 'hello', handleHello);
    bindEvent(es, 'state', handleState);
    bindEvent(es, 'presence', handlePresence);
    bindEvent(es, 'rolls', handleRolls);
    bindEvent(es, 'roll', handleRoll);
    bindEvent(es, 'chat', handleChat);
    bindEvent(es, 'chat-remove', handleChatRemove);
    bindEvent(es, 'chat-clear', handleChatClear);
    bindEvent(es, 'stage', handleStage);
    bindEvent(es, 'hero', handleHero);
    bindEvent(es, 'requests', handleRequests);
    bindEvent(es, 'request', handleRequest);
    bindEvent(es, 'removed', handleRemoved);
  }

  function ensureSelfInPlayers() {
    if (!state.you || !state.you.id) return;
    if (state.players.some(function (p) { return p && String(p.id) === String(state.you.id); })) return;
    state.players.push({ id: state.you.id, name: state.you.name, heroId: state.you.heroId || null, heroName: state.you.heroName || null, online: true });
  }

  function normalizeYou(raw, fallback) {
    const base = fallback || {};
    const heroId = raw.heroId ? String(raw.heroId) : null;
    return {
      id: raw.id != null ? String(raw.id) : (base.id != null ? String(base.id) : ''),
      name: raw.name != null ? String(raw.name) : (base.name != null ? String(base.name) : ''),
      heroId: heroId,
      heroName: heroId ? (raw.heroName != null ? String(raw.heroName) : (base.heroId === heroId && base.heroName ? String(base.heroName) : null)) : null
    };
  }

  function handleHello(data) {
    if (data && data.room && typeof data.room === 'object') state.room = data.room;
    if (data && data.you && typeof data.you === 'object' && !data.you.gm) {
      state.you = normalizeYou(data.you, state.you);
      ensureSelfInPlayers();
    }
    setConn('online');
    renderAll();
    renderChat();
  }

  function handleState(data) {
    state.snapshot = data && typeof data === 'object' ? data : null;
    if (state.snapshot) syncLatestToFeed();
    renderAll();
  }

  function handlePresence(data) {
    state.players = asArray(data && data.players).filter(function (p) { return p && typeof p === 'object'; });
    state.gmKnown = true;
    state.gmOnline = !!(data && data.gmOnline);
    ensureSelfInPlayers();
    if (state.you) {
      const self = state.players.find(function (p) { return p && String(p.id) === String(state.you.id); });
      if (self) {
        const nextHeroId = self.heroId ? String(self.heroId) : '';
        const currentHeroId = state.you.heroId ? String(state.you.heroId) : '';
        if (nextHeroId !== currentHeroId) {
          state.you.heroId = nextHeroId || null;
          state.you.heroName = nextHeroId ? (self.heroName || null) : null;
          if (!nextHeroId) {
            state.myHero = null;
            state.myHeroLoaded = true;
            state.myRequests = [];
          }
        }
      }
    }
    renderAll();
  }

  function handleRolls(data) {
    state.rolls = asArray(data).filter(function (r) { return r && typeof r === 'object'; });
    syncLatestToFeed();
    renderFeed();
    renderLatest();
  }

  function handleRoll(data) {
    if (!data || typeof data !== 'object') return;
    const roll = normalizeRoll(data, 'player');
    let changed = false;
    const exists = state.rolls.some(function (item) { return rollKey(item, 'player') === roll.id; });
    if (!exists) {
      state.rolls.unshift(data);
      if (state.rolls.length > 80) state.rolls.length = 80;
      state.newRollIds.add(roll.id);
      changed = true;
    }
    if (!state.latest || state.latest.id !== roll.id) {
      state.latest = roll;
      state.latestFresh = true;
      changed = true;
    }
    if (changed) {
      renderFeed();
      renderLatest();
    }
  }

  /* ------------------------------- tavern -------------------------------- */

  function resetChatState() {
    state.chat = [];
    state.chatLoaded = false;
    state.chatUnread = 0;
    state.chatSending = false;
    state.chatError = '';
    state.chatFresh.clear();
    state.stage = null;
    state.stageLoaded = false;
    state.stageCgDismissed = null;
    state.stageUploading = false;
    if (state.stageNoteTimer) {
      window.clearTimeout(state.stageNoteTimer);
      state.stageNoteTimer = null;
    }
    if (els.stageNote) {
      els.stageNote.classList.remove('is-show');
      els.stageNote.textContent = '';
    }
    resetHeroState();
    state.view = 'table';
  }

  function applyTableView() {
    const tavern = state.view === 'tavern';
    if (els.paneTable) els.paneTable.hidden = tavern;
    if (els.paneTavern) els.paneTavern.hidden = !tavern;
    if (els.tabTable) {
      els.tabTable.classList.toggle('is-active', !tavern);
      els.tabTable.setAttribute('aria-selected', String(!tavern));
      els.tabTable.setAttribute('tabindex', tavern ? '-1' : '0');
    }
    if (els.tabTavern) {
      els.tabTavern.classList.toggle('is-active', tavern);
      els.tabTavern.setAttribute('aria-selected', String(tavern));
      els.tabTavern.setAttribute('tabindex', tavern ? '0' : '-1');
    }
    updateTavernLive();
  }

  function setTableView(view) {
    const next = view === 'tavern' ? 'tavern' : 'table';
    if (state.view === next) {
      if (next === 'tavern') renderChat(true);
      return;
    }
    state.view = next;
    applyTableView();
    if (next === 'tavern') {
      state.chatUnread = 0;
      renderChatTabBadge();
      renderChat(true);
    } else {
      renderChatTabBadge();
    }
  }

  function canSpeakAsHero() {
    return !!(state.you && state.you.heroId);
  }

  function currentHeroName() {
    if (!state.you || !state.you.heroId) return '';
    if (state.you.heroName) return String(state.you.heroName);
    const hero = heroList().find(function (item) { return String(item.id) === String(state.you.heroId); });
    return hero ? (str(hero.name) || '已认领英雄') : '已认领英雄';
  }

  function effectiveChatMode() {
    if (state.chatMode === 'whisper' && state.you) return 'whisper';
    return state.chatMode === 'ic' && canSpeakAsHero() ? 'ic' : 'ooc';
  }

  function setChatMode(mode) {
    if (mode === 'ic' && !canSpeakAsHero()) return;
    if (mode === 'whisper' && !state.you) return;
    state.chatMode = mode === 'ic' ? 'ic' : (mode === 'whisper' ? 'whisper' : 'ooc');
    updateChatCompose();
  }

  function setChatError(message) {
    state.chatError = message || '';
    updateChatCompose();
  }

  function updateChatCompose() {
    if (!els.tavernForm) return;
    const canIC = canSpeakAsHero();
    const mode = effectiveChatMode();
    const heroName = currentHeroName();
    const playerName = state.you ? str(state.you.name) : '';
    els.tavernModeIc.disabled = !canIC;
    els.tavernModeIc.classList.toggle('is-active', mode === 'ic');
    els.tavernModeIc.setAttribute('aria-pressed', String(mode === 'ic'));
    els.tavernModeIc.title = canIC ? '' : '先认领一位英雄，才能以角色身份发言';
    els.tavernModeOoc.classList.toggle('is-active', mode === 'ooc');
    els.tavernModeOoc.setAttribute('aria-pressed', String(mode === 'ooc'));
    if (els.tavernModeWhisper) {
      els.tavernModeWhisper.classList.toggle('is-active', mode === 'whisper');
      els.tavernModeWhisper.setAttribute('aria-pressed', String(mode === 'whisper'));
      els.tavernModeWhisper.disabled = !state.you;
    }
    els.tavernAs.textContent = mode === 'whisper'
      ? '悄悄话只有你和 GM 能看到。'
      : (mode === 'ic'
        ? '以「' + heroName + '」的身份发言'
        : (canIC ? '以「' + playerName + '」的身份场外发言' : '还没有认领英雄 —— 只能场外发言'));
    els.tavernInput.placeholder = mode === 'whisper'
      ? '对 GM 说一句悄悄话……'
      : (mode === 'ic' ? '以' + heroName + '的身份说点什么……' : '说点场外的话……');
    els.tavernSend.disabled = !state.joined || state.chatSending;
    els.tavernSend.textContent = state.chatSending ? '发送中…' : '发送';
    els.tavernForm.classList.toggle('is-sending', state.chatSending);
    els.tavernError.hidden = !state.chatError;
    els.tavernError.textContent = state.chatError || '';
  }

  async function sendChat() {
    if (state.chatSending || !state.joined) return;
    const input = els.tavernInput;
    const text = input.value.replace(/\r\n?/g, '\n').trim();
    if (!text) {
      setChatError('先写下要说的话。');
      input.focus();
      return;
    }
    if (Array.from(text).length > 2000) {
      setChatError('单条发言不能超过 2000 个字。');
      return;
    }
    state.chatError = '';
    state.chatSending = true;
    updateChatCompose();
    let res;
    try {
      res = await fetchJSON('/api/chat', {
        method: 'POST',
        body: { token: state.token, kind: effectiveChatMode(), text: text }
      });
    } catch (err) {
      res = { ok: false, status: 0, data: { error: '网络中断，这句话没有发出去。' } };
    }
    state.chatSending = false;
    if (!res.ok) {
      state.chatError = (res.data && res.data.error) || '发送失败（HTTP ' + res.status + '）。';
      updateChatCompose();
      return;
    }
    input.value = '';
    state.chatError = '';
    if (res.data && res.data.message) applyChatMessage(res.data.message, false);
    updateChatCompose();
    input.focus();
  }

  function chatMessageIsMine(m) {
    return !!(state.you && m && m.playerId && String(m.playerId) === String(state.you.id));
  }

  function chatTimeEl(m) {
    const time = fmtTime(m && m.time);
    return h('time', 'tt-chat-time', time);
  }

  function chatAnnounce(message) {
    if (!els.tavernAnnounce || !message) return;
    const kind = String(message.kind || '');
    const who = kind === 'gm' ? 'GM'
      : kind === 'system' ? '系统'
      : kind === 'whisper' ? (String(message.playerId) === 'gm' ? 'GM 的悄悄话' : '悄悄话')
      : (message.heroName || message.name || message.playerName || '某人');
    const text = String(message.text || '').replace(/\s+/g, ' ').slice(0, 200);
    els.tavernAnnounce.textContent = who + '：' + text;
  }

  function applyChatMessage(message, live) {
    if (!message || typeof message !== 'object' || !message.id) return;
    const id = String(message.id);
    if (state.chat.some(function (m) { return m && String(m.id) === id; })) return;
    state.chat.unshift(message);
    if (state.chat.length > 200) state.chat.length = 200;
    if (live) state.chatFresh.add(id);
    const mine = chatMessageIsMine(message);
    if (live && state.view !== 'tavern' && !mine) {
      state.chatUnread += 1;
      chatAnnounce(message);
    }
    renderChatTabBadge();
    if (state.view === 'tavern') renderChat(mine);
    renderStage();
  }

  function applyChatHistory(messages) {
    const list = messages.filter(function (m) { return m && typeof m === 'object' && m.id; }).slice(0, 200);
    const seen = new Set(state.chat.map(function (m) { return m && String(m.id); }));
    if (state.chatLoaded && state.view !== 'tavern') {
      const myId = state.you ? String(state.you.id) : '';
      for (const m of list) {
        if (seen.has(String(m.id))) continue;
        if (m.playerId && String(m.playerId) === myId) continue;
        state.chatUnread += 1;
      }
    }
    state.chat = list;
    state.chatLoaded = true;
    state.chatFresh.clear();
    renderChatTabBadge();
    if (state.view === 'tavern') renderChat(true);
    renderStage();
  }

  function handleChat(data) {
    if (!data || typeof data !== 'object') return;
    if (Array.isArray(data.messages)) { applyChatHistory(data.messages); return; }
    if (data.message && typeof data.message === 'object') applyChatMessage(data.message, true);
  }

  function handleChatRemove(data) {
    const id = data && data.id ? String(data.id) : '';
    if (!id) return;
    const before = state.chat.length;
    state.chat = state.chat.filter(function (m) { return !m || String(m.id) !== id; });
    if (state.chat.length === before) return;
    state.chatFresh.delete(id);
    if (state.view === 'tavern') renderChat(false);
    renderStage();
  }

  function handleChatClear() {
    state.chat = [];
    state.chatLoaded = true;
    state.chatUnread = 0;
    state.chatFresh.clear();
    if (els.tavernAnnounce) els.tavernAnnounce.textContent = '';
    renderChatTabBadge();
    if (state.view === 'tavern') renderChat(true);
    renderStage();
  }

  function renderChatTabBadge() {
    if (!els.tavernBadge) return;
    const show = state.chatUnread > 0 && state.view !== 'tavern';
    els.tavernBadge.hidden = !show;
    els.tavernBadge.textContent = state.chatUnread > 99 ? '99+' : String(state.chatUnread);
  }

  function updateTavernLive() {
    if (!els.tavernLive) return;
    const labels = { idle: '未连接', connecting: '正在连接…', online: '灯火通明 · 实时同步', reconnecting: '信号断断续续，正在重连……', offline: '暂时离线' };
    els.tavernLive.dataset.state = state.conn;
    if (els.tavernLiveText) {
      els.tavernLiveText.textContent = state.joined ? (labels[state.conn] || labels.connecting) : '未入座';
    }
  }

  function scrollChatToBottom() {
    const scroller = els.tavernLog;
    if (!scroller) return;
    const jump = function () { scroller.scrollTop = scroller.scrollHeight; };
    jump();
    if (typeof window.requestAnimationFrame === 'function') window.requestAnimationFrame(jump);
  }

  function chatRollCard(m, mine) {
    const roll = m.roll && typeof m.roll === 'object' ? m.roll : null;
    const tone = roll && TONE_META[roll.tone] ? roll.tone : (TONE_META[m.tone] ? m.tone : 'info');
    const toneMeta = TONE_META[tone];
    const card = h('div', 'tt-chat-roll tone-' + tone + (mine ? ' is-me' : ''));
    const head = h('div', 'tt-chat-meta');
    head.appendChild(h('span', 'tt-chat-roll-mark', '公开检定'));
    head.appendChild(chatTimeEl(m));
    card.appendChild(head);
    const title = roll && roll.title
      ? str(roll.title)
      : (str(m.heroName || m.playerName || '') + ' 的检定');
    card.appendChild(h('p', 'tt-chat-roll-title', title));
    const result = roll && roll.result ? str(roll.result) : str(m.text);
    const resultLine = h('p', 'tt-chat-roll-result');
    resultLine.appendChild(icon(toneMeta.icon));
    resultLine.appendChild(h('span', null, result));
    card.appendChild(resultLine);
    if (roll && roll.detail) card.appendChild(h('p', 'tt-chat-roll-detail', str(roll.detail)));
    const foot = h('div', 'tt-chat-roll-foot');
    if (!mine && str(m.playerName)) foot.appendChild(h('span', 'tt-chat-player', str(m.playerName)));
    if (mine) foot.appendChild(h('span', 'tt-chat-you', '你掷的'));
    const badge = h('span', 'tt-chat-tone tone-' + tone, toneMeta.label);
    foot.appendChild(badge);
    card.appendChild(foot);
    return card;
  }

  function chatRow(m) {
    const kind = String(m.kind || '');
    const mine = chatMessageIsMine(m);
    const fresh = state.chatFresh.has(String(m.id));
    const freshCls = fresh ? ' is-new' : '';
    if (kind === 'gm') {
      const row = h('div', 'tt-chat-row is-gm' + freshCls);
      const narr = h('div', 'tt-chat-narration');
      const head = h('div', 'tt-chat-meta');
      head.appendChild(h('span', 'tt-chat-gm-mark', '✦'));
      head.appendChild(h('b', null, 'GM 旁白'));
      head.appendChild(chatTimeEl(m));
      narr.appendChild(head);
      narr.appendChild(h('p', 'tt-chat-text', str(m.text)));
      row.appendChild(narr);
      return row;
    }
    if (kind === 'npc') {
      const name = str(m.name) || 'NPC';
      const row = h('div', 'tt-chat-row is-npc' + freshCls);
      const avatar = h('span', 'tt-chat-avatar', firstChar(name));
      avatar.setAttribute('aria-hidden', 'true');
      row.appendChild(avatar);
      const bubble = h('div', 'tt-chat-bubble is-npc');
      const meta = h('div', 'tt-chat-meta');
      meta.appendChild(h('span', 'tt-chat-role', 'NPC'));
      meta.appendChild(h('b', null, name));
      meta.appendChild(chatTimeEl(m));
      bubble.appendChild(meta);
      bubble.appendChild(h('p', 'tt-chat-text', str(m.text)));
      row.appendChild(bubble);
      return row;
    }
    if (kind === 'system') {
      const row = h('div', 'tt-chat-row is-system' + freshCls);
      const box = h('div', 'tt-chat-system');
      box.appendChild(h('span', 'tt-chat-system-mark', '系统'));
      box.appendChild(h('span', 'tt-chat-system-text', str(m.text)));
      box.appendChild(chatTimeEl(m));
      row.appendChild(box);
      return row;
    }
    if (kind === 'roll') {
      const row = h('div', 'tt-chat-row is-roll' + freshCls);
      row.appendChild(chatRollCard(m, mine));
      return row;
    }
    if (kind === 'ooc') {
      const name = str(m.playerName) || str(m.name) || '玩家';
      const row = h('div', 'tt-chat-row is-ooc' + (mine ? ' is-me' : '') + freshCls);
      const box = h('div', 'tt-chat-ooc');
      const meta = h('div', 'tt-chat-meta');
      meta.appendChild(h('b', null, name));
      meta.appendChild(h('span', 'tt-chat-role', '场外'));
      if (mine) meta.appendChild(h('span', 'tt-chat-you', '你'));
      meta.appendChild(chatTimeEl(m));
      box.appendChild(meta);
      box.appendChild(h('p', 'tt-chat-text', str(m.text)));
      row.appendChild(box);
      return row;
    }
    if (kind === 'whisper') {
      const fromGm = String(m.playerId) === 'gm';
      const name = fromGm ? 'GM' : (str(m.heroName) || str(m.playerName) || str(m.name) || '玩家');
      const row = h('div', 'tt-chat-row is-whisper' + (mine ? ' is-me' : '') + freshCls);
      const avatar = h('span', 'tt-chat-avatar is-whisper', fromGm ? 'GM' : firstChar(name));
      avatar.setAttribute('aria-hidden', 'true');
      row.appendChild(avatar);
      const bubble = h('div', 'tt-chat-bubble is-whisper');
      const meta = h('div', 'tt-chat-meta');
      meta.appendChild(h('b', null, name));
      meta.appendChild(h('span', 'tt-chat-role', '悄悄话'));
      meta.appendChild(h('span', 'tt-chat-whisper-to', fromGm ? '→ 你' : '→ GM'));
      if (!fromGm && str(m.playerName) && name !== str(m.playerName)) {
        meta.appendChild(h('span', 'tt-chat-player', str(m.playerName)));
      }
      if (mine) meta.appendChild(h('span', 'tt-chat-you', '你'));
      meta.appendChild(chatTimeEl(m));
      bubble.appendChild(meta);
      bubble.appendChild(h('p', 'tt-chat-text', str(m.text)));
      row.appendChild(bubble);
      return row;
    }
    const name = str(m.heroName) || str(m.name) || '英雄';
    const row = h('div', 'tt-chat-row is-ic' + (mine ? ' is-me' : '') + freshCls);
    const avatar = h('span', 'tt-chat-avatar', firstChar(name));
    avatar.setAttribute('aria-hidden', 'true');
    row.appendChild(avatar);
    const bubble = h('div', 'tt-chat-bubble');
    const meta = h('div', 'tt-chat-meta');
    meta.appendChild(h('b', null, name));
    if (str(m.playerName)) meta.appendChild(h('span', 'tt-chat-player', str(m.playerName)));
    if (mine) meta.appendChild(h('span', 'tt-chat-you', '你'));
    meta.appendChild(chatTimeEl(m));
    bubble.appendChild(meta);
    bubble.appendChild(h('p', 'tt-chat-text', str(m.text)));
    row.appendChild(bubble);
    return row;
  }

  function renderChat(forceBottom) {
    const log = els.tavernLog;
    if (!log) return;
    const nearBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 80;
    clear(log);
    if (!state.chatLoaded) {
      const loading = h('div', 'tt-chat-empty');
      loading.appendChild(h('span', 'tt-chat-empty-mark', '✦'));
      loading.appendChild(h('p', null, '正在点灯，酒馆马上开门……'));
      log.appendChild(loading);
      return;
    }
    if (!state.chat.length) {
      const empty = h('div', 'tt-chat-empty');
      empty.appendChild(h('span', 'tt-chat-empty-mark', '✦'));
      empty.appendChild(h('p', 'tt-chat-empty-title', '炉火已生，桌边安静。'));
      empty.appendChild(h('p', 'tt-chat-empty-text', '从第一句话开始吧。认领了英雄就可以以角色的身份开口；场外的话也不会被记进故事里。'));
      log.appendChild(empty);
      return;
    }
    const ordered = state.chat.slice().reverse();
    for (const m of ordered) log.appendChild(chatRow(m));
    state.chatFresh.clear();
    if (forceBottom || nearBottom) scrollChatToBottom();
  }

  function renderChatPeople() {
    if (!els.tavernPeople) return;
    const seats = clear(els.tavernPeople);
    renderSeats(seats);
    if (els.tavernPeopleNote) {
      const total = state.players.length + (state.gmKnown && state.gmOnline ? 1 : 0);
      els.tavernPeopleNote.textContent = total ? '桌边共 ' + total + ' 人。' : '还没有人入座。';
    }
  }

  /* -------------------------------- stage -------------------------------- */

  function normalizeStage(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const portraits = {};
    const rawPortraits = raw.portraits && typeof raw.portraits === 'object' ? raw.portraits : {};
    Object.keys(rawPortraits).forEach(function (heroId) {
      const url = safeAssetUrl(rawPortraits[heroId]);
      if (heroId && url) portraits[String(heroId)] = url;
    });
    const npcPortraits = {};
    const rawNpc = raw.npcPortraits && typeof raw.npcPortraits === 'object' ? raw.npcPortraits : {};
    Object.keys(rawNpc).forEach(function (name) {
      const url = safeAssetUrl(rawNpc[name]);
      if (name && url) npcPortraits[String(name)] = url;
    });
    let cg = null;
    if (raw.cg && typeof raw.cg === 'object') {
      const url = safeAssetUrl(raw.cg.url);
      if (url) cg = { url: url, title: str(raw.cg.title), caption: str(raw.cg.caption) };
    }
    const background = raw.background ? safeAssetUrl(raw.background) : '';
    return {
      background: background || null,
      cg: cg,
      activeNpc: raw.activeNpc ? String(raw.activeNpc) : null,
      portraits: portraits,
      npcPortraits: npcPortraits,
      updatedAt: raw.updatedAt != null ? raw.updatedAt : null
    };
  }

  function applyStageData(raw) {
    const next = normalizeStage(raw);
    state.stage = next;
    state.stageLoaded = true;
    const cgUrl = next && next.cg ? next.cg.url : '';
    if (!cgUrl) state.stageCgDismissed = null;
    else if (state.stageCgDismissed && state.stageCgDismissed !== cgUrl) state.stageCgDismissed = null;
    renderStage();
  }

  function handleStage(data) {
    applyStageData(data);
  }

  function latestStageMessages() {
    const found = { speech: null, bubble: null };
    for (let i = 0; i < state.chat.length; i++) {
      const m = state.chat[i];
      if (!m || typeof m !== 'object') continue;
      const kind = String(m.kind || '');
      if (!found.bubble && (kind === 'ic' || kind === 'npc' || kind === 'gm')) found.bubble = m;
      if (!found.speech && (kind === 'ic' || kind === 'npc')) found.speech = m;
      if (found.bubble && found.speech) break;
    }
    return found;
  }

  function showStageNote(message, isError) {
    if (!els.stageNote) return;
    if (state.stageNoteTimer) {
      window.clearTimeout(state.stageNoteTimer);
      state.stageNoteTimer = null;
    }
    els.stageNote.textContent = message || '';
    els.stageNote.classList.toggle('is-show', !!message);
    els.stageNote.classList.toggle('is-error', !!isError);
    if (message) {
      state.stageNoteTimer = window.setTimeout(function () {
        state.stageNoteTimer = null;
        if (!els.stageNote) return;
        els.stageNote.classList.remove('is-show');
        els.stageNote.textContent = '';
      }, isError ? 5200 : 3200);
    }
  }

  function renderStageCast(stage, latest, cgVisible) {
    const cast = els.stageCast;
    if (!cast) return;
    if (cgVisible) {
      if (cast.dataset.sig !== 'cg') {
        clear(cast);
        cast.dataset.sig = 'cg';
      }
      return;
    }
    const actors = [];
    heroList().forEach(function (hero) {
      const heroId = String(hero.id);
      const url = stage && stage.portraits ? stage.portraits[heroId] : '';
      if (!url) return;
      actors.push({
        key: 'hero:' + heroId,
        url: url,
        name: str(hero.name) || '英雄',
        npc: false,
        speaking: !!(latest.speech && String(latest.speech.kind) === 'ic' && String(latest.speech.heroId) === heroId)
      });
    });
    const npcName = stage && stage.activeNpc ? String(stage.activeNpc) : '';
    const npcUrl = npcName && stage && stage.npcPortraits ? stage.npcPortraits[npcName] : '';
    if (npcName && npcUrl) {
      actors.push({
        key: 'npc:' + npcName,
        url: npcUrl,
        name: npcName,
        npc: true,
        speaking: !!(latest.speech && String(latest.speech.kind) === 'npc' && String(latest.speech.name) === npcName)
      });
    }
    const sig = JSON.stringify(actors);
    if (cast.dataset.sig === sig) return;
    cast.dataset.sig = sig;
    clear(cast);
    actors.forEach(function (item) {
      const actor = h('div', 'tt-stage-actor' + (item.speaking ? ' is-speaking' : '') + (item.npc ? ' is-npc' : ''));
      const img = h('img');
      img.src = item.url;
      img.alt = '';
      img.draggable = false;
      img.addEventListener('error', function () { actor.remove(); });
      actor.appendChild(img);
      actor.appendChild(h('span', 'tt-stage-actor-name', item.name));
      cast.appendChild(actor);
    });
  }

  function renderStage() {
    if (!els.stageFrame) return;
    const stage = state.stage;
    const cg = stage && stage.cg ? stage.cg : null;
    const cgVisible = !!(cg && state.stageCgDismissed !== cg.url);
    const bg = stage && stage.background ? stage.background : '';
    const latest = latestStageMessages();
    const myHeroId = state.you && state.you.heroId ? String(state.you.heroId) : '';
    const hasPortrait = !!(stage && (
      Object.keys(stage.portraits).some(function (heroId) {
        return heroList().some(function (hero) { return String(hero.id) === String(heroId); });
      }) ||
      (stage.activeNpc && stage.npcPortraits && stage.npcPortraits[stage.activeNpc])
    ));
    if (els.stageEmptyText) {
      els.stageEmptyText.textContent = state.stageLoaded ? 'GM 还没有布置舞台。' : '正在布置舞台……';
    }
    const hasScene = !!(bg || cg || hasPortrait);
    els.stageFrame.classList.toggle('has-scene', hasScene);
    if (els.stageBg && els.stageBg.dataset.url !== bg) {
      els.stageBg.dataset.url = bg;
      els.stageBg.style.backgroundImage = bg ? 'url("' + bg + '")' : 'none';
    }
    if (els.stageCg && els.stageCgImg) {
      if (cg && cgVisible) {
        if (els.stageCgImg.getAttribute('src') !== cg.url) els.stageCgImg.setAttribute('src', cg.url);
        els.stageCgImg.alt = cg.title || 'CG';
        els.stageCgBg.style.backgroundImage = 'url("' + cg.url + '")';
        els.stageCg.hidden = false;
      } else {
        els.stageCg.hidden = true;
        els.stageCgImg.removeAttribute('src');
        els.stageCgBg.style.backgroundImage = 'none';
      }
    }
    if (els.stageCgZoom) els.stageCgZoom.hidden = !(cg && cgVisible);
    if (els.stageCgToggle) {
      els.stageCgToggle.hidden = !cg;
      els.stageCgToggle.textContent = cgVisible ? '收起 CG' : '展开 CG';
    }
    const showCaption = !!(cg && cgVisible && (cg.title || cg.caption));
    if (els.stageCaption) {
      els.stageCaption.hidden = !showCaption;
      if (showCaption) {
        els.stageCaptionTitle.textContent = cg.title;
        els.stageCaptionText.textContent = cg.caption;
      }
    }
    renderStageCast(stage, latest, cgVisible);
    const bubble = latest.bubble && !cgVisible && hasScene ? latest.bubble : null;
    els.stageFrame.classList.toggle('has-bubble', !!bubble);
    if (els.stageBubble) {
      if (bubble) {
        const kind = String(bubble.kind || '');
        const name = kind === 'gm' ? 'GM 旁白'
          : kind === 'npc' ? (str(bubble.name) || 'NPC')
            : (str(bubble.heroName) || str(bubble.name) || '英雄');
        els.stageBubbleName.textContent = name;
        els.stageBubbleText.textContent = str(bubble.text);
        els.stageBubble.classList.toggle('is-gm', kind === 'gm');
        els.stageBubble.hidden = false;
        els.stageBubble.setAttribute('aria-hidden', 'false');
      } else {
        els.stageBubble.hidden = true;
        els.stageBubble.setAttribute('aria-hidden', 'true');
      }
    }
    if (els.stagePortraitBtn) {
      const canUpload = !!(state.joined && myHeroId);
      els.stagePortraitBtn.hidden = !canUpload;
      els.stagePortraitBtn.disabled = state.stageUploading;
      if (canUpload) {
        const hasMine = !!(stage && stage.portraits && stage.portraits[myHeroId]);
        els.stagePortraitBtn.textContent = state.stageUploading ? '上传中…' : (hasMine ? '更换我的立绘' : '上传立绘');
        els.stagePortraitBtn.title = hasMine ? '换一张你认领英雄的立绘' : '为你认领的英雄上传一张立绘';
      }
    }
  }

  function compressStageImage(file, options) {
    const opts = options || {};
    const maxSide = opts.maxSide || 1000;
    const maxBytes = opts.maxBytes || (1150 * 1024);
    let quality = opts.quality || 0.86;
    return new Promise(function (resolve, reject) {
      const objectUrl = URL.createObjectURL(file);
      const img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(objectUrl);
        const naturalW = img.naturalWidth || img.width;
        const naturalH = img.naturalHeight || img.height;
        if (!naturalW || !naturalH) {
          reject(new Error('这张图片无法读取。'));
          return;
        }
        const baseScale = Math.min(1, maxSide / Math.max(naturalW, naturalH));
        let shrink = 1;
        let attempt = 0;
        const step = function () {
          attempt += 1;
          const scale = baseScale * shrink;
          const cw = Math.max(1, Math.round(naturalW * scale));
          const ch = Math.max(1, Math.round(naturalH * scale));
          const canvas = document.createElement('canvas');
          canvas.width = cw;
          canvas.height = ch;
          const ctx = canvas.getContext('2d');
          if (!ctx || typeof canvas.toBlob !== 'function') {
            reject(new Error('浏览器无法压缩这张图片，请换一个浏览器再试。'));
            return;
          }
          try {
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(img, 0, 0, cw, ch);
          } catch (err) {
            reject(new Error('这张图片无法处理，请换一张再试。'));
            return;
          }
          const toBlob = function (type, q) {
            return new Promise(function (done) { canvas.toBlob(done, type, q); });
          };
          toBlob('image/webp', quality).then(function (blob) {
            if (blob && blob.type === 'image/webp') return { blob: blob, type: 'image/webp' };
            return toBlob('image/png').then(function (png) {
              return png ? { blob: png, type: 'image/png' } : null;
            });
          }).then(function (out) {
            if (!out || !out.blob) {
              reject(new Error('浏览器无法压缩这张图片，请换一张再试。'));
              return;
            }
            if (out.blob.size <= maxBytes || attempt >= 8 || cw <= 260) {
              if (out.blob.size > maxBytes) reject(new Error('这张图片压缩后仍然太大，请换一张小一点的。'));
              else resolve({ blob: out.blob, type: out.type });
              return;
            }
            quality = Math.max(0.58, quality - 0.08);
            shrink *= 0.86;
            step();
          }).catch(function () {
            reject(new Error('浏览器无法压缩这张图片，请换一张再试。'));
          });
        };
        step();
      };
      img.onerror = function () {
        URL.revokeObjectURL(objectUrl);
        reject(new Error('这张图片无法读取。'));
      };
      img.src = objectUrl;
    });
  }

  async function uploadStagePortrait() {
    const input = els.stagePortraitFile;
    const file = input && input.files && input.files[0];
    if (input) input.value = '';
    if (!file || state.stageUploading) return;
    if (!state.joined || !state.you || !state.you.heroId) {
      showStageNote('先认领一位英雄，才能上传立绘。', true);
      return;
    }
    const type = String(file.type || '').toLowerCase();
    if (['image/png', 'image/jpeg', 'image/webp'].indexOf(type) === -1) {
      showStageNote('只支持 PNG、JPEG 或 WebP 图片。', true);
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      showStageNote('原图不能超过 12 MB，请先压缩一下。', true);
      return;
    }
    state.stageUploading = true;
    renderStage();
    showStageNote('正在压缩并上传立绘……');
    let compressed;
    try {
      compressed = await compressStageImage(file, { maxSide: 1000, maxBytes: 1150 * 1024, quality: 0.86 });
    } catch (err) {
      state.stageUploading = false;
      renderStage();
      showStageNote((err && err.message) || '这张图片处理失败。', true);
      return;
    }
    const uploadUrl = '/api/asset?code=' + encodeURIComponent(state.code) +
      '&token=' + encodeURIComponent(state.token) +
      '&kind=portrait&heroId=' + encodeURIComponent(state.you.heroId);
    let res;
    try {
      const response = await fetch(uploadUrl, {
        method: 'POST',
        headers: { 'Content-Type': compressed.type },
        body: compressed.blob
      });
      let data = null;
      try { data = await response.json(); } catch (err) { data = null; }
      res = { ok: response.ok, status: response.status, data: data || {} };
    } catch (err) {
      res = { ok: false, status: 0, data: { error: '网络中断，立绘没有传上去。' } };
    }
    state.stageUploading = false;
    if (!res.ok) {
      renderStage();
      showStageNote((res.data && res.data.error) || ('上传失败（HTTP ' + res.status + '）。'), true);
      return;
    }
    if (res.data && res.data.stage) applyStageData(res.data.stage);
    else renderStage();
    showStageNote('立绘已更新。');
  }

  function toggleStageCg() {
    const cg = state.stage && state.stage.cg;
    if (!cg) return;
    state.stageCgDismissed = state.stageCgDismissed === cg.url ? null : cg.url;
    renderStage();
  }

  function openStageLightbox() {
    const cg = state.stage && state.stage.cg;
    if (!cg || !els.stageLightbox) return;
    if (els.stageLightbox.open) return;
    els.stageLightboxImg.src = cg.url;
    els.stageLightboxImg.alt = cg.title || 'CG';
    els.stageLightboxTitle.textContent = cg.title || 'CG';
    els.stageLightboxText.textContent = cg.caption || '';
    try { els.stageLightbox.showModal(); } catch (err) { /* ignore */ }
  }

  function closeStageLightbox() {
    if (els.stageLightbox && els.stageLightbox.open) {
      try { els.stageLightbox.close(); } catch (err) { /* ignore */ }
    }
  }

  function onTabKey(ev) {
    if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight' && ev.key !== 'Home' && ev.key !== 'End') return;
    ev.preventDefault();
    const next = (ev.key === 'ArrowLeft' || ev.key === 'Home') ? 'table' : 'tavern';
    setTableView(next);
    const target = next === 'table' ? els.tabTable : els.tabTavern;
    if (target && typeof target.focus === 'function') target.focus();
  }

  /* ------------------------------- my hero -------------------------------- */

  const REQUEST_FIELD_LABELS = { hp: '生命 HP', mp: '精神 MP', ip: '道具点 IP', fp: '物语点 FP' };
  const REQUEST_STATUS_LABELS = { pending: '等待 GM 确认', approved: '已生效', rejected: '未同意', cancelled: '已取消' };
  const REQUEST_PENDING_LIMIT = 3;

  function resetHeroState() {
    state.myHero = null;
    state.myHeroLoaded = false;
    state.myRequests = [];
    state.myRequestsLoaded = false;
    state.heroRequestSending = false;
    state.heroRequestError = '';
    if (els.myHeroPanel) els.myHeroPanel.hidden = true;
    if (els.myHeroLoading) els.myHeroLoading.hidden = true;
    if (els.myHeroBody) els.myHeroBody.hidden = true;
    if (els.myHeroState) { els.myHeroState.hidden = true; els.myHeroState.textContent = ''; }
    if (els.myRequestList) clear(els.myRequestList);
    if (els.myRequestError) { els.myRequestError.hidden = true; clear(els.myRequestError); }
    if (els.myRequestPreview) els.myRequestPreview.textContent = '';
    if (els.myRequestDelta) els.myRequestDelta.value = '';
    if (els.myRequestNote) els.myRequestNote.value = '';
    if (els.myRequestField) els.myRequestField.value = 'hp';
    if (els.myRequestCount) { els.myRequestCount.hidden = true; els.myRequestCount.textContent = ''; }
    if (els.myHeroDetails) els.myHeroDetails.open = false;
  }

  function signedNum(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return '—';
    return (n > 0 ? '+' : '') + str(n);
  }

  function safeDerive(sheet) {
    try { return FU.deriveHero(sheet); } catch (err) { return {}; }
  }

  function setHeroRequestError(message) {
    state.heroRequestError = message || '';
    if (!els.myRequestError) return;
    clear(els.myRequestError);
    els.myRequestError.hidden = !state.heroRequestError;
    if (state.heroRequestError) els.myRequestError.textContent = state.heroRequestError;
  }

  function myHeroSheet() {
    const mine = state.you && state.you.heroId ? String(state.you.heroId) : '';
    if (!mine || !state.myHero || !state.myHero.sheet) return null;
    if (String(state.myHero.heroId || '') !== mine) return null;
    return state.myHero.sheet;
  }

  function myHeroSnapshot() {
    const heroId = state.you && state.you.heroId ? String(state.you.heroId) : '';
    if (!heroId) return null;
    return heroList().find(function (hero) { return hero && String(hero.id) === heroId; }) || null;
  }

  function myHeroCombatUnit() {
    const heroId = state.you && state.you.heroId ? String(state.you.heroId) : '';
    const combat = state.snapshot && state.snapshot.combat;
    if (!heroId || !combat || !Array.isArray(combat.units)) return null;
    return combat.units.find(function (unit) {
      return unit && unit.kind !== 'foe' && unit.side !== 'foe' && unit.refId != null && String(unit.refId) === heroId;
    }) || null;
  }

  function myHeroLiveValue(field, sheet) {
    const unit = myHeroCombatUnit();
    const snap = myHeroSnapshot();
    const derived = safeDerive(sheet);
    const maxKey = field === 'hp' ? 'maxHp' : field === 'mp' ? 'maxMp' : field === 'ip' ? 'maxIp' : null;
    let cur = 0;
    if (unit && unit[field] != null) cur = Number(unit[field]) || 0;
    else if (snap && snap.state && snap.state[field] != null) cur = Number(snap.state[field]) || 0;
    else if (sheet && sheet.state && sheet.state[field] != null) cur = Number(sheet.state[field]) || 0;
    let max = field === 'fp' ? 99 : (maxKey && derived[maxKey] != null ? Number(derived[maxKey]) : 0);
    if (field === 'hp' && unit && unit.maxHp != null) max = Number(unit.maxHp) || max;
    if (field === 'mp' && unit && unit.maxMp != null) max = Number(unit.maxMp) || max;
    if (field === 'ip' && unit && unit.maxIp != null) max = Number(unit.maxIp) || max;
    if (!Number.isFinite(max) || max < 0) max = 0;
    if (!Number.isFinite(cur)) cur = 0;
    return { cur: cur, max: max, unit: unit };
  }

  function requestFieldLabel(field) {
    return REQUEST_FIELD_LABELS[field] || str(field);
  }

  function requestStatusLabel(status) {
    return REQUEST_STATUS_LABELS[status] || str(status);
  }

  function handleHero(data) {
    applyHeroData(data, false);
  }

  function applyHeroData(data, quiet) {
    const sheet = data && data.sheet && typeof data.sheet === 'object' ? data.sheet : null;
    const heroId = data && data.heroId != null ? String(data.heroId) : '';
    const heroName = data && data.heroName != null ? String(data.heroName) : (sheet && sheet.name ? String(sheet.name) : '');
    state.myHero = sheet && heroId ? { heroId: heroId, heroName: heroName, sheet: sheet } : null;
    state.myHeroLoaded = true;
    let claimChanged = false;
    if (state.you) {
      const current = state.you.heroId ? String(state.you.heroId) : '';
      if (current !== heroId) {
        state.you.heroId = heroId || null;
        state.you.heroName = heroId ? (heroName || null) : null;
        claimChanged = true;
      } else if (heroId && heroName && state.you.heroName !== heroName) {
        state.you.heroName = heroName;
        claimChanged = true;
      }
      const self = state.players.find(function (p) {
        return p && state.you && String(p.id) === String(state.you.id);
      });
      if (self) {
        self.heroId = state.you.heroId;
        self.heroName = state.you.heroName;
      }
    }
    if (quiet) return;
    if (claimChanged && state.joined) renderAll();
    else renderMyHero();
  }

  function applyRequestHistory(list, quiet) {
    state.myRequests = asArray(list).filter(function (item) { return item && typeof item === 'object'; }).slice(0, 40);
    state.myRequestsLoaded = true;
    if (quiet) return;
    renderMyHeroRequests();
    updateMyHeroRequestUI();
  }

  function upsertMyRequest(req) {
    if (!req || typeof req !== 'object' || req.id == null) return;
    if (state.you && req.playerId != null && String(req.playerId) !== String(state.you.id)) return;
    state.myRequests = state.myRequests.filter(function (item) { return String(item.id) !== String(req.id); });
    state.myRequests.unshift(req);
    if (state.myRequests.length > 40) state.myRequests.length = 40;
    state.myRequestsLoaded = true;
    renderMyHeroRequests();
    updateMyHeroRequestUI();
  }

  function handleRequests(data) {
    if (!data) return;
    if (data.history && Array.isArray(data.requests)) applyRequestHistory(data.requests, false);
    else if (data.request) upsertMyRequest(data.request);
  }

  function handleRequest(data) {
    if (data && data.request) upsertMyRequest(data.request);
  }

  function renderMyHero() {
    if (!els.myHeroPanel) return;
    const heroId = state.you && state.you.heroId ? String(state.you.heroId) : '';
    if (!state.joined || !heroId) {
      els.myHeroPanel.hidden = true;
      if (els.myHeroBody) els.myHeroBody.hidden = true;
      if (els.myHeroLoading) els.myHeroLoading.hidden = true;
      return;
    }
    els.myHeroPanel.hidden = false;
    const sheet = myHeroSheet();
    if (!sheet) {
      if (els.myHeroBody) els.myHeroBody.hidden = true;
      if (els.myHeroLoading) {
        els.myHeroLoading.hidden = false;
        const label = els.myHeroLoading.querySelector('span:last-child');
        if (label) label.textContent = state.myHeroLoaded
          ? '还没有收到这位英雄的角色卡；GM 更新牌桌后会自动出现。'
          : '正在从 GM 那里领取你的角色卡……';
      }
      if (els.myHeroNote) els.myHeroNote.textContent = state.myHeroLoaded
        ? '角色卡尚未同步，请等 GM 把英雄推到牌桌上。'
        : '认领英雄后，这里会出现只有你能看到的完整角色卡。';
      if (els.myHeroState) {
        els.myHeroState.hidden = false;
        els.myHeroState.textContent = state.myHeroLoaded ? '尚未同步' : '领取中';
      }
      return;
    }
    if (els.myHeroLoading) els.myHeroLoading.hidden = true;
    if (els.myHeroBody) els.myHeroBody.hidden = false;
    if (els.myHeroNote) els.myHeroNote.textContent = '只有你能看到这份完整角色卡；GM 的私密笔记不会同步到这里。';
    const unit = myHeroCombatUnit();
    if (els.myHeroState) {
      els.myHeroState.hidden = false;
      els.myHeroState.textContent = unit ? (unit.alive === false ? '冲突中 · 已倒下' : '冲突中') : '角色卡已同步';
    }
    renderMyHeroHead(sheet);
    renderMyHeroVitals(sheet);
    renderMyHeroSheet(sheet);
    renderMyHeroRequests();
    updateMyHeroRequestUI();
  }

  function renderMyHeroHead(sheet) {
    const host = els.myHeroHead;
    if (!host) return;
    clear(host);
    const derived = safeDerive(sheet);
    const row = h('div', 'tt-my-head');
    const sigil = h('span', 'tt-sigil');
    sigil.setAttribute('aria-hidden', 'true');
    sigil.textContent = firstChar(sheet.name);
    const title = h('div', 'tt-my-title');
    const nameRow = h('div', 'tt-my-name');
    nameRow.appendChild(h('span', 'tt-my-name-text', str(sheet.name) || '无名英雄'));
    title.appendChild(nameRow);
    const metaBits = [str(sheet.identity), str(sheet.origin), sheet.theme ? '主题「' + str(sheet.theme) + '」' : ''].filter(Boolean);
    if (metaBits.length) title.appendChild(h('p', 'tt-my-identity', metaBits.join(' · ')));
    const chips = h('div', 'tt-my-chips');
    chips.appendChild(h('span', 'tt-chip tt-chip-gold', '等级 ' + (derived.level != null ? str(derived.level) : '—')));
    for (const cls of asArray(derived.classes)) {
      if (!cls || !cls.name) continue;
      chips.appendChild(h('span', 'tt-chip tt-chip-forest', str(cls.name) + (cls.level != null ? ' Lv.' + str(cls.level) : '')));
    }
    title.appendChild(chips);
    add(row, sigil, title);
    host.appendChild(row);
  }

  function renderMyHeroVitals(sheet) {
    const host = els.myHeroVitals;
    if (!host) return;
    clear(host);
    const derived = safeDerive(sheet);
    const defs = [
      { key: 'hp', label: '生命 HP', foot: '危机 ' + (derived.crisis != null ? str(derived.crisis) : '—') },
      { key: 'mp', label: '精神 MP', foot: '施法资源' },
      { key: 'ip', label: '道具点 IP', foot: '道具与装备' },
      { key: 'fp', label: '物语点 FP', foot: '上限 99' }
    ];
    for (const def of defs) {
      const live = myHeroLiveValue(def.key, sheet);
      const tile = h('div', 'tt-my-vital tt-my-vital-' + def.key);
      const pct = live.max > 0 ? Math.max(0, Math.min(100, (live.cur / live.max) * 100)) : 0;
      if (def.key === 'hp' && derived.crisis != null && live.cur > 0 && live.cur <= Number(derived.crisis)) tile.classList.add('is-low');
      if (def.key === 'hp' && live.cur <= 0) tile.classList.add('is-low');
      const top = h('div', 'tt-my-vital-top');
      top.appendChild(h('span', 'tt-my-vital-label', def.label));
      const num = h('span', 'tt-my-vital-num');
      num.appendChild(h('b', null, str(live.cur)));
      num.appendChild(h('span', null, '/ ' + str(live.max)));
      top.appendChild(num);
      tile.appendChild(top);
      const bar = h('div', 'tt-my-vital-bar');
      const fill = h('span', 'tt-my-vital-fill');
      fill.style.width = pct.toFixed(1) + '%';
      bar.appendChild(fill);
      tile.appendChild(bar);
      tile.appendChild(h('span', 'tt-my-vital-foot', def.foot));
      host.appendChild(tile);
    }
    if (els.myHeroVitalsNote) {
      const unit = myHeroCombatUnit();
      els.myHeroVitalsNote.textContent = unit
        ? '当前处于冲突中：这里的数值来自冲突单位。资源申请仍由 GM 批准，批准后会同步到冲突与角色卡。'
        : '当前数值来自牌桌快照；资源申请由 GM 批准后才会生效。';
    }
  }

  function addSheetSection(host, title) {
    const sec = h('section', 'tt-sheet-section');
    sec.appendChild(h('h4', null, title));
    host.appendChild(sec);
    return sec;
  }

  function addSheetFold(host, summaryNodes, bodyNodes) {
    const fold = h('details', 'tt-sheet-fold');
    const summary = h('summary');
    for (const node of asArray(summaryNodes)) {
      if (node == null) continue;
      summary.appendChild(typeof node === 'string' ? document.createTextNode(node) : node);
    }
    fold.appendChild(summary);
    const body = h('div', 'tt-sheet-fold-body');
    for (const node of asArray(bodyNodes)) {
      if (node == null) continue;
      body.appendChild(typeof node === 'string' ? document.createTextNode(node) : node);
    }
    fold.appendChild(body);
    host.appendChild(fold);
    return fold;
  }

  function renderMyHeroSheet(sheet) {
    const host = els.myHeroSheet;
    if (!host) return;
    clear(host);
    const derived = safeDerive(sheet);

    const attrSec = addSheetSection(host, '属性与数值');
    const attrGrid = h('div', 'tt-attr-grid');
    for (const attr of ATTRS) {
      const die = dieOf(sheet.attrs && sheet.attrs[attr.key]);
      const tile = h('div', 'tt-attr');
      add(tile, h('span', 'tt-attr-name', attr.name), h('span', 'tt-attr-die', die ? 'd' + die : '—'), h('span', 'tt-attr-key', attr.en));
      attrGrid.appendChild(tile);
    }
    attrSec.appendChild(attrGrid);
    const quick = h('div', 'tt-my-quick');
    const quickItems = [
      ['物防', derived.pdef != null ? str(derived.pdef) : '—'],
      ['魔防', derived.mdef != null ? str(derived.mdef) : '—'],
      ['先攻', signedNum(derived.init)],
      ['危机', derived.crisis != null ? str(derived.crisis) : '—'],
      ['钱包', derived.wallet != null ? str(derived.wallet) + ' z' : '—']
    ];
    for (const item of quickItems) {
      const chip = h('span', 'tt-chip tt-chip-muted');
      chip.appendChild(document.createTextNode(item[0] + ' '));
      chip.appendChild(h('b', null, item[1]));
      quick.appendChild(chip);
    }
    attrSec.appendChild(quick);
    if (derived.training && derived.training.length) {
      attrSec.appendChild(h('p', 'tt-sheet-note', '受训：' + derived.training.join('、')));
    } else {
      attrSec.appendChild(h('p', 'tt-sheet-note', '尚无装备训练。'));
    }

    const combatSec = addSheetSection(host, '战斗档案');
    let profiles = [];
    try { profiles = FU.heroAttackProfiles(sheet); } catch (err) { profiles = []; }
    for (const profile of asArray(profiles)) {
      const row = h('div', 'tt-sheet-row');
      const main = h('div', 'tt-sheet-row-main');
      const title = h('div', 'tt-sheet-row-title');
      title.appendChild(h('span', null, str(profile.name) || '攻击'));
      const kindMeta = {
        weapon: ['武器', 'blue'], spell: ['法术', 'gold'], unarmed: ['徒手', 'muted'],
        basic: ['基础攻击', 'wine'], special: ['特殊动作', 'wine']
      }[profile.kind] || ['攻击', 'muted'];
      title.appendChild(h('span', 'tt-sheet-tag is-' + kindMeta[1], kindMeta[0]));
      main.appendChild(title);
      const bits = [asArray(profile.attrKeys).join(' + ') || '—', '命中 ' + signedNum(profile.hitBonus)];
      if (profile.resource === 'mp') bits.push('削减 MP ' + signedNum(profile.hrBonus));
      else if (profile.noDamage) bits.push('无直接伤害');
      else {
        bits.push('伤害 ' + signedNum(profile.hrBonus) + ' · ' + (str(profile.damageType) || '物理'));
        bits.push(profile.defenseType === 'mdef' ? '对抗魔防' : '对抗物防');
      }
      main.appendChild(h('div', 'tt-sheet-row-sub', bits.join(' · ')));
      row.appendChild(main);
      const badgeText = profile.noDamage ? '特殊' : (profile.resource === 'mp' ? 'MP' : (str(profile.damageType) || '伤害'));
      row.appendChild(h('span', 'tt-sheet-tag is-' + (profile.noDamage ? 'muted' : (profile.resource === 'mp' ? 'blue' : 'gold')), badgeText));
      combatSec.appendChild(row);
    }
    combatSec.appendChild(h('p', 'tt-sheet-subhead', '已习得法术'));
    const spells = asArray(sheet.spells).map(function (name) {
      try { return FU.spellByName && FU.spellByName.get(name); } catch (err) { return null; }
    }).filter(Boolean);
    if (spells.length) {
      for (const spell of spells) {
        const summaryNodes = [
          h('span', 'tt-sheet-fold-name', str(spell.name) || '法术'),
          h('span', 'tt-sheet-tag is-gold', str(spell.school) || '法术'),
          h('span', 'tt-sheet-tag is-blue', 'MP ' + str(spell.mpText != null ? spell.mpText : spell.mp)),
          spell.attack ? h('span', 'tt-sheet-tag is-wine', '攻击') : null
        ];
        const bodyNodes = [
          h('p', 'tt-sheet-fold-meta', '目标：' + str(spell.target || '—') + ' · 持续：' + str(spell.duration || '—')),
          h('p', 'tt-sheet-desc', str(spell.description || ''))
        ];
        addSheetFold(combatSec, summaryNodes, bodyNodes);
      }
    } else {
      combatSec.appendChild(h('p', 'tt-sheet-empty', '还没有习得法术。'));
    }

    const gearSec = addSheetSection(host, '装备');
    let gearCount = 0;
    function addGearRow(tagText, tagClass, itemName, metaText) {
      gearCount += 1;
      const row = h('div', 'tt-sheet-row');
      const main = h('div', 'tt-sheet-row-main');
      const title = h('div', 'tt-sheet-row-title');
      title.appendChild(h('span', null, str(itemName) || '未装备'));
      title.appendChild(h('span', 'tt-sheet-tag is-' + tagClass, tagText));
      main.appendChild(title);
      if (metaText) main.appendChild(h('div', 'tt-sheet-row-sub', metaText));
      row.appendChild(main);
      gearSec.appendChild(row);
    }
    for (const weapon of asArray(derived.weapons)) {
      if (!weapon || !weapon.name) continue;
      const meta = [weapon.cost != null ? weapon.cost + ' z' : '', weapon.hands === 2 ? '双手' : '', str(weapon.range || '')].filter(Boolean).join(' · ');
      addGearRow('武器', 'blue', weapon.name, meta);
    }
    if (derived.armorName) addGearRow('防具', 'gold', derived.armorName, derived.armor && derived.armor.cost != null ? derived.armor.cost + ' z' : '');
    if (derived.shieldName) addGearRow('盾牌', 'wine', derived.shieldName, derived.shield && derived.shield.cost != null ? derived.shield.cost + ' z' : '');
    if (derived.accessoryName) addGearRow('饰品', 'forest', derived.accessoryName, derived.accessory && derived.accessory.cost != null ? derived.accessory.cost + ' z' : '');
    for (const item of asArray(derived.customItems)) {
      if (item && item.name) addGearRow('自制', 'gold', item.name, '');
    }
    if (!gearCount) gearSec.appendChild(h('p', 'tt-sheet-empty', '还没有记录装备。'));

    const bondSec = addSheetSection(host, '羁绊');
    const bonds = asArray(sheet.bonds).filter(function (bond) { return bond && bond.name; });
    if (bonds.length) {
      for (const bond of bonds) {
        const row = h('div', 'tt-sheet-row tt-sheet-bond');
        const main = h('div', 'tt-sheet-row-main');
        main.appendChild(h('div', 'tt-sheet-row-title', str(bond.name)));
        const emos = asArray(bond.emotions).filter(Boolean);
        const emoRow = h('div', 'tt-my-quick');
        if (emos.length) {
          for (const emotion of emos) emoRow.appendChild(h('span', 'tt-chip tt-chip-wine', str(emotion)));
        } else {
          emoRow.appendChild(h('span', 'tt-sheet-empty', '尚未选择情感'));
        }
        main.appendChild(emoRow);
        row.appendChild(main);
        bondSec.appendChild(row);
      }
    } else {
      bondSec.appendChild(h('p', 'tt-sheet-empty', '还没有羁绊。'));
    }

    const abilitySec = addSheetSection(host, '英雄技能与奇能');
    function addNamedFold(list, lookup, emptyText) {
      if (!list.length) {
        abilitySec.appendChild(h('p', 'tt-sheet-empty', emptyText));
        return;
      }
      for (const entry of list) {
        const name = typeof entry === 'string' ? entry : (entry && entry.name ? String(entry.name) : '');
        if (!name) continue;
        let item = null;
        try { item = lookup && lookup.get ? lookup.get(name) : null; } catch (err) { item = null; }
        const summaryNodes = [h('span', 'tt-sheet-fold-name', item && item.name ? str(item.name) : name)];
        if (item && item.source) summaryNodes.push(h('span', 'tt-sheet-tag is-gold', str(item.source)));
        const bodyNodes = [];
        if (item && item.prerequisite) bodyNodes.push(h('p', 'tt-sheet-fold-meta', '前提：' + str(item.prerequisite)));
        bodyNodes.push(h('p', 'tt-sheet-desc', item && item.content ? str(item.content) : '资料库里没有找到这项内容的详细说明。'));
        addSheetFold(abilitySec, summaryNodes, bodyNodes);
      }
    }
    abilitySec.appendChild(h('p', 'tt-sheet-subhead', '英雄技能'));
    addNamedFold(asArray(sheet.heroicSkills), FU.heroSkillByName, '还没有英雄技能。');
    abilitySec.appendChild(h('p', 'tt-sheet-subhead', '奇能'));
    const quirkLookup = new Map(FU.quirkByName);
    asArray(sheet.customQuirks).forEach(function (q) {
      try {
        const entry = FU.customQuirkEntry(q);
        if (entry && entry.name) quirkLookup.set(entry.name, entry);
      } catch (err) { /* malformed custom quirk */ }
    });
    addNamedFold(asArray(sheet.quirks), quirkLookup, '还没有奇能。');

    const arcana = asArray(sheet.arcana).filter(function (item) { return item && item.name; });
    if (arcana.length) {
      const arcSec = addSheetSection(host, '阿尔卡纳');
      for (const item of arcana) {
        const summaryNodes = [h('span', 'tt-sheet-fold-name', str(item.name))];
        if (item.active) summaryNodes.push(h('span', 'tt-sheet-tag is-gold', '显化中'));
        const bodyNodes = [];
        if (item.domains) bodyNodes.push(h('p', 'tt-sheet-fold-meta', '领域：' + str(item.domains)));
        if (item.merge) bodyNodes.push(h('p', 'tt-sheet-desc', str(item.merge)));
        if (item.dismiss) bodyNodes.push(h('p', 'tt-sheet-desc', str(item.dismiss)));
        addSheetFold(arcSec, summaryNodes, bodyNodes);
      }
    }

    const inventions = asArray(sheet.inventions).filter(function (item) { return item && item.name; });
    if (inventions.length) {
      const invSec = addSheetSection(host, '造物');
      for (const item of inventions) {
        const summaryNodes = [h('span', 'tt-sheet-fold-name', str(item.name))];
        if (item.required) summaryNodes.push(h('span', 'tt-sheet-tag is-muted', '进度 ' + (Number(item.progress) || 0) + '/' + item.required));
        const bodyNodes = [];
        if (item.effect) bodyNodes.push(h('p', 'tt-sheet-desc', str(item.effect)));
        if (item.flaw) bodyNodes.push(h('p', 'tt-sheet-desc', '缺陷：' + str(item.flaw)));
        addSheetFold(invSec, summaryNodes, bodyNodes);
      }
    }

    const resources = sheet.resources && typeof sheet.resources === 'object' ? sheet.resources : {};
    const resourceRows = [];
    const resourceDefs = FU.RESOURCE_LISTS && typeof FU.RESOURCE_LISTS === 'object' ? FU.RESOURCE_LISTS : {};
    for (const key of Object.keys(resourceDefs)) {
      const list = asArray(resources[key]).filter(Boolean);
      if (list.length) resourceRows.push([resourceDefs[key].label || key, list.join('、')]);
    }
    if (FU.gadgetList) {
      const gText = FU.gadgetList(resources);
      if (gText) resourceRows.push(['小工具', gText]);
    }
    if (Number(resources.necroPoints)) resourceRows.push(['悼亡点', str(resources.necroPoints)]);
    if (Number(resources.tradePoints)) resourceRows.push(['贸易点', str(resources.tradePoints)]);
    if (Number(resources.brainClock)) resourceRows.push(['脑波命刻', str(resources.brainClock) + ' / 4 格']);
    if (resourceRows.length) {
      const resSec = addSheetSection(host, '职业资源');
      for (const row of resourceRows) {
        const box = h('div', 'tt-sheet-row');
        const main = h('div', 'tt-sheet-row-main');
        main.appendChild(h('div', 'tt-sheet-row-title', row[0]));
        main.appendChild(h('div', 'tt-sheet-row-sub', row[1]));
        box.appendChild(main);
        resSec.appendChild(box);
      }
    }
  }

  function renderMyHeroRequests() {
    const host = els.myRequestList;
    if (!host) return;
    clear(host);
    const pending = state.myRequests.filter(function (item) { return item && item.status === 'pending'; });
    if (els.myRequestCount) {
      els.myRequestCount.hidden = !pending.length;
      els.myRequestCount.textContent = pending.length ? '待 GM 确认 ' + pending.length + ' 条' : '';
    }
    if (!state.myRequestsLoaded) return;
    if (!state.myRequests.length) {
      host.appendChild(h('p', 'tt-request-empty', '还没有提交过资源申请。'));
      return;
    }
    const sorted = state.myRequests.slice().sort(function (a, b) {
      const ap = a.status === 'pending' ? 0 : 1;
      const bp = b.status === 'pending' ? 0 : 1;
      if (ap !== bp) return ap - bp;
      if (ap === 0) return (Number(a.at) || 0) - (Number(b.at) || 0);
      return (Number(b.resolvedAt || b.at) || 0) - (Number(a.resolvedAt || a.at) || 0);
    }).slice(0, 10);
    for (const req of sorted) {
      const status = str(req.status) || 'pending';
      const row = h('div', 'tt-request-item' + (status === 'pending' ? ' is-pending' : ''));
      const head = h('div', 'tt-request-item-head');
      const main = h('div', 'tt-request-item-main');
      const title = h('div', 'tt-request-item-title');
      if (req.heroName) title.appendChild(h('span', 'tt-request-hero', '「' + str(req.heroName) + '」'));
      title.appendChild(h('span', null, requestFieldLabel(req.field) + ' ' + signedNum(req.delta)));
      main.appendChild(title);
      main.appendChild(h('div', 'tt-request-between', '提交时 ' + str(req.before) + ' → ' + str(req.after)));
      head.appendChild(main);
      head.appendChild(h('span', 'tt-request-status is-' + status, requestStatusLabel(status)));
      row.appendChild(head);
      const metaBits = [];
      const when = toTime(req.at);
      if (when) metaBits.push('提交于 ' + fmtTime(when));
      if (req.note) metaBits.push('说明：' + str(req.note));
      if (req.resolveNote) metaBits.push(str(req.resolveNote));
      if (metaBits.length) row.appendChild(h('p', 'tt-request-meta', metaBits.join(' · ')));
      if (status === 'pending') {
        const btn = h('button', 'tt-request-withdraw', '撤回');
        btn.type = 'button';
        btn.setAttribute('data-withdraw-request', String(req.id));
        row.appendChild(btn);
      }
      host.appendChild(row);
    }
  }

  function updateMyHeroRequestUI() {
    if (!els.myRequestForm) return;
    const sheet = myHeroSheet();
    const ready = !!sheet;
    const pending = state.myRequests.filter(function (item) { return item && item.status === 'pending'; }).length;
    const field = els.myRequestField ? els.myRequestField.value : 'hp';
    const deltaText = els.myRequestDelta ? str(els.myRequestDelta.value).trim() : '';
    const delta = /^[+-]?\d+$/.test(deltaText) ? Number(deltaText) : null;
    const hasDelta = delta != null && delta !== 0 && Math.abs(delta) <= 99;
    let canSubmit = ready && hasDelta && pending < REQUEST_PENDING_LIMIT && !state.heroRequestSending;
    let previewText = '';
    if (ready) {
      if (!hasDelta) {
        previewText = deltaText && deltaText !== '0'
          ? '变化量必须是 -99 到 99 之间的非零整数。'
          : '填写变化量：负数表示消耗，正数表示恢复（例如 -3 或 5）。';
      } else {
        const live = myHeroLiveValue(field, sheet);
        const max = field === 'fp' ? 99 : live.max;
        const rawAfter = live.cur + delta;
        const after = Math.max(0, Math.min(max, rawAfter));
        const clamped = after !== rawAfter;
        previewText = '将申请：' + requestFieldLabel(field) + ' ' + live.cur + ' → ' + after + '（' + signedNum(delta) + '）';
        if (clamped) previewText += ' · 已达边界';
        if (after === live.cur) {
          previewText += '，数值不会改变。';
          canSubmit = false;
        }
      }
      if (pending >= REQUEST_PENDING_LIMIT) {
        previewText = '待处理的申请已达 ' + REQUEST_PENDING_LIMIT + ' 条，请等 GM 处理后再提交。';
        canSubmit = false;
      }
    }
    if (els.myRequestPreview) els.myRequestPreview.textContent = previewText;
    if (els.myRequestSubmit) {
      els.myRequestSubmit.disabled = !canSubmit;
      els.myRequestSubmit.textContent = state.heroRequestSending ? '提交中…' : '提交申请';
    }
    if (els.myRequestField) els.myRequestField.disabled = !ready || state.heroRequestSending;
    if (els.myRequestDelta) els.myRequestDelta.disabled = !ready || state.heroRequestSending;
    if (els.myRequestNote) els.myRequestNote.disabled = !ready || state.heroRequestSending;
  }

  async function submitMyRequest(ev) {
    if (ev && typeof ev.preventDefault === 'function') ev.preventDefault();
    if (state.heroRequestSending || !state.joined || !state.token) return;
    const sheet = myHeroSheet();
    if (!sheet) return;
    const field = els.myRequestField ? els.myRequestField.value : 'hp';
    const deltaText = els.myRequestDelta ? str(els.myRequestDelta.value).trim() : '';
    const delta = /^[+-]?\d+$/.test(deltaText) ? Number(deltaText) : null;
    if (delta == null || delta === 0 || Math.abs(delta) > 99) {
      setHeroRequestError('变化量必须是 -99 到 99 之间的非零整数。');
      updateMyHeroRequestUI();
      return;
    }
    const pending = state.myRequests.filter(function (item) { return item && item.status === 'pending'; }).length;
    if (pending >= REQUEST_PENDING_LIMIT) {
      setHeroRequestError('待处理的申请已达 ' + REQUEST_PENDING_LIMIT + ' 条，请等 GM 处理后再提交。');
      updateMyHeroRequestUI();
      return;
    }
    const live = myHeroLiveValue(field, sheet);
    const max = field === 'fp' ? 99 : live.max;
    const after = Math.max(0, Math.min(max, live.cur + delta));
    if (after === live.cur) {
      setHeroRequestError('当前数值已在边界，这个变化量不会让数值发生改变。');
      updateMyHeroRequestUI();
      return;
    }
    const note = els.myRequestNote ? str(els.myRequestNote.value).trim() : '';
    state.heroRequestSending = true;
    setHeroRequestError('');
    updateMyHeroRequestUI();
    try {
      const res = await fetchJSON('/api/request', {
        method: 'POST',
        body: { token: state.token, field: field, delta: delta, note: note }
      });
      if (!res.ok) {
        throw new Error((res.data && res.data.error) || ('提交申请失败（HTTP ' + res.status + '）。'));
      }
      if (res.data && res.data.request) upsertMyRequest(res.data.request);
      if (els.myRequestDelta) els.myRequestDelta.value = '';
      if (els.myRequestNote) els.myRequestNote.value = '';
    } catch (err) {
      setHeroRequestError(err && err.message ? err.message : '提交申请失败，请稍后再试。');
    } finally {
      state.heroRequestSending = false;
      updateMyHeroRequestUI();
    }
  }

  async function withdrawMyRequest(id) {
    if (!id || !state.token || !state.joined) return;
    try {
      const res = await fetchJSON('/api/request/cancel', {
        method: 'POST',
        body: { token: state.token, id: String(id) }
      });
      if (!res.ok) {
        throw new Error((res.data && res.data.error) || ('撤回申请失败（HTTP ' + res.status + '）。'));
      }
      if (res.data && res.data.request) upsertMyRequest(res.data.request);
      setHeroRequestError('');
    } catch (err) {
      setHeroRequestError(err && err.message ? err.message : '撤回申请失败，请稍后再试。');
    }
  }

  function handleRemoved() {
    if (!state.joined) return;
    state.removed = true;
    closeEvents();
    clearToken();
    state.token = null;
    state.you = null;
    state.joined = false;
    state.rolls = [];
    state.newRollIds.clear();
    state.latest = null;
    state.latestFresh = false;
    state.claimError = '';
    state.claiming = false;
    state.rolling = false;
    state.rollerHeroSig = '';
    state.rollerAttrSig = '';
    resetChatState();
    state.gateFocused = false;
    state.gateNotice = '你已被移出房间。如果这是误操作，可以重新入座。';
    state.gateError = '';
    state.gateOffline = false;
    setConn('idle');
    renderAll();
    refreshLobbyInfo();
  }

  function seatLost() {
    if (!state.joined) return;
    closeEvents();
    clearToken();
    state.token = null;
    state.you = null;
    state.joined = false;
    state.removed = false;
    state.rolls = [];
    state.newRollIds.clear();
    state.latest = null;
    state.latestFresh = false;
    state.claimError = '';
    state.claiming = false;
    state.rolling = false;
    state.rollerHeroSig = '';
    state.rollerAttrSig = '';
    resetChatState();
    state.gateFocused = false;
    state.gateNotice = '你的座位已经失效，请重新入座。';
    state.gateError = '';
    state.gateOffline = false;
    setConn('idle');
    renderAll();
    refreshLobbyInfo();
  }

  /* ------------------------------- header -------------------------------- */

  function renderHeader() {
    els.roomCode.textContent = (state.room && state.room.code) || state.code || '—';
    els.who.hidden = !state.joined;
    els.conn.hidden = state.missing || !state.joined;
    if (state.joined && state.you) {
      els.whoName.textContent = str(state.you.name) || '玩家';
      els.whoHero.textContent = myHeroName();
    }
    updateConnStrip();
  }

  /* -------------------------------- gate --------------------------------- */

  function openGate() {
    if (!els.gate.open) {
      if (typeof els.gate.showModal === 'function') {
        try { els.gate.showModal(); } catch (err) { els.gate.setAttribute('open', ''); }
      } else {
        els.gate.setAttribute('open', '');
      }
    }
    if (!state.gateFocused) {
      state.gateFocused = true;
      window.requestAnimationFrame(function () {
        if (!els.gate.open) return;
        if (document.activeElement === els.joinName) return;
        try { els.joinName.focus({ preventScroll: true }); } catch (err) { try { els.joinName.focus(); } catch (e2) { /* ignore */ } }
      });
    }
  }

  function closeGate() {
    if (!els.gate.open) return;
    if (typeof els.gate.close === 'function') {
      try { els.gate.close(); } catch (err) { els.gate.removeAttribute('open'); }
    } else {
      els.gate.removeAttribute('open');
    }
  }

  function setGateError(message) {
    state.gateError = message || '';
    els.gateError.hidden = !state.gateError;
    els.gateError.textContent = state.gateError;
  }

  function fillGateHeroOptions() {
    const select = els.joinHero;
    const prev = select.value;
    clear(select);
    const none = h('option', null, '先旁观（不认领英雄）');
    none.value = '';
    select.appendChild(none);
    const takenBy = new Map();
    for (const p of state.players) {
      if (!p || !p.heroId) continue;
      const key = String(p.heroId);
      if (!takenBy.has(key)) takenBy.set(key, []);
      takenBy.get(key).push(str(p.name) || '其他玩家');
    }
    const heroes = heroList();
    for (const hero of heroes) {
      const owners = takenBy.get(String(hero.id));
      const option = h('option', null, (str(hero.name) || '无名英雄') + (owners ? '（已由 ' + owners.join('、') + ' 认领）' : ''));
      option.value = String(hero.id);
      select.appendChild(option);
    }
    select.value = prev && heroes.some(function (hero) { return String(hero.id) === prev; }) ? prev : '';
    select.disabled = state.joining || state.loading;
  }

  function factChip(label, value) {
    const chip = h('span', 'tt-fact');
    add(chip, label + ' ', h('b', null, value));
    return chip;
  }

  function renderGateInfo() {
    const snap = state.snapshot;
    const camp = snap && snap.campaign && typeof snap.campaign === 'object' ? snap.campaign : null;
    const name = camp && camp.name ? String(camp.name) : '';
    const summary = camp && camp.summary ? String(camp.summary) : '';
    els.gateCampaignName.textContent = name || (snap ? '战役资料尚未公开' : 'GM 尚未发牌');
    els.gateCampaignText.textContent = summary || (snap ? 'GM 还没有写下战役简介。入座后可以查看牌桌上的详细资料。' : 'GM 还没把战役发到牌桌上。先留下名字，发牌后牌桌会自动出现。');
    els.gateCampaignText.classList.toggle('is-placeholder', !summary);

    const facts = clear(els.gateFacts);
    facts.appendChild(factChip('房间', state.code || '—'));
    if (snap) facts.appendChild(factChip('小队', heroList().length + ' 位英雄'));
    const players = state.players.filter(function (p) { return p && typeof p === 'object'; });
    const online = players.filter(function (p) { return p.online; }).length;
    if (players.length) facts.appendChild(factChip('已入座', online > 0 ? online + ' 人在线' : players.length + ' 人'));
    if (!snap) facts.appendChild(factChip('状态', '等待发牌'));

    fillGateHeroOptions();

    els.gateNotice.hidden = !state.gateNotice;
    els.gateNotice.textContent = state.gateNotice || '';
    els.gateError.hidden = !state.gateError;
    els.gateError.textContent = state.gateError || '';
    els.gateRetry.hidden = !state.gateOffline;
    els.gateRetry.disabled = state.loading || state.joining;
    els.gateSubmit.disabled = state.joining || state.loading || state.gateOffline;
    els.gateSubmit.textContent = state.joining ? '正在入座…' : (state.gateOffline ? '暂时无法入座' : (state.loading ? '正在读取牌桌…' : '坐到牌桌边'));
    els.joinName.disabled = state.joining;
  }

  function renderRoute() {
    els.screenMissing.hidden = !state.missing;
    els.screenTable.hidden = state.missing || !state.joined;
    els.who.hidden = !state.joined;
    els.conn.hidden = state.missing || !state.joined;
    if (!state.missing && !state.joined) openGate();
    else closeGate();
    updateConnStrip();
  }

  function showMissing(info) {
    const details = info || {};
    els.missingTitle.textContent = details.title || '找不到这间牌桌';
    els.missingText.textContent = details.text || '房间不存在或已刷新，请向 GM 要新链接。';
    els.missingTip.textContent = details.tip || '向 GM 索要最新的邀请链接即可重新入座。';
    state.missing = true;
    state.joined = false;
    state.you = null;
    state.removed = false;
    state.loading = false;
    state.joining = false;
    state.rolling = false;
    state.claiming = false;
    state.rollFree = false;
    state.rollDlMemo = 10;
    clearToken();
    state.token = null;
    closeEvents();
    state.rolls = [];
    state.newRollIds.clear();
    state.latest = null;
    state.latestFresh = false;
    state.snapshot = null;
    state.players = [];
    resetChatState();
    state.gateError = '';
    state.gateNotice = '';
    setConn('idle');
    renderAll();
  }

  async function refreshLobbyInfo() {
    if (!state.code || state.missing) return;
    let res;
    try {
      res = await fetchJSON('/api/room?code=' + encodeURIComponent(state.code) + (state.joined && state.token ? '&token=' + encodeURIComponent(state.token) : ''));
    } catch (err) { return; }
    if (res.status === 404) { showMissing(); return; }
    if (!res.ok || !res.data) return;
    if (res.data.room && typeof res.data.room === 'object') state.room = res.data.room;
    if (res.data.state !== undefined) state.snapshot = res.data.state != null ? res.data.state : null;
    if (Array.isArray(res.data.players)) state.players = res.data.players.filter(Boolean);
    if (res.data.stage !== undefined) applyStageData(res.data.stage);
    ensureSelfInPlayers();
    if (res.data.hero !== undefined) applyHeroData(res.data.hero, true);
    if (res.data.requests !== undefined) applyRequestHistory(res.data.requests, true);
    syncLatestToFeed();
    renderAll();
  }

  async function loadLobby() {
    if (state.loading) return;
    state.loading = true;
    if (els.gate.open) renderGateInfo();
    let res;
    try {
      res = await fetchJSON('/api/room?code=' + encodeURIComponent(state.code) + (state.token ? '&token=' + encodeURIComponent(state.token) : ''));
    } catch (err) {
      state.loading = false;
      state.gateOffline = true;
      setGateError('无法连接到牌桌服务，请检查网络后再试。');
      renderAll();
      return;
    }
    state.loading = false;
    if (res.status === 404) {
      showMissing();
      return;
    }
    if (!res.ok) {
      state.gateOffline = true;
      setGateError((res.data && res.data.error) || '读取房间失败，请稍后再试。');
      renderAll();
      return;
    }
    const data = res.data || {};
    state.gateOffline = false;
    state.room = data.room && typeof data.room === 'object' ? data.room : state.room;
    state.snapshot = data.state != null && typeof data.state === 'object' ? data.state : null;
    state.players = asArray(data.players).filter(function (p) { return p && typeof p === 'object'; });
    if (data.stage !== undefined) applyStageData(data.stage);
    state.rolls = asArray(data.rolls).filter(function (r) { return r && typeof r === 'object'; });
    state.gmKnown = false;
    state.gmOnline = false;
    state.missing = false;
    if (state.token) {
      if (data.you && typeof data.you === 'object') {
        state.you = normalizeYou(data.you, null);
        state.joined = true;
        state.removed = false;
        ensureSelfInPlayers();
      } else {
        clearToken();
        state.token = null;
        state.you = null;
        state.joined = false;
      }
    } else {
      state.you = null;
      state.joined = false;
    }
    if (data.hero !== undefined) applyHeroData(data.hero, true);
    if (data.requests !== undefined) applyRequestHistory(data.requests, true);
    syncLatestToFeed();
    renderAll();
    if (state.joined) {
      connectEvents();
    } else {
      resetChatState();
      applyTableView();
      renderChatTabBadge();
      setConn('idle');
    }
  }

  function renderAll() {
    renderHeader();
    if (state.missing) {
      renderRoute();
      return;
    }
    renderGateInfo();
    renderRoute();
    if (!state.joined) return;
    applyTableView();
    renderCampaign();
    renderWaiting();
    renderCombat();
    renderParty();
    renderMyHero();
    renderLore();
    updateRoller();
    renderLatest();
    renderFeed();
    renderChatPeople();
    updateChatCompose();
    renderChatTabBadge();
    updateTavernLive();
    renderStage();
  }

  /* ------------------------------- campaign ------------------------------ */

  function renderCampaign() {
    const snap = state.snapshot;
    els.campaign.hidden = !snap;
    if (!snap) return;
    const camp = campaignOf();
    const name = camp.name ? String(camp.name) : '';
    const summary = camp.summary ? String(camp.summary) : '';
    els.campaignTitle.textContent = name || '战役资料尚未公开';
    els.campaignSummary.textContent = summary || 'GM 还没有写下战役简介。';
    els.campaignSummary.classList.toggle('is-placeholder', !summary);
    const meta = clear(els.campaignMeta);
    const chip = h('span', 'tt-meta-chip');
    add(chip, '小队 ', h('b', null, String(heroList().length)), ' 位英雄');
    meta.appendChild(chip);
    if (state.gmKnown) {
      const gm = h('span', 'tt-meta-chip ' + (state.gmOnline ? 'is-gm-on' : 'is-gm-off'));
      gm.appendChild(h('span', 'tt-online-dot' + (state.gmOnline ? ' is-online' : '')));
      gm.appendChild(h('span', null, state.gmOnline ? 'GM 在线' : 'GM 离线'));
      meta.appendChild(gm);
    }
    const syncAt = snap.syncedAt != null ? snap.syncedAt : (state.room && state.room.updatedAt);
    const syncText = fmtTime(syncAt);
    if (syncText) meta.appendChild(h('span', 'tt-campaign-sync', '同步于 ' + syncText));
  }

  function renderSeats(container) {
    const players = state.players.filter(function (p) { return p && typeof p === 'object'; });
    if (!players.length && !(state.gmKnown && state.gmOnline)) {
      container.appendChild(emptyBox('users', '还没有人入座。'));
      return;
    }
    for (const p of players) {
      const me = state.you && String(p.id) === String(state.you.id);
      const seat = h('span', 'tt-seat' + (me ? ' is-me' : ''));
      seat.appendChild(h('span', 'tt-online-dot' + (p.online ? ' is-online' : '')));
      seat.appendChild(h('b', null, str(p.name) || '玩家'));
      const heroName = p.heroId ? (str(p.heroName) || (heroList().find(function (item) { return String(item.id) === String(p.heroId); }) || {}).name || '已认领英雄') : '';
      seat.appendChild(h('span', 'tt-seat-role', p.heroId ? '扮演 ' + str(heroName) : '旁观'));
      if (me) seat.appendChild(h('span', 'tt-seat-tag', '你'));
      container.appendChild(seat);
    }
    if (state.gmKnown && state.gmOnline) {
      const seat = h('span', 'tt-seat is-gm');
      seat.appendChild(h('span', 'tt-online-dot is-online'));
      seat.appendChild(h('b', null, 'GM'));
      seat.appendChild(h('span', 'tt-seat-role', '守秘人'));
      seat.appendChild(h('span', 'tt-seat-tag', '在线'));
      container.appendChild(seat);
    }
  }

  function renderWaiting() {
    const snap = state.snapshot;
    els.waitingPanel.hidden = !!snap;
    els.layout.hidden = !snap;
    if (snap) return;
    const seats = clear(els.waitingSeats);
    renderSeats(seats);
  }

  /* -------------------------------- combat ------------------------------- */

  function combatHead(titleText, iconName, chips) {
    const head = h('div', 'tt-panel-head');
    const left = h('div');
    left.appendChild(h('p', 'tt-kicker', 'CONFLICT'));
    const h2 = h('h2', null, titleText);
    h2.id = 'combat-title';
    left.appendChild(h2);
    if (chips && chips.childNodes.length) left.appendChild(chips);
    head.appendChild(left);
    const mark = h('span', 'tt-panel-mark');
    mark.setAttribute('aria-hidden', 'true');
    mark.appendChild(icon(iconName));
    head.appendChild(mark);
    return head;
  }

  function statBar(label, cur, max, extra) {
    const row = h('div', 'tt-bar-row');
    row.appendChild(h('span', 'tt-bar-label', label));
    const bar = h('div', 'tt-bar' + (extra ? ' ' + extra : ''));
    const curN = Number(cur);
    const maxN = Number(max);
    const pct = Number.isFinite(curN) && Number.isFinite(maxN) && maxN > 0 ? Math.max(0, Math.min(100, (curN / maxN) * 100)) : 0;
    const fill = h('div', 'tt-bar-fill');
    fill.style.width = pct.toFixed(1) + '%';
    bar.appendChild(fill);
    bar.setAttribute('role', 'img');
    bar.setAttribute('aria-label', label + ' ' + (cur != null ? str(cur) : '—') + ' / ' + (max != null ? str(max) : '—'));
    row.appendChild(bar);
    row.appendChild(h('span', 'tt-bar-num', (cur != null ? str(cur) : '—') + '/' + (max != null ? str(max) : '—')));
    return row;
  }

  function hpBarClass(cur, max) {
    const curN = Number(cur);
    const maxN = Number(max);
    return 'tt-bar-hp' + (maxN > 0 && Number.isFinite(curN) && curN / maxN <= 0.35 ? ' low' : '');
  }

  function buildUnit(unit, currentUnit, ended) {
    const side = unit.side === 'foe' || unit.kind === 'foe' ? 'foe' : 'hero';
    const isCurrent = !!currentUnit && String(unit.id) === String(currentUnit.id);
    const myHeroId = state.you && state.you.heroId ? String(state.you.heroId) : '';
    const isMine = side === 'hero' && myHeroId && unit.refId != null && String(unit.refId) === myHeroId;
    const down = unit.alive === false;
    const card = h('article', 'tt-unit' + (isCurrent ? ' is-current' : '') + (side === 'foe' ? ' is-foe' : '') + (down ? ' is-down' : ''));
    const head = h('div', 'tt-unit-head');
    head.appendChild(h('span', 'tt-unit-side ' + (side === 'hero' ? 'is-hero' : 'is-foe'), side === 'hero' ? '英雄' : '敌方'));
    head.appendChild(h('span', 'tt-unit-name', str(unit.name) || '无名单位'));
    if (isMine) head.appendChild(h('span', 'tt-unit-tag is-you', '你'));
    if (isCurrent && !ended) head.appendChild(h('span', 'tt-unit-tag is-turn', '当前行动'));
    if (down) head.appendChild(h('span', 'tt-unit-tag is-down', '倒下'));
    if (unit.guard) head.appendChild(h('span', 'tt-unit-tag is-guard', '防御中'));
    card.appendChild(head);
    const roleBits = [];
    if (unit.roleLabel) roleBits.push(str(unit.roleLabel));
    if (unit.level != null) roleBits.push('Lv.' + str(unit.level));
    if (roleBits.length) card.appendChild(h('p', 'tt-unit-role', roleBits.join(' · ')));
    const bars = h('div', 'tt-bars');
    bars.appendChild(statBar('HP', unit.hp, unit.maxHp, hpBarClass(unit.hp, unit.maxHp)));
    if (unit.mp != null || (unit.maxMp != null && Number(unit.maxMp) > 0)) {
      bars.appendChild(statBar('MP', unit.mp, unit.maxMp, 'tt-bar-mp'));
    }
    card.appendChild(bars);
    const foot = h('div', 'tt-unit-foot');
    for (const status of asArray(unit.statuses)) {
      if (status != null) foot.appendChild(h('span', 'tt-status-chip', statusLabel(status)));
    }
    const extra = [];
    if (unit.maxIp != null && Number(unit.maxIp) > 0) extra.push('IP ' + str(unit.ip != null ? unit.ip : '—') + '/' + str(unit.maxIp));
    if (unit.fp != null) extra.push('FP ' + str(unit.fp));
    if (extra.length) foot.appendChild(h('span', 'tt-unit-extra', extra.join(' · ')));
    if (foot.childNodes.length) card.appendChild(foot);
    return card;
  }

  function renderCombat() {
    const snap = state.snapshot;
    const section = els.combatPanel;
    const body = clear(els.combatBody);
    section.classList.remove('is-yours');
    section.hidden = !snap;
    if (!snap) return;
    const combat = snap.combat && typeof snap.combat === 'object' ? snap.combat : null;
    if (!combat) {
      body.appendChild(combatHead('当前冲突', 'shield'));
      body.appendChild(emptyBox('shield', '牌桌平静 · 暂无冲突。新的遭遇会由 GM 发到牌桌上。'));
      return;
    }
    const units = asArray(combat.units).filter(function (u) { return u && typeof u === 'object'; });
    const ended = !!combat.result;
    const ending = ended ? (COMBAT_ENDINGS[String(combat.result)] || { text: '结局：' + str(combat.result), cls: '' }) : null;
    const currentUnit = units.find(function (u) { return u.id != null && String(u.id) === String(combat.currentUnitId); }) || null;
    const myHeroId = state.you && state.you.heroId ? String(state.you.heroId) : '';
    const myUnit = myHeroId ? (units.find(function (u) { return u.refId != null && String(u.refId) === myHeroId && u.kind !== 'foe' && u.side !== 'foe'; }) || null) : null;
    const isMyTurn = !ended && !!myUnit && !!currentUnit && myUnit === currentUnit && currentUnit.alive !== false;

    const chips = h('div', 'tt-combat-chips');
    if (combat.round != null) chips.appendChild(h('span', 'tt-chip tt-chip-forest', '第 ' + str(combat.round) + ' 轮'));
    if (ended) chips.appendChild(h('span', 'tt-chip tt-chip-gold', '冲突已结束'));
    else if (currentUnit) chips.appendChild(h('span', 'tt-chip tt-chip-gold', '当前行动 · ' + (str(currentUnit.name) || '未知单位')));
    body.appendChild(combatHead(str(combat.name) || '当前冲突', 'swords', chips));

    if (isMyTurn) {
      section.classList.add('is-yours');
      const banner = h('div', 'tt-turn-banner');
      banner.setAttribute('role', 'status');
      const turnIcon = h('span', 'tt-turn-ico');
      turnIcon.setAttribute('aria-hidden', 'true');
      turnIcon.appendChild(icon('swords'));
      banner.appendChild(turnIcon);
      const copy = h('div');
      add(copy, h('strong', null, '轮到你行动'), h('span', 'tt-turn-sub', '当前行动者：' + (str(myUnit.name) || '你') + '。宣告你的行动，需要时去掷骰区做一次检定。'));
      banner.appendChild(copy);
      body.appendChild(banner);
    }

    if (ending) {
      const banner = h('div', 'tt-result-banner' + (ending.cls ? ' ' + ending.cls : ''));
      banner.setAttribute('role', 'status');
      banner.appendChild(icon('flag'));
      add(banner, h('strong', null, '冲突已结束'), h('span', 'tt-result-sub', ending.text));
      body.appendChild(banner);
    }

    if (units.length) {
      const grid = h('div', 'tt-units');
      for (const unit of units) grid.appendChild(buildUnit(unit, currentUnit, ended));
      body.appendChild(grid);
    } else {
      body.appendChild(emptyBox('users', '冲突里还没有任何单位，等 GM 布置战场。'));
    }

    const logs = asArray(combat.log).filter(function (entry) { return entry && typeof entry === 'object'; });
    const logWrap = h('div', 'tt-log');
    logWrap.appendChild(h('div', 'tt-log-title', '冲突记录'));
    let logList = null;
    for (const entry of logs) {
      const text = str(entry.text);
      if (!text) continue;
      const tone = typeof entry.tone === 'string' && /^[a-z0-9-]+$/i.test(entry.tone) ? entry.tone.toLowerCase() : 'info';
      const item = h('li', 'tt-log-item tone-' + tone);
      const time = fmtTime(entry.time);
      if (time) item.appendChild(h('time', null, time));
      item.appendChild(h('span', 'tt-log-text', text));
      if (!logList) {
        logList = h('ol', 'tt-log-list');
        logWrap.appendChild(logList);
      }
      logList.appendChild(item);
    }
    if (!logList) logWrap.appendChild(h('p', 'tt-panel-note', '暂无冲突记录。'));
    body.appendChild(logWrap);
  }

  /* -------------------------------- party -------------------------------- */

  function buildHeroCard(hero, index, units, currentUnitId) {
    const mine = !!(state.you && state.you.heroId && String(state.you.heroId) === String(hero.id));
    const card = h('article', 'tt-hero' + (mine ? ' is-mine' : ''));
    const head = h('div', 'tt-hero-head');
    const sigil = h('span', 'tt-sigil s' + ((index % 5) + 1));
    sigil.setAttribute('aria-hidden', 'true');
    sigil.textContent = firstChar(hero.name);
    const title = h('div', 'tt-hero-title');
    const nameRow = h('div', 'tt-hero-name');
    nameRow.appendChild(h('span', 'tt-hero-name-text', str(hero.name) || '无名英雄'));
    if (mine) nameRow.appendChild(h('span', 'tt-you-tag', '你'));
    title.appendChild(nameRow);
    const identity = [str(hero.identity), str(hero.origin)].filter(Boolean).join(' · ');
    if (identity) title.appendChild(h('p', 'tt-hero-identity', identity));

    const owners = state.players.filter(function (p) { return p && p.heroId && String(p.heroId) === String(hero.id); });
    const playersRow = h('div', 'tt-hero-players');
    if (owners.length) {
      playersRow.appendChild(h('span', null, '扮演者'));
      for (const p of owners) {
        const isMe = state.you && String(p.id) === String(state.you.id);
        playersRow.appendChild(h('span', 'tt-player-chip' + (isMe ? ' is-me' : ''), (str(p.name) || '玩家') + (isMe ? '（你）' : '') + (p.online === false ? ' · 离线' : '')));
      }
    } else {
      playersRow.appendChild(h('span', 'tt-hero-unclaimed', '尚无人认领'));
    }
    title.appendChild(playersRow);
    add(head, sigil, title);
    card.appendChild(head);

    const chips = h('div', 'tt-hero-classes');
    for (const cls of asArray(hero.classes)) {
      if (!cls || typeof cls !== 'object') continue;
      const clsName = str(cls.name);
      if (!clsName) continue;
      chips.appendChild(h('span', 'tt-chip', clsName + (cls.level != null ? ' Lv.' + str(cls.level) : '')));
    }
    if (hero.theme) chips.appendChild(h('span', 'tt-chip tt-chip-gold', '主题 · ' + str(hero.theme)));
    if (chips.childNodes.length) card.appendChild(chips);

    const attrs = hero.attrs && typeof hero.attrs === 'object' ? hero.attrs : {};
    const attrKeys = ATTRS.map(function (a) { return a.key; }).filter(function (key) { return attrs[key] != null; });
    if (attrKeys.length) {
      const grid = h('div', 'tt-attr-grid');
      for (const key of attrKeys) {
        const attr = ATTR_MAP[key];
        const die = dieOf(attrs[key]);
        const tile = h('div', 'tt-attr');
        add(tile, h('span', 'tt-attr-name', attr.name), h('span', 'tt-attr-die', die ? 'd' + die : '—'), h('span', 'tt-attr-key', attr.en));
        grid.appendChild(tile);
      }
      card.appendChild(grid);
    }

    const st = hero.state && typeof hero.state === 'object' ? hero.state : null;
    const derived = hero.derived && typeof hero.derived === 'object' ? hero.derived : {};
    if (st) {
      const pills = h('div', 'tt-pills');
      const statDefs = [['hp', 'HP', 'maxHp'], ['mp', 'MP', 'maxMp'], ['ip', 'IP', 'maxIp'], ['fp', 'FP', null]];
      for (const def of statDefs) {
        if (st[def[0]] == null) continue;
        const max = def[2] && derived[def[2]] != null ? '/' + str(derived[def[2]]) : '';
        const pill = h('span', 'tt-pill');
        add(pill, h('span', 'tt-pill-k', def[1]), h('b', null, str(st[def[0]]) + max));
        pills.appendChild(pill);
      }
      if (pills.childNodes.length) card.appendChild(pills);
    }
    const derivedBits = [];
    if (derived.level != null) derivedBits.push('Lv.' + str(derived.level));
    if (derived.crisis != null) derivedBits.push('危机 ' + str(derived.crisis));
    if (derived.pdef != null) derivedBits.push('物防 ' + str(derived.pdef));
    if (derived.mdef != null) derivedBits.push('魔防 ' + str(derived.mdef));
    if (derivedBits.length) card.appendChild(h('p', 'tt-hero-unclaimed', derivedBits.join(' · ')));

    const unit = units.find(function (u) { return u && u.refId != null && String(u.refId) === String(hero.id) && u.kind !== 'foe' && u.side !== 'foe'; });
    if (unit) {
      const box = h('div', 'tt-hero-combat');
      const boxHead = h('div', 'tt-hero-combat-head');
      boxHead.appendChild(h('span', 'tt-hero-combat-label', '冲突中'));
      if (currentUnitId != null && String(unit.id) === String(currentUnitId) && !state.snapshot.combat.result) boxHead.appendChild(h('span', 'tt-unit-tag is-turn', '当前行动'));
      if (unit.alive === false) boxHead.appendChild(h('span', 'tt-unit-tag is-down', '倒下'));
      if (unit.guard) boxHead.appendChild(h('span', 'tt-unit-tag is-guard', '防御中'));
      box.appendChild(boxHead);
      box.appendChild(statBar('HP', unit.hp, unit.maxHp, hpBarClass(unit.hp, unit.maxHp)));
      if (unit.mp != null || (unit.maxMp != null && Number(unit.maxMp) > 0)) {
        box.appendChild(statBar('MP', unit.mp, unit.maxMp, 'tt-bar-mp'));
      }
      const statuses = asArray(unit.statuses).filter(function (s) { return s != null; });
      if (statuses.length) {
        const row = h('div', 'tt-chips');
        for (const status of statuses) row.appendChild(h('span', 'tt-status-chip', statusLabel(status)));
        box.appendChild(row);
      }
      card.appendChild(box);
    }

    const bonds = asArray(hero.bonds).filter(function (b) { return b && typeof b === 'object'; });
    if (bonds.length) {
      const box = h('div', 'tt-bonds');
      box.appendChild(h('span', 'tt-bonds-title', '羁绊'));
      for (const bond of bonds) {
        const row = h('div', 'tt-bond');
        row.appendChild(h('span', 'tt-bond-name', str(bond.name) || '羁绊'));
        for (const emotion of asArray(bond.emotions)) {
          if (emotion != null) row.appendChild(h('span', 'tt-bond-emotion', str(emotion)));
        }
        box.appendChild(row);
      }
      card.appendChild(box);
    }
    return card;
  }

  function updateClaimSelect() {
    const select = els.claimSelect;
    const heroes = heroList();
    clear(select);
    const none = h('option', null, '先旁观');
    none.value = '';
    select.appendChild(none);
    const takenBy = new Map();
    for (const p of state.players) {
      if (!p || !p.heroId) continue;
      if (state.you && String(p.id) === String(state.you.id)) continue;
      const key = String(p.heroId);
      if (!takenBy.has(key)) takenBy.set(key, []);
      takenBy.get(key).push(str(p.name) || '其他玩家');
    }
    for (const hero of heroes) {
      const owners = takenBy.get(String(hero.id));
      const option = h('option', null, (str(hero.name) || '无名英雄') + (owners ? '（由 ' + owners.join('、') + ' 扮演）' : ''));
      option.value = String(hero.id);
      if (owners) option.disabled = true;
      select.appendChild(option);
    }
    const mine = state.you && state.you.heroId && heroes.some(function (hero) { return String(hero.id) === String(state.you.heroId); }) ? String(state.you.heroId) : '';
    select.value = mine;
    select.disabled = state.claiming || !state.joined || !heroes.length;
    els.claimError.hidden = !state.claimError;
    els.claimError.textContent = state.claimError || '';
  }

  function renderParty() {
    const snap = state.snapshot;
    if (!snap) {
      clear(els.heroes);
      updateClaimSelect();
      return;
    }
    const heroes = heroList();
    els.partyNote.textContent = heroes.length
      ? heroes.length + ' 位英雄正在书写故事；战斗中的 HP 会在角色卡下方单独标出。'
      : '英雄卡会由 GM 发到牌桌上。';
    const wrap = clear(els.heroes);
    const combat = snap.combat && typeof snap.combat === 'object' ? snap.combat : null;
    const units = combat ? asArray(combat.units).filter(function (u) { return u && typeof u === 'object'; }) : [];
    if (!heroes.length) {
      wrap.appendChild(emptyBox('users', 'GM 还没有把英雄卡发到牌桌上。'));
      updateClaimSelect();
      return;
    }
    heroes.forEach(function (hero, index) {
      wrap.appendChild(buildHeroCard(hero, index, units, combat ? combat.currentUnitId : null));
    });
    updateClaimSelect();
  }

  /* --------------------------------- lore -------------------------------- */

  function renderClocks(clocks) {
    els.clocksCount.textContent = clocks.length ? clocks.length + ' 项' : '';
    const wrap = clear(els.clocks);
    if (!clocks.length) {
      wrap.appendChild(emptyBox('clock', 'GM 还没有留下命刻。'));
      return;
    }
    for (const clock of clocks) {
      if (!clock || typeof clock !== 'object') continue;
      let segments = Math.trunc(Number(clock.segments));
      if (!Number.isFinite(segments) || segments < 1) segments = 1;
      if (segments > 24) segments = 24;
      let filled = Math.trunc(Number(clock.filled));
      if (!Number.isFinite(filled)) filled = 0;
      filled = Math.max(0, Math.min(segments, filled));
      const kindRaw = str(clock.kind).toLowerCase();
      const kind = kindRaw === 'danger' ? 'danger' : (kindRaw === 'goal' ? 'goal' : 'other');
      const box = h('div', 'tt-clock kind-' + kind);
      const head = h('div', 'tt-clock-head');
      add(head, h('span', 'tt-clock-name', str(clock.name) || '未命名命刻'), h('span', 'tt-clock-frac', filled + '/' + segments));
      box.appendChild(head);
      const bar = h('div', 'tt-segbar');
      bar.setAttribute('role', 'img');
      bar.setAttribute('aria-label', (str(clock.name) || '命刻') + ' 进度 ' + filled + ' / ' + segments);
      for (let i = 0; i < segments; i++) bar.appendChild(h('span', 'tt-seg' + (i < filled ? ' is-on' : '')));
      box.appendChild(bar);
      const meta = h('div', 'tt-clock-meta');
      meta.appendChild(h('span', 'tt-chip ' + (kind === 'danger' ? 'tt-chip-wine' : (kind === 'goal' ? 'tt-chip-forest' : 'tt-chip-gold')), kind === 'danger' ? '危机倒计时' : (kind === 'goal' ? '目标命刻' : (kindRaw || '命刻'))));
      box.appendChild(meta);
      if (clock.note) box.appendChild(h('p', 'tt-clock-note', str(clock.note)));
      wrap.appendChild(box);
    }
  }

  function renderThreads(threads) {
    els.threadsCount.textContent = threads.length ? threads.length + ' 条' : '';
    const wrap = clear(els.threads);
    if (!threads.length) {
      wrap.appendChild(emptyBox('link', '还没有公开的线索。'));
      return;
    }
    for (const thread of threads) {
      if (!thread || typeof thread !== 'object') continue;
      const raw = str(thread.status).toLowerCase();
      const closed = raw === 'closed';
      const statusText = raw === 'closed' ? '已了结' : (raw === 'open' ? '进行中' : (raw || '进行中'));
      const row = h('div', 'tt-thread' + (closed ? ' is-closed' : ''));
      const head = h('div', 'tt-thread-head');
      add(head, h('span', 'tt-thread-name', str(thread.name) || '未命名线索'), h('span', 'tt-chip ' + (closed ? 'tt-chip-muted' : 'tt-chip-forest'), statusText));
      row.appendChild(head);
      if (thread.detail) row.appendChild(h('p', 'tt-thread-detail', str(thread.detail)));
      wrap.appendChild(row);
    }
  }

  function renderNpcs(npcs) {
    els.npcsCount.textContent = npcs.length ? npcs.length + ' 位' : '';
    const wrap = clear(els.npcs);
    if (!npcs.length) {
      wrap.appendChild(emptyBox('mask', '还没有登场人物。'));
      return;
    }
    for (const npc of npcs) {
      if (!npc || typeof npc !== 'object') continue;
      const box = h('div', 'tt-npc');
      add(box, h('span', 'tt-npc-name', str(npc.name) || '无名人物'), h('span', 'tt-npc-role', str(npc.role) || '身份未明'));
      wrap.appendChild(box);
    }
  }

  function renderSessions(sessions) {
    els.sessionsCount.textContent = sessions.length ? sessions.length + ' 回' : '';
    const wrap = clear(els.sessions);
    if (!sessions.length) {
      wrap.appendChild(emptyBox('book', '还没有团记。'));
      return;
    }
    sessions.forEach(function (session, index) {
      if (!session || typeof session !== 'object') return;
      const key = 'session-' + index + ':' + str(session.no) + ':' + str(session.title);
      if (!state.openSessions.has(key) && index === 0) state.openSessions.set(key, true);
      const details = h('details', 'tt-session');
      details.dataset.key = key;
      if (state.openSessions.get(key) === true) details.open = true;
      const summary = h('summary');
      summary.appendChild(h('span', 'tt-session-no', session.no != null && str(session.no) !== '' ? '第 ' + str(session.no) + ' 回' : '团记'));
      summary.appendChild(h('span', 'tt-session-title', str(session.title) || '未命名团记'));
      if (session.date) summary.appendChild(h('span', 'tt-session-date', str(session.date)));
      details.appendChild(summary);
      const bodyText = str(session.summary);
      details.appendChild(h('div', 'tt-session-body' + (bodyText ? '' : ' is-empty'), bodyText || '这一回还没有记录。'));
      wrap.appendChild(details);
    });
  }

  function renderLore() {
    const snap = state.snapshot;
    if (!snap) return;
    const camp = campaignOf();
    renderClocks(asArray(camp.clocks));
    renderThreads(asArray(camp.threads));
    renderNpcs(asArray(camp.npcs));
    renderSessions(asArray(camp.sessions));
  }

  /* -------------------------------- roller ------------------------------- */

  function rollerHero() {
    const current = els.rollHero.value;
    return heroList().find(function (hero) { return String(hero.id) === String(current); }) || null;
  }

  function rollerAttrs(hero) {
    if (!hero || !hero.attrs || typeof hero.attrs !== 'object') return [];
    return ATTRS.filter(function (attr) { return dieOf(hero.attrs[attr.key]) != null; });
  }

  function fillSelect(select, items, desired) {
    clear(select);
    for (const item of items) {
      const option = h('option', null, item.label);
      option.value = String(item.value);
      select.appendChild(option);
    }
    if (desired != null && items.some(function (item) { return String(item.value) === String(desired); })) {
      select.value = String(desired);
    } else if (items.length) {
      select.value = String(items[0].value);
    }
  }

  function updateRoller() {
    if (!state.joined) return;
    const heroes = heroList();
    const sig = heroes.map(function (hero) { return str(hero.id) + '|' + str(hero.name); }).join('\u0001');
    if (sig !== state.rollerHeroSig) {
      state.rollerHeroSig = sig;
      const prevHero = els.rollHero.value;
      const items = heroes.map(function (hero) { return { value: String(hero.id), label: str(hero.name) || '无名英雄' }; });
      let desired = prevHero;
      const mine = state.you && state.you.heroId ? String(state.you.heroId) : '';
      if (!desired || !items.some(function (item) { return item.value === desired; })) desired = mine || (items[0] ? items[0].value : '');
      fillSelect(els.rollHero, items, desired);
      state.rollerAttrSig = '';
    }
    const hero = rollerHero();
    const attrs = rollerAttrs(hero);
    const attrSig = (hero ? str(hero.id) : '') + '|' + attrs.map(function (attr) { return attr.key + ':' + dieOf(hero.attrs[attr.key]); }).join(',');
    if (attrSig !== state.rollerAttrSig) {
      state.rollerAttrSig = attrSig;
      const prevA = els.rollAttrA.value;
      const prevB = els.rollAttrB.value;
      const items = attrs.map(function (attr) { return { value: attr.key, label: attr.name + ' d' + dieOf(hero.attrs[attr.key]) }; });
      const hasA = items.some(function (item) { return item.value === prevA; });
      const valueA = hasA ? prevA : (items[0] ? items[0].value : '');
      const hasB = items.some(function (item) { return item.value === prevB; }) && prevB !== valueA;
      let valueB = hasB ? prevB : '';
      if (!valueB) {
        const other = items.find(function (item) { return item.value !== valueA; });
        valueB = other ? other.value : valueA;
      }
      fillSelect(els.rollAttrA, items, valueA);
      fillSelect(els.rollAttrB, items, valueB);
    }
    refreshRoller();
  }

  function rollerReady() {
    if (!state.joined || !state.snapshot) return false;
    const hero = rollerHero();
    if (!hero) return false;
    return rollerAttrs(hero).length > 0;
  }

  function refreshRoller() {
    const enabled = rollerReady();
    const busy = state.rolling;
    const fields = els.rollForm.querySelectorAll('select, input');
    for (const field of fields) field.disabled = !enabled;
    for (const button of els.rollDlButtons) button.disabled = !enabled;
    els.rollFree.disabled = !enabled;
    els.rollDl.disabled = !enabled || state.rollFree === true;
    els.rollDl.placeholder = state.rollFree === true ? '不设 DL' : '';
    els.rollModDec.disabled = !enabled;
    els.rollModInc.disabled = !enabled;
    els.rollSubmit.disabled = !enabled || busy;
    els.rollSubmit.textContent = busy ? '掷骰中…' : '掷骰检定';
    els.rollForm.setAttribute('aria-busy', busy ? 'true' : 'false');
    els.rollLocked.hidden = enabled;
    if (!enabled) {
      els.rollLockedText.textContent = (!state.snapshot || !heroList().length)
        ? '英雄卡还没发到牌桌，暂时无法掷骰。'
        : '这位英雄还没有可用的属性骰，等 GM 更新角色卡后再掷骰。';
    }
    updateRollPreview();
    syncDlButtons();
  }

  function updateRollPreview() {
    const preview = clear(els.rollPreview);
    if (!state.snapshot) return;
    const hero = rollerHero();
    if (!hero) return;
    const attrs = rollerAttrs(hero);
    if (!attrs.length) return;
    const a = els.rollAttrA.value;
    const b = els.rollAttrB.value;
    if (!ATTR_MAP[a] || dieOf(hero.attrs[a]) == null || !ATTR_MAP[b] || dieOf(hero.attrs[b]) == null) return;
    const dl = parseStrictInt(els.rollDl.value);
    const mod = parseStrictInt(els.rollMod.value);
    add(preview, h('b', null, str(hero.name) || '英雄'), ' · ' + ATTR_MAP[a].name + ' d' + dieOf(hero.attrs[a]) + ' + ' + ATTR_MAP[b].name + ' d' + dieOf(hero.attrs[b]) + ' · ' + (state.rollFree ? '自由检定（不设 DL）' : 'DL ' + (dl == null ? '—' : String(dl))) + ' · 修正 ' + (mod == null ? '—' : (mod >= 0 ? '+' + mod : String(mod))));
    if (a === b) add(preview, '（两项属性相同）');
  }

  function syncDlButtons() {
    const dl = parseStrictInt(els.rollDl.value);
    els.rollFree.setAttribute('aria-pressed', String(state.rollFree === true));
    for (const button of els.rollDlButtons) {
      button.setAttribute('aria-pressed', String(state.rollFree !== true && dl != null && String(dl) === button.dataset.dl));
    }
  }

  function showRollError(message) {
    els.rollError.hidden = !message;
    els.rollError.textContent = message || '';
  }

  function clearRollError() {
    if (!els.rollError.hidden) showRollError('');
  }

  function stepMod(delta) {
    let value = parseStrictInt(els.rollMod.value);
    if (value == null) value = 0;
    value = Math.max(-20, Math.min(30, value + delta));
    els.rollMod.value = String(value);
    clearRollError();
    updateRollPreview();
  }

  function ingestOwnRoll(raw) {
    const roll = normalizeRoll(raw, 'player');
    const exists = state.rolls.some(function (item) { return rollKey(item, 'player') === roll.id; });
    if (!exists) {
      state.rolls.unshift(raw);
      if (state.rolls.length > 80) state.rolls.length = 80;
      state.newRollIds.add(roll.id);
    }
    if (!state.latest || state.latest.id !== roll.id) {
      state.latest = roll;
      state.latestFresh = true;
    }
    renderFeed();
    renderLatest();
  }

  async function submitRoll(ev) {
    if (ev) ev.preventDefault();
    if (state.rolling) return;
    clearRollError();
    const hero = rollerHero();
    if (!state.snapshot || !hero || !rollerAttrs(hero).length) {
      showRollError('现在还不能掷骰，等 GM 把英雄卡发到牌桌上。');
      return;
    }
    const attrA = els.rollAttrA.value;
    const attrB = els.rollAttrB.value;
    if (!ATTR_MAP[attrA] || !ATTR_MAP[attrB]) {
      showRollError('请选择两个属性。');
      els.rollAttrA.focus();
      return;
    }
    const free = state.rollFree === true;
    let dl = null;
    if (!free) {
      dl = parseStrictInt(els.rollDl.value);
      if (dl == null || dl < 1 || dl > 40) {
        showRollError('难度 DL 需要是 1–40 的整数；不设难度请点「自由」。');
        els.rollDl.focus();
        return;
      }
    }
    const mod = parseStrictInt(els.rollMod.value);
    if (mod == null || mod < -20 || mod > 30) {
      showRollError('修正值需要是 -20 到 30 的整数。');
      els.rollMod.focus();
      return;
    }
    state.rolling = true;
    refreshRoller();
    let res;
    try {
      const rollBody = { token: state.token, heroId: String(hero.id), attrA: attrA, attrB: attrB, mod: mod, free: free };
      if (!free) rollBody.dl = dl;
      res = await fetchJSON('/api/roll', { method: 'POST', body: rollBody });
    } catch (err) {
      state.rolling = false;
      refreshRoller();
      showRollError('网络中断，没能把骰子送上桌。请检查连接后再试。');
      return;
    }
    state.rolling = false;
    if (!res.ok) {
      refreshRoller();
      showRollError((res.data && res.data.error) || ('掷骰失败（HTTP ' + res.status + '），请稍后再试。'));
      return;
    }
    const raw = res.data && res.data.roll ? res.data.roll : null;
    refreshRoller();
    if (raw) ingestOwnRoll(raw);
    else showRollError('骰子已经掷出，但服务器没有返回结果，请查看公开掷骰流。');
  }

  /* ------------------------------- actions ------------------------------- */

  function clearGateError() {
    if (state.gateError) setGateError('');
  }

  async function onJoinSubmit(ev) {
    if (ev) ev.preventDefault();
    if (state.joining || state.loading) return;
    const name = els.joinName.value.trim();
    if (!name) {
      setGateError('请先留下你的昵称。');
      els.joinName.focus();
      return;
    }
    if (Array.from(name).length > 16) {
      setGateError('昵称请控制在 16 个字符以内。');
      els.joinName.focus();
      return;
    }
    const heroId = els.joinHero.value || null;
    setGateError('');
    state.joining = true;
    renderGateInfo();
    let res;
    try {
      res = await fetchJSON('/api/join', { method: 'POST', body: { code: state.code, name: name, heroId: heroId } });
    } catch (err) {
      state.joining = false;
      renderGateInfo();
      setGateError('无法连接到牌桌服务，请检查网络后再试。');
      return;
    }
    if (!res.ok) {
      state.joining = false;
      if (res.status === 404) {
        showMissing();
        return;
      }
      let message = res.data && res.data.error ? String(res.data.error) : '';
      if (!message) message = res.status === 409 ? '这个英雄已经被其他玩家认领了，换一位，或选择先旁观。' : ('入座失败（HTTP ' + res.status + '），请稍后再试。');
      setGateError(message);
      renderGateInfo();
      refreshLobbyInfo();
      return;
    }
    const token = res.data && res.data.token ? String(res.data.token) : '';
    if (!token) {
      state.joining = false;
      setGateError('服务器没有发回座位令牌，请稍后再试。');
      renderGateInfo();
      return;
    }
    state.joining = false;
    state.token = token;
    saveToken(token);
    const player = res.data && res.data.player && typeof res.data.player === 'object' ? res.data.player : { name: name, heroId: heroId, heroName: null };
    state.you = normalizeYou(player, { name: name, heroId: heroId });
    if (!state.you.name) state.you.name = name;
    state.joined = true;
    state.removed = false;
    state.gateNotice = '';
    state.gateError = '';
    state.gateFocused = false;
    state.rollerHeroSig = '';
    state.rollerAttrSig = '';
    ensureSelfInPlayers();
    renderAll();
    connectEvents();
  }

  async function claimHero(heroId) {
    if (state.claiming || !state.joined) return;
    const nextId = heroId ? String(heroId) : null;
    state.claiming = true;
    state.claimError = '';
    updateClaimSelect();
    let res;
    try {
      res = await fetchJSON('/api/claim', { method: 'POST', body: { token: state.token, heroId: nextId } });
    } catch (err) {
      state.claiming = false;
      state.claimError = '网络中断，没能更换英雄，请稍后再试。';
      renderParty();
      return;
    }
    state.claiming = false;
    if (!res.ok) {
      state.claimError = (res.data && res.data.error) || (res.status === 409 ? '这位英雄已经被其他人认领了，请换一位，或先旁观。' : ('更换英雄失败（HTTP ' + res.status + '），请稍后再试。'));
      renderParty();
      refreshLobbyInfo();
      return;
    }
    const player = res.data && res.data.player && typeof res.data.player === 'object' ? res.data.player : {};
    state.you = normalizeYou({ id: player.id != null ? player.id : state.you.id, name: player.name != null ? player.name : state.you.name, heroId: nextId, heroName: player.heroName != null ? player.heroName : null }, state.you);
    const mine = state.players.find(function (p) { return p && String(p.id) === String(state.you.id); });
    if (mine) {
      mine.heroId = state.you.heroId;
      mine.heroName = state.you.heroName;
      mine.name = state.you.name;
    }
    if (nextId && heroList().some(function (hero) { return String(hero.id) === nextId; })) {
      els.rollHero.value = nextId;
      state.rollerAttrSig = '';
    }
    renderAll();
  }

  function askLeave() {
    if (state.joining) return;
    if (els.leaveDialog && typeof els.leaveDialog.showModal === 'function') {
      if (!els.leaveDialog.open) {
        try { els.leaveDialog.showModal(); return; } catch (err) { /* fall back to confirm */ }
      } else {
        return;
      }
    }
    if (window.confirm('离开桌边？离开后座位会空出，需要重新入座。')) doLeave();
  }

  function closeLeaveDialog() {
    if (els.leaveDialog && els.leaveDialog.open && typeof els.leaveDialog.close === 'function') {
      try { els.leaveDialog.close(); } catch (err) { /* ignore */ }
    }
  }

  async function doLeave() {
    closeLeaveDialog();
    const token = state.token;
    closeEvents();
    clearToken();
    state.token = null;
    state.you = null;
    state.joined = false;
    state.removed = false;
    state.claiming = false;
    state.rolling = false;
    state.claimError = '';
    state.rolls = [];
    state.newRollIds.clear();
    state.latest = null;
    state.latestFresh = false;
    state.snapshot = null;
    state.players = [];
    state.gmKnown = false;
    state.gmOnline = false;
    state.rollerHeroSig = '';
    state.rollerAttrSig = '';
    resetChatState();
    state.gateFocused = false;
    state.gateNotice = '你已离开桌边。要回来时，再入座即可。';
    state.gateError = '';
    state.gateOffline = false;
    setConn('idle');
    renderAll();
    const leaveReq = token
      ? fetchJSON('/api/leave', { method: 'POST', body: { token: token } }).catch(function () { return null; })
      : Promise.resolve(null);
    await leaveReq;
    await loadLobby();
  }

  async function retryLobby() {
    if (state.loading || state.joining) return;
    setGateError('');
    state.gateOffline = false;
    if (els.gate.open) renderGateInfo();
    await loadLobby();
  }

  function readCode() {
    const match = /^\/p\/([^/]+)\/?$/.exec(window.location.pathname);
    if (match) {
      try { return decodeURIComponent(match[1]).trim(); } catch (err) { return match[1].trim(); }
    }
    const params = new URLSearchParams(window.location.search);
    return (params.get('room') || params.get('code') || '').trim();
  }

  /* --------------------------------- init -------------------------------- */

  function hydrateIcons(root) {
    const nodes = root.querySelectorAll('[data-icon]');
    for (const node of nodes) {
      const name = node.getAttribute('data-icon');
      node.removeAttribute('data-icon');
      if (node.classList.contains('tt-ico')) node.innerHTML = svgIcon(name);
      else node.appendChild(icon(name));
    }
  }

  function bindEvents() {
    els.joinForm.addEventListener('submit', onJoinSubmit);
    els.joinName.addEventListener('input', clearGateError);
    els.joinHero.addEventListener('change', clearGateError);
    els.gateRetry.addEventListener('click', retryLobby);
    els.gate.addEventListener('cancel', function (ev) { ev.preventDefault(); });
    els.btnExit.addEventListener('click', askLeave);
    els.leaveCancel.addEventListener('click', closeLeaveDialog);
    els.leaveConfirm.addEventListener('click', function () { doLeave(); });
    els.claimSelect.addEventListener('change', function () { claimHero(els.claimSelect.value); });
    els.rollForm.addEventListener('submit', submitRoll);
    els.rollHero.addEventListener('change', function () {
      state.rollerAttrSig = '';
      clearRollError();
      updateRoller();
    });
    els.rollAttrA.addEventListener('change', function () { clearRollError(); updateRollPreview(); });
    els.rollAttrB.addEventListener('change', function () { clearRollError(); updateRollPreview(); });
    els.rollDl.addEventListener('input', function () { clearRollError(); state.rollFree = false; syncDlButtons(); updateRollPreview(); });
    els.rollMod.addEventListener('input', function () { clearRollError(); updateRollPreview(); });
    els.rollModDec.addEventListener('click', function () { stepMod(-1); });
    els.rollModInc.addEventListener('click', function () { stepMod(1); });
    els.rollFree.addEventListener('click', function () {
      if (state.rollFree) {
        state.rollFree = false;
        els.rollDl.value = String(state.rollDlMemo || 10);
      } else {
        state.rollDlMemo = parseStrictInt(els.rollDl.value) || 10;
        state.rollFree = true;
        els.rollDl.value = '';
      }
      clearRollError();
      refreshRoller();
    });
    for (const button of els.rollDlButtons) {
      button.addEventListener('click', function () {
        state.rollFree = false;
        els.rollDl.value = button.dataset.dl;
        clearRollError();
        refreshRoller();
      });
    }
    els.tabTable.addEventListener('click', function () { setTableView('table'); });
    els.tabTavern.addEventListener('click', function () { setTableView('tavern'); });
    els.tabTable.addEventListener('keydown', onTabKey);
    els.tabTavern.addEventListener('keydown', onTabKey);
    els.tavernForm.addEventListener('submit', function (ev) {
      ev.preventDefault();
      sendChat();
    });
    els.tavernInput.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing && ev.keyCode !== 229) {
        ev.preventDefault();
        sendChat();
      }
    });
    els.tavernInput.addEventListener('input', function () {
      if (state.chatError) setChatError('');
    });
    els.myRequestForm.addEventListener('submit', submitMyRequest);
    els.myRequestField.addEventListener('change', function () {
      setHeroRequestError('');
      updateMyHeroRequestUI();
    });
    els.myRequestDelta.addEventListener('input', function () {
      setHeroRequestError('');
      updateMyHeroRequestUI();
    });
    els.myRequestNote.addEventListener('input', function () {
      setHeroRequestError('');
    });
    els.myRequestList.addEventListener('click', function (ev) {
      const btn = ev.target.closest ? ev.target.closest('[data-withdraw-request]') : null;
      if (!btn) return;
      withdrawMyRequest(btn.getAttribute('data-withdraw-request'));
    });
    els.tavernModeIc.addEventListener('click', function () { setChatMode('ic'); });
    els.tavernModeOoc.addEventListener('click', function () { setChatMode('ooc'); });
    if (els.tavernModeWhisper) {
      els.tavernModeWhisper.addEventListener('click', function () { setChatMode('whisper'); });
    }
    els.tavernGoRoll.addEventListener('click', function () {
      setTableView('table');
      if (els.rollerPanel && typeof els.rollerPanel.scrollIntoView === 'function') {
        els.rollerPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      if (els.rollHero && typeof els.rollHero.focus === 'function') els.rollHero.focus({ preventScroll: true });
    });
    els.stagePortraitBtn.addEventListener('click', function () {
      if (els.stagePortraitFile && !els.stagePortraitBtn.disabled) els.stagePortraitFile.click();
    });
    els.stagePortraitFile.addEventListener('change', function () { uploadStagePortrait(); });
    els.stageCgToggle.addEventListener('click', toggleStageCg);
    els.stageCgZoom.addEventListener('click', openStageLightbox);
    els.stageLightboxClose.addEventListener('click', closeStageLightbox);
    els.stageLightbox.addEventListener('click', function (ev) {
      if (ev.target === els.stageLightbox) closeStageLightbox();
    });
    els.sessions.addEventListener('toggle', function (ev) {
      const target = ev.target;
      if (target && target.tagName === 'DETAILS' && target.dataset.key) {
        state.openSessions.set(target.dataset.key, !!target.open);
      }
    }, true);
    window.addEventListener('offline', function () {
      if (!state.joined) return;
      if (state.conn === 'online') setConn('reconnecting');
      // Probe for recovery even if the browser never fires 'online' (or the stream
      // stays half-open): the recheck reconnects as soon as /api/room answers again.
      if (state.conn !== 'online') scheduleRecheck(2000);
    });
    window.addEventListener('online', function () {
      if (state.joined && (state.conn === 'reconnecting' || state.conn === 'offline')) scheduleRecheck();
    });
  }

  function cacheEls() {
    els = {
      boot: $('boot'),
      roomCode: $('room-code'),
      conn: $('conn'),
      connText: $('conn-text'),
      connStrip: $('conn-strip'),
      connStripIco: $('conn-strip-ico'),
      connStripText: $('conn-strip-text'),
      who: $('who'),
      whoName: $('who-name'),
      whoHero: $('who-hero'),
      btnExit: $('btn-exit'),
      screenMissing: $('screen-missing'),
      missingTitle: $('missing-title'),
      missingText: $('missing-text'),
      missingTip: $('missing-tip'),
      screenTable: $('screen-table'),
      campaign: $('campaign'),
      campaignTitle: $('campaign-title'),
      campaignSummary: $('campaign-summary'),
      campaignMeta: $('campaign-meta'),
      waitingPanel: $('waiting-panel'),
      waitingSeats: $('waiting-seats'),
      layout: $('layout'),
      combatPanel: $('combat-panel'),
      combatBody: $('combat-body'),
      partyPanel: $('party-panel'),
      partyNote: $('party-note'),
      claimSelect: $('claim-select'),
      claimError: $('claim-error'),
      heroes: $('heroes'),
      clocksCount: $('clocks-count'),
      clocks: $('clocks'),
      threadsCount: $('threads-count'),
      threads: $('threads'),
      npcsCount: $('npcs-count'),
      npcs: $('npcs'),
      sessionsCount: $('sessions-count'),
      sessions: $('sessions'),
      rollerPanel: $('roller-panel'),
      rollLocked: $('roll-locked'),
      rollLockedText: $('roll-locked-text'),
      rollForm: $('roll-form'),
      rollHero: $('roll-hero'),
      rollAttrA: $('roll-attr-a'),
      rollAttrB: $('roll-attr-b'),
      rollDl: $('roll-dl'),
      rollFree: $('roll-dl-free'),
      rollMod: $('roll-mod'),
      rollModDec: $('roll-mod-dec'),
      rollModInc: $('roll-mod-inc'),
      rollPreview: $('roll-preview'),
      rollError: $('roll-error'),
      rollSubmit: $('roll-submit'),
      rollDlButtons: Array.from(document.querySelectorAll('.tt-dl-btn[data-dl]')),
      latestPanel: $('latest-panel'),
      latestBody: $('latest-body'),
      feedCount: $('feed-count'),
      feed: $('feed'),
      tabTable: $('tab-table'),
      tabTavern: $('tab-tavern'),
      paneTable: $('pane-table'),
      paneTavern: $('pane-tavern'),
      tavernBadge: $('tab-tavern-badge'),
      tavernLog: $('tavern-log'),
      tavernAnnounce: $('tavern-announce'),
      tavernError: $('tavern-error'),
      tavernForm: $('tavern-form'),
      tavernAs: $('tavern-as'),
      tavernModeIc: $('tavern-mode-ic'),
      tavernModeOoc: $('tavern-mode-ooc'),
      tavernModeWhisper: $('tavern-mode-whisper'),
      tavernInput: $('tavern-input'),
      tavernSend: $('tavern-send'),
      tavernPeople: $('tavern-people'),
      tavernPeopleNote: $('tavern-people-note'),
      tavernLive: $('tavern-live'),
      tavernLiveText: $('tavern-live-text'),
      tavernGoRoll: $('tavern-go-roll'),
      stageFrame: $('stage-frame'),
      stageBg: $('stage-bg'),
      stageEmptyText: $('stage-empty-text'),
      stageCast: $('stage-cast'),
      stageCg: $('stage-cg'),
      stageCgBg: $('stage-cg-bg'),
      stageCgImg: $('stage-cg-img'),
      stageBubble: $('stage-bubble'),
      stageBubbleName: $('stage-bubble-name'),
      stageBubbleText: $('stage-bubble-text'),
      stageCgZoom: $('stage-cg-zoom'),
      stageCgToggle: $('stage-cg-toggle'),
      stagePortraitBtn: $('stage-portrait-btn'),
      stagePortraitFile: $('stage-portrait-file'),
      stageNote: $('stage-note'),
      stageCaption: $('stage-caption'),
      stageCaptionTitle: $('stage-caption-title'),
      stageCaptionText: $('stage-caption-text'),
      stageLightbox: $('stage-lightbox'),
      stageLightboxClose: $('stage-lightbox-close'),
      stageLightboxImg: $('stage-lightbox-img'),
      stageLightboxTitle: $('stage-lightbox-title'),
      stageLightboxText: $('stage-lightbox-text'),
      myHeroPanel: $('my-hero-panel'),
      myHeroNote: $('my-hero-note'),
      myHeroState: $('my-hero-state'),
      myHeroLoading: $('my-hero-loading'),
      myHeroBody: $('my-hero-body'),
      myHeroHead: $('my-hero-head'),
      myHeroVitals: $('my-hero-vitals'),
      myHeroVitalsNote: $('my-hero-vitals-note'),
      myHeroDetails: $('my-hero-details'),
      myHeroSheet: $('my-hero-sheet'),
      myRequestCount: $('my-request-count'),
      myRequestForm: $('my-request-form'),
      myRequestField: $('my-request-field'),
      myRequestDelta: $('my-request-delta'),
      myRequestNote: $('my-request-note'),
      myRequestSubmit: $('my-request-submit'),
      myRequestPreview: $('my-request-preview'),
      myRequestError: $('my-request-error'),
      myRequestList: $('my-request-list'),
      gate: $('gate'),
      gateNotice: $('gate-notice'),
      gateError: $('gate-error'),
      gateRetry: $('gate-retry'),
      joinForm: $('join-form'),
      joinName: $('join-name'),
      joinHero: $('join-hero'),
      gateSubmit: $('gate-submit'),
      gateCampaignName: $('gate-campaign-name'),
      gateCampaignText: $('gate-campaign-text'),
      gateFacts: $('gate-facts'),
      leaveDialog: $('leave-dialog'),
      leaveCancel: $('leave-cancel'),
      leaveConfirm: $('leave-confirm')
    };
  }

  function boot() {
    state.code = readCode();
    els.roomCode.textContent = state.code || '—';
    els.boot.hidden = true;
    hydrateIcons(document);
    if (!state.code) {
      showMissing({
        title: '链接里没有房间码',
        text: '这个链接缺少房间码，请向 GM 要一份新的邀请链接。',
        tip: '邀请链接形如 …/p/房间码。'
      });
      return;
    }
    state.token = readToken();
    loadLobby();
  }

  function init() {
    cacheEls();
    bindEvents();
    boot();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
