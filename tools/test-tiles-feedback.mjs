// Live validation rendering and controls without a browser (owner, 2026-11-20).
// Run: node tools/test-tiles-feedback.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const stored = new Map();
globalThis.localStorage = { getItem: k => stored.get(k) ?? null, setItem: (k, v) => stored.set(k, v) };
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
globalThis.window = { addEventListener() {} };
const element = () => ({
  innerHTML: '', attrs: {}, classes: new Set(),
  get textContent() { return this.innerHTML.replace(/<[^>]*>/g, ''); },
  setAttribute(k, v) { this.attrs[k] = v; },
  removeAttribute(k) { delete this.attrs[k]; },
  querySelector() { return null; },
  get classList() { return { toggle: (k, on) => on ? this.classes.add(k) : this.classes.delete(k) }; },
});
globalThis.document = { documentElement: {}, addEventListener() {}, createRange: () => ({}), createElement: element };
const { t, esc, setLang } = await import('../app/js/i18n.js');
const { newGame, placementError, wordsMade, checkMove, canApprove, canExchange, apply } = await import('../app/js/tiles.js');
const { boardInner } = await import('../app/js/tiles-game.js');
const source = readFileSync(new URL('../app/js/tiles-game.js', import.meta.url), 'utf8');
const fn = name => source.match(new RegExp(`  function ${name}\\([^\\n]*\\) \\{[\\s\\S]*?\\n  \\}`))[0];
let passed = 0;
const check = (name, actual, expected) => { assert.deepEqual(actual, expected, name); passed++; };
const css = readFileSync(new URL('../app/css/app.css', import.meta.url), 'utf8');
check('valid and invalid tiles share a 2 px outline from the face to the tile base',
  /\.tb \.t\.new:not\(\.hint\):not\(\.drop\)::before,\.tb \.t\.bad:not\(\.hint\):not\(\.drop\)::before\{\s*content:"";position:absolute;top:0;right:0;bottom:calc\(-1 \* var\(--tile-depth,0px\)\);left:0;\s*border:2px solid var\(--ring\);border-radius:inherit/.test(css), true);
check('raised tiles share their lift and outline depth',
  /\.tb\.raised \.t:not\(\.hint\)\{[^}]*--tile-depth:calc\(var\(--cs\) \* \.16\);top:calc\(-1 \* var\(--tile-depth\)\)/.test(css), true);
const draft = word => [...word].map((ch, slot) => ({ r: 7, c: 7 + slot, ch, slot }));
const button = c => c.dock.innerHTML.match(/<button[^>]*data-act="play"[^>]*>[\s\S]*?<\/button>/)[0];

for (const lang of ['en', 'pl']) {
  setLang(lang);
  const c = {
    S: { ...newGame({ lang, players: [{}, {}], first: 0, seed: 12 }), racks: [[...'atx'], [...'cat']] },
    shown: 0, solo: 0, mode: 'play', draft: [], stashedDraft: null, placedOnce: true, sel: -1, msg: null,
    myTurn: () => c.active && !c.S.vote, waitingMove: () => false, active: true, placedOf: () => c.draft,
    placementError, wordsMade, checkMove, isWord: w => w === 'at', canApprove, canExchange,
    t, esc, document, ERR: { line: 'tiles.err.line', gap: 'tiles.err.gap', alone: 'tiles.err.touch', centre: 'tiles.err.centre', single: 'tiles.err.single' },
    moveError: element(), say: element(), dock: element(), reactionLink: null,
    nameOf: () => 'You', whoCell: () => '<span class="who"><svg></svg></span>',
    lastMove: () => -1, thinking: false, linked: false, fresh: null, linkHtml: '',
    sendDraft() {}, paintThinkingTime() {}, remote: p => p !== c.solo, linkLine: () => '<p class="mc-link"></p>',
    cardWords: words => words.map(x => x.w).join(', '), hintMark: () => '', hintPaid: 0,
    ICON: {}, hintsOn: () => false, canUndo: false, moveCardsDirty: false,
    paintMoveCards(mine, theirs, bag) {
      c.say.innerHTML = `<div class="mcards">${mine}${theirs}</div><p class="mc-bag">${bag}</p>`;
    },
  };
  runInNewContext(fn('judge') + fn('cardText') + fn('paintSay') + fn('paintDock'), c);
  c.paintSay();
  const neutral = c.say.innerHTML;
  check(`${lang}: initial prompt is translated`, neutral.includes(t('tiles.placeCentre')), true);
  check(`${lang}: no error without a draft`, c.moveError.classes.has('visible'), false);
  check(`${lang}: no draft disables PLAY`, button(c).includes(' disabled'), true);

  for (const [name, tiles, key] of [
    ['single', draft('a'), 'single'],
    ['off centre', draft('at').map(d => ({ ...d, r: 0 })), 'centre'],
    ['gap', draft('at').map((d, i) => ({ ...d, c: 7 + i * 2 })), 'gap'],
    ['not in a line', draft('at').map((d, i) => ({ ...d, r: 7 + i })), 'line'],
    ['unknown word', draft('ax'), 'unknown'],
  ]) {
    c.draft = tiles;
    c.paintSay();
    const res = c.judge();
    check(`${lang}/${name}: invalid move keeps the neutral prompt`, c.say.innerHTML, neutral);
    check(`${lang}/${name}: note fades in`, c.moveError.classes.has('visible'), true);
    check(`${lang}/${name}: note is accessible`, c.moveError.attrs['aria-hidden'], 'false');
    check(`${lang}/${name}: translated explanation`, c.moveError.innerHTML.includes(t(`tiles.err.${key}`, { w: 'AX' })), true);
    check(`${lang}/${name}: PLAY disabled and linked to the note`, /aria-describedby="tl-move-error" disabled/.test(button(c)), true);
    check(`${lang}/${name}: error is not repeated inside PLAY`, button(c).includes('<small'), false);
    const board = boardInner(c.S, { draft: tiles, bad: res.error !== 'word', badWords: res.bad ?? [] });
    check(`${lang}/${name}: bad tiles remain marked on the board`, /class="t [^"]*bad/.test(board), true);
  }

  // Correction removes the note and enables the score preview; recall restores onboarding.
  c.draft = draft('at'); c.paintSay();
  check(`${lang}: corrected move fades the note out`, c.moveError.classes.has('visible'), false);
  check(`${lang}: corrected move hides stale error from accessibility`, c.moveError.attrs['aria-hidden'], 'true');
  check(`${lang}: corrected move enables PLAY with score`, !button(c).includes(' disabled') && button(c).includes('class="num"'), true);
  c.draft = []; c.paintSay();
  check(`${lang}: recall restores the neutral prompt`, c.say.innerHTML, neutral);

  // One placed tile can make more than one invalid word through existing tiles.
  const empty = c.S;
  c.S = apply(empty, { type: 'place', placed: draft('at') }, c.isWord);
  c.S.cells[6 * 15 + 6] = { ch: 't', by: 0 };
  c.draft = [{ r: 7, c: 6, ch: 'c', slot: 0 }]; c.paintSay();
  check(`${lang}: names both invalid words`, c.moveError.textContent, `✕ ${t('tiles.err.unknown', { w: 'CAT, TC' })}`);
  c.draft = []; c.paintSay();
  check(`${lang}: clears the invalid words on recall`, c.moveError.textContent, '');
  c.S = empty;

  // The online turn line and the waiting card are both visible.
  c.linked = true; c.reactionLink = element(); c.active = false; c.S.turn = 1; c.paintSay();
  check(`${lang}: remote turn keeps the live line alongside the picker`, c.reactionLink.innerHTML, '<p class="mc-link"></p>');
  check(`${lang}: remote turn shows a waiting message`, c.say.innerHTML.includes(t('tiles.say.waiting')), true);
  c.lastMove = predicate => predicate(0) ? 0 : -1;
  c.moveCard = () => '<div class="mc me">previous move</div>';
  c.paintSay();
  check(`${lang}: remote turn keeps my previous move`, c.say.innerHTML.includes('previous move'), true);
  c.linked = false; c.reactionLink = null; c.active = true; c.S.turn = 0; c.lastMove = () => -1;

  c.draft = draft('ax'); c.paintSay();
  c.active = false; c.paintSay();
  check(`${lang}: another player's turn hides the error`, c.moveError.classes.has('visible'), false);
  check(`${lang}: another player's turn disables PLAY`, button(c).includes(' disabled'), true);
  c.active = true;

  // Human-only approval remains an action rather than disabling the approval button.
  c.S.rules.wordsVote = true;
  c.S.players[1].cpu = 'medium'; c.paintSay();
  check(`${lang}: a computer cannot approve an unknown word`, button(c).includes(' disabled'), true);
  delete c.S.players[1].cpu;
  c.draft = draft('ax'); c.paintSay();
  check(`${lang}: approval note uses dictionary explanation`, c.moveError.innerHTML.includes(t('tiles.approval.unknown', { w: 'AX' })), true);
  check(`${lang}: eligible unknown word enables Ask for approval`, !button(c).includes(' disabled') && button(c).includes(t('tiles.approval.ask')), true);
  c.S = apply(c.S, { type: 'place', placed: c.draft }, c.isWord);
  c.paintSay();
  check(`${lang}: actual proposal opens a vote`, !!c.S.vote, true);
  check(`${lang}: vote hides validation and dock`, [c.moveError.classes.has('visible'), c.dock.innerHTML], [false, '']);
}
console.log(`all ${passed} tiles feedback tests passed`);
