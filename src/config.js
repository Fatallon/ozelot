// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Kitty-style config parser: "key value" per line, '#' comments,
// "include other.conf", "map <keys> <action>".
const fs = require('fs');
const path = require('path');

const DEFAULTS = {
  font_family: 'Cascadia Mono, Consolas, monospace',
  font_size: 12,
  line_height: 1.0,
  letter_spacing: 0,
  cursor_shape: 'block',          // block | beam | underline
  cursor_blink: true,
  scrollback_lines: 10000,
  shell: '',                       // empty = auto (pwsh > powershell)
  shell_args: '',
  startup_directory: '',           // empty = home
  background_opacity: 0.92,
  background_material: 'acrylic',  // acrylic | mica | tabbed | none
  window_padding_width: 6,
  initial_window_width: 1000,
  initial_window_height: 640,
  tab_bar_edge: 'top',             // top | bottom
  tab_bar_style: 'powerline',      // powerline | slant | plain
  enabled_layouts: 'tall,fat,grid,stack',
  copy_on_select: false,
  confirm_close: true,
  bell: 'visual',                  // visual | audio | none
  url_open: true,
  // Colors (Ozelot Night)
  foreground: '#dcd7ba',
  background: '#16161d',
  cursor: '#e6c384',
  cursor_text_color: '#16161d',
  selection_background: '#2d4f67',
  selection_foreground: '',
  active_border_color: '#e6c384',
  inactive_border_color: '#2a2a37',
  active_tab_background: '#e6c384',
  active_tab_foreground: '#16161d',
  inactive_tab_background: '#2a2a37',
  inactive_tab_foreground: '#938aa9',
  color0: '#16161d', color8: '#727169',
  color1: '#c34043', color9: '#e82424',
  color2: '#76946a', color10: '#98bb6c',
  color3: '#c0a36e', color11: '#e6c384',
  color4: '#7e9cd8', color12: '#7fb4ca',
  color5: '#957fb8', color13: '#938aa9',
  color6: '#6a9589', color14: '#7aa89f',
  color7: '#c8c093', color15: '#dcd7ba',
};

const DEFAULT_MAPS = {
  'ctrl+shift+t': 'new_tab',
  'ctrl+shift+q': 'close_tab',
  'ctrl+shift+enter': 'new_window',
  'ctrl+shift+w': 'close_window',
  'ctrl+shift+right': 'next_tab',
  'ctrl+shift+left': 'previous_tab',
  'ctrl+tab': 'next_tab',
  'ctrl+shift+tab': 'previous_tab',
  'ctrl+shift+]': 'next_window',
  'ctrl+shift+[': 'previous_window',
  'ctrl+shift+l': 'next_layout',
  'ctrl+shift+c': 'copy_to_clipboard',
  'ctrl+shift+v': 'paste_from_clipboard',
  'ctrl+shift+=': 'increase_font_size',
  'ctrl+shift+-': 'decrease_font_size',
  'ctrl+shift+backspace': 'reset_font_size',
  'ctrl+shift+f5': 'reload_config',
  'ctrl+shift+f2': 'edit_config',
  'ctrl+shift+f11': 'toggle_fullscreen',
  'ctrl+shift+a>m': 'increase_background_opacity',
  'ctrl+shift+a>l': 'decrease_background_opacity',
  'ctrl+shift+k': 'clear_terminal',
  'ctrl+shift+n': 'new_os_window',
};
for (let i = 1; i <= 9; i++) DEFAULT_MAPS[`ctrl+shift+${i}`] = `goto_tab ${i}`;

function coerce(key, raw) {
  const def = DEFAULTS[key];
  if (typeof def === 'number') { const n = Number(raw); return Number.isFinite(n) ? n : def; }
  if (typeof def === 'boolean') return /^(yes|true|y|on|1)$/i.test(raw);
  return raw;
}

function parseFile(file, cfg, maps, seen = new Set()) {
  const abs = path.resolve(file);
  if (seen.has(abs) || !fs.existsSync(abs)) return;
  seen.add(abs);
  for (let line of fs.readFileSync(abs, 'utf8').split(/\r?\n/)) {
    line = line.trim();
    if (!line || line.startsWith('#')) continue;
    const m = line.match(/^(\S+)\s*(.*)$/);
    const key = m[1], val = m[2].trim();
    if (key === 'include') parseFile(path.resolve(path.dirname(abs), val), cfg, maps, seen);
    else if (key === 'map') {
      const [keys, ...action] = val.split(/\s+/);
      maps[normalizeKeys(keys)] = action.join(' ') || 'no_op';
    } else if (key === 'clear_all_shortcuts') {
      if (/^(yes|true)$/i.test(val)) for (const k of Object.keys(maps)) delete maps[k];
    } else cfg[key] = key in DEFAULTS ? coerce(key, val) : val;
  }
}

function normalizeKeys(keys) {
  return keys.toLowerCase().split('>').map(chord =>
    chord.split('+').map(k => ({ control: 'ctrl', cmd: 'super', win: 'super', plus: '=', equal: '=', minus: '-', return: 'enter', esc: 'escape' }[k] || k))
      .sort((a, b) => order(a) - order(b)).join('+')).join('>');
}
const order = k => ['ctrl', 'alt', 'shift', 'super'].indexOf(k) + 1 || 9;

function load(file) {
  const cfg = { ...DEFAULTS };
  const maps = { ...DEFAULT_MAPS };
  try { parseFile(file, cfg, maps); } catch (e) { cfg._error = String(e); }
  cfg.maps = maps;
  return cfg;
}

module.exports = { load, DEFAULTS, DEFAULT_MAPS, normalizeKeys };
