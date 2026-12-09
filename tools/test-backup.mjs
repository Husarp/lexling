import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { test } from 'node:test';
import { deflateSync, inflateSync } from 'node:zlib';
import { readBackupFile, makeBackupFile } from '../app/js/backup-file.js';
import { BACKUP_SECTIONS, checkedBackup, restoreBackupSections } from '../app/js/backup-data.js';

const game = (id, updated, extra = {}) => ({ id, mode: 'guess', lang: 'pl', updated, ...extra });
const local = {
  stats: { played: 10, timeMs: 200, bestWin: 2, hardest: { w: 'mróz', score: 80 }, unique: ['pl:mróz'],
    lt: { won: 8, bestStreak: 4 }, cn: { longest: { w: 'książka' } },
    rec: { a: { end: 'won', ms: 10 }, shared: { end: null, ms: 100, pr: 1 } } },
  achievements: { since: 20, fair: 1, n: { guess: 4, tiles: 20 }, got: { one: 12, shared: 22 }, lengths: [3, 5] },
  games: {
    active: [game('a', 1), game('shared', 10), game('completed', 10)],
    finished: [game('latest', 1, { endedAt: 20 })],
    kept: [game('old', 1, { endedAt: 10 })],
  },
  collection: { from: 30, words: { 'guess|pl': ['mróz'], 'letters|pl': ['lis'] } },
  settings: { lang: 'pl', theme: 'dark', volume: 70 },
};
const imported = {
  stats: { played: 5, timeMs: 300, bestWin: 5, hardest: { w: 'lis', score: 40 }, unique: ['pl:lis', 'pl:mróz'],
    lt: { won: 11, bestStreak: 1 }, cn: { longest: { w: 'kot' } },
    rec: { b: { end: null, ms: 8 }, shared: { end: 'won', ms: 90, ea: 10 } } },
  achievements: { since: 21, fair: 1, n: { guess: 6, tiles: 1 }, got: { two: 13, shared: 21 }, lengths: [4, 5] },
  games: {
    active: [game('b', 1), game('shared', 20)],
    finished: [game('completed', 4, { endedAt: 5 }), game('latest', 5, { endedAt: 30 })],
    kept: [game('latest', 1, { endedAt: 20 })],
  },
  collection: { from: 25, words: { 'guess|pl': ['mróz', 'słoń'], 'guess|en': ['desk'] } },
  settings: { theme: 'light', volume: 45 },
};

const headerLength = 41;
const rewrite = (file, edit) => {
  const plain = inflateSync(file.subarray(headerLength)).toString();
  const encoded = deflateSync(edit(plain));
  return Buffer.concat([file.subarray(0, headerLength), encoded]);
};

test('binary round trip preserves all five sections and Unicode', async () => {
  const file = await makeBackupFile(local);
  assert.equal(Buffer.from(file.subarray(0, 8)).toString(), 'LXBACKUP');
  assert.deepEqual(await readBackupFile(file), { data: local, edited: false });
  assert.deepEqual(checkedBackup(await readBackupFile(file)), local);
});

test('Tiles bingo records survive a backup round trip and a merge with older records', async () => {
  const bw = { w: 'płytkami', score: 18, at: 10 };
  const bwb = { ...bw, score: 68 };
  const old = { stats: { rec: { tiles: { m: 'tiles', lang: 'pl', ms: 20, bw } } } };
  const data = { stats: { rec: { tiles: { ...old.stats.rec.tiles, ms: 10, bwb } } } };
  const incoming = checkedBackup(await readBackupFile(await makeBackupFile(data)));
  assert.deepEqual(incoming, data);
  assert.deepEqual(restoreBackupSections(old, incoming, 'replace').stats.rec.tiles.bwb, bwb);
  assert.deepEqual(restoreBackupSections(old, incoming, 'merge').stats.rec.tiles, { ...old.stats.rec.tiles, bwb });
});

