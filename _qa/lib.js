'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const SHOTS = path.join(__dirname, 'shots');
const PROFILES = path.join(__dirname, 'profiles');
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

fs.mkdirSync(SHOTS, { recursive: true });
fs.mkdirSync(PROFILES, { recursive: true });

function sleep(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }

function startServer() {
  const server = http.createServer((req, res) => {
    let rel = decodeURIComponent((req.url || '/').split('?')[0]);
    if (rel === '/' || rel === '') rel = '/index.html';
    const file = path.join(ROOT, rel);
    if (!file.startsWith(ROOT)) { res.writeHead(403); res.end('forbidden'); return; }
    fs.readFile(file, (err, buf) => {
      if (err) { res.writeHead(404); res.end('not found'); return; }
      res.writeHead(200, {
        'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
        'Cache-Control': 'no-store'
      });
      res.end(buf);
    });
  });
  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

async function launchBrowser(profileDir) {
  const args = [
    '--headless=new',
    '--disable-gpu',
    '--hide-scrollbars',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--disable-background-networking',
    '--remote-debugging-port=0',
    '--remote-allow-origins=*',
    '--user-data-dir=' + profileDir,
    '--window-size=1440,1000',
    'about:blank'
  ];
  const child = spawn(EDGE, args, { stdio: 'ignore' });
  const portFile = path.join(profileDir, 'DevToolsActivePort');
  for (let i = 0; i < 120; i++) {
    try {
      if (fs.existsSync(portFile)) {
        const lines = fs.readFileSync(portFile, 'utf8').split(/\r?\n/);
        const port = Number(lines[0]);
        if (port) {
          const res = await fetch('http://127.0.0.1:' + port + '/json/list');
          const targets = await res.json();
          const target = targets.find(t => t.type === 'page');
          if (target) return { child, port, target };
        }
      }
    } catch (err) { /* not up yet */ }
    await sleep(100);
  }
  try { child.kill(); } catch (err) {}
  throw new Error('Edge remote debugging did not become ready');
}

class Session {
  constructor({ child, server, profileDir, ws }) {
    this.child = child;
    this.server = server;
    this.profileDir = profileDir;
    this.ws = ws;
    this.nextId = 1;
    this.pending = new Map();
    this.errors = [];
    this.consoleErrors = [];
    this.notified = [];
    this.sleep = sleep;
  }

  connect(url) {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(url);
      this.ws = ws;
      ws.addEventListener('open', () => resolve());
      ws.addEventListener('error', (ev) => reject(new Error('WebSocket error: ' + String(ev.message || 'unknown'))));
      ws.addEventListener('message', (ev) => this.onMessage(String(ev.data)));
    });
  }

  onMessage(raw) {
    let msg;
    try { msg = JSON.parse(raw); } catch (err) { return; }
    if (msg.id) {
      const item = this.pending.get(msg.id);
      if (!item) return;
      this.pending.delete(msg.id);
      if (msg.error) item.reject(new Error(msg.error.message || JSON.stringify(msg.error)));
      else item.resolve(msg.result);
      return;
    }
    if (msg.method === 'Runtime.exceptionThrown') {
      const d = msg.params.exceptionDetails || {};
      const text = d.exception && (d.exception.description || d.exception.value) || d.text || 'Unknown exception';
      this.errors.push(String(text));
    } else if (msg.method === 'Log.entryAdded') {
      const e = msg.params.entry || {};
      if (e.level === 'error') {
        const where = e.url ? ' @ ' + e.url : '';
        this.errors.push((e.text || 'log error') + where);
      }
    } else if (msg.method === 'Runtime.consoleAPICalled') {
      if (msg.params.type === 'error') {
        const parts = (msg.params.args || []).map(a => a.value != null ? String(a.value) : (a.description || a.type));
        this.consoleErrors.push(parts.join(' '));
      }
    } else if (msg.method === 'Page.javascriptDialogOpening') {
      this.notified.push({ type: msg.params.type, message: msg.params.message });
      this.send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {});
    }
  }

  send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async init(viewport = { width: 1440, height: 1000, mobile: false }) {
    this.viewport = viewport;
    await this.send('Page.enable');
    await this.send('Runtime.enable');
    await this.send('Log.enable');
    await this.send('Emulation.setDeviceMetricsOverride', {
      width: viewport.width,
      height: viewport.height,
      deviceScaleFactor: viewport.mobile ? 2 : 1,
      mobile: !!viewport.mobile,
      screenWidth: viewport.width,
      screenHeight: viewport.height
    });
    return this;
  }

  async setViewport(viewport) {
    this.viewport = viewport;
    await this.send('Emulation.setDeviceMetricsOverride', {
      width: viewport.width,
      height: viewport.height,
      deviceScaleFactor: viewport.mobile ? 2 : 1,
      mobile: !!viewport.mobile,
      screenWidth: viewport.width,
      screenHeight: viewport.height
    });
    await sleep(250);
  }

  async eval(fn, ...args) {
    const expression = typeof fn === 'function'
      ? '(' + fn.toString() + ')(' + args.map(a => JSON.stringify(a)).join(',') + ')'
      : String(fn);
    const res = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
      userGesture: true
    });
    if (res && res.exceptionDetails) {
      const d = res.exceptionDetails;
      const text = d.exception && (d.exception.description || d.exception.value) || d.text || 'evaluate failed';
      throw new Error('Eval error: ' + text);
    }
    return res.result ? res.result.value : undefined;
  }

  async navigate(url) {
    await this.send('Page.navigate', { url });
    await this.sleep(150);
    for (let i = 0; i < 80; i++) {
      const ready = await this.eval('document.readyState');
      if (ready === 'complete') break;
      await this.sleep(100);
    }
    await this.sleep(250);
  }

  async reload() {
    await this.send('Page.reload', { ignoreCache: true });
    await this.sleep(250);
    for (let i = 0; i < 80; i++) {
      const ready = await this.eval('document.readyState');
      if (ready === 'complete') break;
      await this.sleep(100);
    }
    await this.sleep(250);
  }

  async waitFor(expression, timeout = 5000) {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      let ok = false;
      try { ok = await this.eval('!!(' + expression + ')'); } catch (err) { ok = false; }
      if (ok) return true;
      await this.sleep(100);
    }
    throw new Error('Timed out waiting for: ' + expression);
  }

  async click(selector) {
    const ok = await this.eval((sel) => {
      const el = document.querySelector(sel);
      if (!el) return false;
      if (el.disabled) return false;
      el.click();
      return true;
    }, selector);
    if (!ok) throw new Error('Could not click: ' + selector);
    await this.sleep(220);
  }

  async clickAction(action, extraSelector = '') {
    const selector = '[data-action="' + action + '"]' + extraSelector;
    return this.click(selector);
  }

  async setValue(selector, value, eventName = 'input') {
    const ok = await this.eval((sel, val, evt) => {
      const el = document.querySelector(sel);
      if (!el) return false;
      if (el.type === 'checkbox') el.checked = !!val;
      else el.value = val;
      el.dispatchEvent(new Event(evt, { bubbles: true }));
      return true;
    }, selector, value, eventName);
    if (!ok) throw new Error('Could not set value: ' + selector);
    await this.sleep(150);
  }

  async setFiles(selector, files) {
    await this.send('DOM.enable');
    const doc = await this.send('DOM.getDocument', { depth: 0 });
    const node = await this.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector });
    if (!node || !node.nodeId) throw new Error('File input not found: ' + selector);
    await this.send('DOM.setFileInputFiles', { files, nodeId: node.nodeId });
    await this.sleep(300);
  }

  async shot(name, opts = {}) {
    const fullPage = !!opts.fullPage;
    let params = { format: 'png', fromSurface: true };
    if (fullPage) {
      const metrics = await this.send('Page.getLayoutMetrics');
      const size = metrics.cssContentSize || metrics.contentSize;
      const height = Math.min(Math.max(Math.ceil(size.height), 1), opts.maxHeight || 7000);
      params = {
        format: 'png',
        fromSurface: true,
        captureBeyondViewport: true,
        clip: { x: 0, y: 0, width: Math.ceil(size.width), height, scale: 1 }
      };
    }
    const res = await this.send('Page.captureScreenshot', params);
    const file = path.join(SHOTS, name.endsWith('.png') ? name : name + '.png');
    fs.writeFileSync(file, Buffer.from(res.data, 'base64'));
    return file;
  }

  async close() {
    try {
      if (this.ws && this.ws.readyState === 1) this.ws.close();
    } catch (err) {}
    try { if (this.child) this.child.kill(); } catch (err) {}
    try { if (this.server) this.server.close(); } catch (err) {}
    await sleep(150);
    try { fs.rmSync(this.profileDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }); } catch (err) {}
  }
}

async function createSession(opts = {}) {
  const server = await startServer();
  const url = 'http://127.0.0.1:' + server.address().port + '/index.html';
  const profileDir = path.join(PROFILES, (opts.name || 'qa') + '-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7));
  fs.mkdirSync(profileDir, { recursive: true });
  const { child, target } = await launchBrowser(profileDir);
  const session = new Session({ child, server, profileDir });
  await session.connect(target.webSocketDebuggerUrl);
  await session.init(opts.viewport || { width: 1440, height: 1000, mobile: false });
  session.url = url;
  return session;
}

module.exports = { createSession, sleep, SHOTS };
