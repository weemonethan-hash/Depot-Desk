const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const core = require('./lib/core');
const run = promisify(execFile);

let win, settings;
const staged = new Map();
let treeCache;
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
const defaults = () => ({ steamRoot: '', repo: 'steamtools-games/ManifestHub3', sourceMode: 'branch', overwrite: false });

async function detectSteam() {
  const candidates = [];
  if (process.platform === 'win32') {
    try {
      const { stdout } = await run('reg.exe', ['query', 'HKCU\\Software\\Valve\\Steam', '/v', 'SteamPath']);
      const match = stdout.match(/SteamPath\s+REG_SZ\s+(.+)/i);
      if (match) candidates.push(match[1].trim());
    } catch {}
    candidates.push(path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Steam'));
  }
  for (const root of candidates) {
    if ((await fs.stat(path.join(root, 'steam.exe')).catch(() => null))?.isFile()) return path.normalize(root);
  }
  return '';
}

async function saveSettings(next) {
  await fs.mkdir(path.dirname(settingsFile()), { recursive: true });
  await fs.writeFile(settingsFile(), JSON.stringify(next, null, 2));
  settings = next;
  return settings;
}

function stage(entries) {
  const token = crypto.randomUUID();
  if (staged.size >= 12) staged.delete(staged.keys().next().value);
  staged.set(token, entries);
  return entries.map((e, index) => ({ token, index, name: e.name, kind: core.fileKind(e.name), size: e.size ?? e.data?.length }));
}

async function stageLocal(paths) {
  if (!Array.isArray(paths) || paths.length > 500) throw new Error('Select up to 500 files.');
  const entries = [];
  let total = 0;
  for (const filename of paths) {
    const name = core.safeName(path.basename(filename));
    const stat = await fs.stat(filename);
    if (!stat.isFile() || stat.size > core.MAX_FILE) throw new Error('Invalid or oversized file: ' + name);
    total += stat.size;
    if (total > core.MAX_TOTAL) throw new Error('Selection exceeds 256 MB.');
    const data = await fs.readFile(filename);
    entries.push({ name, data });
  }
  return entries.length ? stage(entries) : [];
}

async function github(endpoint) {
  const res = await fetch('https://api.github.com' + endpoint, {
    headers: { 'User-Agent': 'Depot-Desk', Accept: 'application/vnd.github+json' },
    signal: AbortSignal.timeout(30000)
  });
  if (!res.ok) throw new Error(res.status === 403 || res.status === 429
    ? 'GitHub rate limit reached or access denied. Try again later.'
    : 'GitHub returned ' + res.status + '. Check the repository and its visibility.');
  return res.json();
}

async function lookup(id) {
  id = core.appId(id);
  if (!settings.repo) throw new Error('Set a GitHub repository in Settings first.');
  const repo = core.parseRepo(settings.repo);
  if (settings.sourceMode === 'branch') {
    const contents = await github('/repos/' + repo + '/contents/?ref=' + id);
    if (!Array.isArray(contents)) throw new Error('This source does not contain an App ID branch.');
    const lua = contents.find(x => x.type === 'file' && x.name.toLowerCase() === id + '.lua');
    if (!lua) return [];
    const files = contents.filter(x => x.type === 'file' && (x === lua || core.fileKind(x.name) === 'manifest'));
    if (files.length > 500) throw new Error('Too many matching files.');
    return stage(files.map(x => ({ name: x.name, sha: x.sha, size: x.size, kind: core.fileKind(x.name), repo })));
  }
  if (!treeCache || treeCache.repo !== repo || Date.now() - treeCache.time > 60000) {
    const tree = await github('/repos/' + repo + '/git/trees/HEAD?recursive=1');
    if (tree.truncated) throw new Error('This repository is too large to search. Use a smaller repository.');
    treeCache = { repo, tree: tree.tree, time: Date.now() };
  }
  const lua = treeCache.tree.find(x => x.type === 'blob' && path.posix.basename(x.path).toLowerCase() === id + '.lua');
  let luaData, references = new Set();
  if (lua) {
    if (lua.size > core.MAX_FILE) throw new Error('Lua file exceeds the 64 MB limit.');
    const blob = await github('/repos/' + repo + '/git/blobs/' + lua.sha);
    if (blob.encoding !== 'base64') throw new Error('Unsupported GitHub file encoding.');
    luaData = Buffer.from(blob.content, 'base64');
    references = core.manifestReferences(luaData.toString('utf8'));
  }
  const found = core.matchTree(treeCache.tree, id, references);
  if (found.length > 500) throw new Error('Too many matching files.');
  return found.length ? stage(found.map(e => ({ ...e, repo, data: e.sha === lua?.sha ? luaData : undefined }))) : [];
}

let searchCache = new Map();
async function searchGames(query) {
  const term = String(query || '').trim().slice(0, 100);
  if (term.length < 2) return [];
  const key = term.toLowerCase();
  if (searchCache.has(key)) return searchCache.get(key);
  const url = 'https://store.steampowered.com/api/storesearch/?term=' + encodeURIComponent(term) + '&l=english&cc=us';
  const response = await fetch(url, { signal: AbortSignal.timeout(12000) });
  if (!response.ok) throw new Error('Steam search is unavailable. Try again or enter an App ID.');
  const data = await response.json();
  const items = (data.items || []).slice(0, 12).filter(x => Number.isInteger(x.id) && typeof x.name === 'string')
    .map(x => ({ id: String(x.id), name: x.name }));
  if (searchCache.size >= 100) searchCache.delete(searchCache.keys().next().value);
  searchCache.set(key, items);
  return items;
}

function handle(name, fn) {
  ipcMain.handle(name, async (event, ...args) => {
    if (!win || event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame) throw new Error('Invalid sender.');
    return fn(...args);
  });
}

function steamUrl(url) {
  try { const u = new URL(url); return u.protocol === 'https:' && u.hostname === 'steamdb.info' && !u.port && !u.username && !u.password; }
  catch { return false; }
}

async function createWindow() {
  win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 1000, minHeight: 680, backgroundColor: '#10141e',
    title: 'Depot Desk Beta 1.0',
    icon: path.join(__dirname, 'assets', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true,
      nodeIntegration: false, sandbox: true, webviewTag: true }
  });
  win.removeMenu();
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.webContents.on('will-attach-webview', (event, prefs, params) => {
    if (!steamUrl(params.src)) { event.preventDefault(); return; }
    delete prefs.preload;
    prefs.nodeIntegration = false;
    prefs.contextIsolation = true;
    prefs.sandbox = true;
  });
  win.webContents.on('did-attach-webview', (_event, contents) => {
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
    contents.on('will-navigate', (event, url) => { if (!steamUrl(url)) event.preventDefault(); });
    contents.on('will-redirect', (event, url) => { if (!steamUrl(url)) event.preventDefault(); });
  });
  await win.loadFile(path.join(__dirname, 'ui', 'index.html'));
}

