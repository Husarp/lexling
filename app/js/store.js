// Settings, saved games and lifetime stats. Everything lives in localStorage; the desktop/Android
// wrappers pin the WebView's storage folder outside the install dir so updates never touch it.
import { t } from './i18n.js';
import { BINGO, results, usedPremiums, sizeOf, movePointsBreakdown } from './tiles.js';
import { feedback } from './letters.js';
import { BACKUP_SECTIONS, backupPreferences, restoreBackupSections } from './backup-data.js';
import { boardBonusPreference, boardMaterialPreference } from './board-material.js';
import { migratePlayerColour, playerAppearance } from './player-icons.js';

// "A hard word": the top ~10 % of the uncategorised pool, for the hard-words statistic.
// Owner, 2026-11-20: one allowance per mode; lifetime records survive eviction.
export const SAVE_LIMIT = 20;
const read = (key, fallback) => {
  try { return { ...fallback, ...JSON.parse(localStorage.getItem(key)) }; } catch { return { ...fallback }; }
};
const write = (key, value) => {
  try { localStorage.setItem(key, JSON.stringify(value)); }
  catch {
    if (typeof window !== 'undefined') window.LXDiagnostics?.record('internal', 'storage_write');
  }
};

export const deviceLanguage = () => /^pl/i.test(navigator.language) ? 'pl' : 'en';
const { tilesFrame, tilesBonus, iconShape, iconColor, ...savedSettings } = read('wg.settings', {});
export const settings = {
  lang: deviceLanguage(),
  buttonSize: '130', textSize: '100',
  theme: 'dark', palette: 'classic', sound: true, fuzzy: true, lastCheck: 0, latest: '',
  gamesOrder: {},
  // Older settings may have a selected language without the flag.
  langChosen: savedSettings.lang === 'pl' || savedSettings.lang === 'en',
  // Sound and vibration are independent (owner, 2026-11-26).
  vibration: true, volume: 70,
  volumeMoves: 100, volumePoints: 100, volumeButtons: 100, volumeResults: 100, volumeAchievements: 100,
  // Letters: tapping the tiles also opens the phone's own keyboard (the keys on screen stay) - owner, 2026-09-25
  phoneKb: false,
  lettersContrast: false, // Dark outlines on coloured Letters tiles and keys (owner, 2026-11-26).
  // "Allow Polish letters" on the new-game screens: on at first, then whatever the player chose last - each
  // game its own choice (owner, 2026-09-25)
  polish: { letters: true, connect: true },
  // Classic / muted board and bonus shapes as well as colour (owner, 2026-11-14).
  tilesBoardStyle: 'classic', tilesCb: false, tilesLast: true,
  // Tiles: after each of your moves, how good it was - its points against the best move there was (owner, 2026-09-26)
  tilesRate: true,
  // Under a move: rating, base-word rarity or both; adjustable rarity colour limits (owner, 2026-11-14).
  tilesUnder: 'rating',
  // Tiles: the tiles on the board raised, like real ones - easier to see (owner, 2026-09-26)
  tiles3d: false,
  // Tiles: the tiles' own colour - yellow, white, cream, wood or mint (owner, 2026-09-26)
  tilesTile: 'cream',        // shared warm tile family (owner, 2026-11-19)
  // The language always carries over between games; the rest only with rememberSetup (owner, 2026-09-26: "remember my
  // setup choices") - setup then holds each mode's last choices, else a New game starts from its defaults.
  newGame: { lang: null },
  rememberSetup: true,   // on by default since 0.51.1 (owner)
  setup: {},
  // Tiles on several phones: after a game, a reminder when Bluetooth is still on and Lexling switched it on (owner,
  // 2026-09-27: on by default, can be switched off)
  btRemind: true,
  // Your name is set once in Settings and used when joining online Tiles (owner, 2026-11-14).
  myName: '', myNameAsked: false,
  // Settings → Check for updates: on opening and on coming back (APP-STANDARDS.md: on by default)
  updateCheck: true, waitForUpdates: true, seenVersion: null,
  // Settings → Time (owner, 2026-09-28): the current time on screen; a reminder of the time played, every remindMin minutes
  showClock: false, playRemind: false, remindMin: 90,
  ...savedSettings,
  accent: migratePlayerColour(savedSettings.accent ?? 'orange'),
  iconShape: 'star', iconColor: 'green',
  ...playerAppearance({ iconShape, iconColor }),
  tilesBonusLook: boardBonusPreference(savedSettings.tilesBonusLook, tilesBonus) ?? 'auto',
  tilesBonusMarks: savedSettings.tilesBonusMarks === 'symbols' ? 'symbols' : 'letters',
  tilesBoardMaterial: boardMaterialPreference(savedSettings.tilesBoardMaterial, tilesFrame) ?? 'plain',
};
export const saveSettings = () => write('wg.settings', settings);
// Old saves include the former 100% default without recording whether it was chosen.
// Migrate it once; choosing 100% after this must survive every later launch.
if (!settings.buttonSize130On) {
  if (String(settings.buttonSize) === '100') settings.buttonSize = '130';
  settings.buttonSize130On = true;
  saveSettings();
}
// Remembering New game choices became the default in 0.51.1 (owner) - switched on once for those whose settings still
// carry the old default (off); off again after that stays off.
if (!settings.rememberSetupOn) { settings.rememberSetup = true; settings.rememberSetupOn = true; saveSettings(); }
// Carry the old Join name over once; clearing Your name later must not bring it back (owner, 2026-11-14).
if (!settings.myNameOn) { settings.myName = (settings.myName?.trim() || settings.btName?.trim() || '').slice(0, 16); settings.myNameOn = true; saveSettings(); }
if (tilesFrame !== undefined || tilesBonus !== undefined ||
    iconColor !== migratePlayerColour(iconColor) || savedSettings.accent !== migratePlayerColour(savedSettings.accent)) saveSettings();

