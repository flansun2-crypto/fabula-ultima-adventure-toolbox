'use strict';

/*
 * 最终物语 · 冒险工具箱 — 网团房间服务（零依赖）
 *
 * 用法：
 *   node room-server.js [--port 8787] [--host 0.0.0.0] [--open] [--public-url https://xxx]
 *   node room-server.js --tunnel [--cloudflared <path>]     （临时公网链接，需要 cloudflared）
 *
 * 设计：
 *   - 每次开团由 GM 在本机启动；内存中维护一个房间（状态、掷骰、玩家、在线连接）。
 *   - GM 控制台通过 ?gm=<gmToken> 打开，负责把当前工具箱状态推送到 /api/gm/state。
 *   - 玩家通过 /p/<code> 打开牌桌，用玩家 token 加入/掷骰/接收 SSE。
 *   - 只提供本房间需要的白名单静态文件，不暴露 _qa、测试脚本或其它工程文件。
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { exec, spawn, spawnSync } = require('child_process');

const APP_DIR = __dirname;
const DEFAULT_PORT = 8787;
const PLAYER_NAME_MAX = 16;
const MAX_PLAYERS = 24;
const MAX_ROLLS = 60;
const CHAT_MAX = 200;
const CHAT_TEXT_MAX = 2000;
const CHAT_NPC_NAME_MAX = 40;
const CHAT_KINDS = ['ic', 'ooc', 'gm', 'npc', 'system', 'whisper'];
const REQUEST_FIELDS = ['hp', 'mp', 'ip', 'fp'];
const REQUEST_NOTE_MAX = 160;
const REQUEST_DELTA_MAX = 99;
const REQUEST_PENDING_PER_PLAYER = 3;
const REQUEST_PENDING_ROOM = 30;
const REQUEST_MAX = 120;
const STAGE_KINDS = ['portrait', 'background', 'cg', 'npc'];
const STAGE_IMAGE_MAX = 1.5 * 1024 * 1024;
const STAGE_BODY_MAX = Math.ceil(STAGE_IMAGE_MAX) + 64 * 1024;
const STAGE_TOTAL_MAX = 24 * 1024 * 1024;
const STAGE_CG_TITLE_MAX = 60;
const STAGE_CG_CAPTION_MAX = 200;
const MAX_BODY = 2 * 1024 * 1024;
const STATUS_LABELS = {
  dazed: '眩晕', angry: '愤怒', poisoned: '中毒', shaken: '动摇', slow: '缓慢', weak: '虚弱'
};
const ATTRS = {
  dex: { label: '灵巧', code: 'DEX' },
  ins: { label: '洞察', code: 'INS' },
  mig: { label: '力量', code: 'MIG' },
  wlp: { label: '意志', code: 'WLP' }
};

/* ------------------------------- CLI args -------------------------------- */

function readArg(name, fallback) {
  const args = process.argv.slice(2);
  const i = args.indexOf('--' + name);
  if (i < 0) return fallback;
  const v = args[i + 1];
  if (v === undefined || v.startsWith('--')) return true;
  return v;
}

function hasFlag(name) {
  return process.argv.slice(2).includes('--' + name);
}

let requestedPort = parseInt(readArg('port', String(DEFAULT_PORT)), 10);
if (!Number.isFinite(requestedPort) || requestedPort < 1 || requestedPort > 65535) requestedPort = DEFAULT_PORT;
const bindHost = String(readArg('host', '0.0.0.0') || '0.0.0.0');
let publicBase = readArg('public-url', '');
if (publicBase === true) publicBase = '';
publicBase = String(publicBase || '').trim().replace(/\/+$/, '');
const shouldOpen = hasFlag('open') && !process.env.FU_NO_OPEN;
const noColor = hasFlag('no-color') || !process.stdout.isTTY;
const tunnelFlag = hasFlag('tunnel');
const tunnelWanted = tunnelFlag && !publicBase;
const cloudflaredArg = readArg('cloudflared', '');
const cloudflaredOverride = String((cloudflaredArg && cloudflaredArg !== true ? cloudflaredArg : '') || process.env.CLOUDFLARED_PATH || '').trim();
const tunnelProtocolArg = String(readArg('tunnel-protocol', 'http2') || 'http2').toLowerCase();
const tunnelProtocol = tunnelProtocolArg === 'quic' ? 'quic' : 'http2';
const tunnelEdgeArg = String(readArg('edge-ip-version', '4') || '4');
const tunnelEdgeIp = ['4', '6', 'auto'].indexOf(tunnelEdgeArg) !== -1 ? tunnelEdgeArg : '4';
if (tunnelFlag && publicBase) {
  console.log('[room] 同时提供了 --public-url 与 --tunnel：使用 --public-url，不启动 cloudflared。');
}

/* --------------------------------- room ---------------------------------- */

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function randomCode(len) {
  let out = '';
  for (let i = 0; i < len; i++) out += CODE_ALPHABET[crypto.randomInt(0, CODE_ALPHABET.length)];
  return out;
}

function newToken() {
  return crypto.randomBytes(24).toString('base64url');
}

const room = {
  code: randomCode(6),
  createdAt: Date.now(),
  startedAt: Date.now(),
  updatedAt: Date.now(),
  revision: 0,
  gmToken: newToken(),
  state: null,
  players: new Map(), // token -> player
  rolls: [],          // newest first
  chat: [],           // newest first, { id, time, kind, name, text, ... }
  requests: [],       // newest first, { id, at, playerId, heroId, field, delta, status, ... }
  heroSheets: Object.create(null), // heroId -> GM-supplied private sheet for its player
  assets: new Map(),  // asset id -> { id, mime, size, data, kind, heroId, npcName, title, caption, createdAt }
  stage: emptyStage(),
  gmStreams: new Set(),
  playerStreams: new Map(), // res -> { token, stream }
  tunnel: {
    requested: tunnelWanted,
    state: publicBase ? 'ready' : (tunnelWanted ? 'starting' : 'off'),
    url: publicBase || null,
    message: publicBase ? '使用手动公网地址。' : (tunnelWanted ? '正在准备公网隧道…' : '')
  }
};

let server = null;
let actualPort = requestedPort;
let keepaliveTimer = null;

/* -------------------------------- helpers -------------------------------- */

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function now() { return Date.now(); }

function normCode(v) {
  return String(v == null ? '' : v).trim().toUpperCase();
}

