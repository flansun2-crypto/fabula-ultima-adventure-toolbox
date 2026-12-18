'use strict';
const { createSession } = require('./lib');

(async () => {
  const S = await createSession({ name: 'misc' });
  const acceptConfirm = async () => {
    await S.waitFor("document.querySelector('.confirm-panel')");
    await S.click('.confirm-panel [data-action="confirm-accept"]');
    await S.sleep(320);
  };
  try {
    await S.navigate(S.url);
    await S.waitFor("document.querySelector('.hero-banner')");
    await S.click('.nav-item[data-page="heroes"]');
    await S.waitFor("document.querySelector('.hero-layout')");

    // 1) vital steppers
    const readVital = (label) => S.eval((label) => {
      const box = Array.from(document.querySelectorAll('.vital')).find(v => v.innerText.includes(label));
      if (!box) return null;
      return { value: box.querySelector('.vital-value').innerText.replace(/\n/g, ' '), minus: box.querySelector('[data-delta="-1"]').disabled, plus: box.querySelector('[data-delta="1"]').disabled };
    }, label);
    console.log('VITAL BEFORE', await readVital('生命'));
    await S.eval(() => {
      const box = Array.from(document.querySelectorAll('.vital')).find(v => v.innerText.includes('生命'));
      box.querySelector('[data-delta="-1"]').click();
    });
    await S.sleep(300);
    console.log('VITAL AFTER MINUS', await readVital('生命'), await S.eval(() => JSON.parse(localStorage.getItem('fu-adventure-toolbox-v1')).heroes[0].state.hp));
    await S.eval(() => {
      const box = Array.from(document.querySelectorAll('.vital')).find(v => v.innerText.includes('生命'));
      box.querySelector('[data-delta="1"]').click();
    });
    await S.sleep(300);
    console.log('VITAL AFTER PLUS', await readVital('生命'), await S.eval(() => JSON.parse(localStorage.getItem('fu-adventure-toolbox-v1')).heroes[0].state.hp));

    // 2) duplicate hero
    await S.click('.sheet-actions [data-action="duplicate-hero"]');
    await S.sleep(350);
    console.log('DUPLICATED', await S.eval(() => ({
      roster: Array.from(document.querySelectorAll('.roster-card .roster-name')).map(e => e.innerText.replace(/\n/g, ' ')),
      sheetName: document.querySelector('.sheet-name') ? document.querySelector('.sheet-name').innerText : '(no sheet-name)',
      count: JSON.parse(localStorage.getItem('fu-adventure-toolbox-v1')).heroes.length,
      storedClasses: JSON.parse(localStorage.getItem('fu-adventure-toolbox-v1')).heroes.slice(-1)[0].classes.map(c => c.name)
    })));
    console.log('SHOT', await S.shot('misc-duplicated.png', { fullPage: false }));

    // 3) delete the duplicate
    await S.click('.sheet-actions [data-action="delete-hero"]');
    await S.waitFor("document.querySelector('.confirm-panel')");
    console.log('DELETE CONFIRM', await S.eval(() => document.querySelector('.confirm-panel').innerText.replace(/\n/g, ' | ')));
    await S.click('.confirm-panel [data-action="confirm-accept"]');
    await S.sleep(350);
    console.log('DELETED', await S.eval(() => ({
      roster: Array.from(document.querySelectorAll('.roster-card .roster-name')).map(e => e.innerText.replace(/\n/g, ' ')),
      count: JSON.parse(localStorage.getItem('fu-adventure-toolbox-v1')).heroes.length,
      toast: Array.from(document.querySelectorAll('.toast')).map(e => e.innerText).pop() || ''
    })));

    // 4) Add 精神汲取 to 伊瑟琳 through the editor, then check the MP-resource profile on the dice page.
    await S.eval(() => {
      const card = Array.from(document.querySelectorAll('.roster-card')).find(c => c.innerText.includes('伊瑟琳'));
      card.click();
    });
    await S.sleep(300);
    await S.click('.sheet-actions [data-action="edit-hero"]');
    await S.waitFor("document.querySelector('.editor-panel')");
    await S.click('.modal-subbar [data-action="editor-tab"][data-tab="skills"]');
    await S.sleep(300);
    await S.setValue('[data-input="editor-picker-search"][data-picker="spells"]', '精神汲取', 'input');
    await S.sleep(350);
    console.log('EDITOR SPELL PICK', await S.eval(() => ({
      hits: Array.from(document.querySelectorAll('.pick-item .pick-name')).map(e => e.innerText),
      hasDrain: !!document.querySelector('input[data-change="editor-toggle-spell"][data-name="精神汲取"]')
    })));
    await S.eval(() => {
      const cb = document.querySelector('input[data-change="editor-toggle-spell"][data-name="精神汲取"]');
      cb.click();
    });
    await S.sleep(350);
    console.log('EDITOR SPELL SELECTED', await S.eval(() => ({
      chosen: Array.from(document.querySelectorAll('.pane .entry-card, .pane .pick-item')).filter(e => e.innerText.includes('精神汲取')).length,
      checked: !!document.querySelector('input[data-change="editor-toggle-spell"][data-name="精神汲取"]:checked'),
      saveVisible: !!document.querySelector('[data-action="editor-save"]')
    })));
    await S.click('[data-action="editor-save"]');
    await S.sleep(450);
    console.log('SAVED SPELL', await S.eval(() => ({
      editorOpen: !!document.querySelector('.editor-panel'),
      heroSpells: JSON.parse(localStorage.getItem('fu-adventure-toolbox-v1')).heroes.find(h => h.name === '伊瑟琳').spells,
      toast: Array.from(document.querySelectorAll('.toast')).map(e => e.innerText).pop() || ''
    })));
    await S.click('.nav-item[data-page="dice"]');
    await S.waitFor("document.querySelector('.dice-grid')");
    const ysleneId = await S.eval(() => {
      const sel = document.querySelector('#dice-attack-hero');
      const opt = Array.from(sel.options).find(o => o.textContent.includes('伊瑟琳'));
      return opt ? opt.value : '';
    });
    await S.setValue('#dice-attack-hero', ysleneId, 'change');
    await S.sleep(300);
    console.log('DICE YSLENE PROFILES', await S.eval(() => ({
      hero: document.querySelector('#dice-attack-hero').selectedOptions[0].textContent,
      profiles: Array.from(document.querySelectorAll('#dice-attack-profile option')).map(o => o.textContent)
    })));
    const drainId = await S.eval(() => {
      const sel = document.querySelector('#dice-attack-profile');
      const opt = Array.from(sel.options).find(o => o.textContent.includes('精神汲取'));
      return opt ? opt.value : '';
    });
    await S.setValue('#dice-attack-profile', drainId, 'change');
    await S.sleep(300);
    console.log('MP PROFILE', await S.eval(() => ({
      profile: document.querySelector('#dice-attack-profile').selectedOptions[0].textContent,
      affinityDisabled: document.querySelector('#dice-attack-affinity').disabled,
      guardDisabled: document.querySelector('[data-change="dice-attack-guard"]') ? document.querySelector('[data-change="dice-attack-guard"]').disabled : null,
      preview: (document.querySelector('.attack-preview') || {}).innerText || ''
    })));
    console.log('SHOT', await S.shot('misc-dice-mp-profile.png', { fullPage: true }));
    console.log('ERRORS', JSON.stringify(S.errors));
    console.log('CONSOLE', JSON.stringify(S.consoleErrors));
    if (S.errors.length || S.consoleErrors.length) process.exitCode = 1;
  } catch (err) {
    console.error('MISC FLOW FAILED', err);
    console.error('ERRORS', JSON.stringify(S.errors, null, 2));
    try { console.log('SHOT-ERR', await S.shot('misc-flow-error.png', { fullPage: true })); } catch (e) {}
    process.exitCode = 1;
  } finally {
    await S.close();
  }
})();
