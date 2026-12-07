import { stats, saveStats, counts, isPractice, setupPractice, achievementHistory, trackAchievements } from './store.js';
import { feedback } from './letters.js';
import { BOARDS, sizeOf, premiums, usedPremiums, letterSet, outOf } from './tiles.js';

const HOUR_MS = 3600000;
const boardSizes = new Set(Object.keys(BOARDS).map(sizeOf));
export const tilesSizesNeeded = Math.min(4, boardSizes.size);

export const TIERS = ['common', 'rare', 'epic', 'legendary', 'mythical'];
export const TIERED = [
  { id: 'guess.finished', game: 'guess', th: [5, 20, 50, 100, 200] },
  { id: 'letters.finished', game: 'letters', th: [5, 25, 100, 300, 1000] },
  { id: 'connect.words', game: 'connect', th: [50, 250, 1000, 3000, 10000] },
  { id: 'tiles.words', game: 'tiles', th: [25, 100, 500, 2000, 5000] },
  { id: 'tiles.letters', game: 'tiles', th: [100, 500, 2000, 10000, 30000] },
];
TIERED.push(
  { id: 'connect.boards', game: 'connect', th: [10, 30, 75, 200, 500] },
  { id: 'connect.bonus', game: 'connect', th: [10, 50, 150, 500, 1500] },
  { id: 'general.time', th: [1, 5, 15, 50, 200] },
  { id: 'general.days', th: [3, 10, 30, 100, 365] },
  { id: 'letters.green', game: 'letters', th: [25, 75, 200, 500, 1000] },
  { id: 'tiles.bestMove', game: 'tiles', th: [50, 60, 70, 85, 100] },
  { id: 'tiles.multiplayerWins', game: 'tiles', th: [1, 10, 25, 50] },
);
export const CHALLENGES = [
  'tiles.winFour', 'tiles.winByHundred', 'tiles.fiveRivals',
  'tiles.bingo', 'tiles.len8', 'tiles.len10', 'tiles.triple', 'tiles.rare1', 'tiles.multi3', 'tiles.beatHard', 'tiles.beatExpert', 'tiles.photoFinish',
  'tiles.topLetter', 'tiles.boardSizes', 'tiles.twoBlanks', 'tiles.smallTriple',
].map(id => ({ id, game: 'tiles' }));

for (const game of ['letters', 'connect']) {
  const ids = {
    letters: ['longHaul', 'everyLength', 'fast', 'lastTry', 'yellowRow', 'newGreens'],
    connect: ['hardBoard'],
  }[game];
  CHALLENGES.push(...ids.map(id => ({ id: `${game}.${id}`, game })));
}

const dotTabs = new Map([...TIERED, ...CHALLENGES].map(d => [d.id, d.game ?? 'all']));
const currentDotTab = tab => tab === 'general' ? 'all' : tab;

export const gotAt = key => stats.ach.got[key] ?? null;
const tierKeys = (def, value) => def.th.flatMap((th, i) => value >= th ? [`${def.id}#${i}`] : []);
const keepBest = (a, id, n) => { a.n[id] = Math.max(a.n[id] ?? 0, n); };
const earned = (ledger, keys, at) => { for (const key of keys) ledger.got[key] ??= at; };