function normName(v) {
  return String(v == null ? '' : v)
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function nameLength(name) { return Array.from(name).length; }

function playerPublic(p) {
  return {
    id: p.id,
    name: p.name,
    heroId: p.heroId || null,
    heroName: p.heroName || null,
    online: p.streams.size > 0
  };
}

function playersPublic() {
  return Array.from(room.players.values()).map(playerPublic);
}

function presencePayload() {
  return { players: playersPublic(), gmOnline: room.gmStreams.size > 0 };
}

function cleanChatText(v) {
  return String(v == null ? '' : v)
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .replace(/\n{4,}/g, '\n\n\n')
    .trim();
}

function chatTextLength(text) { return Array.from(text).length; }

function chatVisibleTo(message, player) {
  if (!message || message.kind !== 'whisper') return true;
  if (!player) return true;
  return message.playerId === player.id || message.toPlayerId === player.id;
}

function chatMessagesFor(player) {
  return room.chat.filter(function (m) { return chatVisibleTo(m, player); }).slice(0, CHAT_MAX);
}

function pushChatMessage(message) {
  const msg = Object.assign({
    id: 'msg-' + Date.now().toString(36) + '-' + crypto.randomBytes(4).toString('hex'),
    time: now()
  }, message);
  room.chat.unshift(msg);
  if (room.chat.length > CHAT_MAX) room.chat.length = CHAT_MAX;
  if (msg.kind === 'whisper') sendChatToWhisperAudience(msg, 'chat', { message: msg });
  else broadcast('chat', { message: msg });
  return msg;
}

function chatHistoryPayload(player) {
  return { history: true, messages: chatMessagesFor(player || null) };
}

function findPlayerById(id) {
  for (const p of room.players.values()) {
    if (p.id === id) return p;
  }
  return null;
}

function cleanRequestNote(v) {
  return String(v == null ? '' : v)
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function requestPublic(r) {
  return {
    id: r.id, at: r.at,
    playerId: r.playerId, playerName: r.playerName,
    heroId: r.heroId, heroName: r.heroName,
    field: r.field, delta: r.delta, note: r.note || '',
    before: r.before, after: r.after,
    status: r.status, resolvedAt: r.resolvedAt || 0,
    resolvedBy: r.resolvedBy || '', resolveNote: r.resolveNote || ''
  };
}

function ownRequestsFor(player) {
  if (!player) return [];
  return room.requests.filter(function (r) { return r.playerId === player.id; })
    .slice(0, 20).map(requestPublic);
}

function requestsForGm() {
  return room.requests.slice(0, REQUEST_MAX).map(requestPublic);
}

function heroPayloadFor(player) {
  const heroId = player && player.heroId ? String(player.heroId) : null;
  const sheet = heroId ? (room.heroSheets[heroId] || null) : null;
  return {
    heroId: heroId,
    heroName: heroId ? (player.heroName || null) : null,
    sheet: sheet
  };
}

function sendToPlayer(player, event, data) {
  if (!player) return;
  (player.streams || new Set()).forEach(function (res) {
    try { sseHead(res, event, data); } catch (err) { /* closed stream */ }
  });
}

function sendChatToWhisperAudience(message, event, payload) {
  room.gmStreams.forEach(function (res) {
    try { sseHead(res, event, payload); } catch (err) { /* closed stream */ }
  });
  const seen = new Set();
  [message.playerId, message.toPlayerId].forEach(function (pid) {
    if (!pid || pid === 'gm') return;
    const player = findPlayerById(pid);
    if (!player) return;
    player.streams.forEach(function (res) {
      if (seen.has(res)) return;
      seen.add(res);
      try { sseHead(res, event, payload); } catch (err) { /* closed stream */ }
    });
  });
}

function pushRequestUpdate(req) {
  const payload = { request: requestPublic(req) };
  const player = findPlayerById(req.playerId);
  if (player) sendToPlayer(player, 'request', payload);
  room.gmStreams.forEach(function (res) {
    try { sseHead(res, 'request', payload); } catch (err) { /* closed stream */ }
  });
}

function pushHeroToPlayer(player, force) {
  if (!player) return false;
  const payload = heroPayloadFor(player);
  const sig = JSON.stringify({ heroId: payload.heroId, heroName: payload.heroName, sheet: payload.sheet });
  if (!force && player.heroSig === sig) return false;
  player.heroSig = sig;
  sendToPlayer(player, 'hero', payload);
  return true;
}

function cleanHeroSheets(input, state) {
  const out = Object.create(null);
  if (!input || typeof input !== 'object' || Array.isArray(input)) return out;
  Object.keys(input).forEach(function (key) {
    const hero = findHeroInState(state, key);
    if (!hero) return;
    const sheet = input[key];
    if (!sheet || typeof sheet !== 'object' || Array.isArray(sheet)) return;
    if (sheet.id != null && String(sheet.id) !== String(hero.id)) return;
    out[String(hero.id)] = sheet;
  });
  return out;
}

function cancelPendingForPlayer(player, note) {
  if (!player) return;
  room.requests.forEach(function (r) {
    if (r.status === 'pending' && r.playerId === player.id) {
      r.status = 'cancelled';
      r.resolvedAt = now();
      r.resolvedBy = 'system';
      r.resolveNote = note || '玩家已离开或更换英雄。';
      pushRequestUpdate(r);
    }
  });
}

function cancelStaleRequests() {
  room.requests.slice().forEach(function (r) {
    if (r.status !== 'pending') return;
    const player = findPlayerById(r.playerId);
    const hero = findHeroInState(room.state, r.heroId);
    if (!player || !hero || String(player.heroId || '') !== String(r.heroId)) {
      r.status = 'cancelled';
      r.resolvedAt = now();
      r.resolvedBy = 'system';
      r.resolveNote = !player ? '玩家已离开桌边。' : (!hero ? '英雄已经不在牌桌上。' : '玩家更换了认领的英雄。');
      pushRequestUpdate(r);
    }
  });
}

function trimRequests() {
  while (room.requests.length > REQUEST_MAX) {
    let idx = -1;
    for (let i = room.requests.length - 1; i >= 0; i--) {
      if (room.requests[i].status !== 'pending') { idx = i; break; }
    }
    if (idx < 0) break;
    room.requests.splice(idx, 1);
  }
}

function requestBeforeValue(player, field) {
  if (!player || !player.heroId || !room.state) return 0;
  const hero = findHeroInState(room.state, player.heroId);
  const combat = room.state.combat && typeof room.state.combat === 'object' ? room.state.combat : null;
  let value = null;
  if (combat && Array.isArray(combat.units)) {
    const unit = combat.units.find(function (u) {
      return u && u.kind === 'hero' && String(u.refId) === String(player.heroId);
    });
    if (unit && unit[field] != null) value = unit[field];
  }
  if (value == null && hero && hero.state && hero.state[field] != null) value = hero.state[field];
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n) : 0;
}

function emptyStage() {
  return {
    background: null,
    cg: null,
    activeNpc: null,
    portraits: Object.create(null),
    npcPortraits: Object.create(null),
    updatedAt: now()
  };
}

function assetUrl(id) {
  return '/api/asset/' + encodeURIComponent(String(id)) + '?code=' + encodeURIComponent(room.code);
}

function stagePublic() {
  const s = room.stage;
  const portraits = {};
  Object.keys(s.portraits).forEach(function (heroId) { portraits[heroId] = assetUrl(s.portraits[heroId]); });
  const npcPortraits = {};
  Object.keys(s.npcPortraits).forEach(function (name) { npcPortraits[name] = assetUrl(s.npcPortraits[name]); });
  return {
    background: s.background ? assetUrl(s.background) : null,
    cg: s.cg ? { url: assetUrl(s.cg.assetId), title: s.cg.title || '', caption: s.cg.caption || '' } : null,
    activeNpc: s.activeNpc || null,
    portraits: portraits,
    npcPortraits: npcPortraits,
    updatedAt: s.updatedAt
  };
}

function pruneAssets() {
  const keep = new Set();
  if (room.stage.background) keep.add(room.stage.background);
  if (room.stage.cg) keep.add(room.stage.cg.assetId);
  Object.keys(room.stage.portraits).forEach(function (heroId) { keep.add(room.stage.portraits[heroId]); });
  Object.keys(room.stage.npcPortraits).forEach(function (name) { keep.add(room.stage.npcPortraits[name]); });
  Array.from(room.assets.keys()).forEach(function (id) {
    if (!keep.has(id)) room.assets.delete(id);
  });
}

function stageTouched() {
  room.stage.updatedAt = now();
  pruneAssets();
  broadcast('stage', stagePublic());
}

function sniffImageMime(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 &&
      buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a) return 'image/png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

function readRaw(req, limit) {
  return new Promise(function (resolve, reject) {
    let size = 0;
    let tooLarge = false;
    const chunks = [];
    req.on('data', function (c) {
      if (tooLarge) return;
      size += c.length;
      if (size > limit) {
        tooLarge = true;
        reject(new HttpError(413, '图片太大：单张不能超过 1.5 MB（上传前会先压缩）。'));
        return;
      }
      chunks.push(c);
    });
    req.on('end', function () {
      if (tooLarge) return;
      if (!chunks.length) {
        reject(new HttpError(400, '没有收到图片。'));
        return;
      }
      resolve(Buffer.concat(chunks));
    });
    req.on('error', function () {
      if (!tooLarge) reject(new HttpError(400, '图片读取失败。'));
    });
  });
}

function roomHeader() {
  return {
    code: room.code,
    revision: room.revision,
    startedAt: room.startedAt,
    updatedAt: room.updatedAt
  };
}

function findHeroInState(state, heroId) {
  if (!state || !Array.isArray(state.heroes)) return null;
  if (heroId === null || heroId === undefined || heroId === '') return null;
  return state.heroes.find(function (h) { return h && String(h.id) === String(heroId); }) || null;
}

function cleanHeroId(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v !== 'string' && typeof v !== 'number') throw new HttpError(400, '英雄编号格式不正确。');
  return String(v);
}

function checkRoomOrThrow(code) {
  if (normCode(code) !== room.code) throw new HttpError(404, '房间不存在，或已经被刷新。请向 GM 要新的链接。');
}

function requirePlayer(token) {
  const t = String(token || '');
  const p = room.players.get(t);
  if (!p) throw new HttpError(403, '玩家身份已失效，请重新加入桌边。');
  return p;
}

function requireGM(token) {
  if (String(token || '') !== room.gmToken) throw new HttpError(403, 'GM 凭证不正确。');
}

function playerTokenFromReq(u, body) {
  return (body && body.token) || u.searchParams.get('token') || '';
}

function sendJson(res, status, data) {
  if (res.headersSent) return;
  const payload = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Length': Buffer.byteLength(payload)
  });
  res.end(payload);
}

function sendError(res, err) {
  const status = err instanceof HttpError ? err.status : (err && err.status) || 500;
  const message = err instanceof HttpError ? err.message : '服务器内部出错了，请稍后重试。';
  if (status >= 500) console.error('[room-server] 内部错误:', err);
  sendJson(res, status, { ok: false, error: message });
}

function readJson(req) {
  return new Promise(function (resolve, reject) {
    let size = 0;
    let tooLarge = false;
    const chunks = [];
    req.on('data', function (c) {
      if (tooLarge) return;
      size += c.length;
      if (size > MAX_BODY) {
        tooLarge = true;
        reject(new HttpError(413, '请求内容过大。'));
        return;
      }
      chunks.push(c);
    });
    req.on('end', function () {
      if (tooLarge) return;
      if (!chunks.length) return resolve({});
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        const data = JSON.parse(text);
        if (!data || typeof data !== 'object' || Array.isArray(data)) {
          return reject(new HttpError(400, '请求格式不正确。'));
        }
        resolve(data);
      } catch (err) {
        reject(new HttpError(400, '请求内容不是有效的 JSON。'));
      }
    });
    req.on('error', function () {
      if (!tooLarge) reject(new HttpError(400, '请求读取失败。'));
    });
  });
}

