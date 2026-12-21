const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('stoolPet', {
  onUpdate: (cb) => ipcRenderer.on('pet-update', (_evt, payload) => cb(payload)),
  onEvent: (cb) => ipcRenderer.on('pet-event', (_evt, payload) => cb(payload)),
  setIgnoreMouse: (ignore) => ipcRenderer.send('set-ignore-mouse', ignore),
  dragStart: () => ipcRenderer.send('drag-start'),
  dragMove: () => ipcRenderer.send('drag-move'),
  dragEnd: () => ipcRenderer.send('drag-end'),
  updateRot: (rot) => ipcRenderer.send('update-rot', rot),
  vacuumPopped: () => ipcRenderer.send('vacuum-popped'),
  showContextMenu: () => ipcRenderer.send('show-context-menu'),
});
