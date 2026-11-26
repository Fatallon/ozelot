// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.
'use strict';

const api = window.ozelot;
const $ = s => document.querySelector(s);
let cfg;
let fontSize;
const tabs = [];      // { el, panes: [], focused, layout }
let activeTab = -1;
const byPty = new Map();

// ---------- helpers ----------
function hexToRgba(hex, a) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h, 16);
  return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`;
}
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 1400);
}
const layouts = () => cfg.enabled_layouts.split(',').map(s => s.trim()).filter(Boolean);

function theme() {
  const names = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white'];
  const t = {
    foreground: cfg.foreground, background: hexToRgba(cfg.background, 0),
    cursor: cfg.cursor, cursorAccent: cfg.cursor_text_color,
    selectionBackground: cfg.selection_background,
  };
  if (cfg.selection_foreground) t.selectionForeground = cfg.selection_foreground;
  names.forEach((n, i) => {
    t[n] = cfg['color' + i];
    t['bright' + n[0].toUpperCase() + n.slice(1)] = cfg['color' + (i + 8)];
  });
  return t;
}

function termOptions() {
  return {
    fontFamily: cfg.font_family, fontSize, lineHeight: cfg.line_height, letterSpacing: cfg.letter_spacing,
    cursorStyle: { beam: 'bar', bar: 'bar', underline: 'underline' }[cfg.cursor_shape] || 'block',
    cursorBlink: cfg.cursor_blink, scrollback: cfg.scrollback_lines,
    allowTransparency: true, allowProposedApi: true, theme: theme(),
  };
}

function applyChrome() {
  const r = document.documentElement.style;
  r.setProperty('--bg', hexToRgba(cfg.background, cfg.background_opacity));
  r.setProperty('--font', cfg.font_family);
  r.setProperty('--pad', cfg.window_padding_width + 'px');
  r.setProperty('--tab-bg', cfg.inactive_tab_background);
  r.setProperty('--tab-fg', cfg.inactive_tab_foreground);
  r.setProperty('--tab-active-bg', cfg.active_tab_background);
  r.setProperty('--tab-active-fg', cfg.active_tab_foreground);
  r.setProperty('--border-active', cfg.active_border_color);
  r.setProperty('--border-inactive', cfg.inactive_border_color);
  $('#app').classList.toggle('tabs-bottom', cfg.tab_bar_edge === 'bottom');
  $('#tabbar').className = 'style-' + cfg.tab_bar_style;
}

// ---------- panes ----------
async function createPane(tab, cwd) {
  const el = document.createElement('div'); el.className = 'pane';
  const host = document.createElement('div'); host.className = 'term'; el.appendChild(host);
  tab.el.appendChild(el);
  const term = new Terminal(termOptions());
  const fit = new FitAddon.FitAddon();
  term.loadAddon(fit);
  if (cfg.url_open) term.loadAddon(new WebLinksAddon.WebLinksAddon((_e, url) => window.open(url)));
  term.open(host);
  try { const gl = new WebglAddon.WebglAddon(); gl.onContextLoss(() => gl.dispose()); term.loadAddon(gl); } catch { }
  const pane = { el, term, fit, id: null, title: 'shell' };
  tab.panes.push(pane);
  tab.focused = tab.panes.length - 1;
  layout(tab);

  const { id, shell } = await api.spawn({ cols: term.cols, rows: term.rows, cwd });
  pane.id = id; pane.title = shell; byPty.set(id, pane);
  term.onData(d => api.write(id, d));
  term.onResize(({ cols, rows }) => api.resize(id, cols, rows));
  term.onTitleChange(t => { pane.title = t; renderTabs(); });
  term.onBell(() => {
    if (cfg.bell === 'visual') { el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); }
    else if (cfg.bell === 'audio') new Audio('data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=').play();
  });
  term.onSelectionChange(() => { if (cfg.copy_on_select && term.hasSelection()) api.copy(term.getSelection()); });
  term.attachCustomKeyEventHandler(handleKey);
  term.textarea.addEventListener('focus', () => { tab.focused = tab.panes.indexOf(pane); markFocus(tab); });
  term.focus();
  renderTabs();
  return pane;
}

function closePane(tab, pane) {
  if (pane.id != null) { api.kill(pane.id); byPty.delete(pane.id); }
  pane.term.dispose(); pane.el.remove();
  tab.panes.splice(tab.panes.indexOf(pane), 1);
  if (!tab.panes.length) return closeTab(tabs.indexOf(tab));
  tab.focused = Math.min(tab.focused, tab.panes.length - 1);
  layout(tab); focusPane(tab);
}

function markFocus(tab) { tab.panes.forEach((p, i) => p.el.classList.toggle('focused', i === tab.focused)); renderTabs(); }
function focusPane(tab) { markFocus(tab); tab.panes[tab.focused]?.term.focus(); }

// kitty-like layouts: tall, fat, grid, stack, horizontal, vertical
function layout(tab) {
  const n = tab.panes.length;
  tab.el.classList.toggle('multi', n > 1 && tab.layout !== 'stack');
  const rects = [];
  const pct = (x, y, w, h) => ({ left: x + '%', top: y + '%', width: w + '%', height: h + '%' });
  if (n === 1 || tab.layout === 'stack') for (let i = 0; i < n; i++) rects.push(pct(0, 0, 100, 100));
  else if (tab.layout === 'tall') {
    rects.push(pct(0, 0, 50, 100));
    for (let i = 1; i < n; i++) rects.push(pct(50, (i - 1) * 100 / (n - 1), 50, 100 / (n - 1)));
  } else if (tab.layout === 'fat') {
    rects.push(pct(0, 0, 100, 50));
    for (let i = 1; i < n; i++) rects.push(pct((i - 1) * 100 / (n - 1), 50, 100 / (n - 1), 50));
  } else if (tab.layout === 'vertical') for (let i = 0; i < n; i++) rects.push(pct(i * 100 / n, 0, 100 / n, 100));
  else if (tab.layout === 'horizontal') for (let i = 0; i < n; i++) rects.push(pct(0, i * 100 / n, 100, 100 / n));
  else { // grid
    const cols = Math.ceil(Math.sqrt(n)), rows = Math.ceil(n / cols);
    for (let i = 0; i < n; i++) {
      const r = Math.floor(i / cols), inRow = r === rows - 1 ? n - r * cols : cols;
      const c = i - r * cols;
      rects.push(pct(c * 100 / inRow, r * 100 / rows, 100 / inRow, 100 / rows));
    }
  }
  tab.panes.forEach((p, i) => {
    Object.assign(p.el.style, rects[i]);
    p.el.classList.toggle('hidden', tab.layout === 'stack' && i !== tab.focused);
  });
  requestAnimationFrame(() => tab.panes.forEach(p => { if (!p.el.classList.contains('hidden')) try { p.fit.fit(); } catch { } }));
}

// ---------- tabs ----------
async function newTab(cwd) {
  const el = document.createElement('div'); el.className = 'tabpage';
  $('#panes').appendChild(el);
  const tab = { el, panes: [], focused: 0, layout: layouts()[0] || 'tall' };
  tabs.push(tab);
  switchTab(tabs.length - 1);
  await createPane(tab, cwd);
}
function closeTab(i) {
  const tab = tabs[i]; if (!tab) return;
  for (const p of [...tab.panes]) { if (p.id != null) api.kill(p.id); byPty.delete(p.id); p.term.dispose(); }
  tab.el.remove(); tabs.splice(i, 1);
  if (!tabs.length) return window.close();
  switchTab(Math.min(i, tabs.length - 1));
}
function switchTab(i) {
  activeTab = (i + tabs.length) % tabs.length;
  tabs.forEach((t, j) => t.el.classList.toggle('active', j === activeTab));
  const t = tabs[activeTab]; layout(t); focusPane(t); renderTabs();
}
function renderTabs() {
  const bar = $('#tabbar');
  bar.classList.toggle('hidden', tabs.length < 2);
  bar.replaceChildren(...tabs.map((t, i) => {
    const d = document.createElement('div');
    d.className = 'tab' + (i === activeTab ? ' active' : '');
    const title = t.panes[t.focused]?.title || 'shell';
    d.innerHTML = `<span class="num">${i + 1}</span>`;
    d.append(title + (t.panes.length > 1 ? ` [${t.panes.length}·${t.layout}]` : ''));
    d.onclick = () => switchTab(i);
    d.onauxclick = e => { if (e.button === 1) closeTab(i); };
    return d;
  }));
  const t = tabs[activeTab];
  if (t) api.setTitle((t.panes[t.focused]?.title || 'Ozelot') + ' — Ozelot');
}

// ---------- actions ----------
const cur = () => tabs[activeTab];
const curPane = () => cur()?.panes[cur().focused];
function setFont(s) { fontSize = Math.max(6, s); for (const t of tabs) for (const p of t.panes) p.term.options.fontSize = fontSize; for (const t of tabs) layout(t); toast(`Font ${fontSize}px`); }

const actions = {
  new_tab: () => newTab(),
  close_tab: () => closeTab(activeTab),
  new_window: () => createPane(cur()),
  close_window: () => closePane(cur(), curPane()),
  next_tab: () => switchTab(activeTab + 1),
  previous_tab: () => switchTab(activeTab - 1),
  goto_tab: n => switchTab(Number(n) - 1),
  next_window: () => { const t = cur(); t.focused = (t.focused + 1) % t.panes.length; layout(t); focusPane(t); },
  previous_window: () => { const t = cur(); t.focused = (t.focused - 1 + t.panes.length) % t.panes.length; layout(t); focusPane(t); },
  next_layout: () => { const L = layouts(), t = cur(); t.layout = L[(L.indexOf(t.layout) + 1) % L.length]; layout(t); renderTabs(); toast('Layout: ' + t.layout); },
  goto_layout: name => { cur().layout = name; layout(cur()); renderTabs(); },
  copy_to_clipboard: () => { const p = curPane(); if (p?.term.hasSelection()) api.copy(p.term.getSelection()); },
  paste_from_clipboard: async () => { const p = curPane(); if (p) p.term.paste(await api.paste()); },
  increase_font_size: () => setFont(fontSize + 1),
  decrease_font_size: () => setFont(fontSize - 1),
  reset_font_size: () => setFont(cfg.font_size),
  change_font_size: (_all, d) => setFont(/^[+-]/.test(d) ? fontSize + Number(d) : Number(d)),
  reload_config: () => api.reloadConfig(),
  edit_config: () => api.editConfig(),
  toggle_fullscreen: () => api.toggleFullscreen(),
  increase_background_opacity: () => { cfg.background_opacity = Math.min(1, +(cfg.background_opacity + .05).toFixed(2)); applyChrome(); toast(`Opacity ${cfg.background_opacity}`); },
  decrease_background_opacity: () => { cfg.background_opacity = Math.max(0, +(cfg.background_opacity - .05).toFixed(2)); applyChrome(); toast(`Opacity ${cfg.background_opacity}`); },
  clear_terminal: () => curPane()?.term.clear(),
  scroll_to_top: () => curPane()?.term.scrollToTop(),
  scroll_to_bottom: () => curPane()?.term.scrollToBottom(),
  scroll_page_up: () => curPane()?.term.scrollPages(-1),
  scroll_page_down: () => curPane()?.term.scrollPages(1),
  new_os_window: () => api.newWindow(),
  send_text: (_mode, ...text) => { const p = curPane(); if (p) p.term.paste(text.join(' ').replace(/\\r/g, '\r').replace(/\\n/g, '\n').replace(/\\t/g, '\t')); },
  no_op: () => { },
};

function runAction(str) {
  const [name, ...args] = str.split(/\s+/);
  const fn = actions[name];
  if (fn) fn(...args); else toast('Unknown action: ' + name);
}

// ---------- keyboard ----------
const CODE = { Equal: '=', Minus: '-', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'",
  Comma: ',', Period: '.', Slash: '/', Backquote: '`', Enter: 'enter', NumpadEnter: 'enter', Space: 'space', Tab: 'tab',
  Backspace: 'backspace', Escape: 'escape', Delete: 'delete', Insert: 'insert', Home: 'home', End: 'end',
  PageUp: 'page_up', PageDown: 'page_down', ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
