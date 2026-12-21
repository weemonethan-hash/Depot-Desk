const { contextBridge, ipcRenderer, webUtils } = require('electron');
const call = (name, ...args) => ipcRenderer.invoke(name, ...args);
contextBridge.exposeInMainWorld('depot', {
  settings: () => call('settings:get'),
  save: value => call('settings:save', value),
  folder: () => call('dialog:folder'),
  pick: () => call('dialog:files'),
  dropped: files => call('files:local', Array.from(files, f => webUtils.getPathForFile(f))),
  lookup: id => call('files:lookup', id),
  search: query => call('games:search', query),
  openRepo: repo => call('repo:external', repo),
  install: items => call('files:install', items.map(({ token, index }) => ({ token, index }))),
  clear: () => call('files:clear'),
  restart: () => call('steam:restart'),
  external: url => call('browser:external', url)
});
