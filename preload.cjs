const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktop', {
  shell: 2,
  check: () => ipcRenderer.invoke('update:check'),
  apply: () => ipcRenderer.invoke('update:apply'),
  bootOk: () => ipcRenderer.invoke('boot:ok'),
  latestBackup: (folder) => ipcRenderer.invoke('backup:latest', folder),
  chooseBackupFolder: () => ipcRenderer.invoke('backup:chooseFolder'),
  onStatus: (cb) => {
    const handler = (_e, data) => cb(data);
    ipcRenderer.on('update:status', handler);
    return () => ipcRenderer.removeListener('update:status', handler);
  },
});
