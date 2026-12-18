'use strict';

// 启动器 --ask-public-url / 菜单 [3] 的回归测试。
// 不启动真实房间：临时目录里放一个桩 room-server.js，把收到的参数打印出来。
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fu-launcher-test-'));
const STUB_SRC = "process.stdout.write('STUB_ARGV ' + JSON.stringify(process.argv.slice(2)) + '\\n');\nsetTimeout(function () { process.exit(0); }, 30);\n";

let passed = 0;
let failed = 0;
function check(condition, label, detail) {
  if (condition) {
    passed += 1;
    console.log('ok - ' + label);
  } else {
    failed += 1;
    console.log('FAIL - ' + label + (detail ? ' :: ' + detail : ''));
  }
}

function run(args, input, extraEnv) {
  return new Promise(function (resolve) {
    const env = Object.assign({}, process.env, extraEnv || {});
    delete env.FU_NO_ASK;
    delete env.FU_LAUNCHER_MODE;
    Object.keys(extraEnv || {}).forEach(function (k) { env[k] = extraEnv[k]; });
    const child = spawn(process.execPath, [path.join(TMP, 'launcher.js')].concat(args), {
      cwd: TMP,
      env: env,
      stdio: ['pipe', 'pipe', 'pipe']
    });
    let stdout = '';
    let stderr = '';
    let settled = false;
    const timer = setTimeout(function () {
      if (settled) return;
      settled = true;
      try { child.kill(); } catch (err) { /* ignore */ }
      resolve({ code: -1, stdout: stdout, stderr: stderr, timeout: true });
    }, 12000);
    child.stdout.on('data', function (chunk) { stdout += chunk.toString(); });
    child.stderr.on('data', function (chunk) { stderr += chunk.toString(); });
    child.on('error', function (err) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code: -1, stdout: stdout, stderr: String(err && err.message ? err.message : err) });
    });
    child.on('exit', function (code) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code: code, stdout: stdout, stderr: stderr });
    });
    if (input != null) {
      child.stdin.write(input);
      // 给 readline 一点时间消费输入；之后关闭 stdin，避免测试进程挂住。
      setTimeout(function () { try { child.stdin.end(); } catch (err) { /* ignore */ } }, 400);
    } else {
      try { child.stdin.end(); } catch (err) { /* ignore */ }
    }
  });
}

function stubArgs(stdout) {
  const m = stdout.match(/STUB_ARGV (\[[^\n]*\])/);
  if (!m) return null;
  try { return JSON.parse(m[1]); } catch (err) { return null; }
}

function hasPair(argv, flag, value) {
  for (let i = 0; i < argv.length - 1; i += 1) {
    if (argv[i] === flag && argv[i + 1] === value) return true;
  }
  return false;
}