test('bonus appearance exports, validates and restores all six choices', async () => {
  for (const tilesBonusLook of ['auto', 'inlaid', 'outlined', 'engraved', 'tinted', 'grey']) {
    const data = { settings: { tilesBonusLook, tilesCb: true } };
    const file = await makeBackupFile(data);
    const incoming = checkedBackup(await readBackupFile(file));
    assert.deepEqual(incoming, data);
    assert.deepEqual(restoreBackupSections(local, incoming, 'merge').settings, { ...local.settings, ...data.settings });
  }
  assert.deepEqual(checkedBackup({ data: { settings: { tilesBonusLook: 'unknown' } }, edited: true }), {});
});

test('player icon shape and colour can be backed up and restored independently', async () => {
  const data = { settings: { iconShape: 'rabbit', iconColor: 'teal' } };
  const incoming = checkedBackup(await readBackupFile(await makeBackupFile(data)));
  assert.deepEqual(incoming, data);
  for (const mode of ['merge', 'replace']) {
    assert.deepEqual(restoreBackupSections(local, incoming, mode).settings, { ...local.settings, ...data.settings });
  }
  assert.deepEqual(checkedBackup({ data: { settings: { iconShape: 'mug', iconColor: 'constructor' } }, edited: true }),
    { settings: { iconShape: 'mug' } });
  assert.deepEqual(checkedBackup({ data: { settings: { iconShape: 'mug', iconColor: 'olive', accent: 'plum' } }, edited: true }),
    { settings: { iconShape: 'mug', iconColor: 'lime', accent: 'ice' } });
});

test('old Tiles rarity limits and reaction preferences are ignored on backup import', async () => {
  const data = { settings: { tilesRareTiers: [10, 30, 50], tilesReactions: false, tilesUnder: 'both' } };
  const expected = { settings: { tilesUnder: 'both' } };
  assert.deepEqual(checkedBackup(await readBackupFile(await makeBackupFile(data))), expected);
  assert.deepEqual(checkedBackup({ data, edited: true }), expected);
});

test('old bonus settings migrate on authenticated and edited backup import', async () => {
  for (const [tilesBonus, tilesBonusLook] of [[false, 'grey'], ['text', 'engraved'], [true, 'auto']]) {
    const data = { settings: { tilesBonus } };
    const file = await makeBackupFile(data);
    const expected = { settings: { tilesBonusLook } };
    assert.deepEqual(checkedBackup(await readBackupFile(file)), expected);
    assert.deepEqual(checkedBackup({ data, edited: true }), expected);
  }
  assert.deepEqual(checkedBackup({ data: { settings: { tilesBonus: false, tilesBonusLook: 'inlaid' } }, edited: true }),
    { settings: { tilesBonusLook: 'inlaid' } });
});

test('unchanged JSON re-saved with different layout and key order retains its HMAC', async () => {
  const file = await makeBackupFile(local);
  const savedAgain = rewrite(file, plain => {
    const { data, version } = JSON.parse(plain);
    return JSON.stringify({ version, data: Object.fromEntries(Object.entries(data).reverse()) }, null, 2);
  });
  assert.deepEqual(await readBackupFile(savedAgain), { data: local, edited: false });
});

test('an edited value fails integrity and only validated preferences can be restored', async () => {
  const file = await makeBackupFile({ ...local, settings: { theme: 'dark', webAuth: { refresh: 'secret' }, setup: {} } });
  const tampered = await readBackupFile(rewrite(file, plain => plain.replace('"played":10', '"played":99')));
  assert.equal(tampered.edited, true);
  assert.deepEqual(checkedBackup(tampered), { settings: { theme: 'dark' } });
  assert.deepEqual(checkedBackup({ data: { stats: local.stats }, edited: true }), {});
  assert.deepEqual(checkedBackup({ data: { settings: JSON.parse('{"buttonSize":"<iframe>","theme":"light","myName":[]}') }, edited: true }),
    { settings: { theme: 'light' } });
});

