'use strict';

/*
 * 开团启动器：交互提示写在 Node 里，避免 Windows 批处理的中文编码问题。
 * 用法：双击 开团*.cmd，或直接 `node launcher.js [--tunnel] [--public-url ...] [--ask-public-url] ...`
 */
const path = require('path');
const readline = require('readline');
const { spawn } = require('child_process');

const rawArgs = process.argv.slice(2);
const askPublicUrlFlag = rawArgs.indexOf('--ask-public-url') >= 0;
// 启动器自己的开关，不传给 room-server.js
const args = rawArgs.filter(function (a) { return a !== '--ask-public-url'; });
const say = function (text) { process.stdout.write(text + '\n'); };

function hasArg(flag) {
  return args.some(function (a) { return a === flag || a.indexOf(flag + '=') === 0; });
}

if (args.indexOf('--help') >= 0 || args.indexOf('-h') >= 0) {
  say('用法：node launcher.js [选项]');
  say('  --port <端口>            房间端口（默认 8787）');
  say('  --tunnel                 启用 Cloudflare 临时公网隧道');
  say('  --public-url <网址>      已有公网地址（SakuraFrp / 樱花内网、frp、反向代理、命名隧道）');
  say('  --ask-public-url         启动前询问公网地址（SakuraFrp / 樱花内网等手动穿透）');
  say('  --cloudflared <路径>     指定 cloudflared 可执行文件');
  say('  --tunnel-protocol <p>    http2（默认）或 quic');
  say('  --edge-ip-version <v>    4（默认）/ 6 / auto');
  say('  --host <地址>            默认 0.0.0.0');
  say('  --open                   启动后自动打开 GM 控制台');
  say('  --no-color               关闭彩色输出');
  say('其余参数原样传给 room-server.js。');
  process.exit(0);
}

const major = Number(process.versions.node.split('.')[0]);
if (!Number.isFinite(major) || major < 20) {
  say('需要 Node.js 20 或更高版本（当前 ' + process.versions.node + '）。');
  say('请从 https://nodejs.org/ 安装后重试。');
  process.exit(1);
}

let started = false;
function normalizePublicUrl(input) {
  let value = String(input == null ? '' : input).trim().replace(/^["']+|["']+$/g, '').trim();
  if (!value) return '';
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) value = 'http://' + value;
  let url;
  try { url = new URL(value); } catch (err) { return ''; }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
  if (!url.hostname || url.username || url.password) return '';
  let pathname = url.pathname.replace(/\/+$/, '');
  // 如果玩家粘贴的是已经带 /p/<房间码> 的玩家链接，只保留前缀。
  pathname = pathname.replace(/\/p\/[A-Za-z0-9_-]+$/i, '');
  if (pathname === '/') pathname = '';
  return url.protocol + '//' + url.host + pathname;
}

function askForPublicUrl(rl, onReady) {
  rl.question('请粘贴 SakuraFrp 隧道日志里的访问地址（例如 http://cn-hk-nf-1.natfrp.cloud:51906）：', function (answer) {
    const url = normalizePublicUrl(answer);
    if (!url) {
      say('地址不完整或格式不对，请重试（需要 http:// 或 https:// 地址；没有写协议时会自动补 http://）。');
      askForPublicUrl(rl, onReady);
      return;
    }
    onReady(url);
  });
}

function start(mode, publicUrl) {
  if (started) return;
  started = true;
  const extra = mode === '2' ? ['--tunnel'] : [];
  if (mode === '3' && publicUrl) extra.push('--public-url', publicUrl);
  say('');
  say('正在启动房间…… 关闭这个窗口或按 Ctrl+C 即可关团。');
  if (mode === '2' || hasArg('--tunnel')) {
    say('公网链接正在准备（Cloudflare 临时隧道通常需要 10–70 秒，首次或遇到限流时可能更久）。');
    say('请保持本窗口开着；GM 控制台会先打开，公网链接就绪后会自动出现在「邀请玩家」里。');
  } else if (mode === '3' || hasArg('--public-url')) {
    say('正在使用你提供的公网地址；请确认 SakuraFrp / 其他隧道已经指向本机端口。');
    say('玩家链接会显示在随后的终端输出和 GM 控制台的「邀请玩家」里。');
  }
  say('');
  const child = spawn(process.execPath, [path.join(__dirname, 'room-server.js'), '--open'].concat(extra, args), {
    cwd: __dirname,
    stdio: 'inherit'
  });
  // Ctrl+C 到达控制台里的所有进程；主进程收到后不立即退出，等 server 清理完子进程再退出。
  process.on('SIGINT', function () { /* child handles the shutdown */ });
  child.on('error', function (err) {
    say('无法启动房间服务：' + (err && err.message ? err.message : err));
    process.exit(1);
  });
  child.on('exit', function (code, signal) {
    if (signal) {
      process.exit(0);
    }
    if (code && code !== 0) {
      say('');
      say('房间异常退出了。请把上面的提示截图反馈给维护者。');
      process.exit(code);
    }
    process.exit(0);
  });
}

say('最终物语 · 冒险工具箱 — 开团');

// 如果调用者已经明确指定 --tunnel 或 --public-url，就不再询问。
if (hasArg('--tunnel') || hasArg('--public-url') || process.env.FU_NO_ASK === '1') {
  start(hasArg('--tunnel') || process.env.FU_NO_ASK === '1' ? (process.env.FU_LAUNCHER_MODE === '2' ? '2' : '1') : '1');
} else if (askPublicUrlFlag) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  askForPublicUrl(rl, function (url) {
    start('3', url);
    try { rl.close(); } catch (err) { /* already closed */ }
  });
} else {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  let awaitingUrl = false;
  function finish(mode, publicUrl) {
    start(mode, publicUrl);
    try { rl.close(); } catch (err) { /* already closed */ }
  }
  function pick(answer) {
    if (started) return;
    const value = String(answer).trim();
    if (value === '2') { finish('2'); return; }
    if (value === '3') {
      awaitingUrl = true;
      askForPublicUrl(rl, function (url) {
        awaitingUrl = false;
        finish('3', url);
      });
      return;
    }
    finish('1');
  }
  say('请选择玩家怎么加入：');
  say('  [1] 同一 Wi-Fi / 本机（局域网）—— 朋友和你连同一个 Wi-Fi 时用这个');
  say('  [2] 远程临时公网链接（Cloudflare 隧道）—— 朋友不在同一网络、想省事时用这个');
  say('  [3] 已有公网地址（SakuraFrp / 樱花内网、frp、反向代理）—— 手动填写地址');
  say('');
  rl.question('请输入 1 / 2 / 3 后按回车（直接回车 = 1）：', function (answer) {
    pick(answer);
  });
  rl.on('close', function () {
    if (!started && !awaitingUrl) finish('1');
  });
}
