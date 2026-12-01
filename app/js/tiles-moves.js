// Tiles - finding moves: every legal move for a rack, and which one the computer plays
// (PLAN.md M13). The rules themselves are tiles.js; the word list is a word graph (dawg.js).
//
// The method is the classic one for this kind of game (Appel & Jacobson, "The World's Fastest Scrabble
// Program", 1988). Words are found along rows only - columns are the rows of the board turned on its side.
// A move must touch a tile already down, so it is built outward from an "anchor", an empty square next to
// one: first the part left of the anchor, then on to the right, walking the word graph letter by letter, so
// a branch no word begins with is never followed. A square with tiles above or below it only takes the
// letters that still make a word downwards there - worked out once per square before the search.
import { step, has } from './dawg.js';
import { sizeOf, centre, premiums, letterSet, wordsMade, valueOf, unseen, canExchange, apply, replay, RACK, BINGO, BLANK, LETTER_X, WORD_X, MAX_WORD } from './tiles.js';

const edgeMasks = new WeakMap();
function letterMasks(dict) {
  let masks = edgeMasks.get(dict);
  if (masks) return masks;
  masks = new Int32Array(dict.final.length);
  for (let node = 0; node < masks.length; node++) {
    let bits = 0;
    for (let e = dict.first[node]; e < dict.first[node + 1]; e++) bits |= 1 << dict.letter[e];
    masks[node] = bits;
  }
  edgeMasks.set(dict, masks);
  return masks;
}

// Every legal move for `rack` (default: the player whose turn it is) on the board of `state`, each
// { placed: [{ r, c, ch, blank }], word, made, score }. `word` = the word along the move's line, `made` = how many
// words the move makes; the full list of them, and their scores, is wordsMade(state, placed).
export function findMoves(state, dict, rack = state.racks[state.turn]) {
  return searchMoves(state, dict, rack);
}

