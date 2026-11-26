// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

const { app, BrowserWindow, ipcMain, shell, clipboard } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { execSync } = require('child_process');
const pty = require('@lydell/node-pty');
const config = require('./config');

const CONFIG_DIR = process.env.OZELOT_CONFIG_DIRECTORY || path.join(app.getPath('appData'), 'ozelot');
const CONFIG_FILE = path.join(CONFIG_DIR, 'ozelot.conf');

function ensureConfig() {
  if (!fs.existsSync(CONFIG_FILE)) {
    fs.mkdirSync(CONFIG_DIR, { recursive: true });
    fs.copyFileSync(path.join(__dirname, 'default.conf'), CONFIG_FILE);
  }
  const themes = path.join(CONFIG_DIR, 'themes');
  if (!fs.existsSync(themes)) {
    fs.mkdirSync(themes, { recursive: true });
    for (const f of fs.readdirSync(path.join(__dirname, 'themes')))
      fs.copyFileSync(path.join(__dirname, 'themes', f), path.join(themes, f));
  }
}

let cfg;
function reload() { cfg = config.load(CONFIG_FILE); return cfg; }

function detectShell() {
  if (cfg.shell) return cfg.shell;
  try { execSync('where pwsh.exe', { stdio: 'ignore' }); return 'pwsh.exe'; } catch { }
  return 'powershell.exe';
}

const ptys = new Map();
let nextId = 1;
const windows = new Set();

function material(c) {
  const m = String(c.background_material).toLowerCase();
  return ['acrylic', 'mica', 'tabbed'].includes(m) ? m : 'none';
}

function createWindow() {
  const win = new BrowserWindow({
    width: cfg.initial_window_width,
    height: cfg.initial_window_height,
    backgroundColor: '#00000000',
    backgroundMaterial: material(cfg),
    autoHideMenuBar: true,
    title: 'Ozelot',
    icon: path.join(__dirname, '..', 'build', 'icon.ico'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false },
  });
  win.setMenu(null);
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  windows.add(win);
  win.on('closed', () => {
    windows.delete(win);
    for (const [id, p] of ptys) if (p.owner === win) { try { p.proc.kill(); } catch { } ptys.delete(id); }
  });
  return win;
}

ipcMain.handle('config:get', () => cfg);
ipcMain.handle('config:path', () => CONFIG_FILE);
ipcMain.on('config:edit', () => shell.openPath(CONFIG_FILE));
ipcMain.on('window:new', () => createWindow());
ipcMain.on('window:fullscreen', e => { const w = BrowserWindow.fromWebContents(e.sender); w.setFullScreen(!w.isFullScreen()); });
ipcMain.on('window:title', (e, t) => BrowserWindow.fromWebContents(e.sender)?.setTitle(t));
ipcMain.on('clipboard:write', (_e, t) => clipboard.writeText(t));
ipcMain.handle('clipboard:read', () => clipboard.readText());

ipcMain.handle('pty:spawn', (e, { cols, rows, cwd }) => {
  const id = nextId++;
  const sh = detectShell();
  const args = cfg.shell_args ? cfg.shell_args.match(/(?:[^\s"]+|"[^"]*")+/g).map(a => a.replace(/^"|"$/g, '')) : [];
  const proc = pty.spawn(sh, args, {
    name: 'xterm-256color', cols, rows,
    cwd: cwd || cfg.startup_directory || os.homedir(),
    env: { ...process.env, TERM_PROGRAM: 'Ozelot', COLORTERM: 'truecolor' },
    useConpty: true,
  });
  const owner = BrowserWindow.fromWebContents(e.sender);
  ptys.set(id, { proc, owner });
  proc.onData(d => { if (!owner.isDestroyed()) owner.webContents.send('pty:data', id, d); });
  proc.onExit(({ exitCode }) => { ptys.delete(id); if (!owner.isDestroyed()) owner.webContents.send('pty:exit', id, exitCode); });
  return { id, shell: sh };
});
ipcMain.on('pty:write', (_e, id, d) => ptys.get(id)?.proc.write(d));
ipcMain.on('pty:resize', (_e, id, c, r) => { try { ptys.get(id)?.proc.resize(c, r); } catch { } });
ipcMain.on('pty:kill', (_e, id) => { try { ptys.get(id)?.proc.kill(); } catch { } ptys.delete(id); });

function broadcastConfig() {
  reload();
  for (const w of windows) { w.setBackgroundMaterial?.(material(cfg)); w.webContents.send('config:changed', cfg); }
}
ipcMain.on('config:reload', broadcastConfig);

app.whenReady().then(() => {
  ensureConfig();
  reload();
  // Live reload, like kitty's auto-reload on SIGUSR1
  let t;
  fs.watch(CONFIG_DIR, { recursive: true }, () => { clearTimeout(t); t = setTimeout(broadcastConfig, 150); });
  const win = createWindow();
  if (process.env.OZELOT_SMOKE) { // self-test: run a command, dump the screen, quit
    win.webContents.on('console-message', (_e, _l, m) => console.log('[renderer]', m));
    setTimeout(() => win.webContents.executeJavaScript(`window.ozelot.write(1, 'echo OZELOT_OK_' + (6*7) + '\\r')`), 3000);
    setTimeout(async () => {
      console.log(await win.webContents.executeJavaScript(
        `(() => { const b = document.querySelector('.pane') && tabs[0].panes[0].term.buffer.active; let s=''; for (let i=0;i<b.length;i++) s+=b.getLine(i).translateToString(true)+'\\n'; return s; })()`));
      app.exit(0);
    }, 6000);
  }
});
app.on('window-all-closed', () => app.quit());
