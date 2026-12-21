const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { appId, safeName, parseRepo, manifestReferences, matchTree, installFiles } = require('../lib/core');

test('validates IDs, repositories and file names', () => {
  assert.equal(appId(' 730 '), '730');
  for (const id of ['0', '../730', 'abc', '12345678901']) assert.throws(() => appId(id));
  assert.equal(parseRepo('https://github.com/example/files.git'), 'example/files');
  assert.throws(() => parseRepo('https://example.com/a/b'));
  for (const name of ['../x.lua', 'CON.lua', 'bad.exe', 'x:stream.lua']) assert.throws(() => safeName(name));
  assert.equal(safeName('123_456.manifest'), '123_456.manifest');
});

test('matches game files without including unrelated folders', () => {
  const tree = ['730/730.lua', '730/123_456.manifest', '570/570.lua', '570/999_123.manifest', 'other.txt']
    .map(p => ({ type: 'blob', path: p, sha: 'a'.repeat(40), size: 10 }));
  assert.deepEqual(matchTree(tree, '730').map(x => x.name), ['730.lua', '123_456.manifest']);
});

test('matches manifest names referenced by Lua in flat repositories', () => {
  const references = manifestReferences('setManifestid(123, "456", 99)');
  const tree = ['730.lua', '123_456.manifest', '999_888.manifest'].map(p => ({ type: 'blob', path: p }));
  assert.deepEqual(matchTree(tree, '730', references).map(x => x.name), ['730.lua', '123_456.manifest']);
});

test('installs to Steam folders, prevents collisions and backs up replacements', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'depot-desk-test-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const root = path.join(dir, 'Steam');
  const backups = path.join(dir, 'backups');
  await fs.mkdir(root);
  await fs.writeFile(path.join(root, 'steam.exe'), '');
  const files = [{ name: '730.lua', data: Buffer.from('first') }, { name: '123_456.manifest', data: Buffer.from('manifest') }];
  assert.equal((await installFiles(root, files, backups)).count, 2);
  const lua = path.join(root, 'config', 'stplug-in', '730.lua');
  assert.equal(await fs.readFile(lua, 'utf8'), 'first');
  assert.equal(await fs.readFile(path.join(root, 'config', 'depotcache', '123_456.manifest'), 'utf8'), 'manifest');
  await assert.rejects(installFiles(root, files, backups), /already exists/);
  const result = await installFiles(root, [{ name: '730.lua', data: Buffer.from('second') }], backups, true);
  assert.equal(await fs.readFile(lua, 'utf8'), 'second');
  assert.equal(await fs.readFile(path.join(result.backup, 'lua', '730.lua'), 'utf8'), 'first');
  await assert.rejects(installFiles(root, [files[0], files[0]], backups, true), /Duplicate/);
});