test('new schema, newer Lexling version and garbled files get distinct errors', async () => {
  const file = await makeBackupFile(local, '98.1.0');
  await assert.rejects(readBackupFile(file, '98.0.99'), { message: 'newer' });
  assert.equal((await readBackupFile(file, '98.1.0')).edited, false);
  assert.equal((await readBackupFile(file, '99.0.0')).edited, false);
  file[8]++;
  await assert.rejects(readBackupFile(file), { message: 'newer' });
  file[8] = 1;
  await assert.rejects(readBackupFile(file.subarray(0, file.length - 6)), { message: 'invalid' });
  await assert.rejects(readBackupFile(new Uint8Array(100)), { message: 'invalid' });
});

test('JavaScript fallbacks interoperate with native compression and WebCrypto', async () => {
  const data = { collection: { words: { 'guess|pl': [randomBytes(45000).toString('hex')] }, from: 1 } };
  const nativeFile = await makeBackupFile(data);
  const names = ['CompressionStream', 'DecompressionStream', 'crypto'];
  const original = names.map(name => Object.getOwnPropertyDescriptor(globalThis, name));
  let fallbackFile;
  try {
    names.forEach(name => Object.defineProperty(globalThis, name, { configurable: true, value: undefined }));
    fallbackFile = await makeBackupFile(data);
    assert.deepEqual(await readBackupFile(nativeFile), { data, edited: false });
    assert.deepEqual(await readBackupFile(fallbackFile), { data, edited: false });
    const corrupt = fallbackFile.slice();
    corrupt[corrupt.length - 1] ^= 1;
    await assert.rejects(readBackupFile(corrupt), { message: 'invalid' });
  } finally { names.forEach((name, i) => original[i] ? Object.defineProperty(globalThis, name, original[i]) : delete globalThis[name]); }
  assert.deepEqual(await readBackupFile(fallbackFile), { data, edited: false });
});

test('merge keeps better stats and records, coalesces overlapping IDs, and unions the other data', () => {
  const merged = restoreBackupSections(local, imported, 'merge');
  assert.equal(merged.stats.played, 10);
  assert.equal(merged.stats.timeMs, 300);
  assert.equal(merged.stats.bestWin, 2);
  assert.equal(merged.stats.hardest.w, 'mróz');
  assert.equal(merged.stats.cn.longest.w, 'książka');
  assert.deepEqual(merged.stats.lt, { won: 11, bestStreak: 4 });
  assert.deepEqual(merged.stats.rec, { a: local.stats.rec.a, b: imported.stats.rec.b, shared: { ...imported.stats.rec.shared, pr: 1 } });
  assert.deepEqual(merged.achievements.got, { one: 12, two: 13, shared: 21 });
  assert.deepEqual(merged.achievements.n, { guess: 6, tiles: 20 });
  assert.deepEqual(merged.achievements.lengths, [3, 5, 4]);
  assert.deepEqual(merged.games.active.map(g => [g.id, g.updated]), [['a', 1], ['shared', 20], ['b', 1]]);
  assert.deepEqual(merged.games.finished.map(g => [g.id, g.endedAt]), [['latest', 30], ['completed', 5]]);
  assert.deepEqual(merged.games.kept.map(g => [g.id, g.endedAt]), [['latest', 30], ['old', 10]]);
  assert.deepEqual(merged.collection, { from: 25, words: {
    'guess|pl': ['mróz', 'słoń'], 'letters|pl': ['lis'], 'guess|en': ['desk'],
  } });
  assert.deepEqual(merged.settings, { lang: 'pl', theme: 'light', volume: 45 });
  assert.deepEqual(restoreBackupSections(merged, imported, 'merge'), merged);
});

test('replace swaps included sections and preserves sections absent from the file', () => {
  assert.deepEqual(restoreBackupSections(local, imported, 'replace'), { ...imported, settings: { lang: 'pl', ...imported.settings } });
  assert.deepEqual(restoreBackupSections(local, { collection: imported.collection }, 'replace'), { ...local, collection: imported.collection });
});

