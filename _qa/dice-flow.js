'use strict';
const { createSession } = require('./lib');

const KEY = 'fu-adventure-toolbox-v1';

(async () => {
  const S = await createSession({ name: 'dice' });
  try {
    await S.navigate(S.url);
    await S.waitFor("document.querySelector('#page .hero-banner')");
    await S.click('.nav-item[data-page="dice"]');
    await S.sleep(300);

    console.log('INITIAL', await S.eval(() => ({
      hero: document.querySelector('#dice-hero').value,
      attrA: document.querySelector('#dice-attr-a').value,
      attrB: document.querySelector('#dice-attr-b').value,
      stage: document.querySelector('.dice-stage').innerText.replace(/\s+/g, ' ').slice(0, 80),
      history: document.querySelectorAll('.history-item').length
    })));

    global.__origRandom = await S.eval(() => { window.__origRandom = Math.random; return true; });

    // init modifier helper
    await S.click('[data-action="dice-fill-init"]');
    console.log('INIT MOD', await S.eval(() => document.querySelector('#dice-mod').value));

    // fumble: force all dice to 1
    await S.eval(() => { Math.random = () => 0; });
    await S.click('[data-action="dice-roll"]');
    await S.sleep(700);
    console.log('FUMBLE', await S.eval(() => ({
      stage: document.querySelector('.dice-stage').innerText.replace(/\s+/g, ' '),
      pill: document.querySelector('.result-pill') ? document.querySelector('.result-pill').className : null,
      rolling: !!document.querySelector('.die.rolling'),
      fpButton: !!document.querySelector('[data-action="dice-fp"]'),
      history: document.querySelectorAll('.history-item').length
    })));
    console.log('SHOT', await S.shot('dice-01-fumble'));

    const fpBefore = await S.eval((key) => JSON.parse(localStorage.getItem(key)).heroes.find(h => h.name === '卡米拉').state.fp, KEY);
    await S.click('[data-action="dice-fp"]');
    await S.sleep(250);
    const fpAfter = await S.eval((key) => JSON.parse(localStorage.getItem(key)).heroes.find(h => h.name === '卡米拉').state.fp, KEY);
    console.log('FP', fpBefore, '->', fpAfter, 'buttonGone', await S.eval(() => !document.querySelector('[data-action="dice-fp"]')));
    console.log('TOAST', await S.eval(() => document.querySelector('#toast-root').innerText.replace(/\s+/g, ' ')));

    // crit: DEX + DEX for Kamyra (d8 + d8), force max
    await S.eval(() => { Math.random = () => 0.999; });
    await S.setValue('#dice-attr-b', 'dex', 'change');
    await S.click('[data-action="dice-roll"]');
    await S.sleep(700);
    console.log('CRIT', await S.eval(() => ({
      stage: document.querySelector('.dice-stage').innerText.replace(/\s+/g, ' '),
      pill: document.querySelector('.result-pill') ? document.querySelector('.result-pill').className : null,
      fpButton: !!document.querySelector('[data-action="dice-fp"]')
    })));
    console.log('SHOT', await S.shot('dice-02-crit'));

    // DL chip clears existing result
    await S.eval(() => { Math.random = () => 0.5; });
    await S.click('[data-action="dice-dl"][data-dl="7"]');
    await S.sleep(200);
    console.log('AFTER DL CHIP', await S.eval(() => ({
      chip: document.querySelector('.dl-chip.active') ? document.querySelector('.dl-chip.active').innerText.replace(/\s+/g, ' ') : null,
      empty: document.querySelector('.dice-stage').innerText.replace(/\s+/g, ' ').slice(0, 40)
    })));

    // custom DL clears chip highlight, restores default when emptied
    await S.setValue('#dice-custom-dl', '12');
    console.log('CUSTOM DL', await S.eval(() => ({
      active: document.querySelectorAll('.dl-chip.active').length,
      stageEmpty: !!document.querySelector('.dice-stage .stage-empty')
    })));
    await S.setValue('#dice-custom-dl', '');
    console.log('CUSTOM DL CLEARED', await S.eval(() => ({
      active: document.querySelectorAll('.dl-chip.active').length,
      activeText: document.querySelector('.dl-chip.active') ? document.querySelector('.dl-chip.active').innerText.replace(/\s+/g, ' ') : null
    })));

    // manual mode: d6+d6 with forced 6 -> crit, DL 7
    await S.click('[data-action="dice-mode"][data-mode="manual"]');
    await S.sleep(150);
    console.log('MANUAL FIELDS', await S.eval(() => ({
      pressed: document.querySelector('[data-action="dice-mode"][data-mode="manual"]').getAttribute('aria-pressed'),
      heroSelect: !!document.querySelector('#dice-hero'),
      manualA: !!document.querySelector('#dice-manual-a'),
      manualB: !!document.querySelector('#dice-manual-b'),
      attrA: !!document.querySelector('#dice-attr-a')
    })));
    await S.setValue('#dice-manual-a', '6', 'change');
    await S.setValue('#dice-manual-b', '6', 'change');
    await S.eval(() => { Math.random = () => 0.999; });
    await S.click('[data-action="dice-dl"][data-dl="7"]');
    await S.click('[data-action="dice-roll"]');
    await S.sleep(700);
    console.log('MANUAL CRIT', await S.eval(() => ({
      stage: document.querySelector('.dice-stage').innerText.replace(/\s+/g, ' '),
      pill: document.querySelector('.result-pill') ? document.querySelector('.result-pill').className : null,
      fpButton: !!document.querySelector('[data-action="dice-fp"]')
    })));
    console.log('SHOT', await S.shot('dice-03-manual-crit'));

    // NPC mode: GM rolls for a named NPC / enemy, public check without hero FP
    await S.click('[data-action="dice-mode"][data-mode="npc"]');
    await S.sleep(150);
    await S.setValue('#dice-npc-name', '灰吼 A');
    await S.setValue('#dice-manual-a', '8', 'change');
    await S.setValue('#dice-manual-b', '10', 'change');
    await S.eval(() => { Math.random = () => 0.999; });
    await S.click('[data-action="dice-dl"][data-dl="10"]');
    await S.sleep(120);
    await S.click('[data-action="dice-roll"]');
    await S.sleep(700);
    const npcRoll = await S.eval((key) => ({
      stage: document.querySelector('.dice-stage').innerText.replace(/\s+/g, ' '),
      fpButton: !!document.querySelector('[data-action="dice-fp"]'),
      historyTitle: JSON.parse(localStorage.getItem(key)).history[0].title,
      nameValue: document.querySelector('#dice-npc-name').value,
      note: document.querySelector('#dice-check-note').textContent,
      pressed: document.querySelector('[data-action="dice-mode"][data-mode="npc"]').getAttribute('aria-pressed')
    }), KEY);
    console.log('NPC ROLL', npcRoll);
    if (npcRoll.stage.indexOf('NPC / 敌方 · 灰吼 A') < 0 || npcRoll.stage.indexOf('d10') < 0) throw new Error('NPC roll stage not labelled');
    if (!/^NPC · 灰吼 A · d8 \+ d10/.test(npcRoll.historyTitle)) throw new Error('NPC history title unexpected: ' + npcRoll.historyTitle);
    if (npcRoll.fpButton) throw new Error('NPC roll must not show hero FP button');
    if (npcRoll.pressed !== 'true') throw new Error('NPC mode not pressed');
    if (npcRoll.nameValue !== '灰吼 A') throw new Error('NPC name was not kept');
    if (npcRoll.note.indexOf('NPC · 灰吼 A') < 0) throw new Error('NPC check note not updated: ' + npcRoll.note);
    console.log('SHOT', await S.shot('dice-03b-npc'));

    // restore random, switch back to hero mode, and pick Kamyra again
    await S.eval(() => { Math.random = window.__origRandom; });
    await S.click('[data-action="dice-mode"][data-mode="hero"]');
    await S.sleep(200);
    const kamyraId = await S.eval(() => {
      const sel = document.querySelector('#dice-hero');
      const opt = Array.from(sel.options).find(o => o.textContent.includes('卡米拉'));
      return opt ? opt.value : '';
    });
    await S.setValue('#dice-hero', kamyraId, 'change');
    await S.sleep(200);
    // pick rapier profile
    const rapier = await S.eval(() => {
      const sel = document.querySelector('#dice-attack-profile');
      const opt = Array.from(sel.options).find(o => o.textContent.includes('刺剑'));
      return opt ? opt.value : '';
    });
    await S.setValue('#dice-attack-profile', rapier, 'change');
    await S.sleep(200);
    await S.setValue('#dice-attack-defense', '10', 'input');
    await S.setValue('#dice-attack-affinity', 'weak', 'change');
    await S.sleep(200);
    await S.eval(() => { Math.random = () => 0.5; });
    await S.click('[data-action="dice-attack-roll"]');
    await S.sleep(600);
    console.log('ATTACK WEAK', await S.eval(() => ({
      result: document.querySelector('#dice-attack-result-wrap').innerText.replace(/\s+/g, ' '),
      history: document.querySelectorAll('.history-item').length
    })));
    console.log('SHOT', await S.shot('dice-04-attack-weak'));

    // weak + guard -> cancel
    await S.eval(() => {
      const g = document.querySelector('[data-change="dice-attack-guard"]');
      g.checked = true;
      g.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await S.sleep(250);
    await S.setValue('#dice-attack-affinity', 'weak', 'change');
    await S.sleep(200);
    await S.click('[data-action="dice-attack-roll"]');
    await S.sleep(600);
    console.log('ATTACK WEAK+GUARD', await S.eval(() => document.querySelector('#dice-attack-result-wrap').innerText.replace(/\s+/g, ' ')));

    // Spell profile: 伊瑟琳's 巨岩 attacks 魔防 and still takes affinity/guard options.
    const ysleneId = await S.eval(() => {
      const sel = document.querySelector('#dice-attack-hero');
      const opt = Array.from(sel.options).find(o => o.textContent.includes('伊瑟琳'));
      return opt ? opt.value : '';
    });
    await S.setValue('#dice-attack-hero', ysleneId, 'change');
    await S.sleep(250);
    const rockProfile = await S.eval(() => {
      const sel = document.querySelector('#dice-attack-profile');
      const opt = Array.from(sel.options).find(o => o.textContent.includes('巨岩'));
      return opt ? opt.value : '';
    });
    await S.setValue('#dice-attack-profile', rockProfile, 'change');
    await S.sleep(250);
    console.log('SPELL PROFILE', await S.eval(() => ({
      profile: document.querySelector('#dice-attack-profile').selectedOptions[0].textContent,
      affinityDisabled: document.querySelector('#dice-attack-affinity').disabled,
      guardDisabled: document.querySelector('[data-change="dice-attack-guard"]').disabled,
      formula: (document.querySelector('.attack-preview') || {}).innerText || ''
    })));

    // Typing a custom DL must un-highlight the preset DL chips immediately.
    await S.setValue('#dice-custom-dl', '15', 'input');
    await S.sleep(200);
    console.log('CUSTOM DL CHIPS', await S.eval(() => ({
      active: Array.from(document.querySelectorAll('.dl-chip.active')).map(e => e.innerText.trim()),
      resultStillShown: !!document.querySelector('.dice-stage .stage-total')
    })));

    // clear history via confirm
    await S.click('[data-action="clear-history"]');
    await S.sleep(200);
    console.log('CLEAR CONFIRM', await S.eval(() => document.querySelector('.confirm-panel').innerText.replace(/\s+/g, ' ').slice(0, 100)));
    await S.click('.confirm-panel [data-action="confirm-accept"]');
    await S.sleep(350);
    console.log('HISTORY AFTER CLEAR', await S.eval(() => ({
      items: document.querySelectorAll('.history-item').length,
      emptyText: (document.querySelector('.dice-col .soft-empty') || {}).innerText || ''
    })));
    console.log('ERRORS', JSON.stringify(S.errors, null, 2));
    console.log('CONSOLE', JSON.stringify(S.consoleErrors, null, 2));
  } catch (err) {
    console.error('DICE FLOW FAILED', err);
    console.error('ERRORS', JSON.stringify(S.errors, null, 2));
    console.error('CONSOLE', JSON.stringify(S.consoleErrors, null, 2));
    try { console.log('SHOT-ERR', await S.shot('dice-error')); } catch (e) {}
    process.exitCode = 1;
  } finally {
    await S.close();
  }
})();