function localDay(at) {
  if (!Number.isFinite(at) || at <= 0) return null;
  const date = new Date(at);
  return Number.isNaN(date.getTime()) ? null : `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
}

function lettersWinAwards(g, tries) {
  const keys = [];
  if (g > 0 && g <= 2) keys.push('letters.fast');
  if (Number.isInteger(tries) && tries > 0 && g === tries) keys.push('letters.lastTry');
  return keys;
}

function letterRowAwards(marks, seen) {
  const keys = [];
  const green = marks.flatMap((mark, i) => mark === 'green' ? [i] : []);
  if (!green.length && marks.filter(mark => mark === 'yellow').length >= 4) keys.push('letters.yellowRow');
  if (green.filter(i => !seen.has(i)).length >= 4) keys.push('letters.newGreens');
  green.forEach(i => seen.add(i));
  return keys;
}

function tilesSizeAwards(a, size) {
  if (boardSizes.has(size)) a.tilesSizes[size] = true;
  return Object.keys(a.tilesSizes).length >= tilesSizesNeeded ? ['tiles.boardSizes'] : [];
}

function backfillE7(saved, history, at) {
  const a = saved.ach, records = saved.rec ?? {}, greens = new Map();
  const award = keys => earned(a, keys, at);
  const day = stamp => {
    const key = localDay(stamp);
    if (key) a.days[key] = true;
  };
  for (const [id, r] of Object.entries(records)) {
    day(r.at);
    if (r.end && r.end !== 'left') day(r.ea);
    if (r.pr) continue;
    if (r.m === 'letters') {
      if (r.end === 'won') award(lettersWinAwards(r.g, r.tries));
      if (Number.isFinite(r.gr)) greens.set(id, r.gr);
    }
    if (r.m === 'tiles') {
      if (Number.isFinite(r.ownBest?.score)) keepBest(a, 'tiles.bestMove', r.ownBest.score);
      if (r.finished) award(tilesSizeAwards(a, r.boardSize));
    }
  }
  for (const r of Object.values(saved.tl ?? {})) {
    if (Number.isFinite(r.ownBest?.score)) keepBest(a, 'tiles.bestMove', r.ownBest.score);
  }

  for (const game of history) {
    const mode = game.mode ?? 'guess', guesses = Array.isArray(game.guesses) ? game.guesses : [], S = game.state;
    const historyMoves = S?.moves ?? [];
    const moves = S?.pending ? historyMoves.slice(0, S.pending.before?.moves?.length ?? -1) : historyMoves;
    const local = move => S.players?.[move.p] && !S.players[move.p].cpu && (!game.link || game.link.me === move.p);
    if (records[game.id] || guesses.length || game.found?.length || game.bonus?.length || moves.some(local)) {
      if (game.endedAt) day(game.endedAt);
      // Old active saves without records carry only save timestamps.
      else if (!records[game.id]) day(game.updated ?? game.created);
    }
    if (records[game.id]?.pr || isPractice(game)) continue;
    if (mode === 'letters') {
      if (game.status === 'won') award(lettersWinAwards(guesses.length, game.tries));
      if (typeof game.secret !== 'string') continue;
      const seen = new Set();
      let total = 0;
      for (const word of guesses) {
        if (typeof word !== 'string') continue;
        const marks = feedback(word, game.secret);
        total += marks.filter(mark => mark === 'green').length;
        award(letterRowAwards(marks, seen));
      }
      greens.set(game.id, Math.max(greens.get(game.id) ?? 0, total));
    }
    if (mode === 'tiles' && S && Object.hasOwn(BOARDS, S.board)) {
      if (['out', 'passes'].includes(S.over?.reason) && moves.some(m => local(m) && !outOf(S)[m.p])) {
        award(tilesSizeAwards(a, sizeOf(S.board)));
      }
      for (const move of moves.filter(local)) {
        if (move.kind !== 'play' || move.hinted || move.approved) continue;
        if (Number.isFinite(move.score)) keepBest(a, 'tiles.bestMove', move.score);
        award(tilesPlacementAwards(S, move));
      }
    }
  }
  keepBest(a, 'letters.green', [...greens.values()].reduce((sum, n) => sum + n, 0));
}

// Preserve historical award keys and dates, including retired awards.
export function migrateAchievements(saved, history = [], rescan = false) {
  const a = saved.ach ??= { since: Date.now(), n: {}, got: {} };
  a.n ??= {}; a.got ??= {};
  const dots = a.dots;
  if (dots?.ids?.some(id => !dotTabs.has(id))) {
    dots.ids = dots.ids.filter(id => dotTabs.has(id));
    const pendingTabs = new Set(dots.ids.map(id => dotTabs.get(id)));
    dots.tabs = dots.tabs.filter(tab => pendingTabs.has(currentDotTab(tab)));
    if (!dots.ids.length) dots.menu = false;
  }
  if (a.fair !== 1) {
    for (const [old, id] of [['guess.won', 'guess.finished'], ['letters.won', 'letters.finished']]) {
      keepBest(a, id, a.n[old] ?? 0);
      TIERS.forEach((_, i) => {
        if (a.got[`${old}#${i}`] != null && a.got[`${id}#${i}`] == null) a.got[`${id}#${i}`] = a.got[`${old}#${i}`];
      });
    }
    a.n['connect.bonus'] ??= (saved.cn?.bonus ?? 0) + Object.values(saved.rec ?? {}).filter(r => !r.pr && r.m === 'connect').reduce((n, r) => n + (r.b || 0), 0);
    a.n['tiles.letters'] ??= 0;
    a.fair = 1;
  }
  a.days ??= {};
  a.tilesSizes ??= {};
  a.tilesRivals ??= {};
  const at = Date.now();
  if (a.e7 !== 1 || rescan) backfillE7(saved, history, at);
  a.e7 = 1;
  keepBest(a, 'general.time', Math.floor((saved.timeMs || 0) / HOUR_MS));
  keepBest(a, 'general.days', Object.keys(a.days).length);
  earned(a, tilesSizeAwards(a), at);
  if (Object.keys(a.tilesRivals).length >= 5) earned(a, ['tiles.fiveRivals'], at);
  for (const def of TIERED) earned(a, tierKeys(def, a.n[def.id] ?? 0), at);
}

