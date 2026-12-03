import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';

const { window } = new JSDOM('<meta name="theme-color"><div id="root"></div>', { url: 'https://lexling.test/' });
const { document } = window, root = document.querySelector('#root');
for (const key of ['window', 'document', 'location', 'navigator', 'localStorage', 'getComputedStyle']) {
  Object.defineProperty(globalThis, key, { configurable: true, value: window[key] });
}
let reduced = false;
globalThis.matchMedia = query => ({ matches: reduced && query === '(prefers-reduced-motion: reduce)', addEventListener() {} });
globalThis.ResizeObserver = class { observe() {} disconnect() {} };
window.HTMLElement.prototype.scrollTo = function () {};
window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
window.HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new window.Event('close')); };

const requests = [];
globalThis.fetch = async path => {
  if (/^https:\/\/(en|pl)\.wiktionary\.org\//.test(path)) return new Promise(resolve => requests.push(resolve));
  if (path === 'data/index.json') return { json: async () => ({ counts: { pl: 1, en: 1 }, dims: 1 }) };
  if (path.endsWith('/vocab.json')) return { json: async () => ({ words: [], hard: { idx: [], score: [] }, secret: [] }) };
  if (path.endsWith('/pool.json')) return { json: async () => ({ drop: [] }) };
  if (path.endsWith('/ac.bin')) return { arrayBuffer: async () => new ArrayBuffer(0) };
  if (path.endsWith('.txt')) return { text: async () => '' };
  assert.match(path, /^data\/(en|pl)\/tiles\.bin$/);
  const bytes = await readFile(new URL('../app/' + path, import.meta.url));
  return { arrayBuffer: async () => Uint8Array.from(bytes).buffer };
};

const { tilesGameScreen } = await import('../app/js/tiles-game.js');
const { settingsScreen } = await import('../app/js/screens.js');
const { ACCENTS, applyAccent, playerIcon } = await import('../app/js/ui.js');
const { settings, newGame: save, getSave, recordTilesEnd } = await import('../app/js/store.js');
const { apply, checkWord, loadTileWords, newGame, pass } = await import('../app/js/tiles.js');
const { setLang } = await import('../app/js/i18n.js');
const settle = () => new Promise(resolve => setImmediate(resolve));
let cleanup, count = 0;
const check = (actual, expected, name) => { assert.deepEqual(actual, expected, name); count++; };
const wordMove = (kind, p, w) => ({ kind, p, score: 5, words: [{ w, score: 5 }] });
const start = async (state, fields) => {
  if (cleanup) cleanup();
  const game = save({ mode: 'tiles', lang: 'en', state, toasted: true, ...fields });
  location.hash = '#/game/' + game.id;
  cleanup = await tilesGameScreen(root, game.id);
  await settle();
  return game.id;
};
const cards = () => [...root.querySelectorAll('.mcards .mc')].map(el => [el.classList[1], el.classList[2]]);

try {
  setLang('en');
  for (const n of [2, 3, 4]) {
    let state = newGame({ lang: 'en', players: Array.from({ length: n }, () => ({})), first: 0, seed: 1,
      rules: { open: true, rating: false } });
    for (let i = 0; i < n; i++) state = pass(state);
    await start(state);
    check(cards(), [['me', 'pc0'], ['them', 'pc' + (n - 1)]], `${n} players: own card first, last mover second`);

    // A vetoed move is recorded while the same player stays on turn.
    const rejected = wordMove('vetoed', 0, 'example');
    await start({ ...state, moves: [...state.moves, rejected] });
    check(cards(), n === 2 ? [['me', 'pc0'], ['them', 'pc1']] : [['me', 'pc0']],
      `${n} players: the latest move belongs to you`);
  }

  const state = newGame({ lang: 'en', players: [{}, {}], first: 0, seed: 1, rules: { open: true, rating: false } });
  await start({ ...state, moves: [wordMove('play', 0, 'example'), wordMove('play', 1, 'empty')] });
  const cardScore = side => {
    const card = root.querySelector(`.mc.${side}`);
    return [card.querySelector('.w').textContent, card.querySelector('button.pt').textContent];
  };
  check(cardScore('them'), ['empty 5', '5'], 'opponent single-word card shows inline points and the move total');
  check(cardScore('me'), ['example 5', '5'], 'own single-word card shows inline points and the move total');
  const variants = elements => [...elements].map(el => el.classList[1]);
  check(variants(root.querySelectorAll('.pb .player-star')), ['pc0', 'pc1'], 'scoreboard uses both seat colours');
  check(variants(root.querySelectorAll('.mcards .player-star')), ['pc0', 'pc1'], 'move cards use the same seat colours');
  root.querySelector('.ps[data-who="0"]').click();
  check(variants(root.querySelectorAll('.tl-panel-head .player-star')), ['pc0'], 'the History heading retains the seat colour');
  check([...root.querySelectorAll('.tl-hist .head span')].map(el => el.textContent), ['', 'played', 'pts'], 'single-player History omits the player column');
  const tenPlayers = { players: Array.from({ length: 10 }, () => ({})) };
  const css = await readFile(new URL('../app/css/app.css', import.meta.url), 'utf8');
  const container = document.createElement('div');
  container.innerHTML = tenPlayers.players.map((_, p) => playerIcon(tenPlayers, p)).join('');
  check(variants(container.children), tenPlayers.players.map((_, p) => 'pc' + p), 'Big board uses all ten seat classes');
  const images = [...css.matchAll(/\.player-star\.pc\d+\{--player-star:url\("([^"]+)"\)/g)].map(([, image]) => image);
  check(new Set(images).size, 10, 'all ten seats have distinct star images');
  const cpu = { players: [{ cpu: 'medium' }] };
  check(playerIcon(cpu, 0).includes('bot-level-icon'), true, 'computers keep their level icons');
  root.querySelector('.ps[data-who="0"]').click();
  const word = w => root.querySelector(`[data-definition="${w}"]`);
  const dialogs = () => [...document.querySelectorAll('dialog[open]')];
  const scoreDetail = () => [
    [...dialogs().at(-1).querySelectorAll('.tl-calc-word')].map(w => w.textContent),
    dialogs().at(-1).querySelector('.tl-calc-total strong').textContent,
  ];
  root.querySelector('.mc.me .who').click();
  check(scoreDetail(), [['EXAMPLE'], '5 pts'], 'the avatar opens recorded points on an old save without placements');
  dialogs()[0].querySelector('.gs-close').click();
  root.querySelector('.ps[data-who="0"]').click();
  root.querySelector('.tl-hist li[data-move-points] .w').click();
  check(scoreDetail(), [['EXAMPLE'], '5 pts'], 'the history row opens the same points window');
  dialogs()[0].querySelector('.gs-close').click();
  root.querySelector('.ps[data-who="0"]').click();
  root.querySelector('.tl-opts').click();
  check(variants(dialogs()[0].querySelectorAll('.tl-hist .who .player-star')), ['pc1', 'pc0'], 'all-player History keeps the player column');
  dialogs()[0].querySelector('.tl-hist [data-points="1"]').click();
  check(scoreDetail(), [['EMPTY'], '5 pts'], 'the Options history score opens its own points window');
  dialogs().at(-1).querySelector('.gs-close').dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  check(dialogs().map(d => d.classList.contains('tl-options')), [true], 'Escape closes the points window above Options');
  dialogs()[0].querySelector('.gs-close').click();

  const openOptions = () => { root.querySelector('.tl-opts').click(); return dialogs()[0]; };
  const selectedTab = dialog => dialog.querySelector('[aria-selected=true]').dataset.tab;
  let options = openOptions();
  options.querySelector('[data-tab=look]').click();
  options.querySelector('.op-content').scrollTop = 137;
  options.querySelector('.gs-close').click();
  options = openOptions();
  check([selectedTab(options), options.querySelector('#op-look').hidden, options.querySelector('.op-content').scrollTop],
    ['look', false, 137], 'Options reopens on the previous tab at the saved scroll position');

  const board = root.querySelector('.tl-board'), grid = board.querySelector('.tb');
  const page = document.documentElement;
  const initialLook = [settings.tilesBoardMaterial, settings.tilesBoardStyle, settings.tilesBonusLook];
  const initialPrefs = localStorage.getItem('wg.settings');
  page.dataset.boardMaterial = settings.tilesBoardMaterial;
  const initialClasses = grid.className;
  const pointer = (button, type, clientX = 0) => {
    const event = new window.MouseEvent(type, { bubbles: type !== 'pointerleave', clientX });
    Object.assign(event, { pointerId: 1, isPrimary: true, pointerType: 'touch' });
    button.dispatchEvent(event);
  };
  const click = button => button.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
  const waitForHold = () => new Promise(resolve => setTimeout(resolve, 320));
  const previewing = () => options.classList.contains('appearance-preview') && board.classList.contains('appearance-preview');
  const savedLook = () => [settings.tilesBoardMaterial, settings.tilesBoardStyle, settings.tilesBonusLook];
  const material = options.querySelector('[data-board-choice=oak]');
  const colour = options.querySelector('[data-key=tilesBoardStyle][data-v=muted]');
  const bonus = options.querySelector('[data-bonus-look=grey]');
  for (const [swatch, rendered, release] of [
    [material, () => page.dataset.boardMaterial === 'oak', 'pointerup'],
    [colour, () => grid.classList.contains('muted'), 'pointercancel'],
    [bonus, () => grid.classList.contains('bonus-grey'), 'pointerleave'],
  ]) {
    pointer(swatch, 'pointerdown');
    await waitForHold();
    check([previewing(), rendered(), savedLook()], [true, true, initialLook], 'holding a swatch previews its appearance');
    pointer(swatch, release);
    click(swatch);
    check([previewing(), grid.className, page.dataset.boardMaterial, savedLook(), options.open],
      [false, initialClasses, initialLook[0], initialLook, true], 'ending a hold restores the board and suppresses selection');
  }
  check(localStorage.getItem('wg.settings'), initialPrefs, 'previews do not write preferences');
  pointer(bonus, 'pointerdown');
  pointer(bonus, 'pointermove', 12);
  await waitForHold();
  pointer(bonus, 'pointerup');
  click(bonus);
  check([previewing(), savedLook()], [false, initialLook], 'a horizontal swipe cancels the hold and does not select');
  pointer(bonus, 'pointerdown');
  pointer(bonus, 'pointerup');
  click(bonus);
  check([settings.tilesBonusLook, grid.classList.contains('bonus-grey'), bonus.getAttribute('aria-pressed')],
    ['grey', true, 'true'], 'a tap still selects the bonus look');
  options.querySelector(`[data-bonus-look="${initialLook[2]}"]`).click();
  options.querySelector('.gs-close').click();

  word('example').click();
  const [dlg] = dialogs();
  check(dlg.querySelector('.def-loading').textContent.trim(), 'Loading meaning…', 'loading appears in the click handler');
  word('example').click();
  word('empty').click();
  await settle();
  check([dialogs().length, dialogs()[0] === dlg, requests.length], [1, true, 1], 'additional taps are ignored while the request is pending');
  requests[0]({ ok: true, json: async () => ({ en: [{ definitions: [{ definition: 'A sample.' }] }] }) });
  await settle();
  check([dlg.querySelector('.def-loading'), dlg.querySelector('li').textContent, dlg.querySelector('[data-meaning-search]').hidden],
    [null, 'A sample.', true], 'the same popup shows the definition without a search button');
  check([dlg.getAttribute('aria-label'), dlg.querySelector('.def-tiles').textContent], ['Meaning', 'EXAMPLE'],
    'a found definition stays under the tiled word');
  dlg.querySelector('.gs-close').click();

  word('example').click();
  await settle();
  check([dialogs()[0].querySelector('li').textContent, requests.length], ['A sample.', 1], 'opening again uses the cached result');
  dialogs()[0].querySelector('.gs-close').click();

  word('empty').click();
  await settle();
  requests[1]({ status: 404 });
  await settle();
  const opened = [];
  window.open = (...args) => opened.push(args);
  const search = () => dialogs()[0].querySelector('[data-meaning-search]');
  check([dialogs()[0].querySelector('.word-meaning p').textContent, search().textContent, search().getAttribute('aria-label'), search().title, search().hidden],
    ['No meaning found in the dictionary', '', 'Search the web', 'Search the web', false], 'the empty result replaces loading with a search button');
  check(opened.length, 0, 'an empty result does not open the browser');
  search().click();
  check(opened.pop(), ['https://www.google.com/search?q=define+empty', '_blank', 'noopener'], 'the English search opens in a browser tab');
  cleanup();
  cleanup = null;
  check(dialogs().length, 0, 'leaving Tiles closes the meaning popup');

  setLang('pl');
  const plState = newGame({ lang: 'pl', players: [{}, {}], first: 0, seed: 1, rules: { open: true, rating: false } });
  await start({ ...plState, moves: [wordMove('play', 1, 'żółć')] }, { lang: 'pl' });
  options = openOptions();
  check([selectedTab(options), options.querySelector('.op-content').scrollTop], ['history', 0], 'a new game starts on History');
  options.querySelector('.gs-close').click();
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
  word('żółć').click();
  check([dialogs()[0].querySelector('.word-meaning p').textContent, search().hidden, requests.length],
    ['Brak połączenia z internetem', true, 2], 'the offline message appears without a lookup or search button');
  delete navigator.onLine;
  window.dispatchEvent(new window.Event('online'));
  check([search().getAttribute('aria-label'), search().hidden], ['Szukaj w sieci', false], 'reconnecting reveals the Polish search button');
  window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android',
    Plugins: { AppUpdate: { openUrl: async args => opened.push(args) } } };
  search().click();
  const plUrl = 'https://www.google.com/search?q=%C5%BC%C3%B3%C5%82%C4%87+znaczenie';
  check(opened.pop(), { url: plUrl }, 'Android sends the encoded Polish query to the external-browser bridge');
  delete window.Capacitor;
  dialogs()[0].querySelector('.gs-close').click();

  word('żółć').click();
  await settle();
  requests[2]({ ok: false, status: 503 });
  await settle();
  check(search().hidden, false, 'a failed request while online offers search');
  window.pywebview = { api: { open_url: url => opened.push(url) } };
  search().click();
  check(opened.pop(), plUrl, 'Windows sends the search URL to the default-browser bridge');
  delete window.pywebview;
  dialogs()[0].querySelector('.gs-close').click();
  root.querySelector('[data-open=check]').click();
  const checker = root.querySelector('.tl-check');
  checker.querySelector('input').value = 'żółć';
  checker.querySelector('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  checker.querySelector('.mean-slot button').click();
  await settle();
  requests[3]({ status: 404 });
  await settle();
  check([dialogs()[0].getAttribute('aria-label'), dialogs()[0].querySelector('.def-tiles').textContent,
    dialogs()[0].querySelector('.def-result').textContent, opened.length],
    ['Znaczenie', 'ŻÓŁĆ', 'Brak znaczenia w słowniku', 0], 'Check Word opens the same meaning window without navigating away');
  setLang('en');

  await start({ ...state, moves: [{ kind: 'pass', p: 0 }, { kind: 'swap', p: 1, n: 2 }] });
  root.querySelector('.mc.me .w').click();
  root.querySelector('.mc.them .w').click();
  check(dialogs().length, 0, 'pass and exchange cards have no points window');

  await start({ ...state, moves: [{ kind: 'play', p: 1, bingo: true, score: 79,
    words: [{ w: 'letters', score: 11 }, { w: 'students', score: 18 }] }] });
  check(cardScore('them'), ['letters 61 + students 18', '79'], 'main word gets the bingo even when the cross-word is longer');

  const box = root.querySelector('.mc.them .w');
  const copy = box.querySelector('.mc-copy');
  const fontSize = () => parseFloat(box.style.fontSize) || 19;
  let lines = () => fontSize() > 15 ? 3 : 2;
  Object.defineProperties(box, { clientWidth: { value: 100 }, clientHeight: { value: 50 } });
  Object.defineProperties(copy, {
    scrollWidth: { value: 100 },
    scrollHeight: { get: () => Math.ceil(lines() * fontSize() * 1.2) },
  });
  const computed = globalThis.getComputedStyle;
  const fit = () => {
    Object.defineProperty(globalThis, 'getComputedStyle', { value: element => element === box
      ? { fontSize: '19px', get lineHeight() { return fontSize() * 1.2 + 'px'; } }
      : computed(element) });
    try { root.firstElementChild.dispatchEvent(new window.Event('lexling:fit')); }
    finally { Object.defineProperty(globalThis, 'getComputedStyle', { value: computed }); }
  };
  fit();
  check([box.style.fontSize, copy.classList.contains('clipped')], ['15px', false], 'shrink just enough for two lines');
  lines = () => 3;
  fit();
  check([box.style.fontSize, copy.style.getPropertyValue('--move-lines')], ['11px', '2'], 'clamp after reaching the readable minimum');
  copy.click();
  check(scoreDetail(), [['LETTERS', 'STUDENTS'], '79 pts'], 'tapping the clipped text shows both words and total');
  dialogs()[0].querySelector('.gs-close').click();
  root.querySelector('.mc.them button.pt').click();
  check(scoreDetail(), [['LETTERS', 'STUDENTS'], '79 pts'], 'the score button reveals the same words and total');
  dialogs()[0].querySelector('.gs-close').click();
  lines = () => 2;
  fit();
  check([box.style.fontSize, copy.classList.contains('clipped'), box.querySelector('.mc-show')],
    ['', false, null], 'a wider layout restores the preferred size and removes the reveal button');
  cleanup();
  cleanup = null;

  const dict = await loadTileWords('en');
  const oldStart = newGame({ lang: 'en', players: [{}, { cpu: 'easy' }], first: 0, seed: 1,
    words: dict.tag - 1, rules: { undo: true, rating: false } });
  const oldAction = { type: 'place', placed: [{ r: 7, c: 7, ch: 'x' }, { r: 7, c: 8, ch: 'y' }] };
  const oldPlay = apply(oldStart, oldAction, w => w === 'xy');
  const stale = JSON.parse(JSON.stringify(pass(oldPlay)));
  const id = await start(stale);
  check(checkWord(dict, 'en', 'xy').ok, false, 'the current graph lacks the saved word');
  check([cardScore('me'), root.querySelectorAll('.tb .t.last').length], [['xy 24', '24'], 2],
    'a mismatched save opens with the old move and score');
  root.querySelector('[data-act=pass]').click();
  root.querySelector('[data-act=passYes]').click();
  check(getSave(id).state.moves, [...stale.moves, { p: 0, kind: 'pass' }], 'the resumed game can make a new move');
  root.querySelector('[data-act=undo]').click();
  check([getSave(id).state.moves, getSave(id).state.cells, getSave(id).state.words], [stale.moves, stale.cells, stale.words],
    'Undo after a resumed move preserves the saved board, history and tag');
  const botStart = newGame({ lang: 'en', players: [{ cpu: 'easy' }, {}], first: 0, seed: 1, rules: { rating: false } });
  const botMove = apply(botStart, oldAction, () => true);
  await start(botMove);
  root.querySelector('.mc.them .bot-level-icon').click();
  check([[...dialogs()[0].querySelectorAll('.tl-calc-face')].map(l => l.textContent).join(''),
    dialogs()[0].querySelector('.tl-calc-total strong').textContent], ['XY', '24 pts'], 'the computer avatar opens the played tile breakdown');
  dialogs()[0].querySelector('.gs-close').click();
  const challengeStart = newGame({ lang: 'en', players: [{}, {}], first: 0, seed: 1,
    words: dict.tag - 1, rules: { open: true, check: 'challenge', rating: false } });
  const suspended = apply(challengeStart, oldAction, () => true);
  const challengeId = await start(suspended);
  const resumed = getSave(challengeId);
  check([resumed.state.pending, resumed.state.moves, root.querySelector('[data-act=challenge]')],
    [null, suspended.moves, null], 'an open challenge on the missing dictionary leaves the old word where it was');
  const current = apply(resumed.state, { type: 'place', placed: [{ r: 6, c: 7, ch: 'u' }] }, () => true);
  await start(current, { dictionary: JSON.parse(JSON.stringify(resumed.dictionary)) });
  check(!!root.querySelector('[data-act=challenge]'), true, 'a move played on the new dictionary remains challengeable after resume');
  cleanup();
  cleanup = null;

  const replayState = apply({ ...state, racks: [[...'catsren'], state.racks[1]] },
    { type: 'place', placed: [{ r: 7, c: 7, ch: 'a' }, { r: 7, c: 8, ch: 't' }] }, () => true);
  const interval = globalThis.setInterval, timeout = globalThis.setTimeout, now = Date.now;
  let clock;
  try {
    globalThis.setTimeout = (fn, delay, ...args) => delay === 60 ? undefined : timeout(fn, delay, ...args);
    globalThis.setInterval = (fn, delay, ...args) => {
      if (delay === 1000) clock ??= fn;
      return interval(fn, delay, ...args);
    };
    const begun = now();
    Date.now = () => begun;
    await start(newGame({ lang: 'en', players: [{ name: 'Ola' }, { name: 'Ada' }, { name: 'Bot', cpu: 'medium' }],
      first: 2, seed: 1, rules: { open: true, rating: false } }));
    const botTimer = root.querySelector('.mc-thinking [role=timer]');
    const thinkingStatus = root.querySelector('.mc-thinking .mc-thinking-status');
    check([...thinkingStatus.children].map(el => el.className), ['msg', 'tl-dots', 'tl-thinking-time'],
      'thinking text, dots and timer stay in one cell outside the score and badge tracks');
    check(botTimer.textContent, '0:00', 'a computer turn starts at zero');
    Date.now = () => begun + 61001;
    clock();
    check([root.querySelector('.mc-thinking [role=timer]') === botTimer, botTimer.textContent], [true, '1:01'],
      'the computer timer uses elapsed turn time and updates in place');
  } finally {
    globalThis.setInterval = interval;
    globalThis.setTimeout = timeout;
    Date.now = now;
  }

  cleanup();
  cleanup = null;
  const done = save({ mode: 'tiles', lang: 'en', state: apply(replayState, { type: 'end' }) });
  recordTilesEnd(done);
  location.hash = '#/result/' + done.id;
  const animations = [];
  window.HTMLElement.prototype.animate = function (frames, timing) { animations.push([+this.dataset.i, timing.delay]); };
  cleanup = await tilesGameScreen(root, done.id, true);
  check(variants(root.querySelectorAll('.tl-fs .player-star')), ['pc0', 'pc1'], 'the two-player result uses the same seat colours');
  root.querySelector('.tl-summary-words').click();
  check([[...dialogs()[0].querySelectorAll('.tl-calc-face')].map(l => l.textContent).join(''),
    dialogs()[0].querySelector('.tl-calc-total strong').textContent], ['AT', '4 pts'], 'the result history opens reconstructed tile points');
  dialogs()[0].querySelector('.gs-close').click();
  const step = key => root.querySelector(`[data-step=${key}]`).click();
  const replayTiles = () => root.querySelectorAll('.tl-final .tb .t').length;
  root.querySelector('[data-replay]').click();
  check(replayTiles(), 0, 'replay starts on an empty board');
  step('next');
  check([replayTiles(), animations], [2, [[112, 0], [113, 65]]], 'first replay move lands the tiles in order');
  step('first');
  reduced = true;
  step('next');
  check([replayTiles(), animations.length], [2, 2], 'reduced motion paints the same move without animations');
  cleanup();
  cleanup = null;
  const star = () => document.documentElement.style.getPropertyValue('--player-star');
  const starUrl = accent => `url("../img/player/star-${accent}.webp")`;
  for (const accent of Object.keys(ACCENTS)) {
    const asset = await readFile(new URL(`../app/img/player/star-${accent}.webp`, import.meta.url));
    check(asset.toString('ascii', 8, 12), 'WEBP', `${accent} has a WebP star`);
  }
  settings.accent = 'constructor';
  applyAccent();
  check(star(), starUrl('orange'), 'an unknown accent falls back to orange');

  for (const [lang, credit] of [['en', 'Wiktionary, CC BY-SA'], ['pl', 'Wikisłownik, CC BY-SA']]) {
    setLang(lang);
    await settingsScreen(root, null, () => {});
    root.querySelector('[data-accent="slate"]').click();
    check(star(), starUrl('slate'), 'the Settings swatch updates the star immediately');
    for (const theme of ['light', 'dark']) {
      root.querySelector(`[data-k="theme"][data-v="${theme}"]`).click();
      check([document.documentElement.dataset.theme, star()], [theme, starUrl('slate')], `the same slate star is used in ${theme}`);
    }
    check(root.querySelector('[data-section=about] [href="https://www.wiktionary.org/"]').textContent, credit,
      `${lang}: the credit is linked in About`);
  }
} finally {
  if (cleanup) cleanup();
  window.close();
}
console.log(`Tiles move cards and meanings: ${count} checks passed`);
