// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('ozelot', {
  getConfig: () => ipcRenderer.invoke('config:get'),
  reloadConfig: () => ipcRenderer.send('config:reload'),
  editConfig: () => ipcRenderer.send('config:edit'),
  onConfig: cb => ipcRenderer.on('config:changed', (_e, c) => cb(c)),
  spawn: opts => ipcRenderer.invoke('pty:spawn', opts),
  write: (id, d) => ipcRenderer.send('pty:write', id, d),
  resize: (id, c, r) => ipcRenderer.send('pty:resize', id, c, r),
  kill: id => ipcRenderer.send('pty:kill', id),
  onData: cb => ipcRenderer.on('pty:data', (_e, id, d) => cb(id, d)),
  onExit: cb => ipcRenderer.on('pty:exit', (_e, id, code) => cb(id, code)),
  newWindow: () => ipcRenderer.send('window:new'),
  toggleFullscreen: () => ipcRenderer.send('window:fullscreen'),
  setTitle: t => ipcRenderer.send('window:title', t),
  copy: t => ipcRenderer.send('clipboard:write', t),
  paste: () => ipcRenderer.invoke('clipboard:read'),
});