function tilesPlacementAwards(state, move) {
  const keys = [], placed = move.placed ?? [];
  const values = ['pl', 'en'].includes(state.lang) ? letterSet(state.lang).values : {};
  const top = Math.max(...Object.values(values));
  const n = sizeOf(state.board), squares = premiums(state.board);
  if (placed.some(t => !t.blank && values[t.ch] === top && squares[t.r * n + t.c] === 't')) keys.push('tiles.topLetter');
  if (placed.filter(t => t.blank).length >= 2) keys.push('tiles.twoBlanks');
  if (Number.isFinite(move.score) && move.score < 10 && usedPremiums(state, move).includes('T')) keys.push('tiles.smallTriple');
  return keys;
}

export function playChallenges(move, { rarePct = null, state } = {}) {
  if (move.kind !== 'play' || move.hinted || move.approved) return [];
  const words = (move.words ?? []).map(x => [...x.w]);
  const keys = [];
  if (move.placed?.length === 7) keys.push('tiles.bingo');
  if (words.some(w => w.length >= 8)) keys.push('tiles.len8');
  if (words.some(w => w.length >= 10)) keys.push('tiles.len10');
  if (words.some(w => {
    const counts = new Map();
    return w.some(ch => { const n = (counts.get(ch) ?? 0) + 1; counts.set(ch, n); return n >= 3; });
  })) keys.push('tiles.triple');
  // Outside the frequency list does not count as a rare-word challenge (owner, 2026-11-14).
  if (Number.isFinite(rarePct) && rarePct >= 0 && rarePct <= 1) keys.push('tiles.rare1');
  if (words.length >= 3) keys.push('tiles.multi3');
  if (state && Object.hasOwn(BOARDS, state.board)) keys.push(...tilesPlacementAwards(state, move));
  return keys;
}

export function gameChallenges(state, mine) {
  if (setupPractice({ mode: 'tiles', state }) || !['out', 'passes'].includes(state.over?.reason)) return [];
  const winner = state.over?.winner ?? -1;
  if (winner < 0 || !mine.includes(winner) || !state.players[winner] || state.players[winner].cpu) return [];
  const keys = [];
  // Compare before the winner's final turn, before rack/time adjustments (owner, 2026-11-20).
  const moves = state.moves ?? [];
  const last = moves.findLastIndex(m => m.p === winner && !['hint', 'resign'].includes(m.kind));
  if (last >= 0 && state.scores?.[winner] > Math.max(...state.scores.filter((_, p) => p !== winner && !state.out?.[p]))) {
    const before = state.players.map(() => 0);
    for (const m of moves.slice(0, last)) {
      if (m.kind === 'play') before[m.p] += m.score;
      if (m.kind === 'hint') before[m.p] -= m.cost;
    }
    if (before.some((score, p) => p !== winner && !state.out?.[p] && score >= before[winner])) keys.push('tiles.photoFinish');
  }
  if (state.players.length !== 2 || state.players.filter(p => !p.cpu).length !== 1 ||
    state.log?.some(a => a.type === 'resign')) return keys;
  if (state.players.some(p => p.cpu === 'hard' || p.cpu === 'expert')) keys.push('tiles.beatHard');
  if (state.players.some(p => p.cpu === 'expert')) keys.push('tiles.beatExpert');
  return keys;
}