const defaultStats = {
  // wonGuesses / wonRated are the average-win stat; they count only the wins that qualify (see recordEnd)
  played: 0, won: 0, givenUp: 0, words: 0, letters: 0, timeMs: 0, bestWin: 0, wonGuesses: 0, wonRated: 0,
  // hints used, and the games counted since hints were (0.29.0) - for "per game" - Guess, then Letters below
  hints: 0, hintGames: 0,
  hardest: null,    // { w, lang, score, guesses } - the toughest secret beaten so far
  unique: [], gameNo: 0,
  // Letters keeps its own numbers: everything above except letters, timeMs and gameNo is the Guess
  // mode's. wonLen = word length -> wins, for the wins-by-length strip.
  lt: { played: 0, won: 0, lost: 0, givenUp: 0, streak: 0, bestStreak: 0, wonTries: 0, wonLen: {} },
  // Connect's own numbers: words = board words the player found, longest = { w, game, at } of any word found
  cn: { played: 0, solved: 0, givenUp: 0, words: 0, bonus: 0, hints: 0, longest: null },
  // Tiles' own numbers, kept per language and level ('pl|normal', 'en|people' ...) so its tab can show any mix
  // of them: the sums of tiles.js results(), and the best game and best move so far.
  tl: {},
};
export const stats = read('wg.stats', defaultStats);
const unique = new Set(stats.unique);
export const saveStats = () => { stats.unique = [...unique]; write('wg.stats', stats); };
let achievementTracking;
export const trackAchievements = tracking => { achievementTracking = tracking; };

// ── A record per game (owner, 2026-09-28: "stats saved live", every mode by language and level, help left out of
// quality records and averages) ── made at the game's first move (a game nobody moved in does not count - not even when the
// computer did), brought up to date as it is played, and kept whatever happens to the game: finished, given up, left,
// deleted. The statistics screen works its numbers out of these. The totals above are from before 0.60.0: they cannot
// be split by level or cleaned of hints, so they are kept as they were and no longer added to; `before` says how many
// games they cover.
//   every record: m (mode), lang, lv (the difficulty; Tiles: the strongest computer, or 'people'), at (the first move),
//                 end (null while it is played; 'won' | 'lost' | 'gave' | 'left' (deleted unfinished) | 'done' (Tiles)),
//                 ea (when it ended), ms (active time), pr (practice; excluded from quality stats)
//   Guess: g (guesses), ch (letters typed), h (hints), cat, fr (a friend chose the word); at the end dif (the word's
//          difficulty) and w (the word, when won)
//   Letters: g (tries used), tries (limit), len, ch (typed letters), gr (green), yl (yellow)
//   Connect: f (words found without a hinted letter), fh (with one), b (bonus words), h (hints), long, gn (the game's name)
//   Tiles: device-owned settled placements and tiles, natural completion, boardSize, plus historical result fields;
//          wc (words formed), wp (word points, without rack bonus), seven,
//          bw (best word), bwb (best word with rack bonus), long (longest word), all { w, score, at };
//          v holds face values (0 for a blank), p holds the active premiums in letter order (. for none);
//          bx (bonus-square uses, d / t = 2× / 3× letter, D / T = 2× / 3× word).
stats.rec ??= {};
if (!stats.before) {
  const tl = Object.values(stats.tl ?? {}).reduce((a, x) => a + (x.played || 0), 0);
  stats.before = { games: (stats.played || 0) + (stats.lt?.played || 0) + (stats.cn?.played || 0) + tl, at: Date.now() };
}
// ── The Collection (owner, 2026-09-28): every word the player typed in a game - found, guessed, tried - per mode and
// language ('guess|pl' → words). A word a hint gave (or a Connect word with a hinted letter) is not theirs, so it does
// not go in. The Collection screen sets them against the words each mode can hide. Guess kept its typed words all along
// (stats.unique): they fill its part from the start; the other modes start now.
stats.col ??= {};
if (!stats.colFrom) {
  for (const x of stats.unique ?? []) { const i = x.indexOf(':'); (stats.col['guess|' + x.slice(0, i)] ??= []).push(x.slice(i + 1)); }
  stats.colFrom = Date.now();
}
const colSets = new Map();
export const collected = (mode, lang) => colSets.get(mode + '|' + lang) ?? colSets.set(mode + '|' + lang, new Set(stats.col[mode + '|' + lang] ?? [])).get(mode + '|' + lang);
export function collect(mode, lang, word, game) {
  if (!counts(game)) return;
  const s = collected(mode, lang);
  if (!word || s.has(word)) return;
  s.add(word);
  (stats.col[mode + '|' + lang] ??= []).push(word);
  saveStats();
}