app.whenReady().then(async () => {
  try {
    const saved = JSON.parse(await fs.readFile(settingsFile(), 'utf8'));
    settings = { ...defaults(), ...saved };
    if (saved.repo && !saved.sourceMode) settings.sourceMode = 'tree';
    if (!settings.repo) { settings.repo = defaults().repo; settings.sourceMode = 'branch'; }
  }
  catch { settings = defaults(); }
  if (!settings.steamRoot) settings.steamRoot = await detectSteam();

  handle('settings:get', () => settings);
  handle('settings:save', async input => {
    const steamRoot = String(input.steamRoot || '').trim();
    if (steamRoot && (!path.isAbsolute(steamRoot) || !(await fs.stat(path.join(steamRoot, 'steam.exe')).catch(() => null))?.isFile())) {
      throw new Error('Choose a folder containing steam.exe.');
    }
    const repo = String(input.repo || '').trim() ? core.parseRepo(input.repo) : '';
    treeCache = null;
    return saveSettings({ steamRoot, repo, sourceMode: input.sourceMode === 'branch' ? 'branch' : 'tree', overwrite: input.overwrite === true });
  });
  handle('dialog:folder', async () => (await dialog.showOpenDialog(win, { properties: ['openDirectory'] })).filePaths[0] || '');
  handle('dialog:files', async () => {
    const result = await dialog.showOpenDialog(win, { properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Steam files', extensions: ['lua', 'manifest'] }] });
    return result.canceled ? [] : stageLocal(result.filePaths);
  });
  handle('files:local', stageLocal);
  handle('files:lookup', lookup);
  handle('games:search', searchGames);
  handle('files:clear', () => { staged.clear(); });
  handle('files:install', async selection => {
    if (!Array.isArray(selection) || !selection.length || selection.length > 500) throw new Error('Choose files first.');
    const entries = [];
    let total = 0;
    for (const item of selection) {
      const e = staged.get(item.token)?.[item.index];
      if (!e) throw new Error('File selection expired. Import or search again.');
      if ((e.size ?? e.data?.length ?? 0) > core.MAX_FILE) throw new Error('File exceeds 64 MB: ' + e.name);
      let data = e.data;
      if (!data) {
        if (!/^[a-f0-9]{40}$/i.test(e.sha)) throw new Error('Invalid GitHub file reference.');
        const blob = await github('/repos/' + e.repo + '/git/blobs/' + e.sha);
        if (blob.encoding !== 'base64') throw new Error('Unsupported GitHub file encoding.');
        data = Buffer.from(blob.content, 'base64');
      }
      total += data.length;
      if (total > core.MAX_TOTAL) throw new Error('Selection exceeds 256 MB.');
      entries.push({ name: e.name, data });
    }
    const result = await core.installFiles(settings.steamRoot, entries, path.join(app.getPath('userData'), 'backups'), settings.overwrite);
    staged.clear();
    return result;
  });
  handle('steam:restart', () => shell.openExternal('steam://restart'));
  handle('browser:external', url => {
    if (!steamUrl(url)) throw new Error('Only SteamDB links are allowed.');
    return shell.openExternal(url);
  });
  handle('repo:external', repo => shell.openExternal('https://github.com/' + core.parseRepo(repo)));
  await createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
