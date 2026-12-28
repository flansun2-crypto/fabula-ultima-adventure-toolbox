'use strict';

/*
 * 设计工坊（魔物 / NPC）端到端：
 *   设计页入口 → 随机灵感 → 编辑草稿与实时预览 → 保存 / 重载后仍在 → 资料库、冲突准备可用；
 *   编辑 / 复制 / 删除自制魔物；战役 NPC 弹窗里的设计字段（点路径）、设计工坊保存与战役卡联动；
 *   桌面与手机布局（无横向溢出）。
 */
const path = require('path');
const fs = require('fs');
const { createSession, sleep } = require('./lib');

const SHOTS = path.join(__dirname, 'shots');
if (!fs.existsSync(SHOTS)) fs.mkdirSync(SHOTS, { recursive: true });

function assert(cond, msg, extra) {
  if (!cond) throw new Error('ASSERT: ' + msg + (extra !== undefined ? (' — ' + JSON.stringify(extra)) : ''));
}

async function main() {
  const s = await createSession({ name: 'design', viewport: { width: 1360, height: 900, mobile: false } });
  const shot = async (name, fullPage) => {
    const file = await s.shot(name, fullPage ? { fullPage: true } : {});
    console.log('   shot ' + path.basename(file) + (fullPage ? ' (full page)' : ''));
  };
  const pageText = () => s.eval(() => (document.querySelector('#page') || {}).innerText || '');
  const state = () => s.eval(() => window.FUApp.getState());

  try {
    await s.navigate(s.url);
    await s.waitFor('window.FUApp && document.querySelector(".nav-item")');
    assert(s.errors.length === 0, 'boot page errors', s.errors);

    /* ---------------- 1. 入口与设计页 ---------------- */
    const nav = await s.eval(() => {
      const btn = document.querySelector('button.nav-item[data-page="design"]');
      return { exists: !!btn, label: btn ? btn.getAttribute('aria-label') : '' };
    });
    assert(nav.exists && nav.label === '设计工坊', 'design nav entry', nav);
    await s.click('button.nav-item[data-page="design"]');
    await s.waitFor('!!document.querySelector(".design-grid")');
    const page1 = await s.eval(() => ({
      title: document.querySelector('#page .page-title') ? document.querySelector('#page .page-title').textContent.trim() : '',
      tabs: [...document.querySelectorAll('.design-tabs .tab')].map(t => t.innerText.replace(/\s+/g, ' ').trim()),
      activeTab: (document.querySelector('.design-tabs .tab.active') || {}).innerText || '',
      form: !!document.querySelector('.design-form-card'),
      preview: !!document.querySelector('#design-mob-preview'),
      saved: !!document.querySelector('.design-saved-card')
    }));
    assert(page1.title === '设计工坊', 'design page title', page1.title);
    assert(page1.tabs.length === 3 && page1.tabs[0].indexOf('魔物') >= 0 && page1.tabs[1].indexOf('NPC') >= 0 && page1.tabs[2].indexOf('奇能') >= 0, 'design tabs', page1.tabs);
    assert(page1.activeTab.indexOf('魔物') >= 0 && page1.form && page1.preview && page1.saved, 'mob column visible', page1);
    console.log('ok - design entry, left form + right live preview');

    /* ---------------- 2. 随机灵感与草稿编辑 ---------------- */
    await s.click('[data-action="design-mob-roll"]');
    await sleep(200);
    const rolled = await s.eval(() => ({
      name: document.querySelector('#design-mob-name').value,
      preview: document.querySelector('.design-preview-name').textContent.trim(),
      level: document.querySelector('#design-mob-level').value,
      species: document.querySelector('#design-mob-species') ? document.querySelector('#design-mob-species').value : '',
      attacks: document.querySelectorAll('.design-attack').length,
      stats: [...document.querySelectorAll('.design-preview-card .mob-stat b')].map(e => e.textContent.trim()),
      status: (document.querySelector('.design-ok') || document.querySelector('.design-warnings') || {}).textContent || ''
    }));
    assert(rolled.name && rolled.name === rolled.preview, 'roll fills name and preview', rolled);
    assert(['5', '10', '15', '20'].indexOf(rolled.level) >= 0, 'rolled level is a rulebook tier', rolled.level);
    assert(rolled.attacks >= 1 && rolled.stats.length === 6, 'rolled draft has attacks and 6 stats', rolled);
    assert(rolled.status.length > 0, 'range guard or comparison shown', rolled);

    // 改名字 → 右侧实时预览跟着变
    await s.setValue('#design-mob-name', '自拟守夜犬');
    const liveName = await s.eval(() => document.querySelector('.design-preview-name').textContent.trim());
    assert(liveName === '自拟守夜犬', 'live preview follows name input', liveName);
    // 改等级与先攻、描述 → 预览数值刷新
    await s.setValue('#design-mob-level', '10', 'change');
    await s.setValue('#design-mob-init', '11');
    await s.setValue('#design-mob-description', '它只会在夜里出现，沿着你白天走过的那条路跟上来。');
    const live2 = await s.eval(() => ({
      lv: document.querySelector('.design-preview-card .mob-level').textContent.trim(),
      meta: document.querySelector('.design-preview-card .entry-sub').textContent.trim(),
      desc: document.querySelector('.design-preview-card .entry-desc') ? document.querySelector('.design-preview-card .entry-desc').textContent.trim() : '',
      init: [...document.querySelectorAll('.design-preview-card .mob-stat')].map(x => x.textContent.trim()).filter(t => t.indexOf('先攻') === 0)[0] || '',
      warns: [...document.querySelectorAll('.design-warnings li')].map(li => li.textContent.trim()),
      ok: (document.querySelector('.design-ok') || {}).textContent || ''
    }));
    assert(live2.lv === 'Lv.10', 'preview follows level select', live2.lv);
    assert(live2.meta.indexOf('Lv') < 0 && live2.desc.indexOf('夜') >= 0, 'preview meta/desc follow inputs', live2);
    assert(live2.init.indexOf('11') >= 0, 'preview init follows input', live2.init);
    assert(live2.warns.length + live2.ok.length > 0, 'range guard compares against same-level samples', live2);
    console.log('ok - roll draft, live preview, level/ref guard (' + live2.warns.length + ' warning(s))');

    // 加一条攻击再删掉
    const attacksBefore = await s.eval(() => document.querySelectorAll('.design-attack').length);
    await s.click('[data-action="design-mob-add-attack"]');
    const attacksAfterAdd = await s.eval(() => document.querySelectorAll('.design-attack').length);
    assert(attacksAfterAdd === attacksBefore + 1, 'add attack appends a block', { attacksBefore, attacksAfterAdd });
    await s.eval(() => {
      const list = [...document.querySelectorAll('.design-attack')];
      const last = list[list.length - 1];
      const btn = last && last.querySelector('[data-action="design-mob-remove-attack"]');
      if (btn) btn.click();
    });
    await sleep(200);
    const attacksAfterRemove = await s.eval(() => document.querySelectorAll('.design-attack').length);
    assert(attacksAfterRemove === attacksBefore, 'remove attack restores the count', { attacksBefore, attacksAfterRemove });
    console.log('ok - add/remove attack rows');

    await shot('design-mob-editor.png', true);

    /* ---------------- 3. 保存魔物 ---------------- */
    await s.click('[data-action="design-mob-save"]');
    await sleep(250);
    const saved = await s.eval(() => {
      const st = window.FUApp.getState();
      return { count: st.customMobs.length, mobs: st.customMobs.map(m => ({ id: m.id, name: m.name, level: m.level, custom: m.custom, source: m.source, hasStats: !!(m.stats && m.stats.hp), page: m.page })) };
    });
    assert(saved.count === 1, 'one custom mob saved', saved);
    const mobId = saved.mobs[0].id;
    await s.eval((id) => { window.__designMobId = id; }, mobId);
    assert(saved.mobs[0].name === '自拟守夜犬' && saved.mobs[0].level === 10 && saved.mobs[0].custom === true, 'saved mob fields', saved.mobs[0]);
    assert(saved.mobs[0].hasStats, 'saved mob keeps stats', saved.mobs[0]);
    const editState = await s.eval(() => ({
      saveLabel: document.querySelector('[data-action="design-mob-save"]').innerText.replace(/\s+/g, ' ').trim(),
      savedList: document.querySelector('.design-saved-list').innerText.replace(/\s+/g, ' ').trim(),
      joinBtn: !!document.querySelector('.design-preview-actions [data-action="mob-to-setup"]')
    }));
    assert(editState.saveLabel.indexOf('保存修改') >= 0, 'after save the form enters edit mode', editState.saveLabel);
    assert(editState.savedList.indexOf('自拟守夜犬') >= 0 && editState.savedList.indexOf('Lv.10') >= 0, 'saved list shows custom mob', editState.savedList);
    assert(editState.joinBtn, 'saved preview exposes join-combat-setup button', editState.joinBtn);
    await shot('design-mob.png', true);
    console.log('ok - save custom mob, edit mode, saved list, join button');

    /* ---------------- 4. 重载后持久化 ---------------- */
    await s.reload();
    await s.waitFor('window.FUApp && document.querySelector(".nav-item")');
    await s.eval((id) => { window.__designMobId = id; }, mobId);
    const reloaded = await s.eval(() => {
      const st = window.FUApp.getState();
      return { count: st.customMobs.length, name: st.customMobs[0] ? st.customMobs[0].name : '', id: st.customMobs[0] ? st.customMobs[0].id : '' };
    });
    assert(reloaded.count === 1 && reloaded.name === '自拟守夜犬' && reloaded.id === mobId, 'custom mob survives reload (normalizeState keeps it)', reloaded);
    console.log('ok - custom mob persisted across reload');

    /* ---------------- 5. 资料库收录 + 详情弹窗 ---------------- */
    await s.click('button.nav-item[data-page="compendium"]');
    await s.waitFor('!!document.querySelector(\'[data-action="compendium-tab"][data-tab="bestiary"]\')');
    const expectedCount = await s.eval(() => window.FU_DATA.bestiary.length + (window.FUApp.getState().customMobs || []).length);
    await s.click('[data-action="compendium-tab"][data-tab="bestiary"]');
    await sleep(250);
    await s.setValue('#compendium-search', '自拟守夜犬');
    await sleep(250);
    const comp = await s.eval(() => {
      const cards = [...document.querySelectorAll('#page .entry-card')];
      const card = cards.find(c => c.getAttribute('data-mob-id') === window.__designMobId);
      const tab = document.querySelector('[data-action="compendium-tab"][data-tab="bestiary"]');
      return {
        tabCount: tab ? tab.querySelector('.tab-count').textContent.trim() : '',
        found: !!card,
        cardText: card ? card.innerText.replace(/\s+/g, ' ').trim() : '',
        total: (document.querySelector('#compendium-count') || document.querySelector('.result-meta') || {}).innerText || ''
      };
    });
    assert(comp.tabCount === String(expectedCount), 'bestiary tab count includes the custom mob', { comp: comp.tabCount, expectedCount });
    assert(comp.found, 'custom mob card appears in compendium', comp);
    assert(comp.cardText.indexOf('自拟守夜犬') >= 0 && comp.cardText.indexOf('Lv.10') >= 0, 'custom mob card content', comp.cardText);
    await shot('design-compendium.png', true);

    await s.eval((id) => {
      const card = document.querySelector('#page .entry-card[data-mob-id="' + id + '"]');
      if (card) card.click();
    }, mobId);
    await s.waitFor('!!document.querySelector("#modal-root .modal-panel")');
    const modal = await s.eval(() => ({
      kicker: (document.querySelector('#modal-root .modal-kicker') || {}).textContent || '',
      text: document.querySelector('#modal-root .modal-panel').innerText.replace(/\s+/g, ' ').trim(),
      hasEdit: !!document.querySelector('[data-action="design-edit-mob"]'),
      hasJoin: !!document.querySelector('[data-action="mob-to-setup"]'),
      editLabel: (document.querySelector('[data-action="design-edit-mob"]') || {}).innerText || ''
    }));
    assert(modal.kicker.indexOf('DESIGN') >= 0, 'custom mob modal uses DESIGN kicker', modal.kicker);
    assert(modal.text.indexOf('自拟守夜犬') >= 0 && modal.hasEdit && modal.hasJoin, 'custom mob modal has workshop edit + join buttons', modal);
    await shot('design-compendium-modal.png');
    console.log('ok - compendium lists custom mob (tab count ' + comp.tabCount + '), modal with DESIGN kicker');

    /* ---------------- 6. 加入冲突准备 + 冲突页选择器 ---------------- */
    await s.click('[data-action="mob-to-setup"]');
    await s.waitFor('!!document.querySelector("#foe-mob")');
    await sleep(200);
    const combat = await s.eval(() => ({
      title: (document.querySelector('#page .page-title') || {}).textContent || '',
      enemyList: (document.querySelector('.enemy-list') || {}).innerText || '',
      picker: [...document.querySelectorAll('#foe-mob option')].filter(o => o.textContent.indexOf('自拟守夜犬') >= 0).map(o => ({ value: o.value, text: o.textContent.trim() }))
    }));
    assert(combat.enemyList.indexOf('自拟守夜犬') >= 0, 'mob-to-setup puts custom mob into encounter list', combat.enemyList);
    assert(combat.picker.length === 1 && combat.picker[0].value === mobId, 'combat setup picker includes custom mob', combat.picker);
    await shot('design-combat-setup.png', true);
    // 清空敌人，保持后续状态干净
    await s.eval(() => {
      const btn = document.querySelector('[data-action="setup-clear-foes"]');
      if (btn) btn.click();
    });
    await sleep(200);
    console.log('ok - join encounter setup + picker contains custom mob');

    /* ---------------- 7. 编辑 / 复制 / 删除自制魔物 ---------------- */
    await s.click('button.nav-item[data-page="design"]');
    await s.waitFor('!!document.querySelector(".design-saved-list")');
    await s.eval((id) => {
      const btn = document.querySelector('[data-action="design-mob-edit"][data-id="' + id + '"]');
      if (btn) btn.click();
    }, mobId);
    await sleep(200);
    const editLoaded = await s.eval(() => ({
      name: document.querySelector('#design-mob-name').value,
      saveLabel: document.querySelector('[data-action="design-mob-save"]').innerText.replace(/\s+/g, ' ').trim(),
      active: [...document.querySelectorAll('.design-saved-item.active')].length
    }));
    assert(editLoaded.name === '自拟守夜犬' && editLoaded.saveLabel.indexOf('保存修改') >= 0 && editLoaded.active === 1, 'saved list opens mob into edit mode', editLoaded);

    await s.setValue('#design-mob-name', '自拟守夜犬·改');
    await s.click('[data-action="design-mob-save"]');
    await sleep(250);
    const afterEdit = await s.eval(() => {
      const st = window.FUApp.getState();
      return { count: st.customMobs.length, id: st.customMobs[0].id, name: st.customMobs[0].name };
    });
    assert(afterEdit.count === 1 && afterEdit.id === mobId && afterEdit.name === '自拟守夜犬·改', 'editing a custom mob updates in place', afterEdit);
    console.log('ok - edit saved mob updates in place');

    // 复制为草稿 → 另存为第二只
    await s.click('[data-action="design-mob-copy"]');
    await sleep(200);
    const copied = await s.eval(() => ({
      name: document.querySelector('#design-mob-name').value,
      saveLabel: document.querySelector('[data-action="design-mob-save"]').innerText.replace(/\s+/g, ' ').trim()
    }));
    assert(copied.name.indexOf('副本') >= 0 && copied.saveLabel.indexOf('保存魔物') >= 0, 'copy creates a new unsaved draft', copied);
    await s.click('[data-action="design-mob-save"]');
    await sleep(250);
    const two = await s.eval(() => {
      const st = window.FUApp.getState();
      return { count: st.customMobs.length, names: st.customMobs.map(m => m.name) };
    });
    assert(two.count === 2 && two.names[0] === '自拟守夜犬·改' && two.names[1].indexOf('副本') >= 0, 'copy saved as an independent mob', two);
    console.log('ok - copy draft saved as second mob');

    // 删除副本（带确认）
    const copyId = await s.eval(() => {
      const st = window.FUApp.getState();
      return st.customMobs.filter(m => m.name.indexOf('副本') >= 0)[0].id;
    });
    await s.eval((id) => {
      const btn = document.querySelector('[data-action="design-mob-delete"][data-id="' + id + '"]');
      if (btn) btn.click();
    }, copyId);
    await s.waitFor('!!document.querySelector(\'[data-action="confirm-accept"]\')');
    const confirmText = await s.eval(() => (document.querySelector('#modal-root, #confirm-root, body').innerText || '').replace(/\s+/g, ' ').trim());
    assert(confirmText.indexOf('删除自制魔物') >= 0 && confirmText.indexOf('副本') >= 0, 'delete asks for confirmation', confirmText.slice(0, 200));
    await s.click('[data-action="confirm-accept"]');
    await sleep(250);
    const afterDelete = await s.eval(() => {
      const st = window.FUApp.getState();
      return { count: st.customMobs.length, names: st.customMobs.map(m => m.name) };
    });
    assert(afterDelete.count === 1 && afterDelete.names[0] === '自拟守夜犬·改', 'delete removes only the chosen mob', afterDelete);
    console.log('ok - delete with confirm removes only the copied mob');

    /* ---------------- 8. 战役 NPC：弹窗里的设计字段 ---------------- */
    await s.click('button.nav-item[data-page="campaign"]');
    await s.waitFor('!!document.querySelector(\'[data-action="campaign-item-new"][data-kind="npc"]\')');
    const npcBefore = await s.eval(() => {
      const st = window.FUApp.getState();
      const camp = st.campaigns.filter(c => c.id === st.activeCampaignId)[0];
      return { camp: !!camp, count: camp ? camp.npcs.length : 0, activeId: st.activeCampaignId };
    });
    assert(npcBefore.camp, 'seed campaign exists', npcBefore);
    await s.click('[data-action="campaign-item-new"][data-kind="npc"]');
    await s.waitFor('!!document.querySelector("#modal-root .design-fold")');
    const modalFields = await s.eval(() => {
      const fold = document.querySelector('#modal-root .design-fold');
      return {
        foldOpen: fold.hasAttribute('open'),
        designFields: [...document.querySelectorAll('#modal-root [data-field^="design."]')].map(e => e.getAttribute('data-field')),
        speciesOptions: [...document.querySelectorAll('#modal-root [data-field="design.species"] option')].map(o => o.textContent),
        note: fold ? fold.innerText.replace(/\s+/g, ' ').trim().slice(0, 120) : ''
      };
    });
    assert(modalFields.designFields.length === 9, 'campaign NPC modal exposes all 9 design fields', modalFields.designFields);
    assert(modalFields.speciesOptions.length === 9 && modalFields.speciesOptions[0].indexOf('不设置') >= 0, 'species select options', modalFields.speciesOptions);
    assert(modalFields.foldOpen === false, 'design fold collapsed in a blank NPC modal', modalFields.foldOpen);

    await s.setValue('#camp-item-name', '试作守夜人');
    await s.setValue('#camp-item-role', '城墙更夫');
    await s.eval(() => {
      const fold = document.querySelector('#modal-root .design-fold');
      if (fold) fold.setAttribute('open', '');
    });
    await s.setValue('[data-field="design.species"]', '精灵', 'change');
    await s.setValue('[data-field="design.appearance"]', '灰白头发，总背着一只旧皮包。');
    await sleep(150);
    await shot('design-campaign-modal.png');
    await s.click('[data-action="campaign-item-save"]');
    await sleep(300);
    const npcSaved = await s.eval(() => {
      const st = window.FUApp.getState();
      const camp = st.campaigns.filter(c => c.id === st.activeCampaignId)[0];
      const npc = camp.npcs.filter(n => n.name === '试作守夜人')[0];
      return { count: camp.npcs.length, npc: npc ? { id: npc.id, role: npc.role, visible: npc.visible, design: npc.design } : null };
    });
    assert(npcSaved.count === npcBefore.count + 1 && npcSaved.npc, 'NPC saved into campaign', npcSaved);
    assert(npcSaved.npc.visible === false, 'new NPC hidden from player table by default', npcSaved.npc.visible);
    const npcId = npcSaved.npc.id;
    await s.eval((id) => { window.__designNpcId = id; }, npcId);
    assert(npcSaved.npc.design && npcSaved.npc.design.species === '精灵' && npcSaved.npc.design.appearance === '灰白头发，总背着一只旧皮包。', 'dot-path design fields reach the modal draft', npcSaved.npc.design);
    console.log('ok - campaign NPC modal: 9 design fields, dot-path draft update, save');

    /* ---------------- 9. 设计页 NPC 列表 + 编辑 + 预览 ---------------- */
    await s.click('button.nav-item[data-page="design"]');
    await s.waitFor('!!document.querySelector(".design-tabs")');
    await s.click('[data-action="design-tab"][data-tab="npc"]');
    await sleep(250);
    const npcList = await s.eval((id) => {
      const items = [...document.querySelectorAll('.design-saved-item')];
      const item = items.find(i => i.querySelector('[data-action="design-npc-edit"][data-id="' + id + '"]'));
      return {
        item: item ? item.innerText.replace(/\s+/g, ' ').trim() : '',
        meta: item ? (item.querySelector('.design-saved-meta') || {}).textContent || '' : ''
      };
    }, npcId);
    assert(npcList.item.indexOf('试作守夜人') >= 0 && npcList.meta.indexOf('2 项细节') >= 0, 'NPC design list shows saved NPC with detail count', npcList);

    await s.click('[data-action="design-npc-edit"][data-id="' + npcId + '"]');
    await sleep(200);
    const npcEdit = await s.eval(() => ({
      name: document.querySelector('#design-npc-name').value,
      role: document.querySelector('#design-npc-role').value,
      species: document.querySelector('#design-npc-species').value,
      appearance: document.querySelector('#design-npc-appearance').value,
      saveLabel: document.querySelector('[data-action="design-npc-save"]').innerText.replace(/\s+/g, ' ').trim(),
      previewName: (document.querySelector('#design-npc-preview .design-preview-name') || {}).textContent.trim(),
      previewRows: [...document.querySelectorAll('#design-npc-preview .npc-design-row')].map(r => r.innerText.replace(/\s+/g, ' ').trim())
    }));
    assert(npcEdit.name === '试作守夜人' && npcEdit.role === '城墙更夫' && npcEdit.species === '精灵' && npcEdit.appearance.indexOf('旧皮包') >= 0, 'NPC edit loads saved design', npcEdit);
    assert(npcEdit.saveLabel.indexOf('保存修改') >= 0 && npcEdit.previewName === '试作守夜人', 'NPC edit mode + preview', npcEdit);
    assert(npcEdit.previewRows.length === 2, 'NPC preview shows the 2 filled details', npcEdit.previewRows);

    await s.setValue('#design-npc-role', '城墙守夜人');
    await s.setValue('#design-npc-personality', '嘴硬心软，认定的事会一直做到底。');
    await s.setValue('#design-npc-secret', '其实很怕黑，值夜时总要带一盏灯。');
    await s.setValue('#design-npc-hook', '会请玩家陪他守一夜城门，顺便查清城墙上的抓痕。');
    await s.setValue('#design-npc-voice', '声音低，说话前习惯先清一下嗓子。');
    const liveRows = await s.eval(() => [...document.querySelectorAll('#design-npc-preview .npc-design-row')].map(r => r.innerText.replace(/\s+/g, ' ').trim()));
    assert(liveRows.some(t => t.indexOf('秘密') >= 0 && t.indexOf('清一下嗓子') < 0) && liveRows.length === 6, 'NPC live preview adds rows as fields fill', liveRows);
    await shot('design-npc-editor.png', true);
    await s.click('[data-action="design-npc-save"]');
    await sleep(300);
    const npcAfter = await s.eval((id) => {
      const st = window.FUApp.getState();
      const camp = st.campaigns.filter(c => c.id === st.activeCampaignId)[0];
      const npc = camp.npcs.filter(n => n.id === id)[0];
      return { count: camp.npcs.length, npc: npc ? { id: npc.id, name: npc.name, role: npc.role, design: npc.design } : null };
    }, npcId);
    assert(npcAfter.count === npcBefore.count + 1 && npcAfter.npc && npcAfter.npc.role === '城墙守夜人', 'NPC design save updates in place', npcAfter);
    const nd = npcAfter.npc.design || {};
    assert(nd.personality?.indexOf('嘴硬心软') >= 0 && nd.secret?.indexOf('怕黑') >= 0 && nd.hook?.indexOf('守一夜城门') >= 0 && nd.voice?.indexOf('清一下嗓子') >= 0 && nd.species === '精灵' && nd.appearance?.indexOf('旧皮包') >= 0, 'NPC design fields saved', nd);
    console.log('ok - design workshop NPC list/edit/live preview/save updates campaign NPC in place');
    await shot('design-npc.png', true);

    /* ---------------- 10. 战役卡显示设计摘要 + 跳回设计工坊 ---------------- */
    await s.click('button.nav-item[data-page="campaign"]');
    await s.waitFor('!!document.querySelector(".npc-card")');
    const card = await s.eval((id) => {
      const cards = [...document.querySelectorAll('.npc-card')];
      const el = cards.find(c => c.querySelector('[data-action="design-open-npc"][data-id="' + id + '"]'));
      return {
        found: !!el,
        cardText: el ? el.innerText.replace(/\s+/g, ' ').trim() : '',
        rows: el ? [...el.querySelectorAll('.npc-design-row')].map(r => r.innerText.replace(/\s+/g, ' ').trim()) : [],
        more: el ? (el.querySelector('.npc-design-more') || {}).textContent || '' : '',
        openLabel: el ? (el.querySelector('[data-action="design-open-npc"]') || {}).innerText || '' : ''
      };
    }, npcId);
    assert(card.found, 'campaign NPC card renders', card);
    assert(card.rows.length === 4 && card.rows[0].indexOf('种类') >= 0, 'campaign card shows first 4 design rows', card.rows);
    assert(card.more.indexOf('还有 2 项细节') >= 0, 'campaign card points to remaining details', card.more);
    assert(card.openLabel.indexOf('在工坊编辑设计') >= 0, 'card has workshop edit button', card.openLabel);
    await s.eval(() => {
      const el = document.querySelector('[data-action="design-open-npc"]');
      if (el) el.scrollIntoView({ block: 'center' });
    });
    await sleep(300);
    await shot('design-campaign-npc.png');

    await s.eval((id) => {
      const btn = document.querySelector('.npc-card [data-action="design-open-npc"][data-id="' + id + '"]');
      if (btn) btn.click();
    }, npcId);
    await s.waitFor('!!document.querySelector("#design-npc-name")');
    const jumped = await s.eval(() => ({
      name: document.querySelector('#design-npc-name').value,
      role: document.querySelector('#design-npc-role').value,
      activeTab: (document.querySelector('.design-tabs .tab.active') || {}).innerText || '',
      saveLabel: document.querySelector('[data-action="design-npc-save"]').innerText.replace(/\s+/g, ' ').trim()
    }));
    assert(jumped.name === '试作守夜人' && jumped.role === '城墙守夜人' && jumped.activeTab.indexOf('NPC') >= 0 && jumped.saveLabel.indexOf('保存修改') >= 0, 'campaign card button jumps into workshop NPC edit', jumped);
    console.log('ok - campaign NPC card shows design summary and jumps back to workshop');

    /* ---------------- 11. 战役弹窗完整编辑已有设计（折叠展开 + 回写） ---------------- */
    await s.click('button.nav-item[data-page="campaign"]');
    await s.waitFor('!!document.querySelector(".npc-card")');
    await s.eval((id) => {
      const btn = document.querySelector('[data-action="campaign-item-edit"][data-kind="npc"][data-id="' + id + '"]');
      if (btn) btn.click();
    }, npcId);
    await s.waitFor('!!document.querySelector("#modal-root .design-fold")');
    const editModal = await s.eval(() => {
      const fold = document.querySelector('#modal-root .design-fold');
      return {
        foldOpen: fold.hasAttribute('open'),
        appearance: document.querySelector('#modal-root [data-field="design.appearance"]').value,
        secret: document.querySelector('#modal-root [data-field="design.secret"]').value,
        hook: document.querySelector('#modal-root [data-field="design.hook"]').value,
        species: document.querySelector('#modal-root [data-field="design.species"]').value
      };
    });
    assert(editModal.foldOpen === true, 'fold opens when the NPC already has design details', editModal.foldOpen);
    assert(editModal.appearance.indexOf('旧皮包') >= 0 && editModal.secret.indexOf('怕黑') >= 0 && editModal.hook.indexOf('守一夜城门') >= 0 && editModal.species === '精灵', 'modal loads saved design values', editModal);
    await s.setValue('[data-field="design.appearance"]', '灰白头发，旧皮包换成了新的，上面绣着一盏小灯。');
    await s.setValue('[data-field="design.want"]', '想查清城墙抓痕的来源。');
    await s.click('[data-action="campaign-item-save"]');
    await sleep(300);
    const roundTrip = await s.eval(() => {
      const st = window.FUApp.getState();
      const camp = st.campaigns.filter(c => c.id === st.activeCampaignId)[0];
      const npc = camp.npcs.filter(n => n.name === '试作守夜人')[0];
      return { count: camp.npcs.length, design: npc ? npc.design : null };
    });
    assert(roundTrip.count === npcBefore.count + 1 && roundTrip.design.appearance.indexOf('小灯') >= 0 && roundTrip.design.want.indexOf('抓痕') >= 0, 'modal save writes design fields back without duplicating', roundTrip);
    assert(roundTrip.design.personality?.indexOf('嘴硬心软') >= 0 && roundTrip.design.secret?.indexOf('怕黑') >= 0 && roundTrip.design.hook?.indexOf('守一夜城门') >= 0, 'modal save keeps untouched design fields', roundTrip.design);
    console.log('ok - campaign edit modal opens with saved design and writes back');

    /* ---------------- 12. 奇能设计手册与草稿 ---------------- */
    await s.click('button.nav-item[data-page="design"]');
    await s.waitFor('!!document.querySelector(".design-tabs")');
    await s.click('[data-action="design-tab"][data-tab="quirk"]');
    await sleep(200);
    const quirkInitial = await s.eval(() => ({
      activeTab: (document.querySelector('.design-tabs .tab.active') || {}).innerText.replace(/\s+/g, ' ').trim(),
      tabs: [...document.querySelectorAll('.design-tabs .tab')].map(t => t.innerText.replace(/\s+/g, ' ').trim()),
      handbook: (document.querySelector('.quirk-guide') || {}).innerText || '',
      hasForm: !!document.querySelector('#design-quirk-name'),
      previewName: (document.querySelector('#design-quirk-preview .design-preview-name') || {}).textContent || ''
    }));
    assert(quirkInitial.tabs.length === 3 && quirkInitial.activeTab.indexOf('奇能') >= 0, 'quirk tab active', quirkInitial.activeTab);
    assert(quirkInitial.tabs[2].indexOf('46') >= 0, 'quirk tab shows sample count', quirkInitial.tabs);
    assert(quirkInitial.handbook.indexOf('金手指') >= 0 && quirkInitial.handbook.indexOf('+4') >= 0 && quirkInitial.handbook.indexOf('六格模板') >= 0 && quirkInitial.handbook.indexOf('面板参考分怎么算') >= 0 && quirkInitial.handbook.indexOf('非官方') >= 0, 'quirk handbook content', quirkInitial.handbook.slice(0, 120));
    assert(quirkInitial.hasForm && quirkInitial.previewName === '未命名奇能', 'quirk draft form + preview', quirkInitial);
    console.log('ok - quirk tab: handbook + draft form + preview');

    await s.setValue('#design-quirk-name', '被雨淋湿的骑士');
    await s.setValue('#design-quirk-concept', '你曾在暴雨里守住一座桥，从此雨停之前都听得见桥下的低语。');
    await s.setValue('#design-quirk-questions', '你守的是哪座桥？\n桥下低语想让你做什么？');
    await s.setValue('#design-quirk-mechanic', '每场游戏限一次，在雨中你可以重掷一次检定。');
    await s.setValue('#design-quirk-cost', '每次重掷后，GM 可以给你 1 点物语点，让低语提出一个要求。');
    await sleep(120);
    const q1 = await s.eval(() => ({
      name: (document.querySelector('#design-quirk-preview .design-preview-name') || {}).textContent || '',
      qs: [...document.querySelectorAll('#design-quirk-preview .quirk-questions li')].map(l => l.textContent),
      warns: [...document.querySelectorAll('#design-quirk-preview .design-warnings li')].map(l => l.textContent),
      sections: [...document.querySelectorAll('#design-quirk-preview .quirk-preview-sec h4')].map(h => h.textContent)
    }));
    assert(q1.name === '被雨淋湿的骑士' && q1.qs.length === 2 && q1.qs[1].indexOf('低语') >= 0, 'quirk live preview follows inputs', q1);
    assert(q1.warns.some(w => w.indexOf('终局与成长') >= 0), 'missing section warning shown', q1.warns);
    await s.setValue('#design-quirk-ending', '当低语得到回答时，你可以失去这项奇能，换一个英雄技能。');
    await sleep(150);
    const q2 = await s.eval(() => ({
      warns: [...document.querySelectorAll('#design-quirk-preview .design-warnings li')].map(l => l.textContent),
      ok: (document.querySelector('#design-quirk-preview .design-ok') || {}).textContent || '',
      panel: (document.querySelector('#design-quirk-preview .quirk-panel-sec') || {}).innerText || '',
      net: (document.querySelector('#design-quirk-preview .qp-net') || {}).textContent || '',
      verdict: (document.querySelector('#design-quirk-preview .qp-verdict') || {}).textContent || '',
      dims: document.querySelectorAll('#design-quirk-preview .qp-dim').length,
      hits: [...document.querySelectorAll('#design-quirk-preview .qp-hits li')].map(l => l.textContent)
    }));
    assert(q2.warns.length === 0 && q2.ok.indexOf('六格都写了') >= 0, 'complete quirk draft shows no warnings', q2);
    assert(q2.panel.indexOf('强度参考分') >= 0 && q2.panel.indexOf('非官方') >= 0 && q2.net === '2' && q2.verdict.indexOf('偏保守') >= 0, 'quirk panel shows score + verdict', q2);
    assert(q2.dims === 4 && q2.hits.length === 4 && q2.hits.some(h => h.indexOf('重掷') >= 0) && q2.hits.some(h => h.indexOf('限次') >= 0) && q2.hits.some(h => h.indexOf('英雄技能') >= 0) && q2.hits.some(h => h.indexOf('失去奇能') >= 0), 'quirk panel dims + hit list', q2.hits);
    await shot('design-quirk-editor.png', true);

    await s.eval(() => {
      window.__fuCopied = '';
      try {
        Object.defineProperty(navigator, 'clipboard', {
          configurable: true,
          value: { writeText: function (t) { window.__fuCopied = t; return Promise.resolve(); } }
        });
      } catch (e) {}
    });
    await s.click('[data-action="design-quirk-copy"]');
    await sleep(250);
    const quirkCopy = await s.eval(() => ({
      text: window.__fuCopied || '',
      toast: (document.querySelector('.toast') || {}).innerText || ''
    }));
    assert(quirkCopy.text.indexOf('【奇能 · 被雨淋湿的骑士】') === 0 && quirkCopy.text.indexOf('1. 你守的是哪座桥？') >= 0 && quirkCopy.text.indexOf('终局与成长：') >= 0, 'copy builds the quirk text', quirkCopy.text.slice(0, 120));
    assert(quirkCopy.toast.indexOf('已复制奇能文本') >= 0, 'copy shows success toast', quirkCopy.toast);
    console.log('ok - quirk draft preview, warnings, and copy');

    await s.click('[data-action="design-quirk-browse"]');
    await s.waitFor('!!document.querySelector("#compendium-list")');
    const browse = await s.eval(() => ({
      active: (document.querySelector('.compendium-tabs .tab.active') || {}).innerText.replace(/\s+/g, ' ').trim(),
      search: (document.querySelector('#compendium-search') || {}).value || ''
    }));
    assert(browse.active.indexOf('技能与奇能') >= 0 && browse.search === '', 'quirk samples button opens compendium skills tab', browse);
    await s.click('button.nav-item[data-page="design"]');
    await s.waitFor('!!document.querySelector(".design-tabs")');
    const backToQuirk = await s.eval(() => (document.querySelector('.design-tabs .tab.active') || {}).innerText.replace(/\s+/g, ' ').trim());
    assert(backToQuirk.indexOf('奇能') >= 0, 'returning to design keeps the quirk tab', backToQuirk);
    console.log('ok - quirk samples link opens compendium and returns to the quirk tab');

    await s.click('[data-action="design-quirk-new"]');
    await sleep(200);
    const quirkClearAsk = await s.eval(() => ({
      confirm: !!document.querySelector('[data-action="confirm-accept"]'),
      text: (document.body.innerText || '').replace(/\s+/g, ' ')
    }));
    assert(quirkClearAsk.confirm && quirkClearAsk.text.indexOf('清空奇能草稿') >= 0, 'clearing a dirty quirk draft asks first', quirkClearAsk.text.slice(0, 120));
    await s.click('[data-action="confirm-cancel"]');
    await sleep(150);
    const quirkKept = await s.eval(() => document.querySelector('#design-quirk-name').value);
    assert(quirkKept === '被雨淋湿的骑士', 'cancel keeps the quirk draft', quirkKept);
    await s.click('[data-action="design-quirk-new"]');
    await sleep(150);
    await s.click('[data-action="confirm-accept"]');
    await sleep(200);
    const quirkCleared = await s.eval(() => ({
      name: document.querySelector('#design-quirk-name').value,
      previewName: (document.querySelector('#design-quirk-preview .design-preview-name') || {}).textContent || ''
    }));
    assert(quirkCleared.name === '' && quirkCleared.previewName === '未命名奇能', 'confirm clears the quirk draft', quirkCleared);
    console.log('ok - dirty quirk draft confirm (cancel keeps / accept clears)');

    /* ---------------- 13. 手机布局 ---------------- */
    await s.setViewport({ width: 390, height: 844, mobile: true });
    await s.click('button.nav-item[data-page="design"]');
    await s.waitFor('!!document.querySelector(".design-grid")');
    const mobTab = await s.eval(() => document.querySelector('.design-tabs .tab.active').innerText.replace(/\s+/g, ' ').trim());
    if (mobTab.indexOf('魔物') < 0) { await s.click('[data-action="design-tab"][data-tab="mob"]'); await sleep(200); }
    await sleep(250);
    const mobileMob = await s.eval(() => ({
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      cols: getComputedStyle(document.querySelector('.design-grid')).gridTemplateColumns.split(' ').length,
      sticky: getComputedStyle(document.querySelector('.design-side > div')).position
    }));
    await shot('design-mob-mobile.png');
    await s.click('[data-action="design-tab"][data-tab="npc"]');
    await sleep(250);
    const mobileNpc = await s.eval(() => ({ overflow: document.documentElement.scrollWidth - window.innerWidth }));
    await shot('design-npc-mobile.png');
    await s.click('[data-action="design-tab"][data-tab="quirk"]');
    await sleep(250);
    const mobileQuirk = await s.eval(() => ({
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      cols: getComputedStyle(document.querySelector('.design-grid')).gridTemplateColumns.split(' ').length,
      sticky: getComputedStyle(document.querySelector('.design-side > div')).position
    }));
    await shot('design-quirk-mobile.png');
    await s.setValue('#design-quirk-name', '雨中的守桥人');
    await s.setValue('#design-quirk-concept', '你在雨中守着一座桥，听桥下的低语。');
    await s.setValue('#design-quirk-questions', '桥为何而守？\n雨停之后你去哪？');
    await s.setValue('#design-quirk-mechanic', '每场游戏限一次，你可以在雨中重掷一次检定。');
    await s.setValue('#design-quirk-cost', '每次重掷后，GM 可以给你 1 点物语点，让低语提出一个要求。');
    await s.setValue('#design-quirk-ending', '当低语得到回答时，你可以失去这项奇能，换一个英雄技能。');
    await sleep(200);
    await s.eval(() => { const el = document.querySelector('#design-quirk-preview'); if (el) el.scrollIntoView({ block: 'start' }); });
    await sleep(150);
    await shot('design-quirk-panel-mobile.png');
    const mobileQuirkPanel = await s.eval(() => ({
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      net: (document.querySelector('#design-quirk-preview .qp-net') || {}).textContent || '',
      verdict: (document.querySelector('#design-quirk-preview .qp-verdict') || {}).textContent || ''
    }));
    assert(mobileQuirkPanel.overflow <= 1 && mobileQuirkPanel.net !== '' && mobileQuirkPanel.verdict !== '', 'mobile quirk panel shows score without overflow', mobileQuirkPanel);
    assert(mobileMob.overflow <= 1 && mobileNpc.overflow <= 1 && mobileQuirk.overflow <= 1, 'mobile design page has no horizontal overflow', { mobileMob, mobileNpc, mobileQuirk });
    assert(mobileMob.cols === 1 && mobileMob.sticky === 'static', 'mobile layout stacks the columns and un-sticks the preview', mobileMob);
    assert(mobileQuirk.cols === 1 && mobileQuirk.sticky === 'static', 'mobile quirk layout stacks columns too', mobileQuirk);
    await s.setViewport({ width: 1360, height: 900, mobile: false });
    console.log('ok - mobile layout (single column, no overflow)');

    /* ---------------- 14. 脏草稿重掷需确认 ---------------- */
    await s.click('[data-action="design-tab"][data-tab="mob"]');
    await sleep(200);
    await s.setValue('#design-mob-name', '临时草稿·不要保存');
    await s.click('[data-action="design-mob-roll"]');
    await sleep(200);
    const asked = await s.eval(() => ({
      confirm: !!document.querySelector('[data-action="confirm-accept"]'),
      text: (document.querySelector('[data-action="confirm-accept"]') ? document.body.innerText : '').replace(/\s+/g, ' ')
    }));
    assert(asked.confirm, 'rolling over a dirty draft asks for confirmation', asked);
    await s.click('[data-action="confirm-cancel"]');
    await sleep(200);
    const stillDirty = await s.eval(() => document.querySelector('#design-mob-name').value);
    assert(stillDirty === '临时草稿·不要保存', 'cancel keeps the dirty draft untouched', stillDirty);
    await s.click('[data-action="design-mob-roll"]');
    await sleep(200);
    if (await s.eval(() => !!document.querySelector('[data-action="confirm-accept"]'))) {
      await s.click('[data-action="confirm-accept"]');
      await sleep(200);
    }
    const rerolled = await s.eval(() => document.querySelector('#design-mob-name').value);
    assert(rerolled !== '临时草稿·不要保存' && rerolled.length > 0, 'accept replaces the draft with a fresh roll', rerolled);
    console.log('ok - dirty draft confirm on reroll (cancel keeps / accept replaces)');

    /* ---------------- 15. 无报错 ---------------- */
    assert(s.errors.length === 0, 'page errors', s.errors);
    assert(s.consoleErrors.length === 0, 'console errors', s.consoleErrors);
    console.log('\nDESIGN FLOW OK');
  } finally {
    try { await s.close(); } catch (e) {}
  }
}

main().catch((err) => {
  console.error('\nDESIGN FLOW FAILED');
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
