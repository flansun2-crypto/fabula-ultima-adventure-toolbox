/*
 * 最终物语 · 冒险工具箱 — 网团控制台（GM 端）
 *
 * 这个文件只在打开 `/?gm=<GM_TOKEN>` 时生效：
 *   - 通过 /api/gm/state 把当前工具箱状态整理成“玩家可见”的共享快照推送出去；
 *   - 通过 SSE 接收在线玩家列表；
 *   - 在页面上提供一个浮动控制台：邀请链接、玩家列表、同步状态、服务信息。
 *
 * 不是房间服务的一部分：本地单机打开（没有 ?gm=）时本文件直接返回，不产生任何效果。
 */
(function () {
  'use strict';

  var params = new URLSearchParams(window.location.search);
  var gmToken = params.get('gm');
  if (!gmToken) return;
  if (window.__roomGmConsoleLoaded) return;
  window.__roomGmConsoleLoaded = true;

  var API_INFO = '/api/gm/info?token=' + encodeURIComponent(gmToken);
  var API_STATE = '/api/gm/state?token=' + encodeURIComponent(gmToken);
  var API_KICK = '/api/gm/kick?token=' + encodeURIComponent(gmToken);
  var API_CHAT = '/api/chat?token=' + encodeURIComponent(gmToken);
  var API_REQUEST = '/api/gm/request?token=' + encodeURIComponent(gmToken);

  var STATUS_LABELS = {
    dazed: '眩晕', angry: '愤怒', poisoned: '中毒', shaken: '动摇', slow: '缓慢', weak: '虚弱'
  };

  var info = null;
  var infoLoading = false;
  var infoRetryTimer = null;
  var infoFatal = false;
  var es = null;
  var esOpen = false;
  var conn = 'connecting'; // connecting | ok | reconnecting | error
  var presence = { players: [], gmOnline: false };
  var presenceLive = false;

  var lastKey = '';
  var pushBusy = false;
  var nextSyncAt = 0;
  var syncDebounce = null;
  var drawerOpen = false;
  var lastFocus = null;
  var pollTimer = null;
  var els = {};
  var tavern = {};
  var chat = {
    messages: [],
    loaded: false,
    unread: 0,
    mode: 'gm',
    npcName: '',
    whisperTo: '',
    draft: '',
    sending: false,
    error: '',
    lastSeenTime: 0,
    ownIds: {}
  };
  var stage = {
    data: null,
    loaded: false,
    cgDismissed: null,
    busy: false,
    noteTimer: null,
    dialogNoteTimer: null
  };
  var heroRequests = {
    items: [],
    loaded: false,
    busy: {}
  };

  function byId(id) { return document.getElementById(id); }

  function toast(message, tone) {
    try {
      if (window.FUApp && typeof window.FUApp.toast === 'function') window.FUApp.toast(message, tone || 'info');
    } catch (err) { /* ignore */ }
  }

  var SKELETON =
    '<button class="room-gm-fab is-connecting" id="room-gm-fab" type="button" aria-haspopup="dialog" aria-expanded="false" aria-controls="room-gm-drawer">' +
      '<span class="room-gm-fab-signal" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 12.5a13 13 0 0 1 19 0"/><path d="M5.5 15.5a9 9 0 0 1 13 0"/><path d="M8.5 18.5a5 5 0 0 1 7 0"/><circle cx="12" cy="21" r=".8" fill="currentColor" stroke="none"/></svg></span>' +
      '<span class="room-gm-fab-label">网团控制台</span>' +
      '<span class="room-gm-fab-meta" id="room-gm-fab-meta">连接中…</span>' +
    '</button>' +
    '<div class="room-gm-layer" id="room-gm-layer" hidden>' +
      '<div class="room-gm-scrim" data-room-gm-close="1"></div>' +
      '<aside class="room-gm-drawer" id="room-gm-drawer" role="dialog" aria-modal="true" aria-labelledby="room-gm-title" tabindex="-1">' +
        '<header class="room-gm-head">' +
          '<div class="room-gm-kicker">ONLINE TABLE · GM CONSOLE</div>' +
          '<div class="room-gm-head-row">' +
            '<div>' +
              '<h2 class="room-gm-title" id="room-gm-title">网团控制台</h2>' +
              '<p class="room-gm-head-sub">把朋友请到同一张桌边：他们看到的是战役、英雄、冲突和公开掷骰；GM 备注仍留在你这边。</p>' +
            '</div>' +
            '<button class="room-gm-x" type="button" aria-label="关闭网团控制台" data-room-gm-close="1"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m6 6 12 12M18 6 6 18"/></svg></button>' +
          '</div>' +
          '<div class="room-gm-statusline" id="room-gm-statusline"></div>' +
        '</header>' +
        '<div class="room-gm-body" id="room-gm-body">' +
          '<div class="room-gm-alert" id="room-gm-alert" role="alert" hidden></div>' +
          '<section class="room-gm-card" aria-labelledby="room-gm-invite-title">' +
            '<div class="room-gm-card-head"><div class="room-gm-card-title"><div class="room-gm-card-kicker">INVITE</div><h3 id="room-gm-invite-title">邀请玩家</h3></div></div>' +
            '<div class="room-gm-code-row"><span class="room-gm-code-label">房间码</span><span class="room-gm-code-value" id="room-gm-code">······</span><button class="room-gm-btn is-small" type="button" id="room-gm-copy-code">复制房间码</button></div>' +
            '<div class="room-gm-links" id="room-gm-links"></div>' +
            '<p class="room-gm-hint">局域网链接适合连同一个 Wi-Fi 的朋友；远程朋友需要公网链接（启动时加 <code>--public-url</code> 或 <code>--tunnel</code>）。朋友在手机上打开链接就能加入桌边。</p>' +
          '</section>' +
          '<section class="room-gm-card room-gm-roll-card" aria-labelledby="room-gm-roll-title">' +
            '<div class="room-gm-card-head"><div class="room-gm-card-title"><div class="room-gm-card-kicker">NPC DICE</div><h3 id="room-gm-roll-title">替 NPC / 敌方掷骰</h3></div><button class="room-gm-btn is-primary is-small" type="button" data-room-gm-roll="npc">打开掷骰页</button></div>' +
            '<p class="room-gm-note">在「掷骰与检定」页把「掷骰者」切到 <b>NPC / 敌方</b>，输入名字、选两枚骰即可。结果会写入公开检定记录，并同步到玩家牌桌的公开掷骰流。</p>' +
          '</section>' +
          '<section class="room-gm-card" aria-labelledby="room-gm-players-title">' +
            '<div class="room-gm-card-head"><div class="room-gm-card-title"><div class="room-gm-card-kicker">TABLE</div><h3 id="room-gm-players-title">桌边玩家<span class="room-gm-player-count" id="room-gm-player-count"></span></h3></div></div>' +
            '<div class="room-gm-players" id="room-gm-players"></div>' +
          '</section>' +
          '<section class="room-gm-card" aria-labelledby="room-gm-requests-title">' +
            '<div class="room-gm-card-head"><div class="room-gm-card-title"><div class="room-gm-card-kicker">HERO CHANGES</div><h3 id="room-gm-requests-title">英雄资源申请<span class="room-gm-player-count" id="room-gm-request-count"></span></h3></div></div>' +
            '<div class="room-gm-requests" id="room-gm-requests"></div>' +
            '<p class="room-gm-note">玩家提交 HP / MP / IP / FP 的增减申请；批准后只在这台电脑上应用，并立刻同步给牌桌。玩家不能直接改自己的数值。</p>' +
          '</section>' +
          '<section class="room-gm-card" aria-labelledby="room-gm-sync-title">' +
            '<div class="room-gm-card-head"><div class="room-gm-card-title"><div class="room-gm-card-kicker">SYNC</div><h3 id="room-gm-sync-title">牌桌同步</h3></div><button class="room-gm-btn is-primary is-small" type="button" id="room-gm-sync-now">立即同步</button></div>' +
            '<div class="room-gm-sync-row"><span class="room-gm-sync-state" id="room-gm-sync-state">尚未同步</span></div>' +
            '<p class="room-gm-note">你在这边的修改会自动推到牌桌。玩家看到：<b>当前战役、英雄卡、当前冲突、GM 公开线索 / 命刻 / 团记、公开检定记录</b>；不会看到 NPC 备注、英雄笔记等 GM 私有内容。</p>' +
          '</section>' +
          '<details class="room-gm-details"><summary>服务信息</summary><dl class="room-gm-kv" id="room-gm-service-info"></dl></details>' +
        '</div>' +
        '<footer class="room-gm-foot"><b>关闭这个页面不会立刻关闭房间</b>；房间服务在终端里运行，按 <code>Ctrl+C</code> 结束。关闭服务后，玩家会回到「等待 GM」。</footer>' +
      '</aside>' +
    '</div>';

  /* ----------------------------- DOM / drawer ----------------------------- */

  function buildDom() {
    document.body.insertAdjacentHTML('beforeend', SKELETON);
    els.fab = byId('room-gm-fab');
    els.fabMeta = byId('room-gm-fab-meta');
    els.layer = byId('room-gm-layer');
    els.drawer = byId('room-gm-drawer');
    els.statusline = byId('room-gm-statusline');
    els.alert = byId('room-gm-alert');
    els.code = byId('room-gm-code');
    els.copyCode = byId('room-gm-copy-code');
    els.links = byId('room-gm-links');
    els.players = byId('room-gm-players');
    els.playerCount = byId('room-gm-player-count');
    els.requests = byId('room-gm-requests');
    els.requestCount = byId('room-gm-request-count');
    els.syncState = byId('room-gm-sync-state');
    els.syncNow = byId('room-gm-sync-now');
    els.serviceInfo = byId('room-gm-service-info');
  }

  function openDrawer() {
    if (!els.layer || drawerOpen) return;
    drawerOpen = true;
    lastFocus = document.activeElement;
    els.layer.hidden = false;
    document.body.classList.add('room-gm-locked');
    els.fab.setAttribute('aria-expanded', 'true');
    window.setTimeout(function () {
      if (!drawerOpen) return;
      try { els.drawer.focus({ preventScroll: true }); } catch (err) { try { els.drawer.focus(); } catch (e) {} }
    }, 30);
  }

  function closeDrawer() {
    if (!els.layer || !drawerOpen) return;
    drawerOpen = false;
    els.layer.hidden = true;
    document.body.classList.remove('room-gm-locked');
    els.fab.setAttribute('aria-expanded', 'false');
    if (lastFocus && typeof lastFocus.focus === 'function') {
      try { lastFocus.focus({ preventScroll: true }); } catch (err) { try { lastFocus.focus(); } catch (e) {} }
    }
  }

  function bindUi() {
    els.fab.addEventListener('click', function () {
      if (drawerOpen) closeDrawer(); else openDrawer();
    });
    els.layer.addEventListener('click', function (e) {
      var closer = e.target.closest ? e.target.closest('[data-room-gm-close]') : null;
      if (closer) { closeDrawer(); return; }
      var rollBtn = e.target.closest ? e.target.closest('[data-room-gm-roll]') : null;
      if (rollBtn) {
        closeDrawer();
        if (window.FUApp && typeof window.FUApp.openDiceRoller === 'function') {
          window.FUApp.openDiceRoller(rollBtn.getAttribute('data-room-gm-roll') || 'npc');
        }
      }
    });
    document.addEventListener('keydown', function (e) {
      if (!drawerOpen) return;
      if (e.key === 'Escape' || e.key === 'Esc') {
        e.preventDefault();
        e.stopPropagation();
        closeDrawer();
        return;
      }
      if (e.key === 'Tab') {
        var nodes = els.drawer.querySelectorAll('button:not([disabled]), a[href], summary, [tabindex]:not([tabindex="-1"])');
        var vis = Array.prototype.filter.call(nodes, function (n) { return n.offsetParent !== null; });
        if (!vis.length) return;
        var first = vis[0];
        var last = vis[vis.length - 1];
        if (e.shiftKey && (document.activeElement === first || document.activeElement === els.drawer)) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    }, true);

    els.links.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('[data-copy-url]') : null;
      if (!btn) return;
      copyText(btn.getAttribute('data-copy-url') || '', btn, '已复制玩家链接');
    });
    els.copyCode.addEventListener('click', function () {
      if (!info) return;
      copyText(info.code, els.copyCode, '已复制房间码');
    });
    els.players.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('[data-kick-player]') : null;
      if (!btn) return;
      kickPlayer(btn.getAttribute('data-kick-player') || '');
    });
    els.requests.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('[data-request-action]') : null;
      if (!btn) return;
      resolveHeroRequest(btn.getAttribute('data-request-id') || '', btn.getAttribute('data-request-action') || '');
    });
    els.syncNow.addEventListener('click', function () {
      if (!info) { refreshInfo(); return; }
      maybePush(true);
    });
    els.alert.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('[data-room-gm-retry]') : null;
      if (!btn) return;
      refreshInfo();
    });
    window.addEventListener('fu:persist', requestSync);
  }

  /* ------------------------------ copy helpers ---------------------------- */

  function flashCopied(button, text) {
    var label = button.getAttribute('data-original-label') || button.textContent;
    button.setAttribute('data-original-label', label);
    button.textContent = text || '已复制';
    button.classList.add('is-copied');
    window.setTimeout(function () {
      if (!button || !button.isConnected) return;
      button.textContent = label;
      button.classList.remove('is-copied');
    }, 1400);
  }

  function copyText(text, button, successToast) {
    function success() {
      flashCopied(button, '已复制');
      if (successToast) toast(successToast, 'success');
    }
    function legacy() {
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', 'readonly');
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        ta.style.top = '0';
        document.body.appendChild(ta);
        ta.select();
        var ok = document.execCommand('copy');
        document.body.removeChild(ta);
        if (ok) { success(); return; }
      } catch (err) { /* ignore */ }
      toast('复制失败，请手动选中链接复制。', 'error');
    }
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(success, legacy);
    } else {
      legacy();
    }
  }

  /* ----------------------------- chrome / status -------------------------- */

  function onlineCount() {
    return (presence.players || []).filter(function (p) { return p.online; }).length;
  }

  function setConn(next) {
    if (conn === next) { renderStatusline(); updateFab(); updateTavernLive(); return; }
    conn = next;
    renderStatusline();
    updateFab();
    updateTavernLive();
  }

  function updateFab() {
    if (!els.fab) return;
    els.fab.classList.toggle('is-connecting', conn === 'connecting' || conn === 'reconnecting');
    els.fab.classList.toggle('is-error', conn === 'error');
    var meta;
    if (!info) meta = conn === 'error' ? '未连接' : '连接中…';
    else {
      meta = onlineCount() + ' 人在线' + (conn === 'reconnecting' ? ' · 重连中' : '');
      var waiting = pendingRequestCount();
      if (waiting) meta += ' · ' + waiting + ' 条申请';
    }
    els.fabMeta.textContent = meta;
  }

  function pill(text, cls) {
    var s = document.createElement('span');
    s.className = 'room-gm-pill' + (cls ? ' ' + cls : '');
    s.textContent = text;
    return s;
  }

  function renderStatusline() {
    if (!els.statusline) return;
    els.statusline.textContent = '';
    if (info) {
      els.statusline.appendChild(pill('房间 ' + info.code));
      els.statusline.appendChild(pill(onlineCount() + ' 人在线'));
      var waitingRequests = pendingRequestCount();
      if (waitingRequests) els.statusline.appendChild(pill(waitingRequests + ' 条英雄申请待处理', 'is-warn'));
    }
    if (conn === 'ok') els.statusline.appendChild(pill('实时同步中', 'is-ok'));
    else if (conn === 'reconnecting') els.statusline.appendChild(pill('连接中断，重连中…', 'is-warn'));
    else if (conn === 'error') els.statusline.appendChild(pill('房间服务未连接', 'is-error'));
    else els.statusline.appendChild(pill('正在连接房间…', 'is-warn'));
  }

  function renderAlert(titleText, message, fatal) {
    if (!els.alert) return;
    els.alert.textContent = '';
    els.alert.hidden = false;
    var b = document.createElement('b');
    b.textContent = titleText;
    els.alert.appendChild(b);
    var p = document.createElement('div');
    p.textContent = message;
    els.alert.appendChild(p);
    var hint = document.createElement('div');
    hint.style.opacity = '0.85';
    hint.textContent = fatal
      ? '请回到运行房间服务的终端，复制新打印的 GM 控制台链接（带 ?gm=…）重新打开。'
      : '请确认终端里的房间服务仍在运行；页面会自动重试，也可以点下面的按钮。';
    els.alert.appendChild(hint);
    if (!fatal) {
      var actions = document.createElement('div');
      actions.className = 'room-gm-alert-actions';
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'room-gm-btn is-small';
      btn.setAttribute('data-room-gm-retry', '1');
      btn.textContent = '重新连接';
      actions.appendChild(btn);
      els.alert.appendChild(actions);
    }
  }

  function clearAlert() {
    if (!els.alert) return;
    els.alert.hidden = true;
    els.alert.textContent = '';
  }

  /* --------------------------------- info --------------------------------- */

  function parseFetch(res) {
    return res.text().then(function (text) {
      var json = null;
      try { json = JSON.parse(text); } catch (err) { /* not json */ }
      return { status: res.status, json: json };
    });
  }

  function errorMessage(res, fallback) {
    if (res && res.json && res.json.error) return res.json.error;
    if (res && res.status) return fallback + '（HTTP ' + res.status + '）';
    return fallback;
  }

  function refreshInfo() {
    if (infoLoading || infoFatal) return;
    infoLoading = true;
    fetch(API_INFO, { cache: 'no-store' }).then(function (res) {
      return parseFetch(res);
    }).then(function (res) {
      if (!res.json || !res.json.ok) {
        var fatal = res.status === 403 || res.status === 404;
        var message = errorMessage(res, '房间服务没有正常回应');
        if (fatal) infoFatal = true;
        setConn('error');
        clearInfoRetry();
        renderAlert(fatal ? '这个 GM 链接已失效' : '还连不上房间服务', fatal ? '房间服务拒绝了这次连接：' + message : message, fatal);
        if (!fatal) scheduleInfoRetry();
        return;
      }
      clearInfoRetry();
      infoFatal = false;
      var firstInfo = !info;
      if (es && info && res.json.code !== info.code) {
        try { es.close(); } catch (err) { /* ignore */ }
        es = null;
        esOpen = false;
      }
      info = res.json;
      clearAlert();
      if (!presenceLive) presence = { players: info.players || [], gmOnline: info.gmOnline };
      setConn('ok');
      openEvents();
      applyInfo();
      // 首次连接或断线恢复后强制对齐一次；之后靠 key 比较避免重复推送。
      maybePush(true);
      if (firstInfo) {
        // 让窗口读屏/键盘用户一开始就知道控制台的位置；焦点在打开后移入抽屉。
        openDrawer();
      }
    }).catch(function (err) {
      setConn('error');
      var message = '连不上房间服务（/api/gm/info）。请确认终端里的 node room-server.js 仍在运行。';
      renderAlert('还连不上房间服务', message, false);
      scheduleInfoRetry();
    }).then(function () {
      infoLoading = false;
    });
  }

  function clearInfoRetry() {
    if (infoRetryTimer) { clearTimeout(infoRetryTimer); infoRetryTimer = null; }
  }

  function scheduleInfoRetry() {
    if (infoRetryTimer || infoFatal) return;
    infoRetryTimer = window.setTimeout(function () {
      infoRetryTimer = null;
      refreshInfo();
    }, 3000);
  }

  function applyInfo() {
    if (!info) return;
    els.code.textContent = info.code || '······';
    renderInvites(info.invites || {});
    renderServiceInfo();
    renderPlayers();
    if (Array.isArray(info.requests) && !heroRequests.loaded) applyHeroRequestHistory(info.requests);
    renderHeroRequests();
    renderStatusline();
    updateFab();
    renderTavernPeople();
    updateTavernCompose();
    updateTavernLive();
  }

  /* ---------------------------- hero requests ----------------------------- */

  var REQUEST_FIELDS = { hp: '生命 HP', mp: '精神 MP', ip: '道具点 IP', fp: '物语点 FP' };
  var REQUEST_STATUSES = { pending: '等待处理', approved: '已批准', rejected: '已拒绝', cancelled: '已取消' };

  function requestNode(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = String(text);
    return node;
  }

  function pendingRequestCount() {
    return (heroRequests.items || []).filter(function (r) { return r && r.status === 'pending'; }).length;
  }

  function applyHeroRequestHistory(list) {
    heroRequests.items = (Array.isArray(list) ? list : []).filter(function (r) { return r && r.id; });
    heroRequests.loaded = true;
    renderHeroRequests();
  }

  function upsertHeroRequest(item) {
    if (!item || !item.id) return;
    var found = false;
    for (var i = 0; i < heroRequests.items.length; i++) {
      if (heroRequests.items[i].id === item.id) {
        heroRequests.items[i] = item;
        found = true;
        break;
      }
    }
    if (!found) heroRequests.items.unshift(item);
    heroRequests.loaded = true;
    renderHeroRequests();
  }

  function requestWhen(ms) {
    if (!ms) return '';
    var d = new Date(ms);
    if (isNaN(d.getTime())) return '';
    return pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  function requestResolvedMeta(r) {
    var bits = [];
    if (r.resolvedBy === 'gm') bits.push('GM');
    else if (r.resolvedBy === 'player') bits.push('玩家');
    else if (r.status === 'cancelled') bits.push('系统');
    var when = requestWhen(r.resolvedAt);
    if (when) bits.push(when);
    return bits.join(' · ');
  }

  function buildHeroRequestRow(r) {
    var row = requestNode('div', 'room-gm-request' + (r.status === 'pending' ? ' is-pending' : ''));
    var head = requestNode('div', 'room-gm-request-head');
    var who = requestNode('div', 'room-gm-request-who');
    who.appendChild(requestNode('b', 'room-gm-request-hero', r.heroName || '已移除的英雄'));
    who.appendChild(requestNode('span', 'room-gm-request-player', ' · ' + (r.playerName || '玩家')));
    head.appendChild(who);
    head.appendChild(requestNode('span', 'room-gm-request-time', requestWhen(r.at)));
    row.appendChild(head);

    var change = requestNode('div', 'room-gm-request-change');
    change.appendChild(requestNode('span', 'room-gm-request-field', REQUEST_FIELDS[r.field] || String(r.field || '')));
    change.appendChild(requestNode('span', 'room-gm-request-delta' + (r.delta < 0 ? ' is-down' : ' is-up'), (r.delta > 0 ? '+' : '') + r.delta));
    change.appendChild(requestNode('span', 'room-gm-request-before', '提交时 ' + r.before + ' → ' + r.after));
    row.appendChild(change);
    if (r.note) row.appendChild(requestNode('p', 'room-gm-request-note', '说明：' + r.note));

    var foot = requestNode('div', 'room-gm-request-foot');
    foot.appendChild(requestNode('span', 'room-gm-request-status is-' + (r.status || 'pending'), REQUEST_STATUSES[r.status] || String(r.status || '')));
    if (r.status === 'pending') {
      var busy = !!heroRequests.busy[r.id];
      var fieldLabel = REQUEST_FIELDS[r.field] || '资源';
      var reject = requestNode('button', 'room-gm-btn is-small', '拒绝');
      reject.type = 'button';
      reject.setAttribute('data-request-action', 'reject');
      reject.setAttribute('data-request-id', r.id);
      reject.disabled = busy;
      reject.setAttribute('aria-label', '拒绝 ' + (r.playerName || '玩家') + ' 的' + fieldLabel + '申请');
      var approve = requestNode('button', 'room-gm-btn is-primary is-small', busy ? '处理中…' : '批准');
      approve.type = 'button';
      approve.setAttribute('data-request-action', 'approve');
      approve.setAttribute('data-request-id', r.id);
      approve.disabled = busy;
      approve.setAttribute('aria-label', '批准 ' + (r.playerName || '玩家') + ' 的' + fieldLabel + '申请');
      foot.appendChild(reject);
      foot.appendChild(approve);
    } else {
      var meta = requestResolvedMeta(r);
      if (meta) foot.appendChild(requestNode('span', 'room-gm-request-resolved', meta));
      if (r.resolveNote) foot.appendChild(requestNode('span', 'room-gm-request-resolved-note', r.resolveNote));
    }
    row.appendChild(foot);
    return row;
  }

  function renderHeroRequests() {
    if (!els.requests) return;
    els.requests.textContent = '';
    var pending = heroRequests.items.filter(function (r) { return r.status === 'pending'; }).sort(function (a, b) { return (a.at || 0) - (b.at || 0); });
    var resolved = heroRequests.items.filter(function (r) { return r.status !== 'pending'; }).sort(function (a, b) { return (b.resolvedAt || b.at || 0) - (a.resolvedAt || a.at || 0); }).slice(0, 8);
    if (els.requestCount) els.requestCount.textContent = pending.length ? ' · ' + pending.length + ' 条待处理' : '';
    if (!heroRequests.items.length) {
      els.requests.appendChild(requestNode('div', 'room-gm-empty', heroRequests.loaded ? '还没有资源申请。玩家在牌桌的「我的英雄」里提交后会出现在这里。' : '正在读取资源申请…'));
    } else {
      pending.concat(resolved).forEach(function (r) { els.requests.appendChild(buildHeroRequestRow(r)); });
      if (!pending.length) els.requests.appendChild(requestNode('div', 'room-gm-request-foot', '当前没有待处理的申请。'));
    }
    renderStatusline();
    updateFab();
  }

  function resolveHeroRequest(id, action) {
    if (!id || heroRequests.busy[id]) return;
    if (action !== 'approve' && action !== 'reject') return;
    var item = heroRequests.items.filter(function (r) { return r.id === id; })[0];
    if (!item) return;

    heroRequests.busy[id] = true;
    renderHeroRequests();
    fetch(API_REQUEST, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: id, action: action })
    }).then(function (res) {
      return parseFetch(res);
    }).then(function (res) {
      if (!res.json || !res.json.ok) throw new Error(errorMessage(res, '处理申请失败'));
      var updated = res.json.request || null;
      if (action === 'approve') {
        var applied = null;
        var failText = '';
        try {
          if (!window.FUApp || typeof window.FUApp.applyHeroResource !== 'function') throw new Error('工具箱尚未准备好。');
          applied = window.FUApp.applyHeroResource(item.heroId, item.field, item.delta);
        } catch (err) {
          failText = err && err.message ? err.message : '未知错误';
        }
        if (failText) toast('申请已批准，但这边没能应用：' + failText, 'error');
        else if (applied && !applied.changed) toast('申请已批准；数值已在边界，没有变化。', 'info');
      } else {
        toast('已拒绝这条申请。', 'info');
      }
      if (updated) upsertHeroRequest(updated);
      else renderHeroRequests();
    }).catch(function (err) {
      toast('处理失败：' + (err && err.message ? err.message : '未知错误'), 'error');
    }).then(function () {
      delete heroRequests.busy[id];
      renderHeroRequests();
    });
  }

  function renderInvites(invites) {
    els.links.textContent = '';
    var rows = [];
    if (invites.public) rows.push({ label: '公网链接', sub: '远程朋友可用', url: invites.public });
    (invites.lan || []).forEach(function (url) {
      var host = url;
      try { host = new URL(url).host; } catch (err) { /* keep */ }
      rows.push({ label: '局域网', sub: host, url: url });
    });
    if (invites.local) rows.push({ label: '仅本机', sub: '这台电脑上打开', url: invites.local });
    if (!rows.length) {
      var empty = document.createElement('div');
      empty.className = 'room-gm-empty';
      empty.textContent = '还没有可用的玩家链接。请确认房间里服务已启动，并检查本机网络。';
      els.links.appendChild(empty);
      return;
    }
    rows.forEach(function (row) {
      var wrap = document.createElement('div');
      wrap.className = 'room-gm-link';
      var label = document.createElement('div');
      label.className = 'room-gm-link-label';
      label.appendChild(document.createTextNode(row.label));
      if (row.sub) {
        var sub = document.createElement('span');
        sub.textContent = row.sub;
        label.appendChild(sub);
      }
      var urlEl = document.createElement('div');
      urlEl.className = 'room-gm-link-url';
      urlEl.textContent = row.url;
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'room-gm-btn is-small';
      btn.textContent = '复制';
      btn.setAttribute('aria-label', '复制' + row.label + '：' + row.url);
      btn.setAttribute('data-copy-url', row.url);
      wrap.appendChild(label);
      wrap.appendChild(urlEl);
      wrap.appendChild(btn);
      els.links.appendChild(wrap);
    });
    var tunnel = (info && info.tunnel) || {};
    if (!invites.public && tunnel.requested) {
      var note = document.createElement('div');
      note.className = 'room-gm-empty';
      if (tunnel.state === 'failed') {
        note.textContent = '公网隧道没有建立成功：' + (tunnel.message || '未知原因') +
          ' 局域网链接现在就能用；稍后重新开团可以再试。';
      } else {
        note.textContent = '公网隧道正在建立' +
          (tunnel.state === 'connecting' ? '（隧道已创建，正在等待公网地址可访问）' : '') +
          '… 就绪后这里会自动出现公网邀请链接（通常 10–70 秒，首次偶尔更久）。局域网链接现在就能用。';
      }
      els.links.appendChild(note);
    }
  }

  function pad2(n) { return n < 10 ? '0' + n : String(n); }
  function fmtClock(d) { return pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds()); }
  function fmtDateTime(ms) {
    if (!ms) return '—';
    var d = new Date(ms);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  function renderServiceInfo() {
    els.serviceInfo.textContent = '';
    if (!info) return;
    var tunnel = info.tunnel || {};
    var publicText;
    if (info.invites && info.invites.public) {
      publicText = info.invites.public.replace(/\/p\/[A-Za-z0-9]+$/, '');
    } else if (tunnel.requested && tunnel.state === 'failed') {
      publicText = '公网隧道建立失败（仍可使用局域网）';
    } else if (tunnel.requested) {
      publicText = '公网隧道建立中…';
    } else {
      publicText = '未设置（局域网内使用）';
    }
    var rows = [
      ['房间码', info.code],
      ['状态版本', '#' + (info.revision || 0)],
      ['服务启动', fmtDateTime(info.startedAt)],
      ['页面来源', location.origin],
      ['公网地址', publicText]
    ];
    rows.forEach(function (r) {
      var dt = document.createElement('dt');
      dt.textContent = r[0];
      var dd = document.createElement('dd');
      dd.textContent = r[1];
      els.serviceInfo.appendChild(dt);
      els.serviceInfo.appendChild(dd);
    });
  }

  /* ------------------------------ presence/UI ----------------------------- */

  function renderPlayers() {
    els.players.textContent = '';
    var players = (presence.players || []).slice();
    els.playerCount.textContent = players.length ? ' · ' + players.length + ' 人' : '';
    if (!players.length) {
      var empty = document.createElement('div');
      empty.className = 'room-gm-empty';
      var b = document.createElement('b');
      b.textContent = '还没有玩家加入';
      empty.appendChild(b);
      empty.appendChild(document.createTextNode('复制上面的玩家链接发给朋友；TA 打开后填写昵称，就能坐到桌边。'));
      els.players.appendChild(empty);
      return;
    }
    players.forEach(function (p) {
      var row = document.createElement('div');
      row.className = 'room-gm-player';

      var avatar = document.createElement('span');
      avatar.className = 'room-gm-avatar';
      avatar.setAttribute('aria-hidden', 'true');
      avatar.textContent = (Array.from(String(p.name || '?'))[0] || '?');

      var main = document.createElement('div');
      main.className = 'room-gm-player-main';
      var nameLine = document.createElement('div');
      nameLine.className = 'room-gm-player-name';
      var nameEl = document.createElement('span');
      nameEl.textContent = p.name || '未命名玩家';
      nameLine.appendChild(nameEl);
      var dot = document.createElement('span');
      dot.className = 'room-gm-presence-dot' + (p.online ? ' online' : '');
      nameLine.appendChild(dot);
      var stateText = document.createElement('span');
      stateText.className = 'room-gm-presence-text' + (p.online ? ' online' : '');
      stateText.textContent = p.online ? '在线' : '离线';
      nameLine.appendChild(stateText);
      main.appendChild(nameLine);
      var heroLine = document.createElement('div');
      heroLine.className = 'room-gm-player-hero';
      if (p.heroId) {
        heroLine.appendChild(document.createTextNode('扮演：'));
        var heroB = document.createElement('b');
        heroB.textContent = p.heroName || String(p.heroId);
        heroLine.appendChild(heroB);
      } else {
        heroLine.textContent = '旁观中，还未认领英雄';
      }
      main.appendChild(heroLine);

      var kick = document.createElement('button');
      kick.type = 'button';
      kick.className = 'room-gm-kick';
      kick.textContent = '移除';
      kick.setAttribute('data-kick-player', p.id || '');
      kick.setAttribute('aria-label', '把 ' + (p.name || '这位玩家') + ' 移出桌边');
      kick.title = '移除后 TA 需要重新用邀请链接加入';

      row.appendChild(avatar);
      row.appendChild(main);
      row.appendChild(kick);
      els.players.appendChild(row);
    });
  }

  function kickPlayer(playerId) {
    if (!playerId) return;
    var p = (presence.players || []).filter(function (x) { return x.id === playerId; })[0];
    if (!p) return;
    var ok = window.confirm('把「' + p.name + '」移出桌边？\nTA 的当前连接会断开，需要重新用邀请链接加入。');
    if (!ok) return;
    fetch(API_KICK, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerId: playerId })
    }).then(function (res) {
      return parseFetch(res);
    }).then(function (res) {
      if (!res.json || !res.json.ok) throw new Error(errorMessage(res, '移除失败'));
      toast('已把 ' + p.name + ' 移出桌边。', 'success');
      refreshInfo();
    }).catch(function (err) {
      toast('移除失败：' + (err && err.message ? err.message : '未知错误'), 'error');
    });
  }

  /* --------------------------------- SSE ---------------------------------- */

  function openEvents() {
    if (es || !info) return;
    try {
      es = new EventSource('/api/events?code=' + encodeURIComponent(info.code) + '&token=' + encodeURIComponent(gmToken));
    } catch (err) {
      setConn('reconnecting');
      return;
    }
    es.addEventListener('hello', function () {
      esOpen = true;
      setConn('ok');
      maybePush(false);
      // SSE 重连后补一次 info，避免错过隧道状态变化（例如公网链接刚就绪）。
      refreshInfo();
    });
    es.addEventListener('info', function (e) {
      try {
        var data = JSON.parse(e.data);
        if (!data || !info) return;
        if (data.invites) info.invites = data.invites;
        if (data.tunnel) info.tunnel = data.tunnel;
        applyInfo();
      } catch (err) { /* ignore malformed */ }
    });
    es.addEventListener('presence', function (e) {
      try {
        var data = JSON.parse(e.data);
        if (data && Array.isArray(data.players)) {
          presence = { players: data.players, gmOnline: !!data.gmOnline };
          presenceLive = true;
          renderPlayers();
          renderStatusline();
          updateFab();
          renderTavernPeople();
          updateTavernLive();
        }
      } catch (err) { /* ignore malformed */ }
    });
    es.addEventListener('chat', function (e) {
      try {
        var data = JSON.parse(e.data);
        if (data && Array.isArray(data.messages)) applyTavernHistory(data.messages);
        else if (data && data.message) applyTavernLive(data.message);
      } catch (err) { /* ignore malformed */ }
    });
    es.addEventListener('chat-remove', function (e) {
      try {
        var data = JSON.parse(e.data);
        if (data && data.id) removeTavernMessageLocally(data.id);
      } catch (err) { /* ignore malformed */ }
    });
    es.addEventListener('chat-clear', function () {
      chat.messages = [];
      chat.loaded = true;
      chat.unread = 0;
      if (tavernVisible()) renderTavernChat(true);
      updateUnreadBadge();
      updateTavernCompose();
      renderGmStage();
    });
    es.addEventListener('stage', function (e) {
      try {
        var data = JSON.parse(e.data);
        if (data && typeof data === 'object') applyStageData(data);
      } catch (err) { /* ignore malformed */ }
    });
    es.addEventListener('requests', function (e) {
      try {
        var data = JSON.parse(e.data);
        if (data && Array.isArray(data.requests)) applyHeroRequestHistory(data.requests);
      } catch (err) { /* ignore malformed */ }
    });
    es.addEventListener('request', function (e) {
      try {
        var data = JSON.parse(e.data);
        if (data && data.request) upsertHeroRequest(data.request);
      } catch (err) { /* ignore malformed */ }
    });
    es.onerror = function () {
      esOpen = false;
      if (infoFatal) return;
      setConn('reconnecting');
    };
  }

  /* -------------------------------- tavern -------------------------------- */

  var TAVERN_KINDS = ['ic', 'ooc', 'gm', 'npc', 'system', 'roll', 'whisper'];

  function escHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function firstCharOf(value) {
    var chars = Array.from(String(value == null ? '' : value).trim());
    return chars.length ? chars[0].toUpperCase() : '?';
  }

  function chatClock(ms) {
    var d = new Date(Number(ms) || Date.now());
    return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  function tavernVisible() {
    var root = byId('gm-tavern-root');
    return !!(root && tavern.root === root && tavern.log && root.contains(tavern.log));
  }

  function updateTavernLive() {
    if (!tavern.live) return;
    var state = 'reconnecting';
    var text = '连接中…';
    if (conn === 'ok') {
      state = 'online';
      text = '酒馆在线' + (info && info.code ? ' · 房间 ' + info.code : '');
    } else if (conn === 'reconnecting') {
      text = '连接中断，正在重连…';
    } else if (conn === 'error') {
      state = 'offline';
      text = '连接中断';
    }
    tavern.live.setAttribute('data-state', state);
    if (tavern.liveText) tavern.liveText.textContent = text;
  }

  function updateUnreadBadge() {
    var badges = document.querySelectorAll('[data-tavern-badge]');
    for (var i = 0; i < badges.length; i++) {
      badges[i].hidden = !chat.unread;
      badges[i].textContent = chat.unread > 99 ? '99+' : String(chat.unread);
    }
  }

  function isUnreadKind(m) {
    var k = m && m.kind;
    return k === 'ic' || k === 'ooc' || k === 'roll' || k === 'system' || k === 'whisper';
  }

  function newestChatTime() {
    var max = 0;
    chat.messages.forEach(function (m) {
      var t = Number(m.time) || 0;
      if (t > max) max = t;
    });
    return max;
  }

  function recomputeUnread() {
    if (tavernVisible()) { chat.unread = 0; return; }
    var n = 0;
    chat.messages.forEach(function (m) {
      if (!m || !m.id || chat.ownIds[m.id]) return;
      if (isUnreadKind(m) && (Number(m.time) || 0) > chat.lastSeenTime) n += 1;
    });
    chat.unread = n;
  }

  function normalizeChatWire(raw) {
    if (!raw || typeof raw !== 'object' || !raw.id) return null;
    var kind = TAVERN_KINDS.indexOf(raw.kind) !== -1 ? raw.kind : 'system';
    return {
      id: String(raw.id),
      kind: kind,
      text: String(raw.text == null ? '' : raw.text),
      name: String(raw.name == null ? '' : raw.name),
      playerId: raw.playerId == null ? '' : String(raw.playerId),
      playerName: String(raw.playerName == null ? '' : raw.playerName),
      heroName: String(raw.heroName == null ? '' : raw.heroName),
      toPlayerId: raw.toPlayerId == null ? '' : String(raw.toPlayerId),
      toPlayerName: String(raw.toPlayerName == null ? '' : raw.toPlayerName),
      toHeroName: String(raw.toHeroName == null ? '' : raw.toHeroName),
      time: Number(raw.time) || Date.now(),
      roll: raw.roll && typeof raw.roll === 'object' ? raw.roll : null
    };
  }

  function applyTavernHistory(messages) {
    var wasLoaded = chat.loaded;
    var list = [];
    (Array.isArray(messages) ? messages : []).forEach(function (raw) {
      var msg = normalizeChatWire(raw);
      if (msg) list.push(msg);
    });
    chat.messages = list;
    chat.loaded = true;
    if (!wasLoaded) {
      chat.lastSeenTime = Math.max(chat.lastSeenTime, newestChatTime());
      chat.unread = 0;
    } else if (tavernVisible()) {
      chat.lastSeenTime = Math.max(chat.lastSeenTime, newestChatTime());
    }
    recomputeUnread();
    if (tavernVisible()) renderTavernChat(false);
    updateUnreadBadge();
    updateTavernCompose();
    renderTavernNpcOptions();
    renderGmStage();
  }

  function applyTavernLive(raw) {
    var msg = normalizeChatWire(raw);
    if (!msg) return;
    var known = false;
    chat.messages = chat.messages.map(function (m) {
      if (m.id === msg.id) { known = true; return msg; }
      return m;
    });
    if (!known) chat.messages.unshift(msg);
    if (chat.messages.length > 200) chat.messages.length = 200;
    chat.loaded = true;
    var own = !!chat.ownIds[msg.id];
    if (tavernVisible()) {
      chat.lastSeenTime = Math.max(chat.lastSeenTime, Number(msg.time) || 0);
      chat.unread = 0;
      if (!own && !known && !chat.sending) announceTavernMessage(msg);
      renderTavernChat(false);
    } else {
      recomputeUnread();
    }
    updateUnreadBadge();
    updateTavernCompose();
    renderTavernNpcOptions();
    renderGmStage();
  }

  function removeTavernMessageLocally(id) {
    if (!id) return;
    chat.messages = chat.messages.filter(function (m) { return m.id !== id; });
    recomputeUnread();
    if (tavernVisible()) renderTavernChat(false);
    updateUnreadBadge();
    updateTavernCompose();
    renderGmStage();
  }

  function announceTavernMessage(m) {
    if (!tavern.announce) return;
    var who;
    if (m.kind === 'ic') who = (m.name || '角色') + (m.playerName ? '（' + m.playerName + '）' : '');
    else if (m.kind === 'npc') who = 'NPC ' + (m.name || '');
    else if (m.kind === 'ooc') who = (m.playerName || m.name || '玩家') + ' 场外';
    else if (m.kind === 'whisper') who = m.playerId === 'gm' ? 'GM 的悄悄话' : ((m.heroName || m.playerName || '玩家') + ' 的悄悄话');
    else if (m.kind === 'roll') who = '公开检定';
    else who = '系统消息';
    var text = (m.text || '').replace(/\s+/g, ' ');
    if (text.length > 80) text = text.slice(0, 80) + '…';
    tavern.announce.textContent = '';
    window.setTimeout(function () {
      if (tavern.announce) tavern.announce.textContent = '新消息，' + who + '：' + text;
    }, 30);
  }

  function gmChatRowHtml(m) {
    var when = '<span class="tt-chat-time">' + chatClock(m.time) + '</span>';
    var body = escHtml(m.text);
    if (m.kind === 'ic') {
      return '<span class="tt-chat-avatar" aria-hidden="true">' + escHtml(firstCharOf(m.name)) + '</span>' +
        '<div class="tt-chat-bubble">' +
          '<div class="tt-chat-meta"><b>' + escHtml(m.name || '角色') + '</b><span class="tt-chat-role">角色</span>' +
            (m.playerName ? '<span class="tt-chat-player">' + escHtml(m.playerName) + '</span>' : '') + when + '</div>' +
          '<div class="tt-chat-text">' + body + '</div>' +
        '</div>';
    }
    if (m.kind === 'npc') {
      return '<span class="tt-chat-avatar" aria-hidden="true">' + escHtml(firstCharOf(m.name)) + '</span>' +
        '<div class="tt-chat-bubble is-npc">' +
          '<div class="tt-chat-meta"><b>' + escHtml(m.name || 'NPC') + '</b><span class="tt-chat-role">NPC</span>' + when + '</div>' +
          '<div class="tt-chat-text">' + body + '</div>' +
        '</div>';
    }
    if (m.kind === 'ooc') {
      return '<div class="tt-chat-ooc">' +
          '<div class="tt-chat-meta"><b>' + escHtml(m.playerName || m.name || '玩家') + '</b><span class="tt-chat-role">场外</span>' + when + '</div>' +
          '<div class="tt-chat-text">' + body + '</div>' +
        '</div>';
    }
    if (m.kind === 'whisper') {
      var fromGm = m.playerId === 'gm';
      var sender = fromGm ? 'GM' : (m.heroName || m.playerName || m.name || '玩家');
      var target = fromGm
        ? (m.toPlayerName || '玩家') + (m.toHeroName ? '（' + m.toHeroName + '）' : '')
        : 'GM';
      return '<span class="tt-chat-avatar is-whisper" aria-hidden="true">' + escHtml(firstCharOf(sender)) + '</span>' +
        '<div class="tt-chat-bubble is-whisper">' +
          '<div class="tt-chat-meta"><b>' + escHtml(sender) + '</b><span class="tt-chat-role">悄悄话</span>' +
            '<span class="tt-chat-whisper-to">→ ' + escHtml(target) + '</span>' +
            (!fromGm && m.heroName && m.playerName && m.heroName !== m.playerName
              ? '<span class="tt-chat-player">' + escHtml(m.playerName) + '</span>' : '') + when + '</div>' +
          '<div class="tt-chat-text">' + body + '</div>' +
        '</div>';
    }
    if (m.kind === 'gm') {
      return '<div class="tt-chat-narration">' +
          '<div class="tt-chat-meta"><b>GM 旁白</b>' + when + '</div>' +
          '<div class="tt-chat-text">' + body + '</div>' +
        '</div>';
    }
    if (m.kind === 'roll') {
      var roll = m.roll || {};
      var tone = ['success', 'fail', 'crit', 'fumble', 'info'].indexOf(roll.tone) !== -1 ? roll.tone : 'info';
      var label = { success: '成功', fail: '失败', crit: '大成功', fumble: '大失败', info: '掷骰' }[tone];
      return '<div class="tt-chat-roll tone-' + tone + '">' +
          '<div class="tt-chat-meta"><span class="tt-chat-roll-mark">公开检定</span>' + when + '</div>' +
          '<div class="tt-chat-roll-title">' + escHtml(roll.title || m.text || '公开检定') + '</div>' +
          '<div class="tt-chat-roll-result"><span class="tt-chat-tone tone-' + tone + '">' + label + '</span>' +
            '<span>' + escHtml(roll.result || m.text || '') + '</span></div>' +
          (roll.detail ? '<div class="tt-chat-roll-detail">' + escHtml(roll.detail) + '</div>' : '') +
          '<div class="tt-chat-roll-foot">' +
            (m.playerName ? '<span class="tt-chat-player">' + escHtml(m.playerName) + '</span>' : '') +
            (m.heroName && m.heroName !== m.playerName ? '<span class="tt-chat-player">' + escHtml(m.heroName) + '</span>' : '') +
          '</div>' +
        '</div>';
    }
    return '<div class="tt-chat-system">' +
        '<span class="tt-chat-system-mark">系统</span>' +
        '<span class="tt-chat-system-text">' + body + '</span>' + when + '</div>';
  }

  function renderTavernChat(forceScroll) {
    if (!tavern.log) return;
    var log = tavern.log;
    var stick = true;
    if (log.firstChild && log.scrollHeight > log.clientHeight + 4) {
      stick = log.scrollHeight - log.scrollTop - log.clientHeight < 96;
    }
    log.textContent = '';
    if (!chat.loaded) {
      log.innerHTML = '<div class="tt-chat-empty"><span class="tt-chat-empty-mark" aria-hidden="true">…</span>' +
        '<div class="tt-chat-empty-title">正在翻开酒馆的留言</div>' +
        '<div class="tt-chat-empty-text">稍等一下，正在向房间服务取回这次开团以来的对话。</div></div>';
      return;
    }
    if (!chat.messages.length) {
      log.innerHTML = '<div class="tt-chat-empty"><span class="tt-chat-empty-mark" aria-hidden="true">✦</span>' +
        '<div class="tt-chat-empty-title">酒馆里还没有声音</div>' +
        '<div class="tt-chat-empty-text">玩家在牌桌的「冒险酒馆」里发言后，会实时汇到这里。你也可以先在下面写一段开场旁白。</div></div>';
      return;
    }
    var html = '';
    chat.messages.slice().reverse().forEach(function (m) {
      var rowClass = 'tt-chat-row is-' + escHtml(m.kind) + (m.kind === 'whisper' && m.playerId === 'gm' ? ' is-me' : '');
      html += '<div class="' + rowClass + '">' + gmChatRowHtml(m) +
        '<button class="tt-chat-msg-delete" type="button" data-tavern-delete="' + escHtml(m.id) + '" ' +
          'aria-label="删除这条消息" title="删除这条消息">✕</button></div>';
    });
    log.innerHTML = html;
    if (forceScroll || stick) log.scrollTop = log.scrollHeight;
  }

  function renderTavernPeople() {
    if (!tavern.people) return;
    var players = (presence.players || []).slice().sort(function (a, b) {
      if (!!a.online !== !!b.online) return a.online ? -1 : 1;
      return 0;
    });
    if (tavern.peopleCount) tavern.peopleCount.textContent = players.length ? ' · ' + players.length + ' 人' : '';
    if (!players.length) {
      tavern.people.innerHTML = '<div class="gm-tavern-empty">还没有玩家坐到桌边。<br>' +
        '把邀请链接发给朋友；他们加入并认领英雄后，这里会显示谁在扮演谁。</div>';
      renderTavernWhisperOptions();
      updateTavernCompose();
      return;
    }
    tavern.people.innerHTML = players.map(function (p) {
      return '<div class="gm-tavern-person">' +
        '<span class="gm-tavern-person-dot' + (p.online ? ' is-online' : '') + '" aria-hidden="true"></span>' +
        '<span class="gm-tavern-person-name">' + escHtml(p.name || '未命名玩家') + '</span>' +
        '<span class="gm-tavern-person-role">' + (p.heroName ? '扮演 ' + escHtml(p.heroName) : '旁观中') + '</span>' +
        '</div>';
    }).join('');
    renderTavernWhisperOptions();
    updateTavernCompose();
  }

  function renderTavernWhisperOptions() {
    if (!tavern.whisperTo) return;
    var players = (presence.players || []).filter(function (p) { return p && p.id; });
    var sig = players.map(function (p) {
      return p.id + '|' + (p.name || '') + '|' + (p.heroName || '') + '|' + (p.online ? '1' : '0');
    }).join(';');
    if (tavern.whisperSig !== sig) {
      var html = '<option value="">选择玩家…</option>';
      players.forEach(function (p) {
        var label = (p.name || '未命名玩家') +
          (p.heroName ? '（' + p.heroName + '）' : '（旁观）') +
          (p.online ? '' : ' · 离线');
        html += '<option value="' + escHtml(p.id) + '">' + escHtml(label) + '</option>';
      });
      tavern.whisperTo.innerHTML = html;
      tavern.whisperSig = sig;
      var still = players.some(function (p) { return String(p.id) === String(chat.whisperTo); });
      if (!still) chat.whisperTo = '';
      tavern.whisperTo.value = chat.whisperTo || '';
    }
    tavern.whisperTo.disabled = chat.sending || !players.length;
  }

  function whisperTargetPlayer() {
    var list = presence.players || [];
    for (var i = 0; i < list.length; i += 1) {
      if (list[i] && String(list[i].id) === String(chat.whisperTo)) return list[i];
    }
    return null;
  }

  function renderTavernNpcOptions() {
    if (!tavern.npcList) return;
    var names = gmStageNpcNames();
    var seen = {};
    var html = '';
    names.forEach(function (name) {
      if (seen[name]) return;
      seen[name] = true;
      html += '<option value="' + escHtml(name) + '"></option>';
    });
    tavern.npcList.innerHTML = html;
    if (tavern.stageNpcList) tavern.stageNpcList.innerHTML = html;
  }

  function updateTavernCompose() {
    if (!tavern.form) return;
    renderTavernWhisperOptions();
    var npcMode = chat.mode === 'npc';
    var whisperMode = chat.mode === 'whisper';
    var whisperTarget = whisperMode ? whisperTargetPlayer() : null;
    tavern.modeGm.classList.toggle('is-active', !npcMode && !whisperMode);
    tavern.modeGm.setAttribute('aria-pressed', npcMode || whisperMode ? 'false' : 'true');
    tavern.modeNpc.classList.toggle('is-active', npcMode);
    tavern.modeNpc.setAttribute('aria-pressed', npcMode ? 'true' : 'false');
    tavern.modeWhisper.classList.toggle('is-active', whisperMode);
    tavern.modeWhisper.setAttribute('aria-pressed', whisperMode ? 'true' : 'false');
    tavern.modeWhisper.disabled = chat.sending || !(presence.players || []).length;
    tavern.modeWhisper.title = (presence.players || []).length ? '只有 GM 和收件玩家能看到' : '桌边还没有玩家';
    tavern.npcField.hidden = !npcMode;
    if (tavern.whisperField) tavern.whisperField.hidden = !whisperMode;
    tavern.as.textContent = whisperMode
      ? (whisperTarget
        ? '悄悄话只有你和「' + whisperTarget.name + '」能看到。'
        : '悄悄话只有 GM 和收件玩家能看到；请选择收件人。')
      : (npcMode
        ? '以 NPC 的名字说话；玩家会看到 NPC 的名字与暖色气泡。'
        : '旁白会以「GM 旁白」出现在所有人的酒馆里。');
    tavern.input.placeholder = whisperMode
      ? (whisperTarget ? '写一句只有' + whisperTarget.name + '能看到的悄悄话……' : '先选择要悄悄话的玩家……')
      : (npcMode ? '输入 NPC 说的话……' : '写下一段旁白……');
    var text = tavern.input.value.trim();
    var npcReady = !npcMode || tavern.npc.value.trim().length > 0;
    var whisperReady = !whisperMode || !!whisperTarget;
    tavern.send.disabled = chat.sending || !text || !npcReady || !whisperReady;
    tavern.send.textContent = chat.sending ? '发送中…' : (whisperMode ? '发出悄悄话' : '发出');
    tavern.clear.disabled = chat.sending || chat.messages.length === 0;
    tavern.copy.disabled = chat.sending || chat.messages.length === 0;
    tavern.error.hidden = !chat.error;
    tavern.error.textContent = chat.error || '';
  }

  function setTavernMode(mode) {
    if (mode !== 'gm' && mode !== 'npc' && mode !== 'whisper') return;
    if (chat.sending) return;
    if (mode === 'whisper' && !(presence.players || []).length) {
      chat.error = '桌边还没有玩家，暂时不能悄悄话。';
      updateTavernCompose();
      return;
    }
    var log = tavern.log;
    var wasNearBottom = false;
    if (log && log.firstChild && log.scrollHeight > log.clientHeight + 4) {
      wasNearBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 160;
    }
    chat.mode = mode;
    chat.error = '';
    updateTavernCompose();
    if (wasNearBottom && log) log.scrollTop = log.scrollHeight;
    try {
      if (mode === 'npc' && !tavern.npc.value.trim()) tavern.npc.focus({ preventScroll: true });
      else if (mode === 'whisper' && !whisperTargetPlayer()) tavern.whisperTo.focus({ preventScroll: true });
      else tavern.input.focus({ preventScroll: true });
    } catch (err) { /* ignore */ }
  }

  function sendTavernMessage() {
    if (!tavern.form || chat.sending) return;
    var text = tavern.input.value.trim();
    var npcMode = chat.mode === 'npc';
    var whisperMode = chat.mode === 'whisper';
    var npcName = npcMode ? tavern.npc.value.trim() : '';
    if (!text) {
      chat.error = '先写点要发出去的话。';
      updateTavernCompose();
      try { tavern.input.focus(); } catch (err) { /* ignore */ }
      return;
    }
    if (npcMode && !npcName) {
      chat.error = '请先填写 NPC 的名字。';
      updateTavernCompose();
      try { tavern.npc.focus(); } catch (err) { /* ignore */ }
      return;
    }
    if (whisperMode && !whisperTargetPlayer()) {
      chat.error = '请先选择要悄悄话的玩家。';
      updateTavernCompose();
      try { tavern.whisperTo.focus(); } catch (err) { /* ignore */ }
      return;
    }
    chat.sending = true;
    chat.error = '';
    updateTavernCompose();
    var payload = { kind: whisperMode ? 'whisper' : (npcMode ? 'npc' : 'gm'), text: text };
    if (npcMode) payload.name = npcName;
    if (whisperMode) payload.to = chat.whisperTo;
    fetch(API_CHAT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }).then(parseFetch).then(function (res) {
      if (!res.json || !res.json.ok) throw new Error(errorMessage(res, '发送失败'));
      if (res.json.message) {
        var msg = normalizeChatWire(res.json.message);
        if (msg) {
          chat.ownIds[msg.id] = true;
          applyTavernLive(msg);
        }
      }
      chat.draft = '';
      if (tavern.input) tavern.input.value = '';
    }).catch(function (err) {
      chat.error = err && err.message ? err.message : '发送失败，请稍后再试。';
    }).then(function () {
      chat.sending = false;
      updateTavernCompose();
    });
  }

  function deleteTavernMessage(id) {
    if (!id) return;
    var target = null;
    for (var i = 0; i < chat.messages.length; i += 1) {
      if (chat.messages[i].id === id) { target = chat.messages[i]; break; }
    }
    var confirmText = target && target.kind === 'whisper'
      ? '删除这条悄悄话？它只会在 GM 和收件玩家的酒馆里消失。'
      : '删除这条记录？所有人的酒馆里都会同时删掉它。';
    if (!window.confirm(confirmText)) return;
    fetch('/api/chat/' + encodeURIComponent(id) + '?token=' + encodeURIComponent(gmToken), { method: 'DELETE' })
      .then(parseFetch).then(function (res) {
        if (!res.json || !res.json.ok) throw new Error(errorMessage(res, '删除失败'));
        removeTavernMessageLocally(id);
        toast('已删除这条记录', 'success');
      }).catch(function (err) {
        chat.error = err && err.message ? err.message : '删除失败，请稍后再试。';
        updateTavernCompose();
      });
  }

  function clearTavern() {
    if (chat.sending || !chat.messages.length) return;
    if (!window.confirm('清空所有玩家的酒馆记录？所有人的酒馆会一起清空，无法恢复。')) return;
    chat.sending = true;
    chat.error = '';
    updateTavernCompose();
    fetch(API_CHAT, { method: 'DELETE' }).then(parseFetch).then(function (res) {
      if (!res.json || !res.json.ok) throw new Error(errorMessage(res, '清空失败'));
      chat.messages = [];
      chat.loaded = true;
      chat.unread = 0;
      if (tavernVisible()) renderTavernChat(true);
      updateUnreadBadge();
      renderGmStage();
      toast('酒馆记录已清空', 'success');
    }).catch(function (err) {
      chat.error = err && err.message ? err.message : '清空失败，请稍后再试。';
    }).then(function () {
      chat.sending = false;
      updateTavernCompose();
    });
  }

  function tavernRecordText() {
    return chat.messages.slice().reverse().map(function (m) {
      var who;
      if (m.kind === 'ic') who = (m.name || '角色') + (m.playerName ? '（' + m.playerName + '）' : '');
      else if (m.kind === 'npc') who = 'NPC ' + (m.name || '');
      else if (m.kind === 'ooc') who = (m.playerName || m.name || '玩家') + '（场外）';
      else if (m.kind === 'gm') who = 'GM 旁白';
      else if (m.kind === 'roll') who = '公开检定';
      else if (m.kind === 'whisper') {
        var fromGm = m.playerId === 'gm';
        var from = fromGm
          ? 'GM'
          : (m.heroName || m.playerName || m.name || '玩家') + (m.playerName && m.heroName && m.heroName !== m.playerName ? '（' + m.playerName + '）' : '');
        var to = fromGm ? (m.toPlayerName || '玩家') : 'GM';
        who = '悄悄话 ' + from + ' → ' + to;
      }
      else who = m.name || '系统';
      var text = m.text || '';
      if (m.kind === 'roll' && m.roll) {
        text = (m.roll.title || '') + ' — ' + (m.roll.result || '') +
          (m.roll.detail ? '（' + m.roll.detail + '）' : '');
      }
      return chatClock(m.time) + ' ' + who + '：' + text;
    }).join('\n');
  }

  /* -------------------------------- stage ---------------------------------- */

  var GM_STAGE_SOURCE_MAX = 12 * 1024 * 1024;
  var GM_STAGE_UPLOAD_MAX = Math.floor(1.15 * 1024 * 1024);

  function gmStageText(v) { return v == null ? '' : String(v); }

  function gmStageSafeUrl(v) {
    var s = gmStageText(v);
    return /^\/api\/asset\/[A-Za-z0-9_-]{1,80}\?code=[A-Za-z0-9_-]+$/.test(s) ? s : '';
  }

  function normalizeGmStage(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var portraits = {};
    var rawPortraits = raw.portraits && typeof raw.portraits === 'object' ? raw.portraits : {};
    Object.keys(rawPortraits).forEach(function (heroId) {
      var url = gmStageSafeUrl(rawPortraits[heroId]);
      if (heroId && url) portraits[String(heroId)] = url;
    });
    var npcPortraits = {};
    var rawNpc = raw.npcPortraits && typeof raw.npcPortraits === 'object' ? raw.npcPortraits : {};
    Object.keys(rawNpc).forEach(function (name) {
      var url = gmStageSafeUrl(rawNpc[name]);
      if (name && url) npcPortraits[String(name)] = url;
    });
    var cg = null;
    if (raw.cg && typeof raw.cg === 'object') {
      var cgUrl = gmStageSafeUrl(raw.cg.url);
      if (cgUrl) cg = { url: cgUrl, title: gmStageText(raw.cg.title), caption: gmStageText(raw.cg.caption) };
    }
    var background = raw.background ? gmStageSafeUrl(raw.background) : '';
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
    var next = normalizeGmStage(raw);
    stage.data = next;
    stage.loaded = true;
    var cgUrl = next && next.cg ? next.cg.url : '';
    if (!cgUrl) stage.cgDismissed = null;
    else if (stage.cgDismissed && stage.cgDismissed !== cgUrl) stage.cgDismissed = null;
    renderGmStage();
    renderGmStageForm();
    renderTavernNpcOptions();
  }

  function gmStageHeroes() {
    var list = [];
    try {
      var appState = window.FUApp && typeof window.FUApp.getState === 'function' ? window.FUApp.getState() : null;
      if (appState && Array.isArray(appState.heroes)) {
        appState.heroes.forEach(function (hero) {
          if (hero && hero.id != null) {
            list.push({ id: String(hero.id), name: gmStageText(hero.name) || '英雄' });
          }
        });
      }
    } catch (err) { /* ignore */ }
    if (!list.length && info && Array.isArray(info.players)) {
      var seen = {};
      info.players.forEach(function (p) {
        if (p && p.heroId != null && !seen[String(p.heroId)]) {
          seen[String(p.heroId)] = true;
          list.push({ id: String(p.heroId), name: gmStageText(p.heroName) || '英雄' });
        }
      });
    }
    return list;
  }

  function gmStageNpcNames() {
    var names = [];
    try {
      var appState = window.FUApp && typeof window.FUApp.getState === 'function' ? window.FUApp.getState() : null;
      var camp = appState ? activeCampaignOf(appState) : null;
      if (camp && Array.isArray(camp.npcs)) {
        camp.npcs.forEach(function (n) { if (n && n.name) names.push(String(n.name)); });
      }
    } catch (err) { /* ignore */ }
    chat.messages.forEach(function (m) {
      if (m && m.kind === 'npc' && m.name) names.push(String(m.name));
    });
    if (stage.data) {
      if (stage.data.activeNpc) names.push(stage.data.activeNpc);
      Object.keys(stage.data.npcPortraits).forEach(function (name) { names.push(name); });
    }
    var seen = {};
    var out = [];
    names.forEach(function (name) {
      if (!name || seen[name]) return;
      seen[name] = true;
      out.push(name);
    });
    return out;
  }

  function latestGmStageMessages() {
    var found = { speech: null, bubble: null };
    for (var i = 0; i < chat.messages.length; i++) {
      var m = chat.messages[i];
      if (!m || typeof m !== 'object') continue;
      var kind = String(m.kind || '');
      if (!found.bubble && (kind === 'ic' || kind === 'npc' || kind === 'gm')) found.bubble = m;
      if (!found.speech && (kind === 'ic' || kind === 'npc')) found.speech = m;
      if (found.bubble && found.speech) break;
    }
    return found;
  }

  function renderGmStageCast(st, latest, cgVisible) {
    var cast = tavern.stageCast;
    if (!cast) return;
    if (cgVisible) {
      if (cast.dataset.sig !== 'cg') {
        cast.textContent = '';
        cast.dataset.sig = 'cg';
      }
      return;
    }
    var actors = [];
    gmStageHeroes().forEach(function (hero) {
      var url = st && st.portraits ? st.portraits[hero.id] : '';
      if (!url) return;
      actors.push({
        url: url,
        name: hero.name,
        npc: false,
        speaking: !!(latest.speech && String(latest.speech.kind) === 'ic' && String(latest.speech.heroId) === hero.id)
      });
    });
    var npcName = st && st.activeNpc ? String(st.activeNpc) : '';
    var npcUrl = npcName && st && st.npcPortraits ? st.npcPortraits[npcName] : '';
    if (npcName && npcUrl) {
      actors.push({
        url: npcUrl,
        name: npcName,
        npc: true,
        speaking: !!(latest.speech && String(latest.speech.kind) === 'npc' && String(latest.speech.name) === npcName)
      });
    }
    var sig = JSON.stringify(actors);
    if (cast.dataset.sig === sig) return;
    cast.dataset.sig = sig;
    cast.textContent = '';
    actors.forEach(function (item) {
      var actor = document.createElement('div');
      actor.className = 'tt-stage-actor' + (item.speaking ? ' is-speaking' : '') + (item.npc ? ' is-npc' : '');
      var img = document.createElement('img');
      img.src = item.url;
      img.alt = '';
      img.draggable = false;
      img.addEventListener('error', function () { actor.remove(); });
      actor.appendChild(img);
      var label = document.createElement('span');
      label.className = 'tt-stage-actor-name';
      label.textContent = item.name;
      actor.appendChild(label);
      cast.appendChild(actor);
    });
  }

  function renderGmStage() {
    if (!tavern.stageFrame) return;
    var st = stage.data;
    var cg = st && st.cg ? st.cg : null;
    var cgVisible = !!(cg && stage.cgDismissed !== cg.url);
    var bg = st && st.background ? st.background : '';
    var latest = latestGmStageMessages();
    var hasPortrait = !!(st && (
      Object.keys(st.portraits).some(function (heroId) {
        return gmStageHeroes().some(function (hero) { return hero.id === String(heroId); });
      }) ||
      (st.activeNpc && st.npcPortraits && st.npcPortraits[st.activeNpc])
    ));
    if (tavern.stageEmptyText) {
      tavern.stageEmptyText.textContent = stage.loaded ? 'GM 还没有布置舞台。' : '正在布置舞台……';
    }
    var hasScene = !!(bg || cg || hasPortrait);
    tavern.stageFrame.classList.toggle('has-scene', hasScene);
    if (tavern.stageBg && tavern.stageBg.dataset.url !== bg) {
      tavern.stageBg.dataset.url = bg;
      tavern.stageBg.style.backgroundImage = bg ? 'url("' + bg + '")' : 'none';
    }
    if (tavern.stageCg && tavern.stageCgImg) {
      if (cg && cgVisible) {
        if (tavern.stageCgImg.getAttribute('src') !== cg.url) tavern.stageCgImg.setAttribute('src', cg.url);
        tavern.stageCgImg.alt = cg.title || 'CG';
        tavern.stageCgBg.style.backgroundImage = 'url("' + cg.url + '")';
        tavern.stageCg.hidden = false;
      } else {
        tavern.stageCg.hidden = true;
        tavern.stageCgImg.removeAttribute('src');
        tavern.stageCgBg.style.backgroundImage = 'none';
      }
    }
    if (tavern.stageCgZoom) tavern.stageCgZoom.hidden = !(cg && cgVisible);
    if (tavern.stageCgToggle) {
      tavern.stageCgToggle.hidden = !cg;
      tavern.stageCgToggle.textContent = cgVisible ? '收起 CG' : '展开 CG';
    }
    var showCaption = !!(cg && cgVisible && (cg.title || cg.caption));
    if (tavern.stageCaption) {
      tavern.stageCaption.hidden = !showCaption;
      if (showCaption) {
        tavern.stageCaptionTitle.textContent = cg.title;
        tavern.stageCaptionText.textContent = cg.caption;
      }
    }
    renderGmStageCast(st, latest, cgVisible);
    var bubble = latest.bubble && !cgVisible && hasScene ? latest.bubble : null;
    tavern.stageFrame.classList.toggle('has-bubble', !!bubble);
    if (tavern.stageBubble) {
      if (bubble) {
        var kind = String(bubble.kind || '');
        var name = kind === 'gm' ? 'GM 旁白'
          : kind === 'npc' ? (gmStageText(bubble.name) || 'NPC')
            : (gmStageText(bubble.heroName) || gmStageText(bubble.name) || '英雄');
        tavern.stageBubbleName.textContent = name;
        tavern.stageBubbleText.textContent = gmStageText(bubble.text);
        tavern.stageBubble.classList.toggle('is-gm', kind === 'gm');
        tavern.stageBubble.hidden = false;
        tavern.stageBubble.setAttribute('aria-hidden', 'false');
      } else {
        tavern.stageBubble.hidden = true;
        tavern.stageBubble.setAttribute('aria-hidden', 'true');
      }
    }
  }

  function renderGmStageForm() {
    if (!tavern.stageDialog) return;
    var empty = { background: null, cg: null, activeNpc: null, portraits: {}, npcPortraits: {} };
    var st = stage.data || empty;
    var heroes = gmStageHeroes();
    var select = tavern.stageHero;
    if (select) {
      var prev = select.value;
      var sig = heroes.map(function (h) { return h.id + ':' + h.name; }).join('|');
      if (select.dataset.sig !== sig) {
        select.dataset.sig = sig;
        select.textContent = '';
        if (!heroes.length) {
          var none = document.createElement('option');
          none.value = '';
          none.textContent = '（还没有英雄）';
          select.appendChild(none);
        } else {
          heroes.forEach(function (hero) {
            var option = document.createElement('option');
            option.value = hero.id;
            option.textContent = hero.name;
            select.appendChild(option);
          });
        }
        if (prev && heroes.some(function (h) { return h.id === prev; })) select.value = prev;
      }
    }
    var heroId = select ? select.value : '';
    var npcName = tavern.stageNpcName ? tavern.stageNpcName.value.trim() : '';
    var busy = !!stage.busy;
    if (tavern.stageBgPick) tavern.stageBgPick.disabled = busy;
    if (tavern.stageBgClear) tavern.stageBgClear.disabled = busy || !st.background;
    if (tavern.stageCgPick) tavern.stageCgPick.disabled = busy;
    if (tavern.stageCgClear) tavern.stageCgClear.disabled = busy || !st.cg;
    if (tavern.stageNpcOn) tavern.stageNpcOn.disabled = busy || !npcName;
    if (tavern.stageNpcOff) tavern.stageNpcOff.disabled = busy || !st.activeNpc;
    if (tavern.stageNpcPick) tavern.stageNpcPick.disabled = busy || !npcName;
    if (tavern.stageNpcRemove) tavern.stageNpcRemove.disabled = busy || !npcName || !(st.npcPortraits && st.npcPortraits[npcName]);
    if (tavern.stageHeroPick) tavern.stageHeroPick.disabled = busy || !heroId;
    if (tavern.stageHeroRemove) tavern.stageHeroRemove.disabled = busy || !heroId || !(st.portraits && st.portraits[heroId]);
    if (tavern.stageClearScene) tavern.stageClearScene.disabled = busy || (!st.background && !st.cg && !st.activeNpc);
    if (tavern.stageClearAll) {
      tavern.stageClearAll.disabled = busy || (!st.background && !st.cg && !st.activeNpc &&
        !Object.keys(st.portraits || {}).length && !Object.keys(st.npcPortraits || {}).length);
    }
    if (tavern.stageDone) tavern.stageDone.disabled = busy;
    if (tavern.stageDialogClose) tavern.stageDialogClose.disabled = busy;
  }

  function showGmStagePreviewNote(message, isError) {
    if (!tavern.stageNote) return;
    if (stage.noteTimer) {
      window.clearTimeout(stage.noteTimer);
      stage.noteTimer = null;
    }
    tavern.stageNote.textContent = message || '';
    tavern.stageNote.classList.toggle('is-show', !!message);
    tavern.stageNote.classList.toggle('is-error', !!isError);
    if (message) {
      stage.noteTimer = window.setTimeout(function () {
        stage.noteTimer = null;
        if (!tavern.stageNote) return;
        tavern.stageNote.classList.remove('is-show');
        tavern.stageNote.textContent = '';
      }, isError ? 5200 : 3200);
    }
  }

  function showGmStageDialogNote(message, isError) {
    if (!tavern.stageDialogNote) return;
    if (stage.dialogNoteTimer) {
      window.clearTimeout(stage.dialogNoteTimer);
      stage.dialogNoteTimer = null;
    }
    tavern.stageDialogNote.textContent = message || '';
    tavern.stageDialogNote.classList.toggle('is-show', !!message);
    tavern.stageDialogNote.classList.toggle('is-error', !!isError);
    if (message) {
      stage.dialogNoteTimer = window.setTimeout(function () {
        stage.dialogNoteTimer = null;
        if (!tavern.stageDialogNote) return;
        tavern.stageDialogNote.classList.remove('is-show');
        tavern.stageDialogNote.textContent = '';
      }, isError ? 6000 : 4000);
    }
  }

  function stageFeedback(message, isError) {
    showGmStagePreviewNote(message, isError);
    showGmStageDialogNote(message, isError);
  }

  function postGmStage(payload, fallback) {
    return fetch('/api/gm/stage?token=' + encodeURIComponent(gmToken), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }).then(parseFetch).then(function (res) {
      if (!res.json || !res.json.ok) throw new Error(errorMessage(res, fallback || '舞台设置失败'));
      if (res.json.stage) applyStageData(res.json.stage);
      return res.json;
    });
  }

  function runStageTask(task, fallback) {
    if (stage.busy) return;
    stage.busy = true;
    renderGmStageForm();
    showGmStageDialogNote('正在处理……', false);
    Promise.resolve().then(task).catch(function (err) {
      stageFeedback(err && err.message ? err.message : (fallback || '操作没有成功，请稍后再试。'), true);
    }).then(function () {
      stage.busy = false;
      renderGmStageForm();
      renderGmStage();
    });
  }

  function compressGmStageImage(file, options) {
    var opts = options || {};
    var maxSide = opts.maxSide || 1000;
    var maxBytes = opts.maxBytes || GM_STAGE_UPLOAD_MAX;
    var quality = opts.quality || 0.86;
    return new Promise(function (resolve, reject) {
      var objectUrl = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(objectUrl);
        var naturalW = img.naturalWidth || img.width;
        var naturalH = img.naturalHeight || img.height;
        if (!naturalW || !naturalH) {
          reject(new Error('这张图片无法读取。'));
          return;
        }
        var baseScale = Math.min(1, maxSide / Math.max(naturalW, naturalH));
        var shrink = 1;
        var attempt = 0;
        var step = function () {
          attempt += 1;
          var scale = baseScale * shrink;
          var cw = Math.max(1, Math.round(naturalW * scale));
          var ch = Math.max(1, Math.round(naturalH * scale));
          var canvas = document.createElement('canvas');
          canvas.width = cw;
          canvas.height = ch;
          var ctx = canvas.getContext('2d');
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
          var toBlob = function (type, q) {
            return new Promise(function (done) { canvas.toBlob(done, type, q); });
          };
          toBlob('image/webp', quality).then(function (blob) {
            if (blob && blob.type === 'image/webp') return { blob: blob, type: 'image/webp' };
            return toBlob('image/png').then(function (png) {
              return png ? { blob: png, type: 'image/png' } : null;
            });
          }).then(function (out) {
            if (!out || !out.blob) {
              reject(new Error('浏览器无法压缩这张图片，请换一个浏览器再试。'));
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
            reject(new Error('浏览器无法压缩这张图片，请换一个浏览器再试。'));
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

  function uploadGmStageAsset(options) {
    var input = options.input;
    var file = input && input.files && input.files[0];
    if (input) input.value = '';
    if (!file || stage.busy) return;
    var type = String(file.type || '').toLowerCase();
    if (type !== 'image/png' && type !== 'image/jpeg' && type !== 'image/webp') {
      stageFeedback('只支持 PNG、JPEG 或 WebP 图片。', true);
      return;
    }
    if (file.size > GM_STAGE_SOURCE_MAX) {
      stageFeedback('原图不能超过 12 MB，请先压缩一下。', true);
      return;
    }
    if (!info || !info.code) {
      stageFeedback('还没连上房间，稍等一下再试。', true);
      return;
    }
    runStageTask(function () {
      showGmStageDialogNote('正在压缩并上传图片……', false);
      return compressGmStageImage(file, { maxSide: options.maxSide || 1000 }).then(function (out) {
        var qs = '?code=' + encodeURIComponent(info.code) + '&token=' + encodeURIComponent(gmToken) +
          '&kind=' + encodeURIComponent(options.kind);
        Object.keys(options.params || {}).forEach(function (key) {
          var value = options.params[key];
          if (value !== undefined && value !== null && value !== '') {
            qs += '&' + encodeURIComponent(key) + '=' + encodeURIComponent(String(value));
          }
        });
        return fetch('/api/asset' + qs, {
          method: 'POST',
          headers: { 'Content-Type': out.type },
          body: out.blob
        }).then(parseFetch);
      }).then(function (res) {
        if (!res.json || !res.json.ok) throw new Error(errorMessage(res, '上传失败'));
        if (res.json.stage) applyStageData(res.json.stage);
        var after = options.after ? options.after(res.json) : null;
        if (after && typeof after.then === 'function') {
          return after.then(function () { stageFeedback(options.success || '图片已上传。', false); });
        }
        stageFeedback(options.success || '图片已上传。', false);
      });
    }, '上传失败，请稍后再试。');
  }

  function openGmStageDialog() {
    if (!tavern.stageDialog) return;
    var st = stage.data || {};
    if (tavern.stageNpcName) tavern.stageNpcName.value = st.activeNpc || '';
    if (tavern.stageCgTitle) tavern.stageCgTitle.value = st.cg ? (st.cg.title || '') : '';
    if (tavern.stageCgCaption) tavern.stageCgCaption.value = st.cg ? (st.cg.caption || '') : '';
    renderGmStageForm();
    showGmStageDialogNote('', false);
    try {
      if (typeof tavern.stageDialog.showModal === 'function') tavern.stageDialog.showModal();
      else tavern.stageDialog.setAttribute('open', '');
    } catch (err) {
      tavern.stageDialog.setAttribute('open', '');
    }
  }

  function closeGmStageDialog() {
    if (!tavern.stageDialog) return;
    try {
      if (typeof tavern.stageDialog.close === 'function') tavern.stageDialog.close();
      else tavern.stageDialog.removeAttribute('open');
    } catch (err) {
      tavern.stageDialog.removeAttribute('open');
    }
  }

  function openGmStageLightbox() {
    var st = stage.data;
    var cg = st && st.cg ? st.cg : null;
    if (!cg || !tavern.stageLightbox) return;
    if (tavern.stageLightboxImg) {
      tavern.stageLightboxImg.src = cg.url;
      tavern.stageLightboxImg.alt = cg.title || 'CG';
    }
    if (tavern.stageLightboxTitle) tavern.stageLightboxTitle.textContent = cg.title || '';
    if (tavern.stageLightboxText) tavern.stageLightboxText.textContent = cg.caption || '';
    try {
      if (typeof tavern.stageLightbox.showModal === 'function') tavern.stageLightbox.showModal();
      else tavern.stageLightbox.setAttribute('open', '');
    } catch (err) {
      tavern.stageLightbox.setAttribute('open', '');
    }
  }

  function closeGmStageLightbox() {
    if (!tavern.stageLightbox) return;
    try {
      if (typeof tavern.stageLightbox.close === 'function') tavern.stageLightbox.close();
      else tavern.stageLightbox.removeAttribute('open');
    } catch (err) {
      tavern.stageLightbox.removeAttribute('open');
    }
  }

  function toggleGmStageCg() {
    var st = stage.data;
    var cg = st && st.cg ? st.cg : null;
    if (!cg) return;
    stage.cgDismissed = stage.cgDismissed === cg.url ? null : cg.url;
    renderGmStage();
  }

  function stageSetNpc() {
    if (stage.busy) return;
    var name = tavern.stageNpcName ? tavern.stageNpcName.value.trim() : '';
    if (!name) {
      stageFeedback('请先填写 NPC 的名字。', true);
      try { tavern.stageNpcName.focus(); } catch (err) { /* ignore */ }
      return;
    }
    runStageTask(function () {
      return postGmStage({ activeNpc: name }, '设置当前 NPC 失败').then(function () {
        stageFeedback('当前 NPC：' + name, false);
      });
    }, '设置当前 NPC 失败。');
  }

  function stageClearNpc() {
    runStageTask(function () {
      return postGmStage({ activeNpc: '' }, '让 NPC 退场失败').then(function () {
        stageFeedback('NPC 已退场。', false);
      });
    }, '让 NPC 退场失败。');
  }

  function stageRemoveNpcPortrait() {
    var name = tavern.stageNpcName ? tavern.stageNpcName.value.trim() : '';
    if (!name) {
      stageFeedback('请先填写 NPC 的名字。', true);
      return;
    }
    runStageTask(function () {
      return postGmStage({ removeNpcPortrait: name }, '移除 NPC 立绘失败').then(function () {
        stageFeedback('已移除「' + name + '」的立绘。', false);
      });
    }, '移除 NPC 立绘失败。');
  }

  function stageRemoveHeroPortrait() {
    var heroId = tavern.stageHero ? tavern.stageHero.value : '';
    if (!heroId) {
      stageFeedback('请先选择一位英雄。', true);
      return;
    }
    runStageTask(function () {
      return postGmStage({ removeHeroPortrait: heroId }, '移除英雄立绘失败').then(function () {
        stageFeedback('已移除这位英雄的立绘。', false);
      });
    }, '移除英雄立绘失败。');
  }

  function stageRemoveBackground() {
    runStageTask(function () {
      return postGmStage({ removeBackground: true }, '移除背景失败').then(function () {
        stageFeedback('背景已移除。', false);
      });
    }, '移除背景失败。');
  }

  function stageRemoveCg() {
    runStageTask(function () {
      return postGmStage({ removeCg: true }, '撤下 CG 失败').then(function () {
        if (tavern.stageCgTitle) tavern.stageCgTitle.value = '';
        if (tavern.stageCgCaption) tavern.stageCgCaption.value = '';
        stageFeedback('CG 已撤下。', false);
      });
    }, '撤下 CG 失败。');
  }

  function stageClear(scope) {
    if (stage.busy) return;
    var message = scope === 'all'
      ? '清空舞台上的全部图片（背景、CG、英雄与 NPC 立绘）？玩家那边会一起清空，无法恢复。'
      : '清空当前场景（背景、CG 与当前 NPC）？立绘会保留。';
    if (!window.confirm(message)) return;
    runStageTask(function () {
      return postGmStage({ clear: scope }, '清空舞台失败').then(function () {
        if (tavern.stageCgTitle) tavern.stageCgTitle.value = '';
        if (tavern.stageCgCaption) tavern.stageCgCaption.value = '';
        if (scope === 'scene' && tavern.stageNpcName) tavern.stageNpcName.value = '';
        stageFeedback(scope === 'all' ? '舞台已清空。' : '场景已清空，立绘保留。', false);
      });
    }, '清空舞台失败。');
  }

  function uploadGmStageBackground() {
    uploadGmStageAsset({
      input: tavern.stageBgFile, kind: 'background', maxSide: 1600,
      success: '背景已换上。'
    });
  }

  function uploadGmStageCg() {
    var title = tavern.stageCgTitle ? tavern.stageCgTitle.value.trim() : '';
    var caption = tavern.stageCgCaption ? tavern.stageCgCaption.value.trim() : '';
    uploadGmStageAsset({
      input: tavern.stageCgFile, kind: 'cg',
      params: { title: title, caption: caption }, maxSide: 1600,
      success: 'CG 已换上。'
    });
  }

  function uploadGmStageNpc() {
    var name = tavern.stageNpcName ? tavern.stageNpcName.value.trim() : '';
    if (!name) {
      stageFeedback('请先填写 NPC 的名字，再上传立绘。', true);
      try { tavern.stageNpcName.focus(); } catch (err) { /* ignore */ }
      return;
    }
    uploadGmStageAsset({
      input: tavern.stageNpcFile, kind: 'npc',
      params: { name: name }, maxSide: 1000,
      success: '立绘已上传，' + name + ' 上场了。',
      after: function () {
        return postGmStage({ activeNpc: name }, '设置当前 NPC 失败');
      }
    });
  }

  function uploadGmStageHero() {
    var heroId = tavern.stageHero ? tavern.stageHero.value : '';
    if (!heroId) {
      stageFeedback('请先选择一位英雄，再上传立绘。', true);
      return;
    }
    uploadGmStageAsset({
      input: tavern.stageHeroFile, kind: 'portrait',
      params: { heroId: heroId }, maxSide: 1000,
      success: '英雄立绘已更新。'
    });
  }

  function tavernSkeleton() {
    return [
      '<div class="gm-tavern">',
        '<section class="tt-tavern-chat gm-tavern-chat" aria-labelledby="gm-tavern-title">',
          '<header class="tt-tavern-head">',
            '<div>',
              '<div class="tt-tavern-eyebrow">GM NARRATION</div>',
              '<h2 class="tt-tavern-title" id="gm-tavern-title">今晚的酒馆</h2>',
              '<p class="tt-tavern-sub">这张桌子上的所有声音都在这里汇合。你的旁白与 NPC 对白，会立刻出现在每位玩家的牌桌里。</p>',
            '</div>',
            '<div class="gm-tavern-head-side">',
              '<span class="tt-tavern-live" id="gm-tavern-live" data-state="reconnecting"><span class="tt-tavern-dot" aria-hidden="true"></span><span id="gm-tavern-live-text">连接中…</span></span>',
              '<div class="tt-tavern-actions">',
                '<button class="tavern-head-action" id="gm-tavern-copy" type="button" title="把当前记录复制成纯文本">复制记录</button>',
                '<button class="tavern-head-action is-danger" id="gm-tavern-clear" type="button" title="清空所有人的酒馆记录">清空记录</button>',
              '</div>',
            '</div>',
          '</header>',
          '<section class="tt-stage gm-stage" id="gm-stage" aria-label="舞台预览">',
            '<div class="tt-stage-frame" id="gm-stage-frame">',
              '<div class="tt-stage-bg" id="gm-stage-bg" aria-hidden="true"></div>',
              '<div class="tt-stage-empty" id="gm-stage-empty"><span class="tt-stage-empty-mark" aria-hidden="true">✦</span><p id="gm-stage-empty-text">正在布置舞台……</p></div>',
              '<div class="tt-stage-cast" id="gm-stage-cast" aria-hidden="true"></div>',
              '<figure class="tt-stage-cg" id="gm-stage-cg" hidden>',
                '<div class="tt-stage-cg-bg" id="gm-stage-cg-bg" aria-hidden="true"></div>',
                '<img id="gm-stage-cg-img" alt="">',
              '</figure>',
              '<div class="tt-stage-bubble" id="gm-stage-bubble" hidden aria-hidden="true">',
                '<span class="tt-stage-bubble-name" id="gm-stage-bubble-name"></span>',
                '<p class="tt-stage-bubble-text" id="gm-stage-bubble-text"></p>',
              '</div>',
              '<div class="tt-stage-tools">',
                '<button class="tt-stage-tool is-accent" id="gm-stage-open" type="button">布置舞台</button>',
                '<button class="tt-stage-tool" id="gm-stage-cg-toggle" type="button" hidden>收起 CG</button>',
                '<button class="tt-stage-tool" id="gm-stage-cg-zoom" type="button" hidden>看大图</button>',
              '</div>',
            '</div>',
            '<div class="tt-stage-meta">',
              '<div class="tt-stage-caption" id="gm-stage-caption" hidden>',
                '<strong class="tt-stage-caption-title" id="gm-stage-caption-title"></strong>',
                '<span class="tt-stage-caption-text" id="gm-stage-caption-text"></span>',
              '</div>',
              '<p class="tt-stage-note" id="gm-stage-note" role="status"></p>',
            '</div>',
          '</section>',
          '<div class="tt-tavern-log" id="gm-tavern-log" role="log" aria-live="off" aria-label="冒险酒馆消息" tabindex="0"></div>',
          '<p class="tt-tavern-error" id="gm-tavern-error" role="alert" hidden></p>',
          '<form class="tt-tavern-compose" id="gm-tavern-form" novalidate>',
            '<div class="tt-tavern-modes" role="group" aria-label="发言身份">',
              '<button class="tt-tavern-mode is-active" id="gm-tavern-mode-gm" type="button" aria-pressed="true">GM 旁白</button>',
              '<button class="tt-tavern-mode" id="gm-tavern-mode-npc" type="button" aria-pressed="false">以 NPC 发言</button>',
              '<button class="tt-tavern-mode" id="gm-tavern-mode-whisper" type="button" aria-pressed="false" title="只有 GM 和收件玩家能看到">悄悄话</button>',
            '</div>',
            '<div class="tavern-npc-field" id="gm-tavern-npc-field" hidden>',
              '<label class="tavern-field-label" for="gm-tavern-npc">NPC 名称</label>',
              '<input class="tavern-name-input" id="gm-tavern-npc" type="text" maxlength="40" list="gm-tavern-npc-list" placeholder="例如：酒保老葛" autocomplete="off">',
              '<datalist id="gm-tavern-npc-list"></datalist>',
            '</div>',
            '<div class="tavern-npc-field" id="gm-tavern-whisper-field" hidden>',
              '<label class="tavern-field-label" for="gm-tavern-whisper-to">悄悄话对象</label>',
              '<select class="tavern-name-input" id="gm-tavern-whisper-to"></select>',
            '</div>',
            '<label class="tt-tavern-as" id="gm-tavern-as" for="gm-tavern-input">旁白会以「GM 旁白」出现在所有人的酒馆里。</label>',
            '<textarea class="tt-tavern-input" id="gm-tavern-input" rows="2" maxlength="2000" placeholder="写下一段旁白……"></textarea>',
            '<div class="tt-tavern-sendrow">',
              '<span class="tt-tavern-hint">Enter 发送 · Shift+Enter 换行</span>',
              '<button class="tavern-send" id="gm-tavern-send" type="submit">发出</button>',
            '</div>',
          '</form>',
          '<div class="sr-only" id="gm-tavern-announce" aria-live="polite"></div>',
        '</section>',
        '<aside class="gm-tavern-side">',
          '<section class="card gm-tavern-card" aria-labelledby="gm-tavern-people-title">',
            '<div class="gm-tavern-card-head">',
              '<div class="gm-tavern-kicker">AT THE TABLE</div>',
              '<h3 id="gm-tavern-people-title">谁在桌边<span class="gm-tavern-count" id="gm-tavern-people-count"></span></h3>',
            '</div>',
            '<div class="gm-tavern-people" id="gm-tavern-people"></div>',
            '<p class="gm-tavern-note">玩家在牌桌的「冒险酒馆」里发言，会实时出现在左边；认领了英雄的玩家才能以角色身份说话。</p>',
          '</section>',
          '<section class="card gm-tavern-card" aria-labelledby="gm-tavern-help-title">',
            '<div class="gm-tavern-card-head">',
              '<div class="gm-tavern-kicker">HOW IT WORKS</div>',
              '<h3 id="gm-tavern-help-title">酒馆怎么用</h3>',
            '</div>',
            '<ul class="gm-tavern-list">',
              '<li><b>GM 旁白</b> 用衬线正文横贯整张酒馆，适合场景、结果与气氛描写。</li>',
              '<li><b>NPC 对白</b> 会带上 NPC 名字和暖色气泡；名字可以从战役 NPC 里选，也可以直接新写。</li>',
              '<li>玩家的<b>角色台词</b>与<b>场外讨论</b>分开显示；公开检定会自动落进酒馆，形成共同记录。</li>',
              '<li><b>悄悄话</b>只出现在 GM 与指定玩家的酒馆里；其他玩家收不到，也不会进入舞台气泡。</li>',
              '<li>记录只保存在本次开团的内存中，关闭房间服务即消失。需要留存时点上面的「复制记录」。</li>',
            '</ul>',
          '</section>',
        '</aside>',
      '</div>',
      '<dialog class="gm-stage-dialog" id="gm-stage-dialog" aria-labelledby="gm-stage-dialog-title">',
        '<div class="gm-stage-dialog-card">',
          '<header class="gm-stage-dialog-head">',
            '<div>',
              '<div class="gm-stage-dialog-kicker">STAGE DIRECTOR</div>',
              '<h3 id="gm-stage-dialog-title">布置舞台</h3>',
            '</div>',
            '<button class="gm-stage-close" id="gm-stage-dialog-close" type="button" aria-label="关闭布置舞台">×</button>',
          '</header>',
          '<p class="gm-stage-dialog-note" id="gm-stage-dialog-note" role="status"></p>',
          '<p class="gm-stage-dialog-intro">图片只保存在本次开团的内存里；玩家那边会实时看到同一座舞台。没有立绘的英雄不会出现在舞台上，仍会以名字气泡发言。</p>',
          '<div class="gm-stage-dialog-body">',
            '<section class="gm-stage-group">',
              '<h4>背景</h4>',
              '<p class="gm-stage-group-hint">整幅铺在舞台后面，建议使用横向图片。</p>',
              '<div class="gm-stage-row">',
                '<button class="gm-stage-btn" id="gm-stage-bg-pick" type="button">上传背景</button>',
                '<button class="gm-stage-btn is-quiet" id="gm-stage-bg-clear" type="button">移除背景</button>',
              '</div>',
              '<input id="gm-stage-bg-file" type="file" accept="image/png,image/jpeg,image/webp" hidden>',
            '</section>',
            '<section class="gm-stage-group">',
              '<h4>CG 画面</h4>',
              '<p class="gm-stage-group-hint">上传后盖在舞台中间，玩家会看到标题与说明；也可以单独收起。</p>',
              '<label class="gm-stage-label" for="gm-stage-cg-title">标题</label>',
              '<input class="gm-stage-input" id="gm-stage-cg-title" type="text" maxlength="60" placeholder="例如：潮水下的王座" autocomplete="off">',
              '<label class="gm-stage-label" for="gm-stage-cg-caption">说明</label>',
              '<input class="gm-stage-input" id="gm-stage-cg-caption" type="text" maxlength="200" placeholder="给这张 CG 配一句说明" autocomplete="off">',
              '<div class="gm-stage-row">',
                '<button class="gm-stage-btn" id="gm-stage-cg-pick" type="button">上传 CG</button>',
                '<button class="gm-stage-btn is-quiet" id="gm-stage-cg-clear" type="button">撤下 CG</button>',
              '</div>',
              '<input id="gm-stage-cg-file" type="file" accept="image/png,image/jpeg,image/webp" hidden>',
            '</section>',
            '<section class="gm-stage-group">',
              '<h4>NPC 与立绘</h4>',
              '<p class="gm-stage-group-hint">当前 NPC 会站在舞台右侧；只有上传了立绘才会出现在画面里。以 NPC 说台词时也会优先显示 TA。</p>',
              '<label class="gm-stage-label" for="gm-stage-npc-name">NPC 名字</label>',
              '<input class="gm-stage-input" id="gm-stage-npc-name" type="text" maxlength="40" list="gm-stage-npc-list" placeholder="例如：酒保老葛" autocomplete="off">',
              '<datalist id="gm-stage-npc-list"></datalist>',
              '<div class="gm-stage-row">',
                '<button class="gm-stage-btn" id="gm-stage-npc-on" type="button">让这个 NPC 上场</button>',
                '<button class="gm-stage-btn is-quiet" id="gm-stage-npc-off" type="button">NPC 退场</button>',
              '</div>',
              '<div class="gm-stage-row">',
                '<button class="gm-stage-btn" id="gm-stage-npc-pick" type="button">上传这个 NPC 的立绘</button>',
                '<button class="gm-stage-btn is-quiet" id="gm-stage-npc-remove" type="button">移除这个 NPC 的立绘</button>',
              '</div>',
              '<input id="gm-stage-npc-file" type="file" accept="image/png,image/jpeg,image/webp" hidden>',
            '</section>',
            '<section class="gm-stage-group">',
              '<h4>英雄立绘</h4>',
              '<p class="gm-stage-group-hint">每位英雄最多一张立绘，上传后就会出现在舞台上；玩家也可以在自己的酒馆里更换自己的立绘。</p>',
              '<label class="gm-stage-label" for="gm-stage-hero">英雄</label>',
              '<select class="gm-stage-input" id="gm-stage-hero"></select>',
              '<div class="gm-stage-row">',
                '<button class="gm-stage-btn" id="gm-stage-hero-pick" type="button">上传 / 更换立绘</button>',
                '<button class="gm-stage-btn is-quiet" id="gm-stage-hero-remove" type="button">移除立绘</button>',
              '</div>',
              '<input id="gm-stage-hero-file" type="file" accept="image/png,image/jpeg,image/webp" hidden>',
            '</section>',
          '</div>',
          '<div class="gm-stage-dialog-actions">',
            '<div class="gm-stage-dialog-actions-left">',
              '<button class="gm-stage-btn is-danger" id="gm-stage-clear-scene" type="button">清空场景</button>',
              '<button class="gm-stage-btn is-danger" id="gm-stage-clear-all" type="button">清空全部图片</button>',
            '</div>',
            '<button class="gm-stage-btn is-primary" id="gm-stage-done" type="button">完成</button>',
          '</div>',
        '</div>',
      '</dialog>',
      '<dialog class="tt-lightbox" id="gm-stage-lightbox" aria-labelledby="gm-stage-lightbox-title">',
        '<div class="tt-lightbox-body">',
          '<button class="tt-lightbox-close" id="gm-stage-lightbox-close" type="button" aria-label="关闭大图">×</button>',
          '<img class="tt-lightbox-img" id="gm-stage-lightbox-img" alt="">',
          '<div class="tt-lightbox-caption">',
            '<strong id="gm-stage-lightbox-title"></strong>',
            '<p id="gm-stage-lightbox-text"></p>',
          '</div>',
        '</div>',
      '</dialog>'
    ].join('');
  }

  function buildTavern(root) {
    tavern = {};
    root.innerHTML = tavernSkeleton();
    tavern.root = root;
    tavern.log = byId('gm-tavern-log');
    tavern.live = byId('gm-tavern-live');
    tavern.liveText = byId('gm-tavern-live-text');
    tavern.error = byId('gm-tavern-error');
    tavern.form = byId('gm-tavern-form');
    tavern.input = byId('gm-tavern-input');
    tavern.send = byId('gm-tavern-send');
    tavern.modeGm = byId('gm-tavern-mode-gm');
    tavern.modeNpc = byId('gm-tavern-mode-npc');
    tavern.modeWhisper = byId('gm-tavern-mode-whisper');
    tavern.npcField = byId('gm-tavern-npc-field');
    tavern.whisperField = byId('gm-tavern-whisper-field');
    tavern.whisperTo = byId('gm-tavern-whisper-to');
    tavern.npc = byId('gm-tavern-npc');
    tavern.npcList = byId('gm-tavern-npc-list');
    tavern.as = byId('gm-tavern-as');
    tavern.clear = byId('gm-tavern-clear');
    tavern.copy = byId('gm-tavern-copy');
    tavern.people = byId('gm-tavern-people');
    tavern.peopleCount = byId('gm-tavern-people-count');
    tavern.announce = byId('gm-tavern-announce');
    tavern.stageFrame = byId('gm-stage-frame');
    tavern.stageBg = byId('gm-stage-bg');
    tavern.stageEmptyText = byId('gm-stage-empty-text');
    tavern.stageCast = byId('gm-stage-cast');
    tavern.stageCg = byId('gm-stage-cg');
    tavern.stageCgBg = byId('gm-stage-cg-bg');
    tavern.stageCgImg = byId('gm-stage-cg-img');
    tavern.stageBubble = byId('gm-stage-bubble');
    tavern.stageBubbleName = byId('gm-stage-bubble-name');
    tavern.stageBubbleText = byId('gm-stage-bubble-text');
    tavern.stageCgZoom = byId('gm-stage-cg-zoom');
    tavern.stageCgToggle = byId('gm-stage-cg-toggle');
    tavern.stageNote = byId('gm-stage-note');
    tavern.stageCaption = byId('gm-stage-caption');
    tavern.stageCaptionTitle = byId('gm-stage-caption-title');
    tavern.stageCaptionText = byId('gm-stage-caption-text');
    tavern.stageOpen = byId('gm-stage-open');
    tavern.stageDialog = byId('gm-stage-dialog');
    tavern.stageDialogNote = byId('gm-stage-dialog-note');
    tavern.stageDialogClose = byId('gm-stage-dialog-close');
    tavern.stageBgPick = byId('gm-stage-bg-pick');
    tavern.stageBgClear = byId('gm-stage-bg-clear');
    tavern.stageBgFile = byId('gm-stage-bg-file');
    tavern.stageCgTitle = byId('gm-stage-cg-title');
    tavern.stageCgCaption = byId('gm-stage-cg-caption');
    tavern.stageCgPick = byId('gm-stage-cg-pick');
    tavern.stageCgClear = byId('gm-stage-cg-clear');
    tavern.stageCgFile = byId('gm-stage-cg-file');
    tavern.stageNpcName = byId('gm-stage-npc-name');
    tavern.stageNpcList = byId('gm-stage-npc-list');
    tavern.stageNpcOn = byId('gm-stage-npc-on');
    tavern.stageNpcOff = byId('gm-stage-npc-off');
    tavern.stageNpcPick = byId('gm-stage-npc-pick');
    tavern.stageNpcRemove = byId('gm-stage-npc-remove');
    tavern.stageNpcFile = byId('gm-stage-npc-file');
    tavern.stageHero = byId('gm-stage-hero');
    tavern.stageHeroPick = byId('gm-stage-hero-pick');
    tavern.stageHeroRemove = byId('gm-stage-hero-remove');
    tavern.stageHeroFile = byId('gm-stage-hero-file');
    tavern.stageClearScene = byId('gm-stage-clear-scene');
    tavern.stageClearAll = byId('gm-stage-clear-all');
    tavern.stageDone = byId('gm-stage-done');
    tavern.stageLightbox = byId('gm-stage-lightbox');
    tavern.stageLightboxClose = byId('gm-stage-lightbox-close');
    tavern.stageLightboxImg = byId('gm-stage-lightbox-img');
    tavern.stageLightboxTitle = byId('gm-stage-lightbox-title');
    tavern.stageLightboxText = byId('gm-stage-lightbox-text');

    if (chat.mode !== 'npc' && chat.mode !== 'whisper') chat.mode = 'gm';
    tavern.input.value = chat.draft || '';
    tavern.npc.value = chat.npcName || '';
    renderTavernNpcOptions();
    renderTavernPeople();
    renderTavernChat(true);
    updateTavernLive();
    updateTavernCompose();
    renderGmStage();
    renderGmStageForm();
    renderTavernChat(true);

    tavern.form.addEventListener('submit', function (e) {
      e.preventDefault();
      sendTavernMessage();
    });
    tavern.input.addEventListener('input', function () {
      chat.draft = tavern.input.value;
      if (chat.error) chat.error = '';
      updateTavernCompose();
    });
    tavern.input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        sendTavernMessage();
      }
    });
    tavern.modeGm.addEventListener('click', function () { setTavernMode('gm'); });
    tavern.modeNpc.addEventListener('click', function () { setTavernMode('npc'); });
    tavern.modeWhisper.addEventListener('click', function () { setTavernMode('whisper'); });
    tavern.whisperTo.addEventListener('change', function () {
      chat.whisperTo = tavern.whisperTo.value || '';
      if (chat.error) chat.error = '';
      updateTavernCompose();
    });
    tavern.npc.addEventListener('input', function () {
      chat.npcName = tavern.npc.value;
      if (chat.error) chat.error = '';
      updateTavernCompose();
    });
    tavern.npc.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        sendTavernMessage();
      }
    });
    tavern.log.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('[data-tavern-delete]') : null;
      if (btn) deleteTavernMessage(btn.getAttribute('data-tavern-delete') || '');
    });
    tavern.clear.addEventListener('click', clearTavern);
    tavern.copy.addEventListener('click', function () {
      if (!chat.messages.length) return;
      copyText(tavernRecordText(), tavern.copy, '已复制酒馆记录');
    });
    tavern.stageOpen.addEventListener('click', openGmStageDialog);
    tavern.stageDialogClose.addEventListener('click', closeGmStageDialog);
    tavern.stageDone.addEventListener('click', closeGmStageDialog);
    tavern.stageDialog.addEventListener('click', function (e) {
      if (e.target === tavern.stageDialog) closeGmStageDialog();
    });
    tavern.stageDialog.addEventListener('close', function () { renderGmStageForm(); });
    tavern.stageCgToggle.addEventListener('click', toggleGmStageCg);
    tavern.stageCgZoom.addEventListener('click', openGmStageLightbox);
    tavern.stageLightboxClose.addEventListener('click', closeGmStageLightbox);
    tavern.stageLightbox.addEventListener('click', function (e) {
      if (e.target === tavern.stageLightbox) closeGmStageLightbox();
    });
    tavern.stageBgPick.addEventListener('click', function () {
      if (!stage.busy) tavern.stageBgFile.click();
    });
    tavern.stageBgFile.addEventListener('change', uploadGmStageBackground);
    tavern.stageBgClear.addEventListener('click', stageRemoveBackground);
    tavern.stageCgPick.addEventListener('click', function () {
      if (!stage.busy) tavern.stageCgFile.click();
    });
    tavern.stageCgFile.addEventListener('change', uploadGmStageCg);
    tavern.stageCgClear.addEventListener('click', stageRemoveCg);
    tavern.stageNpcName.addEventListener('input', renderGmStageForm);
    tavern.stageNpcPick.addEventListener('click', function () {
      if (!stage.busy) tavern.stageNpcFile.click();
    });
    tavern.stageNpcFile.addEventListener('change', uploadGmStageNpc);
    tavern.stageNpcOn.addEventListener('click', stageSetNpc);
    tavern.stageNpcOff.addEventListener('click', stageClearNpc);
    tavern.stageNpcRemove.addEventListener('click', stageRemoveNpcPortrait);
    tavern.stageHero.addEventListener('change', renderGmStageForm);
    tavern.stageHeroPick.addEventListener('click', function () {
      if (!stage.busy) tavern.stageHeroFile.click();
    });
    tavern.stageHeroFile.addEventListener('change', uploadGmStageHero);
    tavern.stageHeroRemove.addEventListener('click', stageRemoveHeroPortrait);
    tavern.stageClearScene.addEventListener('click', function () { stageClear('scene'); });
    tavern.stageClearAll.addEventListener('click', function () { stageClear('all'); });
  }

  function syncTavern() {
    var root = byId('gm-tavern-root');
    if (!root) return;
    var built = tavern.root === root && tavern.log && root.contains(tavern.log);
    if (!built) buildTavern(root);
    chat.unread = 0;
    if (chat.loaded) chat.lastSeenTime = Math.max(chat.lastSeenTime, newestChatTime());
    updateUnreadBadge();
    renderTavernNpcOptions();
    if (built) {
      renderTavernChat(true);
      renderTavernPeople();
      updateTavernCompose();
      updateTavernLive();
      renderGmStage();
      renderGmStageForm();
    }
  }

  /* --------------------------- snapshot + sync ----------------------------- */

  function num(v, fallback) {
    var n = Number(v);
    return Number.isFinite(n) ? n : (fallback === undefined ? 0 : fallback);
  }

  function activeCampaignOf(state) {
    if (!state || !Array.isArray(state.campaigns)) return null;
    var list = state.campaigns;
    for (var i = 0; i < list.length; i++) {
      if (list[i] && String(list[i].id) === String(state.activeCampaignId)) return list[i];
    }
    return list[0] || null;
  }

  function buildSnapshot() {
    if (!window.FUApp || typeof window.FUApp.getState !== 'function') return null;
    var state = window.FUApp.getState();
    if (!state) return null;
    var FU = typeof window.FUApp.getFU === 'function' ? window.FUApp.getFU() : null;
    var camp = activeCampaignOf(state);

    var snapshotCampaign = null;
    if (camp) {
      snapshotCampaign = {
        name: String(camp.name || ''),
        summary: String(camp.summary || ''),
        clocks: (Array.isArray(camp.clocks) ? camp.clocks : []).filter(function (c) { return c && c.visible !== false; }).map(function (c) {
          return {
            name: String(c.name || ''), segments: num(c.segments, 4), filled: num(c.filled, 0),
            kind: c.kind || 'goal', note: String(c.note || '')
          };
        }),
        threads: (Array.isArray(camp.threads) ? camp.threads : []).filter(function (t) { return t && t.visible !== false; }).map(function (t) {
          return { name: String(t.name || ''), detail: String(t.detail || ''), status: t.status || 'open' };
        }),
        npcs: (Array.isArray(camp.npcs) ? camp.npcs : []).filter(function (n) { return n && n.visible !== false; }).map(function (n) {
          return { name: String(n.name || ''), role: String(n.role || '') };
        }),
        sessions: (Array.isArray(camp.sessions) ? camp.sessions : []).filter(function (s) { return s && s.visible !== false; }).map(function (s) {
          return { no: num(s.no, 0), title: String(s.title || ''), date: String(s.date || ''), summary: String(s.summary || '') };
        })
      };
    }

    var heroes = (Array.isArray(state.heroes) ? state.heroes : []).map(function (h) {
      var derived = {};
      try { if (FU && typeof FU.deriveHero === 'function') derived = FU.deriveHero(h) || {}; } catch (err) { derived = {}; }
      var hs = h.state || {};
      var attrs = {};
      ['dex', 'ins', 'mig', 'wlp'].forEach(function (k) { attrs[k] = num(h.attrs && h.attrs[k], 0); });
      var classes = (Array.isArray(derived.classes) ? derived.classes : (Array.isArray(h.classes) ? h.classes : [])).map(function (c) {
        var lvl = c.level;
        if (lvl === undefined && c.ranks && typeof c.ranks === 'object') {
          lvl = Object.keys(c.ranks).reduce(function (sum, key) { return sum + num(c.ranks[key], 0); }, 0);
        }
        return { name: String(c.name || ''), level: num(lvl, 0) };
      });
      var bonds = (Array.isArray(h.bonds) ? h.bonds : []).map(function (b) {
        return { name: String(b.name || ''), emotions: Array.isArray(b.emotions) ? b.emotions.slice() : [] };
      });
      return {
        id: h.id,
        name: String(h.name || '未命名英雄'),
        identity: String(h.identity || ''),
        origin: String(h.origin || ''),
        theme: String(h.theme || ''),
        attrs: attrs,
        classes: classes,
        state: { hp: num(hs.hp), mp: num(hs.mp), ip: num(hs.ip), fp: num(hs.fp) },
        derived: {
          level: num(derived.level, 0),
          maxHp: num(derived.maxHp), maxMp: num(derived.maxMp), maxIp: num(derived.maxIp),
          crisis: num(derived.crisis), pdef: num(derived.pdef), mdef: num(derived.mdef), init: num(derived.init, 0)
        },
        bonds: bonds
      };
    });

    var snapshotCombat = null;
    if (state.combat) {
      var c = state.combat;
      snapshotCombat = {
        name: String(c.name || ''),
        round: num(c.round, 1),
        currentUnitId: c.currentUnitId || null,
        currentSide: c.currentSide || null,
        firstSide: c.firstSide || null,
        result: c.result || null,
        units: (Array.isArray(c.units) ? c.units : []).map(function (u) {
          return {
            id: u.id, kind: u.kind, side: u.side, refId: u.refId || u.mobId || null,
            name: String(u.name || ''), roleLabel: String(u.roleLabel || (u.kind === 'hero' ? '英雄' : '')),
            level: u.level === undefined || u.level === null ? null : num(u.level),
            maxHp: num(u.maxHp), maxMp: num(u.maxMp), maxIp: num(u.maxIp),
            hp: num(u.hp), mp: num(u.mp), ip: num(u.ip), fp: num(u.fp),
            pdef: num(u.pdef), mdef: num(u.mdef), init: num(u.init, 0),
            guard: !!u.guard, alive: u.alive !== false,
            statuses: Array.isArray(u.statuses) ? u.statuses.slice() : []
          };
        }),
        log: (Array.isArray(c.log) ? c.log : []).slice(0, 20).map(function (l) {
          return { id: l.id || '', time: l.time || 0, text: String(l.text || ''), tone: l.tone || 'info' };
        })
      };
    }

    var history = (Array.isArray(state.history) ? state.history : []).slice(0, 30).map(function (h) {
      return {
        id: h.id || '', time: h.time || 0, type: h.type || 'check', title: String(h.title || ''),
        result: String(h.result || ''), tone: h.tone || 'info', detail: String(h.detail || '')
      };
    });

    return {
      app: '最终物语 · 冒险工具箱',
      campaign: snapshotCampaign,
      heroes: heroes,
      combat: snapshotCombat,
      history: history,
      statusLabels: Object.assign({}, STATUS_LABELS)
    };
  }

  function setSyncState(kind, text) {
    if (!els.syncState) return;
    els.syncState.className = 'room-gm-sync-state' + (kind ? ' is-' + kind : '');
    els.syncState.textContent = text;
  }

  function requestSync() {
    if (!info) return;
    if (syncDebounce) clearTimeout(syncDebounce);
    syncDebounce = window.setTimeout(function () {
      syncDebounce = null;
      maybePush(false);
    }, 120);
  }

  function maybePush(force) {
    if (!info || pushBusy) return;
    if (!force && nextSyncAt && Date.now() < nextSyncAt) return;
    var snapshot = buildSnapshot();
    if (!snapshot) return;
    var sheets = {};
    try {
      if (window.FUApp && typeof window.FUApp.buildHeroSheets === 'function') sheets = window.FUApp.buildHeroSheets() || {};
    } catch (err) { sheets = {}; }
    var key = JSON.stringify({ state: snapshot, sheets: sheets });
    if (!force && key === lastKey) return;
    pushBusy = true;
    snapshot.syncedAt = Date.now();
    setSyncState('saving', '正在同步…');
    fetch(API_STATE, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ state: snapshot, heroSheets: sheets })
    }).then(function (res) {
      return parseFetch(res);
    }).then(function (res) {
      if (!res.json || !res.json.ok) throw new Error(errorMessage(res, '同步失败'));
      lastKey = key;
      nextSyncAt = 0;
      setSyncState('ok', '已同步 · ' + fmtClock(new Date()));
    }).catch(function (err) {
      var message = err && err.message ? err.message : '未知错误';
      setSyncState('error', '同步失败：' + message + '（稍后自动重试）');
      nextSyncAt = Date.now() + 2000;
    }).then(function () {
      pushBusy = false;
    });
  }

  window.FU_ROOM_TAVERN = {
    sync: syncTavern,
    unread: function () { return chat.unread; }
  };

  /* --------------------------------- init ---------------------------------- */

  function init() {
    if (!window.FUApp) {
      window.setTimeout(init, 40);
      return;
    }
    buildDom();
    bindUi();
    setConn('connecting');
    renderStatusline();
    updateFab();
    openDrawer();
    refreshInfo();
    pollTimer = window.setInterval(function () {
      if (!info) return;
      maybePush(false);
    }, 900);
    window.addEventListener('beforeunload', function () {
      if (es) { try { es.close(); } catch (err) { /* ignore */ } }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { window.setTimeout(init, 0); });
  } else {
    window.setTimeout(init, 0);
  }
})();