function unlock(keys, game) {
  keys = keys.filter(key => gotAt(key) === null);
  const at = Date.now();
  earned(stats.ach, keys, at);
  if (keys.length) markDots(keys);
  saveStats();
  if (keys.length && typeof document !== 'undefined') document.dispatchEvent(new CustomEvent('lexling:achievement', { detail: { keys, linked: !!game.link } }));
  return keys;
}

// New-achievement dots (owner 2026-12-06): the menu entry keeps its dot until the Achievements screen opens,
// a game tab until it is opened, an achievement until it is tapped. Viewing a notice
// can also clear the tab and menu dots when no unread achievements remain for them.
export function achievementDots() {
  const dots = stats.ach.dots ?? { menu: false, tabs: [], ids: [] };
  return { ...dots, tabs: [...new Set(dots.tabs.map(currentDotTab))] };
}
function markDots(keys) {
  const dots = stats.ach.dots ??= { menu: false, tabs: [], ids: [] };
  dots.menu = true;
  for (const id of keys.map(key => key.split('#')[0])) {
    if (!dots.ids.includes(id)) dots.ids.push(id);
    const tab = dotTabs.get(id);
    if (!dots.tabs.includes(tab)) dots.tabs.push(tab);
  }
}
export function clearAchievementDot(kind, value, clearParents = false) {
  const dots = stats.ach.dots;
  if (!dots) return;
  const before = JSON.stringify(dots);
  if (kind === 'menu') dots.menu = false;
  else if (kind === 'tabs') dots.tabs = dots.tabs.filter(tab => currentDotTab(tab) !== value);
  else if (dots.ids.includes(value)) {
    dots.ids = dots.ids.filter(id => id !== value);
    if (clearParents) {
      const tab = dotTabs.get(value);
      if (!dots.ids.some(id => dotTabs.get(id) === tab)) {
        dots.tabs = dots.tabs.filter(pending => currentDotTab(pending) !== tab);
      }
      if (!dots.ids.length) dots.menu = false;
    }
  }
  if (JSON.stringify(dots) !== before) saveStats();
}

export function bump(id, by = 1, game) {
  if (!counts(game)) return [];
  const def = TIERED.find(d => d.id === id);
  if (!def || !Number.isFinite(by) || by <= 0) return [];
  const { n } = stats.ach;
  n[id] = (n[id] ?? 0) + by;
  return unlock(tierKeys(def, n[id]), game);
}

export function recordAchievementBest(id, value, game) {
  if (!game || !Number.isFinite(value) || value <= (stats.ach.n[id] ?? 0)) return [];
  const def = TIERED.find(d => d.id === id);
  if (!def || (def.game && !counts(game))) return [];
  stats.ach.n[id] = value;
  return unlock(tierKeys(def, value), game);
}

export function grant(id, game) {
  if (!counts(game)) return [];
  return CHALLENGES.some(d => d.id === id) ? unlock([id], game) : [];
}

export function progress(def) {
  const saved = stats.ach.n[def.id] ?? 0;
  const value = def.id === 'general.time' ? Math.max(saved, stats.timeMs / HOUR_MS) : saved;
  const tiers = Math.max(def.th.filter(th => value >= th).length,
    ...def.th.map((_, i) => gotAt(`${def.id}#${i}`) === null ? 0 : i + 1));
  const next = def.th[tiers] ?? null;
  return { value, tiers, next, pct: next === null ? 100 : Math.round(Math.min(100, value / next * 100)) };
}

