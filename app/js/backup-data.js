import { boardBonusPreference, boardMaterialPreference } from './board-material.js';
import { playerAppearance } from './player-icons.js';

export const BACKUP_SECTIONS = ['stats', 'achievements', 'games', 'collection', 'settings'];
const own = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const mapOf = (value, check) => object(value) && Object.values(value).every(check);
const words = value => Array.isArray(value) && value.every(word => typeof word === 'string');
const count = value => Number.isFinite(value) && value >= 0;
const achievementSets = ['days', 'tilesSizes', 'tilesRivals'];
const lang = value => value === 'en' || value === 'pl';
const id = value => typeof value === 'string' && /^[a-z0-9-]+$/i.test(value);
const modes = ['guess', 'letters', 'connect', 'tiles'];
const games = value => Array.isArray(value) && value.every(game => object(game) && id(game.id) &&
  (game.mode == null || modes.includes(game.mode)) && lang(game.lang));
const union = (a = [], b = []) => [...new Set([...a, ...b])];
const earlier = (a, b) => a && b ? Math.min(a, b) : a || b;

const switches = ['langChosen', 'sound', 'fuzzy', 'vibration', 'phoneKb', 'lettersContrast', 'tilesCb',
  'tilesLast', 'tilesRate', 'tilesReactions', 'tiles3d', 'rememberSetup', 'btRemind', 'updateCheck',
  'waitForUpdates', 'showClock', 'playRemind'];
const choices = {
  lang: ['en', 'pl'], theme: ['light', 'dark', 'system'],
  tilesBoardStyle: ['classic', 'muted'], tilesBonusMarks: ['letters', 'symbols'],
  tilesUnder: ['rating', 'rarity', 'both'],
};
const appearanceKeys = ['palette', 'accent', 'tilesTile'];

// Export preferences without online credentials, update state or migration flags. Recover only
// validated preferences from edited files; remembered setups contain nested game rules.
export function backupPreferences(source, edited = false) {
  const prefs = {};
  if (!object(source)) return prefs;
  for (const key of switches) if (typeof source[key] === 'boolean') prefs[key] = source[key];
  for (const key of Object.keys(choices)) if (choices[key].includes(source[key])) prefs[key] = source[key];
  const bonusLook = boardBonusPreference(source.tilesBonusLook, source.tilesBonus);
  if (bonusLook !== undefined) prefs.tilesBonusLook = bonusLook;
  const material = boardMaterialPreference(source.tilesBoardMaterial, source.tilesFrame);
  if (material !== undefined) prefs.tilesBoardMaterial = material;
  for (const key of appearanceKeys) if (typeof source[key] === 'string' && /^[a-z]{1,24}$/.test(source[key])) prefs[key] = source[key];
  for (const key of ['buttonSize', 'textSize']) {
    if ((typeof source[key] === 'string' || typeof source[key] === 'number') && /^\d{2,3}$/.test(source[key])) prefs[key] = String(source[key]);
  }
  for (const key of ['volume', 'volumeMoves', 'volumePoints', 'volumeButtons', 'volumeResults', 'volumeAchievements']) {
    if (count(source[key]) && source[key] <= 100) prefs[key] = source[key];
  }
  if (count(source.remindMin) && source.remindMin >= 5 && source.remindMin <= 779) prefs.remindMin = source.remindMin;
  if (typeof source.myName === 'string') prefs.myName = source.myName.slice(0, 16);
  Object.assign(prefs, playerAppearance(source));
  if (Array.isArray(source.tilesRareTiers) && source.tilesRareTiers.length === 3 &&
      source.tilesRareTiers.every(n => Number.isInteger(n) && n >= 1 && n <= 100)) prefs.tilesRareTiers = source.tilesRareTiers;
  if (object(source.newGame) && (source.newGame.lang === null || lang(source.newGame.lang))) prefs.newGame = { lang: source.newGame.lang };
  if (object(source.polish) && typeof source.polish.letters === 'boolean' && typeof source.polish.connect === 'boolean') {
    prefs.polish = { letters: source.polish.letters, connect: source.polish.connect };
  }
  if (!edited && object(source.setup)) prefs.setup = source.setup;
  return prefs;
}

export function checkedBackup({ data, edited }) {
  const settings = backupPreferences(data.settings, edited);
  if (edited) return Object.keys(settings).length ? { settings } : {};
  const result = {};
  const add = (name, valid, value = data[name]) => {
    if (!own(data, name)) return;
    if (!valid) throw new Error('Invalid backup section');
    result[name] = value;
  };
  const stats = data.stats, ach = data.achievements, saves = data.games, col = data.collection;
  add('stats', object(stats) && (stats.rec === undefined || mapOf(stats.rec, object)) &&
    (stats.unique === undefined || words(stats.unique)));
  add('achievements', object(ach) && mapOf(ach.n, count) && mapOf(ach.got, count) &&
    (ach.lengths === undefined || (Array.isArray(ach.lengths) && ach.lengths.every(count))) &&
    achievementSets.every(key => ach[key] === undefined || mapOf(ach[key], value => value === true)));
  add('games', object(saves) && games(saves.active) && games(saves.finished) && games(saves.kept));
  add('collection', object(col) && mapOf(col.words, words) && count(col.from));
  add('settings', Object.keys(settings).length > 0, settings);
  if (!Object.keys(result).length) throw new Error('Empty backup');
  return result;
}