function searchMoves(state, dict, rack, scoreOnly = false) {
  const n = sizeOf(state.board), prem = premiums(state.board), { values } = letterSet(state.lang);
  // the game's rules: bonus squares every time, not only under new tiles; the seven-tile bonus
  const always = state.rules?.premiums === 'always', bingo = state.rules?.bingo ?? BINGO;
  const val = dict.letters.map(ch => values[ch] ?? 0);
  const letterX = Uint8Array.from(prem, ch => LETTER_X[ch] || 1), wordX = Uint8Array.from(prem, ch => WORD_X[ch] || 1);
  const edges = letterMasks(dict);
  const count = new Int8Array(dict.letters.length);
  let blanks = 0, available = 0;
  for (const t of rack) {
    if (t === BLANK) blanks++;
    else if (dict.index.has(t)) { const k = dict.index.get(t); count[k]++; available |= 1 << k; }
  }
  const rackSize = count.reduce((sum, k) => sum + k, blanks);
  const cells = new Int16Array(n * n).fill(-1), blank = new Uint8Array(n * n);
  state.cells.forEach((x, i) => { if (x) { cells[i] = dict.index.get(x.ch); blank[i] = x.blank ? 1 : 0; } });
  const start = state.cells.every(x => !x) ? centre(state.board) : -1;

  const out = [];
  let best = 0;
  // across as it is, then down as across on the board turned over its diagonal (the same squares, r and c swapped)
  const turn = a => { const b = new a.constructor(n * n); for (let i = 0; i < n * n; i++) b[(i % n) * n + Math.floor(i / n)] = a[i]; return b; };
  rows(false, cells, blank);
  // Every board's premiums are symmetrical across the diagonal.
  rows(true, turn(cells), turn(blank));
  return scoreOnly ? best : out;

  function rows(down, cells, blank) {
    // Down each square: which letters can go there (a bit per letter) and the points of the tiles above and
    // below it, or -1 where there are none (then nothing is formed downwards and any letter will do).
    const allowed = new Int32Array(n * n).fill(-1), cross = new Int32Array(n * n).fill(-1), crossX = new Int32Array(n * n).fill(1);
    const anchor = new Uint8Array(n * n);
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      const i = r * n + c;
      if (cells[i] >= 0) continue;
      const up = r > 0 && cells[i - n] >= 0, below = r < n - 1 && cells[i + n] >= 0;
      anchor[i] = start >= 0 ? +(i === start)            // the centre is the same square both ways round
        : +(up || below || (c > 0 && cells[i - 1] >= 0) || (c < n - 1 && cells[i + 1] >= 0));
      if (!up && !below) continue;
      let top = r, pts = 0;
      while (top > 0 && cells[(top - 1) * n + c] >= 0) top--;
      let end = r + 1;
      while (end < n && cells[end * n + c] >= 0) end++;
      if (end - top > MAX_WORD) { allowed[i] = 0; continue; }
      let node = 0;
      const tile = k => { const v = blank[k] ? 0 : val[cells[k]]; if (!always) return v; crossX[i] *= wordX[k]; return v * letterX[k]; };
      for (let k = top; k < r && node >= 0; k++) { node = step(dict, node, cells[k * n + c]); pts += tile(k * n + c); }
      let bits = 0;
      if (node >= 0) {
        for (let e = dict.first[node]; e < dict.first[node + 1]; e++) {
          let m = dict.target[e];
          for (let k = r + 1; k < end && m >= 0; k++) m = step(dict, m, cells[k * n + c]);
          if (m >= 0 && dict.final[m]) bits |= 1 << dict.letter[e];
        }
      }
      for (let k = r + 1; k < end; k++) pts += tile(k * n + c);
      allowed[i] = bits;
      cross[i] = pts;
    }

    // Letter indexes and blank flags for each new tile on either side of the anchor.
    const newK = new Int16Array(n), newB = new Uint8Array(n);
    const leftK = new Int16Array(RACK), leftB = new Uint8Array(RACK);
    let r = 0, a = 0, placedCount = 0;

    for (r = 0; r < n; r++) {
      for (a = 0; a < n; a++) {
        if (!anchor[r * n + a] || !allowed[r * n + a]) continue;
        if (a > 0 && cells[r * n + a - 1] >= 0) {
          // tiles already on the left: the word starts with them
          let s = a;
          while (s > 0 && cells[r * n + s - 1] >= 0) s--;
          let node = 0;
          for (let k = s; k < a && node >= 0; k++) node = step(dict, node, cells[r * n + k]);
          if (node >= 0) right(node, a, s);
        } else {
          // empty on the left: up to as many rack tiles there as there are free squares that are not anchors
          let limit = 0;
          for (let k = a - 1; k >= 0 && cells[r * n + k] < 0 && !anchor[r * n + k] && limit < rackSize - 1; k--) limit++;
          left(0, limit, 0);
        }
      }
    }

    function left(node, limit, length) {
      right(node, a, a - length);
      if (limit === 0 || (!blanks && !(available & edges[node]))) return;
      for (let e = dict.first[node]; e < dict.first[node + 1]; e++) {
        const k = dict.letter[e], child = dict.target[e];
        leftK[length] = k;
        if (count[k]) {
          const bit = (--count[k] === 0) << k;
          available ^= bit; placedCount++; leftB[length] = 0;
          left(child, limit - 1, length + 1);
          available ^= bit; placedCount--; count[k]++;
        }
        if (blanks) { blanks--; placedCount++; leftB[length] = 1; left(child, limit - 1, length + 1); placedCount--; blanks++; }
      }
    }

    function right(node, c, s) {
      if (c - s > MAX_WORD) return;
      if (c < n && cells[r * n + c] >= 0) {
        const child = step(dict, node, cells[r * n + c]);
        if (child >= 0) right(child, c + 1, s);
        return;
      }
      if (c > a && c - s > 1 && dict.final[node]) record(s, c);
      if (c >= n || c - s === MAX_WORD || placedCount === rackSize) return;
      const i = r * n + c, ok = allowed[i] & (blanks ? -1 : available);
      if (!(ok & edges[node])) return;
      for (let e = dict.first[node]; e < dict.first[node + 1]; e++) {
        const k = dict.letter[e];
        if (!(ok & (1 << k))) continue;
        const child = dict.target[e];
        newK[c] = k;
        if (count[k]) {
          const bit = (--count[k] === 0) << k;
          available ^= bit; placedCount++; newB[c] = 0;
          right(child, c + 1, s);
          available ^= bit; placedCount--; count[k]++;
        }
        if (blanks) { blanks--; placedCount++; newB[c] = 1; right(child, c + 1, s); placedCount--; blanks++; }
      }
    }

    // a word from square s to e - 1 of row r: score it the way wordsMade does, and keep it
    function record(s, e) {
      // A single new tile makes a word both ways, so both passes would find it: the down pass leaves it to
      // the across pass whenever the tile has a neighbour across (which the across pass then built on).
      if (down && placedCount === 1) {
        for (let c = s; c < e; c++) if (cells[r * n + c] < 0 && cross[r * n + c] >= 0) return;
      }
      let sum = 0, mul = 1, extra = 0, word = '', made = 1;
      const placed = scoreOnly ? null : [];
      for (let c = s; c < e; c++) {
        const i = r * n + c;
        if (cells[i] >= 0) {
          const v = blank[i] ? 0 : val[cells[i]];
          if (always) { sum += v * letterX[i]; mul *= wordX[i]; } else sum += v;
          if (placed) word += dict.letters[cells[i]];
          continue;
        }
        const k = c < a ? leftK[c - s] : newK[c], b = c < a ? leftB[c - s] : newB[c];
        const v = b ? 0 : val[k], lx = letterX[i], wx = wordX[i];
        sum += v * lx;
        mul *= wx;
        if (cross[i] >= 0) { extra += (cross[i] + v * lx) * wx * crossX[i]; made++; }
        if (placed) {
          word += dict.letters[k];
          placed.push(down ? { r: c, c: r, ch: dict.letters[k], blank: !!b } : { r, c, ch: dict.letters[k], blank: !!b });
        }
      }
      const score = sum * mul + extra + (placedCount === RACK ? bingo : 0);
      if (placed) out.push({ placed, word, made, score });
      else if (score > best) best = score;
    }
  }
}

