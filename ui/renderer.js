const icons = {
  layers: '<path d="m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5"/>',
  upload: '<path d="M12 16V4m-5 5 5-5 5 5M4 16v4h16v-4"/>',
  settings: '<path d="m10 3-.7 2.4-2 .9-2.2-1.1-2 3.5 1.8 1.7v2.8l-1.8 1.7 2 3.5 2.2-1.1 2 .9.7 2.4h4l.7-2.4 2-.9 2.2 1.1 2-3.5-1.8-1.7v-2.8l1.8-1.7-2-3.5-2.2 1.1-2-.9L14 3h-4Z"/><circle cx="12" cy="12" r="3"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
  cursor: '<path d="m5 3 14 10-7 1-3 7L5 3Z"/>',
  file: '<path d="M6 3h8l5 5v13H6V3Zm8 0v6h5M9 13h7m-7 4h7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  external: '<path d="M13 4h7v7m0-7L9 15M10 5H5v14h14v-5"/>',
  back: '<path d="m14 5-7 7 7 7"/>',
  home: '<path d="m3 11 9-8 9 8M6 10v10h12V10m-8 10v-6h4v6"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  refresh: '<path d="M20 8a8 8 0 0 0-14-2L3 9m0-5v5h5m-4 7a8 8 0 0 0 14 2l3-3m0 5v-5h-5"/>',
  branch: '<circle cx="6" cy="5" r="2"/><circle cx="6" cy="19" r="2"/><circle cx="18" cy="6" r="2"/><path d="M6 7v10m12-9c0 5-12 3-12 7"/>'
};
function icon(name) {
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (icons[name] || '') + '</svg>';
}
function paintIcons(root = document) {
  root.querySelectorAll('[data-icon]').forEach(el => { el.innerHTML = icon(el.dataset.icon); });
}
function setAppearance(theme, density) {
  const themes = ['blue', 'violet', 'mint', 'amber'];
  const densities = ['comfortable', 'compact'];
  const selectedTheme = themes.includes(theme) ? theme : 'blue';
  const selectedDensity = densities.includes(density) ? density : 'comfortable';
  document.documentElement.dataset.theme = selectedTheme;
  document.documentElement.dataset.density = selectedDensity;
  document.querySelectorAll('[data-theme-option]').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.themeOption === selectedTheme));
  });
  document.querySelectorAll('[data-density-option]').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.densityOption === selectedDensity));
  });
  return { theme: selectedTheme, density: selectedDensity };
}
function setupAppearance() {
  let appearance = setAppearance(localStorage.getItem('appearance-theme'), localStorage.getItem('appearance-density'));
  document.querySelectorAll('[data-theme-option]').forEach(button => {
    button.addEventListener('click', () => {
      appearance = setAppearance(button.dataset.themeOption, appearance.density);
      localStorage.setItem('appearance-theme', appearance.theme);
    });
  });
  document.querySelectorAll('[data-density-option]').forEach(button => {
    button.addEventListener('click', () => {
      appearance = setAppearance(appearance.theme, button.dataset.densityOption);
      localStorage.setItem('appearance-density', appearance.density);
    });
  });
}
const $ = id => document.getElementById(id);
let page = 'workspace', settings = {}, workspaceFiles = [], localFiles = [], web = null, currentUrl = 'https://steamdb.info/', busy = false, toastTimer;
let searchTimer, searchVersion = 0, chosenGame = null;
const presets = ['steamtools-games/ManifestHub3', 'Steam-lua/ManifestHub'];
const games = [
  { id: '730', name: 'Counter-Strike 2', type: 'Action' },
  { id: '1245620', name: 'ELDEN RING', type: 'Action RPG' },
  { id: '1091500', name: 'Cyberpunk 2077', type: 'RPG' },
  { id: '570', name: 'Dota 2', type: 'MOBA' }
];
function notify(message, error = false) {
  $('toast').textContent = String(message).replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '');
  $('toast').className = 'visible' + (error ? ' error' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').className = ''; }, 5000);
}
async function attempt(fn) {
  try { await fn(); } catch (e) { notify(e.message || e, true); }
}
function navigate(name) {
  page = name;
  for (const key of ['workspace', 'imports', 'settings']) $(key + '-page').hidden = key !== name;
  document.querySelectorAll('.nav').forEach(el => el.classList.toggle('active', el.dataset.page === name));
  $('crumb-page').textContent = { workspace: 'Add to Steam', imports: 'Local files', settings: 'Settings' }[name];
  if (name === 'settings') fillSettings();
}
function fillSettings() {
  $('steam-root').value = settings.steamRoot || '';
  $('repo').value = settings.repo || '';
  $('overwrite').checked = !!settings.overwrite;
  $('source-preset').value = presets.includes(settings.repo) && settings.sourceMode === 'branch' ? settings.repo : 'custom';
  $('source-mode').value = settings.sourceMode || 'tree';
}
function status() {
  $('root-status').textContent = settings.steamRoot || 'Not configured';
  document.querySelector('.connection .status-dot').classList.toggle('off', !settings.steamRoot);
  $('source-label').textContent = settings.repo || 'Configure GitHub source';
}
function selectedGame() {
  const id = $('appid').value.trim();
  const game = games.find(g => g.id === id) || (chosenGame?.id === id ? chosenGame : null);
  const info = $('selected-info');
  info.classList.toggle('chosen', /^[1-9]\d{0,9}$/.test(id));
  info.innerHTML = icon('cursor') + '<span></span>';
  info.lastChild.textContent = /^[1-9]\d{0,9}$/.test(id) ? (game ? game.name + ' · ' : 'Selected App ID · ') + id : 'No game selected yet';
  document.querySelectorAll('.game').forEach(el => el.classList.toggle('selected', el.dataset.id === id));
}
function renderFiles() {
  for (const [files, list, count, button] of [
    [workspaceFiles, 'file-list', 'file-count', 'install'],
    [localFiles, 'local-list', 'local-count', 'local-install']
  ]) {
    const el = $(list);
    el.replaceChildren();
    if (!files.length) {
      el.innerHTML = '<div class="empty"><div class="empty-icon">' + icon('file') + '</div><strong>No files loaded</strong><span>' +
        (list === 'file-list' ? 'Find a game or drop your own files below.' : 'Choose files to begin.') + '</span></div>';
    }
    files.forEach(f => {
      const row = document.createElement('div');
      row.className = 'file-row';
      row.innerHTML = '<input type="checkbox" aria-label="Select file">' + icon('file') + '<div class="file-meta"><strong></strong><small></small></div>';
      const check = row.querySelector('input');
      check.checked = f.checked !== false;
      check.addEventListener('change', () => { f.checked = check.checked; updateCount(files, count, button); });
      row.querySelector('strong').textContent = f.name;
      row.querySelector('small').textContent = (f.kind === 'lua' ? 'Lua script' : 'Manifest') + ' · ' + formatSize(f.size);
      el.append(row);
    });
    updateCount(files, count, button);
  }
}
function formatSize(n) {
  if (n < 1024) return n + ' B';
  if (n < 1048576) return (n / 1024).toFixed(1) + ' KB';
  return (n / 1048576).toFixed(1) + ' MB';
}
function updateCount(files, count, button) {
  const n = files.filter(f => f.checked !== false).length;
  $(count).textContent = n + (n === 1 ? ' file selected' : ' files selected');
  $(button).disabled = !n || busy;
}
function setBusy(value) {
  busy = value;
  $('find').disabled = value;
  renderFiles();
}
async function findFiles() {
  if (busy) return;
  const id = $('appid').value.trim();
  if (!/^[1-9]\d{0,9}$/.test(id)) throw new Error('Enter a valid Steam App ID.');
  if (!settings.repo) { navigate('settings'); throw new Error('Set a GitHub source in Settings first.'); }
  setBusy(true);
  try {
    const found = await window.depot.lookup(id);
    workspaceFiles = found;
    if (!found.length) notify('No matching Lua or manifest files found in this repository.', true);
    else notify('Files found. Review them before adding to Steam.');
  } finally { setBusy(false); }
}
async function importFiles(files) {
  if (busy || !files.length) return;
  if (page === 'settings') navigate('imports');
  const target = page;
  const entries = await window.depot.dropped(files);
  addLocal(entries, target);
}
function addLocal(entries, target) {
  if (!entries.length) return;
  if (target === 'imports') localFiles = [...localFiles, ...entries];
  else workspaceFiles = [...workspaceFiles, ...entries];
  renderFiles();
  notify(entries.length + ' file(s) loaded for review.');
}
async function pickFiles(target) {
  if (busy) return;
  addLocal(await window.depot.pick(), target);
}
async function install(target) {
  if (busy) return;
  if (!settings.steamRoot) { navigate('settings'); throw new Error('Choose your Steam folder first.'); }
  const files = (target === 'imports' ? localFiles : workspaceFiles).filter(f => f.checked !== false);
  if (!files.length) return;
  setBusy(true);
  try {
    const result = await window.depot.install(files);
    workspaceFiles = []; localFiles = [];
    notify(result.count + ' file(s) added to Steam.' + (result.backup ? ' Replaced files were backed up.' : ''));
    $('restart-dialog').showModal();
  } finally { setBusy(false); }
}
function updateAddress(url) {
  try {
    const u = new URL(url);
    if (u.hostname !== 'steamdb.info') return;
    currentUrl = url;
    $('address-text').textContent = u.hostname + u.pathname;
    const match = u.pathname.match(/^\/app\/([1-9]\d{0,9})(?:\/|$)/);
    if (match) {
      if ($('appid').value !== match[1]) { $('appid').value = match[1]; workspaceFiles = []; renderFiles(); }
      if (chosenGame?.id !== match[1]) {
        chosenGame = { id: match[1], name: games.find(g => g.id === match[1])?.name || 'Steam game' };
        renderDetail();
      }
      selectedGame();
    }
  } catch {}
}
function browse(url) {
  if (!web) {
    web = document.createElement('webview');
    web.setAttribute('src', url);
    web.addEventListener('did-navigate', e => updateAddress(e.url));
    web.addEventListener('did-navigate-in-page', e => { if (e.isMainFrame) updateAddress(e.url); });
    web.addEventListener('did-fail-load', e => {
      if (e.isMainFrame && e.errorCode !== -3) notify('SteamDB could not load here. Try opening it in your browser or enter an App ID.', true);
    });
    $('web-container').append(web);
  } else web.loadURL(url);
  $('browser-home').hidden = true;
  $('web-container').hidden = false;
  updateAddress(url);
}
function browserHome() {
  if (web) { web.remove(); web = null; }
  $('web-container').hidden = true;
  $('browser-home').hidden = false;
  currentUrl = 'https://steamdb.info/';
  $('address-text').textContent = 'steamdb.info';
}
function selectGame(id, name) {
  $('appid').value = id;
  workspaceFiles = [];
  chosenGame = { id, name: name || games.find(g => g.id === id)?.name || 'Steam game' };
  $('db-query').value = '';
  searchVersion++;
  $('search-section').hidden = true;
  $('quick-section').hidden = false;
  selectedGame(); renderFiles();
  renderDetail();
}
function renderDetail() {
  const detail = $('game-detail');
  detail.replaceChildren();
  detail.hidden = !chosenGame;
  if (!chosenGame) return;
  const game = chosenGame;
  const image = document.createElement('img');
  image.alt = '';
  image.src = 'https://cdn.akamai.steamstatic.com/steam/apps/' + game.id + '/header.jpg';
  image.onerror = () => { image.hidden = true; };
  const title = document.createElement('div');
  title.className = 'detail-title'; title.textContent = game.name;
  const meta = document.createElement('div');
  meta.className = 'detail-meta'; meta.textContent = 'Selected App ID · ' + game.id;
  const actions = document.createElement('div'); actions.className = 'detail-actions';
  const view = document.createElement('button');
  view.className = 'secondary'; view.textContent = 'View SteamDB';
  view.onclick = () => browse('https://steamdb.info/app/' + game.id + '/');
  const clear = document.createElement('button');
  clear.className = 'secondary'; clear.textContent = 'Clear';
  clear.onclick = () => { chosenGame = null; $('appid').value = ''; workspaceFiles = []; selectedGame(); renderFiles(); renderDetail(); };
  actions.append(view, clear); detail.append(image, title, meta, actions);
}
async function searchCatalog() {
  const query = $('db-query').value.trim();
  const version = ++searchVersion;
  const section = $('search-section'), results = $('search-results');
  section.hidden = query.length < 2;
  $('quick-section').hidden = query.length >= 2;
  $('game-detail').hidden = query.length >= 2 || !chosenGame;
  if (query.length < 2) return;
  results.innerHTML = '<div class="search-message">Searching…</div>';
  try {
    const found = /^[1-9]\d{1,9}$/.test(query) ? [{ id: query, name: 'App ID ' + query }] : await window.depot.search(query);
    if (version !== searchVersion) return;
    results.replaceChildren();
    if (!found.length) { results.innerHTML = '<div class="search-message">No games found. Try another name or enter an App ID.</div>'; return; }
    for (const game of found) {
      const b = document.createElement('button'); b.className = 'game';
      b.innerHTML = '<img alt=""><span><strong></strong><small></small></span><span class="game-arrow">' + icon('arrow') + '</span>';
      b.querySelector('img').src = 'https://cdn.akamai.steamstatic.com/steam/apps/' + game.id + '/header.jpg';
      b.querySelector('img').onerror = e => { e.target.hidden = true; };
      b.querySelector('strong').textContent = game.name;
      b.querySelector('small').textContent = 'App ID ' + game.id;
      b.onclick = () => selectGame(game.id, game.name);
      results.append(b);
    }
  } catch {
    if (version === searchVersion) results.innerHTML = '<div class="search-message">Search unavailable. Enter an App ID or try again.</div>';
  }
}
function setup() {
  paintIcons();
  setupAppearance();
  games.forEach(g => {
    const b = document.createElement('button');
    b.className = 'game'; b.dataset.id = g.id;
    b.innerHTML = '<img alt="" src="art/' + g.id + '.jpg"><span><strong></strong><small></small></span><span class="game-arrow">' + icon('arrow') + '</span>';
    b.querySelector('strong').textContent = g.name;
    b.querySelector('small').textContent = g.type + ' · ' + g.id;
    b.addEventListener('click', () => selectGame(g.id, g.name));
    $('quick-games').append(b);
  });
  document.querySelectorAll('.nav').forEach(b => b.addEventListener('click', () => navigate(b.dataset.page)));
  $('open-settings').onclick = () => navigate('settings');
  $('appid').addEventListener('input', () => { selectedGame(); workspaceFiles = []; chosenGame = null; renderDetail(); renderFiles(); });
  $('appid').addEventListener('keydown', e => { if (e.key === 'Enter') attempt(findFiles); });
  $('find').onclick = () => attempt(findFiles);
  $('install').onclick = () => attempt(() => install('workspace'));
  $('local-install').onclick = () => attempt(() => install('imports'));
  $('drop-zone').onclick = () => attempt(() => pickFiles('workspace'));
  $('local-drop').onclick = () => attempt(() => pickFiles('imports'));
  for (const zone of [$('drop-zone'), $('local-drop')]) {
    zone.addEventListener('dragover', e => { e.preventDefault(); zone.classList.add('dragging'); });
    zone.addEventListener('dragleave', () => zone.classList.remove('dragging'));
    zone.addEventListener('drop', e => {
      e.preventDefault(); e.stopPropagation(); zone.classList.remove('dragging');
      const files = Array.from(e.dataTransfer.files);
      attempt(() => importFiles(files));
    });
  }
  window.addEventListener('dragover', e => e.preventDefault());
  window.addEventListener('drop', e => e.preventDefault());
  $('db-query').oninput = () => {
    clearTimeout(searchTimer); searchVersion++;
    searchTimer = setTimeout(searchCatalog, 300);
  };
  $('db-search').onsubmit = e => { e.preventDefault(); clearTimeout(searchTimer); searchCatalog(); };
  $('home').onclick = browserHome;
  $('back').onclick = () => { if (web && web.canGoBack()) web.goBack(); else browserHome(); };
  $('forward').onclick = () => { if (web && web.canGoForward()) web.goForward(); };
  $('external').onclick = () => attempt(() => window.depot.external(currentUrl));
  $('browse-root').onclick = () => attempt(async () => { const p = await window.depot.folder(); if (p) $('steam-root').value = p; });
  $('source-settings').onclick = () => navigate('settings');
  $('source-preset').onchange = () => {
    const preset = $('source-preset').value;
    if (preset !== 'custom') { $('repo').value = preset; $('source-mode').value = 'branch'; }
  };
  for (const field of [$('repo'), $('source-mode')]) field.oninput = () => {
    $('source-preset').value = presets.includes($('repo').value) && $('source-mode').value === 'branch' ? $('repo').value : 'custom';
  };
  $('view-repo').onclick = () => attempt(() => window.depot.openRepo($('repo').value));
  $('settings-form').onsubmit = e => {
    e.preventDefault();
    attempt(async () => {
      settings = await window.depot.save({ steamRoot: $('steam-root').value, repo: $('repo').value, sourceMode: $('source-mode').value, overwrite: $('overwrite').checked });
      status(); fillSettings(); notify('Settings saved.');
    });
  };
  $('later').onclick = () => $('restart-dialog').close();
  $('restart').onclick = () => attempt(async () => { await window.depot.restart(); $('restart-dialog').close(); });
  renderFiles();
  attempt(async () => { settings = await window.depot.settings(); status(); fillSettings(); });
}
setup();
