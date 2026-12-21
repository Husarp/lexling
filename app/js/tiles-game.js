import { replaceRoute } from './navigation.js';
// The Tiles game screen (design v5 "Lexling Tiles"): the board, the rack, the tools, the computer's
// turns, the hand-over between people, the panel (history, letters left, check a word), the end and the
// look-back. The rules are tiles.js; finding moves - the computer, hints, the look-back - is tiles-moves.js.
import { CLOSE_ICON } from './close-icon.js';
import { t, esc, clock, duration, plural, num } from './i18n.js';
import { BOARD_BONUS_LOOKS, BOARD_MATERIALS } from './board-material.js';
import { playerAppearance, PLAYER_COLOURS } from './player-icons.js';
import { counts, settings, saveSettings, getSave, getFinished, putSave, recordMove, noteMove, tilesProgress, recordTilesEnd, recordTilesRating, playClock, gameName, newGame as makeSave } from './store.js';
import { createHost, createGuest, nameJoinedSeat, distinctSeatNames, REACTION_ICONS, REACTION_WINDOW, versionUpdate } from './session.js';
import { activeTurnClock, approvedTurnTime, CLOCK_HANDOVER_WAIT_MS, remainingTime } from './tiles-clock.js';
import { net, netReady, findLanHost } from './net.js';
import { cleanCode, isOnlineCode, newCode } from './net-web.js';
import { takeLobbyLink } from './tiles-lobby.js';
import { joinPayload, joinQrSvg, showQrFullscreen } from './qr-join.js';
import { loadWords, resolve } from './engine.js';
import { has } from './dawg.js';
import { moveRarity, listedPct } from './rarity.js';
import { bump, grant, playChallenges, gameChallenges, recordAchievementBest, recordTilesBoardSize } from './achievements.js';
import { sizeOf, centre, premiums, valueOf, letterSet, wordsMade, pointsBreakdown, checkMove, apply, canExchange, boardPlayerLimit,
  unseen, undo, loadTileWords, checkWord, fullBag, hintCost, RACK, BLANK, STANDARD, newGame as startOf, outOf, levelKey, voteFits, voteStatus, canApprove, matchSummary, replayBoard, usedPremiums, movePointsBreakdown } from './tiles.js';
import { findMoves, evaluateMoves, hintLevels, sameMove, computerMove, lookBack, LEVELS, loadSpoken } from './tiles-moves.js';
import { UI_ICONS, playerIcon, practiceBadge, confirmClick, confirmLeaveLinkedGame, openDialog, openMeaningDialog, openRules, gameOptionsButton, openGameOptions, gameOptionsHeading, gameAppearanceRows, gameSoundTab, settingRows, meaningButton, remindBt, topbar, backToResults, resultHeading, resultActions, wireKeep, resultHref, gameTitle, gameExitLabel, resultBanner } from './ui.js';
import { fitAll } from './fit.js';
import { playCue, scheduleCues, tilesMoveCue } from './sound.js';
import { shareTilesStory } from './tiles-share.js';
import { animateScoreFlight, setScoreText } from './tiles-score-flight.js';
import { setupPicker, wireSetupPicker } from './setup-picker.js';

// a bonus square's look and label: d / t = double / triple letter, D / T = double / triple word (tiles.js BOARDS)
export const LABEL = { d: 'l2', t: 'l3', D: 'w2', T: 'w3' };
export { playerIcon } from './ui.js';

function pointsHtml(detail) {
  const points = n => `<strong>${n} <small>${t('tiles.hist.pts')}</small></strong>`;
  const words = detail.words.map(w => `<div class="tl-calc-row">
    ${w.letters ? pointsLettersHtml(w.letters) : `<b class="tl-calc-word">${esc(w.w.toUpperCase())}</b>`}
    ${w.score == null ? '' : `<div class="tl-calc-result">${w.multiplier > 1
      ? `<span>${w.score / w.multiplier} × ${w.multiplier}</span>` : ''}${points(w.score)}</div>`}
  </div>`);
  // No legend of bonus names under the rows: each letter shows its own mark (owner 2026-12-06).
  // The seven-tile bonus is a row of its own, like another word (owner 2026-12-06).
  return `<div class="tl-calculation"><div>${words.join('')}${detail.bonus
    ? `<div class="tl-calc-row tl-calc-bingo"><span>${t('tiles.sevenBonus')}</span>${points('+' + detail.bonus)}</div>` : ''}</div>
    <div class="tl-calc-total"><span>${t('tiles.pointsTotal')}</span>${points(detail.score)}</div></div>`;
}

export function pointsLettersHtml(letters) {
  const tile = l => {
    const bonus = LABEL[l.premium], letter = esc(l.ch.toUpperCase());
    const bonusName = bonus ? t('stats.tiles.bonus.' + l.premium) : '';
    return `<div class="tl-calc-letter${bonus ? ' ' + bonus : ''}">
      <b class="tl-calc-face"><span${l.blank ? ` aria-label="${letter} (${t('tiles.blankName')})"` : ''}>${letter}</span><small class="tl-calc-value">${l.value}</small></b>
      ${bonus ? `<small class="tl-calc-bonus" role="img" aria-label="${bonusName}" title="${bonusName}">${premiumMark(bonus)}${settings.tilesBonusMarks === 'symbols' ? bonus[1] : ''}</small>` : ''}
    </div>`;
  };
  return `<div class="tl-calc-letters" style="--letters:${letters.length}">${letters.map(tile).join('')}</div>`;
}

const svg = paths => `<svg viewBox="0 0 24 24" aria-hidden="true">${paths}</svg>`;
const ICON = {
  shuffle: svg('<path d="m18 14 4 4-4 4"></path><path d="m18 2 4 4-4 4"></path><path d="M2 18h1.973a4 4 0 0 0 3.3-1.7l5.454-7.6a4 4 0 0 1 3.3-1.7H22"></path><path d="M2 6h1.972a4 4 0 0 1 3.6 2.2"></path><path d="M22 18h-6.041a4 4 0 0 1-3.3-1.8l-.359-.45"></path>'),
  recall: svg('<path d="M9 14 4 9l5-5"></path><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"></path>'),
  exchange: svg('<path d="m16 3 4 4-4 4"></path><path d="M20 7H4"></path><path d="m8 21-4-4 4-4"></path><path d="M4 17h16"></path>'),
  pass: svg('<path d="M5 5v14l10-7z"></path><path d="M19 5v14"></path>'),
  hint: svg('<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"></path><path d="M9 18h6"></path><path d="M10 22h4"></path>'),
  challenge: svg('<path d="M4 22V4"></path><path d="M4 4h12l-2 4 2 4H4"></path>'),
  undo: svg('<path d="M9 14 4 9l5-5"></path><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"></path>'),
  zoomIn: svg('<circle cx="10" cy="10" r="7"></circle><path d="m15 15 6 6M7 10h6M10 7v6"></path>'),
  wholeBoard: svg('<path d="M9 3H3v6M15 3h6v6M3 15v6h6M21 15v6h-6"></path>'),
  redo: svg('<path d="m15 14 5-5-5-5"></path><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"></path>'),
  rematch: svg('<path d="M20 11a8 8 0 0 0-14-5L3 9m0-5v5h5m-4 4a8 8 0 0 0 14 5l3-3m0 5v-5h-5"/>'),
  share: svg('<path d="M12 16V3m-4 4 4-4 4 4M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/>'),
};
const FIND = svg('<circle cx="11" cy="11" r="7"></circle><path d="m20 20-3.5-3.5"></path>');
const DOT = '<span class="dot">·</span>';
const ERR = { line: 'tiles.err.line', gap: 'tiles.err.gap', alone: 'tiles.err.touch', centre: 'tiles.err.centre', single: 'tiles.err.single', long: 'tiles.check.long' };
// Motion and zoom (design NOTES): the computer "thinks" 900 ms, who-starts shows 1200 ms;
// hints can zoom in when squares are under 32 px. Bigger boards allow more magnification.
const THINK_MS = 900, AFTER_FLIGHT_MS = 1000, TOAST_MS = 1200, SMALL = 32, AUTO_ZOOM = 2, ZOOM_MAX = 2.5;
const VOTE_MS = 20000, STILL_THINKING_MS = 30000;
// What another phone may send on its turn, rebuilt from the fields each action needs (security review, 2026-11-14):
// no 'shuffle' (it reseeds the bag), no 'end' / 'voteEnd' / taking players out (the host's own), a hint's cost a
// non-negative number, time a non-negative number of at most an hour. null = refused.
export function guestAction(a) {
  const ms = Number.isFinite(a.ms) && a.ms > 0 ? Math.min(a.ms, 3600000) : 0, t = ms ? { ms } : {};
  switch (a.type) {
    case 'place': return { type: 'place', placed: a.placed, ...(a.hint ? { hint: a.hint } : {}), ...t };
    case 'vote': return typeof a.veto === 'boolean' && Number.isInteger(a.p) && Number.isInteger(a.at) ? { type: 'vote', p: a.p, veto: a.veto, at: a.at, ...t } : null;
    case 'exchange': return { type: 'exchange', tiles: a.tiles, ...t };
    case 'pass': case 'challenge': case 'timeout': return { type: a.type, ...t };
    case 'resign': return { type: 'resign', p: a.p, ...t };
    case 'hint': return ['small', 'big', 'master'].includes(a.level) && Number.isFinite(a.cost) && a.cost >= 0
      ? { type: 'hint', level: a.level, cost: a.cost, ...t } : null;
    default: return null;
  }
}
export const exchangeLetters = (rack, picks, blank) => [...picks].sort((a, b) => a - b).map(i => rack[i] === BLANK ? blank : rack[i].toUpperCase()).join(', ');
export const endingNext = S => S.zeros + 1 >= 2 * S.players.filter((_, p) => !outOf(S)[p]).length;

export const removedPlayer = (S, p) => S.log.some(a => a.type === 'resign' && a.p === p && a.removed);
export const finalOrder = S => {
  const inPlay = p => !outOf(S)[p] && !(S.over?.reason === 'resign' && p === S.over.by);
  return S.players.map((_, p) => p).sort((a, b) => Number(inPlay(b)) - Number(inPlay(a)) || S.scores[b] - S.scores[a]);
};

// Readiness failures belong to the selected transport; thrown retries say only that they failed.
export const readinessText = (kind, ready) => ready === 'retry' ? 'net.retryFailed'
  : kind === 'bt' ? 'tiles.bt.' + ready : `net.ready.${kind}.${ready}`;

const clampPan = (v, z) => Math.min(0, Math.max(-(1 - 1 / z), v));

// Older evaluations stored the raw best alone or stored the overall leader under rarer.
const BANDS = [[1, 'best'], [0.85, 'great'], [0.65, 'good'], [0.4, 'fair'], [0, 'weak']];
export const rateOf = (played, best) => best > 0 ? BANDS.find(([k]) => played / best >= k - 1e-9)[1] : null;
const pctOf = (played, best) => Math.min(100, Math.round(played / best * 100));
const referenceOf = ev => ev?.reference ?? ev?.best ?? 0;
const topScoreOf = ev => ev?.rarer?.score ?? ev?.best ?? 0;
const hasBetter = (ev, played) => topScoreOf(ev) > played;
// A narrow lead can put the top score below the benchmark. The top play still earns full credit.
const creditOf = (played, ev) => {
  const reference = referenceOf(ev);
  return !hasBetter(ev, played) ? reference : Math.min(played, reference);
};

// Owner 2026-12-02: preview each bonus look on the selected board material.
const bonusPreview = look => `<span class="board-material-preview" aria-hidden="true"><span class="board-bonus-preview bonus-${look} symbols">
  <i class="q w3">${WORD_PREMIUM}</i><i class="q l2">${LETTER_PREMIUM}</i>
  <i class="q w2">${WORD_PREMIUM}</i><i class="q l3">${LETTER_PREMIUM}</i>
</span></span>`;
export const boardBonusPicker = (rowClass = 'row') => `<div class="${rowClass} board-bonus-row">
  <div class="row-text"><strong id="board-bonus-label">${t('tiles.bonusLook')}</strong></div>
  <div class="board-swatch-picker board-bonus-picker" id="board-bonus-look" role="group" aria-labelledby="board-bonus-label">${BOARD_BONUS_LOOKS.map(v =>
    `<button type="button" data-bonus-look="${v}" aria-pressed="${settings.tilesBonusLook === v}">${bonusPreview(v)}${t('tiles.bonusLook.' + v)}</button>`).join('')}</div>
</div>`;

export function wireBoardBonus(root, onChange) {
  const group = root.querySelector('#board-bonus-look');
  if (!group) return;
  group.addEventListener('click', e => {
    const button = e.target.closest('[data-bonus-look]');
    if (!button) return;
    settings.tilesBonusLook = button.dataset.bonusLook;
    saveSettings();
    for (const choice of group.querySelectorAll('[data-bonus-look]')) choice.setAttribute('aria-pressed', choice === button);
    onChange?.();
  });
}

export const BONUS_MARKS = ['letters', 'symbols'];
export const bonusMarksSeg = () => `<div class="seg" role="group" aria-labelledby="bonus-marks-label">${BONUS_MARKS.map(v =>
  `<button type="button" data-bonus-marks="${v}" class="${settings.tilesBonusMarks === v ? 'on' : ''}" aria-pressed="${settings.tilesBonusMarks === v}">${t('tiles.bonusMarks.' + v)}</button>`).join('')}</div>`;
// The rounded plus and the 90% five-point star from the bonus marks mockup.
const LETTER_PREMIUM = svg('<path d="M12 6.5v11M6.5 12h11" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>');
const WORD_PREMIUM = svg('<path fill="currentColor" transform="translate(12 12) scale(0.9) translate(-12 -12)" d="M10.9 3.3Q12 1.8 13.1 3.3L15.4 7.8 20.5 8.5Q22.3 8.8 21 10.2L17.3 13.8 18.2 19Q18.5 20.8 16.9 20L12 17.5 7.1 20Q5.5 20.8 5.8 19L6.7 13.8 3 10.2Q1.7 8.8 3.5 8.5L8.6 7.8Z"/>');
const premiumMark = k => settings.tilesBonusMarks === 'symbols'
  ? (k[0] === 'l' ? LETTER_PREMIUM : WORD_PREMIUM) : t('tiles.label.' + k);

export const boardStyleSeg = () => `<div class="seg" role="radiogroup">${['classic', 'muted'].map(v =>
  `<button type="button" data-board-style="${v}" class="${(settings.tilesBoardStyle ?? 'classic') === v ? 'on' : ''}">${t('tiles.boardStyle.' + v)}</button>`).join('')}</div>`;
// Owner 2026-12-01: a scrolling rail of material previews replaces the frame control.
export const boardMaterialPicker = (rowClass = 'row') => `<div class="${rowClass} board-material-row">
  <div class="row-text"><strong id="board-material-label">${t('tiles.boardMaterial')}</strong></div>
  <div class="board-swatch-picker" data-board-picker role="group" aria-labelledby="board-material-label">${BOARD_MATERIALS.map(v =>
    `<button type="button" data-board-choice="${v}" aria-pressed="${settings.tilesBoardMaterial === v}">
      <span class="board-material-preview" aria-hidden="true"><span><i></i><i></i><i></i><i></i></span></span>
      ${t('tiles.boardMaterial.' + v)}
    </button>`).join('')}</div></div>`;

export function wireBoardMaterial(root) {
  const picker = root.querySelector('[data-board-picker]'), colours = root.querySelector('[data-board-colours]');
  picker?.addEventListener('click', e => {
    const choice = e.target.closest('[data-board-choice]');
    if (!choice) return;
    settings.tilesBoardMaterial = choice.dataset.boardChoice;
    saveSettings();
    applyTileLook();
    for (const button of picker.querySelectorAll('[data-board-choice]')) button.setAttribute('aria-pressed', button === choice);
    if (colours) colours.hidden = settings.tilesBoardMaterial !== 'plain';
  });
}
const bonusMark = () => settings.tilesCb ? '<span class="bonus-mark" aria-hidden="true"></span>' : '';
// the rating after a move: with the best move there was, the rating alone (find the better move yourself), or off
export const RATE_LOOKS = [[true, 'best'], ['score', 'score'], [false, 'off']];
// One tile colour for the rack and board, shared by every player. Set on <html> for every screen.
export const TILE_LOOKS = [['white', '#FFFFFF'], ['yellow', '#F3C237'], ['cream', '#F3E7D0'], ['wood', '#E3B888'], ['mint', '#BDE8D0']];
export const tileSwatch = c => `<b class="sw" style="--sw:${c}" aria-hidden="true">A</b>`;
export const tileSeg = () => `<div class="seg" role="radiogroup">${TILE_LOOKS.map(([k, c]) =>
  `<button type="button" data-tc="${k}" class="${(settings.tilesTile ?? 'cream') === k ? 'on' : ''}" aria-label="${t('tiles.tile.' + k)}" title="${t('tiles.tile.' + k)}">${tileSwatch(c)}</button>`).join('')}</div>`;
export const applyTileLook = () => {
  document.documentElement.dataset.tilecolour = settings.tilesTile ?? 'cream';
  document.documentElement.dataset.boardMaterial = settings.tilesBoardMaterial;
};

// A player's name as shown: the one typed on New game, or - in the interface language - "You" / "Computer" when
// there is one of the kind, "Player 2" / "Computer 2" when there are several.
export function nameOf(state, p) {
  const x = state.players[p];
  if (x.name) return x.name;
  const kind = y => !y.cpu === !x.cpu, same = state.players.filter(kind).length, k = state.players.slice(0, p + 1).filter(kind).length;
  return x.cpu ? t(same > 1 ? 'tiles.cpuN' : 'tiles.cpu', { n: k }) : t(same > 1 ? 'tiles.playerN' : 'tiles.you', { n: k });
}

// Owner 2026-12-02: keep the seat icon and name together in the endgame views.
const endPlayer = (state, p) => `<span class="tl-end-player pc${p}">${playerIcon(state, p)}<span>${esc(nameOf(state, p))}</span></span>`;
const signedPoints = v => v > 0 ? '+' + v : v < 0 ? '−' + -v : '0';
const endTile = (lang, ch, blank = ch === BLANK) => `<i class="mtl${blank ? ' bl' : ''}">${ch === BLANK ? '' : esc(ch.toUpperCase())}<i class="p">${blank ? '' : valueOf(lang, ch)}</i></i>`;

function rackSettlement(state) {
  const { over, players, racks, lang } = state;
  if (over.reason === 'resign') return `<p class="help">${t('tiles.end.stopped')}</p>`;
  const reason = over.reason === 'out' ? t('tiles.end.rackOut', { player: endPlayer(state, over.by) })
    : t(over.reason === 'passes' ? 'tiles.endStep.passes' : 'tiles.end.ended');
  const rows = players.map((_, p) => {
    // The final adjustment also includes overtime. Show the rack transfer on its own.
    const delta = over.adjust[p] + (over.late?.[p] ?? 0);
    const tiles = racks?.[p];
    const label = p === over.by && over.reason === 'out' ? 'bonus' : tiles?.length ? 'left' : tiles ? 'empty' : null;
    const note = label ? `<div class="tl-rack-note">${t('tiles.end.rack.' + label)}${tiles?.length
      ? ` <span class="mt-row" role="img" aria-label="${esc(tiles.map(ch => ch === BLANK ? t('tiles.blankName') : ch.toUpperCase()).join(', '))}">${tiles.map(ch => endTile(lang, ch)).join('')}</span>` : ''}</div>` : '';
    return `<li><div>${endPlayer(state, p)}${note}</div>
      <b class="${delta > 0 ? 'plus' : delta < 0 ? 'minus' : ''}">${signedPoints(delta)} <small>${t('tiles.hist.pts')}</small></b></li>`;
  });
  return `<p class="help">${reason}</p><ul class="tl-left">${rows.join('')}</ul>`;
}

function highlights(state, lex) {
  const words = new Map();
  for (const move of state.moves) if (move.kind === 'play') {
    for (const word of move.words) {
      if (!words.has(word.w) || word.score > words.get(word.w).score) words.set(word.w, { ...word, p: move.p });
    }
  }
  if (!words.size) return `<p class="help">${t('tiles.match.empty')}</p>`;
  let best, rarest, rareRank = -1;
  for (const word of words.values()) {
    if (!best || word.score > best.score) best = word;
    if (lex?.count && words.size >= 3) {
      const rank = resolve(lex, word.w)?.idx;
      if (rank > rareRank) { rarest = word; rareRank = rank; }
    }
  }
  // Keep the length and rarity cards distinct.
  if (rarest) words.delete(rarest.w);
  const byLength = (a, b) => [...b.w].length - [...a.w].length || b.score - a.score;
  const [longest] = [...words.values()].sort(byLength);
  const length = [...longest.w].length;
  const entries = [
    [longest, 'tiles.match.longest', `${num(length)} ${plural(length, 'lt.letters')}`],
    [rarest, 'tiles.match.rarest'],
    [best, 'tiles.match.highestScoring'],
  ];
  const n = sizeOf(state.board);
  return `<dl>${entries.filter(([word]) => word).map(([word, label, detail]) => {
    const tiles = [...word.w].map((ch, i) => {
      const r = word.r + (word.across ? 0 : i), c = word.c + (word.across ? i : 0);
      return endTile(state.lang, ch, state.cells[r * n + c]?.blank);
    }).join('');
    return `<div><dt><span>${t(label)}</span>${detail ? `<span>${detail}</span>` : ''}</dt>
      <dd class="mt-row" role="img" aria-label="${esc(word.w.toUpperCase())}">${tiles}</dd>
      <dd class="tl-highlight-meta">${endPlayer(state, word.p)}<strong>${num(word.score)} <small>${t('tiles.hist.pts')}</small></strong></dd></div>`;
  }).join('')}</dl>`;
}

const CHART_LEFT = 52, CHART_RIGHT = 280, CHART_TOP = 18, CHART_BOTTOM = 138;
const scoreChartX = (move, last) => CHART_LEFT + move / Math.max(1, last) * (CHART_RIGHT - CHART_LEFT);
function scoreChart(state, totals) {
  let low = 0, high = 1;
  for (const scores of totals) {
    low = Math.min(low, ...scores);
    high = Math.max(high, ...scores);
  }
  const last = totals.length - 1, range = (high - low) / 4;
  const unit = 10 ** Math.floor(Math.log10(Math.max(1, range)));
  const step = [1, 2, 5, 10].find(n => n * unit >= range) * unit;
  const min = Math.floor(low / step) * step, max = Math.ceil(high / step) * step;
  const x = move => scoreChartX(move, last);
  const y = score => CHART_BOTTOM - (score - min) / (max - min) * (CHART_BOTTOM - CHART_TOP);
  const ticks = Array.from({ length: (max - min) / step + 1 }, (_, i) => min + i * step);
  const moves = [...new Set([0, Math.round(last / 3), Math.round(2 * last / 3), last])];
  // Owner 2026-12-02: label each line's endpoint. Stagger close scores so ten seats still fit.
  const ends = totals[last].map((score, p) => ({ p, score, y: y(score) })).sort((a, b) => a.y - b.y);
  const gap = 13;
  let previous = CHART_TOP - gap;
  for (const [i, end] of ends.entries()) {
    end.labelY = Math.min(Math.max(end.y, previous + gap), CHART_BOTTOM - (ends.length - 1 - i) * gap);
    previous = end.labelY;
  }
  return `<section class="card tl-score-chart">
    <h2 class="eyebrow">${t('tiles.match.chart')}</h2>
    <svg viewBox="0 0 332 181" role="img" aria-label="${t('tiles.match.chartLabel')}">
      <text transform="translate(12 78) rotate(-90)" text-anchor="middle">${t('tiles.match.points')}</text>
      ${ticks.map(score => `<line class="grid" x1="${CHART_LEFT}" x2="${CHART_RIGHT}" y1="${y(score)}" y2="${y(score)}"/><text x="46" y="${y(score) + 4}" text-anchor="end">${score}</text>`).join('')}
      ${moves.map(move => `${move ? `<line class="guide" x1="${x(move)}" x2="${x(move)}" y1="${CHART_TOP}" y2="${CHART_BOTTOM}"/>` : ''}<text x="${x(move)}" y="157" text-anchor="middle">${move}</text>`).join('')}
      <text x="166" y="177" text-anchor="middle">${t('tiles.match.move')}</text>
      ${ends.map(end => `<g class="pc${end.p}">
        <polyline points="${totals.map((scores, i) => `${x(i).toFixed(2)},${y(scores[end.p]).toFixed(2)}`).join(' ')}"/>
        <circle cx="${x(last)}" cy="${end.y}" r="3"/>
        <text class="value" x="${x(last) + 12}" y="${end.labelY + 4}">${end.score}</text>
      </g>`).join('')}
      <line class="replay-marker" x1="${CHART_LEFT}" x2="${CHART_LEFT}" y1="${CHART_TOP}" y2="${CHART_BOTTOM}" visibility="hidden" aria-hidden="true"/>
    </svg>
    <ul>${state.players.map((_, p) => `<li><i class="pc${p}" aria-hidden="true"></i>${endPlayer(state, p)}</li>`).join('')}</ul>
    <p class="help">${t('tiles.match.beforeSettlement')}</p>
  </section>`;
}

// Keep the basics first, then active rules, then the optional chapters (owner, 2026-11-26).
export function topics(rules = null) {
  const title = k => t('howto.tiles.' + k);
  const help = k => `<p class="help">${title(k)}</p>`;
  const active = [], optional = [];
  for (const [key, on] of [['hints', rules?.hints], ['challenge', rules?.check === 'challenge'], ['clock', rules?.time], ['veto', rules?.veto]]) {
    if (rules || key !== 'hints') (on ? active : optional).push(key);
  }
  const symbols = settings.tilesBonusMarks === 'symbols';
  const grey = settings.tilesBonusLook === 'grey';
  const legend = `<p class="tl-legend${settings.tilesCb ? ' cb' : ''}${symbols ? ' symbols' : ''}${grey ? ' bonus-grey' : ''}">${Object.keys(LABEL).map(p => {
    const k = LABEL[p];
    return `<span><i class="q ${k}">${premiumMark(k)}${bonusMark()}</i>${symbols ? t('stats.tiles.bonus.' + p) : ''}</span>`;
  }).join('')}</p>`;
  // every look a tile can have on the board, drawn as it is there (owner, 2026-09-26: "show what each tile style means")
  const looks = `<ul class="tl-looks">${[['', 'plain'], ['bl', 'blank'], ['last', 'last'], ['new', 'new'], ['new bad', 'bad'], ['new hint', 'hint'],
    ['p0 own hinted', 'hinted'], ['peek', 'peek']].map(([cls, k]) => `<li><b class="t ${cls}" aria-hidden="true">${k === 'blank' ? 'E' : 'A'}<i class="p">${
    k === 'blank' ? '' : 1}</i></b><span>${t('tiles.looks.' + k)}</span></li>`).join('')}</ul>`;
  const bingo = rules?.bingo ?? STANDARD.bingo;
  const bodies = {
    goal: help('goal.t'),
    turn: t('howto.tiles.turn.t', { check: title(rules?.check === 'challenge' ? 'turn.check.challenge' : 'turn.check.auto') }),
    points: help('points.t') + (rules ? help(rules.premiums === 'always' ? 'points.always' : 'points.once') +
      (bingo ? `<p class="help">${t('howto.tiles.points.bingo', { n: bingo })}</p>` : '') : '') + legend + (grey ? help('points.grey') : ''),
    blank: help('blank.t') + looks,
    swap: help('swap.t') + (rules ? help(rules.exchange === 'always' ? 'swap.always' : 'swap.bag7') : ''),
    end: help('end.t'),
    challenge: help('challenge.t') + help('challenge.end'),
  };
  return `<div class="tl-topics">${['goal', 'turn', 'points', 'blank', 'swap', 'end', ...active, ...optional].map(k =>
    `<details><summary>${title(k)}<span class="arrow" aria-hidden="true">›</span></summary>${
      optional.includes(k) ? `<p class="rule-status">${title(rules ? 'off' : 'optional')}</p>` : ''}${bodies[k] ?? help(k + '.t')}</details>`).join('')}</div>`;
}

// Check a word (owner, 2026-11-26): use the game's loaded dictionary, even during a challenge.
const checkHtml = () => `<div class="tl-check"><form novalidate><input class="input" type="text" maxlength="20" placeholder="${t('tiles.check.ph')}" aria-label="${
  t('tiles.check')}" autocomplete="off" autocapitalize="none" spellcheck="false"><button class="btn btn-outline" type="submit">${FIND}<span>${t('tiles.checkTab')}</span></button></form><p class="res" role="status"></p><div class="mean-slot"></div></div>`;

function wireCheck(box, lang, dict) {
  const input = box.querySelector('input'), res = box.querySelector('.res');
  // owner 2026-12-01: editing the word drops the green/red frame back to neutral
  input.addEventListener('input', () => input.classList.remove('ok', 'no'));
  box.querySelector('form').addEventListener('submit', e => {
    e.preventDefault();
    if (!input.value.trim()) return;
    const r = checkWord(dict, lang, input.value);
    res.className = 'res ' + (r.ok ? 'ok' : 'no');
    input.classList.remove('ok', 'no'); input.classList.add(r.ok ? 'ok' : 'no');
    res.textContent = t(r.ok ? 'tiles.check.ok' : 'tiles.check.' + r.why, { w: r.word.toUpperCase() });
    // Owner, 2026-12-02: Check Word opens the same meaning window as move cards.
    box.querySelector('.mean-slot').innerHTML = r.why === 'short' || r.why === 'letters' ? '' : meaningButton(r.word, lang, { local: true });
  });
}