// A hint (owner, 2026-09-25: yes): the best move for the rack of the player whose turn it is - the screen lays
// it on the board as a preview, to play or take back - or null when there is none. Count it: hinted() in tiles.js.
export function hint(state, dict) {
  const moves = findMoves(state, dict);
  return moves.length ? moves.reduce((a, b) => b.score > a.score ? b : a) : null;
}

// A familiar play uses familiar words throughout, including any cross-words.
export function evaluateMoves(state, moves, familiar) {
  let top = null, known = null;
  const membership = new Map();
  const knows = w => {
    if (!membership.has(w)) membership.set(w, has(familiar, w));
    return membership.get(w);
  };
  for (const move of moves) {
    if (!top || move.score > top.score) top = move;
    // Only higher scores can improve the familiar leader.
    if (!familiar || (known && move.score <= known.score)) continue;
    const allKnown = knows(move.word) && (move.made === 1 || wordsMade(state, move.placed).words.every(x => knows(x.w)));
    if (allKnown) known = move;
  }
  const best = top?.score ?? 0;
  const reference = known?.score > 0 && best > known.score ? known.score / 0.95 : best;
  return { best, word: top?.word ?? '', reference };
}

// Hints in three levels (owner, 2026-09-25), each a move { placed, word, score } or null:
// small - an easy move: everyday words only (the ones the Easy computer knows), four tiles at most, worth about half the
//   best there is (owner, 2026-09-26: "how is a seven-tile 84 a small hint?", "small often gives super good words" - it
//   was the best common-word move, which could be the best move of all);
// big - the move that scores the most;
// master - the best move looking ahead, as Expert plays: what it leaves on the rack, what the next player could answer.
// `rankOf(word)` as for computerMove. Master takes the longest (~0.1-0.4 s on a PC).
const SMALL_SHARE = 0.5;
export const SMALL_TILES = 4;
export function hintLevels(state, dict, rankOf = () => 0, rand = Math.random) {
  const moves = findMoves(state, dict).sort((x, y) => y.score - x.score);
  if (!moves.length) return { small: null, big: null, master: null };
  const common = m => wordsMade(state, m.placed).words.every(x => rankOf(x.w) < COMMON);
  const rack = state.racks[state.turn];
  const valued = topByLeave(state, rack, moves, 6);
  const master = simulated(state, dict, valued, rand).sort((x, y) => y.value - x.value)[0].m;
  // the easy ones nearest half the best first; looking words up is the slow part, so only until one is common
  const aim = moves[0].score * SMALL_SHARE;
  const small = moves.filter(m => m.placed.length <= SMALL_TILES).sort((x, y) => Math.abs(x.score - aim) - Math.abs(y.score - aim)).find(common) ?? null;
  return { small, big: moves[0], master: { placed: master.placed, word: master.word, score: master.score } };
}
// the same move? (the same tiles on the same squares)
export const sameMove = (a, b) => !!a && !!b && JSON.stringify([...a.placed].sort((x, y) => x.r - y.r || x.c - y.c))
  === JSON.stringify([...b.placed].sort((x, y) => x.r - y.r || x.c - y.c));