/* --------------------------------- SSE ----------------------------------- */

function sseHead(res, event, data) {
  res.write('event: ' + event + '\n');
  res.write('data: ' + JSON.stringify(data) + '\n\n');
}

function allStreams() {
  const out = [];
  room.gmStreams.forEach(function (s) { out.push(s); });
  room.players.forEach(function (p) { p.streams.forEach(function (s) { out.push(s); }); });
  return out;
}

function broadcast(event, data) {
  allStreams().forEach(function (res) {
    try { sseHead(res, event, data); } catch (err) { /* closed stream */ }
  });
}

function broadcastPresence() {
  broadcast('presence', presencePayload());
}

function registerPlayerStream(player, res) {
  if (!player.streams) player.streams = new Set();
  player.streams.add(res);
  room.playerStreams.set(res, { token: player.token, stream: res });
}

function unregisterStream(res) {
  const meta = room.playerStreams.get(res);
  if (meta) {
    room.playerStreams.delete(res);
    const p = room.players.get(meta.token);
    if (p) {
      p.streams.delete(res);
      broadcastPresence();
    }
    return;
  }
  if (room.gmStreams.has(res)) {
    room.gmStreams.delete(res);
    broadcastPresence();
  }
}

function refreshPlayerClaims() {
  let changed = false;
  room.players.forEach(function (p) {
    if (p.heroId) {
      const h = findHeroInState(room.state, p.heroId);
      if (!h) {
        p.heroId = null;
        p.heroName = null;
        changed = true;
      } else if (p.heroName !== h.name) {
        p.heroName = h.name;
        changed = true;
      }
    }
  });
  if (changed) broadcastPresence();
}

function handleEvents(req, res, u) {
  const code = normCode(u.searchParams.get('code'));
  if (code !== room.code) {
    sendJson(res, 404, { ok: false, error: '房间不存在，或已经被刷新。' });
    return;
  }
  const token = String(u.searchParams.get('token') || '');
  const isGM = token && token === room.gmToken;
  let player = null;
  if (!isGM) {
    player = room.players.get(token);
    if (!player) {
      sendJson(res, 403, { ok: false, error: '玩家身份已失效，请重新加入桌边。' });
      return;
    }
  }

  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    'Connection': 'keep-alive',
    'X-Accel-Buffering': 'no',
    'X-Content-Type-Options': 'nosniff'
  });
  if (typeof res.flushHeaders === 'function') res.flushHeaders();
  if (req.socket && typeof req.socket.setNoDelay === 'function') req.socket.setNoDelay(true);

  if (isGM) room.gmStreams.add(res);
  else registerPlayerStream(player, res);

  sseHead(res, 'hello', {
    ok: true,
    room: roomHeader(),
    you: isGM ? { gm: true } : { id: player.id, name: player.name, heroId: player.heroId || null, heroName: player.heroName || null }
  });
  sseHead(res, 'state', room.state);
  sseHead(res, 'presence', presencePayload());
  sseHead(res, 'rolls', room.rolls.slice(0, MAX_ROLLS));
  sseHead(res, 'chat', chatHistoryPayload(isGM ? null : player));
  sseHead(res, 'stage', stagePublic());
  if (isGM) {
    sseHead(res, 'requests', { history: true, requests: requestsForGm() });
  } else {
    pushHeroToPlayer(player, true);
    sseHead(res, 'requests', { history: true, requests: ownRequestsFor(player) });
  }

  broadcastPresence();

  req.on('close', function () { unregisterStream(res); });
  res.on('error', function () { unregisterStream(res); });
}

/* ------------------------------- API routes ------------------------------- */