function watchCheckViewport(root, more, boardWrap) {
  if (!matchMedia('(pointer: coarse)').matches) return () => {};
  const viewport = window.visualViewport;
  // The keyboard can cover part of the board without resizing the layout viewport.
  function update() {
    const panel = more.querySelector('.tl-check-panel');
    if (!panel) return;
    const bottom = viewport ? viewport.height + viewport.offsetTop : window.innerHeight;
    panel.style.maxHeight = root.clientWidth < 900 && bottom < boardWrap.getBoundingClientRect().bottom
      ? Math.max(0, bottom - panel.getBoundingClientRect().top) + 'px' : '';
  }
  more.addEventListener('focusin', update);
  window.addEventListener('resize', update);
  if (viewport) {
    viewport.addEventListener('resize', update);
    viewport.addEventListener('scroll', update);
  }
  return () => {
    const panel = more.querySelector('.tl-check-panel');
    if (panel) panel.style.removeProperty('max-height');
    more.removeEventListener('focusin', update);
    window.removeEventListener('resize', update);
    if (viewport) {
      viewport.removeEventListener('resize', update);
      viewport.removeEventListener('scroll', update);
    }
  };
}

// `hinted` = squares of tiles already down that belong to a hinted word: they take the hint look too.
function boardMarks(S, { draft = [], bad = false, badWords = [], cursor = null, drop = -1, selected = -1, hinted = new Set(), peek = -1, highlight } = {}) {
  const n = sizeOf(S.board);
  // Only fresh tiles in a rejected word take the error look.
  const rejected = new Set();
  if (badWords.length && draft.length) {
    for (const word of wordsMade(S, draft).words) {
      if (!badWords.includes(word.w)) continue;
      for (let k = 0; k < [...word.w].length; k++)
        rejected.add((word.r + (word.across ? 0 : k)) * n + word.c + (word.across ? k : 0));
    }
  }
  // Only the last move, by anyone; a withdrawn or vetoed word clears it (owner, 2026-11-14).
  const move = (S.moves ?? []).findLast(m => ['play', 'withdrawn', 'vetoed'].includes(m.kind));
  const marked = highlight ?? (settings.tilesLast !== false && move?.kind === 'play' ? move.placed : []);
  const last = new Set((marked ?? []).map(d => d.r * n + d.c));
  const fresh = new Map((S.vote?.placed ?? draft).map(d => {
    const i = d.r * n + d.c;
    const cls = (S.vote ? 'voting' : d.hint ? 'new hint' : 'new') + (bad || rejected.has(i) ? ' bad' : '')
      + (i === drop ? ' drop' : '') + (i === selected ? ' sel' : '');
    return [i, { ch: d.ch, blank: !!d.blank, cls }];
  }));
  return { fresh, last, hinted, peek, drop, cursorAt: cursor ? cursor.r * n + cursor.c : -1, down: !!cursor?.down };
}

const boardPosition = (n, i) => `grid-row:${Math.floor(i / n) + 1};grid-column:${i % n + 1}`;
const showPremium = (k, i, mid, marks) => !!k
  && (settings.tilesCb || (i !== marks.cursorAt && i !== marks.drop && !marks.fresh.has(i)))
  && (i !== mid || (settings.tilesBonusMarks !== 'symbols' && settings.tilesCb));

function boardSquare(n, i, prem, mid, marks) {
  const k = LABEL[prem[i]], cls = [];
  if (k) cls.push(k);
  if (i === mid) cls.push('st');
  if (i === marks.cursorAt) cls.push(marks.down ? 'cur dn' : 'cur');
  if (i === marks.drop) cls.push('drop');
  if (!cls.length) return '';
  const symbols = settings.tilesBonusMarks === 'symbols';
  const title = symbols && k ? ` title="${t('stats.tiles.bonus.' + prem[i])}"` : '';
  return `<span class="q ${cls.join(' ')}" data-square="${i}" style="${boardPosition(n, i)}"${title}>${showPremium(k, i, mid, marks) ? premiumMark(k) : ''}${k ? bonusMark() : ''}</span>`;
}

// Retain ownership classes for history. Lower rows cover the raised faces in the rows above.
const settledTileClass = (x, i, { hinted, last, peek }) => (hinted.has(i) ? 'hint' : 'p' + x.by + (x.hint ? ' hinted' : ''))
  + (last.has(i) ? ' last' : '') + (i === peek ? ' peek' : '');
const boardTileClass = (cls, blank) => `t ${cls}${blank ? ' bl' : ''}`;
const boardTile = (lang, n, i, { ch, blank }, cls) => `<b class="${boardTileClass(cls, blank)}" data-i="${i}" style="${boardPosition(n, i)};z-index:${2 + Math.floor(i / n)}">${esc(ch)}<i class="p">${blank || !ch ? '' : valueOf(lang, ch)}</i></b>`;

// Plain squares are drawn by the grid background. The message line and Play show the move's
// score (owner, 2026-09-26).
export function boardInner(S, options) {
  return boardHtml(S, boardMarks(S, options));
}

function boardHtml(S, marks) {
  const n = sizeOf(S.board), prem = premiums(S.board), mid = centre(S.board);
  let html = '';
  for (let i = 0; i < n * n; i++) html += boardSquare(n, i, prem, mid, marks);
  S.cells.forEach((x, i) => { if (x) html += boardTile(S.lang, n, i, x, settledTileClass(x, i, marks)); });
  for (const [i, d] of marks.fresh) html += boardTile(S.lang, n, i, d, d.cls);
  return html;
}

// owner 2026-12-01: keep the live squares and settled tiles through draft edits.
function liveBoard(tb) {
  let base, before;
  const squares = new Map(), settled = new Map(), drafts = new Map();
  return (S, options, settling, dropMarker) => {
    const { tilesBonusMarks, tilesCb } = settings;
    const after = boardMarks(S, options);
    if (!base || base.cells !== S.cells || base.tilesBonusMarks !== tilesBonusMarks || base.tilesCb !== tilesCb) {
      base = { cells: S.cells, tilesBonusMarks, tilesCb };
      tb.innerHTML = boardHtml(S, after);
      squares.clear(); settled.clear(); drafts.clear();
      for (const el of tb.children) {
        if (el.dataset.square !== undefined) squares.set(+el.dataset.square, el);
        else (el.matches('.new, .voting') ? drafts : settled).set(+el.dataset.i, el);
      }
    } else {
      const n = sizeOf(S.board), prem = premiums(S.board), mid = centre(S.board);
      const changedSquares = new Set([...before.fresh.keys(), ...after.fresh.keys(), before.cursorAt, after.cursorAt]);
      changedSquares.delete(-1);
      for (const i of changedSquares) {
        const el = squares.get(i), cur = i === after.cursorAt, wasCur = i === before.cursorAt, k = LABEL[prem[i]];
        if (!el && cur) {
          tb.insertAdjacentHTML('afterbegin', boardSquare(n, i, prem, mid, after));
          squares.set(i, tb.firstElementChild);
        } else if (el && !k && i !== mid && !cur) {
          el.remove();
          squares.delete(i);
        } else if (el) {
          if (cur !== wasCur) el.classList.toggle('cur', cur);
          if ((cur && after.down) !== (wasCur && before.down)) el.classList.toggle('dn', cur && after.down);
          // Colour-blind marks keep their labels even under the cursor or a draft tile.
          const label = showPremium(k, i, mid, after);
          if (label !== showPremium(k, i, mid, before)) el.innerHTML = (label ? premiumMark(k) : '') + bonusMark();
        }
      }
      const marked = new Set([...before.last, ...after.last, ...before.hinted, ...after.hinted, before.peek, after.peek]);
      for (const i of marked) {
        const el = settled.get(i);
        if (!el) continue;
        const x = S.cells[i], cls = settledTileClass(x, i, after);
        if (cls !== settledTileClass(x, i, before)) el.className = boardTileClass(cls, x.blank);
      }
      for (const [i, el] of drafts) {
        if (after.fresh.has(i)) continue;
        el.remove();
        drafts.delete(i);
      }
      // Retain the grid's painting order for tiles that share a z-index.
      let next = dropMarker?.parentNode === tb ? dropMarker : null;
      for (const [i, d] of [...after.fresh].reverse()) {
        let el = drafts.get(i);
        const old = before.fresh.get(i);
        if (!el || old.ch !== d.ch || old.blank !== d.blank || (settling.includes(i) && el.classList.contains('settling'))) {
          el?.remove();
          const html = boardTile(S.lang, n, i, d, d.cls);
          if (next) next.insertAdjacentHTML('beforebegin', html);
          else tb.insertAdjacentHTML('beforeend', html);
          el = next ? next.previousElementSibling : tb.lastElementChild;
          drafts.set(i, el);
        } else {
          if (old.cls !== d.cls) el.className = boardTileClass(d.cls, d.blank);
          if (el.nextElementSibling !== next) tb.insertBefore(el, next);
        }
        next = el;
      }
    }
    before = after;
  };
}

const historyAction = m => m.kind === 'swap' ? plural(m.n, 'tiles.hist.exchanged').replace('{n}', m.n)
  : m.kind === 'pass' ? t(m.away ? 'tiles.hist.away' : 'tiles.hist.passed')
    : m.kind === 'resign' ? t(m.removed ? 'tiles.hist.removed' : 'tiles.hist.resigned')
      : m.kind === 'timeout' ? t('tiles.hist.timeout')
        : ['withdrawn', 'vetoed'].includes(m.kind) ? t(m.approval ? 'tiles.hist.notApproved' : 'tiles.hist.' + m.kind)
          : t(m.ok ? 'tiles.hist.challengeWon' : 'tiles.hist.challengeLost');