// ── The computer ─────────────────────────────────────────────────────────────────────────────────
// A level plays like a person of that strength (owner, 2026-10-12: "a lower level has a smaller range of words ... it
// can still get a lot of points if a very simple word scores a lot"; moves making more than two words "are really
// quite rare" between people, "and here the bot makes them very often"):
// - the words it knows: `spoken` = among that many of the words people say most (spoken.txt, from film subtitles -
//   every form on its own, so pasje and wyrzucał are known where kotą and triu are not); a word of three letters only
//   among the `short` most said (ten, kot - not esy, cze), and of two only from the everyday ones in TWO (films say la,
//   de and se too). `known` = also any word whose base word is
//   among that many of the most common in web text (the frequency list the other games use). `rare` = the share of the
//   other words it knows all the same, a different few each game. Expert knows every word.
// - the moves it sees: one making three words or more (tiles laid along others, each making its own word) only with
//   the chance `multi`, again for each word more - Expert sees most of them, Relaxed hardly any.
// - among those: Relaxed to Intermediate play any move scoring at least `pick` of their best, so they do not always
//   find it; Hard also weighs what it keeps on its rack (`leave`) and swaps a hopeless rack; Expert (the owner's plan)
//   also tries its best few moves against what the next player could answer (`simulate`).
// Measured with tools/bot-strength.mjs. Medium is the default computer; Intermediate's key is still 'normal'.
export const LEVELS = {
  relaxed: { spoken: 8000, short: 1500, known: 0, multi: 0.08, pick: 0.35 },
  easy: { spoken: 15000, short: 2500, known: 0, multi: 0.12, pick: 0.45 },
  medium: { spoken: 30000, short: 4000, known: 0, multi: 0.2, pick: 0.55 },
  normal: { spoken: 60000, short: 8000, known: 0, rare: 0.03, multi: 0.35, pick: 0.8 },
  hard: { spoken: Infinity, short: Infinity, known: 30000, rare: 0.5, multi: 0.6, leave: true },
  expert: { known: Infinity, multi: 0.85, leave: true, simulate: true },
};
// the two-letter words everyone knows - the levels below Hard know no others
export const TWO = {
  pl: new Set('as au aż ba bo by ci co da do eh ej go ha hm iż ja je ją ku ma mi mu my na ni no od oh oj ok on oś pa po są ta tą te tę to tu ty uf ul we wy za ze że ów'.split(' ')),
  en: new Set('ah am an as at aw ax be by do go ha he hi hm if in is it ma me mm my no of oh on or ow ox pa so to uh um up us we ya yo'.split(' ')),
};
// the words the Small hint keeps to: everyday ones
export const COMMON = 8000;

// The words people say in a language (tools/build-spoken.mjs), word -> its place in that list.
const spokenLists = {};
export const loadSpoken = lang => spokenLists[lang] ??= fetch(`data/${lang}/spoken.txt`).then(r => r.text())
  .then(t => new Map(t.split('\n').filter(Boolean).map((w, i) => [w, i])));

// the same number in [0, 1) for a word all game long, another in the next game
function odds(w, seed) {
  let h = (seed ^ 0x811c9dc5) >>> 0;
  for (const ch of w) h = Math.imul(h ^ ch.codePointAt(0), 16777619) >>> 0;
  return h / 2 ** 32;
}