function keyName(e) {
  if (/^Key[A-Z]$/.test(e.code)) return e.code.slice(3).toLowerCase();
  if (/^Digit\d$/.test(e.code)) return e.code.slice(5);
  if (/^F\d+$/.test(e.code)) return e.code.toLowerCase();
  return CODE[e.code];
}
let pending = null;
function handleKey(e) {
  if (e.type !== 'keydown') return true;
  const k = keyName(e);
  if (!k || ['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return true;
  const chord = [e.ctrlKey && 'ctrl', e.altKey && 'alt', e.shiftKey && 'shift', e.metaKey && 'super', k].filter(Boolean).join('+');
  const seq = pending ? pending + '>' + chord : chord;
  pending = null;
  if (cfg.maps[seq]) { e.preventDefault(); runAction(cfg.maps[seq]); return false; }
  if (Object.keys(cfg.maps).some(m => m.startsWith(seq + '>'))) { pending = seq; e.preventDefault(); return false; }
  return true;
}

// ---------- wiring ----------
api.onData((id, d) => byPty.get(id)?.term.write(d));
api.onExit(id => {
  const pane = byPty.get(id); if (!pane) return;
  pane.id = null;
  const tab = tabs.find(t => t.panes.includes(pane));
  if (tab) closePane(tab, pane);
});
api.onConfig(c => {
  cfg = c; fontSize = cfg.font_size; applyChrome();
  const opts = termOptions();
  for (const t of tabs) { for (const p of t.panes) for (const k of ['fontFamily', 'fontSize', 'lineHeight', 'letterSpacing', 'cursorStyle', 'cursorBlink', 'scrollback', 'theme']) p.term.options[k] = opts[k]; layout(t); }
  toast(cfg._error ? 'Config error: ' + cfg._error : 'Config reloaded');
});
window.addEventListener('resize', () => cur() && layout(cur()));
window.addEventListener('beforeunload', e => {
  const n = tabs.reduce((a, t) => a + t.panes.length, 0);
  if (cfg.confirm_close && n > 1 && !window._closing) { e.returnValue = false; window._closing = confirm(`Close ${n} shells?`); if (window._closing) window.close(); }
});

(async () => {
  cfg = await api.getConfig();
  fontSize = cfg.font_size;
  applyChrome();
  await document.fonts.ready;
  newTab();
})();