function motionAllowed(el) {
  return typeof el.animate === 'function' && !matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function landTiles(board, placed, n) {
  if (!motionAllowed(board)) return [];
  return [...placed].sort((a, b) => a.r - b.r || a.c - b.c).map(({ r, c }, k) => {
    const tile = board.querySelector(`[data-i="${r * n + c}"]`);
    return tile?.animate([
      { transform: 'translateY(-55%) scale(1.22)', opacity: 0 },
      { transform: 'scale(.94)', opacity: 1, offset: .55 },
      { transform: 'scale(1.04)', opacity: 1, offset: .77 },
      { transform: 'none', opacity: 1 },
    ], { duration: 370, delay: k * 65, easing: 'ease-out', fill: 'backwards' });
  }).filter(Boolean);
}

// Replay stays on the results screen and only repaints its board and chart marker (owner, 2026-11-26).
function wireReplay(main, state, board) {
  const toggle = main.querySelector('[data-replay]'), controls = main.querySelector('.tl-replay-controls');
  const counter = controls.querySelector('b'), detail = controls.querySelector('p');
  const marker = main.querySelector('.replay-marker'), buttons = [...controls.querySelectorAll('[data-step]')];
  const moves = state.moves.filter(m => m.kind !== 'hint'), total = moves.length;
  let at = 0;
  function paint(animate = false) {
    const move = moves[at - 1];
    const words = move?.words?.map(w => w.w.toUpperCase()).join(', ');
    const action = move?.kind === 'play' ? words : [words, move && historyAction(move)].filter(Boolean).join(' · ');
    detail.textContent = move ? t('tiles.replay.detail', { name: nameOf(state, move.p), action, points: move.kind === 'play' ? move.score : 0 })
      : t('tiles.replay.start');
    counter.textContent = t('tiles.replay.counter', { move: at, total });
    buttons.forEach((b, i) => { b.disabled = i < 2 ? at === 0 : at === total; });
    const highlight = move && ['play', 'withdrawn'].includes(move.kind) ? move.placed || [] : [];
    const draft = move?.kind === 'vetoed' ? move.placed || [] : [];
    board.innerHTML = boardInner(replayBoard(state, moves, at), { highlight, draft, bad: true });
    const placed = draft.length ? draft : highlight;
    if (animate && placed.length) landTiles(board, placed, sizeOf(state.board));
    const x = scoreChartX(at, total);
    marker.setAttribute('x1', x);
    marker.setAttribute('x2', x);
  }
  toggle.addEventListener('click', () => {
    const active = controls.hidden;
    controls.hidden = !active;
    toggle.setAttribute('aria-expanded', active);
    toggle.textContent = t(active ? 'tiles.replay.final' : 'tiles.replay');
    marker.setAttribute('visibility', active ? 'visible' : 'hidden');
    if (active) paint();
    else board.innerHTML = boardInner(state);
  });
  const steps = [() => 0, () => at - 1, () => at + 1, () => total];
  buttons.forEach((b, i) => b.addEventListener('click', () => {
    at = steps[i]();
    paint(true);
  }));
}

const closingLinks = new Map();
export async function tilesGameScreen(root, id, archived = false) {
  let game = archived ? getFinished(id) : getSave(id);
  let dict = null, lex = null, loadedLex = null, spoken = null, familiar = null;
  let wordsReady;
  // Rarity loads in the background unless a computer needs frequencies to play (owner, 2026-11-14).
  const lexReady = game && !archived ? loadWords(game.lang).then(words => loadedLex = words).catch(() => null) : Promise.resolve(null);
  if (game && (!archived || game.state.rules?.rating !== false)) {
    // The words people say matter to a computer that knows fewer words (tiles-moves.js LEVELS).
    const levels = archived ? [] : game.state.players.filter(x => x.cpu).map(x => LEVELS[x.cpu] ?? LEVELS.normal);
    const slow = levels.some(L => L.known > 0 && L.known !== Infinity), says = levels.some(L => L.spoken);
    wordsReady = Promise.all([loadTileWords(game.lang, game.state.rules), slow ? loadWords(game.lang) : null,
      says ? loadSpoken(game.lang).catch(() => new Map()) : null,
      game.state.rules?.rating === false ? null : loadTileWords(game.lang, { dictionary: 'familiar' }).catch(() => null)])
      .then(words => { [dict, lex, spoken, familiar] = words; }).catch(() => { dict = null; });
    // Archived results and replay open while the optional analysis loads (owner, 2026-11-26).
    if (!archived) await wordsReady;
  }
  if (location.hash !== (archived ? resultHref(id) : '#/game/' + id)) { if (!archived) takeLobbyLink(id)?.dispose(); return; }
  if (!archived && !dict) { takeLobbyLink(id)?.dispose(); replaceRoute('#/games/tiles'); return; }
  lex ??= loadedLex;

  let S = game.state;
  // Keep the original setup tag for replay. An open challenge from an unavailable
  // dictionary settles as played; moves submitted after the update can still be challenged.
  const savedTag = game.dictionary ? game.dictionary.tag : S.words;
  if (!archived && savedTag && savedTag !== dict.tag) game.dictionary = { tag: dict.tag, logLength: S.log.length };
  const keepSavedMove = state => state.pending && game.dictionary && state.pending.before.log.length <= game.dictionary.logLength
    ? { ...state, pending: null } : state;
  if (!archived) {
    S = game.state = keepSavedMove(S);
    game.statsDone ??= S.moves.length;
    game.achDone ??= S.moves.length;   // older saves and newly joined phones count from now (owner, 2026-11-14)
  }
  const { lang } = S, n = sizeOf(S.board);
  const zoomScale = Math.max(1, n / sizeOf('classic'));
  const zoomMax = ZOOM_MAX * zoomScale;
  const isWord = w => has(dict, w);
  const recordedWords = !!game.dictionary;
  const rankOf = w => (lex && resolve(lex, w)?.idx) ?? Infinity, spokenOf = w => spoken?.get(w) ?? Infinity;
  const cpu = p => !!S.players[p].cpu;
  const people = S.players.map((x, p) => x.cpu ? -1 : p).filter(p => p >= 0);
  // Every phone keeps its own save. The host still commits each move and relays it to the other phones.
  const linked = !!game.link, host = linked && game.link.role === 'host';
  const reactions = linked && !archived;
  let linkMe = linked ? game.link.me : -1;
  const started = game.link?.started === true;
  const onHost = host ? [...new Set([...(game.link.local ?? []), ...S.players.flatMap((p, i) => p.cpu ? [i] : [])])] : [];
  const remote = p => linked && p !== linkMe && !onHost.includes(p);
  const iconOf = p => playerIcon(S, p);
  const kind = game.link?.kind ?? 'bt', wire = linked && !archived ? net(kind) : null;
  let awaitingGuests = host, hostWaiting = false;
  const discovery = !host && kind === 'lan' ? new AbortController() : null;
  let hostingTask;
  let party = null, linkUp = false, linkNote = '', retry = 0, beat = 0, myPhone = '', myWifi = true, roomCode = '';
  let qrPayload = '', qrImage = '', webCodeOverride = '';
  let updateNeeded = null;
  let asked = null, hereList = [], ended = '', frozenLive = null;   // host: a phone waiting to be let in; guest: who is there, why it ended
  let moveNotice = '', joining = false, hostStarting = false;
  let localOpen = true, nativePaused = false, pausedAt = 0;
  // the phones, for the host's decisions (owner, 2026-09-27): away[p] - that phone shows another app (Lexling in the
  // background); goneSince[p] - when it lost the connection. Meanwhile the others play on; the host can skip the move of
  // whoever is on turn, or make a player give up (Options → Players)
  let away = [], goneSince = [], askSeat = -1, visibleDeclined = false, visAsking = false, joinedAs = false;
  let linkHtml = '', linkDraft = null, sentDraft = null;
  let reactionTimer = 0;
  let findable = null;   // Bluetooth host: can other phones' search find this one now (null: not known)
  const handles = [];
  // one person here (against computers, or on their own phone): their rack is always shown
  let solo = linked && (!host || !onHost.some(p => !cpu(p))) ? linkMe : linked ? -1 : people.length === 1 ? people[0] : -1;
  const canUndo = solo >= 0 && S.rules.undo === true && !linked;   // undo: only one person against the computer (owner)
  // everyone's tiles shown (a rule): the people's racks stay in view, so nobody has to hand the device over
  const open = S.rules.open === true && people.length > 1;
  const desk = matchMedia('(pointer: fine)').matches;
  const abc = [...letterSet(lang).letters].sort((a, b) => a.localeCompare(b, lang));

  let shown = solo;           // whose rack is on screen: -1 = nobody's (between people, or a computer's turn)
  let draft = [];             // this turn's tiles: { slot (in the rack), r, c, ch, blank, hint }
  let stashedDraft = null;    // Pass or Exchange is open
  let sel = -1;               // rack slot of the tile selected by a tap, loose or on the board
  let mode = 'play';          // 'play', 'exchange' (picking tiles to swap), 'pass' (asking first) or 'hint' (which one)
  let picks = new Set();      // exchange: the rack tiles picked
  let levels = null;          // the three hints for this turn, { small, big, master } (tiles-moves.js hintLevels)
  let cursor = null;          // computer: the square typing goes to, { r, c, down }
  let blankFor = -1;          // the draft tile whose blank letter is being picked
  // 'hist' (tap the scores) / 'unseen' (the bag) / 'check' (the magnifier) / 'guide' (the "?") - each its own panel, no
  // tabs (owner, 2026-09-25); over the board on a phone, beside it when wide (History until another is opened)
  let panel = null, histOf = null;   // histOf: the player whose History a score chip opened, or null for everyone's
  let msg = null;             // what just happened, for the message line: { html, err }
  let scoreCount = null, cancelScoreFlight = null, moveAnimation = null, hostAnimating = false;
  let flightEndedAt = 0;
  const turnClock = activeTurnClock(remote(S.turn) ? game.remoteTurnMs : game.turnMs);
  let clockScope, clockReady = false, clockWaitAt = null, announcedClock, releasedHostTurn;
  // Owner 2026-12-02: while a move's points still count up, the turn stays with its mover on screen (ring, dots, dock,
  // turn sound); the next player's turn shows when the animation ends.
  const turnPaused = () => !!moveAnimation || hostAnimating;
  const turnOnScreen = () => moveAnimation?.p ?? (hostAnimating ? S.moves.at(-1)?.p ?? S.turn : S.turn);
  const shuffleFlights = [];
  let settling = [];          // draft squares just placed by the player
  let returning = [];         // board tile positions waiting for the rack to repaint
  let incoming = null, incomingReveal = null; // rack-to-board half of a draft swap
  let endStep = false, endStepWaiting = false;  // after the last score lands, show what the tiles left on the racks cost
  let thinking = false, toast = false, handOver = false, wide = false;
  let turnCuePending = !S.log.length, turnStartedAt = null;
  let voteAt = null, seenAt = 0, sentVote = null, lastVote = null, voteMoveAt = 0, voteResult = null;
  let manualOverview = false, placedOnce = false;
  let zoom = { z: 1, x: 0, y: 0 };      // x / y: the board's shift, in fractions of its size (0 or less)
  let press = null, pinch = null, dragEl = null, dropAt = -1, rackGap = -1;
  let dragFrame = 0, dragX, dragY, dragGeometry = null;
  const panPoints = [];
  let dropSquare, dropTile, dropMarker;
  const touches = new Map();
  // Phosphor Smiley Regular (MIT), see app/licenses/Phosphor-LICENSE.txt.
  const reactionFace = '<svg class="app-icon" aria-hidden="true" viewBox="0 0 256 256" fill="currentColor"><path d="M128,24A104,104,0,1,0,232,128,104.11,104.11,0,0,0,128,24Zm0,192a88,88,0,1,1,88-88A88.1,88.1,0,0,1,128,216ZM80,108a12,12,0,1,1,12,12A12,12,0,0,1,80,108Zm96,0a12,12,0,1,1-12-12A12,12,0,0,1,176,108Zm-1.07,48c-10.29,17.79-27.4,28-46.93,28s-36.63-10.2-46.92-28a8,8,0,1,1,13.84-8c7.47,12.91,19.21,20,33.08,20s25.61-7.1,33.07-20a8,8,0,0,1,13.86,8Z"/></svg>';
  const reactionButtons = icons => icons.map(icon =>
    `<button type="button" class="btn btn-ghost" data-reaction="${icon}" aria-label="${t('tiles.reaction.' + icon)}" title="${t('tiles.reaction.' + icon)}"><img src="img/reactions/${icon}.svg" alt=""></button>`).join('');

  root.innerHTML = `<div class="app fit" data-screen="tiles"${!archived && linked ? ` data-linked-game="${esc(id)}"` : ''}>
  ${archived ? topbar({ left: backToResults(), right: gameTitle(game, true) }) : ''}
  <main class="main"><div class="tl-play${S.board === 'big' ? ' big-board' : ''}${S.players.length > boardPlayerLimit('classic') ? ' many-players' : ''}">
    <div class="status"></div>
    <div class="tl-bwrap">
      <div class="tl-board"><div class="tb"></div></div>
      <div id="tl-move-error" class="tl-move-error" role="status" aria-atomic="true" aria-hidden="true"></div>
    </div>
    <div class="tl-messages">${reactions ? `<div class="tl-reaction-pops" aria-live="polite" aria-relevant="additions"
      style="--reaction-seats:${S.players.length}"${game.link.reactions === false ? ' hidden' : ''}>
      ${S.players.map((_, p) => `<span class="tl-reaction-slot" data-reaction-seat="${p}"></span>`).join('')}</div>` : ''}
      <div class="tl-move-area"><div class="tl-moves"${reactions ? '' : ' role="status"'}>${reactions ? `<div class="tl-reaction-lane">
      <div class="tl-reaction-link" role="status"></div>
      <button type="button" class="btn btn-ghost tl-reaction-toggle" aria-label="${t('tiles.reactions')}" title="${t('tiles.reactions')}" aria-expanded="false" aria-controls="tl-reaction-picker" style="--reaction-window:${REACTION_WINDOW}ms" hidden>${reactionFace}</button>
      </div><div class="tl-move-cards" role="status"></div>
      <div id="tl-reaction-picker" class="tl-reaction-picker" role="group" aria-label="${t('tiles.reaction.choose')}" hidden>${reactionButtons(REACTION_ICONS)}</div>` : ''}</div><div class="tl-vote" hidden></div></div></div>
    <div class="tl-rack-area"><div class="tl-rack"></div></div>
    <div class="tl-dock"></div>
    <div class="tl-more"></div>
    <p class="tl-keys" hidden>${t('tiles.keys')}</p>
    <div class="tl-over"></div>
    <div class="tl-motion" aria-hidden="true"></div>
  </div></main>
</div>`;
  const app = root.firstElementChild, main = app.querySelector('main'), play = app.querySelector('.tl-play');
  if (!archived) root.classList.add('tiles-playing');
  const repaint = () => { if (S.over) return; paintStatus(); paintTurn(); paintMore(); };
  const $ = s => play.querySelector(s);
  const status = $('.status'), boardEl = $('.tl-board'), tb = $('.tb'), say = $('.tl-moves'), rackEl = $('.tl-rack'), dock = $('.tl-dock');
  const paintBoardContents = liveBoard(tb);
  const more = $('.tl-more'), keys = $('.tl-keys'), over = $('.tl-over'), voteEl = $('.tl-vote'), moveError = $('#tl-move-error');
  const motion = $('.tl-motion');
  const motionOn = () => motionAllowed(motion);
  const reactionToggle = $('.tl-reaction-toggle'), reactionPicker = $('.tl-reaction-picker'), reactionPops = $('.tl-reaction-pops');
  const reactionSlots = reactionPops ? [...reactionPops.children] : [];
  const reactionExpiry = new Map();
  const reactionLane = $('.tl-reaction-lane'), reactionLink = $('.tl-reaction-link'), moveCards = $('.tl-move-cards') || say;
  const invalidateDrag = () => { dragGeometry = null; };
  const refit = () => { fitAll(root); invalidateDrag(); };

  // The board looks shared by the live and final boards (owner, 2026-11-14).
  const looks = ({ bonus = settings.tilesBonusLook, style = settings.tilesBoardStyle } = {}) =>
    ' bonus-' + bonus + (style === 'muted' ? ' muted' : '')
    + (settings.tiles3d ? ' raised' : '') + (settings.tilesCb ? ' cb' : '')
    + (settings.tilesBonusMarks === 'symbols' ? ' symbols' : '');
  let boardPreview, closeOptions;
  const waitingMove = () => linked && !host && !!party?.pending;
  // A seated guest can lay out and submit a word during a pause or reconnect.
  const myTurn = () => !S.over && !S.vote && !thinking && !turnPaused() && !toast && !handOver && !cpu(S.turn) && shown === S.turn
    && (linked && !host ? party?.seated && !waitingMove() && !ended && !startWaits() : netOk());
  // the others' turns count too: watching them is part of Tiles, so only 3 minutes without a tap stop the clock
  const trackPlayTime = () => playClock(app, game, () => !S.over, 180000);
  // several phones: every seat's phone there - and, on a joining phone, the host within reach
  const netOk = () => !linked || (host ? !!party && !startWaits() : party?.ready && !ended && !startWaits());
  const isOut = p => !!outOf(S)[p];
  // the seats without their phone (players out of the game aside)
  const gone = () => host ? party?.missing() ?? [] : hereList.map((x, p) => x || isOut(p) ? -1 : p).filter(p => p >= 0);
  const startWaits = () => (awaitingGuests || hostWaiting || (!started && !S.log.length)) && gone().length > 0;
  const roomReactions = () => game.link?.reactions !== false;
  const reactionsOpen = () => roomReactions() && app.isConnected && !S.over && !startWaits();
  const reactionsOn = () => reactions && reactionsOpen();
  const pickerOpen = () => reactionPicker && !reactionPicker.hidden;

  function openReactions(open) {
    const label = t(open ? 'tiles.reaction.close' : 'tiles.reactions');
    reactionPicker.hidden = !open;
    reactionToggle.setAttribute('aria-expanded', String(open));
    reactionToggle.setAttribute('aria-label', label);
    reactionToggle.title = label;
    reactionToggle.classList.toggle('btn', !open);
    reactionToggle.classList.toggle('btn-ghost', !open);
    reactionToggle.classList.toggle('close-button', open);
    reactionToggle.innerHTML = open ? CLOSE_ICON : reactionFace;
    play.classList.toggle('reactions-open', open);
  }
  function paintReactionDock() {
    if (!reactionToggle) return;
    const on = reactionsOn();
    const show = on && voteEl.hidden && !play.classList.contains('tl-hidden');
    reactionToggle.hidden = !show;
    reactionPops.hidden = !roomReactions();
    reactionLane.classList.toggle('has-reactions', show);
    reactionToggle.classList.toggle('cooldown', !!reactionTimer);
    reactionToggle.disabled = !!reactionTimer || !netOk() || linkNote.startsWith('net.disconnected.') || (host
      ? !party.here().some((here, p) => here && remote(p)) : !hereList[linkMe]);
    if ((!show || reactionToggle.disabled) && pickerOpen()) openReactions(false);
    if (!on) clearReactionPops();
  }
  function clearReactionPops() {
    for (const [pop, timer] of reactionExpiry) {
      clearTimeout(timer);
      pop.remove();
    }
    reactionExpiry.clear();
  }

  // Keep the seat's place even while it has no reaction. The timer also covers clients with animations disabled.
  function showReaction(icon, p) {
    if (!reactionsOn() || !reactionSlots[p] || !S.players[p]) return;
    const pop = document.createElement('span'), img = document.createElement('img');
    pop.dataset.p = p;
    pop.dataset.icon = icon;
    pop.className = 'tl-reaction-pop pc' + p;
    const colour = playerAppearance(S.players[p]).iconColor;
    if (colour) pop.style.setProperty('--pc', PLAYER_COLOURS[colour]);
    img.src = 'img/reactions/' + icon + '.svg';
    img.alt = t('tiles.reaction.announcement', { name: nameOf(S, p), emoji: t('tiles.reaction.' + icon) });
    pop.append(img);
    const expire = () => {
      clearTimeout(reactionExpiry.get(pop));
      reactionExpiry.delete(pop);
      pop.remove();
    };
    pop.addEventListener('animationend', expire, { once: true });
    reactionSlots[p].replaceChildren(pop);
    reactionExpiry.set(pop, setTimeout(expire, 3000));
  }
  if (reactions) app.addEventListener('click', e => {
    if (reactionToggle.contains(e.target)) {
      if (!reactionToggle.disabled && !press) openReactions(!pickerOpen());
      return;
    }
    if (!pickerOpen()) return;
    const choice = e.target.closest('[data-reaction]');
    openReactions(false);
    if (!choice || !reactionsOn() || reactionToggle.disabled) return;
    if (party?.react(choice.dataset.reaction)) {
      reactionTimer = setTimeout(() => { reactionTimer = 0; paintReactionDock(); }, REACTION_WINDOW);
      paintReactionDock();
    }
    if (!reactionToggle.disabled) reactionToggle.focus();
  });
  // The rack in the order its player arranged it (reorder, shuffle): the saved order, then any tiles new to it.
  const rackOf = p => {
    const left = [...S.racks[p]], out = [];
    for (const x of game.order?.[p] ?? []) { const k = left.indexOf(x); if (k >= 0) out.push(left.splice(k, 1)[0]); }
    return [...out, ...left];
  };
  const setOrder = (p, list) => { game.order = S.racks.map((_, i) => i === p ? list : game.order?.[i] ?? []); };
  const inDraft = i => draft.some(d => d.slot === i);
  const free = (r, c, skip = -1) => r >= 0 && c >= 0 && r < n && c < n && !S.cells[r * n + c] && !draft.some((d, j) => j !== skip && d.r === r && d.c === c);
  const placedOf = () => draft.map(({ r, c, ch, blank }) => ({ r, c, ch, blank }));
  const keyOf = placed => placed.map(x => `${x.r},${x.c},${x.ch}`).sort().join(' ');
  // Each device starts its visible twenty seconds when it first sees this proposal (owner, 2026-11-14).
  function seeVote() {
    const at = S.vote?.at ?? null;
    if (S.vote) { lastVote = S.vote; voteMoveAt = S.moves.length; voteResult = null; }
    if (at === voteAt) return;
    if (at === null && lastVote) {
      voteResult = voteStatus(S, lastVote, voteMoveAt);
      const result = voteResult;
      setTimeout(() => { if (voteResult === result) { voteResult = null; if (app.isConnected) paintVote(); } }, 4000);
      lastVote = null;
    }
    voteAt = at; seenAt = Date.now(); sentVote = null;
    if (frozenLive !== null) frozenLive = null;
  }
  const voteMs = () => Math.max(0, frozenLive ?? ((host && !localOpen ? pausedAt : Date.now()) - seenAt));
  const clockKey = () => `${game.link?.id || ''}:${S.log.length}:${S.turn}`;
  function rememberTurnClock() {
    const theirs = remote(S.turn);
    if (!theirs) game.turnMs = turnClock.elapsed();
    if (host) game.remoteTurnMs = theirs ? turnClock.elapsed() : 0;
  }
  function syncTurnClock() {
    const key = clockKey();
    if (key !== clockScope) { clockScope = key; clockReady = false; clockWaitAt = null; }
    const p = S.turn;
    const available = !S.over && !S.vote && !turnPaused() && !cpu(p) && document.visibilityState === 'visible'
      && (!linked || (localOpen && netOk() && !waitingMove()));
    let running = available && (remote(p) ? !away[p] && !gone().includes(p) : myTurn());
    if (running && host && remote(p) && party?.clockAware?.(p) && !clockReady) {
      const now = performance.now();
      clockWaitAt ??= now;
      running = now - clockWaitAt >= CLOCK_HANDOVER_WAIT_MS;
    } else clockWaitAt = null;
    turnClock.running(running);
    if (running && linked && !host && p === linkMe && announcedClock !== key) {
      announcedClock = key;
      party?.clockReady?.(turnClock.elapsed());
    }
  }
  function acceptClockReady(seat, ms) {
    if (seat !== S.turn || S.over || S.vote || turnPaused() || !netOk() || away[seat]) return;
    syncTurnClock();
    if (clockReady) return;
    // The guest only becomes ready after seeing the handover and completing its own animation.
    // The host can retire its earlier estimate once, at that point.
    clockReady = true;
    const wait = clockWaitAt === null ? 0 : performance.now() - clockWaitAt;
    turnClock.reset(approvedTurnTime(turnClock.elapsed(), ms, wait));
    syncTurnClock();
    paintClock();
  }
  // What runs now (the vote timer during a vote); frozen while the host is lost.
  const runMs = () => frozenLive ?? (S.vote ? voteMs() : turnClock.elapsed());
  // Owner 2026-12-03: the mover's clock stands still during the veto / approval vote.
  const liveMs = () => S.vote || turnPaused() ? 0 : runMs();
  const turnMs = () => (S.used || 0) + liveMs();

  // The move as it stands: { error, bad? } or { words, score }. With challenges the words go down unchecked, so the
  // screen does not tell either - except for a move that uses the last tiles, which is checked at once.
  function judge() {
    if (!draft.length || draft.some(d => !d.ch)) return null;
    const placed = placedOf();
    const out = placed.length === S.racks[S.turn].length && !S.bag.length;
    return checkMove(S, placed, S.rules.check === 'challenge' && !out ? () => true : isWord);
  }
  // A player's elapsed time on their score card and on the result screen.
  const mmss = ms => { const x = Math.floor(ms / 1000), h = Math.floor(x / 3600), m = Math.floor(x / 60) % 60, sec = String(x % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`; };
  // S.clock already includes used; add only the part not yet credited by the action log.
  const timeOf = p => (S.clock?.[p] || 0) + (!S.over && p === S.turn ? liveMs() : 0);
  const lastScoreMove = p => S.moves.findLast(m => m.p === p && m.kind !== 'hint');

  // ── painting ──
  function paintStatus() {
    const np = S.players.length;
    const countOf = p => scoreCount && scoreCount.move.p === p ? scoreCount : null;
    // beside each score what that player's last turn brought (owner, 2026-09-25): +23, or +0 for a pass or exchange
    const last = p => { const m = lastScoreMove(p), count = countOf(p); return m ? `<small class="delta">+${count ? count.now - count.from : m.kind === 'play' ? m.score : 0}</small>` : ''; };
    // A box per player: person/computer icon, name and score; the player to move ringed in the theme. With three players or more
    // the boxes scroll sideways, and the row follows the turn: the player to move slides to the front.
    const chip = p => `<button type="button" class="ps pc${p}${!S.over && turnOnScreen() === p ? ' on' : ''}${isOut(p) ? ' out' : ''}" data-open="hist" data-who="${p}" aria-label="${esc(nameOf(S, p))}: ${S.scores[p]}">
      <span class="ps-head"><span class="pb" aria-hidden="true">${iconOf(p)}</span><span class="nm">${esc(nameOf(S, p))}${linked && p === linkMe ? ` <small class="you">(${t('net.you')})</small>` : ''}</span></span>
      <span class="ps-scoreline"><span class="sc"><span class="total">${countOf(p)?.now ?? S.scores[p]}</span>${last(p)}${
        thinking && turnOnScreen() === p ? `<span class="tl-dots" aria-label="${t('tiles.thinking')}"><i></i><i></i><i></i></span>` : ''}</span>
        ${cpu(p) ? '' : `<span class="tm">${UI_ICONS.time}<span class="tm-value"></span></span>`}</span></button>`;
    const was = status.querySelector('.ps-row')?.scrollLeft ?? 0;
    status.innerHTML = `<div class="ps-row${np > 2 ? ' many' : ''}">${S.players.map((_, p) => chip(p)).join('')}</div>
      <button class="ps-bag" type="button" data-open="unseen" aria-label="${t('tiles.unseen')}"><span class="nm">${t('tiles.bag')}</span><span class="sc">${S.bag.length}</span></button>
      ${open ? othersHtml() : ''}
      <div class="status-actions"><a class="btn btn-ghost tl-exit" href="#/games/tiles">${UI_ICONS.saveExit}<span>${gameExitLabel(linked)}</span></a>${practiceBadge(game)}<button class="btn btn-ghost tl-find" type="button" data-open="check" aria-label="${t('tiles.check')}" title="${t('tiles.check')}">${FIND}</button>${['zoomIn', 'wholeBoard'].map(act => `<button class="btn btn-ghost tl-find" type="button" data-act="${act}" aria-label="${t('tiles.' + act)}" title="${t('tiles.' + act)}">${ICON[act]}</button>`).join('')}${gameOptionsButton()}</div>`;
    paintClock();
    paintZoomTools();
    const row = status.querySelector('.ps-row.many');
    if (row) {
      row.scrollLeft = was;
      if (!turnPaused()) followTurn();
    }
  }
  function followTurn() {
    const row = status.querySelector('.ps-row.many'), cur = row?.querySelector('.ps.on');
    if (cur) row.scrollLeft = cur.offsetLeft - row.firstElementChild.offsetLeft;
  }
  // Everyone's tiles (the rule): the other people's racks, one row each, always in view - never a computer's.
  const othersHtml = () => `<div class="tl-others">${people.filter(p => p !== shown).map(p => `<div class="tl-other pc${p}"><i class="tl-player-icon" aria-hidden="true">${iconOf(p)}</i><span>${esc(nameOf(S, p))}</span><span class="mt-row">${
    rackOf(p).map(x => `<i class="mtl${x === BLANK ? ' bl' : ''}">${x === BLANK ? '' : `${esc(x)}<i class="p">${valueOf(lang, x)}</i>`}</i>`).join('')}</span></div>`).join('')}</div>`;
  // Each person's score card shows their countdown, or elapsed time with no limit.
  function paintClock() {
    syncTurnClock();
    const T = S.rules.time;
    S.players.forEach((x, p) => {
      if (x.cpu) return;
      const el = status.querySelector(`.ps.pc${p} .tm`);
      if (!el) return;
      const left = T ? remainingTime(T.seconds * 1000, T.per === 'game' ? timeOf(p) : p === S.turn ? turnMs() : 0) : null;
      el.querySelector('.tm-value').textContent = T ? clock(Math.ceil(left / 1000) * 1000) : mmss(timeOf(p));
      el.classList.toggle('low', !!T && left < (T.per === 'move' ? 10000 : 60000));
    });
  }

  function paintBoardLook() {
    const cls = `tb n${n}${looks(boardPreview)}${zoom.z > 1 ? ' zoom' : ''}`;
    if (tb.className !== cls) tb.className = cls;
  }

  function paintBoard(res = judge()) {
    const lifted = press?.drag && press.kind === 'tile' ? press.di : -1;
    const shownDraft = lifted < 0 ? draft : draft.filter((_, i) => i !== lifted);
    paintBoardLook();
    const selected = shownDraft.find(d => d.slot === sel);
    paintBoardContents(S, { draft: shownDraft, bad: !!res?.error && res.error !== 'word', badWords: res?.bad ?? [], cursor: myTurn() && mode === 'play' ? cursor : null, hinted: hintedCells(), peek: peekAt, selected: selected ? selected.r * n + selected.c : -1 }, settling, dropMarker);
    if (dropAt >= 0) showDrop(dropAt);
    applyZoom(!!(pinch || press?.drag));
    // kept nodes: only the squares just placed settle (a full rebuild used to clear the others)
    for (const el of tb.querySelectorAll('.t.settling')) if (!settling.includes(+el.dataset.i)) el.classList.remove('settling');
    for (const i of settling) tb.querySelector(`[data-i="${i}"].new`)?.classList.add('settling');
    settling = [];
  }
  // The zoom is one transform on the board grid, set on it directly (owner, 2026-09-26: "zooming lags a bit"): through the
  // --z / --tx / --ty custom properties every square and tile below restyled on each step, as they inherit them. While the
  // board moves it is a layer of its own (will-change), and once it rests it is drawn sharp again at its new size.
  // A hint shows its whole word in the hint look (owner, 2026-09-26: "when a word is from a hint all its letters should be
  // the hint version"): the tiles already on the board that the word runs through, found along the line of the move.
  function hintedCells() {
    const out = new Set();
    if (!draft[0]?.hint) return out;
    const d0 = draft[0], filled = (r, c) => r >= 0 && c >= 0 && r < n && c < n && (!!S.cells[r * n + c] || draft.some(d => d.r === r && d.c === c));
    const across = draft.length > 1 ? draft.every(d => d.r === d0.r)
      : filled(d0.r, d0.c - 1) || filled(d0.r, d0.c + 1) || !(filled(d0.r - 1, d0.c) || filled(d0.r + 1, d0.c));
    const [dr, dc] = across ? [0, 1] : [1, 0];
    let r = d0.r, c = d0.c;
    while (filled(r - dr, c - dc)) { r -= dr; c -= dc; }
    for (; filled(r, c); r += dr, c += dc) if (S.cells[r * n + c]) out.add(r * n + c);
    return out;
  }
  function paintZoomTools() {
    status.querySelector('[data-act="zoomIn"]').disabled = zoom.z >= zoomMax;
    status.querySelector('[data-act="wholeBoard"]').disabled = zoom.z <= 1;
  }
  function applyZoom(instant = false) {
    const tr = `scale(${zoom.z}) translate(${zoom.x * 100}%, ${zoom.y * 100}%)`;
    const transition = instant ? 'none' : '';
    if (tb.style.transition !== transition) tb.style.transition = transition;
    if (tr === shownZoom) return;
    shownZoom = tr;
    tb.style.willChange = 'transform';
    tb.style.transform = tr;
    invalidateDrag();
    if (shownScale !== zoom.z) {
      shownScale = zoom.z;
      paintZoomTools();
      tb.classList.toggle('zoom', zoom.z > 1);
    }
    clearTimeout(settle);
    settle = setTimeout(() => { tb.style.willChange = ''; }, instant ? 150 : 260);
  }
  let shownZoom = '', shownScale = 0, settle = 0;
  tb.style.setProperty('--n', n);
  // A hint or an explicit zoom can frame the whole draft.
  function focusDraft() {
    if (draft.length) placedOnce = true;
    if (manualOverview || !draft.length || (zoom.z === 1 && boardEl.clientWidth / n >= SMALL)) return;
    if (zoom.z === 1) zoom.z = AUTO_ZOOM * zoomScale;
    const rs = draft.map(d => d.r), cs = draft.map(d => d.c);
    const cr = (Math.min(...rs) + Math.max(...rs) + 1) / 2 / n, cc = (Math.min(...cs) + Math.max(...cs) + 1) / 2 / n;
    zoom = { z: zoom.z, x: clampPan(0.5 / zoom.z - cc, zoom.z), y: clampPan(0.5 / zoom.z - cr, zoom.z) };
  }
  function nextSquare(r, c) {
    const prev = draft[draft.length - 2];
    if (!prev) return null;
    const dr = Math.sign(r - prev.r), dc = Math.sign(c - prev.c);
    if ((!dr && !dc) || (dr && dc) || !draft.every(d => dr ? d.c === c : d.r === r)) return null;
    do { r += dr; c += dc; }
    while (r >= 0 && c >= 0 && r < n && c < n && !free(r, c));
    return free(r, c) ? { r, c } : null;
  }
  function follow(r, c, next = null) {
    if (zoom.z === 1) return;
    // Include the frame in the visible area, keeping the placed square in view if both won't fit.
    const reveal = (pan, at, ahead, size, start, end) => {
      if (!size) return pan;
      const low = -start / size / zoom.z, high = (1 + end / size) / zoom.z;
      let first = Math.min(at, ahead) / n, last = (Math.max(at, ahead) + 1) / n;
      if (last - first > high - low) { first = at / n; last = (at + 1) / n; }
      return clampPan(Math.min(high - last, Math.max(low - first, pan)), zoom.z);
    };
    const w = tb.offsetWidth, h = tb.offsetHeight, left = tb.offsetLeft, top = tb.offsetTop;
    zoom.x = reveal(zoom.x, c, next ? next.c : c, w, left, boardEl.clientWidth - left - w);
    zoom.y = reveal(zoom.y, r, next ? next.r : r, h, top, boardEl.clientHeight - top - h);
  }
  const zoomOut = () => { zoom = { z: 1, x: 0, y: 0 }; };

  // Under the board, two move cards (owner, 2026-09-26: "merge the message line with the rating"): yours - what you are
  // placing, a message, or your last move - and the previous mover's card; each its words and points and, with
  // ratings on, how good it was and the best move there was. The columns line up as in History. Below them, the letters
  // just drawn from the bag.
  const meaningWord = w => `<button type="button" class="mw" data-definition="${esc(w)}" title="${esc(t('meaning'))}">${esc(w)}</button>`;
  let closeMeaning;
  function showMeaning(e) {
    const button = e.target.closest('[data-definition]');
    if (!button || closeMeaning) return;
    const { close } = openMeaningDialog(button.dataset.definition, lang, {
      explicit: true,
      getBase: async word => {
        const words = lex ?? await loadWords(lang), found = resolve(words, word);
        return found ? words.words[found.idx] : word;
      },
      onClose: () => { closeMeaning = null; },
    });
    closeMeaning = close;
  }
  app.addEventListener('click', showMeaning);
  // The engine lists the main word first on a seven-tile play. Add the bonus there.
  // (owner, 2026-11-30): "KOSZYKÓW 68 + KO 2" instead of "KOSZYKÓW 18 + KO 2 + 50".
  const cardWords = (words, bingo, showSingleScore = false) => {
    const bonus = bingo ? S.rules.bingo || 0 : 0;
    if (!showSingleScore && words.length === 1 && !bonus) return meaningWord(words[0].w);
    return words.map((x, i) => `${meaningWord(x.w)} <small>${x.score + (i === 0 ? bonus : 0)}</small>`).join(' + ');
  };
  function cardText(cls, html) {
    return `<span class="${cls}"><span class="mc-copy">${html}</span></span>`;
  }
  const hintMark = () => `<span class="hi" title="${t('tiles.rate.hinted')}" aria-label="${t('tiles.rate.hinted')}">${ICON.hint}</span>`;
  const whoCell = p => `<span class="who" title="${esc(nameOf(S, p))}" aria-label="${esc(nameOf(S, p))}">${iconOf(p)}</span>`;
  const thinkingDots = '<span class="tl-dots" aria-hidden="true"><i></i><i></i><i></i></span>';
  const thinkingTime = () => `<span class="tl-thinking-time" role="timer" aria-label="${t('tiles.thinkingTime')}"></span>`;

  // Owner 2026-12-01: update just the elapsed time so the card and dots stay in place.
  const turnElapsed = () => turnStartedAt === null ? 0 : Math.max(0, Date.now() - turnStartedAt);
  function paintThinkingTime() {
    const timer = say.querySelector('.tl-thinking-time');
    if (!timer) return;
    const seconds = Math.floor(turnElapsed() / 1000);
    const text = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
    if (timer.textContent !== text) timer.textContent = text;
  }

  const lastMove = test => S.moves.findLastIndex(m => ['play', 'swap', 'pass', 'timeout', 'vetoed'].includes(m.kind) && test(m.p));
  // Base-word rarity is independent of rating rules, also for computers (owner, 2026-11-14).
  function rarityChip(m) {
    if (!rareOn() || !lex?.count || m.kind !== 'play') return '';
    const rare = moveRarity(m.words ?? [], rankOf, lex.count);
    if (!rare) return '';
    const label = t(rare.pct === null ? 'tiles.rare.very' : rare.pct > 50 ? 'tiles.rare.common' : 'tiles.rare.top', { n: rare.pct });
    const about = t('tiles.rare.of', { w: rare.w });
    return `<small class="rare rare-${rare.pct > 50 ? 'grey' : rare.tier}" title="${esc(about)}" aria-label="${esc(label + ' · ' + about)}">${label}</small>`;
  }
  function moveCard(i, cls) {
    const m = S.moves[i], play = m.kind === 'play', ev = rateOn() && (play || m.kind === 'timeout') && game.evals?.[i];
    const reference = referenceOf(ev), credit = creditOf(m.score, ev), band = play && rateOf(credit, reference);
    // under it: Master's own reason (it weighs the rest of the game - owner 1a), or the best move there was
    const under = m.hinted === 'master' && band && credit < reference ? t('tiles.rate.masterNote')
      : bestOn() && hasBetter(ev, play ? m.score : 0) ? bestWas(ev) : '';
    const multiword = m.words && m.words.length > 1 ? ' multiword' : '';
    const words = play ? cardWords(m.words, m.bingo, true) : m.kind === 'vetoed'
      ? `${cardWords(m.words, false)} · ${t(m.approval ? 'tiles.hist.notApproved' : 'tiles.hist.vetoed')}`
      : t(m.kind === 'swap' ? 'tiles.look.swap' : 'tiles.look.pass');
    const score = play ? `<button type="button" class="pt" data-points="${i}" title="${t('tiles.pointsExplain')}">${m.score}</button>` : '<span class="pt">–</span>';
    return `<div class="mc ${cls} pc${m.p}${multiword}${under ? ' has-best' : ''}"${play ? ` data-move-points="${i}"` : ''}>${whoCell(m.p)}${cardText(play ? 'w' : 'w quiet', (m.hinted ? hintMark() : '') + words)}${score}<span class="rr">${
      band ? `<small class="rate rate-${band}"><span class="bn">${t('tiles.rate.' + band)}</span> <span class="bn rate-dot">·</span> <span>${pctOf(credit, reference)}%</span></small>` : ''}${rarityChip(m)}</span>${under ? cardText('bw', under) : ''}</div>`;
  }
  const endWarning = () => endingNext(S) ? ' ' + t('tiles.endWarning', { n: S.zeros, limit: 2 * S.players.filter((_, p) => !isOut(p)).length }) : '';
  let cardHtml = [], bagHtml, moveCardsDirty = false;
  let fittedWidths = new WeakMap();
  function paintMoveCards(mine, theirs, bag) {
    if (!cardHtml.length) moveCards.innerHTML = '<div class="mcards"></div><p class="mc-bag"></p>';
    const cards = moveCards.firstElementChild;
    cards.classList.toggle('has-rarity', rareOn());
    [mine, theirs].forEach((html, i) => {
      if (cardHtml[i] === html) return;
      const card = cards.children[i];
      if (card) card.outerHTML = html;
      else if (html) cards.insertAdjacentHTML('beforeend', html);
      cardHtml[i] = html;
      moveCardsDirty = true;
    });
    if (bagHtml !== bag) moveCards.lastElementChild.innerHTML = bagHtml = bag;
  }
  function fitMoveCards() {
    moveCardsDirty = false;
    // Unchanged HTML keeps its nodes and their fitted sizes. Either card can change the shared column widths.
    const changed = [];
    for (const copy of moveCards.querySelectorAll('.mc-copy')) {
      const box = copy.parentElement, width = box.clientWidth;
      if (!width || fittedWidths.get(copy) === width) continue;
      changed.push({ copy, box, width });
    }
    for (const { copy, box } of changed) {
      if (box.style.fontSize) box.style.removeProperty('font-size');
      if (copy.classList.contains('clipped')) copy.classList.remove('clipped');
    }
    const measured = changed.map(({ copy, box, width }) => {
      const css = getComputedStyle(box);
      const lineHeight = () => parseFloat(css.lineHeight);
      const fits = () => copy.scrollWidth <= width
        && copy.scrollHeight <= Math.min(box.clientHeight, Math.ceil(2 * lineHeight()));
      return { copy, box, width, css, lineHeight, fits, preferredFits: fits() };
    });
    for (const { copy, box, width, css, lineHeight, fits, preferredFits } of measured) {
      const show = copy.nextElementSibling;
      if (!preferredFits) {
        // Wrap at the preferred size, then use the largest size that fits the reserved row.
        let low = box.classList.contains('bw') ? 10 : 11;
        let high = Math.max(low, Math.floor(parseFloat(css.fontSize)));
        while (low < high) {
          const size = Math.ceil((low + high) / 2);
          box.style.fontSize = size + 'px';
          if (fits()) low = size;
          else high = size - 1;
        }
        box.style.fontSize = low + 'px';
      }
      if (preferredFits || fits()) {
        if (show) show.remove();
      } else {
        const lines = box.clientHeight + 1 >= 2 * lineHeight() ? 2 : 1;
        copy.style.setProperty('--move-lines', lines);
        copy.classList.add('clipped');
        if (!show && !box.matches('[data-move-points] > .w')) {
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'mc-show';
          button.setAttribute('aria-label', t('tiles.fullMove'));
          box.append(button);
        }
      }
      const bottom = copy.classList.contains('clipped') ? copy.getBoundingClientRect().bottom + 1 : Infinity;
      for (const word of copy.querySelectorAll('.mw')) {
        if (bottom < Infinity && word.getBoundingClientRect().bottom > bottom) word.tabIndex = -1;
        else if (word.hasAttribute('tabindex')) word.removeAttribute('tabindex');
      }
      fittedWidths.set(copy, width);
    }
  }
  function paintSay(res = judge(), deferFit = false) {
    sendDraft();
    const me = shown >= 0 ? shown : solo >= 0 ? solo : S.turn;
    const prompt = myTurn() ? t(S.cells.some(Boolean) ? (solo >= 0 ? 'tiles.say.turn' : 'tiles.say.turnOf') : 'tiles.placeCentre', { name: esc(nameOf(S, S.turn)) }) + (!placedOnce && !S.cells.some(Boolean) ? ' ' + t('tiles.firstCue') : '') : '';
    // Validation belongs by the rack; keep the move bar neutral (owner, 2026-11-20).
    const error = myTurn() && mode === 'play' && res?.error ? (res.error === 'word'
      ? t(canApprove(S) ? 'tiles.approval.unknown' : 'tiles.err.unknown', { w: esc(res.bad.join(', ').toUpperCase()) }) : t(ERR[res.error])) : '';
    const errorHtml = error ? `<span aria-hidden="true">✕</span> ${error}` : '';
    if (moveError.innerHTML !== errorHtml) moveError.innerHTML = errorHtml;
    moveError.classList.toggle('visible', !!error);
    moveError.setAttribute('aria-hidden', String(!error));
    let text = '';
    if (mode === 'exchange') text = t('tiles.ex.pick', { n: picks.size }) + (picks.size ? ' · ' + t('tiles.ex.summary', { letters: esc(exchangeLetters(rackOf(shown), picks, t('tiles.blankName'))) }) : '') + endWarning();
    else if (mode === 'pass') text = t('tiles.pass.ask') + endWarning();
    else if (mode === 'hint') text = msg?.html ?? (levels?.big && S.rules.hintCost ? t('tiles.hint.pickCost', Object.fromEntries(['small', 'big', 'master'].map(l => [l, levels[l] ? hintCost(S.rules, l, levels) : '–'])))
      : t('tiles.hint.pick'));
    else if (res?.error) text = prompt;
    else if (!res && msg) text = msg.html;
    else if (!res && myTurn() && sel >= 0 && !inDraft(sel)) text = t('tiles.say.tap');
    const mine = lastMove(p => p === me);
    const latest = S.players.length === 2 ? lastMove(p => p !== me) : lastMove(() => true);
    const theirs = latest >= 0 && S.moves[latest].p !== me ? latest : -1;
    const message = (p, side, html) => `<div class="mc ${side} pc${p}">${whoCell(p)}${cardText('msg', html)}</div>`;
    const card = text ? message(me, 'me', text)
      : res && !res.error ? `<div class="mc me live pc${me}${res.words.length > 1 ? ' multiword' : ''}" data-move-points="draft">${whoCell(me)}${cardText('w', (draft[0].hint ? hintMark() : '') + cardWords(res.words, draft.length === 7, true))}<button type="button" class="pt" data-points="draft" title="${t('tiles.pointsExplain')}">${res.score}</button><span class="rr">${
        draft[0].hint ? `<small class="hlv">${t('tiles.hint.' + draft[0].hint)}${hintPaid ? ' −' + hintPaid : ''}</small>` : ''}</span></div>`
      : mine >= 0 ? moveCard(mine, 'me')
      : message(me, 'me', linked && remote(S.turn) ? t('tiles.say.waiting') : prompt);
    const other = !linked && thinking && !S.over
      ? `<div class="mc them pc${S.turn} mc-thinking">${whoCell(S.turn)}<div class="mc-thinking-status">${cardText('msg', t('tiles.bt.stillThinking', { name: esc(nameOf(S, S.turn)) }))}${thinkingDots}${thinkingTime()}</div></div>`
      : theirs >= 0 ? moveCard(theirs, 'them') : '';
    const html = linked ? linkLine() : '';
    if (reactionLink && linkHtml !== html) reactionLink.innerHTML = html;
    linkHtml = html;
    paintMoveCards(card, other, fresh?.p === me ? t('tiles.drew', { l: `<b>${fresh.letters.map(x => x === BLANK ? '?' : esc(x.toUpperCase())).join(' · ')}</b>` }) : '');
    paintDock(res);
    const reason = dock.querySelector('#tl-play-reason');
    if (reason) moveError.setAttribute('data-play-help', reason.textContent);
    else moveError.removeAttribute('data-play-help');
    if (!deferFit && moveCardsDirty) fitMoveCards();
    paintThinkingTime();
  }

  let closePoints;
  function showPoints(e) {
    const control = e.target.closest('button, a');
    const target = control ?? e.target.closest('[data-move-points]');
    const id = control ? target.dataset.points : target?.dataset.movePoints;
    if (id == null || target.disabled || e.defaultPrevented) return;
    let detail;
    if (id === 'draft') detail = pointsBreakdown(S, placedOf());
    else {
      const i = Number(id), move = S.moves[i];
      detail = movePointsBreakdown(S, i) ?? { words: move.words ?? [], score: move.score };
    }
    const title = t('tiles.pointsExplain');
    if (closePoints) closePoints();
    const { dlg, close } = openDialog(title, pointsHtml(detail), { className: 'tl-points-dialog' });
    dlg.setAttribute('aria-label', title);
    closePoints = () => { if (dlg.open) close(); };
  }
  app.addEventListener('click', showPoints);
  // Online: the mover's activity or the connection, above the move cards (owner, 2026-11-26).
  function linkNotice() {
    const status = linkNote || (!host && (!linkUp ? 'net.hostDisconnected' : party?.paused ? 'net.hostAway' : !party?.ready ? 'net.hostSyncing' : ''));
    const move = waitingMove() ? 'net.waitingForHost' : moveNotice;
    return [status, move].filter(Boolean).map(key => t(key)).join(' · ');
  }
  function linkLine() {
    if (S.over) return '<p class="mc-link"></p>';
    const line = (cls, text, dots, p, timer = false) => `<p class="mc-link ${cls}"><i class="${p === undefined ? 'ld' : 'tl-player-icon pc' + p}" aria-hidden="true">${p === undefined ? '' : iconOf(p)}</i><span>${text}</span>${dots ? thinkingDots : ''}${timer ? thinkingTime() : ''}</p>`;
    const notice = linkNotice();
    if (notice) return line(moveNotice || !netOk() ? 'down' : 'on', notice, !moveNotice);
    if (turnPaused()) return '<p class="mc-link"></p>';
    const missing = gone(), also = missing.filter(p => p !== S.turn);
    const more = also.length ? ' · ' + also.map(p => t('net.noConnection', { name: esc(nameOf(S, p)) })).join(' · ') : '';
    if (isOut(linkMe)) return line('down', t(removedPlayer(S, linkMe) ? 'net.removed' : 'net.youOut') + more);
    const p = S.turn, name = `<strong>${esc(nameOf(S, p))}</strong>`;
    if (cpu(p) && !S.vote && netOk() && turnStartedAt !== null) return line('on', t('tiles.bt.stillThinking', { name }) + more, true, p, true);
    if (!remote(p)) return line(also.length ? 'down' : 'on', t(also.length ? 'net.yourTurn' : 'net.yourMove') + more);
    // whoever is on turn: gone (and for how long - the host knows), in another app, or playing
    if (missing.includes(p)) return line('down', t('net.turnGone', { name }) + (host && goneSince[p] ? ' · ' + mmss(Date.now() - goneSince[p]) : '') + more, true, p);
    if (away[p]) return line('down', t('net.turnApp', { name }) + more, true, p);
    const draft = draftIsCurrent(linkDraft), still = !S.vote && turnElapsed() >= STILL_THINKING_MS;
    const key = draft ? 'placing' : still ? 'stillThinking' : 'moving';
    return line('on', t('tiles.bt.' + key, { name }) + more, true, p, key === 'stillThinking');
  }
  function paintLinkLine() {
    const html = linkLine(), el = say.querySelector('.mc-link');
    if (el && linkHtml !== html) {
      el.outerHTML = linkHtml = html;
      paintThinkingTime();
    }
  }

  // Only the current mover's draft flag travels, when it changes (owner, 2026-11-26).
  const draftIsCurrent = m => m && m.id === game.link.id && m.n === S.log.length;
  function sendDraft() {
    if (!linked || !party || remote(S.turn) || !myTurn() || !netOk()) return;
    const placing = draft.length > 0;
    if (placing === !!(draftIsCurrent(sentDraft) && sentDraft.placing)) return;
    sentDraft = { id: game.link.id, n: S.log.length, placing };
    if (host) linkDraft = placing ? sentDraft : null;
    party.draft(sentDraft);
  }
  function receiveDraft(m, p = S.turn) {
    if (S.over || S.vote || p !== S.turn || !remote(p) || !netOk() || !draftIsCurrent(m) || typeof m.placing !== 'boolean') return false;
    if (m.placing === !!draftIsCurrent(linkDraft)) return false;
    linkDraft = m.placing ? m : null;
    paintLinkLine();
    return true;
  }

  function cancelShuffle() {
    for (const flight of shuffleFlights) flight.cancel();
    shuffleFlights.length = 0;
  }
  function paintRack() {
    if (moveAnimation?.animations.length) return;
    cancelShuffle();
    incomingReveal?.cancel();
    incomingReveal = null;
    motion.querySelectorAll('.tl-rack-flight').forEach(el => el.remove());
    if (shown < 0) { rackEl.innerHTML = '<span class="rt" style="visibility:hidden"></span>'.repeat(7); return; }
    const tiles = rackOf(shown), dragging = press?.drag && press.kind === 'rack';
    const voting = new Set(), left = S.vote?.p === shown ? S.vote.placed.map(x => x.blank ? BLANK : x.ch) : [];
    tiles.forEach((ch, i) => { const k = left.indexOf(ch); if (k >= 0) { voting.add(i); left.splice(k, 1); } });
    const order = dragging && rackGap >= 0 ? rackOrder(tiles, press.slot, rackGap) : tiles.map((_, i) => i);
    const drawn = new Set();
    if (fresh?.p === shown) {
      const want = [...fresh.letters];
      for (let i = tiles.length - 1; i >= 0 && want.length; i--) { const k = want.indexOf(tiles[i]); if (k >= 0) { want.splice(k, 1); drawn.add(i); } }
    }
    rackEl.innerHTML = order.map(i => {
      const x = tiles[i], cls = ['rt'];
      const face = x === BLANK ? '' : `${esc(x)}<i class="p">${valueOf(lang, x)}</i>`;
      if (dragging && press.slot === i) return `<span class="rt gap" data-slot="${i}">${face}</span>`;
      // The slot stays put when its tile goes down (owner, 2026-11-26). Tap its shadow to find the tile.
      if (inDraft(i)) return `<button type="button" class="rt used shadow" data-slot="${i}" data-act="locate" aria-label="${esc(t('tiles.locate', { tile: x === BLANK ? t('tiles.blankName') : x.toUpperCase() }))}">${face}</button>`;
      if (drawn.has(i)) cls.push('fresh');
      if (voting.has(i)) cls.push('used');
      if (sel === i) cls.push('sel');
      if (picks.has(i)) cls.push('pick');
      return `<span class="${cls.join(' ')}" data-slot="${i}">${face}${picks.has(i) ? '<i class="ck">✓</i>' : ''}</span>`;
    }).join('');
  }

  let undoState, undoReady;
  function undoAvailable() {
    if (undoState !== S) { undoReady = !!undo(S, isWord, 0, recordedWords); undoState = S; }
    return undoReady;
  }
  function paintDock(res) {
    if (S.vote || waitingMove()) { dock.innerHTML = ''; return; }
    const off = !myTurn();
    const tool = (act, cls = '') => `<button class="btn btn-ghost tl-tool${cls ? ' ' + cls : ''}" type="button" data-act="${act}">${ICON[act]}<span class="lbl">${
      t(act === 'challenge' ? 'tiles.chal.button' : 'tiles.' + act)}</span></button>`;
    const cancel = `<button class="btn btn-ghost wide" type="button" data-act="cancel">${t(stashedDraft ? 'tiles.backToWord' : 'tiles.cancel')}</button>`;
    if (mode === 'exchange') {
      const ok = picks.size && canExchange(S, picks.size);
      dock.innerHTML = `${cancel}<button class="btn btn-primary play${ok ? '' : ' off'}" type="button" data-act="swap"${ok && !off ? '' : ' disabled'}>${t('tiles.exchangeN', { n: picks.size })} <span class="arrow">→</span></button>`;
    } else if (mode === 'hint') {
      dock.innerHTML = ['small', 'big', 'master'].map(l => { const left = hintsLeft(l);
        return `<button class="btn btn-outline lvl${levels && fadedWhy(l) ? ' off' : ''}" type="button" data-level="${l}"${levels ? '' : ' disabled'}>${t('tiles.hint.' + l)}${Number.isFinite(left) ? ` · ${Math.max(0, left)}` : ''}</button>`; }).join('')
        + cancel;
    } else if (mode === 'pass') {
      dock.innerHTML = `${cancel}<button class="btn btn-primary play" type="button" data-act="passYes"${off ? ' disabled' : ''}>${t('tiles.passConfirm')} <span class="arrow">→</span></button>`;
    } else {
      if (res === undefined) res = judge();
      const ok = !off && res && (!res.error || (res.error === 'word' && canApprove(S)));
      let reason = ok || off || res?.error ? '' : t(S.cells.some(Boolean) ? 'tiles.placeTiles' : 'tiles.placeCentre');
      // Compare rendered text so escaped word errors and the onboarding cue also match.
      const reasonText = document.createElement('span');
      reasonText.innerHTML = reason;
      if (reason && say.querySelector('.mc.me .msg')?.textContent.includes(reasonText.textContent)) reason = '';
      dock.innerHTML = [
        draft.length ? tool('recall') : tool('shuffle', shown < 0 ? 'off' : ''),
        tool('exchange', off || !canExchange(S, 1) ? 'off' : ''),   // stays tappable to say why (design)
        tool('pass', off ? 'off' : ''),
        hintsOn() ? tool('hint', off ? 'off' : '') : '',
        !off && S.pending ? tool('challenge', 'chal') : '',
        canUndo ? `<i class="br" aria-hidden="true"></i><button class="btn btn-ghost tl-tool ur" type="button" data-act="undo" aria-label="${t('tiles.undo')}" title="${t('tiles.undo')}"${undoAvailable() ? '' : ' disabled'}>${ICON.undo}</button><button class="btn btn-ghost tl-tool ur" type="button" data-act="redo" aria-label="${t('tiles.redo')}" title="${t('tiles.redo')}"${redoStack.length && !thinking ? '' : ' disabled'}>${ICON.redo}</button>` : '',
        `<button class="btn btn-primary play${ok ? '' : ' off'}" type="button" data-act="play" ${!off && res?.error ? 'aria-describedby="tl-move-error"' : reason ? 'aria-describedby="tl-play-reason"' : ''}${ok ? '' : ' disabled'}>${t(res?.error === 'word' && canApprove(S) ? 'tiles.approval.ask' : 'tiles.play')}${ok && !res.error ? ` <span class="num">${res.score}</span>` : ''}${reason ? `<small id="tl-play-reason">${reason}</small>` : ''}</button>`,
      ].join('');
    }
  }

  function paintVote() {
    seeVote();
    const v = S.vote || voteResult;
    voteEl.hidden = !v;
    say.hidden = !!v;
    paintReactionDock();
    if (!v) { voteEl.innerHTML = ''; return; }
    const scrollTop = voteEl.scrollTop;
    const done = !S.vote, remaining = Math.max(0, VOTE_MS - voteMs());
    const notice = linked && !host ? linkNotice() : '';
    const buttons = p => `<button class="btn btn-outline" type="button" data-voter="${p}" data-veto="true">${t(v.approval ? 'tiles.approval.allow' : 'tiles.veto.veto')}</button><button class="btn btn-primary" type="button" data-voter="${p}" data-veto="false">${t(v.approval ? 'tiles.approval.reject' : 'tiles.veto.accept')}</button>`;
    const row = p => {
      const voted = p in v.votes, agreed = v.approval ? v.votes[p] : !v.votes[p];
      const disconnected = linked && !done && gone().includes(p);
      const label = disconnected ? t('net.noConnection', { name: nameOf(S, p) }) : voted ? t(v.approval ? agreed ? 'tiles.approval.allow' : 'tiles.approval.reject' : agreed ? 'tiles.veto.accept' : 'tiles.veto.veto') : t('tiles.vote.choosing');
      const canVote = !done && !voted && !remote(p) && sentVote !== v.at;
      const status = `<i class="tl-vote-state ${voted ? agreed ? 'yes' : 'no' : done || disconnected ? '' : 'choosing'}" role="img" aria-label="${esc(label)}" title="${esc(label)}">${voted ? agreed ? '✓' : '✕' : done || disconnected ? '–' : '◌'}</i>`;
      return `<div class="tl-voter pc${p}"><span>${esc(nameOf(S, p))}${disconnected ? `<small class="help"> · ${t('net.noConnectionShort')}</small>` : ''}</span>${canVote ? buttons(p) : status}</div>`;
    };
    voteEl.innerHTML = `<div class="tl-vote-head"><strong>${t(v.approval ? 'tiles.approval.title' : 'tiles.veto.title', { name: esc(nameOf(S, v.p)) })}</strong>${done ? '' : `<span class="num">${t('tiles.sec', { n: Math.ceil(remaining / 1000) })}</span>`}</div>
      ${done ? `<p class="tl-vote-result ${v.result ? 'yes' : 'no'}" role="status">${v.result ? '✓' : '✕'} ${t(v.approval ? v.result ? 'tiles.vote.allowed' : 'tiles.vote.denied' : v.result ? 'tiles.vote.accepted' : 'tiles.vote.vetoed')}</p>` : ''}
      <p class="tl-vote-words">${cardWords(v.words, v.bingo)} <b>· ${v.score}</b></p>
      ${notice ? `<p class="help" role="status">${notice}</p>` : ''}
      ${!done && v.approval && !remote(v.p) ? `<p class="help">${t('tiles.approval.decide', { w: esc(v.approval.join(', ').toUpperCase()) })}</p>` : ''}
      ${done ? '' : `<div class="tl-vote-bar" role="progressbar" aria-label="${esc(t(v.approval ? 'tiles.r.wordsVote' : 'tiles.r.veto'))}" aria-valuemin="0" aria-valuemax="20" aria-valuenow="${Math.ceil(remaining / 1000)}"><i style="width:${remaining / VOTE_MS * 100}%"></i></div>`}
      ${v.voters.map(row).join('')}
      ${!done && linked && v.voters.some(p => gone().includes(p)) ? `<p class="help">${t(v.approval ? 'tiles.approval.disconnected' : 'tiles.veto.disconnected')}</p>` : ''}
      ${done && v.voters.some(p => !(p in v.votes) && (!linked || p === linkMe)) ? `<p class="help">${t('tiles.vote.unneeded')}</p>` : ''}`;
    voteEl.querySelectorAll('button').forEach(b => { b.disabled = linked && !netOk(); });
    voteEl.scrollTop = done ? 0 : scrollTop;
  }

  function castVote(p, veto) {
    if (!S.vote || (linked && (remote(p) || !netOk() || sentVote === S.vote.at))) return;
    const action = { type: 'vote', p, veto, at: S.vote.at, ms: voteMs() };
    if (!voteFits(S, p, action)) return;
    if (linked && !host) { sentVote = S.vote.at; party.propose(S.log.length, action); paintVote(); }
    else act(action, true);
  }
  voteEl.addEventListener('click', e => {
    const b = e.target.closest('[data-voter]');
    if (b && !b.disabled) castVote(+b.dataset.voter, b.dataset.veto === 'true');
  });

  // the panel: history, letters left, check a word - or the guide
  const firstHistoryRows = 18;   // enough to fill the first view before parsing older moves
  function histHtml(filter = histOf, limit = Infinity) {
    const words = m => m.words.map(x => meaningWord(x.w)).join(', ');
    const rated = rateOn(), rare = rareOn(), column = rated || rare;
    const allPlayers = filter === null;
    const { hintsOf, waiting } = moveHints();
    const hintLine = hs => `<small class="hl">${hs.map(h => `<span class="hi" title="${esc(t('tiles.hist.hint', { level: t('tiles.hint.' + h.level) }) + (h.cost ? ` −${h.cost}` : ''))}" aria-label="${t('tiles.rate.hinted')}">${ICON.hint}</span>`).join(' ')}</small>`;
    let no = 0;
    const rows = S.moves.map((m, i) => {
      if (m.kind === 'hint' && !waiting.includes(m)) return '';
      if (m.kind !== 'hint') no++;
      if (!allPlayers && m.p !== filter) return '';
      const quiet = m.kind !== 'play';
      const start = allPlayers && m.kind === 'play' && m.words[0];
      const coord = start && start.r != null && start.c != null ? ` <small class="coord">${String.fromCharCode(65 + start.c)}${start.r + 1}</small>` : '';
      const w = m.kind === 'play' ? words(m) + coord + (m.bingo && S.rules.bingo ? `<small> +${S.rules.bingo}</small>` : '') + (m.hinted && !hintsOf.has(i) ? hintMark() : '')
        : m.kind === 'hint' ? hintMark()
          : ['withdrawn', 'vetoed'].includes(m.kind) ? `${words(m)} · ${historyAction(m)}` : historyAction(m);
      const ev = rated && m.kind === 'play' && game.evals?.[i], reference = referenceOf(ev), credit = creditOf(m.score, ev), r = rateOf(credit, reference);
      const best = r && bestOn() && hasBetter(ev, m.score) ? `<small class="best">${bestWas(ev)}</small>` : '';
      const rating = r ? `<small class="rate rate-${r}">${pctOf(credit, reference)}%</small>` : rated && (m.kind === 'pass' || m.kind === 'swap') ? '–' : '';
      const score = quiet ? `<span class="r">${m.kind === 'hint' && m.cost ? '−' + m.cost : '–'}</span>`
        : `<button type="button" class="r" data-points="${i}" title="${t('tiles.pointsExplain')}">${m.score}</button>`;
      return `<li class="pc${m.p}${quiet ? ' quiet' : ''}"${quiet ? '' : ` data-move-points="${i}"`}><span class="i">${m.kind === 'hint' ? '' : no}</span><span class="w">${w}${best}${hintsOf.has(i) ? hintLine(hintsOf.get(i)) : ''}</span>${score}${
        column ? `<span class="pct">${rating}${rarityChip(m)}</span>` : ''}${
        allPlayers ? `<span class="who">${iconOf(m.p)}${esc(nameOf(S, m.p))}</span>` : ''}</li>`;
    }).filter(Boolean).reverse();
    const head = `<li class="head"><span></span><span>${t('tiles.look.played')}</span><span>${t('tiles.hist.pts')}</span>${column ? `<span>${t(rated && rare ? 'tiles.under.both' : rare ? 'tiles.hist.rarity' : 'tiles.hist.rating')}</span>` : ''}${
      allPlayers ? `<span>${t('tiles.hist.who')}</span>` : ''}</li>`;
    const olderRows = rows.splice(limit);
    const html = rows.length ? `<ol class="tl-hist${column ? ' rated' : ''}${allPlayers ? '' : ' single'}">${head}${rows.join('')}</ol>` : `<p class="help">${t('tiles.hist.empty')}</p>`;
    return { html, olderRows };
  }

  function appendOlderHistory(container, rows) {
    if (!rows.length) return;
    const list = container.querySelector('.tl-hist');
    window.requestAnimationFrame(() => setTimeout(() => {
      if (list.isConnected && !list.closest('[hidden]')) list.insertAdjacentHTML('beforeend', rows.join(''));
    }, 0));
  }
  // Owner 2026-09-26: attach hints to the next move by the same seat. An unused hint gets its own row.
  function moveHints() {
    const hintsOf = new Map(), waiting = new Map();
    S.moves.forEach((m, i) => {
      if (m.kind === 'hint') {
        if (!waiting.has(m.p)) waiting.set(m.p, []);
        waiting.get(m.p).push(m);
      } else if (waiting.has(m.p)) {
        hintsOf.set(i, waiting.get(m.p));
        waiting.delete(m.p);
      }
    });
    return { hintsOf, waiting: [...waiting.values()].flat() };
  }

  // Owner 2026-12-02: the same move row carries the history and its rating.
  function endMoveRows() {
    const { waiting } = moveHints(), rated = rateOn();
    let no = 0;
    const rows = S.moves.map((m, i) => {
      if (m.kind === 'hint' && !waiting.includes(m)) return '';
      const wordList = m.words ?? [], play = m.kind === 'play';
      const action = m.kind === 'hint' ? t('tiles.hist.hint', { level: t('tiles.hint.' + m.level) }) : play ? '' : historyAction(m);
      const points = n => `${n} <small>${t('tiles.hist.pts')}</small>`;
      const label = wordList.length ? wordList.map(w => `<span>${esc(w.w.toUpperCase())}${
        play && wordList.length > 1 && w.score != null ? ` <small>${w.score}</small>` : ''}</span>`).join(' + ')
        : esc(action);
      const score = play ? `<button type="button" data-points="${i}" title="${t('tiles.pointsExplain')}"><b>${points(m.score)}</b></button>`
        : `<b>${m.kind === 'hint' && m.cost ? points(signedPoints(-m.cost)) : '—'}</b>`;
      const line = `<span class="tl-summary-row${play ? '' : ' quiet'}">
        <small>${m.kind === 'hint' ? '' : '#' + ++no}</small><span class="tl-summary-words">${label}</span>
        ${score}${rated ? `<span data-end-rating="${i}">—</span>` : ''}</span>`;
      return `<li data-player="${m.p}"${play ? ` data-move-points="${i}"` : ''}>${line}
        ${endPlayer(S, m.p)}</li>`;
    }).filter(Boolean).reverse();
    return rows.length ? `<ol class="tl-summary-moves${rated ? ' rated' : ''}">${rows.join('')}</ol>` : `<p class="help">${t('tiles.hist.empty')}</p>`;
  }

  function unseenHtml() {
    // as the player on screen sees it; with nobody's rack on screen, every tile not on the board
    const view = shown >= 0 ? shown : solo;
    const u = view >= 0 ? unseen(S, view) : unseen({ ...S, racks: [...S.racks, []] }, S.racks.length);
    const total = Object.values(u).reduce((a, b) => a + b, 0);
    const inGame = new Set(fullBag(lang, S.board));
    return `<p class="help">${t('tiles.unseen.head', { n: total, b: S.bag.length, r: total - S.bag.length })}</p><div class="tl-unseen">${[...abc, BLANK].filter(ch => inGame.has(ch)).map(ch =>
      `<span class="us${u[ch] ? '' : ' none'}${ch === BLANK ? ' blank' : ''}"><b>${ch === BLANK ? '' : ch}</b><em>${u[ch] || 0}</em></span>`).join('')}</div>`;
  }
  function paintMore(deferFit = false, openingHistory = false) {
    const which = panel ?? (wide ? 'hist' : null);
    keys.hidden = !wide;
    // Keep the focused field, including any text the keyboard is still composing.
    if (which === 'check' && more.querySelector('.tl-check')) {
      if (!deferFit) refit();
      return;
    }
    let html = '', history;
    if (which) {
      const title = t({ hist: 'tiles.history', unseen: 'tiles.unseen', check: 'tiles.check' }[which]);
      const player = which === 'hist' && histOf !== null ? esc(nameOf(S, histOf)) : null;
      const label = player === null ? title : `${title} · ${player}`;
      const heading = player === null ? title : `${title} · ${iconOf(histOf)} ${player}`;
      if (which === 'hist') history = histHtml(histOf, openingHistory ? firstHistoryRows : Infinity);
      html = `<div class="tl-panel${which === 'check' ? ' tl-check-panel' : ''}" role="dialog" aria-label="${label}"><div class="tl-panel-head"><span class="eyebrow grow">${heading}</span>
        <button class="close-button tl-x" type="button" data-act="close" aria-label="${t('tiles.close')}">${CLOSE_ICON}</button></div>${history?.html ?? { unseen: unseenHtml, check: checkHtml }[which]()}</div>`;
    }
    more.innerHTML = html;
    const box = more.querySelector('.tl-check');
    if (box) wireCheck(box, lang, dict);
    if (history) appendOlderHistory(more, history.olderRows);
    // The narrow history panel scrolls inside the board area and needs no screen refit.
    if (!deferFit && !openingHistory) refit();
  }

  // over everything: the blank's letters, who starts, the hand-over between people
  let overMarkup = '', paintSeat;
  function paintOver(deferFit = false) {
    let html = '';
    if (endStep) {
      html += `<div class="tl-scrim"></div><div class="tl-hand tl-endstep" role="dialog" aria-modal="true" aria-labelledby="tl-rack-title">
        <h2 id="tl-rack-title">${t('tiles.end.rack')}</h2>${rackSettlement(S)}
        ${S.over.late?.some(Boolean) ? `<p class="help">${t('tiles.endStep.late')}</p>` : ''}
        <button class="btn btn-primary" type="button" data-act="endGo">${t('tiles.endStep.go')} <span class="arrow">→</span></button></div>`;
      over.innerHTML = html;
      overMarkup = html;
      paintSeat = null;
      return;
    }
    if (blankFor >= 0) {
      const cur = draft[blankFor]?.ch;
      html += `<div class="tl-scrim" data-act="pickCancel"></div><div class="tl-pick" role="dialog"><div class="tl-pick-head"><strong>${t('tiles.blank.title')}</strong><span class="acts"><button class="btn btn-ghost" type="button" data-act="pickRemove">${
        t('tiles.blank.remove')}</button><button class="btn btn-ghost" type="button" data-act="pickCancel">${t('tiles.cancel')}</button></span></div><div class="abc">${abc.map(ch => `<button type="button" data-ch="${ch}" class="${ch === cur ? 'on' : ''}">${ch}</button>`).join('')}</div><p class="help">${t('tiles.blank.help')}</p></div>`;
    }
    if (joinedAs) html += `<div class="tl-toast joined" role="status"><span class="eyebrow">${t('net.youAre')}</span><strong>${esc(nameOf(S, linkMe))}</strong></div>`;
    if (toast) {
      const first = S.start.first;
      html += `<div class="tl-toast tl-starter pc${first}" role="status">${playerIcon(S, first)}
        <div><span class="eyebrow">${t('tiles.starter')}</span><strong>${esc(nameOf(S, first))}</strong></div></div>`;
    }
    if (asked) {
      const who = asked.name ? `${esc(asked.name)} (${esc(asked.device || asked.address)})` : esc(asked.device || asked.address);
      if (!asked.seats?.includes(askSeat)) askSeat = asked.seat;
      // always show the next free seat in a small dropdown; only empty seats can be picked (owner, 2026-11-14)
      const pick = `<div class="tl-ask-seat">${setupPicker('net-seat', t('net.seat'))}</div>`;
      html += `<div class="tl-hand tl-wait" role="dialog"><strong>${t('tiles.bt.asks', { who })}</strong><p class="help">${t('net.asksSeat', { name: `<b>${esc(nameOf(S, askSeat))}</b>` })} ${
        t(game.link.seats?.[askSeat]?.address ? 'tiles.bt.asksOther' : 'tiles.bt.asksHelp')}</p><div class="acts"><button class="btn btn-primary" type="button" data-act="netLetIn">${
        t('tiles.bt.letIn')}</button><button class="btn btn-ghost" type="button" data-act="netRefuse">${t('tiles.bt.refuse')}</button></div>${pick}</div>`;
    } else if (waitCard()) {
      const here = party?.here() ?? [];
      const seats = S.players.map((_, p) => p === linkMe || isOut(p) ? '' : `<li class="pc${p}${here[p] ? ' in' : ''}"><i class="tl-player-icon" aria-hidden="true">${iconOf(p)}</i><span>${esc(nameOf(S, p))}</span><small>${
        t(here[p] ? 'net.seat.in' : 'net.seat.wait')}</small></li>`).join('');
      html += `<div class="tl-hand tl-wait" role="dialog"><span class="tl-dots" aria-hidden="true"><i></i><i></i><i></i></span><strong>${t(S.players.length > 2 ? 'net.waiting' : 'tiles.bt.waiting')}</strong>${
        roomCode && (kind === 'web' || kind === 'lan') ? `<p class="tl-phone">${t('net.roomCode', { code: `<b class="tl-code">${esc(roomCode)}</b>` })}</p>`
        : myPhone ? `<p class="tl-phone">${kind === 'bt' || kind === 'near' ? t('tiles.bt.thisPhone', { name: `<b>${esc(myPhone)}</b>` }) : t('net.thisGame', { name: `<b>${esc(lanName())}</b>` })}</p>` : ''}${
        qrImage ? `<button class="qr-invite" type="button" data-act="netQr" aria-label="${t('net.qr.show')}">${qrImage}</button>` : ''}${
        kind === 'bt' && findable !== null ? `<p class="tl-findable ${findable ? 'on' : 'off'}">${t(findable ? 'net.findable' : 'net.notFindable')}</p>` : ''}<ul class="tl-seats">${seats}</ul><p class="help">${
        linkNote ? t(linkNote) : t(kind === 'bt' ? 'tiles.bt.waitingHelp' : kind === 'near' ? 'net.waitingHelpNear' : kind === 'web' ? 'net.waitingHelpWeb' : 'net.waitingHelpLan')}${kind === 'lan' && !myWifi ? ' ' + t('net.hostNoWifi') : ''}</p><div class="acts">${kind === 'bt' && (visibleDeclined || findable === false) ? `<button class="btn btn-primary" type="button" data-act="netVisible">${t('net.visible')}</button>` : ''}${linkNote && linkNote !== 'net.saveConflictHost' ? `<button class="btn btn-primary" type="button" data-act="netRetry">${
        t('tiles.bt.retry')}</button>` : ''}<button class="btn btn-ghost" type="button" data-act="netLeave">${gameExitLabel(linked)}</button></div></div>`;
    } else if (linked && !host && !ended && party?.ready && startWaits() && !joinedAs) {
      const seats = S.players.map((_, p) => p === linkMe || isOut(p) ? '' : `<li class="pc${p}${hereList[p] ? ' in' : ''}"><i class="tl-player-icon" aria-hidden="true">${iconOf(p)}</i><span>${esc(nameOf(S, p))}</span><small>${
        t(hereList[p] ? 'net.seat.in' : 'net.seat.wait')}</small></li>`).join('');
      html += `<div class="tl-hand tl-wait" role="dialog"><span class="tl-dots" aria-hidden="true"><i></i><i></i><i></i></span><strong>${t('net.waiting')}</strong><p class="tl-phone">${
        t('net.youAreIn', { name: `<b>${esc(nameOf(S, linkMe))}</b>` })}</p><ul class="tl-seats">${seats}</ul><p class="help">${t('net.waitStart')}</p><div class="acts"><button class="btn btn-ghost" type="button" data-act="netBack">${
        gameExitLabel(linked)}</button></div></div>`;
    } else if (linked && !host && ended && !S.over) {
      const name = `<b>${esc(nameOf(S, hostSeat()))}</b>`;
      const help = ended === 'version' && updateNeeded
        ? t(updateNeeded.key, updateNeeded.vars) : t('net.ended.' + ended + 'Help', { name });
      html += `<div class="tl-hand tl-wait" role="dialog"><strong>${t('net.ended.' + ended, { name })}</strong><p class="help">${help}</p>${waitingMove() ? `<p class="help">${t('net.moveUnconfirmed')}</p>` : ''}<div class="acts">${
        ended === 'lost' ? `<button class="btn btn-primary" type="button" data-act="netRetry">${t('tiles.bt.retry')}</button>` : ''}${
        kind === 'web' && ['lost', 'wrongHost', 'differentGame', 'refused'].includes(ended)
          ? `<button class="btn btn-outline" type="button" data-act="netRoomCode">${t('net.web.changeCode')}</button>` : ''}<button class="btn btn-ghost" type="button" data-act="netBack">${t('net.back')}</button></div></div>`;
    }
    if (handOver) {
      html += `<div class="tl-hand pc${S.turn}" role="dialog"><i class="tl-player-icon" aria-hidden="true">${iconOf(S.turn)}</i><strong>${t('tiles.hand.title', { name: esc(nameOf(S, S.turn)) })}</strong><p class="help">${
        t('tiles.hand.help')}</p><button class="btn btn-primary" type="button" data-act="show">${t('tiles.hand.show')} <span class="arrow">→</span></button></div>`;
    }
    if (html !== overMarkup || (!asked && over.firstChild)) {
      overMarkup = html;
      over.innerHTML = html;
      paintSeat = asked ? wireSetupPicker(over, 'net-seat', value => {
        const seat = Number(value);
        if (!asked?.seats?.includes(seat)) return;
        askSeat = seat;
        paintOver();
        over.querySelector('#net-seat')?.focus();
      }) : null;
    }
    if (paintSeat) paintSeat(String(askSeat), (asked.seats ?? []).map(p => ({ value: String(p), label: nameOf(S, p) })));
    play.classList.toggle('tl-hidden', handOver || !!asked || waitCard() || (linked && !host && !S.over && (!!ended || (party?.ready && startWaits()))));
    paintReactionDock();
    if (!deferFit) refit();
  }

  const paintTurn = () => {
    const res = judge();
    paintBoard(res);
    paintSay(res, true);
    paintRack();
    paintVote();
    if (moveCardsDirty) fitMoveCards();
    returnFlight();
  };
  const paintAll = () => { seeVote(); paintStatus(); paintTurn(); paintMore(true); paintOver(true); refit(); };

  // Motion uses the rendered geometry after layout. Copies in this layer never take taps away from the game.
  const centerOf = ({ left, top, width, height }) => ({ x: left + width / 2, y: top + height / 2 });
  const offset = (from, to, scale = 1) => `translate(${to.x - from.x}px,${to.y - from.y}px) scale(${scale})`;
  const tileAt = i => tb.querySelector(`[data-i="${i}"]`);
  function pin(el, point, box = motion.getBoundingClientRect()) {
    el.style.left = point.x - box.left + 'px';
    el.style.top = point.y - box.top + 'px';
    motion.append(el);
  }
  function fly(el, frames, duration, delay) {
    const flight = el.animate(frames, { duration, delay, easing: 'ease-out', fill: 'both' });
    flight.onfinish = () => el.remove();
    return flight;
  }
  const scoreCard = p => status.querySelector(`.ps.pc${p}`);
  function writeScore(p, total, gained) {
    const card = scoreCard(p);
    if (!card) return;
    setScoreText(card.querySelector('.total'), total);
    setScoreText(card.querySelector('.delta'), '+' + gained);
  }
  function finishMoveAnimation(advance = false, completed = false) {
    if (!moveAnimation) return;
    const { animations, stopWatching } = moveAnimation;
    moveAnimation = null;
    stopWatching?.();
    for (const animation of animations) animation.cancel();
    cancelScoreFlight?.();
    const count = scoreCount;
    cancelScoreFlight = scoreCount = null;
    if (count) writeScore(count.move.p, count.to, count.move.score);
    if (endStepWaiting) {
      endStepWaiting = false;
      endStep = true;
      paintOver();
    }
    if (!advance || !app.isConnected || S.over) return;
    if (completed && count) flightEndedAt = Date.now();
    next();
    if (host) party?.announce();
  }
  function scoreFlight(move, before, waitForTiles, finish) {
    const p = move.p, from = before.scores[p];
    if (!scoreCard(p)) { finish(false); return; }
    scoreCount = { move, from, now: from, to: S.scores[p] };
    paintStatus();
    const card = scoreCard(p), row = card.parentElement;
    writeScore(p, from, 0);
    // Keep the mover in view until the count-up ends, then follow the turn again.
    if (row.classList.contains('many')) {
      const box = row.getBoundingClientRect(), target = card.querySelector('.total').getBoundingClientRect();
      row.scrollLeft = target.left < box.left || target.right > box.right
        ? card.offsetLeft - row.firstElementChild.offsetLeft : row.scrollLeft;
    }
    cancelScoreFlight = animateScoreFlight(motion, boardEl, tb, n, pointsBreakdown(before, move.placed), waitForTiles,
      () => scoreCard(p).querySelector('.total'), gained => {
        if (scoreCount.now === from + gained) return;
        scoreCount.now = from + gained;
        writeScore(p, scoreCount.now, gained);
      }, finish, motionOn, { schedule: scheduleCues });
  }
  function rackCopy(tile, box, origin) {
    const copy = tile.cloneNode(true);
    copy.className = 'rt tl-rack-flight';
    copy.removeAttribute('data-slot');
    copy.querySelector('.ck')?.remove();
    copy.style.setProperty('--rs', box.width + 'px');
    pin(copy, { x: box.left, y: box.top }, origin);
    return copy;
  }
  function queueReturn(tiles) {
    if (!tiles.length || !motionOn() || !motion.offsetWidth) return;
    for (const d of tiles) {
      const tile = tileAt(d.r * n + d.c);
      if (tile) returning.push({ slot: d.slot, box: tile.getBoundingClientRect() });
    }
  }
  function returnFlight() {
    if (!returning.length && !incoming) return;
    const board = boardEl.getBoundingClientRect(), origin = motion.getBoundingClientRect();
    const flights = [];
    for (const { slot, box } of returning) {
      const tile = rackEl.querySelector(`.rt[data-slot="${slot}"]`);
      if (!tile || inDraft(slot)) continue;
      const end = tile.getBoundingClientRect();
      if (end.width) flights.push({ tile, box, end });
    }
    returning = [];
    const duration = 230, start = performance.now();
    function revealAfterFlight(tile, flight, from = 0) {
      const reveal = tile.animate([{ opacity: from }, { opacity: 1 }], { duration: 1, delay: duration, fill: 'backwards' });
      // The copy and its destination share the document timeline, starting with this update.
      flight.startTime = reveal.startTime = start;
      return reveal;
    }
    for (const { tile, box, end } of flights) {
      const from = centerOf(box);
      const visible = box.right > board.left && box.left < board.right && box.bottom > board.top && box.top < board.bottom;
      from.x = Math.max(board.left, Math.min(board.right, from.x));
      from.y = Math.max(board.top, Math.min(board.bottom, from.y));
      // Owner 2026-12-01: expose the vacated square immediately. The copy fades in as it moves away.
      const flight = fly(rackCopy(tile, end, origin), [
        { transform: offset(centerOf(end), from, box.width / end.width), opacity: 0 },
        ...(visible ? [{ opacity: 1, offset: .12 }] : []),
        { transform: 'none', opacity: 1 },
      ], duration, 0);
      // Owner 2026-12-02: the dimmed tile stays in its rack slot until the copy lands on it.
      revealAfterFlight(tile, flight, .35);
    }
    if (incoming) {
      const { tile, box, square } = incoming;
      incoming = null;
      const target = tileAt(square), end = target?.getBoundingClientRect();
      if (!end?.width) return;
      const flight = fly(rackCopy(tile, box, origin), [
        { transform: 'none' },
        { transform: offset(centerOf(box), centerOf(end), end.width / box.width) },
      ], duration, 0);
      incomingReveal = revealAfterFlight(target, flight);
    }
  }
  function rackFlight(p, returned) {
    const bag = status.querySelector('.ps-bag'), end = centerOf(bag.getBoundingClientRect());
    const delay = returned.length ? 310 + (returned.length - 1) * 32 : 35;
    const animations = returned.map(({ tile, box }, k) => fly(rackCopy(tile, box), [
      { transform: 'none', opacity: 1 },
      { transform: 'translateY(-12px) scale(1.06)', opacity: 1, offset: .25 },
      { transform: offset(centerOf(box), end, .35), opacity: 0 },
    ], 310, k * 32));
    if (returned.length) animations.push(bag.animate([{ transform: 'none' }, { transform: 'scale(.92)' }, { transform: 'none' }], { duration: 240, delay: delay - 110 }));
    if (shown !== p) return animations;
    rackEl.querySelectorAll('.rt.fresh').forEach((tile, k) => {
      const box = tile.getBoundingClientRect(), wait = delay + k * 72;
      animations.push(fly(rackCopy(tile, box), [
        { transform: offset(centerOf(box), end, .36), opacity: 0 },
        { opacity: 1, offset: .16 },
        { transform: 'none', opacity: 1 },
      ], 345, wait));
      animations.push(tile.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 1, delay: wait + 345, fill: 'backwards' }));
    });
    return animations;
  }

  function animateMove(played, before, own, returned, refill) {
    const flight = moveAnimation, { animations } = flight;
    if (played && !own) animations.push(...landTiles(tb, played.placed, n));
    if (refill) animations.push(...rackFlight(flight.p, returned));
    let scoreDone = !played, tilesDone = !animations.length;
    const finish = (completed = false) => {
      if (moveAnimation === flight) finishMoveAnimation(true, completed);
    };
    const preference = matchMedia('(prefers-reduced-motion: reduce)');
    const skip = () => {
      if (document.visibilityState === 'hidden' || preference.matches) finish();
    };
    document.addEventListener('visibilitychange', skip);
    preference.addEventListener?.('change', skip);
    flight.stopWatching = () => {
      document.removeEventListener('visibilitychange', skip);
      preference.removeEventListener?.('change', skip);
      motion.querySelectorAll('.tl-rack-flight').forEach(tile => tile.remove());
    };
    if (!tilesDone) Promise.allSettled(animations.map(animation => animation.finished)).then(() => {
      tilesDone = true;
      if (scoreDone) finish(true);
    });
    if (played) scoreFlight(played, before, !own, completed => {
      if (!completed) { finish(); return; }
      scoreDone = true;
      if (tilesDone) finish(true);
    });
    else if (tilesDone) finish();
  }

  // ── turns ──
  function resetTurn(keepHints = false) {
    draft = []; sel = -1; mode = 'play'; picks = new Set(); levels = null; cursor = null; blankFor = -1;
    stashedDraft = null;
    if (!keepHints) turnHints = [];
    zoomOut();
  }
  // Every action goes through here: into the engine (apply), the save, what the message line says, the next turn.
  function act(action, fromLink = false, candidates, replaying = false) {
    syncTurnClock();
    const deadline = S.rules.time;
    if (!fromLink && myTurn() && deadline?.per === 'move' && turnMs() >= deadline.seconds * 1000
        && ['place', 'pass', 'exchange', 'challenge', 'hint'].includes(action.type)) action = { type: 'timeout' };
    if (linked && !host && !fromLink) {
      const move = guestAction({ ...action, ms: action.type === 'hint' ? 0 : liveMs() });
      if (!move || !party?.move(S.log.length, move)) return false;
      moveNotice = '';
      paintAll();
      return true;
    }
    const p = S.turn, before = S, rackBefore = [...S.racks[p]];
    const animate = !replaying && document.visibilityState !== 'hidden' && motionOn() && motion.offsetWidth;
    if (!cpu(p)) redoStack = [];   // a new move: nothing to redo any more
    if (!cpu(p) && !fromLink && !['vote', 'voteEnd'].includes(action.type)) action = { ...action, ms: liveMs() };
    let after;
    try { after = apply(before, action, isWord); } catch (e) { msg = { html: esc(e.message), err: true }; paintSay(); return false; }
    const added = after.moves.slice(before.moves.length), played = added.findLast(m => m.kind === 'play'), vetoed = added.findLast(m => m.kind === 'vetoed');
    const own = !cpu(p) && !remote(p);
    const guestHint = linked && !host && own && action.type === 'hint';
    const returned = animate && own && shown === p && action.type === 'exchange'
      ? [...rackEl.querySelectorAll('.rt.pick')].map(tile => ({ tile, box: tile.getBoundingClientRect() })) : [];
    // Passes and exchanges carry no rating (owner, 2026-11-26). A vote may append a resignation before the accepted move.
    const rated = before.rules.rating !== false && ['play', 'timeout'].includes(added.at(-1)?.kind);
    const evaluation = rated ? evaluateMoves(before, candidates?.() ?? findMoves(before, dict), familiar) : null;
    game.evals = (game.evals ?? []).slice(0, before.moves.length);
    if (added.length) game.evals[after.moves.length - 1] = evaluation;
    finishMoveAnimation();
    flightEndedAt = 0;
    S = after;
    if (S.turn !== before.turn) turnStartedAt = null;
    if (guestHint) {
      countHint(p, action.level);
      if (draft[0]?.hint === action.level) turnHints.push({ level: action.level, key: keyOf(placedOf()) });
    }
    const keepClock = S.turn === p && !before.vote && !S.vote
      && ((action.type === 'hint' && (guestHint || !action.ms)) || (action.type === 'resign' && action.p !== p));
    if (keepClock) clockScope = clockKey();
    else turnClock.reset();
    game.state = S;
    seeVote();
    // the statistics, as it is played (owner, 2026-09-28): a move of this device's own player makes the game count; the
    // rest keeps its record up to date. Best moves shown to that player mark the game as helped.
    if (!cpu(p) && !remote(p) && (played || (!before.vote && ['exchange', 'pass'].includes(action.type)))) {
      if (played && rateOn() && bestOn()) game.bsOn = true;
      recordMove(game, statsNow());
    } else noteMove(game, statsNow());
    if (own && (played || action.type === 'exchange')) drew(p, rackBefore, played ? played.placed.map(x => x.blank ? BLANK : x.ch) : action.tiles);
    if (!keepClock && remote(S.turn)) game.turnMs = 0;
    rememberTurnClock();
    const keepDraft = linked && !host && own && S.turn === p && !S.vote && !S.over
      && (guestHint || (action.type === 'resign' && action.p !== p));
    if (!keepDraft) resetTurn(!!S.vote || (!!before.vote && S.turn === p));
    // a challenge's outcome, or a turn lost to the clock, stays on the line while the next player moves
    const approvalMove = vetoed?.approval ? vetoed : played?.approved ? played : null;
    const said = approvalMove ? { html: t(played ? 'tiles.approval.allowed' : 'tiles.approval.denied', { name: esc(nameOf(S, approvalMove.p)), w: (approvalMove.approved || approvalMove.approval).map(w => esc(w.toUpperCase())).join(', ') }), err: !!vetoed } : vetoed ? { html: t('tiles.say.vetoed', { w: vetoed.words.map(x => esc(x.w.toUpperCase())).join(', '), name: esc(nameOf(S, vetoed.p)) }), err: true }
      : report(played ? { type: 'place' } : action, p, evaluation);
    msg = msg?.keep && said && action.type !== 'challenge' ? { ...said, html: `${msg.html} ${said.html}` } : said;
    if (vetoed || approvalMove) {
      const notice = msg;
      setTimeout(() => { if (msg === notice) { msg = null; if (app.isConnected) paintSay(); } }, 4500);
    }
    countAchievements();
    const refill = own && (played || action.type === 'exchange') && (returned.length || fresh?.p === p);
    if (animate && (played || (action.type === 'exchange' && refill))) {
      moveAnimation = { p, animations: [] };
      turnStartedAt = null;
    }
    if (host) party?.flush(S.log, { turnAnimation: turnAnimationState() });
    // A settled move either announces the local turn or acknowledges the other mover (owner, 2026-11-26).
    const cue = replaying ? null : tilesMoveCue(before, S, solo);
    if (S.over) finish(cue, replaying);
    else {
      if (cue === 'turn') turnCuePending = true;
      else if (cue) playCue(cue);
      putSave(game);
      if (vetoed && !linked && !open && solo < 0) shown = -1;
      next(replaying);
    }
    if (moveAnimation) animateMove(played, before, own, returned, refill);
    return true;
  }
  function report(action, p, ev) {
    if (S.vote) return null;
    const name = esc(nameOf(S, p)), m = S.moves.at(-1);
    // help used (the end's card): the best move there was, shown to this person under their move (not for Master's, which
    // shows its own reason there)
    const played = action.type === 'place' ? m.score : 0;
    if (!cpu(p) && !remote(p) && ['place', 'timeout'].includes(action.type) && rateOn() && bestOn() && hasBetter(ev, played)
      && !(action.type === 'place' && m.hinted === 'master' && creditOf(played, ev) < referenceOf(ev))) count('best', p);
    if (action.type === 'timeout') return { html: t('tiles.say.timeout'), keep: true };
    if (action.type === 'challenge') {
      if (!m.ok) return { html: p === solo ? t('tiles.chal.okYou') : t('tiles.chal.ok', { name }) };
      const w = esc(S.moves.at(-2).bad.map(w => w.toUpperCase()).join(', '));
      return { html: cpu(p) ? t('tiles.chal.cpu', { name, w }) : t('tiles.chal.gone', { w }), err: true, keep: true };
    }
    return null;
  }
  // the game's statistics record: its numbers for this device's player(s), and the help it had - undo on, the best
  // move shown (those keep a game out of points and records; moves made with a hint keep out by themselves)
  const statsNow = () => ({ ...tilesProgress(game, linked ? linkMe : -1), u: canUndo, bs: !!game.bsOn });
  // ratings shown: the game allows them (New game) and the player's setting has them on
  const rateOn = () => S.rules.rating !== false && settings.tilesRate !== false && (settings.tilesUnder ?? 'rating') !== 'rarity';
  const rareOn = () => ['rarity', 'both'].includes(settings.tilesUnder ?? 'rating');
  const bestOn = () => settings.tilesRate === true && S.rules.rating !== 'score';
  const bestWas = ev => t('tiles.rate.bestWas', { w: `<b>${esc((ev.rarer?.word ?? ev.word).toUpperCase())}</b>`, n: topScoreOf(ev) });
  // Whose turn now: a computer thinks; between people the device changes hands first, the rack hidden.
  function next(replaying = false) {
    if (S.over) return;
    // On one shared device the mover's rack stays private while others vote (owner, 2026-11-14).
    if (S.vote) { thinking = false; handOver = false; if (linked) shown = solo; else if (!open) shown = -1; paintAll(); return; }
    if (turnPaused()) { thinking = false; handOver = false; paintAll(); return; }
    const p = S.turn;
    if (netOk()) turnStartedAt ??= Date.now() - turnMs();
    if (!replaying && turnCuePending && netOk()) {
      turnCuePending = false;
      if (!remote(p) && !cpu(p)) playCue('turn');
    }
    if (remote(p)) { shown = solo; thinking = true; paintAll(); return; }   // their move comes over the link
    if (cpu(p)) {
      const startThinking = !thinking && netOk();
      shown = solo; thinking = netOk(); paintAll();
      if (startThinking) think();
      return;
    }
    thinking = false;
    if (solo < 0 && !open && shown !== p) { handOver = true; shown = -1; } else shown = p;
    paintAll();
  }
  // The computer's turn: three dots on its side for ~900 ms (longer if it needs it), then its tiles land.
  function think() {
    const at = S, p = S.turn, started = Date.now();
    const current = () => app.isConnected && S.log === at.log && S.turn === p && !S.over;
    setTimeout(() => {
      if (!current()) return;
      let action = null, moves;
      const candidates = () => moves ??= findMoves(at, dict);
      try { action = computerMove(S, dict, S.players[p].cpu, rankOf, Math.random, spokenOf, candidates); } catch { /* it passes */ }
      const search = moves ? { botSearch: { p, count: moves.length } } : {};
      const took = Date.now() - started;
      // Thinking starts after the animation. Both delays run from that point.
      const wait = Math.max(0, THINK_MS - took, flightEndedAt + AFTER_FLIGHT_MS - Date.now());
      setTimeout(() => {
        if (!current()) return;
        thinking = false;
        if (!act({ ...(action ?? { type: 'pass' }), ...search, ms: took }, false, candidates)) {
          act({ type: 'pass', ...search, ms: took }, false, candidates);
        }
      }, wait);
    }, 60);
  }
  let finished = false;
  function finish(moveCue = null, quiet = false) {
    if (finished) return;   // once: the end and the statistics
    finished = true;
    thinking = false;
    paintReactionDock();

    game.status = 'over';
    const result = recordTilesEnd(game, linked ? linkMe : -1, { u: canUndo, bs: !!game.bsOn });   // two phones: each counts its own player
    if (result.finished) recordTilesBoardSize(game, result.boardSize);
    countAchievements(true);
    if (!quiet) {
      const winner = S.over.winner;
      const outcome = winner < 0 ? null : (solo >= 0 ? winner === solo : !cpu(winner)) ? 'win' : 'loss';
      if (moveCue && outcome) playCue(moveCue, outcome);
      else if (outcome || moveCue) playCue(outcome ?? moveCue);
    }
    // The end as it happened (owner, 2026-09-28: "the computer's last move is done in an instant and you are teleported
    // to the results"): that move lands on the board, then a card - the bag empty, or only passes - with the tiles left
    // on each rack and what they cost, then Continue → the results. Giving up goes straight there.
    if (['out', 'passes'].includes(S.over.reason)) {
      paintAll();
      setTimeout(() => {
        if (!app.isConnected) return;
        if (moveAnimation) endStepWaiting = true;
        else { endStep = true; paintOver(); }
      }, 1400);
      return;
    }
    paintEnd();
  }
  // Give up ends the game for everyone (tiles.js): the person to move gives up - or, on a computer's turn, the
  // one person playing (the first of several).
  function giveUp() {
    if (S.over || (linked && !host && (!netOk() || waitingMove()))) return;   // a joining phone gives up through the host
    thinking = false;
    const p = !cpu(S.turn) && !remote(S.turn) ? S.turn : linked ? linkMe : solo >= 0 ? solo : people[0] ?? S.turn;
    act({ type: 'resign', p });
  }

  // ── the tools ──
  const quiet = (keepZoom = false) => { draft = []; sel = -1; cursor = null; blankFor = -1; if (!keepZoom) zoomOut(); };
  // Pass and Exchange set the word and its view aside until the player decides (owner, 2026-11-26).
  function setAside(nextMode) {
    stashedDraft = draft.length ? { draft, sel, cursor, blankFor, zoom: { ...zoom }, manualOverview } : null;
    quiet();
    mode = nextMode;
    picks = new Set();
    paintTurn();
    paintOver();
  }
  const TOOLS = {
    shuffle() {
      if (S.vote || shown < 0 || draft.length || press) return;
      const animate = motionAllowed(rackEl);
      // Read the current positions before paintRack cancels the last shuffle (owner, 2026-12-01).
      const positions = animate ? [...rackEl.children].map(tile => tile.getBoundingClientRect()) : [];
      const list = rackOf(shown).map((letter, slot) => ({ letter, slot }));
      for (let i = list.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [list[i], list[j]] = [list[j], list[i]];
      }
      setOrder(shown, list.map(tile => tile.letter));
      sel = -1;
      paintRack();
      if (!animate) return;
      const tiles = [...rackEl.children];
      const destinations = tiles.map(tile => tile.getBoundingClientRect());
      tiles.forEach((tile, i) => {
        const from = positions[list[i].slot], to = destinations[i];
        const x = from.left - to.left, y = from.top - to.top;
        if (!x && !y) return;
        shuffleFlights.push(tile.animate([
          { transform: `translate(${x}px, ${y}px)` },
          { transform: 'none' },
        ], { duration: 230, easing: 'ease-out' }));
      });
    },
    recall() {
      queueReturn(draft);
      quiet(true);
      paintTurn();
      if (over.firstElementChild) paintOver();
    },
    locate(el) {
      if (returnSelectedDraft()) paintTurn();
      else locateTile(+el.dataset.slot);
    },
    options() { openOptions(); },
    netLeave() { confirmLeaveLinkedGame(() => replaceRoute('#/games/tiles')); },
    netLetIn() { if (asked) party.letIn(asked.conn, askSeat); },
    netVisible() { visibleDeclined = false; paintOver(); askVisible(false); },
    netQr() {
      showQrFullscreen(qrPayload, kind === 'web' && roomCode ? t('net.shareText', { code: roomCode, kind: t('net.kind.web') }) : '');
    },
    netRefuse() { if (asked) party.refuse(asked.conn); },
    netRoomCode() {
      if (kind !== 'web' || host) return;
      const { dlg, close } = openDialog(t('net.web.changeCode'), `<form class="qr-entry">
        <label class="eyebrow" for="tiles-new-room-code">${t('net.web.code')}</label>
        <input class="input" id="tiles-new-room-code" inputmode="numeric" maxlength="6" autocomplete="off" placeholder="012345">
        <p class="help" role="status"></p><button class="btn btn-primary" type="submit">${t('net.web.join')}</button></form>`);
      dlg.querySelector('form').addEventListener('submit', event => {
        event.preventDefault();
        const code = cleanCode(dlg.querySelector('input').value);
        if (!isOnlineCode(code)) {
          dlg.querySelector('[role=status]').textContent = t('net.web.badCode');
          return;
        }
        webCodeOverride = code;
        close();
        TOOLS.netRetry();
      });
    },
    netRetry() {
      linkNote = '';
      if (host) { paintAll(); return hosting(); }
      ended = '';
        paintAll();
      connect();
    },
    netBack() { confirmLeaveLinkedGame(() => replaceRoute('#/games/tiles')); },
    endGo() { endStep = false; paintEnd(true); },
    // Redo: the move an undo took back, returned - until a new move is made
    redo() {
      const back = !thinking && redoStack.pop();
      if (!back) return;
      S = back.state;
      turnStartedAt = null;
      turnClock.reset();
      flightEndedAt = 0;
      if (game.dictionary) game.dictionary.logLength = back.dictionaryLength;
      game.state = S;
      game.evals = back.evals;
      game.turnMs = 0;
      resetTurn();
      msg = { html: t('tiles.say.redone') };
      fresh = null;
      putSave(game);
      next();
    },
    exchange() {
      if (!myTurn()) return;
      if (!canExchange(S, 1)) {
        msg = { html: S.bag.length ? t('tiles.ex.off', { n: S.bag.length }) : t('tiles.ex.offAny'), err: true };
        return paintSay();
      }
      setAside('exchange');
    },
    pass() { if (myTurn()) setAside('pass'); },
    // Hint (owner, 2026-09-25): three levels - Small, Big, Master (tiles-moves.js hintLevels) - picked on the tool row;
    // the move goes straight onto the board as dashed tiles, in its place, with its points: Play plays it, Recall takes
    // it back. A level that would show the same move as a smaller one is faded, and says so when tapped.
    hint() {
      if (!myTurn() || !hintsOn()) return;
      quiet();
      msg = { html: t('tiles.hint.wait') };
      mode = 'hint';
      levels = null;
      paintTurn();
      const at = S;
      setTimeout(() => {         // let "…" show first: Master takes a moment
        if (!app.isConnected || S !== at || mode !== 'hint') return;
        levels = hintLevels(S, dict, rankOf);
        msg = levels.big ? null : { html: t('tiles.say.noMove') };
        if (!levels.big) mode = 'play';
        paintTurn();
      }, 30);
    },
    challenge() { if (myTurn() && S.pending) { quiet(); act({ type: 'challenge' }); } },
    play() {
      const res = judge();
      // a hint's move, or the same move put down by hand after its tiles went back to the rack
      const hint = draft[0]?.hint ?? turnHints.find(h => h.key === keyOf(placedOf()))?.level;
      if (myTurn() && res && (!res.error || (res.error === 'word' && canApprove(S)))) act({ type: 'place', placed: placedOf(), ...(hint ? { hint } : {}) });
    },
    cancel() {
      if (stashedDraft) {
        ({ draft, sel, cursor, blankFor, zoom, manualOverview } = stashedDraft);
        stashedDraft = null;
      }
      mode = 'play'; picks = new Set(); levels = null; msg = null;
      paintTurn();
      paintOver();
    },
    swap() {
      if (!myTurn() || !picks.size || !canExchange(S, picks.size)) return;
      const tiles = rackOf(shown);
      act({ type: 'exchange', tiles: [...picks].map(i => tiles[i]) });
    },
    passYes() { if (myTurn()) act({ type: 'pass' }); },
    // Undo (the game's rules, one person against the computer): back to the person's last turn, the computer's
    // replies off too, the bag shuffled again (tiles.js undo). Also while the computer thinks.
    undo() {
      const back = canUndo && !S.over && undo(S, isWord, undefined, recordedWords);
      if (!back) return;
      finishMoveAnimation();
      redoStack.push({ state: S, evals: game.evals, dictionaryLength: game.dictionary?.logLength });
      if (game.dictionary) game.dictionary.logLength = Math.min(game.dictionary.logLength, back.log.length);
      S = keepSavedMove(back);
      turnStartedAt = null;
      turnClock.reset();
      flightEndedAt = 0;
      game.state = S;
      game.evals = (game.evals ?? []).slice(0, S.moves.length);
      game.turnMs = 0;
      count('undo', solo);
      thinking = false;
      motion.textContent = '';
      resetTurn();
      msg = { html: t('tiles.say.undone') };
      fresh = null;
      putSave(game);
      next();
    },
    guide() { if (!S.over) openRules('tiles', topics(S.rules)); },
    close() { panel = null; histOf = null; paintMore(); },
    show() { handOver = false; shown = S.turn; paintAll(); },
    pickCancel() {
      if (draft[blankFor] && !draft[blankFor].ch) draft.splice(blankFor, 1);   // a blank with no letter goes back
      blankFor = -1;
      paintOver();
      paintTurn();
    },
    // the blank alone back to the rack from its letter picker (owner, 2026-09-26)
    pickRemove() {
      if (draft[blankFor]) draft.splice(blankFor, 1);
      blankFor = -1;
      paintOver();
      paintTurn();
    },
  };
  // why a hint level is faded - it would show the same move as a smaller one, or (Small) there is no common-word move
  // how many hints of a level the player to move has left: Infinity with no limit (rules.hintMax - New game)
  const hintsLeft = level => { const max = S.rules.hintMax?.[level]; return max == null ? Infinity : max - (game.hintsBy?.[S.turn]?.[level] ?? 0); };
  const hintsOn = () => S.rules.hints !== false && ['small', 'big', 'master'].some(l => S.rules.hintMax?.[l] !== 0);
  function fadedWhy(level) {
    const name = t('tiles.hint.' + level);
    if (S.rules.hintMax?.[level] === 0) return t('tiles.hint.offLevel', { level: name });
    if (hintsLeft(level) <= 0) return t('tiles.hint.noneLeft', { level: name });
    const { small, big, master } = levels, same = (a, b) => t('tiles.hint.same', { a: t('tiles.hint.' + a), b: t('tiles.hint.' + b) });
    // "the same as a smaller one" only counts when that one can still be taken (not off, not used up)
    const usable = l => S.rules.hintMax?.[l] !== 0 && hintsLeft(l) > 0 && levels[l];
    if (level === 'small') return small ? null : t('tiles.hint.noSmall');
    if (level === 'big') return usable('small') && sameMove(big, small) ? same('big', 'small') : null;
    return usable('big') && sameMove(master, big) ? same('master', 'big') : usable('small') && sameMove(master, small) ? same('master', 'small') : null;
  }
  function pickHint(level) {
    if (!myTurn() || mode !== 'hint' || !levels) return;
    const why = fadedWhy(level);
    if (why) { msg = { html: why }; return paintSay(); }
    const tiles = rackOf(shown), used = new Set();
    draft = levels[level].placed.map(x => {
      const slot = tiles.findIndex((y, i) => !used.has(i) && y === (x.blank ? BLANK : x.ch));
      used.add(slot);
      return { slot, r: x.r, c: x.c, ch: x.ch, blank: x.blank, hint: level };
    });
    mode = 'play'; msg = null; sel = -1; cursor = null;
    hintPaid = hintCost(S.rules, level, levels);
    const action = { type: 'hint', level, cost: hintPaid };
    levels = null;
    if (linked && !host) { follow(); act(action); return; }
    turnHints.push({ level, key: keyOf(placedOf()) });
    finishMoveAnimation();
    S = apply(S, action, isWord);   // one hint, whichever level; its cost off the score
    countHint(S.turn, level);
    game.state = S;
    putSave(game);
    party?.flush(S.log);
    focusDraft();
    paintStatus();   // the score, when the hint cost points
    paintTurn();
  }
  function countHint(player, level) {
    game.hintsBy = S.players.map((_, p) => ({ small: 0, big: 0, master: 0, ...game.hintsBy?.[p] }));
    game.hintsBy[player][level]++;
  }
  let hintPaid = 0, turnHints = [], ratedInStats = false;
  // The letters a person just drew from the bag: outlined on their rack for 5 s, or until a rack tile is touched (owner,
  // 2026-09-26). The rack after the move less what stayed of the rack before it.
  let fresh = null, freshTimer = 0, redoStack = [];
  function drew(p, before, gone) {
    const kept = [...before];
    for (const x of gone) { const k = kept.indexOf(x); if (k >= 0) kept.splice(k, 1); }
    const letters = [...S.racks[p]];
    for (const x of kept) { const k = letters.indexOf(x); if (k >= 0) letters.splice(k, 1); }
    fresh = letters.length ? { p, letters } : null;
    clearTimeout(freshTimer);
    if (fresh) freshTimer = setTimeout(() => { fresh = null; if (app.isConnected && !S.over) { paintRack(); paintSay(); } }, 5000);
  }
  // help used, per player, for the end's card: how often the best move was shown to them, how often they undid a move
  const count = (what, p) => { if (p < 0) return; game.aids ??= {}; (game.aids[what] ??= [])[p] = (game.aids[what][p] || 0) + 1; };   // the moves the hints showed this turn
  // Settled local plays only. The optional frequency list can arrive after the move.
  function countAchievements(atEnd = false) {
    if (!counts(game)) return;
    const mine = linked ? [linkMe] : people, before = game.achDone, rareBefore = game.achRareDone ?? before;
    const end = S.pending ? S.pending.before?.moves?.length ?? S.moves.length - 1 : S.moves.length;
    for (let i = lex ? Math.min(before, rareBefore) : before; i < end; i++) {
      const m = S.moves[i];
      if (m.kind !== 'play' || m.hinted || m.approved || cpu(m.p) || !mine.includes(m.p)) continue;
      const rarePct = lex && i >= rareBefore ? listedPct(m.words ?? [], rankOf, lex.count) : null;
      if (i < before) {
        if (rarePct !== null && rarePct <= 1) grant('tiles.rare1', game);
        continue;
      }
      bump('tiles.words', 1, game);
      bump('tiles.letters', m.placed.length, game);
      recordAchievementBest('tiles.bestMove', m.score, game);
      for (const id of playChallenges(m, { rarePct, state: S })) grant(id, game);
    }
    game.achDone = Math.max(before, end);
    game.achRareDone = lex ? Math.max(rareBefore, end) : rareBefore;
    if (atEnd) for (const id of gameChallenges(S, mine)) grant(id, game);
    if (!S.over && (game.achDone !== before || game.achRareDone !== rareBefore)) putSave(game);
  }
  function pickLetter(ch) {
    if (blankFor < 0 || !draft[blankFor]) return;
    draft[blankFor].ch = ch;
    blankFor = -1;
    paintOver();
    paintTurn();
  }

  // ── placing: tap, drag, type ──
  function placeAt(slot, r, c, typed = '', dragged = false) {
    if (!myTurn() || mode !== 'play' || !free(r, c)) return;
    if (draft[0]?.hint) draft = [];     // the hint's word makes way for the player's own
    const x = rackOf(shown)[slot];
    // Owner 2026-12-02: a tapped or typed tile flies from the rack onto its square - taking it back, in reverse.
    // A dragged tile is already under the finger and just settles.
    const tile = !dragged && motionOn() && motion.offsetWidth ? rackEl.querySelector(`.rt[data-slot="${slot}"]`) : null;
    const box = tile?.getBoundingClientRect();
    if (box?.width) incoming = { tile, box, square: r * n + c };
    draft.push({ slot, r, c, ch: x === BLANK ? typed : x, blank: x === BLANK });
    placedOnce = true;
    settling = incoming ? [] : [r * n + c];
    sel = -1; msg = null;
    playCue('tile');
    follow(r, c, typed ? cursor : nextSquare(r, c));
    if (x === BLANK && !typed) openPicker(draft.length - 1);
    if (!press) paintTurn();  // Pointer release paints after clearing the drag state.
  }
  // The blank's letters. A phone also sends the tap that opened them as a click, a moment later - onto the
  // picker's backdrop (= Cancel) or a letter, right under the finger - so clicks there are ignored at first.
  let pickOpened = 0;
  function openPicker(di) { blankFor = di; pickOpened = Date.now(); paintOver(); }
  app.addEventListener('click', e => {
    if (Date.now() - pickOpened < 600 && e.target.closest('.tl-scrim, .tl-pick')) { e.stopPropagation(); e.preventDefault(); }
  }, true);
  function locateTile(slot) {
    const d = draft.find(d => d.slot === slot);
    if (!d) return;
    tb.querySelector(`[data-i="${d.r * n + d.c}"]`)?.animate([
      { backgroundColor: 'color-mix(in srgb, var(--tl-tile) 55%, var(--accent))', offset: 0.15 },
    ], { duration: 1000, easing: 'ease-out' });
  }
  function rackOrder(tiles, slot, gap) {
    const order = tiles.map((_, i) => i);
    order.splice(slot, 1);
    order.splice(gap, 0, slot);
    return order;
  }
  function reorder(slot, gap) {
    const tiles = rackOf(shown);
    const order = rackOrder(tiles, slot, gap);
    for (const tile of draft) tile.slot = order.indexOf(tile.slot);
    setOrder(shown, order.map(i => tiles[i]));
    sel = -1;
    putSave(game);
  }

  // the square under a point on the screen, through the zoom - or null off the board
  // measured on the grid as it is drawn (zoomed, panned, and a little lower with raised tiles), inside the board's frame
  // the grid as laid out (inside the board's frame, before any zoom)
  const gridBox = (b = boardEl.getBoundingClientRect()) => ({ left: b.left + tb.offsetLeft, top: b.top + tb.offsetTop, width: tb.offsetWidth, height: tb.offsetHeight });
  function squareAt(x, y, box = boardEl.getBoundingClientRect(), grid = null) {
    if (x < box.left || y < box.top || x >= box.right || y >= box.bottom) return null;
    const g = grid || tb.getBoundingClientRect(), r = Math.floor((y - g.top) / g.height * n), c = Math.floor((x - g.left) / g.width * n);
    return r >= 0 && c >= 0 && r < n && c < n ? { r, c } : null;
  }
  const overRack = (x, y, b) => x >= b.left - 8 && x <= b.right + 8 && y >= b.top - 20 && y <= b.bottom + 20;
  function gapAt(x, centres) {
    let best = 0, d = Infinity;
    for (let k = 0; k < centres.length; k++) {
      const dx = Math.abs(centres[k] - x);
      if (dx < d) { d = dx; best = k; }
    }
    return best;
  }
  function measureDrag() {
    const board = boardEl.getBoundingClientRect(), { left, top, width, height } = tb.getBoundingClientRect();
    const centres = [];
    if (press.kind === 'rack') for (const el of rackEl.children) {
      const b = el.getBoundingClientRect();
      centres.push(b.left + b.width / 2);
    }
    return { board, grid: { left, top, width, height }, play: play.getBoundingClientRect(), rack: rackEl.getBoundingClientRect(), centres,
      base: zoom.z > 1 ? gridBox(board) : null };
  }

  function showDrop(i) {
    if (dropSquare) dropSquare.classList.remove('drop');
    if (dropTile) dropTile.classList.remove('drop');
    dropSquare = i < 0 ? null : tb.querySelector(`.q[data-square="${i}"]`);
    dropTile = i < 0 ? null : tb.querySelector(`.t.new[data-i="${i}"],.t.voting[data-i="${i}"]`);
    if (dropTile) dropTile.classList.add('drop');
    if (dropSquare) dropSquare.classList.add('drop');
    if (i >= 0 && !dropSquare) {
      if (!dropMarker) {
        dropMarker = document.createElement('span');
        dropMarker.className = 'q drop tl-drop';
        dropMarker.setAttribute('aria-hidden', 'true');
      }
      dropMarker.style.gridRow = `${Math.floor(i / n) + 1} / span 1`;
      dropMarker.style.gridColumn = `${i % n + 1} / span 1`;
      if (dropMarker.parentNode !== tb) tb.append(dropMarker);
      dropMarker.hidden = false;
    } else if (dropMarker) dropMarker.hidden = true;
  }

  function startDrag() {
    const tiles = rackOf(shown), x = press.kind === 'rack' ? tiles[press.slot] : draft[press.di].blank ? BLANK : draft[press.di].ch;
    const ch = press.kind === 'tile' ? draft[press.di].ch : x === BLANK ? '' : x;
    dragEl = document.createElement('span');
    dragEl.className = 'tl-drag';
    dragEl.classList.toggle('shadow', press.shadow);
    dragEl.innerHTML = `${esc(ch)}<i>${x === BLANK ? '' : valueOf(lang, x)}</i>`;
    play.append(dragEl);
  }
  function moveDrag(x, y) {
    const g = dragGeometry || (dragGeometry = measureDrag()), pb = g.play, b = g.base;
    // Keep each edge-pan step while drawing the board only once per frame.
    if (b && !press.shadow) {
      let px = zoom.x, py = zoom.y;
      for (let k = 0; k < panPoints.length; k += 2) {
        const fx = (panPoints[k] - b.left) / b.width, fy = (panPoints[k + 1] - b.top) / b.height;
        if (fx < 0 || fx > 1 || fy < 0 || fy > 1) continue;
        px = clampPan(px + (fx < 0.08 ? 0.02 : fx > 0.92 ? -0.02 : 0), zoom.z);
        py = clampPan(py + (fy < 0.08 ? 0.02 : fy > 0.92 ? -0.02 : 0), zoom.z);
      }
      if (px !== zoom.x || py !== zoom.y) {
        g.grid.left += g.grid.width * (px - zoom.x);
        g.grid.top += g.grid.height * (py - zoom.y);
        zoom = { z: zoom.z, x: px, y: py };
        applyZoom(true);
        dragGeometry = g;
      }
    }
    panPoints.length = 0;
    dragEl.style.transform = `translate3d(${x - pb.left}px, ${y - pb.top}px, 0) translate(-50%, -125%) rotate(-4deg)`;
    const sq = !press.shadow && myTurn() ? squareAt(x, y, g.board, g.grid) : null;
    const drop = sq && (free(sq.r, sq.c, press.kind === 'tile' ? press.di : -1) || swapTarget(press, sq) >= 0) ? sq.r * n + sq.c : -1;
    if (drop !== dropAt) { dropAt = drop; showDrop(drop); }
    const gap = press.kind === 'rack' && overRack(x, y, g.rack) ? gapAt(x, g.centres) : -1;
    if (gap !== rackGap) { rackGap = gap; paintRack(); }
  }
  function dragStep() {
    dragFrame = 0;
    if (press.kind === 'tile' && !draft[press.di]) { press = null; stopDrag(); return; }
    if (!press.drag) {
      press.drag = true;
      const selected = sel >= 0, rack = press.kind === 'rack';
      sel = -1;
      if (rack && !press.shadow && draft[0]?.hint) {
        draft = [];
        paintTurn();
      } else {
        const res = selected || press.hadFresh ? judge() : undefined;
        if (rack) applyZoom(true);
        else paintBoard(res);
        if (res !== undefined) paintSay(res, true);
        if (rack || selected) paintRack();
        if (moveCardsDirty) fitMoveCards();
      }
      dragGeometry = measureDrag();
      startDrag();
    }
    moveDrag(dragX, dragY);
  }
  function stopDrag() {
    if (dragFrame) cancelAnimationFrame(dragFrame);
    dragFrame = 0;
    panPoints.length = 0;
    invalidateDrag();
    if (dragEl) dragEl.remove();
    dragEl = null;
    if (dropAt >= 0) showDrop(-1);
    dropAt = rackGap = -1;
  }
  function returnSelectedDraft() {
    const i = draft.findIndex(d => d.slot === sel);
    if (i < 0 || !myTurn() || mode !== 'play') return false;
    queueReturn([draft[i]]);
    draft.splice(i, 1);
    sel = -1;
    return true;
  }
  function tap(p, heldMs) {
    if (p.kind === 'rack') {
      if (waitingMove()) return;
      if (mode === 'exchange') { if (picks.has(p.slot)) picks.delete(p.slot); else picks.add(p.slot); return; }
      if (mode === 'play' && !returnSelectedDraft()) { sel = sel === p.slot ? -1 : p.slot; cursor = null; }
      return;
    }
    if (p.kind === 'tile') {
      const d = draft[p.di];
      if (!myTurn() || mode !== 'play' || !d || d.hint) return;
      if (sel >= 0 && !inDraft(sel)) return swapRackTile(p.di, sel);
      cursor = null;
      if (d.blank && heldMs >= 500) { sel = -1; return openPicker(p.di); }
      // owner 2026-12-01: tapping a tile put down this turn takes it back to the rack - it never just selects it
      // (0.78.0 had turned this tap into "select for a swap"; board-to-board swaps stay on drag)
      sel = -1;
      queueReturn([d]);
      draft.splice(p.di, 1);
      return;
    }
    returnSelectedDraft();
    const sq = p.cell;
    if (sq && S.cells[sq.r * n + sq.c]) return peek(sq.r * n + sq.c);
    if (!sq || !myTurn() || mode !== 'play' || !free(sq.r, sq.c)) return;
    if (sel >= 0) return placeAt(sel, sq.r, sq.c);
    // a computer: click a square to type there, again to turn across ↔ down
    if (desk) cursor = cursor && cursor.r === sq.r && cursor.c === sq.c ? { ...cursor, down: !cursor.down } : { r: sq.r, c: sq.c, down: cursor?.down ?? false };
  }
  // A tile tapped on the board fades and shows the square under it - a bonus or a plain one (owner, 2026-09-26:
  // "click a letter to see if there is a bonus under it"). Any time, whoever's turn it is; back on a second tap, or by
  // itself after 3 s (owner 2026-12-06; was 5 s).
  let peekAt = -1, peekTimer = 0;
  function peek(i) {
    peekAt = peekAt === i ? -1 : i;
    clearTimeout(peekTimer);
    if (peekAt >= 0) peekTimer = setTimeout(() => { peekAt = -1; if (app.isConnected && !S.over) paintBoard(); }, 3000);
    paintBoard();
  }
  // Only the player's own draft can trade squares; hints and settled tiles stay put.
  function swapTarget(p, sq) {
    if (!sq || !myTurn() || mode !== 'play' || S.cells[sq.r * n + sq.c]) return -1;
    if (p.kind !== 'rack' && (p.kind !== 'tile' || !draft[p.di] || draft[p.di].hint)) return -1;
    return draft.findIndex((d, i) => i !== (p.kind === 'tile' ? p.di : -1) && !d.hint && d.r === sq.r && d.c === sq.c);
  }
  function swapDraft(from, to) {
    const { r, c } = draft[from], other = draft[to];
    draft[from] = { ...draft[from], r: other.r, c: other.c };
    draft[to] = { ...other, r, c };
    settling = [other.r * n + other.c, r * n + c];
    playCue('tile');
    follow(other.r, other.c);
  }
  function swapRackTile(di, slot, dragged = false) {
    const d = draft[di], x = rackOf(shown)[slot];
    queueReturn([d]);
    if (motionOn() && motion.offsetWidth) {
      const tile = rackEl.querySelector(`.rt[data-slot="${slot}"]`);
      const box = ((dragged && dragEl) || tile)?.getBoundingClientRect();
      if (tile && box?.width) incoming = { tile, box, square: d.r * n + d.c };
    }
    const placed = { slot, r: d.r, c: d.c, ch: x === BLANK ? '' : x, blank: x === BLANK };
    if (dragged) {
      draft.splice(di, 1);
      di = draft.push(placed) - 1;
    } else draft[di] = placed;
    sel = -1; cursor = null; msg = null;
    playCue('tile');
    follow(d.r, d.c, dragged ? nextSquare(d.r, d.c) : null);
    if (x === BLANK) openPicker(di);
  }
  function drop(p, x, y) {
    if (waitingMove() || (p.kind === 'tile' && !draft[p.di])) return;
    const g = dragGeometry || measureDrag();
    const sq = p.shadow ? null : squareAt(x, y, g.board, g.grid);
    const target = swapTarget(p, sq);
    if (p.kind === 'rack') {
      if (target >= 0) return swapRackTile(target, p.slot, true);
      if (sq && myTurn() && mode === 'play' && free(sq.r, sq.c)) return placeAt(p.slot, sq.r, sq.c, '', true);
      if (overRack(x, y, g.rack)) reorder(p.slot, gapAt(x, g.centres));
      return;
    }
    if (target >= 0) swapDraft(p.di, target);
    else if (sq && free(sq.r, sq.c, p.di)) {
      if (draft[p.di].r !== sq.r || draft[p.di].c !== sq.c) {
        settling = [sq.r * n + sq.c];
        playCue('tile');
      }
      draft[p.di] = { ...draft[p.di], r: sq.r, c: sq.c };
      follow(sq.r, sq.c);
    } else if (overRack(x, y, g.rack)) draft.splice(p.di, 1);
  }

  play.addEventListener('pointerdown', e => {
    const onBoard = !!e.target.closest('.tl-board');
    if (pickerOpen()) return;
    if (toast) { endToast(); return; }
    if (panel && !wide && !e.target.closest('.tl-panel, [data-open]')) { panel = null; paintMore(); return; }   // a tap outside closes it
    const rt = e.target.closest('.rt[data-slot]');
    const shadow = !!rt?.classList.contains('shadow');
    if (e.target.closest('button, a, input, .tl-panel, .tl-pick, .tl-hand, .tl-scrim') && !shadow) return;
    if (onBoard && e.pointerType === 'touch') {
      touches.set(e.pointerId, [e.clientX, e.clientY]);
      if (touches.size === 2) { startPinch(); return; }
    }
    if (!e.isPrimary || (!onBoard && !rt) || (rt && waitingMove()) || (rt?.classList.contains('used') && !shadow)) return;
    const cell = onBoard ? squareAt(e.clientX, e.clientY) : null;
    const di = cell ? draft.findIndex(d => d.r === cell.r && d.c === cell.c) : -1;
    press = { id: e.pointerId, x: e.clientX, y: e.clientY, at: e.timeStamp, drag: false, cell, di, slot: rt ? +rt.dataset.slot : -1, pan: { ...zoom }, shadow, hadFresh: !!(rt && !shadow && fresh),
      kind: rt ? 'rack' : di >= 0 && myTurn() && !draft[di].hint ? 'tile' : 'board' };
    if (press.hadFresh) { fresh = null; clearTimeout(freshTimer); }
    if (shadow) return;    // The button keeps its native click until the gesture becomes a drag.
    try { play.setPointerCapture(e.pointerId); } catch { /* not a real pointer (tests) */ }
    e.preventDefault();
  });
  play.addEventListener('pointermove', e => {
    if (touches.has(e.pointerId)) touches.set(e.pointerId, [e.clientX, e.clientY]);
    if (pinch) return movePinch();
    if (!press || e.pointerId !== press.id) return;
    const dx = e.clientX - press.x, dy = e.clientY - press.y;
    if (!press.drag && !dragFrame && Math.hypot(dx, dy) < 8) return;
    if (press.kind === 'board') {
      // one finger pans a zoomed board
      if (zoom.z === 1) return;
      press.drag = true;
      const b = gridBox();
      zoom = { ...zoom, x: clampPan(press.pan.x + dx / b.width / zoom.z, zoom.z), y: clampPan(press.pan.y + dy / b.height / zoom.z, zoom.z) };
      return applyZoom(true);
    }
    if (mode !== 'play') return;
    if (press.shadow && !press.drag && !dragFrame) {
      try { play.setPointerCapture(e.pointerId); } catch { /* not a real pointer (tests) */ }
    }
    dragX = e.clientX;
    dragY = e.clientY;
    if (zoom.z > 1) panPoints.push(dragX, dragY);
    if (!dragFrame) dragFrame = requestAnimationFrame(dragStep);
  }, { passive: true });
  const release = (e, cancelled) => {
    touches.delete(e.pointerId);
    if (pinch) { if (touches.size < 2) { pinch = null; applyZoom(); } return; }
    if (!press || e.pointerId !== press.id) return;
    const p = press;
    if (p.shadow && !p.drag && !dragFrame) { press = null; return; }
    if (!cancelled) {
      if (dragFrame) { cancelAnimationFrame(dragFrame); dragStep(); }
      if (!press) return;
      if (!p.drag) tap(p, e.timeStamp - p.at);
      else if (p.kind !== 'board') drop(p, e.clientX, e.clientY);
    }
    press = null;
    stopDrag();
    paintTurn();
  };
  play.addEventListener('pointerup', e => release(e, false));
  play.addEventListener('pointercancel', e => release(e, true));

  // Pinch about the point between the fingers.
  function startPinch() {
    const [a, b] = [...touches.values()];
    const lifted = !!dragEl;
    press = null;
    stopDrag();
    pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], ...zoom };
    if (lifted) paintTurn();
  }
  let pinchFrame = 0;
  const movePinch = () => { pinchFrame ||= requestAnimationFrame(() => { pinchFrame = 0; pinchStep(); }); };
  function pinchStep() {
    if (!pinch || touches.size < 2) return;
    const [a, b] = [...touches.values()], box = gridBox();
    const z = Math.min(zoomMax, Math.max(1, pinch.z * Math.hypot(a[0] - b[0], a[1] - b[1]) / pinch.d));
    const u = (pinch.m[0] - box.left) / box.width / pinch.z - pinch.x, v = (pinch.m[1] - box.top) / box.height / pinch.z - pinch.y;
    const mx = ((a[0] + b[0]) / 2 - box.left) / box.width, my = ((a[1] + b[1]) / 2 - box.top) / box.height;
    manualOverview = z === 1;
    zoom = z === 1 ? { z: 1, x: 0, y: 0 } : { z, x: clampPan(mx / z - u, z), y: clampPan(my / z - v, z) };
    applyZoom(true);
  }

  app.addEventListener('click', e => {
    if (e.target.closest('.tl-rack-area') && !e.target.closest('.rt, button') && returnSelectedDraft()) paintTurn();
    const el = e.target.closest('[data-act], [data-open], [data-ch], [data-level]');
    if (!el || (S.over && el.dataset.act !== 'endGo')) return;   // (the end's card still leads on to the results)
    if (el.dataset.open) {
      const who = el.dataset.who === undefined ? null : +el.dataset.who;   // a score chip: that player's History only
      panel = !wide && panel === el.dataset.open && histOf === who ? null : el.dataset.open;
      histOf = who;
      paintMore(false, !wide && panel === 'hist');
      if (panel === 'check') {
        const input = more.querySelector('.tl-check input'), rect = input.getBoundingClientRect();
        const view = window.visualViewport, top = view ? view.offsetTop : 0;
        input.focus({ preventScroll: !wide && rect.top >= top && rect.bottom <= top + (view ? view.height : window.innerHeight) });
      }
      return;
    }
    if (el.dataset.ch) return pickLetter(el.dataset.ch);
    if (el.dataset.level) return pickHint(el.dataset.level);
    if (el.disabled) return;
    if (el.dataset.act === 'wholeBoard') { zoomOut(); manualOverview = true; applyZoom(); return; }
    if (el.dataset.act === 'zoomIn') { manualOverview = false; zoom.z = Math.min(zoomMax, zoom.z + .5); zoom.x = zoom.y = clampPan((1 / zoom.z - 1) / 2, zoom.z); focusDraft(); applyZoom(); return; }
    TOOLS[el.dataset.act]?.(el);
  });
  // A button pressed with the pointer does not take the focus: Enter would press it again instead of playing.
  app.addEventListener('pointerdown', e => { if (e.target.closest('.tl-dock button, .status button')) e.preventDefault(); });

  // A computer keyboard: click a square, then type from the rack; the cursor skips tiles already down.
  // ← → across, ↑ ↓ down, Backspace takes the last tile back, Enter plays, Esc recalls (then leaves, main.js).
  function onKey(e) {
    if (!app.isConnected || e.defaultPrevented || S.over) return;
    if (e.target.closest?.('input, textarea, .setup-picker-field, .setup-picker-list')) return;
    if ((e.key === 'Enter' || e.key === ' ') && e.target.closest?.('button, a')) return;
    if (e.metaKey || ((e.ctrlKey || e.altKey) && !e.getModifierState?.('AltGraph'))) return;
    if (toast) endToast();
    const ch = e.key.length === 1 ? e.key.toLowerCase() : '';
    if (blankFor >= 0) {
      if (letterSet(lang).values[ch]) { e.preventDefault(); pickLetter(ch); } else if (e.key === 'Escape') { e.preventDefault(); TOOLS.pickCancel(); }
      else if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); TOOLS.pickRemove(); }
      return;
    }
    if (e.key === 'Escape') {
      if (pickerOpen()) { e.preventDefault(); openReactions(false); reactionToggle.focus(); return; }
      if (panel && !wide) { e.preventDefault(); panel = null; return paintMore(); }
      if (waitingMove()) { e.preventDefault(); return; }
      if (mode === 'pass' || mode === 'exchange') { e.preventDefault(); return TOOLS.cancel(); }
      if (draft.length || cursor || sel >= 0 || mode !== 'play') { e.preventDefault(); mode = 'play'; picks = new Set(); levels = null; msg = null; TOOLS.recall(); }
      return;
    }
    if (pickerOpen() || !myTurn() || mode !== 'play') return;
    const down = { ArrowLeft: false, ArrowRight: false, ArrowUp: true, ArrowDown: true }[e.key];
    if (down !== undefined && cursor) { e.preventDefault(); cursor = { ...cursor, down }; return paintBoard(); }
    if (e.key === 'Enter') { e.preventDefault(); return TOOLS.play(); }
    if (e.key === 'Backspace' && draft.length) {
      e.preventDefault();
      const d = draft.pop();
      if (sel === d.slot) sel = -1;
      cursor = { r: d.r, c: d.c, down: cursor?.down ?? false };
      return paintTurn();
    }
    if (!cursor || !letterSet(lang).values[ch]) return;
    const tiles = rackOf(shown);
    if (draft[0]?.hint) draft = [];
    let slot = tiles.findIndex((x, i) => x === ch && !inDraft(i));
    if (slot < 0) slot = tiles.findIndex((x, i) => x === BLANK && !inDraft(i));
    if (slot < 0) return;
    e.preventDefault();
    const { r, c } = cursor;
    let nr = r, nc = c;
    do { if (cursor.down) nr++; else nc++; } while (nr < n && nc < n && !free(nr, nc));
    cursor = nr < n && nc < n && free(nr, nc) ? { r: nr, c: nc, down: cursor.down } : null;
    placeAt(slot, r, c, ch);
  }

  // ── the end ──
  function paintEnd(fromContinue = false) {
    app.classList.remove('fit', 'compact-tiles');
    root.classList.remove('tiles-playing');
    if (!archived && !app.querySelector('.topbar')) app.insertAdjacentHTML('afterbegin', topbar({ gameMenu: true }));
    const saved = archived ? game : getFinished(game.id);
    const o = S.over, np = S.players.length, whose = people.length ? people : S.players.map((_, p) => p);
    const inPlay = p => !outOf(S)[p] && !(o.reason === 'resign' && p === o.by);
    const best = Math.max(...S.scores.filter((_, p) => inPlay(p)));
    // Owner 2026-12-02: use the seat's own result, or name the winner on a shared device.
    const winner = solo < 0 && o.winner >= 0 ? o.winner : null;
    const withdrawn = solo >= 0 && !inPlay(solo);
    const tone = solo < 0 ? (winner == null ? 'draw' : 'won')
      : withdrawn ? 'lost' : o.winner === solo ? 'won'
        : o.winner < 0 && S.scores[solo] === best ? 'draw' : 'lost';
    const what = winner == null ? t('tiles.end.' + tone) : t('tiles.end.wins', { name: esc(nameOf(S, winner)) });
    const note = withdrawn ? t(removedPlayer(S, solo) ? 'net.removed' : 'tiles.end.gaveUp') : '';
    const head = resultBanner(tone, what, null, '', { winner, note, tiles: true,
      winnerIcon: winner == null ? '' : playerIcon(S, winner) });
    const order = finalOrder(S);
    // Keep the computer level next to its name (owner, 2026-09-26).
    const nameLv = p => endPlayer(S, p) + (!inPlay(p) ? ` <small>(${t('net.withdrawn')})</small>` : '') +
      (cpu(p) ? ` <small class="lv">${t(levelKey(S.players[p].cpu))}</small>` : '');
    const scores = np === 2
      ? `<div class="tl-fs">${[0, 1].map(p => `<div class="${S.scores[p] < best || !inPlay(p) ? 'lose' : ''}"><div class="tl-fs-label">${nameLv(p)}</div><b>${num(S.scores[p])}</b></div>`).join('<span class="colon" aria-hidden="true">:</span>')}</div>`
      : `<ol class="tl-places">${order.map((p, k) => `<li class="pc${p}${S.scores[p] === best && inPlay(p) ? ' first' : ''}"><span>${k + 1}.</span><span>${nameLv(p)}</span><b>${S.scores[p]}</b></li>`).join('')}</ol>`;
    const bingos = S.moves.filter(m => m.kind === 'play' && m.bingo && whose.includes(m.p)).length;
    const hints = whose.reduce((s, p) => s + S.hints[p], 0);
    const events = [[bingos, 'tiles.end.bingos'], [hints, 'tiles.end.hints']]
      .filter(([count]) => count > 0).map(([count, key]) => `<span><b>${count}</b> ${plural(count, key)}</span>`);
    main.innerHTML = `${head}
    ${moveNotice ? `<p class="help" role="status">${t(moveNotice)}</p>` : ''}
    <section class="card result tl-result ${tone}">
      ${resultHeading('tiles.end.final', saved)}
      ${scores}
      ${events.length ? `<div class="result-stats">${events.join(DOT)}</div>` : ''}
      ${archived ? '' : resultActions(linked ? '#/online' : '#/new/tiles',
        host && party ? `<button class="btn btn-primary" type="button" data-rematch>${ICON.rematch}${t('net.rematch')}</button>` : '')}
    </section>`;
    main.querySelector('[data-rematch]')?.addEventListener('click', rematch);
    wireKeep(main, saved);
    if (fromContinue) refit();
    root.scrollTo({ top: 0, behavior: 'smooth' });
    if (!fromContinue) return paintEndDetails(order);

    // Let the score paint before laying out the board replay and move history.
    const result = main.querySelector('.tl-result');
    requestAnimationFrame(() => requestAnimationFrame(() => {
      setTimeout(() => { if (result.isConnected) paintEndDetails(order); }, 0);
    }));
  }

  function paintEndDetails(order) {
    const o = S.over;
    let roundMs = 0;
    const searches = new Map();
    for (const { botSearch } of S.log ?? []) if (botSearch) {
      const { p, count } = botSearch;
      // In online games the log comes from the host: count only whole numbers.
      if (!Number.isInteger(p) || !Number.isInteger(count) || count < 0) continue;
      searches.set(p, (searches.get(p) ?? 0) + count);
    }
    const timeRows = S.players.map((_, p) => {
      if (cpu(p)) {
        const count = searches.get(p);
        if (count == null) return '';
        const formatted = count < 10_000 ? count : num(count).replaceAll('\u00a0', '\u202f');
        return `<li>${endPlayer(S, p)}<div>${t('tiles.end.considered', { n: `<b>${formatted}</b>` })}</div></li>`;
      }
      const late = o.reason === 'resign' ? 0 : o.late?.[p] ?? 0;
      const ms = S.clock?.[p] ?? 0;
      roundMs += ms;
      return `<li>${endPlayer(S, p)}<div><b>${duration(ms)}</b>${late
        ? `<small>${t('tiles.end.overtime', { n: signedPoints(-late) })}</small>` : ''}</div></li>`;
    }).join('');
    const bonuses = S.players.map(() => ({ T: 0, D: 0, t: 0, d: 0 }));
    for (const m of S.moves) if (m.kind === 'play') {
      for (const k of usedPremiums(S, m)) if (k in LABEL) bonuses[m.p][k]++;
    }
    // Help used, person by person (owner, 2026-09-26: "tell exactly how the user was playing - any easier features, or
    // fair and square"): hints by level and their cost, the points hinted words brought, the best move shown, undo
    const fairOf = p => {
      const hs = S.moves.filter(m => m.kind === 'hint' && m.p === p), plays = S.moves.filter(m => m.kind === 'play' && m.p === p);
      const byLevel = ['small', 'big', 'master'].map(l => [l, hs.filter(h => h.level === l).length]).filter(([, k]) => k);
      const cost = hs.reduce((a, h) => a + (h.cost || 0), 0);
      const pts = plays.reduce((a, m) => a + m.score, 0), fromHints = plays.filter(m => m.hinted).reduce((a, m) => a + m.score, 0);
      const shown = game.aids?.best?.[p] || 0, undone = game.aids?.undo?.[p] || 0;
      if (!hs.length && !shown && !undone) return `<div class="fair-p">${people.length > 1 ? `<b class="fair-who">${endPlayer(S, p)}</b>` : ''}<p class="fair-ok">✓ ${t('tiles.fair.none')}</p></div>`;
      const rows = [
        [t('tiles.fair.hints'), byLevel.length ? byLevel.map(([l, k]) => `${t('tiles.hint.' + l)} ×${k}`).join(' · ') + (cost ? ` (${t('tiles.fair.cost', { n: cost })})` : '') : t('tiles.fair.no')],
        ...(fromHints ? [[t('tiles.fair.points'), t('tiles.fair.pointsOf', { a: fromHints, b: pts, p: Math.round(fromHints / pts * 100) })]] : []),
        ...(S.rules.rating === true ? [[t('tiles.fair.best'), shown ? t('tiles.fair.bestAfter', { n: shown }) : t('tiles.fair.no')]] : []),
        ...(canUndo ? [[t('tiles.fair.undo'), undone || t('tiles.fair.no')]] : []),
      ];
      return `<div class="fair-p">${people.length > 1 ? `<b class="fair-who">${endPlayer(S, p)}</b>` : ''}<dl>${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl></div>`;
    };
    main.insertAdjacentHTML('beforeend', `<section class="card tl-result-section">
      <h2 class="eyebrow">${t('tiles.end.settings')}</h2>
      <dl class="tl-round-settings">
        <dt>${t('tiles.end.board')}</dt><dd>${t('tiles.board.' + S.board)} · ${n} × ${n}</dd>
        <dt>${t('tiles.end.wordLanguage')}</dt><dd>${t('lang.' + lang)}</dd>
        <dt>${t('tiles.end.players')}</dt><dd>${S.players.length}</dd>
      </dl>
    </section>
    <section class="card tl-result-section tl-highlights">
      <h2 class="eyebrow">${t('tiles.match.title')}</h2>
      <div class="tl-highlight-words">${highlights(S, lex)}</div>
    </section>
    <section class="card tl-result-section">
      <h2 class="eyebrow">${t('tiles.end.rack')}</h2>
      ${rackSettlement(S)}
    </section>
    ${timeRows ? `<section class="card tl-result-section">
      <h2 class="eyebrow">${t('tiles.end.time')}</h2>
      <p class="tl-round-time"><span>${UI_ICONS.time}${t('tiles.match.length')}</span><b>${duration(roundMs)}</b></p>
      <ul class="tl-time-rows">${timeRows}</ul>
    </section>` : ''}
    <section class="card tl-result-section">
      <h2 class="eyebrow">${t('tiles.end.bonuses')}</h2>
      <ul class="tl-bonus-rows">${bonuses.map((counts, p) => `<li>${endPlayer(S, p)}<div>${Object.entries(counts).map(([k, count]) => {
        const name = t('stats.tiles.bonus.' + k), label = LABEL[k];
        return `<span><b>${num(count)}</b> × <i class="q ${label}" role="img" aria-label="${name}" title="${name}">${t('tiles.label.' + label)}</i></span>`;
      }).join('')}</div></li>`).join('')}</ul>
    </section>
    ${scoreChart(S, matchSummary(S).totals)}
    <div class="tl-final">
      <button class="btn btn-outline" type="button" data-replay aria-expanded="false" aria-controls="tl-replay-controls">${t('tiles.replay')}</button>
      <div class="tl-replay-controls" id="tl-replay-controls" hidden>
        <div class="tl-replay-steps">${[['⏮', 'first'], ['◀', 'prev'], ['▶', 'next'], ['⏭', 'last']].map(([icon, key]) =>
          `<button class="btn btn-outline" type="button" data-step="${key}" aria-label="${t('tiles.replay.' + key)}" title="${t('tiles.replay.' + key)}">${icon}</button>`).join('')}</div>
        <div role="status"><b></b><p></p></div>
      </div>
      <div class="tl-board"><div class="tb n${n}${looks()}" style="--n:${n}">${boardInner(S)}</div></div>
    </div>
    ${people.length ? `<div class="card tl-fair"><span class="eyebrow">${t('tiles.fair.title')}</span>${people.map(fairOf).join('')}</div>` : ''}
    <section class="card tl-end-summary" aria-labelledby="tl-end-summary-title">
      <div class="tl-end-summary-head"><h2 id="tl-end-summary-title">${t('tiles.summary')}</h2>
        <button class="btn btn-outline" type="button" data-share>${ICON.share}${t('tiles.share')}</button></div>
      <p class="help tl-share-status" role="status"></p>
      ${rateOn() ? `<section class="tl-summary-rating" hidden><h3>${t('tiles.eval')}</h3>
        <ul class="tl-evals"></ul><div class="tl-hsw" hidden><span>${t('tiles.eval.countHints')}</span><button type="button" class="toggle on" role="switch" aria-checked="true" aria-label="${t('tiles.eval.countHints')}"></button></div>
        <p class="help">${t('tiles.eval.help')}</p></section>` : ''}
      <div class="seg" role="group" aria-label="${t('tiles.summary.filter')}">${[[null, t('tiles.hist.all')], ...S.players.map((_, p) => [p, endPlayer(S, p)])].map(([p, label]) =>
        `<button type="button" data-filter="${p ?? ''}" aria-pressed="${p === null}" class="${p === null ? 'on' : ''}">${label}</button>`).join('')}</div>
      ${endMoveRows()}
      <p class="help tl-summary-empty" hidden>${t('tiles.hist.empty')}</p>
    </section>`);
    const finalBoard = main.querySelector('.tl-final .tb');
    wireReplay(main, S, finalBoard);
    const summary = main.querySelector('.tl-end-summary'), share = summary.querySelector('[data-share]');
    summary.querySelector('.seg').addEventListener('click', e => {
      const filter = e.target.closest('[data-filter]');
      if (!filter) return;
      let visible = 0;
      summary.querySelectorAll('[data-player]').forEach(row => {
        row.hidden = filter.dataset.filter !== '' && row.dataset.player !== filter.dataset.filter;
        if (!row.hidden) visible++;
      });
      summary.querySelector('.tl-summary-empty').hidden = visible > 0 || !summary.querySelector('.tl-summary-moves');
      summary.querySelectorAll('[data-filter]').forEach(b => {
        b.classList.toggle('on', b === filter);
        b.setAttribute('aria-pressed', b === filter);
      });
    });
    share.addEventListener('click', async () => {
      if (share.disabled) return;
      share.disabled = true;
      const status = summary.querySelector('.tl-share-status');
      status.textContent = '';
      try {
        if (await shareTilesStory(S, order, S.players.map((_, p) => nameOf(S, p)))) status.textContent = t('tiles.share.saved');
      } catch {
        status.textContent = t('tiles.share.failed');
      } finally {
        share.disabled = false;
      }
    });
    cells.observe(finalBoard);
    refit();
    if (!lex) {
      const highlightWords = main.querySelector('.tl-highlight-words');
      (archived ? loadWords(lang).catch(() => null) : lexReady).then(words => {
        if (!words || !summary.isConnected) return;
        lex = words;
        highlightWords.innerHTML = highlights(S, lex);
        summary.querySelectorAll('[data-end-rarity]').forEach(el => { el.innerHTML = rarityChip(S.moves[+el.dataset.endRarity]); });
      });
    }
    // Render saved ratings immediately, then fill missing benchmarks after replay.
    const evals = new Map();
    S.moves.forEach((m, i) => {
      if (['play', 'timeout'].includes(m.kind) && game.evals?.[i]) evals.set(i, game.evals[i]);
    });
    paintEndRatings(summary, evals);
    setTimeout(async () => {
      await wordsReady;
      if (!summary.isConnected || !dict || S.rules.rating === false) return;
      let rows;
      try {
        const changed = !!game.dictionary || (!!S.words && S.words !== dict.tag);
        rows = lookBack(S, dict, true, (before, i) => {
          const ev = game.evals?.[i] ?? (changed ? null : evaluateMoves(before, findMoves(before, dict), familiar));
          if (ev) evals.set(i, ev);
          return ev;
        }, changed);
      } catch { return; }
      // Owner 2026-09-26: record human turns once, excluding plays made with hints.
      if (!archived && !ratedInStats && rows.length) {
        ratedInStats = true;
        const own = rows.filter(x => !x.hinted && (linked ? x.p === linkMe : !cpu(x.p)));
        recordTilesRating(game, own.reduce((a, x) => a + creditOf(x.played, x.evaluation), 0),
          own.reduce((a, x) => a + referenceOf(x.evaluation), 0));
      }
      paintEndRatings(summary, evals);
    }, 60);
  }

  function paintEndRatings(summary, evals) {
    const box = summary.querySelector('.tl-summary-rating');
    if (!box) return;
    const totals = S.players.map(() => [0, 0, 0, 0]);
    let rated = false, hintRated = false;
    summary.querySelectorAll('[data-end-rating]').forEach(el => {
      const i = +el.dataset.endRating, m = S.moves[i], ev = evals.get(i);
      if (!['play', 'timeout'].includes(m.kind)) return;
      const score = m.kind === 'play' ? m.score : 0, reference = referenceOf(ev), credit = creditOf(score, ev);
      const band = rateOf(credit, reference);
      if (!band) return;
      rated = true;
      hintRated ||= !!m.hinted;
      el.innerHTML = `<small class="rate rate-${band}" title="${t('tiles.rate.' + band)}">${pctOf(credit, reference)}%</small>`;
      const detail = el.closest('li').querySelector('[data-end-best]');
      if (detail && (ev?.rarer?.word || ev?.word) && hasBetter(ev, score)) detail.innerHTML = bestWas(ev);
      const total = totals[m.p];
      total[0] += credit;
      total[1] += reference;
      if (m.hinted) {
        total[2] += credit;
        total[3] += reference;
      }
    });
    if (!rated) return;
    const hintSwitch = box.querySelector('.tl-hsw'), toggle = hintSwitch.querySelector('button');
    function overall() {
      const includeHints = toggle.getAttribute('aria-checked') === 'true';
      box.querySelector('.tl-evals').innerHTML = totals.map(([got, best, hintCredit, hintReference], p) => {
        if (!includeHints) {
          got -= hintCredit;
          best -= hintReference;
        }
        const band = rateOf(got, best);
        return `<li>${endPlayer(S, p)}${band ? `<span class="rate rate-${band}" title="${t('tiles.rate.' + band)}">${pctOf(got, best)}%</span>` : '<span>—</span>'}</li>`;
      }).join('');
    }
    overall();
    toggle.onclick = () => {
      const on = toggle.classList.toggle('on');
      toggle.setAttribute('aria-checked', on);
      overall();
    };
    hintSwitch.hidden = !hintRated;
    box.hidden = false;
  }

  const optionsState = { tab: 'history', scroll: 0 };

  function openOptions() {
    if (S.over || closeOptions) return;
    let olderHistory;
    const tabs = [{
      id: 'history', label: t('tiles.history'),
      render(restoreScroll) {
        const history = histHtml(null, restoreScroll ? Infinity : firstHistoryRows);
        olderHistory = history.olderRows;
        return `${gameOptionsHeading('time', 'tiles.history')}
          <div class="seg op-filter">
            <button type="button" data-filter="" aria-pressed="true" class="on"><span>${t('tiles.hist.all')}</span></button>
            ${S.players.map((_, p) => `<button type="button" data-filter="${p}" aria-pressed="false">${iconOf(p)}<span>${esc(nameOf(S, p))}</span></button>`).join('')}
          </div><div class="op-history-list">${history.html}</div>`;
      },
      wire: panel => appendOlderHistory(panel, olderHistory),
      refresh(panel) {
        const value = panel.querySelector('[data-filter][aria-pressed=true]').dataset.filter;
        panel.querySelector('.op-history-list').innerHTML = histHtml(value === '' ? null : +value).html;
      },
    }, {
      id: 'look', label: t('tiles.visual'),
      render() {
        const tile = (ch, colour = '') => `<span class="rt" aria-hidden="true"${colour ? ` style="--tl-tile:${colour}"` : ''}>${ch}<i class="p">1</i></span>`;
        const items = [
          ['tilesLast', t('tiles.last'), t('tiles.lastHelp')],
          ['tilesTile', t('tiles.tile'), t('tiles.tileHelp'), TILE_LOOKS.map(([k, c]) => [k, tile('A', c) + `<small>${t('tiles.tile.' + k)}</small>`, t('tiles.tile.' + k)])],
          ['tiles3d', t('tiles.raised'), t('tiles.raisedHelp')],
          ['tilesBonusMarks', t('tiles.bonusMarks'), '', BONUS_MARKS.map(v => [v, t('tiles.bonusMarks.' + v)])]];
        const colours = settingRows([['tilesBoardStyle', t('tiles.boardStyle'), t('tiles.boardStyleHelp'), ['classic', 'muted'].map(v => [v, t('tiles.boardStyle.' + v)])]]);
        return `<div class="op-look-head">${gameOptionsHeading('display', 'tiles.visual')}<div class="op-preview">${[...'TILES'].map(ch => tile(ch)).join('')}</div></div>
          ${gameAppearanceRows(items)}${boardMaterialPicker('gs-row col')}
          ${boardBonusPicker('gs-row')}${settingRows([['tilesCb', t('tiles.cb'), t('tiles.cbHelp')]])}
          <div data-board-colours${settings.tilesBoardMaterial === 'plain' ? '' : ' hidden'}>${colours}</div>`;
      },
      wire(panel) {
        wireBoardMaterial(panel);
        wireBoardBonus(panel, () => paintBoard());
      },
    }, {
      id: 'players', label: t('net.players'),
      render() {
        const items = [
          ...(S.rules.rating === false ? [] : [['tilesRate', t('tiles.rate.setting'), t('tiles.rate.settingHelp') + (S.rules.rating === 'score' ? ' ' + t('tiles.rate.fixed') : ' ' + t('help.bestNote')), RATE_LOOKS.map(([v, k]) => [v, t('tiles.rate.look.' + k)])]]),
          ['tilesUnder', t('tiles.under'), t('tiles.underHelp'), ['rating', 'rarity', 'both'].map(v => [v, t('tiles.under.' + v)])],
        ];
        const people = host ? hostSection() : `<ul class="op-players">${S.players.map((_, p) => `<li><div class="op-who pc${p}"><i class="tl-player-icon" aria-hidden="true">${iconOf(p)}</i><span>${esc(nameOf(S, p))}</span></div></li>`).join('')}</ul>`;
        const reactionSwitch = host ? `<div class="gs-row"><div class="row-text"><strong>${t('tiles.reactions')}</strong>
          <span>${t('tiles.reaction.hostHelp')}</span></div><button type="button" class="toggle${roomReactions() ? ' on' : ''}"
          role="switch" aria-label="${t('tiles.reactions')}" aria-checked="${roomReactions()}" data-allow-reactions></button></div>` : '';
        return `${gameOptionsHeading('online', 'net.players')}${people}${reactionSwitch}${settingRows(items)}${host ? `<button class="btn btn-ghost btn-danger op-end" type="button">${t('net.endGame')}</button>` : ''}`;
      },
      wire(panel, close) {
        // The host's rating rules can hide the best move even when the player usually sees it.
        const best = panel.querySelector('[data-key=tilesRate][data-v=true]');
        if (S.rules.rating === 'score' && best) {
          best.disabled = true;
          if (best.classList.contains('on')) {
            best.classList.remove('on');
            panel.querySelector('[data-key=tilesRate][data-v=score]')?.classList.add('on');
          }
        }
        const refitDialog = () => fitAll(panel.closest('dialog'));
        const reactionSwitch = panel.querySelector('[data-allow-reactions]');
        if (reactionSwitch) reactionSwitch.addEventListener('click', () => {
          game.link.reactions = !roomReactions();
          reactionSwitch.setAttribute('aria-checked', roomReactions());
          reactionSwitch.classList.toggle('on', roomReactions());
          putSave(game);
          party?.announce();
          paintReactionDock();
          refit();
        });
        const skipNow = panel.querySelector('[data-skipturn]');
        if (skipNow) confirmClick(skipNow, () => { close(); skipTurn(); }, refitDialog);
        panel.querySelectorAll('[data-remove]').forEach(b => confirmClick(b, () => { close(); removeSeat(+b.dataset.remove); }, refitDialog));
        const endAll = panel.querySelector('.op-end');
        if (endAll) confirmClick(endAll, () => { close(); thinking = false; act({ type: 'end' }, true); }, refitDialog);
      },
    }, gameSoundTab()];
    const { dlg, close } = openGameOptions(tabs, optionsState, {
      onChange: key => { if (key === 'tilesTile') applyTileLook(); repaint(); },
      onGuide: () => openRules('tiles', topics(S.rules)),
      onGiveUp: giveUp,
      onClose: () => { endPreview(); closeOptions = null; },
    });
    closeOptions = close;
    dlg.addEventListener('click', e => {
      if (e.target.closest('[data-definition]')) return showMeaning(e);
      if (e.target.closest('[data-move-points]')) return showPoints(e);
      const filter = e.target.closest('[data-filter]');
      if (filter) {
        dlg.querySelector('.op-history-list').innerHTML = histHtml(filter.dataset.filter === '' ? null : +filter.dataset.filter).html;
        dlg.querySelectorAll('[data-filter]').forEach(b => { b.classList.toggle('on', b === filter); b.setAttribute('aria-pressed', b === filter); });
      }
    });

    let hold, suppressClick = false;
    const page = document.documentElement;
    const endPreview = () => {
      if (!hold) return;
      clearTimeout(hold.timer);
      hold = null;
      if (!boardPreview) return;
      if (boardPreview.material != null) page.dataset.boardMaterial = settings.tilesBoardMaterial;
      boardPreview = undefined;
      paintBoardLook();
      boardEl.classList.remove('appearance-preview');
      dlg.classList.remove('appearance-preview');
    };
    dlg.addEventListener('pointerdown', e => {
      if (!e.isPrimary || e.button !== 0) return;
      endPreview();
      suppressClick = false;
      const button = e.target.closest('[data-board-choice], [data-bonus-look], [data-key=tilesBoardStyle]');
      if (!button) return;
      const { boardChoice: material, bonusLook: bonus, v: style } = button.dataset;
      hold = { button, id: e.pointerId, x: e.clientX, y: e.clientY, timer: setTimeout(() => {
        boardPreview = { material, bonus, style };
        if (material != null) page.dataset.boardMaterial = material;
        paintBoardLook();
        boardEl.classList.add('appearance-preview');
        dlg.classList.add('appearance-preview');
        suppressClick = true;
      }, 300) };
    });
    const endHold = e => { if (hold?.id === e.pointerId) endPreview(); };
    dlg.addEventListener('pointerleave', e => { if (hold?.button === e.target) endHold(e); }, true);
    dlg.addEventListener('pointermove', e => {
      if (hold?.id !== e.pointerId) return;
      if (Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > 8) {
        suppressClick = true;
        endPreview();
      }
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) dlg.addEventListener(type, endHold);
    dlg.addEventListener('contextmenu', e => { if (hold || suppressClick) e.preventDefault(); });
    dlg.addEventListener('click', e => {
      if (!suppressClick || !e.detail) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      suppressClick = false;
    }, true);
  }

  // ── several phones (owner, 2026-09-27) ──
  // The host keeps listening for the phones assigned during setup. Older saves can still fill their preassigned seats.
  // A guest that loses its connection retries until the host returns.
  // Guests need the host's shared seats to distinguish four players from four phones.
  const setupOf = () => ({ lang: S.lang, board: S.board, players: S.players, first: S.start.first, seed: S.start.seed,
    words: S.words, rules: S.rules, hostLocal: host ? game.link.local ?? [] : S.hostLocal });
  const hostSeat = () => host ? linkMe : game.link.hostSeat ?? 0;
  const lanName = () => `${gameName(game)} · ${myPhone}`.slice(0, 60);
  // the host's players in Options (owner, 2026-09-27): the move of whoever is on turn skipped, and any player made to give
  // up - each with how their phone is: here, in another app, without a connection, out of the game
  function hostSection() {
    const here = party?.here() ?? [];
    const state = p => t(isOut(p) ? 'net.seat.out' : !remote(p) ? cpu(p) ? 'tiles.cpu' : 'net.thisDevice' : !here[p] ? 'net.seat.away' : away[p] ? 'net.seat.app' : 'net.seat.in');
    const who = p => `<div class="op-who pc${p}"><i class="tl-player-icon" aria-hidden="true">${iconOf(p)}</i><span>${esc(nameOf(S, p))}</span><small>${state(p)}</small></div>`;
    const turn = !S.over && remote(S.turn) ? `<div class="op-turn"><span class="eyebrow">${t('net.nowPlays')}</span>${who(S.turn)}<button class="btn btn-outline op-act" type="button" data-skipturn>${
      t('net.skipTurn', { name: esc(nameOf(S, S.turn)) })}</button></div>` : '';
    const rows = S.players.map((_, p) => p === linkMe ? '' : `<li>${who(p)}${isOut(p) ? '' : `<button class="btn btn-ghost btn-danger op-act" type="button" data-remove="${p}">${
      t('net.giveUpFor', { name: esc(nameOf(S, p)) })}</button>`}</li>`).join('');
    return `<div class="op-body">${turn}<ul class="op-players">${rows}</ul><p class="help">${t('net.playersHelp')}</p></div>`;
  }
  // the move of whoever is on turn passes (History: skipped by the host); they play on as usual
  function skipTurn() {
    if (S.over || turnPaused() || !remote(S.turn)) return;
    thinking = false;
    act({ type: 'pass', away: true }, true);
  }
  // out of the game: the engine's giving up, marked as the host's doing - their phone stays, and they can watch (owner)
  function removeSeat(p) {
    if (S.over || isOut(p)) return;
    thinking = false;
    act({ type: 'resign', p, removed: true }, true);
  }
  // Bluetooth: findable for the phones still to come - asked again once it has run out (owner: "ask him again"); not
  // again after a no, until the button
  async function askVisible(onlyIfHidden) {
    if (visAsking || !party) return;
    visAsking = true;
    const s = await wire.state().catch(() => ({}));
    if (typeof s.visible === 'boolean' && s.visible !== findable) { findable = s.visible; if (app.isConnected) paintOver(); }
    if (!onlyIfHidden || s.visible === false) {
      const r = await wire.beVisible(300).catch(() => ({}));
      if (!r.visible) visibleDeclined = true;
      else findable = true;
      if (app.isConnected) paintAll();
    }
    visAsking = false;
  }
  // host: the wait over the board - while the game has no move yet, or while nobody at all is in
  const waitCard = () => host && !asked && startWaits() && !S.over;
  // The host supplies the player details seat by seat, including after a reconnect.
  function setNames(names, appearances) {
    const players = S.players.map(({ name, iconShape, iconColor, ...player }, p) => ({
      ...player, name: names[p] ?? name,
      ...(!player.cpu && playerAppearance(appearances?.[p] ?? { iconShape, iconColor })),
    }));
    if (players.every((x, p) => {
      const current = S.players[p];
      return x.name === current.name && x.iconShape === current.iconShape && x.iconColor === current.iconColor;
    })) return;
    S = { ...S, players };
    game.state = S;
    putSave(game);
    paintAll();
  }
  // this phone showing Lexling or another app: the host knows, and through it the others (owner: "is it possible to check
  // if the player is looking at it?")
  // Capacitor also dispatches document pause/resume on Android. Keep the transport open across both events.
  const linkEvents = ['visibilitychange', 'pause', 'resume'];
  function onShown(event) {
    if (event?.type === 'pause') nativePaused = true;
    if (event?.type === 'resume') nativePaused = false;
    const open = !nativePaused && document.visibilityState === 'visible';
    if (open === localOpen) return;
    localOpen = open;
    syncTurnClock();
    if (host) {
      if (!open) pausedAt = Date.now();
      else if (S.vote) seenAt += Date.now() - pausedAt;
      away[linkMe] = !open;
      party?.app(open);
    } else {
      party?.app(open);
      if (open) {
        if (linkUp) party?.resync();
        else connect();
      }
    }
  }
  function guestLinkChanged() {
    if (party?.ready) {
      if (S.vote && frozenLive !== null) seenAt = Date.now() - frozenLive;
      frozenLive = null;
    } else if (frozenLive === null) frozenLive = runMs();
    syncTurnClock();
  }
  // Only live messages carry the pause. The move log and saves remain playable by older versions.
  const turnAnimationState = () => ({ id: game.link.id, n: S.log.length, active: !!moveAnimation && !S.over });
  function hostAnimationAt(m, n = S.log.length) {
    const state = m.turnAnimation;
    if (!state || state.id !== game.link.id || state.n !== n || typeof state.active !== 'boolean') return null;
    const key = `${state.id}:${n}`;
    if (!state.active) releasedHostTurn = key;
    return state.active && releasedHostTurn !== key;
  }
  function setHostAnimating(active) {
    if (hostAnimating === active) return;
    hostAnimating = active;
    turnStartedAt = null;
    syncTurnClock();
  }
  async function startLink() {
    const lobbyConn = joinedAs ? game.link.conn : null;
    if (closingLinks.has(kind)) await closingLinks.get(kind);
    if (!app.isConnected) return;
    linkEvents.forEach(event => document.addEventListener(event, onShown));
    const on = async (event, fn) => { const h = await wire.on(event, fn); if (app.isConnected) handles.push(h); else h.remove(); };
    if (host) {
      setNames(distinctSeatNames(S.players.map(x => x.name)));
      const handoff = takeLobbyLink(id);
      awaitingGuests = !handoff;
      // (a game from 0.52 remembers its one other phone as `peer`)
      const known = game.link.seats ?? (game.link.peer ? [null, { address: game.link.peer.address, device: game.link.peer.name }] : []);
      const active = known.map(seat => handoff?.active.find(p => p.address === seat?.address));
      party = createHost({ players: S.players.length, me: linkMe, known, active, local: onHost, locked: started, usable: p => !isOut(p),
        reactionsOpen, onReaction: showReaction, onClockReady: acceptClockReady,
        extra: () => ({ away, waiting: awaitingGuests, reactions: roomReactions(), turnAnimation: turnAnimationState(),
          ...(draftIsCurrent(linkDraft) ? { draft: linkDraft } : {}) }),
        onApp: (p, open) => { away[p] = !open; party.announce(); paintAll(); },
        onDraft: (p, m) => { if (receiveDraft(m, p)) party.draft(m); },
        game: () => ({ id: game.link.id, title: gameName(game), host: linkMe, started, room: game.link.room,
          setup: setupOf(), log: S.log, turnElapsed: turnElapsed(),
          turnClock: { n: S.log.length, p: S.turn, ms: turnClock.elapsed(), ready: clockReady } }),
        restore: restoreMoves,
        onConflict: () => { linkNote = 'net.saveConflictHost'; paintAll(); },
        // a phone's move: its seat's turn (giving up: its own seat, any time), everyone there, the game where the phone
        // thought it was
        take: (seat, n, action) => {
          if (startWaits() || (turnPaused() && action.type !== 'resign')) return false;
          // Concurrent votes may name an earlier log length; the proposal and seat identify them (owner, 2026-11-14).
          if (action.type === 'vote') { const clean = guestAction(action); if (clean && voteFits(S, seat, clean)) act(clean, true); return true; }
          // ending the game for everyone and taking a player out are the host's alone (security review, 2026-11-14)
          if (action.type === 'voteEnd' || action.type === 'end' || action.removed || (S.vote && action.type === 'timeout')) return false;
          if (S.over || n !== S.log.length || isOut(seat)
            || (action.type === 'resign' ? action.p !== seat : S.turn !== seat)) return false;
          let clean = guestAction(action);
          if (!clean) return false;
          if (seat === S.turn && clean.type !== 'hint') {
            syncTurnClock();
            // A legal move proves the guest saw the handover, even if its earlier readiness notice was lost.
            const wait = clockWaitAt === null ? 0 : performance.now() - clockWaitAt;
            const ms = approvedTurnTime(turnClock.elapsed(), clean.ms || 0, wait);
            const time = S.rules.time;
            const limit = time?.per === 'move' ? remainingTime(time.seconds * 1000, S.used || 0) : Infinity;
            if (clean.type === 'timeout' && (!Number.isFinite(limit) || ms < limit)) return false;
            if (!S.vote && clean.type !== 'resign' && ms >= limit) clean = { type: 'timeout', ms };
            else clean = { ...clean, ms };
          }
          thinking = false;
          return act(clean, true);
        },
        send: (conn, text) => { wire.send(conn, text).catch(() => {}); },
        drop: conn => setTimeout(() => wire.close(conn).catch(() => {}), 500),   // what was said to it goes first
        onChange: ({ seat, name, left, iconShape, iconColor }) => {
          if (left && pickerOpen()) openReactions(false);
          // gone: since when (the host shows it); back: in the app again
          goneSince[seat] = left ? Date.now() : 0;
          away[seat] = false;
          if (left && seat === S.turn) linkDraft = null;
          game.link.seats = party.known();
          if (!left) {
            if (awaitingGuests && !party.missing().length) {
              awaitingGuests = false;
              if (S.vote) seenAt = Date.now();
            }
            if (linkNote === 'net.saveConflictHost') linkNote = '';
            const names = nameJoinedSeat(S.players.map(x => x.name), seat, name);
            const appearances = S.players.map((x, p) => p === seat ? { ...playerAppearance(x), ...playerAppearance({ iconShape, iconColor }) } : playerAppearance(x));
            setNames(names, appearances);
            party.names(names, appearances);
          }
          if (S.over) finish(null, true);
          else {
            putSave(game);
            if (!startWaits()) next();
            else paintAll();
          }
        },
        onAsk: phone => { asked = phone; askSeat = phone?.seat ?? -1; paintAll(); },
      });
      game.link.seats = party.known();
      putSave(game);
      if (handoff) {
        handles.push({ remove: handoff.stop });
        roomCode = game.link.room;
        handoff.attach(party);
        party.restart();
      } else {
        await on('connected', c => { if (c.role === 'host') party?.connected(c.id, c); });
        await on('message', ({ id, text }) => party?.message(id, text));
        await on('disconnected', ({ id }) => party?.disconnected(id));
      }
      onShown();
      if (!app.isConnected) return;
      beat = setInterval(() => {
        if (!app.isConnected) return clearInterval(beat);
        checkConnection();
        party?.tick();
        if (kind === 'bt' && party?.missing().length && !visibleDeclined) askVisible(true);
      }, 5000);
      if (!handoff) hosting();
    } else {
      party = createGuest({ name: settings.myName ?? '', ...playerAppearance(settings), saved: () => ({ id: game.link.id, setup: setupOf(), log: S.log,
        seat: linkMe, key: game.link.key }), send: text => { if (game.link.conn) wire.send(game.link.conn, text).catch(() => {}); }, on: {
        welcome: welcomed,
        act: m => {
          setHostAnimating(hostAnimationAt(m, m.n + 1) === true);
          thinking = false;
          return act(m.a, true);
        },
        names: m => setNames(m.names, m.appearances),
        turnAnimation: m => {
          const animating = hostAnimationAt(m);
          if (animating !== null && hostAnimating !== animating) {
            setHostAnimating(animating);
            next();
          }
        },
        here: m => {
          const animating = hostAnimationAt(m);
          if (animating !== null) setHostAnimating(animating);
          if (pickerOpen() && hereList.some((here, p) => here && !m.here[p])) openReactions(false);
          hereList = m.here; away = m.away ?? []; hostWaiting = m.waiting === true;
          if (typeof m.reactions === 'boolean' && m.reactions !== roomReactions()) {
            game.link.reactions = m.reactions;
            putSave(game);
          }
          if (!hereList[S.turn]) linkDraft = null;
          if (netOk() && !S.over) next();
          else paintAll();
        },
        sync: () => { guestLinkChanged(); paintAll(); },
        draft: receiveDraft,
        reaction: showReaction,
        moveRejected: (reason, action) => {
          moveNotice = reason === 'changed' ? 'net.moveChanged' : 'net.rejected';
          if (action.type === 'hint') quiet();
        },
        end: () => { if (S.over) return; ended = 'left'; closeGuest(); },
        refused: () => { ended = 'refused'; closeGuest(); },
        full: () => { ended = 'full'; closeGuest(); },
        started: () => { ended = 'started'; closeGuest(); },
        version: m => { updateNeeded = versionUpdate(m); ended = 'version'; closeGuest(); },
        updateHost: () => { ended = 'updateHost'; closeGuest(); },
        wrongHost: () => { ended = 'wrongHost'; closeGuest(); },
        differentGame: () => { ended = 'differentGame'; closeGuest(); },
        saveConflict: () => { ended = 'saveConflict'; closeGuest(); },
      } });
      onShown();
      await on('connected', c => { if (c.role === 'guest' && !linkUp) { game.link.conn = c.id; up(); } });
      await on('message', ({ id, text }) => { if (id === game.link.conn) party?.message(text); });
      await on('disconnected', ({ id }) => { if (id === game.link.conn) down(); });
      beat = setInterval(() => {
        if (!app.isConnected) return clearInterval(beat);
        checkConnection();
        if (party?.tick()) { wire.close(game.link.conn).catch(() => {}); down(); }
      }, 5000);
      const conn = game.link.conn;
      // The lobby already admitted this connection. A new connection always resumes from the save.
      if (conn && (await wire.state().catch(() => ({}))).connected && !linkUp && game.link.conn === conn) up(conn !== lobbyConn);
      else connect();
    }
  }
  // host: listening for the phones
  async function hosting() {
    if (hostStarting) return;
    hostStarting = true;
    try {
      const ready = await netReady(kind).catch(() => 'retry');
      if (!app.isConnected || !party) return;
      if (ready !== 'ok') { linkNote = readinessText(kind, ready); return paintAll(); }
      const s = await wire.state().catch(() => ({}));
      myPhone = s.name || '';
      myWifi = s.on !== false;
      if (kind === 'bt' && party?.missing().length) await askVisible(true);
      if (!app.isConnected || !party) return;
      if (kind === 'lan' && !game.link.room) { game.link.room = newCode(); putSave(game); }
      const name = game.link.room ? 'Lexling ' + game.link.room : 'Lexling';
      hostingTask = wire.host(name, game.link.room).catch(() => { linkNote = 'net.cannotHost'; });
      const h = await hostingTask;
      if (!party || !app.isConnected) return;
      // the internet: the game's code - the same one next time, so the others' phones find it again
      if (h?.code && game.link.room !== h.code) { game.link.room = h.code; putSave(game); }
      roomCode = game.link.room;
      qrPayload = h ? joinPayload({ kind, ...h }) : '';
      qrImage = joinQrSvg(qrPayload);
      paintAll();
    } finally { hostStarting = false; }
  }
  // A resuming guest's longer save: accept only that guest's own moves, checked like live ones.
  function restoreMoves(log, seat) {
    let restored = S;
    try {
      for (const action of log.slice(S.log.length)) {
        const clean = guestAction(action);
        if (!clean || clean.type === 'timeout') return false;
        if (['vote', 'resign'].includes(clean.type) ? clean.p !== seat : restored.turn !== seat) return false;
        if (clean.type === 'vote' && !voteFits(restored, seat, clean)) return false;
        restored = apply(restored, clean, isWord);
      }
    } catch { return false; }
    finishMoveAnimation();
    S = game.state = restored;
    game.statsDone = game.achDone = game.achRareDone = S.moves.length;
    game.turnMs = 0;
    turnStartedAt = null;
    turnClock.reset();
    flightEndedAt = 0;
    linkDraft = sentDraft = null;
    resetTurn();
    seeVote();
    putSave(game);
    return true;
  }
  // a joining phone: the whole game from the host - the moves it did not have yet played in, or (another seat, another
  // course of the game) everything rebuilt
  function beginRound(state, title, roundId) {
    endStepWaiting = false;
    finishMoveAnimation();
    hostAnimating = false;
    turnClock.reset();
    flightEndedAt = 0;
    const link = { ...game.link, id: roundId };
    const fields = { mode: 'tiles', lang, state, link, name: game.name, firstSet: true };
    game = makeSave(host ? fields : { ...fields, id: roundId, title });
    counts(game);
    S = state;
    turnStartedAt = null;
    game.statsDone = game.achDone = game.achRareDone = 0;
    game.link.id = roundId ?? game.id;
    history.replaceState(history.state, '', '#/game/' + game.id);
    app.dataset.linkedGame = game.id;
    finished = endStep = ratedInStats = thinking = toast = handOver = false;
    turnCuePending = true;
    voteAt = lastVote = sentVote = voteResult = null;
    msg = null; panel = null; hintPaid = 0; redoStack = [];
    motion.textContent = '';
    linkDraft = sentDraft = null;
    if (pickerOpen()) openReactions(false);
    clearReactionPops();
    shown = solo;
    resetTurn();
    app.querySelector('.topbar')?.remove();
    main.replaceChildren(play);
    app.classList.add('fit');
    root.classList.add('tiles-playing');
    stop = trackPlayTime();
    putSave(game);
  }
  function rematch() {
    if (!host || !party || !S.over) return;
    const setup = { ...setupOf(), seed: (S.start.seed + 1 + Math.floor(Math.random() * 0x7ffffffe)) >>> 0 };
    beginRound(startOf(setup));
    party.restart();
    next();
  }
  function welcomed(m) {
    game.link.reactions = m.reactions !== false;
    announcedClock = null;
    hereList = m.here;
    away = m.away ?? [];
    hostWaiting = m.waiting === true;
    guestLinkChanged();
    game.link.hostSeat = m.host;
    if (m.title) game.title = m.title;
    if (m.id !== game.link.id || m.setup.seed !== S.start.seed) beginRound(startOf(m.setup), m.title, m.id);
    if (m.seatKey) game.link.key = m.seatKey;
    if (kind === 'lan' && m.room) game.link.room = m.room;
    if (kind === 'web' && webCodeOverride && game.link.conn === webCodeOverride) {
      game.link.room = game.link.hostAddress = webCodeOverride;
      webCodeOverride = '';
    }
    const before = S, had = S.log, now = m.log;
    const prefix = had.length <= now.length && had.every((x, i) => JSON.stringify(x) === JSON.stringify(now[i]));
    const rebuilt = m.seat !== linkMe || !prefix;
    if (rebuilt) {
      finishMoveAnimation();
      turnClock.reset();
      linkMe = solo = shown = game.link.me = m.seat;
      S = now.reduce((st, x) => apply(st, x, isWord), startOf(m.setup));
      game.state = S;
      game.statsDone = S.moves.length;
      game.achDone = game.achRareDone = S.moves.length;   // a rebuilt history counts only from now (owner, 2026-11-14)
      game.evals = [];
      redoStack = [];
      resetTurn();
    } else {
      if (Array.isArray(m.setup.hostLocal)) S = game.state = { ...S, hostLocal: m.setup.hostLocal };
      setNames(m.setup.players.map(x => x.name), m.setup.players);
      for (let i = had.length; i < now.length && !S.over; i++) { thinking = false; act(now[i], true, undefined, true); }
    }
    setHostAnimating(hostAnimationAt(m) === true);
    const sample = m.turnClock;
    if (!S.vote && sample?.n === S.log.length && sample.p === S.turn && Number.isFinite(sample.ms)
        && sample.ms >= 0 && sample.ms <= 3600000
        && (remote(S.turn) || (sample.ready && turnClock.elapsed() === 0))) turnClock.reset(sample.ms);
    if (!turnPaused() && Number.isFinite(m.turnElapsed) && m.turnElapsed >= 0) turnStartedAt = Date.now() - m.turnElapsed;
    else if (rebuilt) turnStartedAt = null;
    linkDraft = m.draft?.placing === true && draftIsCurrent(m.draft) ? m.draft : null;
    sentDraft = null;   // tell the host again if the mover rejoined with tiles on the board
    sentVote = null;   // a reconnect may retry an unconfirmed vote
    if (!localOpen) party.app(false);
    if (!S.over) putSave(game);
    paintAll();
    if (S.over) finish(null, true);
    else {
      if (S.turn === linkMe && (S.turn !== before.turn || S.moves.length > before.moves.length)) turnCuePending = true;
      next();
    }
  }
  function up(resume = true) {
    linkUp = true;
    if (ended === 'lost') ended = '';
    linkNote = '';
    party?.connected({ resume });
    paintAll();
  }
  function down() {
    if (!linkUp) return;
    frozenLive = runMs();
    linkUp = false;
    checkConnection();
    party?.disconnected();
    game.link.conn = null;
    if (S.over || ended) return paintAll();
    paintAll();
    retryLater();
  }
  function closeGuest() {
    clearTimeout(retry);
    if (linkUp) frozenLive = runMs();
    linkUp = false;
    party?.disconnected();
    if (game.link.conn) wire.close(game.link.conn).catch(() => {});
    game.link.conn = null;
    paintAll();
  }
  // Read the local radio/network separately from the connection to another phone.
  async function checkConnection() {
    const state = await Promise.resolve().then(() => wire.state()).catch(() => ({}));
    if (!app.isConnected) return false;
    const on = state.on !== false && !(kind === 'web' && navigator.onLine === false);
    const note = on ? '' : 'net.disconnected.' + kind;
    if (note || linkNote.startsWith('net.disconnected.')) {
      linkNote = note;
      paintAll();
    }
    return on;
  }
  // A dropped host stays a waiting line, with automatic retries for as long as needed.
  async function connect() {
    clearTimeout(retry);
    if (joining || !app.isConnected || linkUp || S.over || (ended && ended !== 'lost') || !party) return;
    joining = true;
    try {
      const on = await checkConnection();
      if (!app.isConnected || linkUp || S.over || (ended && ended !== 'lost')) return;
      if (!on) return retryLater();
      const address = kind === 'lan' && game.link.room ? await findLanHost(wire, game.link.room, discovery.signal)
        : webCodeOverride || game.link.hostAddress;
      if (!app.isConnected || !party || linkUp || (ended && ended !== 'lost')) return;
      if (!address) return retryLater();
      const connection = await wire.join(address);   // "connected" does the rest
      if (!party && connection) await (connection.close?.() ?? wire.close(connection.id));
    } catch (error) {
      if (party) {
        if (kind === 'web' && error?.message === 'no game') { ended = 'lost'; paintAll(); }
        retryLater();
      }
    }
    finally { joining = false; }
  }
  const retryLater = () => { clearTimeout(retry); retry = setTimeout(connect, 4000); };
  function stopLink() {
    clearTimeout(retry);
    clearInterval(beat);
    linkEvents.forEach(event => document.removeEventListener(event, onShown));
    discovery?.abort();
    if (party && host) party.end(S.over ? 'over' : 'left');
    else if (party && linkUp) party.leave();
    handles.splice(0).forEach(h => h.remove());
    if (party) {
      // Let the last messages go out before shutting down a transport the next screen may reuse.
      const close = new Promise(resolve => setTimeout(resolve, 300))
        .then(() => hostingTask).then(() => wire.close()).catch(() => {})
        .finally(() => { if (closingLinks.get(kind) === close) closingLinks.delete(kind); });
      closingLinks.set(kind, close);
    }
    party = null;
    linkUp = false;
    if (!host) delete game.link.conn;
  }

  // ── start ──
  function endToast() { if (!toast) return; toast = false; if (app.isConnected) next(); }
  wide = app.clientWidth >= 900;
  // the squares' size in pixels: the tiles' points are drawn at 10px and scaled to a quarter of a square - Android draws
  // no text under 8px, so on a narrow phone they grew over the letters (owner, 2026-09-27: "numbers should never overlap")
  const cells = new ResizeObserver(entries => {
    entries.forEach(e => { const el = e.target; el.style.setProperty('--cpx', ((el.offsetWidth - (n - 1)) / n).toFixed(2)); });
    invalidateDrag();
  });
  // Reopen the analysis directly, without finishing or starting a session (owner, 2026-11-26).
  if (archived) {
    paintEnd();
    return () => {
      if (closeMeaning) closeMeaning();
      if (closePoints) closePoints();
      cells.disconnect();
    };
  }
  let closeMoveDetail;
  app.addEventListener('lexling:fit', () => {
    fittedWidths = new WeakMap();
    fitMoveCards();
  });
  moveCards.addEventListener('click', e => {
    const card = e.target.closest('.mc');
    if (!card || e.target.closest('.mw, [data-points]')) return;
    const field = e.target.closest('.w, .msg, .bw');
    const scored = card.hasAttribute('data-move-points');
    if (scored && !field?.matches('.bw')) return;
    const copy = field?.querySelector('.mc-copy.clipped') || (!scored && card.querySelector('.mc-copy.clipped'));
    if (!copy) return;
    e.preventDefault();
    const title = t('tiles.match.move');
    const body = copy.parentElement.matches('.w:not(.quiet)') ? copy.textContent.toUpperCase() : copy.textContent;
    const { dlg, close } = openDialog(title, `<p class="tl-move-detail">${esc(body)}</p>`);
    dlg.setAttribute('aria-label', title);
    closeMoveDetail = () => { if (dlg.open) close(); };
  });
  const stopCheckViewport = watchCheckViewport(root, more, boardEl.parentElement);
  cells.observe(tb);
  const observedWidths = new WeakMap();
  const resize = new ResizeObserver(entries => {
    if (!app.isConnected) return resize.disconnect();
    let widthChanged = false;
    for (const { target, contentRect: { width } } of entries) {
      if (observedWidths.get(target) === width) continue;
      observedWidths.set(target, width);
      widthChanged = true;
    }
    if (!widthChanged) return;
    if ((app.clientWidth >= 900) !== wide && !S.over) { wide = !wide; paintMore(); }
    else fitMoveCards();
  });
  resize.observe(moveCards);
  resize.observe(app);
  window.addEventListener('scroll', invalidateDrag, true);
  window.addEventListener('resize', invalidateDrag);
  const viewport = window.visualViewport;
  if (viewport) {
    viewport.addEventListener('scroll', invalidateDrag);
    viewport.addEventListener('resize', invalidateDrag);
  }
  // the time a person takes: counted only while it is their turn on screen (the clock, per move or per game)
  document.addEventListener('visibilitychange', syncTurnClock);
  const tick = setInterval(() => {
    if (!app.isConnected) return clearInterval(tick);
    syncTurnClock();
    if (S.over || turnPaused() || (linked && (!localOpen || !netOk()))) return;
    if (thinking) paintThinkingTime();
    if (S.vote) {
      seeVote();
      // Only the host (or the shared device) closes the vote or times its mover out (owner, 2026-11-14).
      const elapsed = voteMs();
      if (!linked || host) {
        if (elapsed >= VOTE_MS) { act({ type: 'voteEnd', ms: elapsed }, true); return; }
      }
      paintVote();
    } else if (remote(S.turn)) {
      rememberTurnClock();
      paintLinkLine();
      paintClock();
      return;   // only the mover can run out of time on their phone
    } else {
      if (!myTurn() || document.visibilityState !== 'visible') return;
      rememberTurnClock();
    }
    paintClock();
    const T = S.rules.time;
    if (!T) return;
    if (!cpu(S.turn) && !S.vote && T.per === 'move' && turnMs() >= T.seconds * 1000) { quiet(); act({ type: 'timeout' }); }
  }, 1000);

  // just joined (the Join screen): "you are playing as …" for a moment (owner, 2026-09-27)
  joinedAs = !!game.link?.fresh;
  if (joinedAs) { delete game.link.fresh; setTimeout(() => { joinedAs = false; if (app.isConnected) paintOver(); }, 2600); }
  if (!S.over) countAchievements();
  if (linked && !S.over) startLink();
  if (S.over) finish(null, true);                         // never saved like this; a safeguard
  else if (!S.log.length && !game.toasted && !linked) {
    // who starts (drawn at random, or chosen on New game): a card over the board for 1.2 s or until the first tap
    game.toasted = true;
    putSave(game);
    toast = true;
    shown = solo;
    paintAll();
    setTimeout(endToast, TOAST_MS);
  } else next();
  if (document.fonts?.status === 'loading') document.fonts.ready.then(() => { if (app.isConnected) refit(); });

  lexReady.then(m => {
    if (!m || (!app.isConnected && !S.over)) return;
    const changed = lex !== m;
    lex = m;
    countAchievements();
    if (changed && say.isConnected) { paintSay(); paintMore(); }
  });

  document.addEventListener('keydown', onKey, true);   // before main.js's Esc-goes-back
  let stop = trackPlayTime();
  return () => {
    endStepWaiting = false;
    root.classList.remove('tiles-playing');
    cancelShuffle();
    finishMoveAnimation();
    stop();
    if (closeMeaning) closeMeaning();
    if (closePoints) closePoints();
    if (closeMoveDetail) closeMoveDetail();
    closeOptions?.();
    if (linked) { stopLink(); if (kind === 'bt' || kind === 'near') remindBt(); }
    document.removeEventListener('keydown', onKey, true);
    document.removeEventListener('visibilitychange', syncTurnClock);
    clearInterval(tick);
    clearTimeout(reactionTimer);
    clearReactionPops();
    cells.disconnect();
    resize.disconnect();
    stopCheckViewport();
    stopDrag();
    if (pinchFrame) cancelAnimationFrame(pinchFrame);
    window.removeEventListener('scroll', invalidateDrag, true);
    window.removeEventListener('resize', invalidateDrag);
    if (viewport) {
      viewport.removeEventListener('scroll', invalidateDrag);
      viewport.removeEventListener('resize', invalidateDrag);
    }
  };
}
