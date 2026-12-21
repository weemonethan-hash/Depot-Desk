const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');

const MAX_FILE = 64 * 1024 * 1024;
const MAX_TOTAL = 256 * 1024 * 1024;

function appId(value) {
  const id = String(value || '').trim();
  if (!/^[1-9]\d{0,9}$/.test(id)) throw new Error('Enter a valid Steam App ID.');
  return id;
}

function fileKind(name) {
  const ext = path.extname(name).toLowerCase();
  return ext === '.lua' ? 'lua' : ext === '.manifest' ? 'manifest' : null;
}

function safeName(name) {
  if (!name || name !== path.basename(name) || /[<>:"/\\|?*\x00-\x1f]/.test(name) ||
      /[. ]$/.test(name) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name) || !fileKind(name)) {
    throw new Error('Unsupported file name.');
  }
  return name;
}

function parseRepo(value) {
  const text = String(value || '').trim().replace(/^https:\/\/github\.com\//i, '').replace(/\.git\/?$/, '').replace(/\/$/, '');
  if (!/^[\w.-]+\/[\w.-]+$/.test(text) || text.split('/').some(p => p === '.' || p === '..')) {
    throw new Error('Use a GitHub repository such as owner/repository.');
  }
  return text;
}

function manifestReferences(luaText) {
  const names = new Set();
  const pattern = /\bsetManifestid\s*\(\s*["']?(\d+)["']?\s*,\s*["']?(\d+)["']?/gi;
  for (const match of String(luaText).matchAll(pattern)) names.add(match[1] + '_' + match[2] + '.manifest');
  return names;
}

function matchTree(tree, id, references = new Set()) {
  id = appId(id);
  const files = tree.filter(x => x.type === 'blob' && fileKind(x.path));
  const lua = files.filter(x => fileKind(x.path) === 'lua' && path.posix.basename(x.path).toLowerCase() === id + '.lua');
  const dirs = new Set(lua.map(x => path.posix.dirname(x.path)));
  return files.filter(x => lua.includes(x) || (fileKind(x.path) === 'manifest' &&
    (dirs.has(path.posix.dirname(x.path)) && path.posix.dirname(x.path) !== '.' ||
      x.path.split('/').slice(0, -1).includes(id) || path.posix.basename(x.path).startsWith(id + '_') ||
      references.has(path.posix.basename(x.path).toLowerCase()))))
    .map(x => ({ name: path.posix.basename(x.path), path: x.path, sha: x.sha, size: x.size, kind: fileKind(x.path) }));
}

async function installFiles(root, entries, backupRoot, overwrite = false) {
  if (!root || !path.isAbsolute(root)) throw new Error('Choose your Steam installation in Settings.');
  const executable = await fs.stat(path.join(root, 'steam.exe')).catch(() => null);
  if (!executable?.isFile()) throw new Error('The selected folder must contain steam.exe.');
  if (!entries.length || entries.length > 500) throw new Error('Select between 1 and 500 files.');
  let total = 0;
  const seen = new Set();
  const plans = entries.map(entry => {
    const name = safeName(entry.name);
    const kind = fileKind(name);
    if (!Buffer.isBuffer(entry.data) || entry.data.length > MAX_FILE) throw new Error('File exceeds the 64 MB limit.');
    total += entry.data.length;
    const dest = path.join(root, 'config', kind === 'lua' ? 'stplug-in' : 'depotcache', name);
    const key = dest.toLowerCase();
    if (seen.has(key)) throw new Error('Duplicate destination: ' + name);
    seen.add(key);
    return { ...entry, dest, kind };
  });
  if (total > MAX_TOTAL) throw new Error('Selection exceeds the 256 MB limit.');
  for (const p of plans) {
    const stat = await fs.lstat(p.dest).catch(e => { if (e.code !== 'ENOENT') throw e; return null; });
    if (stat && (!stat.isFile() || stat.isSymbolicLink())) throw new Error('Unsafe destination: ' + p.name);
    if (stat && !overwrite) throw new Error('File already exists: ' + p.name + '. Enable replacement in Settings.');
    p.exists = !!stat;
  }
  const batch = path.join(backupRoot, new Date().toISOString().replace(/[:.]/g, '-') + '-' + crypto.randomBytes(3).toString('hex'));
  const written = [];
  try {
    for (const p of plans) {
      await fs.mkdir(path.dirname(p.dest), { recursive: true });
      const realRoot = await fs.realpath(root);
      const realDir = await fs.realpath(path.dirname(p.dest));
      const rel = path.relative(realRoot, realDir);
      if (rel.startsWith('..') || path.isAbsolute(rel)) throw new Error('Steam destination points outside the installation.');
      let backup;
      if (p.exists) {
        backup = path.join(batch, p.kind, p.name);
        await fs.mkdir(path.dirname(backup), { recursive: true });
        await fs.copyFile(p.dest, backup);
      }
      const temp = p.dest + '.' + crypto.randomBytes(6).toString('hex') + '.tmp';
      try {
        await fs.writeFile(temp, p.data, { flag: 'wx' });
        if (p.exists) await fs.rename(temp, p.dest);
        else { await fs.copyFile(temp, p.dest, require('node:fs').constants.COPYFILE_EXCL); await fs.unlink(temp); }
      } finally { await fs.unlink(temp).catch(() => {}); }
      written.push({ ...p, backup });
    }
  } catch (error) {
    for (const p of written.reverse()) {
      if (p.backup) await fs.copyFile(p.backup, p.dest).catch(() => {});
      else await fs.unlink(p.dest).catch(() => {});
    }
    throw error;
  }
  return { count: written.length, backup: written.some(p => p.backup) ? batch : null };
}

module.exports = { appId, fileKind, safeName, parseRepo, manifestReferences, matchTree, installFiles, MAX_FILE, MAX_TOTAL };
