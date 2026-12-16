// Floating windows for links. A link clicked in an app opens in a window over the screen; the apps stay usable behind.
// - Same site as the app you clicked in: it opens in that app instead.
// - Placement: in split screen, on the panel farthest from the click; with one app, on a side with room for it,
//   so it does not cover the point you clicked when possible.
//   Size: 40% x 60% of the window, or the last size you chose by hand.
// - Drag the top bar to move, the edges to resize. Drop on the left/right edge = half screen, top edge = almost full.
//   Snapped windows stay over the apps area (the sidebar stays visible). Double-click the bar = maximize / restore.
//   Closed only by its ×.
// - The window uses the logins of the app you clicked in (same session), or of the floating window you clicked in.
// - Setting: localStorage "hx-links" = "browser" sends links to your system browser instead (original behaviour).
'use strict';
(function () {
  if (window.__hxLinks) return; window.__hxLinks = true;
  const req = window.require || require;
  const path = req('path');
  const T = req(path.join(__dirname, 'i18n.js'));
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
  const readJ = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const SVG = {
    back: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 5l-7 7 7 7"/></svg>',
    fwd: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 5l7 7-7 7"/></svg>',
    reload: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5"/></svg>',
    out: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>',
    max: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="4" width="16" height="16" rx="2"/></svg>',
    x: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M6 6l12 12M18 6L6 18"/></svg>'
  };

  let bridge = null, remote = null;
  try { remote = req('@electron/remote'); bridge = remote.require(path.join(__dirname, 'main-bridge.js')); } catch (e) { console.warn('hub-extras: bridge', e); }
  // Mouse position inside the main window, to keep the floating window away from the click.
  const cursorX = () => { try { return remote.screen.getCursorScreenPoint().x - remote.getCurrentWindow().getContentBounds().x; } catch { return null; } };
  const openInBrowser = u => { try { bridge?.openInBrowser(u); } catch (e) { console.warn('hub-extras: browser', e); } };

  const layer = document.createElement('div'); layer.id = 'hx-floats';
  const st = document.createElement('style');
  st.textContent = `
  #hx-floats{position:fixed;inset:0;z-index:9000;pointer-events:none;font:13px system-ui,"Segoe UI",sans-serif;color:#e6e6ea}
  #hx-floats.drag{pointer-events:auto}
  #hx-floats.drag webview{pointer-events:none}
  #hx-floats .win{position:absolute;display:flex;flex-direction:column;min-width:0;min-height:0;background:#1b1c1f;border-radius:10px;overflow:hidden;box-shadow:0 14px 48px rgba(0,0,0,.55);border:1px solid #3a3b41;pointer-events:auto}
  #hx-floats .win.front{border-color:#6b62d6}
  #hx-floats .bar{display:flex!important;align-items:center;gap:2px;padding:4px 6px;background:#2a2b30;height:auto!important;flex:0 0 auto!important;cursor:grab;user-select:none}
  #hx-floats.drag .bar{cursor:grabbing}
  #hx-floats button{font:inherit;color:#c4c5cb;background:none;border:0;cursor:pointer;height:28px;min-width:28px;border-radius:6px;display:flex;align-items:center;justify-content:center;flex:0 0 auto}
  #hx-floats button:hover{background:#3a3b41;color:#fff}
  #hx-floats button:disabled{color:#55565c;background:none;cursor:default}
  #hx-floats button.close:hover{background:#c42b1c;color:#fff}
  #hx-floats .addr{flex:1 1 auto!important;min-width:0;height:26px!important;line-height:26px;padding:0 10px;margin:0 4px;border-radius:13px;background:#1b1c1f;color:#a9aab0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  #hx-floats .page{flex:1 1 auto!important;min-height:0;position:relative;height:auto!important}
  #hx-floats webview{position:absolute!important;inset:0;width:100%!important;height:100%!important}
  #hx-floats .edge{position:absolute;z-index:2}
  #hx-floats .edge.n{top:0;left:10px;right:10px;height:4px;cursor:ns-resize}
  #hx-floats .edge.s{bottom:0;left:8px;right:8px;height:7px;cursor:ns-resize}
  #hx-floats .edge.e{right:0;top:8px;bottom:8px;width:7px;cursor:ew-resize}
  #hx-floats .edge.w{left:0;top:8px;bottom:8px;width:7px;cursor:ew-resize}
  #hx-floats .edge.ne{top:0;right:0;width:10px;height:6px;cursor:nesw-resize}
  #hx-floats .edge.sw{bottom:0;left:0;width:16px;height:16px;cursor:nesw-resize}
  #hx-floats .edge.nw{top:0;left:0;width:10px;height:6px;cursor:nwse-resize}
  #hx-floats .edge.se{bottom:0;right:0;width:16px;height:16px;cursor:nwse-resize}
  #hx-floats .snap{position:absolute;border-radius:10px;background:rgba(115,103,240,.18);border:2px solid #7367F0;pointer-events:none;transition:all .08s}`;
  document.head.appendChild(st); document.body.appendChild(layer);

  // Links opened from inside a floating window ("new tab" links) open in another floating window.
  const BRIDGE_JS = `(() => { if (window.__hxFloat) return; window.__hxFloat = true;
    const link = e => { const a = e.target && e.target.closest && e.target.closest('a[href]'); return a && /^https?:/.test(a.href) ? a : null; };
    document.addEventListener('click', e => { const a = link(e); if (!a) return;
      if (a.target === '_blank' || e.ctrlKey || e.metaKey) { e.preventDefault(); e.stopPropagation(); console.log('hx-open:' + a.href); } }, true);
    document.addEventListener('auxclick', e => { if (e.button !== 1) return; const a = link(e); if (!a) return;
      e.preventDefault(); e.stopPropagation(); console.log('hx-open:' + a.href); }, true); })()`;

  const MARGIN = 8, MIN_W = 320, MIN_H = 200;
  const wins = new Set();
  let top = 10, opened = [];
  function allowOpen(url) {
    if (!/^https?:\/\//i.test(url)) return false;
    const now = Date.now(); opened = opened.filter(t => now - t < 10000);
    if (opened.length >= 5) return false;
    opened.push(now); return true;
  }

  function place(f, r) {
    const W = innerWidth, H = innerHeight;
    r.w = Math.max(MIN_W, Math.min(r.w, W)); r.h = Math.max(MIN_H, Math.min(r.h, H));
    r.x = Math.min(Math.max(r.x, -r.w + 120), W - 120); r.y = Math.min(Math.max(r.y, 0), H - 40);
    Object.assign(f.r, r);
    Object.assign(f.el.style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' });
  }
  function front(f) {
    f.el.style.zIndex = ++top;
    for (const g of wins) g.el.classList.toggle('front', g === f);
  }
  function refresh(f) {
    try {
      f.el.querySelector('[data-f="back"]').disabled = !f.wv.canGoBack();
      f.el.querySelector('[data-f="fwd"]').disabled = !f.wv.canGoForward();
      const u = f.wv.getURL(); if (u) f.el.querySelector('.addr').textContent = f.title ? `${f.title} — ${host(u)}` : u;
    } catch { }
  }
  // Panels on screen (each visible app in split screen, otherwise the active app).
  function panels() {
    const split = window.ferdium?.stores.settings.app.splitMode;
    const ws = [...document.querySelectorAll('.services__webview-wrapper')].filter(w => split ? w.style.display !== 'none' : w.classList.contains('is-active'));
    const seen = new Map();
    for (const w of ws) { const r = w.getBoundingClientRect(); if (r.width > 50) seen.set(Math.round(r.left), r); }
    return [...seen.values()].sort((a, b) => a.left - b.left);
  }
  let lastSide = 'right';
  function defaultPlace(clickX) {
    const W = innerWidth, H = innerHeight, t = readJ('hx-float-size', null);
    let w = Math.round(W * (t?.w || .4)); const h = Math.round(H * (t?.h || .6));
    const step = 28, gap = 24, ps = panels();
    let side, x, n;
    if (clickX != null && ps.length > 1) {
      const src = ps.find(r => clickX >= r.left && clickX <= r.right) || ps[0], cx = src.left + src.width / 2;
      const target = ps.reduce((a, r) => Math.abs(r.left + r.width / 2 - cx) > Math.abs(a.left + a.width / 2 - cx) ? r : a);
      side = 'p' + Math.round(target.left);
      n = [...wins].filter(f => f.side === side).length % 6;
      w = Math.max(MIN_W, Math.min(w, Math.round(target.width - gap * 2)));
      x = Math.round(target.left + (target.width - w) / 2) + n * step;
    } else {
      const r = ps[0] || { left: 0, right: W, width: W };
      // Free space on each side of the click: take a side where the window fits, else the larger one.
      const room = clickX == null ? null : { left: clickX - r.left, right: r.right - clickX };
      if (!room) side = /^p/.test(lastSide) ? 'right' : lastSide;
      else side = room.right >= w + gap * 2 ? 'right' : room.left >= w + gap * 2 ? 'left' : room.right >= room.left ? 'right' : 'left';
      n = [...wins].filter(f => f.side === side).length % 6;
      x = side === 'left' ? r.left + gap + n * step : r.right - w - gap - n * step;
      if (room && room[side] >= w + gap * 2) x = side === 'left' ? Math.min(x, clickX - gap - w) : Math.max(x, clickX + gap);
    }
    lastSide = side;
    const y = Math.round((H - h) / 2) + n * step;
    return { x, y, w, h, side };
  }
  function openFloating(url, clickX, partition) {
    const el = document.createElement('div'); el.className = 'win';
    el.innerHTML = `<div class="bar">
        <button data-f="back" title="${esc(T('back'))}">${SVG.back}</button>
        <button data-f="fwd" title="${esc(T('forward'))}">${SVG.fwd}</button>
        <button data-f="reload" title="${esc(T('reload'))}">${SVG.reload}</button>
        <div class="addr"></div>
        <button data-f="out" title="${esc(T('openBrowser'))}">${SVG.out}</button>
        <button data-f="max" title="${esc(T('maximize'))}">${SVG.max}</button>
        <button data-f="close" class="close" title="${esc(T('close'))}">${SVG.x}</button>
      </div><div class="page"></div>`
      + ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'].map(c => `<div class="edge ${c}" data-c="${c}"></div>`).join('');
    const wv = document.createElement('webview');
    wv.setAttribute('partition', partition || 'persist:hub-extras');
    wv.setAttribute('allowpopups', '');
    wv.setAttribute('src', url);
    el.querySelector('.page').appendChild(wv);
    el.querySelector('.addr').textContent = url;
    const f = { el, wv, r: {}, title: '', partition };
    layer.appendChild(el);
    const p = defaultPlace(clickX); f.side = p.side; delete p.side;
    place(f, p);
    wins.add(f); front(f);

    wv.addEventListener('dom-ready', () => { wv.executeJavaScript(BRIDGE_JS).catch(() => { }); refresh(f); });
    // Any page can write to its console: only web addresses are accepted, and only a few per moment.
    wv.addEventListener('console-message', e => {
      const m = e.message;
      if (typeof m === 'string' && m.startsWith('hx-open:') && allowOpen(m.slice(8))) openFloating(m.slice(8), cursorX(), f.partition);
    });
    wv.addEventListener('page-title-updated', e => { f.title = e.title; refresh(f); });
    ['did-navigate', 'did-navigate-in-page', 'did-stop-loading'].forEach(ev => wv.addEventListener(ev, () => refresh(f)));
    wv.addEventListener('focus', () => front(f));
    el.addEventListener('pointerdown', () => front(f), true);

    const b = a => el.querySelector(`[data-f="${a}"]`);
    b('close').onclick = () => closeFloating(f);
    b('back').onclick = () => wv.canGoBack() && wv.goBack();
    b('fwd').onclick = () => wv.canGoForward() && wv.goForward();
    b('reload').onclick = () => wv.reload();
    b('out').onclick = () => { let u = url; try { u = wv.getURL() || url; } catch { } openInBrowser(u); };
    const toggleMax = () => { if (f.before) { place(f, f.before); f.before = null; } else { f.before = { ...f.r }; place(f, snapRect('top')); } };
    b('max').onclick = toggleMax;
    el.querySelector('.bar').addEventListener('pointerdown', e => { if (e.button === 0 && !e.target.closest('button')) drag(f, e, 'move'); });
    el.querySelector('.bar').addEventListener('dblclick', e => { if (!e.target.closest('button')) toggleMax(); });
    el.querySelectorAll('.edge').forEach(h => h.addEventListener('pointerdown', e => { if (e.button === 0) drag(f, e, h.dataset.c); }));
    return f;
  }
  function closeFloating(f) { f.el.remove(); wins.delete(f); }

  // Snapped positions cover the apps area only, so the host app's sidebar stays visible.
  function snapRect(side) {
    const a = document.querySelector('.app__service')?.getBoundingClientRect();
    const L = a && a.width > 100 ? a.left : 0, T = a && a.height > 100 ? a.top : 0;
    const W = a && a.width > 100 ? a.width : innerWidth, H = a && a.height > 100 ? a.height : innerHeight, m = MARGIN;
    if (side === 'left') return { x: L + m, y: T + m, w: Math.round(W / 2) - m * 1.5, h: H - m * 2 };
    if (side === 'right') return { x: L + Math.round(W / 2) + m / 2, y: T + m, w: Math.round(W / 2) - m * 1.5, h: H - m * 2 };
    return { x: L + Math.round(W * .02), y: T + Math.round(H * .02), w: Math.round(W * .96), h: Math.round(H * .96) };
  }
  const edgeAt = (x, y) => x <= 6 ? 'left' : x >= innerWidth - 6 ? 'right' : y <= 4 ? 'top' : null;
  // Nothing happens until the pointer has moved a few pixels, so a click or a double-click on the bar
  // does not move the window (nor un-snap it).
  function drag(f, e0, mode) {
    e0.preventDefault(); front(f);
    const start = { ...f.r }, x0 = e0.clientX, y0 = e0.clientY;
    layer.classList.add('drag');
    let preview = null, side = null, moved = false;
    const move = e => {
      const dx = e.clientX - x0, dy = e.clientY - y0;
      if (!moved) {
        if (Math.hypot(dx, dy) <= 4) return;
        moved = true;
        if (mode === 'move' && f.before) {
          // Leaving a snapped position: take back the previous size, under the mouse.
          const ratio = (x0 - f.r.x) / f.r.w;
          Object.assign(start, { w: f.before.w, h: f.before.h, x: x0 - f.before.w * ratio, y: f.r.y });
          f.before = null;
        }
      }
      const r = { ...start };
      if (mode === 'move') {
        r.x += dx; r.y += dy;
        side = edgeAt(e.clientX, e.clientY);
        if (side) {
          if (!preview) { preview = document.createElement('div'); preview.className = 'snap'; layer.appendChild(preview); }
          const a = snapRect(side); Object.assign(preview.style, { left: a.x + 'px', top: a.y + 'px', width: a.w + 'px', height: a.h + 'px' });
        } else if (preview) { preview.remove(); preview = null; }
      } else {
        if (mode.includes('e')) r.w = Math.max(MIN_W, start.w + dx);
        if (mode.includes('s')) r.h = Math.max(MIN_H, start.h + dy);
        if (mode.includes('w')) { r.w = Math.max(MIN_W, start.w - dx); r.x = start.x + start.w - r.w; }
        if (mode.includes('n')) { r.h = Math.max(MIN_H, start.h - dy); r.y = Math.max(0, start.y + start.h - r.h); if (r.y === 0) r.h = start.y + start.h; }
      }
      place(f, r);
    };
    const end = () => {
      document.removeEventListener('pointermove', move, true);
      document.removeEventListener('pointerup', end, true);
      layer.classList.remove('drag');
      if (preview) preview.remove();
      if (!moved) return;
      if (mode === 'move' && side) { f.before = { ...start }; place(f, snapRect(side)); }
      // A size chosen by hand is kept for the next windows.
      if (mode !== 'move') localStorage.setItem('hx-float-size', JSON.stringify({ w: +(f.r.w / innerWidth).toFixed(3), h: +(f.r.h / innerHeight).toFixed(3) }));
    };
    document.addEventListener('pointermove', move, true);
    document.addEventListener('pointerup', end, true);
  }
  addEventListener('resize', () => { for (const f of wins) place(f, { ...f.r }); });
  setInterval(() => { for (const f of wins) refresh(f); }, 1000);

  // ---------- Where a link goes ----------
  const services = () => window.ferdium?.stores.services.all || [];
  function serviceOf(wcId) {
    if (wcId == null) return null;
    return services().find(s => { try { return s.webview && s.webview.getWebContentsId() === wcId; } catch { return false; } }) || null;
  }
  const partitionOf = sv => { try { return sv?.partition || null; } catch { return null; } };
  function sameApp(sv, url) {
    if (!sv || !sv.webview) return false;
    let now = ''; try { now = sv.webview.getURL(); } catch { }
    const h = host(url); if (!h || h !== host(now)) return false;
    sv.webview.loadURL(url).catch(() => { });
    return true;
  }
  let lastNewWindow = null; // the app that last asked for a new window (links sent through this window)
  // The floating window a link comes from, if any: its links keep its logins.
  function floatOf(wcId) {
    if (wcId == null) return null;
    return [...wins].find(f => { try { return f.wv.getWebContentsId() === wcId; } catch { return false; } }) || null;
  }
  // The app that just asked to open this address ("new-window" message from its page), if any.
  const askedBy = url => lastNewWindow && lastNewWindow.url === url && Date.now() - lastNewWindow.t < 2000 ? lastNewWindow.sv : null;
  let ownId = null; // webContents id of this window
  // Links of the host app's own pages (settings, help) go through the same path as the apps' links: a click on
  // one is noted here, so that link keeps the original behaviour (your web browser).
  let ownLink = null;
  const noteOwn = e => { const a = e.target && e.target.closest && e.target.closest('a[href]'); if (a && /^https?:/i.test(a.href)) ownLink = { url: a.href, t: Date.now() }; };
  document.addEventListener('click', noteOwn, true); document.addEventListener('auxclick', noteOwn, true);
  const isOwn = url => !!ownLink && Date.now() - ownLink.t < 2000 && (ownLink.url === url || host(ownLink.url) === host(url));
  function received(url, clickX, srcId) {
    if (localStorage.getItem('hx-links') === '"browser"' || localStorage.getItem('hx-links') === 'browser') return openInBrowser(url);
    const fl = floatOf(srcId);
    if (fl) return openFloating(url, clickX, fl.partition);
    const recent = askedBy(url);
    // A link of the host app's own pages (settings, menus): not from an app, so it goes to the web browser.
    if (!recent && (isOwn(url) || (srcId != null && srcId === ownId))) return openInBrowser(url);
    const src = serviceOf(srcId) || recent, sv = src || window.ferdium?.stores.services.active || null;
    if (src && sameApp(src, url)) return;
    // In split screen, the panel of the app you clicked in is more reliable than the mouse position.
    let wrap = null; try { wrap = src && src.webview && src.webview.closest('.services__webview-wrapper'); } catch { }
    if (wrap && window.ferdium?.stores.settings.app.splitMode) { const r = wrap.getBoundingClientRect(); if (r.width > 50 && (clickX == null || clickX < r.left || clickX > r.right)) clickX = r.left + r.width / 2; }
    openFloating(url, clickX, partitionOf(sv));
  }
  try {
    ownId = remote.getCurrentWebContents().id;
    bridge?.links(ownId);
    req('electron').ipcRenderer.on('hx-link', (_e, url, x, srcId) => received(url, x, srcId));
    // Links some apps send through the main window itself: the app's page sends "new-window", then the host
    // calls shell.openExternal in this window. Same site as that app: open it in the app and skip the floating window.
    // The host app's own links (settings, help) also call shell.openExternal here: they keep the original behaviour.
    const handled = new Set(), watched = new WeakSet();
    setInterval(() => {
      for (const sv of services()) {
        const wv = sv.webview; if (!wv || watched.has(wv)) continue;
        watched.add(wv);
        wv.addEventListener('ipc-message', e => {
          if (e.channel !== 'new-window') return;
          const u = String(e.args?.[0] || '');
          lastNewWindow = { sv, url: u, t: Date.now() };
          if (sameApp(sv, u)) { handled.add(u); setTimeout(() => handled.delete(u), 1000); }
        });
      }
    }, 700);
    const localShell = req('electron').shell;
    if (localShell && !localShell.__hx) {
      const original = localShell.openExternal.bind(localShell);
      try {
        localShell.openExternal = (url, options) => {
          const u = String(url);
          if (!/^https?:\/\//i.test(u)) return original(url, options);
          const x = cursorX();
          // The host handles the app's "new-window" message before this pack hears it: decide a moment later.
          return new Promise(done => setTimeout(() => {
            if (handled.has(u)) return done();
            if (!askedBy(u) || isOwn(u)) return done(original(url, options));
            received(u, x, null); done();
          }, 0));
        };
        localShell.__hx = true;
      } catch (e) { console.warn('hub-extras: shell', e); }
    }
  } catch (e) { console.warn('hub-extras: links', e); }
})();