async function handleApi(req, res, u) {
  const pathname = u.pathname;
  const method = req.method || 'GET';

  if (pathname === '/api/room') {
    if (method !== 'GET') throw new HttpError(405, '请求方法不支持。');
    checkRoomOrThrow(u.searchParams.get('code'));
    const token = String(u.searchParams.get('token') || '');
    const isGM = !!token && token === room.gmToken;
    let you = null;
    let player = null;
    if (token && token === room.gmToken) you = { gm: true };
    else if (token) {
      const p = room.players.get(token);
      if (p) {
        player = p;
        you = { id: p.id, name: p.name, heroId: p.heroId || null, heroName: p.heroName || null };
      }
    }
    sendJson(res, 200, {
      ok: true,
      room: roomHeader(),
      state: room.state,
      players: playersPublic(),
      rolls: room.rolls.slice(0, MAX_ROLLS),
      stage: stagePublic(),
      hero: player ? heroPayloadFor(player) : null,
      requests: player ? ownRequestsFor(player) : (isGM ? requestsForGm() : []),
      you: you
    });
    return;
  }

  if (pathname === '/api/join') {
    if (method !== 'POST') throw new HttpError(405, '请求方法不支持。');
    const body = await readJson(req);
    checkRoomOrThrow(body.code);
    const name = normName(body.name);
    if (nameLength(name) < 1) throw new HttpError(400, '请先填写你的昵称。');
    if (nameLength(name) > PLAYER_NAME_MAX) throw new HttpError(400, '昵称最多 ' + PLAYER_NAME_MAX + ' 个字符。');
    if (room.players.size >= MAX_PLAYERS) throw new HttpError(409, '桌边已经坐满了（最多 ' + MAX_PLAYERS + ' 人）。');
    const heroId = cleanHeroId(body.heroId);
    let heroName = null;
    if (heroId !== null) {
      if (!room.state) throw new HttpError(409, 'GM 还没有把战役发到牌桌上，暂时不能认领英雄；可以先以“旁观”加入。');
      const h = findHeroInState(room.state, heroId);
      if (!h) throw new HttpError(400, '这位英雄不在当前的牌桌上。');
      for (const p of room.players.values()) {
        if (p.heroId === heroId) throw new HttpError(409, '这位英雄已经被 ' + p.name + ' 认领了，请换一位，或先旁观。');
      }
      heroName = h.name;
    }
    const token = newToken();
    const player = {
      token: token,
      id: 'p-' + crypto.randomBytes(5).toString('hex'),
      name: name,
      heroId: heroId,
      heroName: heroName,
      streams: new Set(),
      heroSig: '',
      joinedAt: now()
    };
    room.players.set(token, player);
    broadcastPresence();
    console.log('[room] 玩家加入：' + player.name + (heroName ? '（' + heroName + '）' : '（旁观）'));
    sendJson(res, 200, { ok: true, token: token, player: playerPublic(player) });
    return;
  }

  if (pathname === '/api/claim') {
    if (method !== 'POST') throw new HttpError(405, '请求方法不支持。');
    const body = await readJson(req);
    const player = requirePlayer(body.token);
    const heroId = cleanHeroId(body.heroId);
    const previousHeroId = player.heroId || null;
    if (heroId === null) {
      player.heroId = null;
      player.heroName = null;
      if (previousHeroId !== null) cancelPendingForPlayer(player, '玩家不再扮演任何英雄。');
      broadcastPresence();
      pushHeroToPlayer(player, true);
      sendJson(res, 200, { ok: true, player: playerPublic(player) });
      return;
    }
    if (!room.state) throw new HttpError(409, 'GM 还没有把战役发到牌桌上，暂时不能认领英雄。');
    const h = findHeroInState(room.state, heroId);
    if (!h) throw new HttpError(400, '这位英雄不在当前的牌桌上。');
    for (const p of room.players.values()) {
      if (p.token !== player.token && p.heroId === heroId) {
        throw new HttpError(409, '这位英雄已经被 ' + p.name + ' 认领了，请换一位。');
      }
    }
    player.heroId = heroId;
    player.heroName = h.name;
    if (previousHeroId !== heroId) cancelPendingForPlayer(player, '玩家更换了认领的英雄。');
    broadcastPresence();
    pushHeroToPlayer(player, true);
    sendJson(res, 200, { ok: true, player: playerPublic(player) });
    return;
  }

  if (pathname === '/api/leave') {
    if (method !== 'POST') throw new HttpError(405, '请求方法不支持。');
    const body = await readJson(req);
    const player = requirePlayer(body.token);
    endPlayer(player, true);
    sendJson(res, 200, { ok: true });
    return;
  }

  if (pathname === '/api/chat') {
    if (method === 'GET') {
      checkRoomOrThrow(u.searchParams.get('code'));
      const token = String(u.searchParams.get('token') || '');
      let viewer = null;
      if (token !== room.gmToken) viewer = requirePlayer(token);
      sendJson(res, 200, { ok: true, messages: chatMessagesFor(viewer) });
      return;
    }
    if (method === 'POST') {
      const body = await readJson(req);
      const queryToken = String(u.searchParams.get('token') || '');
      const isGM = !!queryToken && queryToken === room.gmToken;
      let player = null;
      if (!isGM) player = requirePlayer(body.token);
      let kind = String(body.kind || '').trim().toLowerCase();
      if (!kind) kind = isGM ? 'gm' : (player.heroId ? 'ic' : 'ooc');
      if (CHAT_KINDS.indexOf(kind) === -1) throw new HttpError(400, '发言类型不正确。');
      if (isGM && (kind === 'ic' || kind === 'ooc')) throw new HttpError(403, 'GM 不能以玩家身份发言。');
      if (!isGM && kind !== 'ic' && kind !== 'ooc' && kind !== 'whisper') {
        throw new HttpError(403, '只有 GM 才能发出这种消息。');
      }
      const text = cleanChatText(body.text);
      if (!text) throw new HttpError(400, '发言内容不能为空。');
      if (chatTextLength(text) > CHAT_TEXT_MAX) {
        throw new HttpError(400, '单条发言不能超过 ' + CHAT_TEXT_MAX + ' 个字。');
      }
      const msg = { kind: kind, text: text, playerId: 'gm', playerName: 'GM', name: 'GM' };
      if (kind === 'ic') {
        if (!player.heroId || !player.heroName) throw new HttpError(409, '先认领一位英雄，才能以角色身份发言。');
        msg.playerId = player.id;
        msg.playerName = player.name;
        msg.heroId = player.heroId;
        msg.heroName = player.heroName;
        msg.name = player.heroName;
      } else if (kind === 'ooc') {
        msg.playerId = player.id;
        msg.playerName = player.name;
        msg.name = player.name;
        msg.heroId = player.heroId || null;
        msg.heroName = player.heroName || null;
      } else if (kind === 'npc') {
        const npcName = normName(body.name);
        if (!npcName) throw new HttpError(400, '请填写 NPC 的名字。');
        if (nameLength(npcName) > CHAT_NPC_NAME_MAX) {
          throw new HttpError(400, 'NPC 名字不能超过 ' + CHAT_NPC_NAME_MAX + ' 个字。');
        }
        msg.name = npcName;
      } else if (kind === 'system') {
        msg.name = '系统';
      } else if (kind === 'whisper') {
        msg.kind = 'whisper';
        if (isGM) {
          const target = findPlayerById(String(body.to == null ? '' : body.to));
          if (!target) throw new HttpError(400, '请选择一位在线的玩家。');
          msg.playerId = 'gm';
          msg.playerName = 'GM';
          msg.name = 'GM';
          msg.toPlayerId = target.id;
          msg.toPlayerName = target.name;
          msg.toHeroId = target.heroId || null;
          msg.toHeroName = target.heroName || null;
        } else {
          msg.playerId = player.id;
          msg.playerName = player.name;
          msg.name = player.heroName || player.name;
          msg.heroId = player.heroId || null;
          msg.heroName = player.heroName || null;
          msg.toPlayerId = 'gm';
          msg.toPlayerName = 'GM';
        }
      }
      const message = pushChatMessage(msg);
      if (kind === 'npc' && room.stage.activeNpc !== msg.name) {
        room.stage.activeNpc = msg.name;
        room.stage.updatedAt = now();
        broadcast('stage', stagePublic());
      }
      sendJson(res, 200, { ok: true, message: message });
      return;
    }
    if (method === 'DELETE') {
      requireGM(u.searchParams.get('token'));
      room.chat = [];
      broadcast('chat-clear', {});
      sendJson(res, 200, { ok: true });
      return;
    }
    throw new HttpError(405, '请求方法不支持。');
  }

  const chatDelete = /^\/api\/chat\/([A-Za-z0-9_-]{1,80})$/.exec(pathname);
  if (chatDelete) {
    if (method !== 'DELETE') throw new HttpError(405, '请求方法不支持。');
    requireGM(u.searchParams.get('token'));
    const id = chatDelete[1];
    const target = room.chat.find(function (m) { return m.id === id; });
    if (!target) throw new HttpError(404, '这条消息已经不在了。');
    room.chat = room.chat.filter(function (m) { return m.id !== id; });
    if (target.kind === 'whisper') sendChatToWhisperAudience(target, 'chat-remove', { id: id });
    else broadcast('chat-remove', { id: id });
    sendJson(res, 200, { ok: true, id: id });
    return;
  }

  if (pathname === '/api/request') {
    if (method !== 'POST') throw new HttpError(405, '请求方法不支持。');
    const body = await readJson(req);
    const player = requirePlayer(body.token);
    if (!player.heroId) throw new HttpError(409, '先认领一位英雄，才能申请调整资源。');
    const hero = findHeroInState(room.state, player.heroId);
    if (!hero) throw new HttpError(409, '你的英雄已经不在牌桌上了，请重新认领。');
    const field = String(body.field || '').trim().toLowerCase();
    if (REQUEST_FIELDS.indexOf(field) === -1) throw new HttpError(400, '只能申请调整 HP、MP、IP 或 FP。');
    const delta = Number(body.delta);
    if (!Number.isFinite(delta) || !Number.isInteger(delta)) throw new HttpError(400, '变化量必须是整数。');
    if (delta === 0) throw new HttpError(400, '变化量不能是 0。');
    if (Math.abs(delta) > REQUEST_DELTA_MAX) throw new HttpError(400, '一次最多调整 ' + REQUEST_DELTA_MAX + ' 点。');
    const rawNote = body.note == null ? '' : String(body.note);
    if (cleanRequestNote(rawNote).length > REQUEST_NOTE_MAX) {
      throw new HttpError(400, '备注最多 ' + REQUEST_NOTE_MAX + ' 个字。');
    }
    const note = cleanRequestNote(rawNote);
    const pendingOwn = room.requests.filter(function (r) {
      return r.status === 'pending' && r.playerId === player.id;
    }).length;
    if (pendingOwn >= REQUEST_PENDING_PER_PLAYER) {
      throw new HttpError(409, '你已经提交了 ' + REQUEST_PENDING_PER_PLAYER + ' 条申请，请先等 GM 处理或撤回一条。');
    }
    const pendingAll = room.requests.filter(function (r) { return r.status === 'pending'; }).length;
    if (pendingAll >= REQUEST_PENDING_ROOM) {
      throw new HttpError(409, 'GM 的待处理申请已经排满了，请稍后再试。');
    }
    const before = requestBeforeValue(player, field);
    const reqItem = {
      id: 'req-' + Date.now().toString(36) + '-' + crypto.randomBytes(4).toString('hex'),
      at: now(),
      playerId: player.id,
      playerName: player.name,
      heroId: String(player.heroId),
      heroName: player.heroName || hero.name || '',
      field: field,
      delta: delta,
      note: note,
      before: before,
      after: before + delta,
      status: 'pending',
      resolvedAt: 0,
      resolvedBy: '',
      resolveNote: ''
    };
    room.requests.unshift(reqItem);
    trimRequests();
    pushRequestUpdate(reqItem);
    sendJson(res, 200, { ok: true, request: requestPublic(reqItem) });
    return;
  }

  if (pathname === '/api/request/cancel') {
    if (method !== 'POST') throw new HttpError(405, '请求方法不支持。');
    const body = await readJson(req);
    const player = requirePlayer(body.token);
    const id = String(body.id || '');
    const reqItem = room.requests.find(function (r) {
      return r.id === id && r.playerId === player.id;
    });
    if (!reqItem) throw new HttpError(404, '没有找到这条申请。');
    if (reqItem.status !== 'pending') throw new HttpError(409, '这条申请已经处理过了。');
    reqItem.status = 'cancelled';
    reqItem.resolvedAt = now();
    reqItem.resolvedBy = 'player';
    reqItem.resolveNote = '玩家撤回了申请。';
    pushRequestUpdate(reqItem);
    sendJson(res, 200, { ok: true, request: requestPublic(reqItem) });
    return;
  }

  if (pathname === '/api/roll') {
    if (method !== 'POST') throw new HttpError(405, '请求方法不支持。');
    const body = await readJson(req);
    const player = requirePlayer(body.token);
    if (!room.state) throw new HttpError(409, '牌桌还没有发下来，暂时不能掷骰。');
    const hero = findHeroInState(room.state, body.heroId);
    if (!hero) throw new HttpError(400, '没有找到要掷骰的英雄。');
    const attrA = String(body.attrA || '');
    const attrB = String(body.attrB || '');
    if (!ATTRS[attrA] || !ATTRS[attrB]) throw new HttpError(400, '请选择两项属性。');
    const attrs = hero.attrs || {};
    const sideA = Number(attrs[attrA]);
    const sideB = Number(attrs[attrB]);
    if (![4, 6, 8, 10, 12].includes(sideA) || ![4, 6, 8, 10, 12].includes(sideB)) {
      throw new HttpError(400, '这个英雄的属性骰数据不完整，无法掷骰。');
    }
    const free = body.free === true;
    const mod = toInt(body.mod, 0);
    const dl = free ? null : toInt(body.dl, 10);
    if (!Number.isFinite(mod)) throw new HttpError(400, '修正值必须是数字。');
    if (!free && !Number.isFinite(dl)) throw new HttpError(400, '难度 DL 必须是数字。');
    if (mod < -20 || mod > 30) throw new HttpError(400, '修正值需要在 -20 到 30 之间。');
    if (!free && (dl < 1 || dl > 40)) throw new HttpError(400, '难度 DL 需要在 1 到 40 之间。');
    const a = crypto.randomInt(1, sideA + 1);
    const b = crypto.randomInt(1, sideB + 1);
    const total = a + b + mod;
    const crit = a === b && a >= 6;
    const fumble = a === 1 && b === 1;
    const success = crit ? true : (fumble ? false : (free ? null : total >= dl));
    const outcome = crit ? '大成功' : (fumble ? '大失败' : (free ? '自由检定' : (success ? '成功' : '失败')));
    const tone = crit ? 'crit' : (fumble ? 'fumble' : (free ? 'info' : (success ? 'success' : 'fail')));
    const result = free
      ? '自由检定 · 总计 ' + total + (crit ? ' · 大成功' : (fumble ? ' · 大失败' : ''))
      : total + ' 对 DL ' + dl + ' · ' + outcome;
    const modText = mod >= 0 ? '+' + mod : String(mod);
    const roll = {
      id: 'roll-' + Date.now().toString(36) + '-' + crypto.randomBytes(3).toString('hex'),
      time: now(),
      type: 'check',
      title: hero.name + ' · ' + ATTRS[attrA].label + ' + ' + ATTRS[attrB].label,
      result: result,
      tone: tone,
      free: free,
      dl: dl,
      detail: ATTRS[attrA].code + ' d' + sideA + '(' + a + ') + ' + ATTRS[attrB].code + ' d' + sideB + '(' + b + ') ' + modText,
      actor: { id: player.id, name: player.name },
      heroId: hero.id
    };
    room.rolls.unshift(roll);
    if (room.rolls.length > MAX_ROLLS) room.rolls.length = MAX_ROLLS;
    broadcast('roll', roll);
    pushChatMessage({
      kind: 'roll',
      name: '公开检定',
      text: roll.title + ' — ' + roll.result,
      playerId: player.id,
      playerName: player.name,
      heroId: player.heroId || null,
      heroName: player.heroName || null,
      roll: roll
    });
    sendJson(res, 200, { ok: true, roll: roll });
    return;
  }

  /* ------------------------------- stage --------------------------------- */

  const assetGet = /^\/api\/asset\/([A-Za-z0-9_-]{1,80})$/.exec(pathname);
  if (assetGet) {
    if (method !== 'GET' && method !== 'HEAD') throw new HttpError(405, '请求方法不支持。');
    checkRoomOrThrow(u.searchParams.get('code'));
    const asset = room.assets.get(assetGet[1]);
    if (!asset) throw new HttpError(404, '这张图片已经不在舞台上了。');
    res.writeHead(200, {
      'Content-Type': asset.mime,
      'Cache-Control': 'private, max-age=600',
      'Content-Length': asset.size,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer'
    });
    if (method === 'HEAD') { res.end(); return; }
    res.end(asset.data);
    return;
  }

  if (pathname === '/api/asset') {
    if (method !== 'POST') throw new HttpError(405, '请求方法不支持。');
    checkRoomOrThrow(u.searchParams.get('code'));
    const token = String(u.searchParams.get('token') || '');
    const isGM = !!token && token === room.gmToken;
    let player = null;
    if (!isGM) player = requirePlayer(token);
    const kind = String(u.searchParams.get('kind') || '').trim().toLowerCase();
    if (STAGE_KINDS.indexOf(kind) === -1) throw new HttpError(400, '图片用途不正确。');
    if (!isGM && kind !== 'portrait') throw new HttpError(403, '只有 GM 才能布置舞台。');
    let heroId = null;
    let npcName = null;
    if (kind === 'portrait') {
      if (isGM) {
        heroId = cleanHeroId(u.searchParams.get('heroId'));
        if (!heroId) throw new HttpError(400, '请先选择要换立绘的英雄。');
        if (!findHeroInState(room.state, heroId)) throw new HttpError(400, '没有找到这位英雄。');
      } else {
        if (!player.heroId) throw new HttpError(409, '先认领一位英雄，才能上传立绘。');
        const asked = u.searchParams.get('heroId');
        if (asked && String(asked) !== String(player.heroId)) {
          throw new HttpError(403, '只能为自己认领的英雄上传立绘。');
        }
        heroId = player.heroId;
      }
    } else if (kind === 'npc') {
      npcName = normName(u.searchParams.get('name') || u.searchParams.get('npcName'));
      if (!npcName) throw new HttpError(400, '请先填写 NPC 的名字。');
      if (nameLength(npcName) > CHAT_NPC_NAME_MAX) {
        throw new HttpError(400, 'NPC 名字不能超过 ' + CHAT_NPC_NAME_MAX + ' 个字。');
      }
    }
    let cgTitle = '';
    let cgCaption = '';
    if (kind === 'cg') {
      cgTitle = normName(u.searchParams.get('title'));
      cgCaption = cleanChatText(u.searchParams.get('caption'));
      if (nameLength(cgTitle) > STAGE_CG_TITLE_MAX) {
        throw new HttpError(400, 'CG 标题最多 ' + STAGE_CG_TITLE_MAX + ' 个字。');
      }
      if (chatTextLength(cgCaption) > STAGE_CG_CAPTION_MAX) {
        throw new HttpError(400, 'CG 说明最多 ' + STAGE_CG_CAPTION_MAX + ' 个字。');
      }
    }
    const buf = await readRaw(req, STAGE_BODY_MAX);
    if (buf.length > STAGE_IMAGE_MAX) throw new HttpError(413, '图片太大：单张不能超过 1.5 MB。');
    const mime = sniffImageMime(buf);
    if (!mime) throw new HttpError(400, '只支持 PNG、JPEG 或 WebP 图片。');

    let replacedId = null;
    if (kind === 'background') replacedId = room.stage.background;
    else if (kind === 'cg') replacedId = room.stage.cg ? room.stage.cg.assetId : null;
    else if (kind === 'npc') replacedId = room.stage.npcPortraits[npcName] || null;
    else if (kind === 'portrait') replacedId = room.stage.portraits[heroId] || null;
    let total = 0;
    room.assets.forEach(function (a, id) { if (id !== replacedId) total += a.size; });
    if (total + buf.length > STAGE_TOTAL_MAX) {
      throw new HttpError(413, '酒馆的图片空间已满（最多 24 MB）。请先移除不用的立绘或清空场景。');
    }

    const id = 'asset-' + Date.now().toString(36) + '-' + crypto.randomBytes(5).toString('hex');
    room.assets.set(id, {
      id: id,
      mime: mime,
      size: buf.length,
      data: buf,
      kind: kind,
      heroId: heroId,
      npcName: npcName,
      title: cgTitle,
      caption: cgCaption,
      createdAt: now()
    });
    if (kind === 'background') room.stage.background = id;
    else if (kind === 'cg') room.stage.cg = { assetId: id, title: cgTitle, caption: cgCaption };
    else if (kind === 'npc') room.stage.npcPortraits[npcName] = id;
    else if (kind === 'portrait') room.stage.portraits[heroId] = id;
    stageTouched();
    sendJson(res, 200, {
      ok: true,
      asset: { id: id, kind: kind, mime: mime, size: buf.length, url: assetUrl(id) },
      stage: stagePublic()
    });
    return;
  }

  if (pathname === '/api/gm/stage') {
    if (method !== 'POST') throw new HttpError(405, '请求方法不支持。');
    requireGM(u.searchParams.get('token'));
    const body = await readJson(req);
    let touched = false;
    if (Object.prototype.hasOwnProperty.call(body, 'activeNpc')) {
      const raw = body.activeNpc;
      if (raw === null || raw === undefined || raw === '') {
        room.stage.activeNpc = null;
        touched = true;
      } else {
        const name = normName(raw);
        if (!name) throw new HttpError(400, 'NPC 名字不能为空。');
        if (nameLength(name) > CHAT_NPC_NAME_MAX) {
          throw new HttpError(400, 'NPC 名字不能超过 ' + CHAT_NPC_NAME_MAX + ' 个字。');
        }
        room.stage.activeNpc = name;
        touched = true;
      }
    }
    if (body.removeHeroPortrait !== undefined && body.removeHeroPortrait !== null) {
      const rid = String(body.removeHeroPortrait);
      if (Object.prototype.hasOwnProperty.call(room.stage.portraits, rid)) {
        delete room.stage.portraits[rid];
        touched = true;
      }
    }
    if (body.removeNpcPortrait !== undefined && body.removeNpcPortrait !== null) {
      const name = normName(body.removeNpcPortrait);
      if (Object.prototype.hasOwnProperty.call(room.stage.npcPortraits, name)) {
        delete room.stage.npcPortraits[name];
        if (room.stage.activeNpc === name) room.stage.activeNpc = null;
        touched = true;
      }
    }
    if (body.removeBackground === true && room.stage.background) {
      room.stage.background = null;
      touched = true;
    }
    if (body.removeCg === true && room.stage.cg) {
      room.stage.cg = null;
      touched = true;
    }
    if (body.clear === 'scene' || body.clear === 'all') {
      room.stage.background = null;
      room.stage.cg = null;
      room.stage.activeNpc = null;
      touched = true;
      if (body.clear === 'all') {
        room.stage.portraits = Object.create(null);
        room.stage.npcPortraits = Object.create(null);
      }
    }
    if (!touched) throw new HttpError(400, '没有要修改的舞台设置。');
    stageTouched();
    sendJson(res, 200, { ok: true, stage: stagePublic() });
    return;
  }

  /* ------------------------------ GM routes ------------------------------ */

  if (pathname === '/api/gm/request') {
    if (method !== 'POST') throw new HttpError(405, '请求方法不支持。');
    requireGM(u.searchParams.get('token'));
    const body = await readJson(req);
    const id = String(body.id || '');
    const action = String(body.action || '').trim().toLowerCase();
    if (action !== 'approve' && action !== 'reject') {
      throw new HttpError(400, '请选择批准或拒绝这条申请。');
    }
    const reqItem = room.requests.find(function (r) { return r.id === id; });
    if (!reqItem) throw new HttpError(404, '没有找到这条申请。');
    if (reqItem.status !== 'pending') throw new HttpError(409, '这条申请已经处理过了。');
    if (action === 'approve') {
      const hero = findHeroInState(room.state, reqItem.heroId);
      const player = findPlayerById(reqItem.playerId);
      if (!hero) throw new HttpError(409, '这位英雄已经不在牌桌上了，无法批准。');
      if (!player || String(player.heroId || '') !== String(reqItem.heroId)) {
        throw new HttpError(409, '这位玩家已经不再扮演这位英雄了，无法批准。');
      }
    }
    reqItem.status = action === 'approve' ? 'approved' : 'rejected';
    reqItem.resolvedAt = now();
    reqItem.resolvedBy = 'gm';
    reqItem.resolveNote = cleanRequestNote(
      body.note || (action === 'approve' ? 'GM 已确认。' : 'GM 没有同意这次调整。')
    ).slice(0, REQUEST_NOTE_MAX);
    pushRequestUpdate(reqItem);
    sendJson(res, 200, { ok: true, request: requestPublic(reqItem) });
    return;
  }

  if (pathname === '/api/gm/state') {
    if (method !== 'POST') throw new HttpError(405, '请求方法不支持。');
    requireGM(u.searchParams.get('token'));
    const body = await readJson(req);
    const state = body.state;
    if (state !== null && (typeof state !== 'object' || Array.isArray(state))) {
      throw new HttpError(400, '共享状态格式不正确。');
    }
    if (state !== null) {
      if (!Array.isArray(state.heroes)) throw new HttpError(400, '共享状态缺少英雄列表。');
    }
    const rawSheets = body.heroSheets;
    if (rawSheets !== undefined && rawSheets !== null &&
        (typeof rawSheets !== 'object' || Array.isArray(rawSheets))) {
      throw new HttpError(400, '英雄角色卡格式不正确。');
    }
    room.state = state;
    room.revision += 1;
    room.updatedAt = now();
    if (rawSheets && typeof rawSheets === 'object') {
      room.heroSheets = cleanHeroSheets(rawSheets, state);
    } else {
      const keptSheets = Object.create(null);
      Object.keys(room.heroSheets).forEach(function (heroId) {
        if (findHeroInState(state, heroId)) keptSheets[heroId] = room.heroSheets[heroId];
      });
      room.heroSheets = keptSheets;
    }
    refreshPlayerClaims();
    cancelStaleRequests();
    room.players.forEach(function (p) { pushHeroToPlayer(p, false); });
    let stageChanged = false;
    Object.keys(room.stage.portraits).forEach(function (heroId) {
      if (!findHeroInState(state, heroId)) {
        delete room.stage.portraits[heroId];
        stageChanged = true;
      }
    });
    if (stageChanged) {
      room.stage.updatedAt = now();
      pruneAssets();
    }
    broadcast('state', room.state);
    if (stageChanged) broadcast('stage', stagePublic());
    sendJson(res, 200, { ok: true, revision: room.revision, updatedAt: room.updatedAt });
    return;
  }

  if (pathname === '/api/gm/info') {
    if (method !== 'GET') throw new HttpError(405, '请求方法不支持。');
    requireGM(u.searchParams.get('token'));
    const invites = buildInvites();
    const players = playersPublic();
    sendJson(res, 200, {
      ok: true,
      code: room.code,
      revision: room.revision,
      updatedAt: room.updatedAt,
      startedAt: room.startedAt,
      playersOnline: players.filter(function (p) { return p.online; }).length,
      players: players,
      gmOnline: room.gmStreams.size > 0,
      invites: invites,
      tunnel: tunnelPayload(),
      requests: requestsForGm()
    });
    return;
  }

  if (pathname === '/api/gm/kick') {
    if (method !== 'POST') throw new HttpError(405, '请求方法不支持。');
    requireGM(u.searchParams.get('token'));
    const body = await readJson(req);
    const pid = String(body.playerId || '');
    if (!pid) throw new HttpError(400, '缺少玩家编号。');
    let target = null;
    for (const p of room.players.values()) {
      if (p.id === pid) { target = p; break; }
    }
    if (!target) throw new HttpError(404, '没有找到这位玩家。');
    endPlayer(target, true);
    sendJson(res, 200, { ok: true });
    return;
  }

  throw new HttpError(404, '接口不存在。');
}