// One irreversible eligibility flag. Setup rules are also available on every linked phone.
export function setupPractice(game) {
  const mode = game.mode ?? 'guess', r = game.state?.rules ?? game.rules ?? {};
  if (mode === 'guess') return !!game.friend;
  if (mode === 'letters') return game.tries === 0;
  if (mode !== 'tiles') return false;
  return !!(r.undo || r.open || r.wordsVote || r.rating === true ||
    (r.hints && ['small', 'big', 'master'].some(k => r.hintMax?.[k] == null || r.hintMax[k] > 0)));
}
export const isPractice = game => !!(game.practice || setupPractice(game) ||
  (game.mode === 'connect' && (game.hints || game.shown?.length)) ||
  ((game.mode ?? 'guess') === 'guess' && game.guesses?.some(g => g.hint)));
export function counts(game) {
  if (!game) return false;
  if (!game.practice && isPractice(game)) {
    game.practice = true;
    game.practiceAt = Date.now();
  }
  // Keep earlier fields, but help disqualifies the whole record (owner, 2026-11-20).
  const r = stats.rec[game.id];
  if (game.practice && r && !r.pr) { r.pr = 1; saveStats(); }
  return !game.practice;
}
export function markPractice(game) {
  if (!game.practice) { game.practice = true; game.practiceAt = Date.now(); }
  putSave(game);
}

function updateRecord(game, fields) {
  const fair = counts(game);
  const r = stats.rec[game.id] ??= { m: game.mode ?? 'guess', lang: game.lang, lv: game.diff ?? 'normal', at: Date.now(), end: null };
  if (fair) Object.assign(r, fields);
  else r.pr = 1;
  r.ms = game.timeMs || 0;
}
// A local move makes its game count and records the day it was played.
export function recordMove(game, fields) {
  updateRecord(game, fields);
  achievementTracking?.move(game);
  saveStats();
}
// Guess: the fewest guesses a win took - a record, so without hints, a category, or a word a friend chose
export const bestGuessWin = () => Object.values(stats.rec).filter(r => !r.pr && r.m === 'guess' && r.end === 'won' && !r.h && !r.fr && r.cat === 'all')
  .reduce((a, r) => !a || r.g < a ? r.g : a, 0);
// anything else that changes a record (a hint, the computer's move): only once the game counts
export function noteMove(game, fields) {
  if (!stats.rec[game.id]) return;
  updateRecord(game, fields);
  saveStats();
}
function closeRecord(game, end, fields = {}) {
  const fair = counts(game);
  const r = stats.rec[game.id];
  if (!r) return;
  if (fair) Object.assign(r, fields);
  // Natural finishes count even in practice; scores and vocabulary do not (owner, 2026-11-20).
  if (fields.finished != null) r.finished = fields.finished;
  Object.assign(r, { end, ea: Date.now(), ms: game.timeMs || 0 });
  saveStats();
}

let saves;
try { saves = JSON.parse(localStorage.getItem('wg.saves')) || []; } catch { saves = []; }
// saves from before the rename carry a baked-in "Game 4" / "Gra 4": give them their number back so
// they follow the interface language too
for (const g of saves) {
  const auto = g.name && /^(Game|Gra)\s+(\d+)$/.exec(g.name);
  if (auto && (g.auto == null || !g.link)) { g.auto = +auto[2]; g.name = ''; }
  counts(g);
  g.mode ||= 'guess';   // every save from before Letters existed is a Guess game
  // Old guest copies may have stored the connection used when they first joined.
  if (g.link?.role === 'guest') { delete g.link.conn; delete g.link.fresh; }
}
const savedGames = () => saves.map(g => {
  if (g.link?.role !== 'guest') return g;
  const { conn, fresh, ...link } = g.link;
  return { ...g, link };
});
const persistSaves = () => write('wg.saves', savedGames());