// Called only on a new terminal transition; reopening a finished save never counts it again.
export function recordAchievementEnd(game, mode) {
  if (!counts(game)) return;
  const won = game.status === 'won', ach = stats.ach;
  if (won && mode === 'letters') {
    unlock(lettersWinAwards(game.guesses.length, game.tries), game);
    const length = [...game.secret].length;
    if (length >= 8) grant('letters.longHaul', game);
    ach.lengths ??= [];
    if (length >= 3 && length <= 13 && !ach.lengths.includes(length)) ach.lengths.push(length);
    if (Array.from({ length: 11 }, (_, i) => i + 3).every(n => ach.lengths.includes(n))) grant('letters.everyLength', game);
  }
  if (won && mode === 'connect') {
    bump('connect.boards', 1, game);
    if (game.diff === 'hard') grant('connect.hardBoard', game);
  }
  saveStats();
}
export function recordConnectBonus(game) {
  bump('connect.bonus', 1, game);
}

export function recordTilesBoardSize(game, size) {
  if (counts(game)) unlock(tilesSizeAwards(stats.ach, size), game);
}

function recordTilesMultiplayerEnd(game) {
  const { link, state } = game;
  const over = state.over;
  if (!link || !over || !counts(game)) return;
  const { players, moves, log, scores } = state;
  const hostLocal = link.role === 'host' ? link.local ?? [] : state.hostLocal;
  const ownSeats = link.role === 'host' ? [link.me, ...hostLocal] : [link.me];
  // Host skips and clock timeouts advance the turn without the player making a move.
  const moved = new Set(moves.filter(m => !m.away &&
    ['play', 'swap', 'pass', 'challenge', 'withdrawn', 'vetoed'].includes(m.kind)).map(m => m.p));
  const allMoved = players.every((_, p) => moved.has(p));
  // 'ended' is the host choosing to score the game early. A forced terminal removal awards nothing.
  if (over.reason === 'resign' && log.at(-1)?.removed) return;
  if (!['out', 'passes'].includes(over.reason) && !allMoved) return;
  const removed = new Set(moves.filter(m => m.kind === 'resign' && m.removed).map(m => m.p));
  const rivals = players.filter((player, p) => !player.cpu && !ownSeats.includes(p) && moved.has(p) && !removed.has(p));
  if (!rivals.length) return;

  const keys = [], out = outOf(state), a = stats.ach;
  if (ownSeats.some(p => players[p] && !players[p].cpu && moved.has(p) && !out[p])) {
    for (const { name } of rivals) {
      const label = typeof name === 'string' && name.normalize('NFKC').trim().toLowerCase();
      if (label) a.tilesRivals['name:' + label] = true;
    }
    if (Object.keys(a.tilesRivals).length >= 5) keys.push('tiles.fiveRivals');
  }
  const winner = over.winner;
  if (ownSeats.includes(winner) && players[winner] && !players[winner].cpu && moved.has(winner)) {
    const def = TIERED.find(d => d.id === 'tiles.multiplayerWins');
    a.n[def.id] = (a.n[def.id] ?? 0) + 1;
    keys.unshift(...tierKeys(def, a.n[def.id]));
    if (players.length === 4 && hostLocal?.length === 0 && !players.some(p => p.cpu) && allMoved && !removed.size) {
      keys.push('tiles.winFour');
    }
    const second = Math.max(...scores.filter((_, p) => p !== winner && !out[p]));
    if (Number.isFinite(second) && scores[winner] - second >= 100) keys.push('tiles.winByHundred');
  }
  unlock(keys, game);
}

function recordLettersRow(game, marks) {
  if (!counts(game)) return;
  bump('letters.green', marks.filter(mark => mark === 'green').length, game);
  const seen = new Set();
  if (gotAt('letters.newGreens') === null) {
    for (const word of game.guesses.slice(0, -1)) {
      feedback(word, game.secret).forEach((mark, i) => { if (mark === 'green') seen.add(i); });
    }
  }
  const keys = letterRowAwards(marks, seen).filter(key => gotAt(key) === null);
  if (keys.length) unlock(keys, game);
}

migrateAchievements(stats, achievementHistory());
saveStats();
trackAchievements({
  move(game) {
    const day = localDay(Date.now()), { days } = stats.ach;
    if (!day || days[day]) return;
    days[day] = true;
    recordAchievementBest('general.days', Object.keys(days).length, game);
  },
  clock(game) { recordAchievementBest('general.time', Math.floor(stats.timeMs / HOUR_MS), game); },
  letters: recordLettersRow,
  tilesEnd: recordTilesMultiplayerEnd,
  restore: migrateAchievements,
});