(async function main() {
  fs.copyFileSync(path.join(ROOT, 'launcher.js'), path.join(TMP, 'launcher.js'));
  fs.writeFileSync(path.join(TMP, 'room-server.js'), STUB_SRC, 'utf8');

  // 1) --help
  let r = await run(['--help'], null);
  check(r.code === 0 && r.stdout.indexOf('--ask-public-url') >= 0 && r.stdout.indexOf('SakuraFrp') >= 0 && !stubArgs(r.stdout),
    '--help lists --ask-public-url / SakuraFrp and does not start the room', r.stdout.slice(0, 400));

  // 2) 菜单 [3] + 带协议的地址
  r = await run([], '3\nhttp://cn-hk-nf-1.natfrp.cloud:51906\n');
  let a = stubArgs(r.stdout);
  check(r.code === 0 && a && hasPair(a, '--public-url', 'http://cn-hk-nf-1.natfrp.cloud:51906') && a.indexOf('--ask-public-url') < 0,
    'menu [3] passes --public-url and strips --ask-public-url', JSON.stringify(a) + ' / ' + r.stdout.slice(-300));

  // 3) 裸主机:端口，自动补 http://
  r = await run([], '3\ncn-hk-nf-1.natfrp.cloud:51906\n');
  a = stubArgs(r.stdout);
  check(r.code === 0 && a && hasPair(a, '--public-url', 'http://cn-hk-nf-1.natfrp.cloud:51906'),
    'menu [3] accepts host:port and adds http://', JSON.stringify(a));

  // 4) 粘贴完整玩家链接，只保留前缀
  r = await run([], '3\nhttp://nat.example.com:12345/p/ABCDEF\n');
  a = stubArgs(r.stdout);
  check(r.code === 0 && a && hasPair(a, '--public-url', 'http://nat.example.com:12345'),
    'full player link is reduced to its base', JSON.stringify(a));

  // 5) 带路径前缀时保留前缀，只去掉末尾 /p/<码>
  r = await run([], '3\nhttp://nat.example.com:12345/fu/p/ABCDEF\n');
  a = stubArgs(r.stdout);
  check(r.code === 0 && a && hasPair(a, '--public-url', 'http://nat.example.com:12345/fu'),
    'path prefix is kept while /p/<code> is removed', JSON.stringify(a));

  // 6) 格式错误后重试
  r = await run([], '3\nnot a url\nftp://nat.example.com:12345\nnat.example.com:12345\n');
  a = stubArgs(r.stdout);
  check(r.code === 0 && a && hasPair(a, '--public-url', 'http://nat.example.com:12345') &&
    (r.stdout.match(/请粘贴 SakuraFrp 隧道日志里的访问地址/g) || []).length >= 3,
    'invalid input is rejected and the prompt is repeated', JSON.stringify(a) + ' / ' + r.stdout.slice(-400));

  // 7) --ask-public-url 直接询问
  r = await run(['--ask-public-url'], 'http://ask.example.com:8080\n');
  a = stubArgs(r.stdout);
  check(r.code === 0 && a && hasPair(a, '--public-url', 'http://ask.example.com:8080') && a.indexOf('--ask-public-url') < 0,
    '--ask-public-url asks once and is not forwarded', JSON.stringify(a));

  // 8) 菜单 [2] 仍走 Cloudflare 隧道
  r = await run([], '2\n');
  a = stubArgs(r.stdout);
  check(r.code === 0 && a && a.indexOf('--tunnel') >= 0 && a.indexOf('--public-url') < 0,
    'menu [2] still passes --tunnel', JSON.stringify(a));

  // 9) 菜单 [1] / 直接回车 走局域网
  r = await run([], '1\n');
  a = stubArgs(r.stdout);
  check(r.code === 0 && a && a.indexOf('--tunnel') < 0 && a.indexOf('--public-url') < 0,
    'menu [1] starts a LAN room', JSON.stringify(a));
  r = await run([], '\n');
  a = stubArgs(r.stdout);
  check(r.code === 0 && a && a.indexOf('--tunnel') < 0 && a.indexOf('--public-url') < 0,
    'empty menu input defaults to a LAN room', JSON.stringify(a));

  // 10) 显式 --public-url 不提问
  r = await run(['--public-url', 'http://direct.example.com:9000'], null);
  a = stubArgs(r.stdout);
  check(r.code === 0 && a && hasPair(a, '--public-url', 'http://direct.example.com:9000') &&
    r.stdout.indexOf('请粘贴 SakuraFrp') < 0 && r.stdout.indexOf('请选择玩家怎么加入') < 0,
    'explicit --public-url starts without a prompt', JSON.stringify(a));

  // 11) FU_NO_ASK=1 不提问
  r = await run([], null, { FU_NO_ASK: '1' });
  a = stubArgs(r.stdout);
  check(r.code === 0 && a && a.indexOf('--public-url') < 0 && a.indexOf('--tunnel') < 0 &&
    r.stdout.indexOf('请选择玩家怎么加入') < 0,
    'FU_NO_ASK=1 starts without a prompt', JSON.stringify(a));

  // 12) 所有成功启动都带 --open
  r = await run(['--ask-public-url'], 'http://open.example.com:7000\n');
  a = stubArgs(r.stdout);
  check(r.code === 0 && a && a.indexOf('--open') >= 0, '--open is always forwarded', JSON.stringify(a));

  console.log('');
  console.log('LAUNCHER PUBLIC URL FLOW: ' + passed + ' passed, ' + failed + ' failed');
  console.log(failed === 0 ? 'LAUNCHER PUBLIC URL FLOW OK' : 'LAUNCHER PUBLIC URL FLOW FAILED');
  try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (err) { /* ignore */ }
  process.exit(failed === 0 ? 0 : 1);
})().catch(function (err) {
  console.error(err && err.stack ? err.stack : err);
  try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (e) { /* ignore */ }
  process.exit(1);
});
