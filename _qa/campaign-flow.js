'use strict';
const { createSession } = require('./lib');

(async () => {
  const S = await createSession({ name: 'campaign' });
  const clickIn = async (scopeSel, clickSel) => {
    const ok = await S.eval((scopeSel, clickSel) => {
      const scope = document.querySelector(scopeSel);
      if (!scope) return false;
      const el = scope.querySelector(clickSel);
      if (!el || el.disabled) return false;
      el.click();
      return true;
    }, scopeSel, clickSel);
    if (!ok) throw new Error('Could not click ' + clickSel + ' inside ' + scopeSel);
    await S.sleep(260);
  };
  const cardClick = async (cardSel, text, clickSel) => {
    const ok = await S.eval((cardSel, text, clickSel) => {
      const card = Array.from(document.querySelectorAll(cardSel)).find(e => e.innerText.includes(text));
      if (!card) return false;
      const el = card.querySelector(clickSel);
      if (!el || el.disabled) return false;
      el.click();
      return true;
    }, cardSel, text, clickSel);
    if (!ok) throw new Error('Could not click ' + clickSel + ' in card ' + text);
    await S.sleep(280);
  };
  const acceptConfirm = async () => {
    await S.waitFor("document.querySelector('.confirm-panel')");
    await S.click('.confirm-panel [data-action="confirm-accept"]');
    await S.sleep(320);
  };
  try {
    await S.navigate(S.url);
    await S.waitFor("document.querySelector('.hero-banner')");
    await S.click('.nav-item[data-page="campaign"]');
    await S.waitFor("document.querySelector('.campaign-hero')");

    console.log('INITIAL', await S.eval(() => ({
      title: document.querySelector('.campaign-title').innerText,
      clocks: document.querySelectorAll('.clock-card').length,
      threads: document.querySelectorAll('.thread-item').length,
      npcs: document.querySelectorAll('.npc-card').length,
      sessions: document.querySelectorAll('.session-item').length,
      firstClock: document.querySelector('.clock-card .clock-name').innerText,
      firstClockFilled: document.querySelectorAll('.clock-card .clock-seg.filled').length
    })));
    console.log('SHOT', await S.shot('campaign-flow-start', { fullPage: true }));

    // 1) Clicking clock segments fills / retreats.
    const clickSeg = async (index, expectFilled) => {
      await S.eval((index) => {
        document.querySelector('.clock-card [data-action="clock-set"][data-clock-id="clk-whiteroar"][data-index="' + index + '"]').click();
      }, index);
      await S.sleep(260);
      const filled = await S.eval(() => document.querySelectorAll('.clock-card [data-clock-id="clk-whiteroar"].filled').length);
      console.log('CLOCK CLICK', index, '=>', filled, filled === expectFilled ? 'OK' : 'MISMATCH expected ' + expectFilled);
      if (filled !== expectFilled) throw new Error('Clock click expectation failed');
    };
    await clickSeg(4, 5);
    await clickSeg(1, 1);
    await clickSeg(2, 3);

    // 2) Add a clock.
    await S.click('[data-action="campaign-item-new"][data-kind="clock"]');
    await S.waitFor("document.querySelector('#camp-item-name')");
    console.log('CLOCK MODAL', await S.eval(() => ({
      title: document.querySelector('.modal-title').innerText,
      segments: document.querySelector('#camp-item-segments').value,
      filled: document.querySelector('#camp-item-filled').value,
      kind: document.querySelector('#camp-item-kind').value
    })));
    await S.setValue('#camp-item-name', 'QA 命刻', 'input');
    await S.setValue('#camp-item-kind', 'danger', 'change');
    await S.setValue('#camp-item-segments', '6', 'input');
    await S.setValue('#camp-item-filled', '2', 'input');
    await S.setValue('#camp-item-note', '测试备注：填满时会有大事发生。', 'input');
    await S.click('[data-action="campaign-item-save"]');
    await S.sleep(360);
    console.log('CLOCK ADDED', await S.eval(() => {
      const card = Array.from(document.querySelectorAll('.clock-card')).find(e => e.innerText.includes('QA 命刻'));
      return { found: !!card, filled: card ? card.querySelectorAll('.clock-seg.filled').length : -1, segs: card ? card.querySelectorAll('.clock-seg').length : -1, kind: card ? card.querySelector('.clock-kind').innerText : '', note: card ? card.querySelector('.clock-note').innerText : '', count: document.querySelectorAll('.clock-card').length };
    }));

    // 3) Edit the clock.
    await cardClick('.clock-card', 'QA 命刻', '[data-action="campaign-item-edit"]');
    await S.waitFor("document.querySelector('#camp-item-name')");
    console.log('CLOCK EDIT PREFILL', await S.eval(() => ({
      name: document.querySelector('#camp-item-name').value,
      kind: document.querySelector('#camp-item-kind').value,
      segments: document.querySelector('#camp-item-segments').value,
      filled: document.querySelector('#camp-item-filled').value
    })));
    await S.setValue('#camp-item-filled', '4', 'input');
    await S.click('[data-action="campaign-item-save"]');
    await S.sleep(320);
    console.log('CLOCK EDITED', await S.eval(() => {
      const card = Array.from(document.querySelectorAll('.clock-card')).find(e => e.innerText.includes('QA 命刻'));
      return { filled: card.querySelectorAll('.clock-seg.filled').length, label: card.querySelector('.clock-progress-label').innerText };
    }));

    // 4) Delete the clock.
    await cardClick('.clock-card', 'QA 命刻', '[data-action="campaign-item-delete"]');
    await acceptConfirm();
    console.log('CLOCK DELETED', await S.eval(() => ({
      stillThere: Array.from(document.querySelectorAll('.clock-card')).some(e => e.innerText.includes('QA 命刻')),
      count: document.querySelectorAll('.clock-card').length
    })));

    // 5) Thread toggle.
    console.log('THREAD BEFORE', await S.eval(() => ({
      first: document.querySelector('.thread-item').innerText.split('\n')[0],
      closed: document.querySelectorAll('.thread-item.closed').length
    })));
    await clickIn('.thread-item', '[data-action="thread-toggle"]');
    console.log('THREAD TOGGLED', await S.eval(() => ({
      closed: document.querySelectorAll('.thread-item.closed').length,
      firstClass: document.querySelector('.thread-item').className,
      tag: document.querySelector('.thread-item .tag').innerText
    })));
    await clickIn('.thread-item', '[data-action="thread-toggle"]');

    // 6) Add and delete a thread.
    await S.click('[data-action="campaign-item-new"][data-kind="thread"]');
    await S.waitFor("document.querySelector('#camp-item-name')");
    await S.setValue('#camp-item-name', 'QA 线索', 'input');
    await S.setValue('#camp-item-status', 'open', 'change');
    await S.setValue('#camp-item-detail', '一条用于测试的线索。', 'input');
    await S.click('[data-action="campaign-item-save"]');
    await S.sleep(320);
    console.log('THREAD ADDED', await S.eval(() => ({
      found: Array.from(document.querySelectorAll('.thread-item')).some(e => e.innerText.includes('QA 线索')),
      count: document.querySelectorAll('.thread-item').length
    })));
    await cardClick('.thread-item', 'QA 线索', '[data-action="campaign-item-delete"]');
    await acceptConfirm();
    console.log('THREAD DELETED', await S.eval(() => ({
      stillThere: Array.from(document.querySelectorAll('.thread-item')).some(e => e.innerText.includes('QA 线索')),
      count: document.querySelectorAll('.thread-item').length
    })));

    // 7) Add and delete an NPC.
    await S.click('[data-action="campaign-item-new"][data-kind="npc"]');
    await S.waitFor("document.querySelector('#camp-item-name')");
    await S.setValue('#camp-item-name', 'QA 人物', 'input');
    await S.setValue('#camp-item-role', '临时测试员', 'input');
    await S.setValue('#camp-item-note', '一位只存在于 QA 存档里的 NPC。', 'input');
    await S.click('[data-action="campaign-item-save"]');
    await S.sleep(320);
    console.log('NPC ADDED', await S.eval(() => {
      const card = Array.from(document.querySelectorAll('.npc-card')).find(e => e.innerText.includes('QA 人物'));
      return { found: !!card, text: card ? card.innerText.replace(/\n/g, ' | ') : '', count: document.querySelectorAll('.npc-card').length };
    }));
    await cardClick('.npc-card', 'QA 人物', '[data-action="campaign-item-delete"]');
    await acceptConfirm();
    console.log('NPC DELETED', await S.eval(() => ({
      stillThere: Array.from(document.querySelectorAll('.npc-card')).some(e => e.innerText.includes('QA 人物')),
      count: document.querySelectorAll('.npc-card').length
    })));

    // 8) Add and delete a session.
    await S.click('[data-action="campaign-item-new"][data-kind="session"]');
    await S.waitFor("document.querySelector('#camp-item-title')");
    console.log('SESSION DEFAULTS', await S.eval(() => ({
      no: document.querySelector('#camp-item-no').value,
      date: document.querySelector('#camp-item-date').value
    })));
    await S.setValue('#camp-item-title', 'QA 团记', 'input');
    await S.setValue('#camp-item-summary', '这一晚用来测试团记的新增、排序与删除。', 'input');
    await S.click('[data-action="campaign-item-save"]');
    await S.sleep(320);
    console.log('SESSION ADDED', await S.eval(() => ({
      first: document.querySelector('.session-item').innerText.replace(/\n/g, ' | '),
      no: document.querySelector('.session-item .session-no').innerText,
      count: document.querySelectorAll('.session-item').length
    })));
    await cardClick('.session-item', 'QA 团记', '[data-action="campaign-item-delete"]');
    await acceptConfirm();
    console.log('SESSION DELETED', await S.eval(() => ({
      stillThere: Array.from(document.querySelectorAll('.session-item')).some(e => e.innerText.includes('QA 团记')),
      count: document.querySelectorAll('.session-item').length
    })));

    // 9) Edit the campaign name.
    await S.click('[data-action="campaign-edit"]');
    await S.waitFor("document.querySelector('#campaign-meta-name')");
    console.log('META MODAL', await S.eval(() => ({
      name: document.querySelector('#campaign-meta-name').value,
      summaryLen: document.querySelector('#campaign-meta-summary').value.length
    })));
    await S.setValue('#campaign-meta-name', '星落之岛 · QA', 'input');
    await S.click('[data-action="campaign-meta-save"]');
    await S.sleep(320);
    console.log('CAMPAIGN EDITED', await S.eval(() => ({
      title: document.querySelector('.campaign-title').innerText,
      sidebarPill: (document.querySelector('.campaign-pill-name') || {}).innerText || '',
      toast: Array.from(document.querySelectorAll('.toast')).map(e => e.innerText).pop() || ''
    })));
    console.log('SHOT', await S.shot('campaign-flow-edited', { fullPage: true }));

    // 10) Create a new campaign, add a clock, reload, then delete it.
    await S.click('[data-action="campaign-create"]');
    await S.waitFor("document.querySelector('#campaign-meta-name')");
    await S.setValue('#campaign-meta-name', 'QA 新战役', 'input');
    await S.setValue('#campaign-meta-summary', '第二场战役，用于测试空状态与切换。', 'input');
    await S.click('[data-action="campaign-meta-save"]');
    await S.sleep(360);
    console.log('NEW CAMPAIGN', await S.eval(() => ({
      title: document.querySelector('.campaign-title').innerText,
      options: Array.from(document.querySelectorAll('[data-change="campaign-switch"] option')).map(o => o.innerText),
      clocks: document.querySelectorAll('.clock-card').length,
      threads: document.querySelectorAll('.thread-item').length,
      npcs: document.querySelectorAll('.npc-card').length,
      sessions: document.querySelectorAll('.session-item').length,
      emptyCards: document.querySelectorAll('#page .soft-empty').length
    })));
    await S.click('[data-action="campaign-item-new"][data-kind="clock"]');
    await S.waitFor("document.querySelector('#camp-item-name')");
    await S.setValue('#camp-item-name', '新战役命刻', 'input');
    await S.setValue('#camp-item-segments', '4', 'input');
    await S.setValue('#camp-item-filled', '1', 'input');
    await S.click('[data-action="campaign-item-save"]');
    await S.sleep(320);
    await S.reload();
    await S.waitFor("document.querySelector('#page .hero-banner, .campaign-hero')");
    await S.sleep(350);
    console.log('AFTER RELOAD', await S.eval(() => ({
      page: (document.querySelector('.nav-item.active') || {}).dataset ? document.querySelector('.nav-item.active').dataset.page : '?',
      campaign: (document.querySelector('.campaign-pill-name') || {}).innerText || '',
      clockText: (document.querySelector('.clock-card .clock-name') || {}).innerText || ''
    })));
    await S.click('.nav-item[data-page="campaign"]');
    await S.waitFor("document.querySelector('.campaign-hero')");
    console.log('CAMPAIGN AFTER RELOAD', await S.eval(() => ({
      title: document.querySelector('.campaign-title').innerText,
      clocks: Array.from(document.querySelectorAll('.clock-card .clock-name')).map(e => e.innerText),
      filled: Array.from(document.querySelectorAll('.clock-card')).map(c => c.querySelectorAll('.clock-seg.filled').length)
    })));

    // Delete the QA campaign.
    await S.click('[data-action="campaign-delete"]');
    await acceptConfirm();
    console.log('CAMPAIGN DELETED', await S.eval(() => ({
      title: (document.querySelector('.campaign-title') || {}).innerText || '',
      options: Array.from(document.querySelectorAll('[data-change="campaign-switch"] option')).map(o => o.innerText),
      campaigns: document.querySelectorAll('.campaign-hero').length
    })));
    console.log('SHOT', await S.shot('campaign-flow-final', { fullPage: true }));
    console.log('ERRORS', JSON.stringify(S.errors));
    console.log('CONSOLE', JSON.stringify(S.consoleErrors));
    if (S.errors.length || S.consoleErrors.length) process.exitCode = 1;
  } catch (err) {
    console.error('CAMPAIGN FLOW FAILED', err);
    console.error('ERRORS', JSON.stringify(S.errors, null, 2));
    try { console.log('SHOT-ERR', await S.shot('campaign-flow-error', { fullPage: true })); } catch (e) {}
    process.exitCode = 1;
  } finally {
    await S.close();
  }
})();