function toInt(v, fallback) {
  if (v === null || v === undefined || v === '') return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n) : NaN;
}

function endPlayer(player, notify) {
  room.players.delete(player.token);
  cancelPendingForPlayer(player, '玩家已经离开桌边。');
  const streams = Array.from(player.streams || []);
  streams.forEach(function (res) {
    try {
      if (notify) sseHead(res, 'removed', {});
    } catch (err) { /* ignore */ }
    room.playerStreams.delete(res);
    try { res.end(); } catch (err) { /* ignore */ }
  });
  player.streams = new Set();
  broadcastPresence();
}

/* ------------------------------- static ---------------------------------- */

const STATIC_FILES = {
  '/': { file: 'index.html', type: 'text/html; charset=utf-8' },
  '/index.html': { file: 'index.html', type: 'text/html; charset=utf-8' },
  '/styles.css': { file: 'styles.css', type: 'text/css; charset=utf-8' },
  '/room-gm.css': { file: 'room-gm.css', type: 'text/css; charset=utf-8' },
  '/room.css': { file: 'room.css', type: 'text/css; charset=utf-8' },
  '/tavern.css': { file: 'tavern.css', type: 'text/css; charset=utf-8' },
  '/app.js': { file: 'app.js', type: 'text/javascript; charset=utf-8' },
  '/core.js': { file: 'core.js', type: 'text/javascript; charset=utf-8' },
  '/data.js': { file: 'data.js', type: 'text/javascript; charset=utf-8' },
  '/room-gm.js': { file: 'room-gm.js', type: 'text/javascript; charset=utf-8' },
  '/table.js': { file: 'table.js', type: 'text/javascript; charset=utf-8' },
  // 玩家页地址是 /p/<code>（没有尾斜杠），所以 table.html 里的相对链接会解析到 /p/ 下。
  '/p/room.css': { file: 'room.css', type: 'text/css; charset=utf-8' },
  '/p/tavern.css': { file: 'tavern.css', type: 'text/css; charset=utf-8' },
  '/p/table.js': { file: 'table.js', type: 'text/javascript; charset=utf-8' }
};