const storage = new Map([
  ['wg.settings', JSON.stringify({ lang: 'pl', theme: 'dark', webAuth: { refresh: 'local-only' } })],
  ['wg.stats', JSON.stringify({ ...local.stats, ach: local.achievements, col: local.collection.words, colFrom: local.collection.from })],
  ['wg.saves', JSON.stringify(local.games.active)],
  ['wg.finished', JSON.stringify(local.games.finished)],
  ['wg.kept', JSON.stringify(local.games.kept)],
]);
let blockedKey;
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
  getItem: key => storage.get(key) ?? null,
  setItem: (key, value) => {
    if (key === blockedKey) throw new Error('Quota exceeded');
    storage.set(key, value);
  },
  removeItem: key => storage.delete(key),
} });
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { language: 'pl' } });
const { backupData, restoreBackup, listSaves, listFinished, listKept, collected, saveStats, stats, settings } = await import('../app/js/store.js');
const { gotAt } = await import('../app/js/achievements.js');

test('exports are independently selectable and exclude local credentials', () => {
  assert.deepEqual(Object.keys(backupData()), BACKUP_SECTIONS);
  assert.deepEqual(backupData(['collection']), { collection: local.collection });
  assert.equal(backupData(['stats']).stats.ach, undefined);
  assert.equal(backupData(['stats']).stats.col, undefined);
  assert.equal(backupData(['settings']).settings.webAuth, undefined);
});

test('a write failure rolls back persisted keys and leaves the live game state intact', () => {
  const before = new Map(storage);
  blockedKey = 'wg.kept';
  try {
    assert.throws(() => restoreBackup({ games: { active: [], finished: [], kept: [] } }, 'replace'), /Quota/);
    assert.deepEqual(storage, before);
    assert.deepEqual(listSaves().map(g => g.id).sort(), ['a', 'completed', 'shared']);
  } finally { blockedKey = undefined; }
});

test('restore updates the live store, collection and achievement caches and persists a consistent snapshot', () => {
  assert.deepEqual([...collected('guess', 'pl')], ['mróz']);
  assert.equal(gotAt('one'), 12);
  const data = checkedBackup({ data: imported, edited: false });
  data.games.active[0] = { ...data.games.active[0], auto: 37 };
  restoreBackup(data, 'replace');
  assert.deepEqual([...collected('guess', 'pl')], ['mróz', 'słoń']);
  assert.equal(gotAt('one'), null);
  assert.equal(gotAt('two'), 13);
  assert.equal(stats.gameNo, 37);
  assert.deepEqual(listSaves().map(g => g.id), ['shared', 'b']);
  assert.deepEqual(listFinished(), imported.games.finished);
  assert.deepEqual(listKept(), imported.games.kept);
  assert.equal(settings.theme, 'light');
  assert.equal(settings.webAuth.refresh, 'local-only');
  saveStats();
  assert.deepEqual(JSON.parse(storage.get('wg.stats')).unique, imported.stats.unique);
  assert.equal(JSON.parse(storage.get('wg.settings')).webAuth.refresh, 'local-only');
});

test('sound levels round trip and accept only finite numbers from 0 to 100', async () => {
  const levels = { volume: 65, volumeMoves: 0, volumePoints: 100, volumeButtons: 25, volumeResults: 50, volumeAchievements: 75 };
  const data = checkedBackup(await readBackupFile(await makeBackupFile({ settings: levels })));
  restoreBackup(data, 'merge');
  const exported = backupData(['settings']).settings;
  assert.deepEqual(Object.fromEntries(Object.keys(levels).map(key => [key, exported[key]])), levels);
  const invalid = { volume: 101, volumeMoves: -1, volumePoints: Infinity, volumeButtons: '25', volumeResults: NaN, volumeAchievements: null };
  for (const edited of [true, false]) {
    assert.deepEqual(checkedBackup({ data: { settings: { ...invalid, sound: true } }, edited }), { settings: { sound: true } });
  }
});
