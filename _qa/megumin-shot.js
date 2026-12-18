'use strict';
/* 把 20 级慧慧注入临时浏览器，截取工具箱里的角色卡（不触碰用户浏览器存档）。 */
const fs = require('fs');
const path = require('path');
const { createSession } = require('./lib.js');

const OUT = path.resolve(__dirname, '..', '..');
const backup = JSON.parse(fs.readFileSync(path.join(OUT, '慧慧-20级-完整存档.json'), 'utf8'));

(async () => {
  const S = await createSession({ name: 'megumin', viewport: { width: 1440, height: 1000, mobile: false } });
  try {
    await S.navigate(S.url);
    await S.waitFor("document.querySelector('.nav-item[data-page=\"heroes\"]')");
    await S.eval((state) => {
      localStorage.setItem('fu-adventure-toolbox-v1', JSON.stringify(state));
      localStorage.setItem('fu-adventure-toolbox-v1:meta', JSON.stringify({ savedAt: Date.now() }));
    }, backup.state);
    await S.reload();
    await S.waitFor("document.querySelector('.nav-item[data-page=\"heroes\"]')");
    await S.click('.nav-item[data-page="heroes"]');
    await S.waitFor("(document.querySelector('.sheet-name') || {}).textContent === '慧慧'");
    await S.eval(() => window.scrollTo(0, 0));
    await S.sleep(500);

    const found = await S.eval(() => {
      const text = document.body.innerText;
      const cards = Array.from(document.querySelectorAll('.sheet-card')).map(el => (el.querySelector('.card-title') || el.querySelector('h3') || el).innerText.split('\n')[0]);
      return {
        sheetName: (document.querySelector('.sheet-name') || {}).textContent,
        levelChip: text.indexOf('Lv.20') >= 0 || text.indexOf('等级 20') >= 0,
        hp: /HP[\s\S]{0,40}50\s*\/\s*50/.test(text),
        mp: /MP[\s\S]{0,40}95\s*\/\s*95/.test(text),
        hasEruption: text.indexOf('火山') >= 0,
        hasBuildMeta: text.indexOf('强效法术') >= 0,
        hasInventionCount: text.indexOf('0 / 8 件') >= 0,
        sheetCards: cards
      };
    });
    found.errors = S.errors.slice();
    found.consoleErrors = S.consoleErrors.slice();
    // 用与内容等高的视口整页截屏，避免 fixed 侧栏在 fullPage 截屏中出现断层。
    const docHeight = await S.eval(() => Math.ceil(Math.max(document.documentElement.scrollHeight, document.body.scrollHeight)));
    await S.setViewport({ width: 1440, height: Math.min(Math.max(docHeight, 1000), 4200), mobile: false });
    await S.eval(() => window.scrollTo(0, 0));
    await S.sleep(500);
    const shot = await S.shot('megumin-sheet', { fullPage: false });
    fs.copyFileSync(shot, path.join(OUT, '慧慧-20级角色卡.png'));
    console.log(JSON.stringify({ shot, out: path.join(OUT, '慧慧-20级角色卡.png'), found }, null, 2));
  } finally {
    await S.close();
  }
})().catch((err) => { console.error(err); process.exit(1); });