function sendFile(res, file, type) {
  const full = path.join(APP_DIR, file);
  fs.readFile(full, function (err, data) {
    if (err) {
      const msg = Buffer.from('找不到文件：' + file + '\n', 'utf8');
      res.writeHead(404, {
        'Content-Type': 'text/plain; charset=utf-8',
        'Content-Length': msg.length,
        'X-Content-Type-Options': 'nosniff'
      });
      res.end(msg);
      return;
    }
    res.writeHead(200, {
      'Content-Type': type,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Content-Length': data.length
    });
    res.end(data);
  });
}

function handleStatic(req, res, u) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Method Not Allowed');
    return;
  }
  const m = /^\/p\/([A-Za-z0-9]{4,16})\/?$/.exec(u.pathname);
  if (m) {
    // 统一到不带尾斜杠的地址，保证 table.html 中 room.css / table.js 的相对链接可用。
    if (u.pathname.endsWith('/')) {
      res.writeHead(302, { Location: '/p/' + m[1] });
      res.end();
      return;
    }
    sendFile(res, 'table.html', 'text/html; charset=utf-8');
    return;
  }
  if (u.pathname === '/favicon.ico') {
    res.writeHead(204);
    res.end();
    return;
  }
  const entry = STATIC_FILES[u.pathname];
  if (!entry) {
    const msg = Buffer.from('404 · 这里没有你要找的页面。\n', 'utf8');
    res.writeHead(404, {
      'Content-Type': 'text/plain; charset=utf-8',
      'Content-Length': msg.length,
      'X-Content-Type-Options': 'nosniff'
    });
    res.end(msg);
    return;
  }
  sendFile(res, entry.file, entry.type);
}