function mergeFields(local, incoming) {
  const result = { ...local };
  for (const [key, value] of Object.entries(incoming)) {
    const current = result[key];
    if (typeof value === 'number' && typeof current === 'number') result[key] = Math.max(current, value);
    else if (typeof value === 'boolean' && typeof current === 'boolean') result[key] = current || value;
    else if (object(value) && object(current)) result[key] = mergeFields(current, value);
    else if (current == null) result[key] = value;
  }
  return result;
}

function records(local, incoming) {
  const result = { ...local };
  const rank = r => r.end ? (r.end === 'left' ? 1 : 2) : 0;
  for (const [key, r] of Object.entries(incoming || {})) {
    const old = result[key];
    if (!old) result[key] = r;
    else {
      const newer = rank(r) - rank(old) || (r.ea || 0) - (old.ea || 0) || (r.ms || 0) - (old.ms || 0);
      result[key] = newer > 0 ? { ...old, ...r } : { ...r, ...old };
      if (old.pr || r.pr) result[key].pr = 1;
    }
  }
  return result;
}

function mergeStats(local, incoming) {
  const { rec, unique, hardest, bestWin, cn, before, ...legacy } = incoming;
  const result = mergeFields(local, legacy);
  result.rec = records(local.rec, rec);
  result.unique = union(local.unique, unique);
  result.bestWin = earlier(local.bestWin, bestWin) || 0;
  if (hardest && (!local.hardest || hardest.score > local.hardest.score)) result.hardest = hardest;
  if (cn) {
    const longest = local.cn && local.cn.longest;
    result.cn = mergeFields(local.cn, cn);
    if (cn.longest && (!longest || [...cn.longest.w].length > [...longest.w].length)) result.cn.longest = cn.longest;
    else if (longest) result.cn.longest = longest;
  }
  if (before) result.before = { ...mergeFields(local.before, before), at: earlier(local.before && local.before.at, before.at) };
  return result;
}

function mergeAchievements(local, incoming) {
  const got = { ...local.got };
  for (const [key, when] of Object.entries(incoming.got)) got[key] = earlier(got[key], when);
  const result = { ...local, ...incoming, since: earlier(local.since, incoming.since), n: mergeFields(local.n, incoming.n), got };
  if (local.lengths || incoming.lengths) result.lengths = union(local.lengths, incoming.lengths);
  for (const key of achievementSets) {
    if (local[key] || incoming[key]) result[key] = { ...local[key], ...incoming[key] };
  }
  return result;
}

const lastPlayed = game => game.updated || game.created || 0;
const ended = game => game.endedAt || lastPlayed(game);
function mergeGames(local, incoming) {
  const completed = new Map(), active = new Map();
  const finished = new Set(), kept = new Set();
  for (const snapshot of [local, incoming]) {
    for (const [list, ids] of [[snapshot.finished, finished], [snapshot.kept, kept]]) {
      for (const game of list) {
        ids.add(game.id);
        const old = completed.get(game.id);
        if (!old || ended(game) > ended(old)) completed.set(game.id, game);
      }
    }
    for (const game of snapshot.active) {
      const old = active.get(game.id);
      if (!old || lastPlayed(game) > lastPlayed(old)) active.set(game.id, game);
    }
  }
  const snapshots = ids => [...ids].map(key => completed.get(key)).sort((a, b) => ended(b) - ended(a));
  return { active: [...active.values()].filter(game => !completed.has(game.id)), finished: snapshots(finished), kept: snapshots(kept) };
}

function mergeCollection(local, incoming) {
  const words = { ...local.words };
  for (const [key, list] of Object.entries(incoming.words)) words[key] = union(words[key], list);
  return { words, from: earlier(local.from, incoming.from) };
}

// Omitted sections stay local. Settings from the file apply in either mode.
export function restoreBackupSections(local, incoming, mode) {
  const result = { ...local, ...incoming };
  if (mode === 'merge') {
    const merge = { stats: mergeStats, achievements: mergeAchievements, games: mergeGames, collection: mergeCollection };
    for (const key of Object.keys(merge)) if (own(incoming, key)) result[key] = merge[key](local[key], incoming[key]);
  }
  if (incoming.settings) result.settings = { ...local.settings, ...incoming.settings };
  return result;
}