// Keep a bounded reserve, including space for the latest results of each mode.
const FINISHED_RESERVE = 20;
const FINISHED_LIMIT = 5;
const RECENT_PER_MODE = 3;
const resultMode = game => game.mode || 'guess';
const newestResultFirst = (a, b) => b.endedAt - a.endedAt || (b.auto || 0) - (a.auto || 0);
let finished = [];
try {
  const stored = JSON.parse(localStorage.getItem('wg.finished'));
  if (Array.isArray(stored)) finished = stored;
} catch { /* storage unavailable or invalid */ }
export const listFinished = () => finished.slice(0, FINISHED_LIMIT);
// Kept games survive the recent-game limit (owner, 2026-11-26).
const keptKey = 'wg.kept';
export function listKept() {
  try {
    const stored = JSON.parse(localStorage.getItem(keptKey));
    if (Array.isArray(stored)) return stored;
  } catch { /* storage unavailable or invalid */ }
  return [];
}
function recentUnstarred(keptIds, limit = FINISHED_LIMIT) {
  return finished.filter(g => !keptIds.has(g.id)).slice(0, limit);
}
export function listRecentFinished(mode, kept = listKept()) {
  const recent = finished.filter(g => resultMode(g) === mode);
  const ids = new Set(recent.map(g => g.id));
  const archived = kept.filter(g => resultMode(g) === mode && !ids.has(g.id));
  return [...recent, ...archived].sort(newestResultFirst).slice(0, RECENT_PER_MODE);
}
function persistFinished(kept) {
  const keepIds = new Set(kept.map(g => g.id));
  const recentIds = new Set(listFinished().map(g => g.id));
  const modeCounts = {};
  for (const game of [...finished].sort(newestResultFirst)) {
    const mode = resultMode(game);
    if ((modeCounts[mode] || 0) >= RECENT_PER_MODE) continue;
    modeCounts[mode] = (modeCounts[mode] || 0) + 1;
    recentIds.add(game.id);
  }
  for (const game of recentUnstarred(keepIds, FINISHED_RESERVE)) {
    if (recentIds.size >= FINISHED_RESERVE + FINISHED_LIMIT) break;
    recentIds.add(game.id);
  }
  finished = finished.filter(g => recentIds.has(g.id));
  write('wg.finished', finished);
}
export const isKept = id => listKept().some(g => g.id === id);
export function getFinished(id) {
  const kept = listKept();
  const saved = kept.find(g => g.id === id);
  if (saved) return saved;
  const recent = finished.find(g => g.id === id);
  if (recent && listRecentFinished(resultMode(recent), kept).some(g => g.id === id)) return recent;
  return recentUnstarred(new Set(kept.map(g => g.id))).find(g => g.id === id);
}
const pick = (obj, keys) => Object.fromEntries(keys.filter(k => k in obj).map(k => [k, obj[k]]));
function resultSnapshot(game) {
  const common = ['id', 'mode', 'lang', 'auto', 'name', 'title', 'practice', 'timeMs', 'status', 'endedAt'];
  const fields = {
    guess: ['cat', 'diff', 'friend', 'secret', 'guesses', 'bestWin'],
    letters: ['cat', 'diff', 'len', 'tries', 'marks', 'secret', 'guesses'],
    connect: ['diff', 'key', 'ring', 'board', 'found', 'shown', 'bonus', 'hints'],
    tiles: ['aids', 'dictionary'],
  };
  const result = pick(game, [...common, ...fields[game.mode ?? 'guess']]);
  if (game.mode === 'tiles') {
    const S = game.state, rated = S.rules?.rating !== false;
    // End ratings replay the full action log. Other results only need removals and bot search counts.
    // Owner 2026-12-02: the result lists which tiles were left on each rack.
    result.state = {
      ...pick(S, ['lang', 'board', 'players', 'rules', 'scores', 'over', 'out', 'cells', 'racks', 'clock', 'hints', 'moves', 'words']),
      ...(rated ? pick(S, ['start', 'log']) : { log: S.log.filter(a => a.botSearch || (a.type === 'resign' && a.removed))
        .map(a => pick(a, ['type', 'p', 'removed', 'botSearch'])) }),
    };
    if (rated && game.evals) result.evals = game.evals.map(ev => ev && {
      ...pick(ev, ['word', 'best', 'reference']),
      ...(ev.rarer ? { rarer: pick(ev.rarer, ['word', 'score']) } : {}),
    });
    // Owner 2026-12-02: keep the seat perspective when reopening a shared-device result.
    if (game.link) result.link = pick(game.link, ['role', 'me', 'local']);
  }
  return result;
}
export function toggleKept(game) {
  const kept = listKept();
  const on = !kept.some(g => g.id === game.id);
  const next = on ? [...kept, resultSnapshot(game)].sort(newestResultFirst)
    : kept.filter(g => g.id !== game.id);
  try {
    localStorage.setItem(keptKey, JSON.stringify(next));
    persistFinished(next);
    return on;
  } catch { return null; }
}