/* --------------------------- invite URLs / LAN --------------------------- */

function privateRank(ip) {
  if (ip.startsWith('192.168.')) return 0;
  if (ip.startsWith('10.')) return 1;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(ip)) return 2;
  return 3;
}

function lanAddresses() {
  const out = [];
  const ifaces = os.networkInterfaces();
  Object.keys(ifaces).forEach(function (name) {
    (ifaces[name] || []).forEach(function (a) {
      const fam = a.family === 'IPv4' || a.family === 4;
      if (!fam || a.internal) return;
      if (a.address.startsWith('169.254.')) return;
      out.push({ address: a.address, name: name });
    });
  });
  out.sort(function (a, b) { return privateRank(a.address) - privateRank(b.address); });
  const seen = new Set();
  return out.filter(function (a) {
    if (seen.has(a.address)) return false;
    seen.add(a.address);
    return true;
  });
}

function buildInvites() {
  const portSuffix = actualPort === 80 ? '' : ':' + actualPort;
  const basePath = '/p/' + room.code;
  const local = 'http://localhost' + portSuffix + basePath;
  const lan = lanAddresses().map(function (a) { return 'http://' + a.address + portSuffix + basePath; });
  const pub = room.tunnel.state === 'ready' && publicBase ? publicBase + basePath : null;
  return { local: local, lan: lan, public: pub };
}

/* -------------------------------- tunnel --------------------------------- */

const TUNNEL_URL_RE = /https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/i;
let tunnelChild = null;
let tunnelRetryTimer = null;
let tunnelShuttingDown = false;
let tunnelAttempts = 0;

function tunnelPayload() {
  return {
    requested: !!room.tunnel.requested,
    state: room.tunnel.state,
    url: room.tunnel.url || null,
    message: room.tunnel.message || ''
  };
}

function gmInfoPayload() {
  return { invites: buildInvites(), tunnel: tunnelPayload() };
}

function broadcastGmInfo() {
  const payload = gmInfoPayload();
  room.gmStreams.forEach(function (res) {
    try { sseHead(res, 'info', payload); } catch (err) { /* closed stream */ }
  });
}

function setTunnelState(state, message, url) {
  room.tunnel.state = state;
  room.tunnel.message = message || '';
  room.tunnel.url = url || null;
  if (message) console.log('[tunnel] ' + message);
  broadcastGmInfo();
}

function whichSync(name) {
  try {
    const finder = process.platform === 'win32' ? 'where' : 'which';
    const r = spawnSync(finder, [name], { encoding: 'utf8', timeout: 8000, windowsHide: true });
    if (r.status !== 0 || !r.stdout) return null;
    const lines = String(r.stdout).split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean);
    for (const line of lines) if (fs.existsSync(line)) return line;
  } catch (err) { /* ignore */ }
  return null;
}

function cloudflaredFileName() {
  return process.platform === 'win32' ? 'cloudflared.exe' : 'cloudflared';
}

function cloudflaredCachePath() {
  const name = cloudflaredFileName();
  if (process.platform === 'win32' && process.env.LOCALAPPDATA) return path.join(process.env.LOCALAPPDATA, 'FuAdventureToolbox', name);
  return path.join(os.homedir(), '.fu-adventure-toolbox', name);
}

function findCloudflaredBinary() {
  if (cloudflaredOverride) {
    if (fs.existsSync(cloudflaredOverride)) return cloudflaredOverride;
    throw new Error('--cloudflared 指定的文件不存在：' + cloudflaredOverride);
  }
  const name = cloudflaredFileName();
  const candidates = [
    path.join(APP_DIR, 'tools', name),
    path.join(path.dirname(process.execPath), name),
    cloudflaredCachePath()
  ];
  for (const c of candidates) if (fs.existsSync(c)) return c;
  return whichSync('cloudflared');
}

function cloudflaredRuns(file) {
  try {
    const r = spawnSync(file, ['--version'], { encoding: 'utf8', timeout: 15000, windowsHide: true });
    return r.status === 0 && /cloudflared version/i.test(String(r.stdout || '') + String(r.stderr || ''));
  } catch (err) { return false; }
}