// What the tiles kept on the rack are worth to the next turns, in points - a rule of thumb, as players think of
// it: a blank is gold; a balance of vowels and consonants keeps words coming; doubles, and the heavy letters (5+
// points), get stuck. English S is nearly a blank; Q without U is a burden.
const VOWELS = { pl: 'aąeęioóuy', en: 'aeiou' };
export function leaveValue(lang, tiles) {
  let v = 0, vowels = 0, letters = 0;
  const seen = {};
  for (const t of tiles) {
    if (t === BLANK) { v += 20; continue; }
    letters++;
    const pts = valueOf(lang, t);
    if (VOWELS[lang].includes(t)) vowels++;
    if (pts >= 5) v -= pts * 0.8;
    if (seen[t]) v -= 3 * seen[t];
    seen[t] = (seen[t] || 0) + 1;
    if (lang === 'en' && t === 's') v += 6;
    if (lang === 'en' && t === 'q' && !tiles.includes('u')) v -= 6;
  }
  return v - 2.5 * Math.abs(vowels - letters * 0.42);
}
// A rack has at most 128 subsets. Cache leave values and keep only the best few moves.
function topByLeave(state, rack, moves, limit, knows = () => true) {
  const slots = new Map(), leaves = new Float64Array(1 << rack.length).fill(NaN);
  rack.forEach((ch, i) => slots.set(ch, (slots.get(ch) || 0) | 1 << i));
  const full = leaves.length - 1, top = [];
  for (const m of moves) {
    let value = m.score;
    if (state.bag.length) {
      let kept = full;
      for (const tile of m.placed) {
        const matching = kept & slots.get(tile.blank ? BLANK : tile.ch);
        kept ^= matching & -matching;
      }
      if (Number.isNaN(leaves[kept])) leaves[kept] = leaveValue(state.lang, rack.filter((_, i) => kept & 1 << i));
      value += leaves[kept];
    }
    let i = top.length;
    while (i > 0 && (value > top[i - 1].value || (value === top[i - 1].value && m.score > top[i - 1].score))) i--;
    if (i < limit && knows(m)) {
      top.splice(i, 0, { ...m, value });
      if (top.length > limit) top.pop();
    }
  }
  return top;
}

// The best swap for a rack: which tiles to keep (the subset with the best leaveValue), and what that is worth.
function bestKeep(lang, rack) {
  let best = { keep: [], value: 0 };
  for (let mask = 0; mask < 1 << rack.length; mask++) {
    const keep = rack.filter((_, i) => mask & (1 << i));
    if (keep.length === rack.length) continue;
    const value = leaveValue(lang, keep);
    if (value > best.value) best = { keep, value };
  }
  return best;
}

// Expert: each candidate played out on a copy of the game, against racks the next player could hold - drawn at
// random from the tiles this player has not seen - and that player's best answer taken off.
function simulated(state, dict, moves, rand) {
  const isWord = w => has(dict, w), me = state.turn;
  // Keep the six candidate moves on Big, with fewer sampled replies per candidate.
  const samples = state.board === 'big' ? 4 : 10;
  const pool = Object.entries(unseen(state, me)).flatMap(([t, k]) => Array(k).fill(t));
  return moves.map(m => {
    let after;
    try { after = apply({ ...state, rules: { ...state.rules, check: 'auto' } }, { type: 'place', placed: m.placed }, isWord); } catch { return { m, value: -Infinity }; }
    if (after.over) return { m, value: m.value + 1000 };      // going out ends it: nothing to answer
    let answer = 0;
    for (let i = 0; i < samples; i++) {
      const bag = [...pool], rack = [];
      for (let k = 0, len = Math.min(RACK, bag.length); k < len; k++) rack.push(bag.splice(Math.floor(rand() * bag.length), 1)[0]);
      answer += searchMoves(after, dict, rack, true);
    }
    return { m, value: m.value - answer / samples };
  });
}