function keepFinished(game, status, fields = {}) {
  if (game.live || game.link?.role === 'guest' || finished.some(g => g.id === game.id) || isKept(game.id)) return;
  const snapshot = JSON.parse(JSON.stringify(resultSnapshot({ ...game, ...fields, status, endedAt: Date.now() })));
  finished.unshift(snapshot);
  persistFinished(listKept());
}

export const listSaves = () => [...saves].sort((a, b) => (b.updated || b.created || 0) - (a.updated || a.created || 0));
export const achievementHistory = () => [...saves, ...finished, ...listKept()];

export function backupData(sections = BACKUP_SECTIONS) {
  const { ach, col, colFrom, ...statistics } = stats;
  const all = {
    stats: { ...statistics, unique: [...unique] },
    achievements: ach || { since: Date.now(), n: {}, got: {} },
    games: { active: savedGames(), finished, kept: listKept() },
    collection: { words: col, from: colFrom },
    settings: backupPreferences(settings),
  };
  return Object.fromEntries(sections.map(key => [key, all[key]]));
}

export function restoreBackup(data, mode) {
  const next = restoreBackupSections(backupData(), data, mode);
  const { active, finished: recent, kept } = next.games;
  const restored = {
    ...defaultStats, rec: {}, ...next.stats, ach: next.achievements, col: next.collection.words, colFrom: next.collection.from,
  };
  const checkAchievements = achievementTracking && (data.stats || data.achievements || data.games);
  if (checkAchievements) {
    restored.ach = JSON.parse(JSON.stringify(restored.ach));
    achievementTracking.restore(restored, [...active, ...recent, ...kept], !!(data.stats || data.games));
  }
  if (data.stats || data.games) {
    for (const list of [active, recent, kept]) for (const game of list) {
      restored.gameNo = Math.max(restored.gameNo, game.auto || 0);
    }
  }
  const writes = [];
  const queue = (key, value) => writes.push({ key, prev: localStorage.getItem(key), raw: JSON.stringify(value) });
  if (checkAchievements || data.stats || data.achievements || data.collection || restored.gameNo !== stats.gameNo) queue('wg.stats', restored);
  if (data.games) {
    queue('wg.saves', active);
    queue('wg.finished', recent);
    queue(keptKey, kept);
  }
  if (data.settings) queue('wg.settings', { ...settings, ...next.settings });
  // Free space before growing any key. If a write exceeds the quota, put back the original values
  // before changing any of the live objects that the game screens hold.
  const growth = ({ raw, prev }) => raw.length - (prev ? prev.length : 0);
  writes.sort((a, b) => growth(a) - growth(b));
  let written = 0;
  try {
    for (const { key, raw } of writes) { localStorage.setItem(key, raw); written++; }
  } catch (error) {
    for (const { key, prev } of writes.slice(0, written).reverse()) {
      if (prev === null) localStorage.removeItem(key); else localStorage.setItem(key, prev);
    }
    throw error;
  }
  if (data.stats) {
    for (const key of Object.keys(stats)) if (!(key in restored)) delete stats[key];
    unique.clear();
    for (const word of restored.unique) unique.add(word);
  }
  if (data.collection) colSets.clear();
  Object.assign(stats, restored);
  if (data.games) { saves = active; finished = recent; }
  if (data.settings) Object.assign(settings, next.settings);
}

// Transient games are available by ID while their screen is open.
const live = new Map();
export const getSave = id => saves.find(s => s.id === id) ?? live.get(id);
export function putSave(game) {
  counts(game);
  game.updated = Date.now();
  if (game.live) { live.set(game.id, game); return; }
  const index = saves.findIndex(s => s.id === game.id);
  if (index >= 0) saves[index] = game;
  else saves.push(game);
  const mode = game.mode ?? 'guess';
  const unfinished = saves.filter(s => (s.mode ?? 'guess') === mode && (!s.status || s.status === 'playing'))
    .sort((a, b) => (a.updated || a.created || 0) - (b.updated || b.created || 0));
  const evicted = unfinished.slice(0, Math.max(0, unfinished.length - SAVE_LIMIT));
  for (const old of evicted) deleteSave(old.id);
  persistSaves();
  if (evicted.length) globalThis.document?.dispatchEvent?.(new CustomEvent('lexling:save-evicted'));
}
export function deleteSave(id) {
  // a game deleted before it ended: its record stays, as left
  const r = stats.rec?.[id];
  if (r && !r.end) { r.end = 'left'; r.ea = Date.now(); saveStats(); }
  live.delete(id);
  saves = saves.filter(s => s.id !== id);
  persistSaves();
}

