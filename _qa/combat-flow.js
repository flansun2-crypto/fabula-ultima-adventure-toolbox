'use strict';

// End-to-end QA for the combat page: setup, turn flow, attack/unit modals,
// victory banner, ending a conflict and syncing resources back to the hero sheet.
const { createSession } = require('./lib');

async function main() {
  const S = await createSession({ name: 'combat' });
  const log = (...args) => console.log(...args);
  const state = () => S.eval(() => JSON.parse(localStorage.getItem('fu-adventure-toolbox-v1') || 'null'));
  const text = (sel) => S.eval((sel) => {
    const el = document.querySelector(sel);
    return el ? (el.innerText || '').replace(/\s+/g, ' ').trim() : null;
  }, sel);
  const modalText = () => text('#modal-root');
  const forceRandom = (value) => S.eval((value) => {
    if (!window.__qaRandom) window.__qaRandom = Math.random;
    Math.random = () => value;
  }, value);
  const restoreRandom = () => S.eval(() => {
    if (window.__qaRandom) Math.random = window.__qaRandom;
  });

  async function waitText(sel, needle, timeout = 5000) {
    const start = Date.now();
    let last = '';
    while (Date.now() - start < timeout) {
      last = (await text(sel)) || '';
      if (last.includes(needle)) return last;
      await S.sleep(120);
    }
    throw new Error('Timed out waiting for ' + sel + ' to include ' + needle + '; last=' + last);
  }

  async function pick(sel, needle) {
    const value = await S.eval((sel, needle) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const opts = Array.from(el.options);
      const hit = opts.find(o => (o.textContent || '').trim() === needle) || opts.find(o => (o.textContent || '').includes(needle));
      return hit ? hit.value : null;
    }, sel, needle);
    if (value === null) throw new Error('Option not found: ' + needle + ' in ' + sel);
    await S.setValue(sel, value, 'change');
  }

  async function clickByText(selector, needle) {
    const ok = await S.eval((selector, needle) => {
      const el = Array.from(document.querySelectorAll(selector)).find(n => (n.innerText || '').includes(needle));
      if (!el) return false;
      el.click();
      return true;
    }, selector, needle);
    if (!ok) throw new Error('Could not click ' + selector + ' containing ' + needle);
    await S.sleep(220);
  }

  async function unitCards() {
    return S.eval(() => Array.from(document.querySelectorAll('.unit-card')).map(c => ({
      id: c.dataset.unitId,
      name: ((c.querySelector('.unit-name') || {}).innerText || '').trim(),
      hp: ((c.querySelector('.unit-hp-num') || {}).innerText || '').trim(),
      meta: ((c.querySelector('.unit-meta') || {}).innerText || '').replace(/\s+/g, ' ').trim(),
      cls: c.className,
      flags: ((c.querySelector('.unit-flags') || {}).innerText || '').replace(/\s+/g, ' ').trim()
    })));
  }

  async function openUnit(name) {
    const id = await S.eval((name) => {
      const card = Array.from(document.querySelectorAll('.unit-card')).find(c => ((c.querySelector('.unit-name') || {}).innerText || '').includes(name));
      return card ? card.dataset.unitId : null;
    }, name);
    if (!id) throw new Error('Unit card not found: ' + name);
    await S.click('.unit-card[data-unit-id="' + id + '"]');
    await S.waitFor("document.querySelector('#unit-hp')");
    return id;
  }

  try {
    await S.navigate(S.url);
    await S.waitFor("document.querySelector('.hero-banner')");

    // ---------- Setup page ----------
    await S.click('.nav-item[data-page="combat"]');
    await S.waitFor("document.querySelector('#foe-mob')");
    await S.sleep(250);
    await S.shot('combat-setup-start');

    log('SETUP INITIAL', JSON.stringify({
      title: await text('.page-title'),
      picked: await S.eval(() => Array.from(document.querySelectorAll('.hero-pick.selected .hero-pick-name')).map(e => e.innerText)),
      rows: await S.eval(() => Array.from(document.querySelectorAll('.enemy-row')).map(e => e.innerText.replace(/\s+/g, ' ').trim())),
      name: await S.eval(() => document.querySelector('#setup-name').value),
      dl: await S.eval(() => { const el = document.querySelector('.init-lead-row input[readonly], .init-lead-row .input:last-child'); return el ? el.value : null; })
    }));

    // Add an elite group, then remove it again.
    await pick('#foe-mob', '灰吼');
    await S.setValue('#foe-role', 'elite', 'change');
    await S.setValue('#foe-qty', '2', 'input');
    await S.click('[data-action="setup-add-foe"]');
    await S.sleep(200);
    log('AFTER ADD ELITE', JSON.stringify({
      rows: await S.eval(() => Array.from(document.querySelectorAll('.enemy-row')).map(e => e.innerText.replace(/\s+/g, ' ').trim())),
      hint: await text('.builder-hint')
    }));
    await S.click('.enemy-row:last-child [data-action="setup-remove-foe"]');
    await S.sleep(200);
    log('AFTER REMOVE LAST', JSON.stringify(await S.eval(() => Array.from(document.querySelectorAll('.enemy-row')).map(e => e.innerText.replace(/\s+/g, ' ').trim()))));

    // Preset buttons replace the enemy list and the encounter name.
    await S.click('[data-action="setup-load-preset"][data-preset-id="preset-ruins"]');
    await S.sleep(250);
    log('PRESET RUINS', JSON.stringify({
      name: await S.eval(() => document.querySelector('#setup-name').value),
      rows: await S.eval(() => Array.from(document.querySelectorAll('.enemy-row')).map(e => e.innerText.replace(/\s+/g, ' ').trim()))
    }));
    await S.click('[data-action="setup-load-preset"][data-preset-id="preset-forest"]');
    await S.sleep(250);
    await S.setValue('#setup-name', 'QA 测试战', 'input');

    // Deterministic team initiative: highest faces => lead and both supporters succeed.
    await forceRandom(0.999);
    await S.click('[data-action="setup-roll-init"]');
    await S.sleep(300);
    log('INIT RESULT', JSON.stringify({
      result: await text('.init-result'),
      side: await S.eval(() => Array.from(document.querySelectorAll('[data-action="setup-first-side"]')).filter(e => e.classList.contains('active')).map(e => (e.dataset.side || '') + ':' + e.innerText.trim())),
      rows: await S.eval(() => Array.from(document.querySelectorAll('.init-log-row')).map(e => e.innerText.replace(/\s+/g, ' ').trim()))
    }));
    await restoreRandom();
    await S.shot('combat-setup-init');

    // ---------- Start the first combat ----------
    await S.click('[data-action="combat-start"]');
    await waitText('.turn-name', '卡米拉');
    await S.sleep(300);
    log('COMBAT STARTED', JSON.stringify({
      bar: await text('.combat-bar'),
      turn: await text('.turn-card'),
      cards: await unitCards()
    }));
    await S.shot('combat-active-start');

    // Foe A: 4 HP, dazed, guarding. Foe B: 12 HP.
    await openUnit('灰吼 A');
    await S.setValue('#unit-hp', '4', 'input');
    await S.click('[data-action="unit-status"][data-status="dazed"]');
    await S.sleep(150);
    await S.setValue('.modal-panel [data-change="unit-guard"]', true, 'change');
    await S.shot('combat-unit-modal');
    await S.click('[data-action="unit-apply"]');
    await S.sleep(300);
    await S.waitFor("!document.querySelector('.modal-layer')");
    log('FOE A EDITED', JSON.stringify((await unitCards()).filter(u => u.name.includes('灰吼'))));

    await openUnit('灰吼 B');
    await S.setValue('#unit-hp', '12', 'input');
    await S.click('[data-action="unit-apply"]');
    await S.sleep(300);
    await S.waitFor("!document.querySelector('.modal-layer')");
    log('BOTH FOES EDITED', JSON.stringify((await unitCards()).filter(u => u.name.includes('灰吼'))));

    // 卡米拉 attacks 灰吼 A with 刺剑; highest dice force a hit.
    await pick('#combat-target', '灰吼 A');
    await pick('#combat-profile', '刺剑');
    await S.click('[data-action="combat-attack-open"]');
    await S.waitFor("document.querySelector('.attack-panel')");
    const guardDefault = await S.eval(() => {
      const el = document.querySelector('.attack-panel [data-change="attack-guard"]');
      return el ? el.checked : null;
    });
    await forceRandom(0.999);
    await S.click('[data-action="attack-roll"]');
    await S.waitFor("document.querySelector('[data-action=\"attack-apply\"]')");
    log('ATTACK 1 CONFIG GUARD DEFAULT', guardDefault);
    log('ATTACK 1 PREVIEW', JSON.stringify(await modalText()));
    await S.shot('combat-attack1-result');
    await S.click('[data-action="attack-apply"]');
    await S.sleep(350);
    await S.waitFor("!document.querySelector('.modal-layer')");
    await restoreRandom();
    log('AFTER ATTACK 1', JSON.stringify({
      turn: await text('.turn-name'),
      cards: await unitCards()
    }));
    await S.shot('combat-mid');

    // Sides alternate: 卡米拉 ends her turn, the remaining foe takes its turn
    // (we simply pass it), then it is 伊瑟琳's turn.
    let turn = await text('.turn-name');
    let passes = 0;
    while (!turn.includes('伊瑟琳') && passes < 4) {
      await S.click('[data-action="combat-end-turn"]');
      await S.sleep(280);
      turn = await text('.turn-name');
      passes++;
      log('TURN PASS', passes, JSON.stringify({ turn: turn, kicker: await text('.turn-kicker') }));
    }
    if (!turn.includes('伊瑟琳')) throw new Error('Could not reach 伊瑟琳 turn; current=' + turn);
    await S.sleep(250);
    log('YSELENE TURN', JSON.stringify({
      turn: await text('.turn-name'),
      kicker: await text('.turn-kicker'),
      targets: await S.eval(() => Array.from(document.querySelectorAll('#combat-target option')).map(o => o.innerText.trim())),
      profiles: await S.eval(() => Array.from(document.querySelectorAll('#combat-profile option')).map(o => o.innerText.trim()))
    }));

    // 伊瑟琳 casts 巨岩 at 灰吼 B; double 10 forces a critical hit (25 damage).
    await pick('#combat-target', '灰吼 B');
    await pick('#combat-profile', '巨岩');
    await S.click('[data-action="combat-attack-open"]');
    await S.waitFor("document.querySelector('.attack-panel')");
    await forceRandom(0.999);
    await S.click('[data-action="attack-roll"]');
    await S.waitFor("document.querySelector('[data-action=\"attack-apply\"]')");
    log('ATTACK 2 PREVIEW', JSON.stringify(await modalText()));
    await S.shot('combat-attack2-result');
    await S.click('[data-action="attack-apply"]');
    await S.sleep(350);
    await S.waitFor("!document.querySelector('.modal-layer')");
    await restoreRandom();
    await S.sleep(300);
    log('AFTER ATTACK 2', JSON.stringify({
      result: await text('.result-banner'),
      cards: await unitCards(),
      stateResult: (await state()).combat ? (await state()).combat.result : null
    }));
    await S.shot('combat-result');

    // A finished combat's unit modal must be read-only.
    await openUnit('卡米拉');
    const readOnly = await S.eval(() => ({
      disabled: document.querySelector('#unit-hp').disabled,
      hasApply: !!document.querySelector('[data-action="unit-apply"]')
    }));
    log('UNIT MODAL AFTER END', JSON.stringify(readOnly));
    await S.click('.modal-panel [data-action="modal-close"]');
    await S.sleep(200);

    // End the conflict through the confirm dialog.
    await S.click('.page-head [data-action="combat-end"]');
    await S.waitFor("document.querySelector('.confirm-panel')");
    await S.shot('combat-end-confirm');
    await S.click('.confirm-panel [data-action="confirm-accept"]');
    await S.sleep(350);
    log('AFTER END CONFLICT', JSON.stringify({
      stateCombat: (await state()).combat,
      title: await text('.page-title')
    }));

    // ---------- Second combat: guard, enemy turn, round rollover, sync ----------
    await S.waitFor("document.querySelector('[data-action=\"setup-reset\"]')");
    await S.click('[data-action="setup-reset"]');
    await S.sleep(300);
    await clickByText('.hero-pick', '伊瑟琳');
    await clickByText('.hero-pick', '罗宾·灰羽');
    await S.click('[data-action="setup-clear-foes"]');
    await S.sleep(250);
    log('SECOND SETUP HEROES', JSON.stringify(await S.eval(() => Array.from(document.querySelectorAll('.hero-pick.selected .hero-pick-name')).map(e => e.innerText))));
    await pick('#foe-mob', '灰吼');
    await S.setValue('#foe-role', 'minion', 'change');
    await S.setValue('#foe-qty', '1', 'input');
    await S.click('[data-action="setup-add-foe"]');
    await S.sleep(250);
    await S.setValue('#setup-name', '第二场 QA', 'input');
    await S.click('[data-action="setup-first-side"][data-side="hero"]');
    await S.sleep(250);
    await S.click('[data-action="combat-start"]');
    await waitText('.turn-name', '卡米拉');
    await S.sleep(300);
    log('SECOND COMBAT START', JSON.stringify({ turn: await text('.turn-name'), bar: await text('.combat-bar') }));

    await S.click('[data-action="combat-guard"]');
    await S.sleep(250);
    log('AFTER GUARD', JSON.stringify({
      cards: await unitCards(),
      guardDisabled: await S.eval(() => { const el = document.querySelector('[data-action="combat-guard"]'); return el ? el.disabled : null; })
    }));
    await S.click('[data-action="combat-end-turn"]');
    await waitText('.turn-name', '灰吼');
    await S.sleep(250);
    log('ENEMY TURN', JSON.stringify({
      turn: await text('.turn-name'),
      kicker: await text('.turn-kicker'),
      cards: await unitCards()
    }));
    await S.shot('combat-enemy-turn');

    await S.click('[data-action="combat-attack-open"]');
    await S.waitFor("document.querySelector('.attack-panel')");
    const enemyGuardDefault = await S.eval(() => {
      const el = document.querySelector('.attack-panel [data-change="attack-guard"]');
      return el ? el.checked : null;
    });
    await forceRandom(0.999);
    await S.click('[data-action="attack-roll"]');
    await S.waitFor("document.querySelector('[data-action=\"attack-apply\"]')");
    log('ENEMY ATTACK PREVIEW', JSON.stringify(await modalText()));
    await S.shot('combat-enemy-attack');
    await S.click('[data-action="attack-apply"]');
    await S.sleep(350);
    await S.waitFor("!document.querySelector('.modal-layer')");
    await restoreRandom();
    const afterEnemy = await state();
    const camilaUnit = afterEnemy.combat.units.find(u => u.kind === 'hero' && u.name === '卡米拉');
    const camilaHero = afterEnemy.heroes.find(h => h.name === '卡米拉');
    const hpAfterEnemy = camilaUnit.hp;
    log('AFTER ENEMY ATTACK', JSON.stringify({
      guardDefault: enemyGuardDefault,
      unitHp: camilaUnit.hp,
      heroStateHp: camilaHero.state.hp,
      cards: await unitCards()
    }));

    await S.click('[data-action="combat-end-turn"]');
    await waitText('.turn-kicker', '第 2 轮');
    await waitText('.turn-name', '卡米拉');
    await S.sleep(250);
    const round2 = await S.eval((id) => {
      const card = document.querySelector('.unit-card[data-unit-id="' + id + '"]');
      return {
        guardFlag: !!(card && card.querySelector('.guard-flag')),
        guardBtnDisabled: (document.querySelector('[data-action="combat-guard"]') || {}).disabled || false
      };
    }, camilaUnit.id);
    log('ROUND 2', JSON.stringify({
      turn: await text('.turn-name'),
      kicker: await text('.turn-kicker'),
      camilaGuardCleared: round2,
      cards: await unitCards()
    }));
    await S.shot('combat-round2');

    // End conflict; the damaged HP must be on the hero sheet afterwards.
    await S.click('.page-head [data-action="combat-end"]');
    await S.waitFor("document.querySelector('.confirm-panel')");
    await S.click('.confirm-panel [data-action="confirm-accept"]');
    await S.sleep(350);
    const ended = await state();
    const heroAfter = ended.heroes.find(h => h.name === '卡米拉');
    log('FINAL STATE', JSON.stringify({
      combat: ended.combat,
      heroHp: heroAfter.state.hp,
      expectedHp: hpAfterEnemy,
      heroSheetTitle: await text('.page-title')
    }));

    await S.click('.nav-item[data-page="heroes"]');
    await S.waitFor("document.querySelector('.sheet-name')");
    await S.sleep(250);
    if (!(await text('.sheet-name')).includes('卡米拉')) {
      await clickByText('.roster-card', '卡米拉');
      await S.sleep(300);
    }
    const sheetHp = await S.eval(() => {
      const el = document.querySelector('.vital.hp .vital-value b');
      return el ? el.innerText.trim() : null;
    });
    log('HERO SHEET AFTER COMBAT', JSON.stringify({
      selected: await text('.sheet-name'),
      hp: sheetHp,
      expected: String(hpAfterEnemy),
      errors: S.errors,
      consoleErrors: S.consoleErrors
    }));
    await S.shot('combat-hero-after', { fullPage: true });

    if (String(sheetHp) !== String(hpAfterEnemy)) throw new Error('Hero sheet HP does not match combat HP.');
    if (S.errors.length || S.consoleErrors.length) throw new Error('Page errors: ' + JSON.stringify(S.errors.concat(S.consoleErrors)));
    log('COMBAT FLOW OK');
  } catch (err) {
    console.error('COMBAT FLOW FAILED:', err && err.stack ? err.stack : err);
    log('PAGE ERRORS', JSON.stringify(S.errors));
    log('CONSOLE ERRORS', JSON.stringify(S.consoleErrors));
    try { await S.shot('combat-flow-error'); } catch (e) {}
    process.exitCode = 1;
  } finally {
    await S.close();
  }
}

main();