async function fetchDownload(url, headers, timeoutMs) {
  const res = await fetch(url, {
    headers: Object.assign({ 'User-Agent': 'fu-adventure-toolbox' }, headers || {}),
    redirect: 'follow',
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return Buffer.from(await res.arrayBuffer());
}

async function downloadCloudflared(dest) {
  if (cloudflaredRuns(dest)) return dest;
  if (process.platform !== 'win32' || process.arch !== 'x64') {
    throw new Error('未找到 cloudflared。请安装 cloudflared 到 PATH，或用 --cloudflared <路径> 指定。');
  }
  if (typeof fetch !== 'function') throw new Error('自动下载需要 Node.js 18 或更高版本。');
  const assetName = 'cloudflared-windows-amd64.exe';
  const dir = path.dirname(dest);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = path.join(dir, 'cloudflared-download.exe');
  try { fs.unlinkSync(tmp); } catch (err) { /* absent */ }
  let lastError = null;
  console.log('[tunnel] 首次使用：正在下载 cloudflared（约 55 MB）…');
  try {
    const buf = await fetchDownload(
      'https://github.com/cloudflare/cloudflared/releases/latest/download/' + assetName,
      null,
      20000
    );
    fs.writeFileSync(tmp, buf);
  } catch (err) {
    lastError = err;
    console.log('[tunnel] 直连下载失败，尝试 GitHub API…');
    try {
      const metaBuf = await fetchDownload(
        'https://api.github.com/repos/cloudflare/cloudflared/releases/latest',
        { 'Accept': 'application/vnd.github+json' },
        25000
      );
      const meta = JSON.parse(metaBuf.toString('utf8'));
      const asset = (meta.assets || []).filter(function (a) { return a && a.name === assetName; })[0];
      if (!asset || !asset.url) throw new Error('找不到 ' + assetName + ' 资源');
      const buf2 = await fetchDownload(asset.url, { 'Accept': 'application/octet-stream' }, 180000);
      fs.writeFileSync(tmp, buf2);
      lastError = null;
    } catch (err2) {
      lastError = err2;
    }
  }
  try {
    if (lastError) throw lastError;
    if (!fs.existsSync(tmp) || fs.statSync(tmp).size < 10 * 1024 * 1024) throw new Error('下载文件大小异常');
    if (!cloudflaredRuns(tmp)) throw new Error('下载文件未通过 cloudflared --version 校验');
    try { if (fs.existsSync(dest)) fs.unlinkSync(dest); } catch (err) { /* ignore */ }
    fs.renameSync(tmp, dest);
    return dest;
  } finally {
    try { fs.unlinkSync(tmp); } catch (err) { /* ignore */ }
  }
}

async function ensureCloudflared() {
  const existing = findCloudflaredBinary();
  if (existing) return existing;
  const dest = cloudflaredCachePath();
  setTunnelState('starting', '首次开公网团：正在下载 cloudflared（约 55 MB，可能需要半分钟）…', null);
  try {
    await downloadCloudflared(dest);
  } catch (err) {
    throw new Error('无法准备 cloudflared：' + (err && err.message ? err.message : '未知错误') +
      '。也可以手动安装 cloudflared，或用 --cloudflared <路径> 指定。');
  }
  if (!cloudflaredRuns(dest)) throw new Error('cloudflared 安装校验失败。');
  setTunnelState('starting', 'cloudflared 已就绪，开始建立公网隧道…', null);
  return dest;
}

function startTunnel() {
  if (!tunnelWanted) return;
  tunnelAttempts = 0;
  ensureCloudflared().then(function (bin) {
    runTunnelAttempt(bin);
  }).catch(function (err) {
    setTunnelState('failed', (err && err.message ? err.message : '无法准备 cloudflared') + ' 局域网链接仍可用。', null);
  });
}

function runTunnelAttempt(bin) {
  if (tunnelShuttingDown) return;
  tunnelAttempts += 1;
  if (tunnelAttempts === 1) setTunnelState('starting', '正在建立公网隧道（通常 10–70 秒，首次偶尔更久）…', null);
  else setTunnelState('starting', '正在重试公网隧道（第 ' + tunnelAttempts + '/4 次）…', null);
  const child = spawn(bin, [
    'tunnel', '--url', 'http://127.0.0.1:' + actualPort,
    '--no-autoupdate', '--edge-ip-version', tunnelEdgeIp, '--protocol', tunnelProtocol
  ], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  tunnelChild = child;
  let settled = false;
  let ready = false;
  let discoveryTimer = null;
  let verifyTimer = null;
  let logTail = '';
  let urlStarted = false;
  function cleanup() {
    if (discoveryTimer) { clearTimeout(discoveryTimer); discoveryTimer = null; }
    if (verifyTimer) { clearTimeout(verifyTimer); verifyTimer = null; }
    if (tunnelChild === child) tunnelChild = null;
    try { child.kill(); } catch (err) { /* ignore */ }
  }
  function failAttempt(reason) {
    if (settled) return;
    settled = true;
    cleanup();
    if (tunnelAttempts >= 4) {
      setTunnelState('failed', '公网隧道建立失败：' + reason +
        '。局域网链接仍可用；需要公网时请重新开团，或手动建立隧道后用 --public-url 启动。', null);
      return;
    }
    const waitMs = tunnelAttempts === 1 ? 30000 : 60000;
    setTunnelState('starting', '公网隧道暂时没通（' + reason + '），' + Math.round(waitMs / 1000) +
      ' 秒后自动重试（第 ' + (tunnelAttempts + 1) + '/4 次）…', null);
    tunnelRetryTimer = setTimeout(function () { tunnelRetryTimer = null; runTunnelAttempt(bin); }, waitMs);
  }
  function markReady(url) {
    settled = true;
    ready = true;
    if (discoveryTimer) { clearTimeout(discoveryTimer); discoveryTimer = null; }
    if (verifyTimer) { clearTimeout(verifyTimer); verifyTimer = null; }
    publicBase = url;
    setTunnelState('ready', '公网隧道已就绪。', url);
    console.log('[tunnel] 公网邀请链接：' + url + '/p/' + room.code);
  }
  function verify(url) {
    const deadline = Date.now() + 120000;
    (async function poll() {
      while (!settled && Date.now() < deadline) {
        try {
          const res = await fetch(url + '/api/room?code=' + encodeURIComponent(room.code), {
            signal: AbortSignal.timeout(8000),
            cache: 'no-store'
          });
          if (res.ok) {
            const data = await res.json().catch(function () { return null; });
            if (data && data.ok && data.room && data.room.code === room.code) { markReady(url); return; }
          }
        } catch (err) { /* keep polling */ }
        if (settled) return;
        await new Promise(function (resolve) { verifyTimer = setTimeout(resolve, 2000); });
      }
      if (!settled) failAttempt('公网地址在 120 秒内没有返回');
    })();
  }
  function onLog(chunk) {
    if (settled) return;
    logTail = (logTail + chunk.toString('utf8')).slice(-8000);
    if (process.env.FU_TUNNEL_DEBUG) process.stdout.write(chunk);
    if (urlStarted) return;
    const m = logTail.match(TUNNEL_URL_RE);
    if (!m) return;
    const url = m[0];
    urlStarted = true;
    if (discoveryTimer) { clearTimeout(discoveryTimer); discoveryTimer = null; }
    setTunnelState('connecting', '隧道已建立，正在等待公网地址可访问（首次通常需要几十秒）…', url);
    verify(url);
  }
  child.on('error', function (err) {
    failAttempt('cloudflared 启动失败：' + (err && err.message ? err.message : '未知错误'));
  });
  child.on('exit', function (code) {
    if (ready) {
      if (tunnelShuttingDown) return;
      ready = false;
      settled = true;
      publicBase = '';
      if (tunnelChild === child) tunnelChild = null;
      setTunnelState('failed', '公网隧道已断开。局域网链接仍可用；需要继续公网请重新开团。', null);
      return;
    }
    if (settled) return;
    let detail = '';
    if (/429|1015|rate limit/i.test(logTail)) detail = 'Cloudflare 限制了新隧道创建频率（429）';
    else {
      const line = logTail.split(/\r?\n/).filter(function (l) { return /\bERR\b|error/i.test(l); }).pop();
      if (line) detail = line.trim().slice(0, 180);
    }
    failAttempt('cloudflared 提前退出（代码 ' + code + '）' + (detail ? '：' + detail : ''));
  });
  child.stdout.on('data', onLog);
  child.stderr.on('data', onLog);
  discoveryTimer = setTimeout(function () {
    discoveryTimer = null;
    failAttempt('60 秒内没有取得公网地址');
  }, 60000);
}

/* ------------------------------- lifecycle ------------------------------- */

function startListening(port, attemptsLeft) {
  return new Promise(function (resolve, reject) {
    const s = http.createServer(function (req, res) {
      let u;
      try { u = new URL(req.url, 'http://localhost'); } catch (err) {
        res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Bad Request');
        return;
      }
      if (u.pathname.startsWith('/api/')) {
        if (u.pathname === '/api/events') {
          handleEvents(req, res, u);
          return;
        }
        handleApi(req, res, u).catch(function (err) { sendError(res, err); });
        return;
      }
      handleStatic(req, res, u);
    });
    s.on('error', function (err) {
      if (err && err.code === 'EADDRINUSE' && attemptsLeft > 0 && port < 65535) {
        console.log('[room] 端口 ' + port + ' 已被占用，改试 ' + (port + 1) + '……');
        startListening(port + 1, attemptsLeft - 1).then(resolve, reject);
        return;
      }
      reject(err);
    });
    s.listen(port, bindHost, function () {
      server = s;
      actualPort = port;
      resolve(s);
    });
  });
}

function color(code, text) {
  if (noColor) return text;
  return '\u001b[' + code + 'm' + text + '\u001b[0m';
}

function printBanner() {
  const col = color('36', 'http://localhost:' + actualPort + '/?gm=' + room.gmToken);
  const local = buildInvites().local;
  const lan = buildInvites().lan;
  console.log('');
  console.log(color('32', '✦ 最终物语 · 冒险工具箱 — 网团房间已开启'));
  console.log('  房间码：' + color('1;33', room.code));
  console.log('  GM 控制台：' + col);
  console.log('  玩家链接（本机）：' + local);
  if (lan.length) {
    console.log('  玩家链接（同一局域网）：');
    lan.forEach(function (url) { console.log('    ' + url); });
  }
  if (room.tunnel.state === 'ready' && publicBase) {
    console.log('  玩家链接（公网）：' + publicBase + '/p/' + room.code);
  } else if (room.tunnel.requested) {
    console.log('  公网隧道：建立中… 就绪后会在 GM 控制台自动显示邀请链接（也可稍后重试）。');
  } else if (!publicBase) {
    console.log('  公网链接：未开启（同一 Wi-Fi 可用局域网链接；需要公网时用“开团.cmd”的 [2] 选项或加 --tunnel）。');
  }
  if (bindHost === '127.0.0.1' || bindHost === 'localhost') {
    console.log('  ⚠ 当前只监听本机（--host ' + bindHost + '），局域网玩家无法直接访问。');
  }
  console.log('  把玩家链接发给朋友即可加入；按 Ctrl+C 关闭房间。');
  console.log('');
  // 测试/集成用的机器可读行
  console.log('__FU_ROOM__ ' + JSON.stringify({
    port: actualPort,
    code: room.code,
    gmToken: room.gmToken,
    gmUrl: 'http://localhost:' + actualPort + '/?gm=' + room.gmToken,
    invites: buildInvites(),
    tunnel: tunnelPayload()
  }));
}

function shutdown() {
  tunnelShuttingDown = true;
  if (tunnelRetryTimer) { clearTimeout(tunnelRetryTimer); tunnelRetryTimer = null; }
  if (tunnelChild) {
    try { tunnelChild.kill(); } catch (err) { /* ignore */ }
    tunnelChild = null;
  }
  if (keepaliveTimer) clearInterval(keepaliveTimer);
  allStreams().forEach(function (res) {
    try { res.end(); } catch (err) { /* ignore */ }
  });
  if (server) {
    try { server.close(); } catch (err) { /* ignore */ }
  }
  setTimeout(function () { process.exit(0); }, 60);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
process.on('exit', function () {
  if (tunnelChild) { try { tunnelChild.kill(); } catch (err) { /* ignore */ } }
});

keepaliveTimer = setInterval(function () {
  allStreams().forEach(function (res) {
    try { res.write(': keepalive\n\n'); } catch (err) { /* ignore */ }
  });
}, 15000);
if (keepaliveTimer.unref) keepaliveTimer.unref();

startListening(requestedPort, 12).then(function () {
  printBanner();
  if (shouldOpen) {
    const url = 'http://localhost:' + actualPort + '/?gm=' + room.gmToken;
    if (process.platform === 'win32') exec('start "" "' + url + '"');
    else if (process.platform === 'darwin') exec('open "' + url + '"');
    else exec('xdg-open "' + url + '"');
  }
  startTunnel();
}).catch(function (err) {
  console.error('无法启动房间服务：' + (err && err.message ? err.message : err));
  process.exit(1);
});