// The computer's turn, as an action for apply() in tiles.js: { type: 'place', placed }, { type: 'exchange',
// tiles }, { type: 'pass' } - or { type: 'challenge' } when challenges are on and the move just made has a word
// that is not allowed (the computer knows the list; it never challenges a good word).
// `rankOf(word)` = the place of the word's base word in the frequency list, or Infinity when unknown; `spokenOf(word)`
// = its place in the spoken list (loadSpoken), or Infinity when not in it. With nothing it knows to play, it swaps its whole rack
// while it may, and passes when it may not.
export function computerMove(state, dict, level = 'normal', rankOf = () => 0, rand = Math.random, spokenOf = () => 0, candidates = () => findMoves(state, dict)) {
  if (state.pending) {
    const move = state.moves[state.moves.length - 1];
    if (move.words.some(x => !has(dict, x.w))) return { type: 'challenge' };
  }
  const L = LEVELS[level] || LEVELS.normal, rack = state.racks[state.turn], seed = state.start?.seed ?? 0;
  const swapAll = () => canExchange(state, rack.length) ? { type: 'exchange', tiles: [...rack] } : { type: 'pass' };
  const moves = candidates().filter(m => m.made < 3 || rand() < L.multi ** (m.made - 2));
  const said = w => w.length > 3 ? spokenOf(w) < L.spoken : w.length === 3 ? spokenOf(w) < L.short : L.short === Infinity || TWO[state.lang]?.has(w);
  const vocabulary = new Map();
  const word = w => {
    if (!vocabulary.has(w)) vocabulary.set(w, said(w) || (L.known > 0 && rankOf(w) < L.known) || (L.rare > 0 && odds(w, seed) < L.rare));
    return vocabulary.get(w);
  };
  const knows = m => L.known === Infinity || (word(m.word) && (m.made === 1 || wordsMade(state, m.placed).words.every(x => word(x.w))));
  if (L.leave) {
    // what a move is worth: its points, and - while there is a bag to draw from - what it leaves on the rack
    const known = topByLeave(state, rack, moves, L.simulate ? 6 : 1, knows);
    if (!known.length) return swapAll();
    let best = known[0];
    if (L.simulate) best = simulated(state, dict, known, rand).sort((x, y) => y.value - x.value)[0].m;
    const keep = bestKeep(state.lang, rack);
    const out = rack.length - keep.keep.length;
    if (best.score < 10 && keep.value > best.value + 8 && canExchange(state, out)) {
      const tiles = [...rack];
      for (const t of keep.keep) tiles.splice(tiles.indexOf(t), 1);
      return { type: 'exchange', tiles };
    }
    return { type: 'place', placed: best.placed };
  }
  // Visit scores in descending order, without sorting every placement with the same score.
  const byScore = new Map();
  for (const move of moves) {
    if (!byScore.has(move.score)) byScore.set(move.score, []);
    byScore.get(move.score).push(move);
  }
  const good = [];
  let minimum = 0;
  for (const score of [...byScore.keys()].sort((a, b) => b - a)) {
    if (score < minimum) break;
    for (const move of byScore.get(score)) if (knows(move)) {
      if (!good.length) minimum = score * L.pick;
      good.push(move);
    }
  }
  return good.length ? { type: 'place', placed: good[Math.floor(rand() * good.length)].placed } : swapAll();
}

// ── After the game: looking back (the owner's plan) ──────────────────────────────────────────────
// For each turn a person took: what they did and scored, next to the best move there was on that board with that
// rack - [{ i (the action's place in the log), p, kind, played, word (the one it made), best: { word, score, placed } | null }].
// `everyone`: the computers' turns too. The screen can supply a saved evaluation by move index.
export function lookBack(state, dict, everyone = false, evaluate, recordedWords = !!state.words && state.words !== dict.tag) {
  const states = replay(state, w => has(dict, w), recordedWords), out = [];
  state.log.forEach((a, i) => {
    const before = states[i];
    // (a turn passed for a player whose phone was away is no move of theirs)
    if (!['place', 'exchange', 'pass', 'timeout'].includes(a.type) || a.away || (!everyone && before.players[before.turn].cpu)) return;
    // a vetoed word never became a turn; neither did a vote interrupted by the clock or giving up (owner, 2026-11-14)
    let moveAt = before.moves.length;
    if (a.type === 'place' && states[i + 1].vote?.at === i) {
      const closed = states.find((s, j) => j > i + 1 && s.vote?.at !== i);
      if (!closed || closed.moves.length === moveAt || closed.moves.at(-1)?.kind !== 'play') return;
      moveAt = closed.moves.length - 1;
    }
    // Keep passes and exchanges in the review without a benchmark (owner, 2026-11-26).
    const rated = a.type !== 'pass' && a.type !== 'exchange';
    const best = !evaluate && rated ? hint(before, dict) : null;
    const made = a.type === 'place' ? wordsMade(before, a.placed) : null;
    out.push({ i, p: before.turn, kind: a.type, played: made ? made.score : 0, word: made?.words[0]?.w ?? '', hinted: a.hint ?? null,
      ...(evaluate ? { evaluation: rated ? evaluate(before, moveAt) : null } : { best: best && { word: best.word, score: best.score, placed: best.placed } }) });
  });
  return out;
}
