// Main-process side of AI Hub Extras, loaded by the main window through @electron/remote.
// 1. Links: the host app sends external links to shell.openExternal (your system browser).
//    http(s) links are sent to the main window instead, which opens them in a floating window.
//    Other links (mailto:, files...) keep the original behaviour. openInBrowser() still reaches the real browser.
// 2. Keys: Ctrl+Tab is caught on every page (before-input-event) and relayed to the main window,
//    so the screen switcher works even when a web page has the keyboard.
//    The host app's menu also uses Ctrl+Tab / Ctrl+Shift+Tab (next / previous service): those menu items are
//    disabled while this pack runs, so both do not fight. Nothing is changed in the host app's settings.
//    (Stopping the Ctrl+Tab key press itself is not possible: Chromium then also drops the release of Ctrl.)
'use strict';
const { shell, webContents, screen, BrowserWindow, app, Menu } = require('electron');

let mainId = null; // webContents id of the main window

function links(id) {
  mainId = id;
  if (global.__hxOpenExternal) return 'already';
  const original = shell.openExternal.bind(shell);
  global.__hxOpenExternal = original;
  shell.openExternal = (url, options) => {
    try {
      const wc = mainId != null && webContents.fromId(mainId);
      if (wc && !wc.isDestroyed() && /^https?:\/\//i.test(String(url))) {
        // Mouse position inside the main window, to place the floating window on the other side.
        let x = null;
        try { const p = screen.getCursorScreenPoint(), b = BrowserWindow.fromWebContents(wc).getContentBounds(); x = p.x - b.x; } catch { }
        let src = null; try { const f = webContents.getFocusedWebContents(); src = f ? f.id : null; } catch { }
        wc.send('hx-link', String(url), x, src);
        return Promise.resolve();
      }
    } catch { /* fall back to the original behaviour */ }
    return original(url, options);
  };
  return 'ok';
}
function openInBrowser(url) {
  if (!/^https?:\/\//i.test(String(url))) return Promise.resolve();
  return (global.__hxOpenExternal || shell.openExternal.bind(shell))(String(url));
}

// While the switcher grid is open, the page that has the keyboard ignores keys (Enter, arrows, Delete...).
// Nothing is blocked on the Chromium side: blocking a key there would also swallow the release of Ctrl.
let open = false, blockedPage = null, source = null;
const BLOCK = `(()=>{if(!window.__hxBlock){window.__hxBlock=e=>{if(window.__hxSwitching&&!['Control','Tab','Shift'].includes(e.key)){e.preventDefault();e.stopImmediatePropagation();}};for(const t of ['keydown','keypress','keyup'])addEventListener(t,window.__hxBlock,true);}window.__hxSwitching=true;})()`;
const UNBLOCK = 'setTimeout(()=>{window.__hxSwitching=false},150)';
const everyFrame = (wc, code) => { try { for (const f of wc.mainFrame.framesInSubtree) f.executeJavaScript(code).catch(() => { }); } catch { } };
function switcherOpen(on) {
  open = !!on;
  if (on) { blockedPage = source && !source.isDestroyed() && source.id !== mainId ? source : null; if (blockedPage) everyFrame(blockedPage, BLOCK); }
  else if (blockedPage) { if (!blockedPage.isDestroyed()) everyFrame(blockedPage, UNBLOCK); blockedPage = null; }
}
// Menu items whose shortcut is Ctrl+Tab or Ctrl+Shift+Tab are disabled (their shortcut then does nothing).
const isCtrlTab = a => /^(CmdOrCtrl|CommandOrControl|Ctrl|Control)\+(Shift\+)?Tab$/i.test(String(a || '').replace(/\s/g, ''));
function quietMenu(menu) {
  for (const item of (menu && menu.items) || []) {
    if (isCtrlTab(item.accelerator)) item.enabled = false;
    if (item.submenu) quietMenu(item.submenu);
  }
}
function keys(id) {
  mainId = id;
  if (global.__hxKeys) return 'already';
  global.__hxKeys = true;
  // The host app rebuilds its menu often: every new menu is checked.
  const setMenu = Menu.setApplicationMenu.bind(Menu);
  Menu.setApplicationMenu = menu => { try { quietMenu(menu); } catch { } return setMenu(menu); };
  try { quietMenu(Menu.getApplicationMenu()); } catch { }
  const follow = wc => wc.on('before-input-event', (_e, i) => {
    const main = webContents.fromId(mainId);
    if (!main || main.isDestroyed()) return;
    if (i.type === 'keyDown' && i.key === 'Tab' && i.control && !i.alt && !i.meta) { if (!open) source = wc; main.send('hx-switch', 'tab', i.shift ? -1 : 1); return; }
    if (!open) return;
    const dir = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -4, ArrowDown: 4 }[i.key];
    if (i.type === 'keyDown' && i.key === 'Escape') { open = false; main.send('hx-switch', 'cancel'); return; }
    if (i.type === 'keyDown' && dir) { main.send('hx-switch', 'arrow', dir); return; }
    if (i.type === 'keyDown' && i.key === 'Delete') { main.send('hx-switch', 'forget'); return; }
    if ((i.type === 'keyUp' && i.key === 'Control') || !i.control || (i.type === 'keyDown' && i.key === 'Enter')) { open = false; main.send('hx-switch', 'release'); }
  });
  for (const wc of webContents.getAllWebContents()) follow(wc);
  app.on('web-contents-created', (_e, wc) => follow(wc));
  return 'ok';
}

module.exports = { links, openInBrowser, keys, switcherOpen };