// An unnamed game keeps its number, not a baked-in "Game 4": gameName() spells it in whatever language
// the interface is in right now. A name the player typed is theirs and is left alone.
// A named game still shows its number (owner, 2026-09-26): "Name (Game 12)".
// A game joined on another phone shows the title the host's phone gives it, as it is.
export const gameName = g => { if (g.title) return g.title; const no = t('games.defaultName', { n: g.auto ?? 1 }); return g.name ? `${g.name} (${no})` : no; };

// `fields` is the game's own settings: Guess { lang, cat, band, diff, friend, secret },
// Letters { mode: 'letters', lang, cat, len, tries (0 = unlimited), diff, marks, secret },
// Tiles { mode: 'tiles', lang, state (tiles.js), firstSet (who starts was chosen, not drawn), order (each rack as
// arranged), turnMs (time of the turn under way) }.
export function newGame(fields) {
  stats.gameNo++;   // (counted as played at its first move: recordMove)
  saveStats();
  const game = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), auto: stats.gameNo, name: '',
    mode: 'guess', ...fields, guesses: [], status: 'playing', timeMs: 0, created: Date.now(), updated: Date.now() };
  putSave(game);
  return game;
}

export function recordGuess(game, word, typed) {
  if (counts(game)) {
    unique.add(game.lang + ':' + word);
    collect('guess', game.lang, word, game);
  }
  recordMove(game, { g: game.guesses.filter(x => !x.hint).length, ch: (stats.rec[game.id]?.ch || 0) + [...typed].length,
    h: game.guesses.filter(x => x.hint).length, cat: game.cat, fr: !!game.friend });
}

// Count submitted rows, including repeated letters, using the board's own colours (owner, 2026-11-20).
export function recordLettersMove(game, word) {
  const r = stats.rec[game.id], marks = feedback(word, game.secret);
  recordMove(game, { g: game.guesses.length, tries: game.tries, len: game.len, cat: game.cat,
    ch: (r?.ch || 0) + marks.length, gr: (r?.gr || 0) + marks.filter(x => x === 'green').length,
    yl: (r?.yl || 0) + marks.filter(x => x === 'yellow').length });
  achievementTracking?.letters(game, marks);
}

// What a win counts toward depends on how much help the player had:
//  * friend mode - somebody else chose the word, so it counts for nothing but the plain totals;
//  * a category - the hint makes the word quick to corner, so speed and difficulty are not comparable
//    with an open game. Those wins count toward the categories-won statistic only.
// (a win with hints, in a category, or with a word a friend chose is no record - the statistics screen sees to that)
export function recordEnd(game, won, difficulty = -1) {
  closeRecord(game, won ? 'won' : 'gave', { h: game.guesses.filter(x => x.hint).length, dif: difficulty, ...(won ? { w: game.secret } : {}) });
  keepFinished(game, won ? 'won' : 'gaveup', { bestWin: won ? bestGuessWin() : 0 });
  deleteSave(game.id);
}

// A Letters game ends won, lost (out of tries) or given up. Only a win keeps the streak going.
export function recordLettersEnd(game) {
  closeRecord(game, game.status === 'won' ? 'won' : game.status === 'lost' ? 'lost' : 'gave', { g: game.guesses.length, tries: game.tries });
  keepFinished(game, game.status === 'won' || game.status === 'lost' ? game.status : 'gaveup');
  deleteSave(game.id);
}

// A Connect game ends solved ('won') or given up. Its words, bonus words and hints add to the totals;
// the longest word found - on the board or a bonus - is kept with the game's name and when.
// A finished Tiles game into the statistics - every game on this device, several people included; the
// computer's own moves never count (tiles.js results). `id` = its save, which goes.
// `game` = its save. Practice retains only participation and time.
export function recordTilesEnd(game, only, help) {
  const { finished, bestGame, boardSize } = tilesRecord(game.state, only);
  const firstEnd = game.link && game.state.over && stats.rec[game.id]?.end !== 'done' && !getFinished(game.id);
  closeRecord(game, 'done', { finished, bestGame, boardSize, ...help });
  if (game.state.over) keepFinished(game, 'over');
  deleteSave(game.id);
  if (firstEnd) achievementTracking?.tilesEnd?.(game);
  return { finished, boardSize };
}
// a Tiles game's record: its numbers for this device's people (tiles.js results)
export const tilesRecord = (state, only) => { const r = results(state, only); return { ...r, lv: r.level, boardSize: sizeOf(state.board) }; };

