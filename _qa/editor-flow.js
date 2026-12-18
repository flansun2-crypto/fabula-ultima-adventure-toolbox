'use strict';
const { createSession } = require('./lib');

(async () => {
  const S = await createSession({ name: 'editor' });
  try {
    await S.navigate(S.url);
    await S.waitFor("document.querySelector('#page .hero-banner')");
    await S.click('.nav-item[data-page="heroes"]');
    await S.sleep(250);

    // 1. template picker -> ranger editor
    await S.click('#page .head-actions [data-action="new-hero"]');
    await S.waitFor("document.querySelector('.template-card')");
    console.log('TEMPLATE MODAL', await S.eval(() => ({ title: document.querySelector('.modal-title').innerText, cards: document.querySelectorAll('.template-card').length })));
    console.log('SHOT', await S.shot('edit-01-templates'));

    await S.click('.template-card[data-template-id="tpl-ranger"]');
    await S.waitFor("document.querySelector('.editor-panel')");
    await S.sleep(250);
    console.log('EDITOR', await S.eval(() => ({
      title: document.querySelector('.modal-title').innerText,
      name: document.querySelector('#editor-name').value,
      tabs: Array.from(document.querySelectorAll('.modal-subbar .tab')).map(t => t.innerText.replace(/\s+/g, ' ')),
      warnings: Array.from(document.querySelectorAll('.editor-foot-status .warn-pill')).map(w => w.innerText),
      preview: document.querySelector('#editor-preview').innerText.replace(/\s+/g, ' ')
    })));
    console.log('SHOT', await S.shot('edit-02-basic'));

    // test changing a text field live
    await S.setValue('#editor-name', 'QA 游侠', 'input');
    await S.setValue('#editor-identity', '测试用的巡林客', 'input');
    console.log('AFTER NAME', await S.eval(() => document.querySelector('#editor-preview').innerText.replace(/\s+/g, ' ')));

    // tabs
    for (const tab of ['classes', 'gear', 'skills', 'bonds']) {
      await S.click('.modal-subbar .tab[data-tab="' + tab + '"]');
      await S.sleep(250);
      console.log('TAB', tab, await S.eval(() => ({
        head: document.querySelector('.modal-title').innerText,
        text: document.querySelector('#editor-body').innerText.replace(/\s+/g, ' ').slice(0, 260),
        errors: document.querySelector('#editor-status').innerText.replace(/\s+/g, ' ')
      })));
      console.log('SHOT', await S.shot('edit-03-' + tab));
    }

    // add a hero skill in skills tab
    await S.click('.modal-subbar .tab[data-tab="skills"]');
    await S.sleep(250);
    await S.click('.tab[data-action="editor-skill-kind"][data-kind="hero"]');
    await S.sleep(200);
    const firstHeroSkill = await S.eval(() => {
      const box = document.querySelector('[data-change="editor-toggle-hero"]');
      if (!box) return null;
      box.checked = true;
      box.dispatchEvent(new Event('change', { bubbles: true }));
      return box.dataset.name;
    });
    await S.sleep(250);
    console.log('ADDED HERO SKILL', firstHeroSkill);
    console.log('SHOT', await S.shot('edit-04-skills-picked'));

    // regression: 在英雄技能搜索框输入，只应刷新它自己的列表，不能改写法术栏
    await S.setValue('[data-input="editor-picker-search"][data-picker="hero"]', '残暴', 'input');
    await S.sleep(200);
    const searchIsolation = await S.eval(() => {
      const boxes = Array.from(document.querySelectorAll('.picker-box'));
      const spellBox = boxes.find(b => b.querySelector('[data-picker="spells"]'));
      const heroBox = boxes.find(b => b.querySelector('[data-picker="hero"]'));
      return {
        spellItems: spellBox ? spellBox.querySelectorAll('[data-change="editor-toggle-spell"]').length : -1,
        spellHeroItems: spellBox ? spellBox.querySelectorAll('[data-change="editor-toggle-hero"]').length : -1,
        heroItems: heroBox ? heroBox.querySelectorAll('[data-change="editor-toggle-hero"]').length : -1,
        heroSpellItems: heroBox ? heroBox.querySelectorAll('[data-change="editor-toggle-spell"]').length : -1,
      };
    });
    console.log('SEARCH ISOLATION', searchIsolation);
    if (!(searchIsolation.spellItems > 0 && searchIsolation.spellHeroItems === 0 && searchIsolation.heroItems > 0 && searchIsolation.heroSpellItems === 0)) {
      throw new Error('英雄技能搜索串到了法术栏：' + JSON.stringify(searchIsolation));
    }
    await S.setValue('[data-input="editor-picker-search"][data-picker="hero"]', '', 'input');
    await S.sleep(150);

    // bonds tab: add a bond and pick emotions
    await S.click('.modal-subbar .tab[data-tab="bonds"]');
    await S.sleep(200);
    await S.click('[data-action="editor-add-bond"]');
    await S.sleep(200);
    await S.setValue('[data-input="editor-bond-name"]', 'QA 的伙伴', 'input');
    await S.click('.emotion-btn[data-pair="0"][data-emotion="赞赏"]');
    await S.sleep(200);
    console.log('BONDS', await S.eval(() => document.querySelector('#editor-body').innerText.replace(/\s+/g, ' ').slice(0, 260)));
    console.log('SHOT', await S.shot('edit-05-bonds'));

    // save
    await S.click('[data-action="editor-save"]');
    await S.sleep(400);
    console.log('SAVED', await S.eval(() => ({
      modal: !!document.querySelector('.modal-layer'),
      page: document.querySelector('.nav-item.active').dataset.page,
      heroNames: Array.from(document.querySelectorAll('.roster-name')).map(n => n.innerText.replace(/\s+/g, ' ')),
      toast: document.querySelector('#toast-root') ? document.querySelector('#toast-root').innerText : '',
      hasHeroSkill: document.querySelector('#page').innerText.includes('残暴降临'),
      abilityCounts: Array.from(document.querySelectorAll('.sheet-card-title .card-note')).map(n => n.innerText).find(t => t.includes('英雄技能')) || null
    })));
    console.log('SHOT', await S.shot('edit-06-saved', { fullPage: true }));

    // reload and see it persisted
    await S.reload();
    await S.waitFor("document.querySelector('#page .hero-banner')");
    await S.click('.nav-item[data-page="heroes"]');
    await S.sleep(300);
    console.log('AFTER RELOAD', await S.eval(() => Array.from(document.querySelectorAll('.roster-name')).map(n => n.innerText.replace(/\s+/g, ' '))));

    // open created hero's editor via selecting and edit
    const createdId = await S.eval(() => {
      const cards = Array.from(document.querySelectorAll('.roster-card[data-hero-id]'));
      const card = cards.find(c => c.innerText.includes('QA 游侠'));
      return card ? card.dataset.heroId : null;
    });
    console.log('CREATED ID', createdId);
    await S.click('.roster-card[data-hero-id="' + createdId + '"]');
    await S.sleep(250);
    await S.click('.sheet-actions [data-action="edit-hero"]');
    await S.waitFor("document.querySelector('.editor-panel')");
    await S.setValue('#editor-name', 'QA 游侠改名', 'input');
    await S.click('.modal-head [data-action="modal-close"]');
    await S.sleep(250);
    console.log('DIRTY CLOSE', await S.eval(() => ({
      confirm: document.querySelector('.confirm-panel') ? document.querySelector('.confirm-panel').innerText.replace(/\s+/g, ' ') : null,
      editorStill: !!document.querySelector('.editor-panel')
    })));
    console.log('SHOT', await S.shot('edit-07-discard-confirm'));
    await S.click('.confirm-panel [data-action="confirm-cancel"]');
    await S.sleep(200);
    console.log('AFTER CANCEL', await S.eval(() => ({ editor: !!document.querySelector('.editor-panel'), name: document.querySelector('#editor-name') ? document.querySelector('#editor-name').value : null })));
    await S.click('.modal-head [data-action="modal-close"]');
    await S.sleep(200);
    await S.click('.confirm-panel [data-action="confirm-accept"]');
    await S.sleep(300);
    console.log('AFTER DISCARD', await S.eval(() => ({ editor: !!document.querySelector('.editor-panel'), heroName: document.querySelector('.sheet-name') ? document.querySelector('.sheet-name').innerText : null })));

    // blank flow and validations
    await S.click('#page .head-actions [data-action="new-hero-blank"]');
    await S.waitFor("document.querySelector('.editor-panel')");
    await S.click('[data-action="editor-save"]');
    await S.sleep(250);
    console.log('EMPTY SAVE', await S.eval(() => ({
      editor: !!document.querySelector('.editor-panel'),
      tab: document.querySelector('.modal-subbar .tab.active').innerText.replace(/\s+/g, ' '),
      toast: document.querySelector('#toast-root').innerText.replace(/\s+/g, ' ')
    })));
    await S.setValue('#editor-name', '空白测试', 'input');
    await S.click('[data-action="editor-save"]');
    await S.sleep(250);
    console.log('NO CLASS SAVE', await S.eval(() => ({
      tab: document.querySelector('.modal-subbar .tab.active').innerText.replace(/\s+/g, ' '),
      toast: document.querySelector('#toast-root').innerText.replace(/\s+/g, ' ')
    })));
    console.log('SHOT', await S.shot('edit-08-no-class'));
    // add first class
    await S.setValue('#editor-class-select', await S.eval(() => {
      const sel = document.querySelector('#editor-class-select');
      const opt = Array.from(sel.options).find(o => o.value);
      return opt ? opt.value : '';
    }), 'change');
    await S.click('[data-action="editor-add-class"]');
    await S.sleep(250);
    // set attribute
    await S.click('.modal-subbar .tab[data-tab="basic"]');
    await S.sleep(200);
    await S.click('[data-action="editor-attr"][data-attr="ins"][data-die="10"]');
    await S.sleep(200);
    console.log('BLANK READY', await S.eval(() => ({
      tabs: Array.from(document.querySelectorAll('.modal-subbar .tab')).map(t => t.innerText.replace(/\s+/g, ' ')),
      preview: document.querySelector('#editor-preview').innerText.replace(/\s+/g, ' '),
      status: document.querySelector('#editor-status').innerText.replace(/\s+/g, ' ')
    })));
    await S.click('[data-action="editor-save"]');
    await S.sleep(400);
    console.log('BLANK SAVED', await S.eval(() => ({
      page: document.querySelector('.nav-item.active').dataset.page,
      heroNames: Array.from(document.querySelectorAll('.roster-name')).map(n => n.innerText.replace(/\s+/g, ' ')),
      selected: document.querySelector('.roster-card.active .roster-name') ? document.querySelector('.roster-card.active .roster-name').innerText.replace(/\s+/g, ' ') : null
    })));
    console.log('SHOT', await S.shot('edit-09-blank-saved', { fullPage: true }));

    console.log('ERRORS', JSON.stringify(S.errors, null, 2));
    console.log('CONSOLE', JSON.stringify(S.consoleErrors, null, 2));
  } catch (err) {
    console.error('EDITOR FLOW FAILED', err);
    console.error('ERRORS', JSON.stringify(S.errors, null, 2));
    try { console.log('SHOT-ERR', await S.shot('edit-error')); } catch (e) {}
    process.exitCode = 1;
  } finally {
    await S.close();
  }
})();
