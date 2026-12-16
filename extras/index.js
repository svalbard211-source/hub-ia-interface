// AI Hub Extras: loaded once by the main window of the host app (see install/).
// Adds: AI tab group in the sidebar, split screen with a checkbox picker, Ctrl+Tab screen switcher,
// back/forward between screens, floating windows for links (links.js), and per-app address memory.
// Everything is stored in the window's localStorage under keys starting with "hx-".
// Apps are always stored by their id (names can change, and two apps can have the same name).
'use strict';
(function boot() {
  if (!document.body) return document.addEventListener('DOMContentLoaded', boot, { once: true });
  if (window.__hubExtras) return;
  window.__hubExtras = true;

  const req = window.require || require;
  const path = req('path');
  const T = req(path.join(__dirname, 'i18n.js'));

  // Services whose name or recipe looks like an AI chat go into the "AI" group on first run.
  const AI_PATTERN = /claude|chatgpt|openai|gemini|mistral|le chat|perplexity|copilot|deepseek|grok|qwen|\bpoe\b|huggingchat|meta ai/i;

  const F = () => window.ferdium;
  const settings = () => F() && F().stores.settings.app;
  const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const write = (k, v) => localStorage.setItem(k, JSON.stringify(v));
  const all = () => F().stores.services.all; // every app, in every workspace
  const services = () => F().stores.services.allDisplayed; // the apps the sidebar shows now
  const byId = id => all().find(s => s.id === id);
  const nameOf = id => byId(id)?.name || '';
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const tabOf = id => document.querySelector(`.sidebar__services .tab-item[data-hx-id="${CSS.escape(id)}"]`);
  const iconOf = id => tabOf(id)?.querySelector('img')?.src || '';
  const isAI = s => AI_PATTERN.test(s.name || '') || AI_PATTERN.test(s.recipe?.id || '');
  const groupName = (id, g) => g.name || T(id === 'ai' ? 'aiGroup' : 'group');

  // One-time migration: older versions stored apps by name. Returns true once the data uses ids.
  function ready() {
    if (!F()) return false;
    if (localStorage.getItem('hx-ids')) return true;
    const KEYS = ['hx-split', 'hx-screens', 'hx-addresses', 'hx-layout'];
    const list = all(), r = F().stores.services.allServicesRequest;
    if (KEYS.some(k => localStorage.getItem(k) != null) && !list.length && !(r && r.wasExecuted && !r.isExecuting)) return false;
    const idOf = n => list.find(s => s.name === n)?.id;
    const ids = names => [...new Set(names.map(idOf).filter(Boolean))];
    const split = read('hx-split', null);
    if (Array.isArray(split)) write('hx-split', ids(split));
    const screens = read('hx-screens', null);
    if (Array.isArray(screens)) write('hx-screens', screens.map(k => { const l = ids(k.slice(2).split('|')); return l.length ? k.slice(0, 2) + l.join('|') : null; }).filter(Boolean));
    const addr = read('hx-addresses', null);
    if (addr && typeof addr === 'object') { const o = {}; for (const [n, u] of Object.entries(addr)) { const id = idOf(n); if (id && !o[id]) o[id] = u; } write('hx-addresses', o); }
    const d = read('hx-layout', null);
    if (d && d.order && d.groups) {
      for (const [id, g] of Object.entries(d.groups)) { g.members = ids(g.members || []); if (id === 'ai' && g.name === 'AI') g.name = null; }
      d.order = [...new Set(d.order.map(e => e.startsWith('n:') ? (idOf(e.slice(2)) ? 'n:' + idOf(e.slice(2)) : null) : e).filter(Boolean))];
      write('hx-layout', d);
    }
    localStorage.setItem('hx-ids', '1');
    return true;
  }

  // Split selection: the apps shown side by side (ids). Defaults to the first two AI apps.
  const selection = () => {
    const saved = read('hx-split', null);
    return (saved || services().filter(isAI).slice(0, 2).map(s => s.id)).filter(id => byId(id));
  };
  const keepSelection = ids => write('hx-split', inOrder(ids));
  const isShown = id => services().some(s => s.id === id);
  // Hook run just before the screen changes (set by the screen switcher, to capture a preview).
  let beforeChange = () => { };

  const css = document.createElement('style');
  css.textContent = `
  #hx-pop{position:fixed;z-index:99999;height:auto!important;bottom:auto;max-height:75vh;overflow-y:auto;background:#26272b;color:#e8e8ea;border:1px solid #3a3b40;border-radius:10px;padding:10px;width:220px;font:14px system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.45)}
  #hx-pop .hint{padding:2px 6px 8px;color:#a9aab0;font-size:12px}
  #hx-pop label{display:flex;align-items:center;gap:10px;padding:5px 6px;border-radius:6px;cursor:pointer}
  #hx-pop label:hover,#hx-pop .row:hover{background:#323338}
  #hx-pop label img{width:18px;height:18px;border-radius:4px;object-fit:contain}
  #hx-pop input[type=checkbox]{width:16px;height:16px;accent-color:#7367F0}
  #hx-pop .go{margin-top:8px;width:100%;padding:8px;border:0;border-radius:6px;background:#7367F0;color:#fff;font:inherit;cursor:pointer}
  #hx-pop .go:disabled{opacity:.4;cursor:default}
  #hx-pop input.name{width:100%;box-sizing:border-box;padding:7px 8px;border:1px solid #4a4b52;border-radius:6px;background:#1c1d20;color:#e8e8ea;font:inherit;outline:0}
  #hx-pop .row{padding:7px 8px;border-radius:6px;cursor:pointer}
  #hx-hide{display:flex;align-items:center;justify-content:center;width:100%;height:30px;margin:4px 0 2px;border:0;background:none;color:#a9aab0;cursor:pointer;flex:0 0 auto}
  #hx-hide:hover{color:#fff}
  body.hx-nobar .sidebar{width:26px!important;min-width:26px!important}
  body.hx-nobar .sidebar>*:not(#hx-hide):not(.react-tooltip):not([role=tooltip]){display:none!important}
  .sidebar__button--split-mode-toggle{position:relative}
  #hx-arrow{position:absolute;right:2px;top:50%;transform:translateY(-50%);width:16px;height:22px;display:flex;align-items:center;justify-content:center;border-radius:4px;color:#a9aab0;cursor:pointer}
  #hx-arrow:hover{background:#3a3b40;color:#fff}
  .tab-item.hx-in-split,.hx-group.hx-in-split{box-shadow:inset 3px 0 0 #7367F0;background:rgba(115,103,240,.14)}
  .tab-item.hx-out,.tab-item.hx-folded{display:none!important}
  .sidebar__services ul.tabs{display:flex;flex-direction:column}
  .tab-item{position:relative}
  .tab-item.hx-member{background:rgba(115,103,240,.11)}
  .tab-item.hx-member.hx-last{border-radius:0 0 12px 12px;margin-bottom:4px}
  .hx-group{list-style:none;flex:0 0 auto;display:flex;align-items:center;justify-content:center;height:var(--hx-h,48px);cursor:pointer;position:relative}
  .hx-group .box{width:34px;height:34px;border-radius:10px;background:rgba(127,127,127,.18);display:grid;grid-template-columns:1fr 1fr;gap:2px;padding:4px;box-sizing:border-box}
  .hx-group .box img{width:100%;height:100%;object-fit:contain;border-radius:3px}
  .hx-group .folder{display:none;color:#a59cf7}
  .hx-group.open{background:rgba(115,103,240,.11);border-radius:12px 12px 0 0;margin-top:4px}
  .hx-group.open .box{display:none}
  .hx-group.open .folder{display:block}
  .hx-group:hover .box{background:rgba(127,127,127,.3)}
  #hx-ghost{position:fixed;z-index:99999;pointer-events:none;width:34px;height:34px;opacity:.85;transform:translate(-50%,-50%)}
  #hx-ghost img{width:100%;height:100%;object-fit:contain;border-radius:8px}
  body.hx-dragging,body.hx-dragging *{cursor:grabbing!important}
  .hx-source{opacity:.35}
  .hx-before{box-shadow:inset 0 3px 0 #a59cf7!important}
  .hx-after{box-shadow:inset 0 -3px 0 #a59cf7!important}
  .hx-merge .box,.tab-item.hx-merge{outline:2px solid #a59cf7;outline-offset:-3px;border-radius:12px}
  body.mode__split .services .services__webview{flex:1 1 0!important;min-width:0}
  body.mode__split .services .services__webview.is-active{box-shadow:inset 0 0 0 1px rgba(115,103,240,.55)}`;
  document.head.appendChild(css);

  // ---------- Sidebar layout: order of icons and groups ----------
  // layout.order: entries "n:<service id>" or "g:<group id>". Groups hold service ids.
  // The layout covers every app of every workspace: apps hidden by a workspace keep their place.
  function layout() {
    const list = all();
    const d = read('hx-layout', null) || { order: [], groups: {} };
    if (!list.length) return d; // apps not loaded yet: keep the saved layout as it is
    const exists = new Set(list.map(s => s.id));
    for (const [id, g] of Object.entries(d.groups)) {
      g.members = g.members.filter(m => exists.has(m));
      if (!g.members.length) delete d.groups[id];
    }
    d.order = d.order.filter(e => e.startsWith('g:') ? d.groups[e.slice(2)] : exists.has(e.slice(2)));
    for (const id of Object.keys(d.groups)) if (!d.order.includes('g:' + id)) d.order.push('g:' + id);
    let changed = false;
    // First run: the AI apps (at least two) are put together in an "AI" group, once.
    if (!localStorage.getItem('hx-ai-group')) {
      const ai = list.filter(isAI).map(s => s.id).filter(id => !groupOf(d, id));
      if (ai.length >= 2) {
        localStorage.setItem('hx-ai-group', '1');
        d.order = d.order.filter(e => !ai.includes(e.slice(2)));
        d.groups.ai = { name: null, members: ai, open: true }; d.order.unshift('g:ai'); changed = true;
      }
    }
    // A new app goes at the end, in the host app's order. A new AI app joins the AI group, if it still exists.
    for (const s of list) {
      if (d.order.includes('n:' + s.id) || groupOf(d, s.id)) continue;
      if (d.groups.ai && isAI(s)) d.groups.ai.members.push(s.id); else d.order.push('n:' + s.id);
      changed = true;
    }
    if (changed) write('hx-layout', d);
    return d;
  }
  function saveLayout(d) { write('hx-layout', d); apply(); }
  const groupOf = (d, id) => Object.keys(d.groups).find(g => d.groups[g].members.includes(id)) || null;
  function detach(d, n) {
    d.order = d.order.filter(e => e !== 'n:' + n);
    for (const [id, g] of Object.entries(d.groups)) {
      g.members = g.members.filter(m => m !== n);
      if (!g.members.length) { delete d.groups[id]; d.order = d.order.filter(e => e !== 'g:' + id); }
    }
  }
  function insert(list, ref, val, after) {
    const i = list.indexOf(ref);
    if (i < 0) list.push(val); else list.splice(i + (after ? 1 : 0), 0, val);
  }
  // Ids of every app in sidebar order (all workspaces).
  function layoutIds() {
    const d = layout(), out = [];
    for (const e of d.order) out.push(...(e.startsWith('n:') ? [e.slice(2)] : d.groups[e.slice(2)]?.members || []));
    return out;
  }
  // Ids of the apps shown in the sidebar, in the order you see them.
  function sidebarIds() {
    const out = layoutIds(), shown = services().map(s => s.id);
    return [...out.filter(id => shown.includes(id)), ...shown.filter(id => !out.includes(id))];
  }
  // The same ids, without duplicates, in sidebar order (so a split screen has one key whatever the click order).
  function inOrder(ids) {
    const o = layoutIds(), rank = id => { const i = o.indexOf(id); return i < 0 ? 1e9 : i; };
    return [...new Set(ids)].sort((a, b) => rank(a) - rank(b));
  }

  function render(ul) {
    const d = layout(), s = settings(), active = F().stores.services.active?.id, picked = new Set(selection());
    const tabs = {};
    ul.querySelectorAll('.tab-item[data-hx-id]').forEach(li => { tabs[li.dataset.hxId] = li; });
    const first = Object.values(tabs).find(li => li.offsetHeight);
    if (first) ul.style.setProperty('--hx-h', first.offsetHeight + 'px');
    for (const li of Object.values(tabs)) {
      li.classList.add('hx-out'); li.classList.remove('hx-member', 'hx-folded', 'hx-last');
      li.style.order = ''; delete li.dataset.hxGroup;
    }
    const seen = new Set(); let k = 0;
    for (const e of d.order) {
      if (e.startsWith('n:')) { const li = tabs[e.slice(2)]; if (li) { li.classList.remove('hx-out'); li.style.order = k++; } continue; }
      // Only the members shown now (current workspace) are drawn; a group with none of them is not drawn.
      const id = e.slice(2), g = d.groups[id], shown = g.members.filter(m => tabs[m]);
      if (!shown.length) continue;
      seen.add(id);
      const h = header(ul, id, g, shown); h.style.order = k++;
      h.classList.toggle('open', !!g.open);
      const inside = shown.includes(active) || (s.splitMode && shown.some(m => picked.has(m)));
      h.classList.toggle('hx-in-split', !g.open && inside);
      shown.forEach((m, i) => {
        const li = tabs[m];
        li.classList.remove('hx-out'); li.classList.add('hx-member');
        li.classList.toggle('hx-folded', !g.open);
        li.classList.toggle('hx-last', i === shown.length - 1);
        li.dataset.hxGroup = id; li.style.order = k++;
      });
    }
    ul.querySelectorAll('.hx-group').forEach(h => { if (!seen.has(h.dataset.id)) h.remove(); });
  }
  function header(ul, id, g, shown) {
    let h = ul.querySelector(`.hx-group[data-id="${CSS.escape(id)}"]`);
    if (!h) {
      h = document.createElement('li'); h.className = 'hx-group'; h.dataset.id = id;
      h.dataset.tooltipId = 'tooltip-sidebar-button';
      h.innerHTML = '<div class="box"></div><svg class="folder" width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><path d="M3 6.5A2.5 2.5 0 0 1 5.5 4h4l2 2.2h7A2.5 2.5 0 0 1 21 8.7v8.8a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z"/></svg>';
      ul.appendChild(h);
    }
    const name = groupName(id, g);
    if (h.dataset.tooltipContent !== name) h.dataset.tooltipContent = name;
    const minis = shown.slice(0, 4).map(iconOf).map(src => `<img src="${esc(src)}">`).join('');
    const box = h.querySelector('.box');
    if (box.dataset.key !== minis) { box.dataset.key = minis; box.innerHTML = minis; }
    return h;
  }

  // ---------- Split screen ----------
  // The host app marks each app panel with its name only: the panel is found through the app's webview.
  function panelIds() {
    const m = new Map();
    for (const sv of all()) { try { const w = sv.webview && sv.webview.closest('.services__webview-wrapper'); if (w) m.set(w, sv.id); } catch { } }
    const used = new Set(m.values());
    for (const w of document.querySelectorAll('.services__webview-wrapper')) {
      if (m.has(w)) continue;
      const same = all().filter(s => s.name === w.dataset.name && !used.has(s.id));
      if (same.length === 1) m.set(w, same[0].id);
    }
    return m;
  }
  // The apps of the split screen that the sidebar shows now (current workspace), in sidebar order.
  const splitNow = () => inOrder(selection().filter(isShown));
  function apply() {
    const s = settings(); if (!s || !ready()) return;
    const now = splitNow(), picked = new Set(now);
    // Fewer than two chosen apps here (another workspace, hidden apps): leave the split screen, show one app.
    // Not while the host app switches workspace (it changes the workspace a moment later).
    if (s.splitMode && now.length < 2 && services().length && !F().stores.workspaces?.isSwitchingWorkspace) {
      const f = F();
      f.actions.settings.update({ type: 'app', data: { splitMode: false } });
      const a = f.stores.services.active?.id;
      if (now.length === 1 && a !== now[0]) f.actions.service.setActive({ serviceId: now[0] });
      return later();
    }
    // Columns in sidebar order (the host app orders them by its own service order).
    const order = sidebarIds();
    for (const [w, id] of panelIds()) {
      const d = s.splitMode ? (picked.has(id) ? '' : 'none') : '';
      if (w.style.display !== d) w.style.display = d;
      const o = String(order.indexOf(id));
      if (s.splitMode && w.style.order !== o) w.style.order = o;
    }
    const list = services();
    const lis = document.querySelectorAll('.sidebar__services .tab-item');
    if (lis.length !== list.length) return;
    lis.forEach((li, i) => {
      li.dataset.hxId = list[i].id; li.dataset.hxName = list[i].name;
      li.classList.toggle('hx-in-split', !!s.splitMode && picked.has(list[i].id));
    });
    const ul = document.querySelector('.sidebar__services ul.tabs');
    if (ul) render(ul);
  }
  const later = () => [50, 300, 800].forEach(t => setTimeout(apply, t));
  function enable(id) {
    const sv = byId(id);
    if (sv && !sv.isEnabled) F().actions.service.toggleService({ serviceId: sv.id });
  }
  // Leaves the active workspace if it does not show all these apps.
  function reach(ids) {
    const f = F();
    if (f.stores.workspaces?.activeWorkspace && ids.some(id => !isShown(id))) f.actions.workspaces.deactivate();
  }
  function showSplit(ids) {
    const f = F();
    beforeChange();
    ids = inOrder(ids.filter(byId));
    ids.forEach(enable);
    reach(ids);
    if (ids.length <= 1) {
      f.actions.settings.update({ type: 'app', data: { splitMode: false } });
      const sv = byId(ids[0]); if (sv) f.actions.service.setActive({ serviceId: sv.id });
    } else {
      f.actions.settings.update({ type: 'app', data: { splitMode: true, splitColumns: Math.min(ids.length, 5) } });
      // The keyboard goes to an app of the split screen.
      if (!ids.includes(f.stores.services.active?.id)) f.actions.service.setActive({ serviceId: ids[0] });
    }
    later();
  }
  function showAlone(id) {
    const f = F(), sv = byId(id); if (!sv) return;
    beforeChange();
    enable(id);
    reach([id]);
    f.actions.settings.update({ type: 'app', data: { splitMode: false } });
    setTimeout(() => f.actions.service.setActive({ serviceId: sv.id }), sv.isEnabled ? 0 : 150);
    later();
  }

  // ---------- Pop-ups ----------
  function closePop() { document.getElementById('hx-pop')?.remove(); }
  function pop(anchor, html) {
    closePop();
    const p = document.createElement('div'); p.id = 'hx-pop';
    p.innerHTML = html; document.body.appendChild(p);
    const r = anchor.getBoundingClientRect();
    p.style.left = (r.right + 8) + 'px';
    p.style.top = Math.max(8, Math.min(r.top, innerHeight - p.offsetHeight - 8)) + 'px';
    return p;
  }
  // Checkbox picker for the split screen, in sidebar order.
  function picker(anchor) {
    if (document.getElementById('hx-pop')) return closePop();
    const now = new Set(selection());
    const p = pop(anchor, `<div class="hint">${esc(T('pickHint'))}</div>`
      + sidebarIds().map(id => `<label><input type="checkbox" value="${esc(id)}" ${now.has(id) ? 'checked' : ''}><img src="${esc(iconOf(id))}">${esc(nameOf(id))}</label>`).join('')
      + `<button class="go">${esc(T('show'))}</button>`);
    const go = p.querySelector('.go');
    const checked = () => [...p.querySelectorAll('input:checked')].map(i => i.value);
    go.disabled = !checked().length;
    p.addEventListener('change', () => { go.disabled = !checked().length; });
    go.onclick = () => { const n = checked(); keepSelection(n); showSplit(n); closePop(); };
  }
  function rename(h) {
    const d = layout(), g = d.groups[h.dataset.id]; if (!g) return;
    const p = pop(h, `<input class="name" value="${esc(groupName(h.dataset.id, g))}" maxlength="40">`);
    const inp = p.querySelector('input'); inp.focus(); inp.select();
    inp.addEventListener('keydown', e => {
      if (e.key === 'Enter') { const d2 = layout(); if (d2.groups[h.dataset.id]) { d2.groups[h.dataset.id].name = inp.value.trim() || null; saveLayout(d2); } closePop(); }
      if (e.key === 'Escape') closePop();
    });
  }
  function groupMenu(h) {
    const p = pop(h, `<div class="row" data-a="name">${esc(T('rename'))}</div><div class="row" data-a="ungroup">${esc(T('ungroup'))}</div>`);
    p.addEventListener('click', e => {
      const a = e.target.closest('.row')?.dataset.a; if (!a) return;
      if (a === 'name') return rename(h);
      const d = layout(), id = h.dataset.id, g = d.groups[id];
      if (g) { const i = d.order.indexOf('g:' + id); d.order.splice(i, 1, ...g.members.map(n => 'n:' + n)); delete d.groups[id]; saveLayout(d); }
      closePop();
    });
  }

  // ---------- Drag and drop in the sidebar (replaces the host app's own sorting) ----------
  let drag = null, eatClick = false;
  const ITEM = '.sidebar__services .tab-item[data-hx-id]:not(.hx-out):not(.hx-folded), .sidebar__services .hx-group';
  const clearMarks = () => document.querySelectorAll('.hx-before,.hx-after,.hx-merge').forEach(x => x.classList.remove('hx-before', 'hx-after', 'hx-merge'));
  function targetAt(x, y) {
    const el = document.elementFromPoint(x, y);
    const t = el && el.closest && el.closest(ITEM);
    if (!t || t === drag.el) return null;
    const r = t.getBoundingClientRect(), p = (y - r.top) / r.height;
    const isGroup = drag.el.classList.contains('hx-group');
    let zone = p < 0.28 ? 'before' : p > 0.72 ? 'after' : 'merge';
    if (isGroup && zone === 'merge') zone = p < 0.5 ? 'before' : 'after';
    if (isGroup && t.dataset.hxGroup === drag.el.dataset.id) return null;
    return { el: t, zone };
  }
  document.addEventListener('mousedown', e => {
    if (e.button !== 0 || e.ctrlKey) return;
    const t = e.target.closest && e.target.closest(ITEM);
    if (!t) return;
    e.stopPropagation();
    drag = { el: t, x: e.clientX, y: e.clientY, on: false, target: null };
  }, true);
  document.addEventListener('mousemove', e => {
    if (!drag) return;
    if (!drag.on) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
      drag.on = true;
      const g = document.createElement('div'); g.id = 'hx-ghost';
      const img = drag.el.querySelector('img'); if (img) g.innerHTML = `<img src="${esc(img.src)}">`;
      document.body.appendChild(g); document.body.classList.add('hx-dragging'); drag.el.classList.add('hx-source');
    }
    const g = document.getElementById('hx-ghost'); g.style.left = e.clientX + 'px'; g.style.top = e.clientY + 'px';
    clearMarks();
    drag.target = targetAt(e.clientX, e.clientY);
    if (drag.target) drag.target.el.classList.add('hx-' + drag.target.zone);
  }, true);
  document.addEventListener('mouseup', () => {
    if (!drag) return;
    const g = drag; drag = null;
    if (!g.on) return;
    document.getElementById('hx-ghost')?.remove();
    document.body.classList.remove('hx-dragging'); g.el.classList.remove('hx-source'); clearMarks();
    eatClick = true; setTimeout(() => { eatClick = false; }, 80);
    drop(g.el, g.target);
  }, true);
  function drop(src, target) {
    const d = layout();
    if (src.classList.contains('hx-group')) {
      const me = 'g:' + src.dataset.id;
      if (!target) return;
      const ref = target.el.classList.contains('hx-group') ? 'g:' + target.el.dataset.id
        : target.el.dataset.hxGroup ? 'g:' + target.el.dataset.hxGroup : 'n:' + target.el.dataset.hxId;
      if (ref === me) return;
      d.order = d.order.filter(e => e !== me);
      insert(d.order, ref, me, target.zone === 'after');
      return saveLayout(d);
    }
    const n = src.dataset.hxId, old = groupOf(d, n);
    if (!target) {
      // Dropped elsewhere: an icon leaves its group and lands right after it.
      if (!old) return;
      detach(d, n);
      if (d.order.includes('g:' + old)) insert(d.order, 'g:' + old, 'n:' + n, true); else d.order.push('n:' + n);
      return saveLayout(d);
    }
    if (target.el.classList.contains('hx-group')) {
      const id = target.el.dataset.id;
      detach(d, n);
      if (target.zone === 'merge' && d.groups[id]) d.groups[id].members.push(n);
      else insert(d.order, 'g:' + id, 'n:' + n, target.zone === 'after');
      return saveLayout(d);
    }
    const tn = target.el.dataset.hxId;
    detach(d, n);
    const tg = groupOf(d, tn);
    if (tg) insert(d.groups[tg].members, tn, n, target.zone !== 'before');
    else if (target.zone === 'merge') {
      const id = Date.now().toString(36);
      d.groups[id] = { name: null, members: [tn, n], open: true };
      d.order.splice(d.order.indexOf('n:' + tn), 1, 'g:' + id);
    } else insert(d.order, 'n:' + tn, 'n:' + n, target.zone === 'after');
    saveLayout(d);
  }

  // ---------- Clicks ----------
  document.addEventListener('click', e => {
    const t = e.target; if (!t.closest) return;
    if (eatClick) { eatClick = false; e.preventDefault(); e.stopPropagation(); return; }
    if (!t.closest('#hx-pop')) closePop();
    if (t.closest('#hx-arrow')) { e.preventDefault(); e.stopPropagation(); picker(t.closest('.sidebar__button--split-mode-toggle')); return; }
    if (t.closest('.sidebar__button--split-mode-toggle')) {
      e.preventDefault(); e.stopPropagation();
      if (settings().splitMode) { const a = F().stores.services.active?.id; if (a) showAlone(a); else showSplit([]); }
      else if (selection().length > 1) showSplit(selection());
      else picker(t.closest('.sidebar__button--split-mode-toggle'));
      return;
    }
    const grp = t.closest('.hx-group');
    if (grp) {
      e.preventDefault(); e.stopPropagation();
      const d = layout(), g = d.groups[grp.dataset.id];
      if (g) { g.open = !g.open; saveLayout(d); }
      return;
    }
    const li = t.closest('.sidebar__services .tab-item');
    if (li && li.dataset.hxId) {
      const id = li.dataset.hxId, s = settings();
      if (e.ctrlKey) {
        e.preventDefault(); e.stopPropagation();
        let sel;
        if (s.splitMode) {
          // In split screen: add to / remove from the split screen.
          sel = selection();
          sel = sel.includes(id) ? sel.filter(n => n !== id) : [...sel, id];
        } else {
          // One app on screen: show it side by side with the clicked one.
          const a = F().stores.services.active?.id;
          sel = [...new Set([a, id].filter(Boolean))];
        }
        if (!sel.length) return;
        keepSelection(sel);
        // showSplit makes the first app active if the active one was taken out.
        if (s.splitMode || sel.length > 1) showSplit(sel);
        return;
      }
      // A plain click on another app changes the screen: keep a preview of the current one first.
      if (id !== F().stores.services.active?.id || s.splitMode) beforeChange();
      if (s.splitMode && !selection().includes(id)) { e.preventDefault(); e.stopPropagation(); showAlone(id); return; }
      if (byId(id) && !byId(id).isEnabled) { e.preventDefault(); e.stopPropagation(); showAlone(id); return; }
    }
  }, true);
  document.addEventListener('dblclick', e => {
    const h = e.target.closest && e.target.closest('.hx-group');
    if (h) { e.preventDefault(); e.stopPropagation(); rename(h); }
  }, true);
  document.addEventListener('contextmenu', e => {
    const t = e.target; if (!t.closest) return;
    const b = t.closest('.sidebar__button--split-mode-toggle');
    if (b) { e.preventDefault(); e.stopPropagation(); picker(b); return; }
    const h = t.closest('.hx-group');
    if (h) { e.preventDefault(); e.stopPropagation(); groupMenu(h); }
  }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closePop(); });

  // ---------- Buttons added to the sidebar ----------
  const PANEL = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M9 4v16"/></svg>';
  if (read('hx-nobar', false)) document.body.classList.add('hx-nobar');
  function sidebarButtons() {
    const sb = document.querySelector('.sidebar'); if (!sb) return;
    // The host app hides its split screen button by default: show it once (it can be hidden again in its settings).
    if (!localStorage.getItem('hx-split-button') && settings()) {
      localStorage.setItem('hx-split-button', '1');
      if (settings().hideSplitModeButton) F().actions.settings.update({ type: 'app', data: { hideSplitModeButton: false } });
    }
    if (!sb.querySelector('#hx-hide')) {
      const b = document.createElement('button'); b.id = 'hx-hide'; b.type = 'button'; b.innerHTML = PANEL;
      const tip = () => { b.dataset.tooltipContent = T(document.body.classList.contains('hx-nobar') ? 'showBar' : 'hideBar'); };
      b.dataset.tooltipId = 'tooltip-sidebar-button'; tip();
      b.onclick = () => { write('hx-nobar', document.body.classList.toggle('hx-nobar')); tip(); };
      sb.prepend(b);
    }
    const sp = sb.querySelector('.sidebar__button--split-mode-toggle');
    if (sp && !sp.querySelector('#hx-arrow')) {
      const a = document.createElement('span'); a.id = 'hx-arrow';
      a.innerHTML = '<svg width="10" height="10" viewBox="0 0 10 10"><path d="M3 2l4 3-4 3" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>';
      sp.appendChild(a);
    }
  }

  let last = null;
  setInterval(() => {
    if (!F() || drag || !ready()) return;
    sidebarButtons();
    const s = settings();
    const state = [s.splitMode, selection().join(','), document.querySelectorAll('.services__webview-wrapper').length,
      document.querySelectorAll('.sidebar__services .tab-item').length, document.querySelectorAll('.sidebar__services .tab-item:not([data-hx-name])').length,
      F().stores.services.active?.id, localStorage.getItem('hx-layout'), all().length,
      services().map(x => x.id + x.name + (x.isEnabled ? 1 : 0)).join(','), !!F().stores.workspaces?.isSwitchingWorkspace,
      [...document.querySelectorAll('.services__webview-wrapper')].map(w => w.style.order).join(',')].join('|');
    if (state !== last) { last = state; apply(); }
  }, 400);

  // ---------- Screens: back / forward and Ctrl+Tab ----------
  // A "screen" is one app on its own ("A:id") or a split screen ("S:id|id").
  (() => {
    let hist = [], pos = -1, quietUntil = 0, recent = null; // recent screens are read once the data uses ids
    const saveScreens = () => write('hx-screens', recent);
    const currentKey = () => {
      const s = settings(); if (!s || !ready()) return null;
      if (!s.splitMode) return 'A:' + (F().stores.services.active?.id || '');
      const ids = splitNow(); return ids.length > 1 ? 'S:' + ids.join('|') : null;
    };
    // One key per screen: the apps of a split screen in sidebar order.
    const norm = k => k.startsWith('S:') ? 'S:' + inOrder(k.slice(2).split('|').filter(Boolean)).join('|') : k;
    const keyIds = k => (k.startsWith('S:') ? k.slice(2).split('|') : [k.slice(2)]).filter(Boolean);
    // A screen can be shown only if all its apps are in the sidebar now (current workspace, not hidden).
    const showable = k => { const ids = keyIds(k); return ids.length > 0 && ids.every(isShown); };
    function go(k) {
      quietUntil = Date.now() + 1500;
      if (k.startsWith('S:')) { const ids = k.slice(2).split('|').filter(Boolean); keepSelection(ids); showSplit(ids); }
      else showAlone(k.slice(2));
      updateButtons();
    }
    const step = dir => { for (let i = pos + dir; i >= 0 && i < hist.length; i += dir) if (showable(hist[i])) return i; return -1; };
    const back = () => { const i = step(-1); if (i >= 0) { pos = i; go(hist[i]); } };
    const forward = () => { const i = step(1); if (i >= 0) { pos = i; go(hist[i]); } };
    const bar = document.createElement('div'); bar.id = 'hx-hist';
    bar.innerHTML = `<button data-h="back" title="${esc(T('prevScreen'))}"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M15 5l-7 7 7 7"/></svg></button>`
      + `<button data-h="fwd" title="${esc(T('nextScreen'))}"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M9 5l7 7-7 7"/></svg></button>`;
    const st = document.createElement('style');
    st.textContent = '#hx-hist{display:flex;align-items:center;gap:2px;margin-left:6px;-webkit-app-region:no-drag;height:28px}'
      + '#hx-hist button{-webkit-app-region:no-drag;width:26px;height:22px;border:0;border-radius:5px;background:none;color:#c4c5cb;display:flex;align-items:center;justify-content:center;cursor:pointer;padding:0}'
      + '#hx-hist button:hover:not(:disabled){background:rgba(255,255,255,.1);color:#fff}#hx-hist button:disabled{color:#55565c;cursor:default}'
      + '#hx-hist.in-sidebar{justify-content:center;margin:0 0 4px;flex:0 0 auto}#hx-hist.in-sidebar button{color:#8d8e95}'
      + 'body.hx-nobar #hx-hist.in-sidebar{display:none}';
    document.head.appendChild(st);
    bar.querySelector('[data-h="back"]').onclick = back;
    bar.querySelector('[data-h="fwd"]').onclick = forward;
    function updateButtons() {
      bar.querySelector('[data-h="back"]').disabled = !F() || step(-1) < 0;
      bar.querySelector('[data-h="fwd"]').disabled = !F() || step(1) < 0;
    }
    setInterval(() => {
      // Windows/Linux custom title bar: arrows next to the logo. No title bar: small floating pair at the top.
      if (!bar.isConnected || !bar.parentElement?.isConnected) {
        const t = document.querySelector('.electron-app-title-bar');
        const hide = document.getElementById('hx-hide');
        if (t) { bar.classList.remove('in-sidebar'); const logo = t.querySelector('img.icon'); logo ? logo.after(bar) : t.prepend(bar); }
        else if (hide) { bar.classList.add('in-sidebar'); hide.after(bar); }
        updateButtons();
      }
      if (recent === null) { if (!ready()) return; recent = [...new Set(read('hx-screens', []).map(norm))]; }
      updateButtons(); // the workspace may have changed
      if (Date.now() < quietUntil) return;
      const k = currentKey(); if (!k || k === 'A:' || k === 'S:') return;
      if (k !== recent[0]) { recent = [...new Set([k, ...recent.map(norm)])].slice(0, 12); saveScreens(); }
      if (k === hist[pos]) return;
      hist = hist.slice(0, pos + 1); hist.push(k);
      if (hist.length > 60) hist.shift();
      pos = hist.length - 1; updateButtons();
    }, 400);

    // Ctrl+Tab, like Alt+Tab: a quick press goes back to the previous screen without showing anything.
    // Holding Ctrl shows a grid of open screens (preview, icons, name). Tab / Shift+Tab / arrows / click to pick,
    // release Ctrl to go there, Esc to cancel, Delete or the card's × to forget a screen.
    // Keys are relayed by the main process (main-bridge.js), so this works even when a web page has the keyboard.
    let choice = -1, panel = null, timer = null, startedAt = 0;
    const previews = new Map();
    const idsOf = k => keyIds(k).filter(byId);
    const labelOf = k => idsOf(k).map(nameOf).join(' + ');
    const cards = () => [...new Set([currentKey(), ...(recent || []).map(norm)])].filter(k => k && showable(k)).slice(0, 8);
    let bridge = null, remote = null;
    try { remote = req('@electron/remote'); bridge = remote.require(path.join(__dirname, 'main-bridge.js')); } catch (e) { console.warn('hub-extras: bridge', e); }
    const focused = () => { try { return remote.getCurrentWindow().isFocused(); } catch { return document.hasFocus(); } };
    async function snap(n) {
      const wv = byId(n)?.webview; if (!wv) return;
      try { const im = await wv.capturePage(); if (!im.isEmpty()) previews.set(n, im.resize({ width: 720 }).toDataURL()); } catch { }
    }
    const snapCurrent = () => { const k = currentKey(); return k ? Promise.all(idsOf(k).map(snap)) : null; };
    const snapMissing = () => Promise.all([...new Set(cards().flatMap(idsOf))].filter(n => !previews.has(n)).map(snap)).then(() => { if (panel) draw(); });
    setInterval(() => { if (focused() && choice < 0) snapCurrent(); }, 5000);
    beforeChange = () => { if (choice < 0) snapCurrent(); };
    setTimeout(snapMissing, 12000);
    const st2 = document.createElement('style');
    st2.textContent = `
    #hx-switch{position:fixed;height:auto!important;align-items:flex-start;left:50%;top:50%;transform:translate(-50%,-50%);z-index:10000;display:grid;gap:12px;padding:18px;max-width:94vw;max-height:92vh;overflow:auto;
      background:rgba(30,31,36,.78);backdrop-filter:blur(28px) saturate(1.3);border:1px solid rgba(255,255,255,.08);border-radius:16px;box-shadow:0 24px 70px rgba(0,0,0,.55);
      font:15px system-ui,"Segoe UI",sans-serif;color:#e8e8ec;animation:hxIn .09s ease-out}
    @keyframes hxIn{from{opacity:0;transform:translate(-50%,-50%) scale(.97)}}
    #hx-switch .c{position:relative;height:auto!important;align-self:flex-start;flex:0 0 auto;width:min(340px,20vw);min-width:180px;padding:8px;border-radius:12px;border:3px solid transparent;cursor:pointer}
    #hx-switch .c:hover{background:rgba(255,255,255,.05)}
    #hx-switch .c.on{border-color:#8b80f9;background:rgba(139,128,249,.10)}
    #hx-switch .x{position:absolute;top:14px;right:14px;width:28px;height:28px;border-radius:50%;background:rgba(20,20,24,.85);color:#fff;font:20px/28px system-ui;text-align:center;opacity:0;transition:opacity .1s}
    #hx-switch .c:hover .x,#hx-switch .c.on .x{opacity:1}
    #hx-switch .x:hover{background:#c0392b}
    #hx-switch .ap{aspect-ratio:16/10;height:auto!important;border-radius:8px;overflow:hidden;display:flex;gap:2px;background:#16171a}
    #hx-switch .ap img{flex:1;min-width:0;height:100%;object-fit:cover;object-position:top left}
    #hx-switch .ap .empty{flex:1;display:flex;align-items:center;justify-content:center}
    #hx-switch .ap .empty img{flex:0 0 auto;width:56px;height:56px;border-radius:12px;opacity:.85}
    #hx-switch .foot{display:flex;align-items:center;gap:7px;margin-top:8px;min-width:0;height:24px!important;overflow:hidden}
    #hx-switch .foot img{width:20px!important;height:20px!important;max-height:20px;border-radius:4px;flex:0 0 auto}
    #hx-switch .foot span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}`;
    document.head.appendChild(st2);
    function draw() {
      const cs = cards(); if (cs.length < 2) return;
      if (!panel) {
        panel = document.createElement('div'); panel.id = 'hx-switch'; document.body.appendChild(panel);
        panel.addEventListener('mousedown', e => { const c = e.target.closest('.c'); if (!c) return; e.preventDefault(); if (e.target.closest('.x')) { forget(+c.dataset.i); return; } choice = +c.dataset.i; release(); });
      }
      panel.innerHTML = cs.map((k, i) => {
        const ids = idsOf(k);
        const ap = ids.map(n => previews.has(n) ? `<img src="${previews.get(n)}">` : `<div class="empty"><img src="${esc(iconOf(n))}"></div>`).join('');
        return `<div class="c${i === choice ? ' on' : ''}" data-i="${i}"><div class="ap">${ap}</div>${i ? `<b class="x" title="${esc(T('forget'))}">×</b>` : ''}<div class="foot">${ids.map(n => `<img src="${esc(iconOf(n))}">`).join('')}<span>${esc(labelOf(k))}</span></div></div>`;
      }).join('');
      panel.style.gridTemplateColumns = 'repeat(' + Math.min(cs.length, 4) + ', auto)';
      panel.querySelector('.c.on')?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
    }
    const session = on => { try { bridge?.switcherOpen(on); } catch { } };
    const giveKeyboardBack = () => { const wv = F()?.stores.services.active?.webview; setTimeout(() => { try { wv?.focus(); } catch { } }, 60); };
    function forget(i) {
      const cs = cards(), k = cs[i]; if (!k || i === 0) return;
      recent = (recent || []).filter(x => norm(x) !== k); saveScreens();
      hist = hist.filter(x => x !== k); pos = Math.min(pos, hist.length - 1); updateButtons();
      const n = cards().length; if (n < 2) { cancel(); return; }
      if (choice >= n) choice = n - 1; if (choice === 0) choice = 1;
      draw();
    }
    function tab(dir) {
      const n = cards().length; if (n < 2) return;
      if (choice < 0) {
        choice = dir > 0 ? 1 : n - 1; startedAt = Date.now(); session(true);
        snapCurrent(); snapMissing();
        timer = setTimeout(draw, 160); // quick press: nothing is shown
      } else { choice = (choice + dir + n) % n; clearTimeout(timer); draw(); }
    }
    function arrow(dir) {
      if (choice < 0) return;
      choice = Math.max(0, Math.min(cards().length - 1, choice + dir)); clearTimeout(timer); draw();
    }
    function end() { clearTimeout(timer); choice = -1; panel?.remove(); panel = null; session(false); }
    function cancel() { const had = choice >= 0; end(); if (had) giveKeyboardBack(); }
    function release() {
      if (choice < 0) return;
      const k = cards()[choice]; end();
      if (!k || k === currentKey()) { giveKeyboardBack(); return; }
      recent = [k, ...(recent || []).filter(x => norm(x) !== k)]; saveScreens();
      hist = hist.slice(0, pos + 1); hist.push(k); pos = hist.length - 1;
      go(k); giveKeyboardBack();
    }
    document.addEventListener('keyup', e => { if (e.key === 'Control') release(); }, true);
    addEventListener('blur', () => { if (choice >= 0 && Date.now() - startedAt > 300 && !document.hasFocus()) cancel(); });
    try {
      bridge.keys(remote.getCurrentWebContents().id);
      req('electron').ipcRenderer.on('hx-switch', (_e, what, dir) => {
        if (what === 'tab') tab(dir); else if (what === 'arrow') arrow(dir); else if (what === 'forget') forget(choice);
        else if (what === 'release') release(); else cancel();
      });
    } catch (e) { console.warn('hub-extras: keys', e); }
  })();

  // ---------- Address memory: each app reopens on its last page (same site only) ----------
  // localStorage "hx-restore" = false turns this off: nothing is restored and nothing is recorded.
  (() => {
    const KEY = 'hx-addresses';
    let addr = null; // read once the data uses ids
    const watched = new WeakSet(), restored = new Set();
    const on = () => read('hx-restore', true) !== false;
    const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
    const note = (id, u) => { if (!on() || !/^https?:/.test(u || '')) return; addr[id] = u; write(KEY, addr); };
    function restore(sv, wv) {
      if (restored.has(sv.id)) return; restored.add(sv.id);
      if (!on()) return;
      const wanted = addr[sv.id]; let now = '';
      try { now = wv.getURL(); } catch { }
      if (wanted && wanted !== now && host(wanted) && host(wanted) === host(now)) wv.loadURL(wanted).catch(() => { });
    }
    setInterval(() => {
      if (!ready()) return;
      // Turned off: the saved addresses are forgotten too.
      if (!on()) { if (localStorage.getItem(KEY) != null) localStorage.removeItem(KEY); addr = {}; }
      if (!addr) addr = read(KEY, {});
      for (const sv of all()) {
        const wv = sv.webview; if (!wv || watched.has(wv)) continue;
        watched.add(wv);
        let loaded = false;
        const onReady = () => { if (loaded) return; loaded = true; restore(sv, wv); };
        wv.addEventListener('dom-ready', onReady);
        try { if (wv.getURL()) onReady(); } catch { }
        wv.addEventListener('did-navigate', e => { if (restored.has(sv.id)) note(sv.id, e.url); });
        wv.addEventListener('did-navigate-in-page', e => { if (e.isMainFrame && restored.has(sv.id)) note(sv.id, e.url); });
      }
    }, 700);
  })();

  // Floating windows for links (separate file).
  try { req(path.join(__dirname, 'links.js')); } catch (e) { console.warn('hub-extras: links', e); }
})();