// Only actions owned here since joining/rebuilding this seat can enter its live totals.
export function tilesProgress(game, only = -1) {
  const state = game.state, r = stats.rec[game.id];
  const end = state.pending?.before?.moves?.length ?? state.moves.length;
  const start = game.statsDone ?? end;
  const mine = state.moves.slice(start, end).map((m, i) => ({ m, i: start + i })).filter(({ m }) => m.kind === 'play' &&
    !state.players[m.p]?.cpu && (only < 0 || m.p === only));
  game.statsDone = end;
  // New fields start with locally owned, settled moves; never backfill a remote seat (owner, 2026-11-20).
  const quality = { wc: r?.wc || 0, wp: r?.wp || 0, seven: r?.seven || 0,
    bw: r?.bw ?? null, bwb: r?.bwb ?? null, long: r?.long ?? null, bx: { d: 0, t: 0, D: 0, T: 0, ...r?.bx } };
  const bingoBonus = state.rules?.bingo ?? BINGO;
  if (counts(game)) for (const { m, i } of mine.filter(({ m }) => !m.hinted && !m.approved)) {
    let detail;
    const record = (w, j, score = w.score) => {
      detail ??= movePointsBreakdown(state, i) ?? { words: [] };
      const word = { w: w.w, score, at: Date.now() };
      const letters = detail.words[j]?.letters;
      if (letters) {
        word.v = letters.map(l => l.value);
        const premiums = letters.map(l => l.premium || '.').join('').replace(/\.+$/, '');
        if (premiums) word.p = premiums;
      }
      return word;
    };
    const main = m.words?.[0];
    if (m.bingo && bingoBonus > 0 && main) {
      const score = main.score + bingoBonus;
      if (!quality.bwb || score > quality.bwb.score) quality.bwb = record(main, 0, score);
    }
    for (const [j, w] of (m.words ?? []).entries()) {
      quality.wc++;
      quality.wp += w.score;
      const length = [...w.w].length;
      if (length === 7) quality.seven++;
      const best = !quality.bw || w.score > quality.bw.score;
      const longest = !quality.long || length > [...quality.long.w].length;
      if (best || longest) {
        const word = record(w, j);
        if (best) quality.bw = word;
        if (longest) quality.long = word;
      }
    }
    for (const k of usedPremiums(state, m)) if (k in quality.bx) quality.bx[k]++;
  }
  return { ...tilesRecord(state, only), moves: (r?.moves || 0) + mine.length,
    tiles: (r?.tiles || 0) + mine.reduce((n, { m }) => n + (m.placed?.length ?? 0), 0), ...quality };
}

// Points credited for rated moves and the corresponding benchmarks, summed in the end review.
export function recordTilesRating(game, played, best) {
  if (best) noteMove(game, { rp: played, rb: best });
}

// `fields`: connect-game.js connectRecord() - words with a hinted letter kept apart
export function recordConnectEnd(game, fields) {
  closeRecord(game, game.status === 'won' ? 'won' : 'gave', fields);
  keepFinished(game, game.status === 'won' ? 'won' : 'gaveup');
  deleteSave(game.id);
}

// One live game screen at a time, with input in the last minute (Tiles: 3 minutes, since watching the
// others' turns is part of playing it - owner, 2026-11-27).
const IDLE_MS = 60000;
let stopPlayClock;
export function playClock(screen, game, canPlay = () => true, idleMs = IDLE_MS) {
  if (stopPlayClock) stopPlayClock();
  const onScreen = () => screen.isConnected && location.hash === '#/game/' + game.id;
  const playing = () => game.status === 'playing';
  const canCount = () => document.visibilityState === 'visible'
    && !document.querySelector('dialog[open]') && canPlay();
  let ticks = 0, lastActive = null;
  const touch = () => { if (onScreen() && playing() && canCount()) lastActive = Date.now(); };
  // Letters, Connect and Tiles also handle keys when focus is on the page itself.
  const key = ({ target }) => {
    if (target === document || target === document.body || target === document.documentElement
      || (target.nodeType && screen.contains(target))) touch();
  };
  window.addEventListener('keydown', key, true);
  screen.addEventListener('pointerdown', touch, true);
  screen.addEventListener('input', touch, true);
  const persist = () => {
    if (playing() && getSave(game.id) === game) putSave(game);
    saveStats();
  };
  const timer = setInterval(() => {
    if (!onScreen() || !playing()) return stop();
    if (lastActive === null || Date.now() - lastActive > idleMs || !canCount()) return;
    game.timeMs += 1000;
    stats.timeMs += 1000;
    const r = stats.rec[game.id];
    if (r) r.ms = game.timeMs;
    achievementTracking?.clock(game);
    if (++ticks % 10 === 0) persist();
  }, 1000);
  window.addEventListener('pagehide', persist);
  const stop = () => {
    if (stopPlayClock !== stop) return;
    stopPlayClock = null;
    clearInterval(timer);
    window.removeEventListener('pagehide', persist);
    window.removeEventListener('keydown', key, true);
    screen.removeEventListener('pointerdown', touch, true);
    screen.removeEventListener('input', touch, true);
    persist();
  };
  stopPlayClock = stop;
  return stop;
}

// Historical totals with the same meaning remain included. Untagged old totals can only be
// shown for all languages; records and vocabulary retain their language attribution.
export function totals(mode, lang = 'all', saved = stats) {
  const legacy = lang === 'all', rs = Object.values(saved.rec ?? {}).filter(r => r.m === mode && (legacy || r.lang === lang));
  const fair = rs.filter(r => !r.pr);
  const sum = key => fair.reduce((n, r) => n + (+r[key] || 0), 0);
  const ended = ends => rs.filter(r => ends.includes(r.end)).length;
  // Missing fields stay unknown: an old game must never dilute a new average (owner, 2026-11-20).
  const timed = rs.filter(r => Number.isFinite(r.ms));
  const timeMs = timed.reduce((n, r) => n + r.ms, 0);
  const old = Object.entries(saved.tl ?? {}).filter(([k]) => legacy || k.startsWith(lang + '|')).map(([, r]) => r);
  const earlierPlayed = mode === 'tiles' ? old.reduce((n, r) => n + (r.played || 0), 0)
    : legacy ? (mode === 'guess' ? saved.played : mode === 'letters' ? saved.lt?.played : saved.cn?.played) || 0 : 0;
  const common = { played: rs.length + earlierPlayed, timeMs, timedGames: timed.length,
    avgTime: timed.length ? timeMs / timed.length : null };
  if (mode === 'guess') return { ...common, finished: ended(['won']) + (legacy ? saved.won || 0 : 0),
    guesses: sum('g') + (legacy ? saved.words || 0 : 0),
    distinct: (saved.unique ?? []).filter(w => legacy || w.startsWith(lang + ':')).length,
    letters: sum('ch') + (legacy ? saved.letters || 0 : 0) };
  if (mode === 'letters') {
    const solved = fair.filter(r => r.end === 'won').length + (legacy ? saved.lt?.won || 0 : 0);
    const rated = fair.filter(r => ['won', 'lost'].includes(r.end)).length + (legacy ? (saved.lt?.won || 0) + (saved.lt?.lost || 0) : 0);
    return { ...common, finished: ended(['won', 'lost']) + (legacy ? (saved.lt?.won || 0) + (saved.lt?.lost || 0) : 0),
      solved, wonPct: rated ? solved / rated * 100 : null, letters: sum('ch'), green: sum('gr'), yellow: sum('yl') };
  }
  if (mode === 'connect') {
    const bonusGames = fair.filter(r => Number.isFinite(r.b));
    return { ...common, finished: ended(['won']) + (legacy ? saved.cn?.solved || 0 : 0),
      words: sum('f') + (legacy ? saved.cn?.words || 0 : 0), bonus: sum('b') + (legacy ? saved.cn?.bonus || 0 : 0),
      bonusPerGame: bonusGames.length ? bonusGames.reduce((n, r) => n + r.b, 0) / bonusGames.length : null };
  }
  const wordGames = fair.filter(r => Number.isFinite(r.wc) && Number.isFinite(r.wp));
  const wordsFormed = wordGames.reduce((n, r) => n + r.wc, 0), wordPoints = wordGames.reduce((n, r) => n + r.wp, 0);
  const bestWord = fair.reduce((a, r) => r.bw?.w && (!a || r.bw.score > a.score) ? { ...r.bw, lang: r.lang } : a, null);
  const bestWordWithBonus = fair.reduce((a, r) => r.bwb?.w && (!a || r.bwb.score > a.score) ? { ...r.bwb, lang: r.lang } : a, null);
  const longest = fair.reduce((a, r) => r.long?.w && (!a || [...r.long.w].length > [...a.w].length) ? { ...r.long, lang: r.lang } : a, null);
  const bestGames = {};
  const addBest = (size, score) => {
    if (Number.isFinite(score) && (bestGames[size] == null || score > bestGames[size])) bestGames[size] = score;
  };
  for (const r of fair) if (r.end === 'done' && r.finished !== 0) addBest(r.boardSize || 'legacy', r.bestGame);
  for (const r of old) addBest('legacy', r.bestGame);
  // Old Tiles 'played'/'done' included surrender, so they cannot establish a natural finish.
  return { ...common, finished: rs.reduce((n, r) => n + (r.finished || 0), 0),
    words: sum('moves') + old.reduce((n, r) => n + (r.moves || 0), 0), tiles: sum('tiles'),
    wordsFormed, wordPoints, avgWordPoints: wordsFormed ? wordPoints / wordsFormed : null,
    bestWord, bestWordWithBonus, longest, bestGames, seven: sum('seven'),
    bonuses: Object.fromEntries(['d', 't', 'D', 'T'].map(k => [k, fair.reduce((n, r) => n + (r.bx?.[k] || 0), 0)])) };
}
