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
  if (path.endsWith('/vocab.json')) return { json: async () => ({
    words: ['apple', 'quiz', 'cat'], hard: { idx: [], score: [] }, secret: [],
  }) };
  if (path.endsWith('/pool.json')) return { json: async () => ({ drop: [] }) };
  if (path.endsWith('/ac.txt')) return { text: async () => 'apple\ncat\nquiz' };
  if (path.endsWith('/ac.bin')) return { arrayBuffer: async () => new Uint32Array([0, 2, 1]).buffer };
  if (path.endsWith('.txt')) return { text: async () => '' };
  assert.match(path, /^data\/(en|pl)\/tiles\.bin$/);
  const bytes = await readFile(new URL('../app/' + path, import.meta.url));
  return { arrayBuffer: async () => Uint8Array.from(bytes).buffer };
};

const { tilesGameScreen } = await import('../app/js/tiles-game.js');
const { settingsScreen } = await import('../app/js/screens.js');
const { ACCENTS, applyAccent, playerIcon, meaningButton, wordLink, openMeaningDialog } = await import('../app/js/ui.js');
const { settings, newGame: save, getSave, recordTilesEnd } = await import('../app/js/store.js');
const { apply, checkWord, loadTileWords, newGame, pass } = await import('../app/js/tiles.js');
const { findMoves } = await import('../app/js/tiles-moves.js');
const { setLang, t } = await import('../app/js/i18n.js');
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

  const state = newGame({ lang: 'en', players: [{ iconShape: 'cat' }, {}], first: 0, seed: 1, rules: { open: true, rating: false } });
  state.players[0].iconColor = 'olive'; // A game saved before the palette changed.
  await start({ ...state, moves: [wordMove('play', 0, 'example'), wordMove('play', 1, 'empty')] });
  const cardScore = side => {
    const card = root.querySelector(`.mc.${side}`);
    return [card.querySelector('.w').textContent, card.querySelector('button.pt').textContent];
  };
  check(cardScore('them'), ['empty 5', '5'], 'opponent single-word card shows inline points and the move total');
  check(cardScore('me'), ['example 5', '5'], 'own single-word card shows inline points and the move total');
  const variants = elements => [...elements].map(el => el.classList[1]);
  const icons = elements => [...elements].map(el => [el.dataset.playerShape, el.dataset.playerColor]);
  const players = [['cat', 'lime'], ['star', undefined]];
  check(icons(root.querySelectorAll('.pb .player-icon')), players, 'scoreboard migrates the saved icon colour and shows the legacy star');
  check(icons(root.querySelectorAll('.mcards .player-icon')), players, 'move cards use the same icons');
  root.querySelector('.ps[data-who="0"]').click();
  check(icons(root.querySelectorAll('.tl-panel-head .player-icon')), [players[0]], 'the History heading retains the chosen icon');
  check([...root.querySelectorAll('.tl-hist .head span')].map(el => el.textContent), ['', 'played', 'pts'], 'single-player History omits the player column');
  const tenPlayers = { players: Array.from({ length: 10 }, () => ({})) };
  const css = await readFile(new URL('../app/css/app.css', import.meta.url), 'utf8');
  const container = document.createElement('div');
  container.innerHTML = tenPlayers.players.map((_, p) => playerIcon(tenPlayers, p)).join('');
  check(variants(container.children), tenPlayers.players.map((_, p) => 'pc' + p), 'Big board uses all ten seat classes');
  const starRules = [...css.matchAll(/^(\.player-star[^{}=]*\[data-player-color=[^{}]+)\{--player-star:url\("\.\.\/img\/player\/star-(\w+)\.webp"\)/gm)];
  const matchingStars = icon => starRules.filter(([, selector]) => icon.matches(selector)).map(([, , colour]) => colour);
  check([...container.children].map(matchingStars), ['green', 'violet', 'pink', 'pearl', 'amber', 'teal', 'caramel', 'blue', 'lime', 'red'].map(colour => [colour]),
    'all ten seats have the expected fallback stars');
  container.innerHTML = Object.keys(ACCENTS).map(iconColor => playerIcon({ players: [{ iconColor }] }, 0)).join('');
  check([...container.children].map(matchingStars), Object.keys(ACCENTS).map(colour => [colour]),
    'all explicit star colours override the seat fallback');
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
  root.querySelector('.game-options-button').click();
  check(icons(dialogs()[0].querySelectorAll('.tl-hist .who .player-icon')), [players[1], players[0]], 'all-player History keeps the player icons');
  dialogs()[0].querySelector('.tl-hist [data-points="1"]').click();
  check(scoreDetail(), [['EMPTY'], '5 pts'], 'the Options history score opens its own points window');
  dialogs().at(-1).querySelector('.gs-close').dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  check(dialogs().map(d => d.classList.contains('game-options')), [true], 'Escape closes the points window above Options');
  dialogs()[0].querySelector('.gs-close').click();

  const openOptions = () => { root.querySelector('.game-options-button').click(); return dialogs()[0]; };
  const selectedTab = dialog => dialog.querySelector('[aria-selected=true]').dataset.tab;
  let options = openOptions();
  const keyTab = key => options.querySelector('[aria-selected=true]').dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  for (const [key, tab] of [['ArrowLeft', 'sound'], ['ArrowRight', 'history'], ['End', 'sound'], ['Home', 'history'], ['End', 'sound']]) {
    keyTab(key);
    check([selectedTab(options), document.activeElement.dataset.tab], [tab, tab], key + ' selects and focuses the Tiles tab');
  }
  const sound = options.querySelector('#op-sound');
  check([sound.hidden, sound.querySelector('h2').textContent, !!sound.querySelector('h2 svg')], [false, 'Sound', true], 'Sound opens with its heading and icon');
  const sliders = [...sound.querySelectorAll('input[type=range]')];
  check(sliders.map(input => input.labels[0].textContent), ['Overall volume', 'Moves', 'Points', 'Buttons', 'Results', 'Achievements'], 'Sound includes the shared volume controls');
  const otherSounds = sound.querySelector('.sound-kinds');
  const summary = otherSounds.querySelector('summary');
  check([summary.textContent, otherSounds.open, otherSounds.querySelectorAll('input[type=range]').length],
    ['Other sounds', false, 5], 'the five kind sliders start collapsed');
  summary.click();
  check(otherSounds.open, true, 'Other sounds expands in Options');
  const setLevel = (slider, value) => {
    slider.value = value;
    slider.dispatchEvent(new window.Event('input', { bubbles: true }));
    slider.dispatchEvent(new window.Event('change', { bubbles: true }));   // saved on release
  };
  const levels = [35, 40, 45, 50, 55, 60];
  sliders.forEach((slider, i) => setLevel(slider, levels[i]));
  const storedPrefs = JSON.parse(localStorage.getItem('wg.settings'));
  check(sliders.map(input => storedPrefs[input.dataset.soundVolume]), levels, 'all six sliders save from Options');
  check(sliders.map(input => input.nextElementSibling.textContent), levels.map(level => level + '%'), 'Options readouts follow the sliders');
  const soundToggle = sound.querySelector('[data-toggle=sound]');
  const vibration = sound.querySelector('[data-toggle=vibration]');
  soundToggle.click();
  check(sliders.every(input => input.disabled), true, 'switching sound off disables all sliders');
  vibration.click();
  check([settings.sound, settings.vibration, vibration.getAttribute('aria-checked')], [false, false, 'false'], 'vibration can still be switched independently');
  vibration.click();
  soundToggle.click();
  check(sliders.every(input => !input.disabled), true, 'switching sound on enables all sliders');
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

  const opened = [];
  window.open = (...args) => opened.push(args);
  word('example').click();
  const [dlg] = dialogs();
  check(dlg.querySelector('.def-loading').textContent.trim(), 'Loading meaning…', 'loading appears in the click handler');
  word('example').click();
  word('empty').click();
  await settle();
  check([dialogs().length, dialogs()[0] === dlg, requests.length], [1, true, 1], 'additional taps are ignored while the request is pending');
  requests[0]({ ok: true, json: async () => ({ en: [{ definitions: [{ definition: 'A sample.' }] }] }) });
  await settle();
  check([dlg.querySelector('.def-loading'), dlg.querySelector('li').textContent, dlg.querySelector('[data-meaning-dictionary]'), opened.length],
    [null, 'A sample.', null, 0], 'a found definition stays in the app');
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
  const dictionary = () => dialogs()[0].querySelector('[data-meaning-dictionary]');
  const enUrl = 'https://en.wiktionary.org/wiki/empty';
  check([dialogs()[0].querySelector('.def-result p').textContent, dictionary().textContent, dictionary().value, dictionary().hidden],
    ['No definition in the app.', 'Open in dictionary', enUrl, false], 'a missing English definition shows the dictionary button');
  check(opened.splice(0), [[enUrl, '_blank', 'noopener']], 'an explicit lookup opens English Wiktionary directly');
  dictionary().click();
  check(opened.pop(), [enUrl, '_blank', 'noopener'], 'the dictionary button can reopen the entry');
  cleanup();
  cleanup = null;
  check(dialogs().length, 0, 'leaving Tiles closes the meaning popup');

  const historyFrames = [];
  window.requestAnimationFrame = cb => historyFrames.push(cb);
  const afterHistoryFrame = async () => {
    historyFrames.splice(0).forEach(cb => cb());
    await new Promise(resolve => setTimeout(resolve, 0));
  };
  await start({ ...state, moves: Array.from({ length: 60 }, (_, i) => wordMove('play', i % 2, 'example')) });
  options = openOptions();
  const moveIds = el => [...el.querySelectorAll('.tl-hist [data-points]')].map(b => +b.dataset.points);
  const shown = moveIds(options);
  check(shown.length > 0 && shown.length < 60 && shown[0] === 59, true, 'long History opens with its newest rows');
  await afterHistoryFrame();
  check(moveIds(options), Array.from({ length: 60 }, (_, i) => 59 - i), 'the remaining moves appear in order after the first frame');
  options.querySelector('.op-content').scrollTop = 850;
  options.querySelector('.gs-close').click();
  options = openOptions();
  check([moveIds(options).length, options.querySelector('.op-content').scrollTop], [60, 850], 'reopening restores deep History scroll');
  options.querySelector('.op-content').scrollTop = 0;
  options.querySelector('.gs-close').click();
  options = openOptions();
  options.querySelector('[data-filter="0"]').click();
  await afterHistoryFrame();
  check(moveIds(options), Array.from({ length: 30 }, (_, i) => 58 - i * 2), 'a pending append cannot add unfiltered rows to a filtered list');
  options.querySelector('.gs-close').click();
  root.querySelector('.ps[data-who="1"]').click();
  const historyPanel = root.querySelector('.tl-panel');
  check(moveIds(historyPanel).length < 30, true, 'the score button also opens a long history in stages');
  await afterHistoryFrame();
  check(moveIds(historyPanel), Array.from({ length: 30 }, (_, i) => 59 - i * 2), 'the score panel completes the selected player’s history');

  setLang('pl');
  const plState = newGame({ lang: 'pl', players: [{}, {}], first: 0, seed: 1, rules: { open: true, rating: false } });
  await start({ ...plState, moves: [wordMove('play', 1, 'żółć')] }, { lang: 'pl' });
  options = openOptions();
  check([selectedTab(options), options.querySelector('.op-content').scrollTop], ['history', 0], 'a new game starts on History');
  options.querySelector('.gs-close').click();
  const plUrl = 'https://sjp.pl/%C5%BC%C3%B3%C5%82%C4%87';
  window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android',
    Plugins: { AppUpdate: { openUrl: async args => { opened.push(args); throw new Error('Cannot open'); } } } };
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
  word('żółć').click();
  await settle();
  check([dialogs()[0].querySelector('.def-result p').textContent, dictionary().textContent, dictionary().value, dictionary().hidden, requests.length],
    ['Brak opisu w aplikacji.', 'Otwórz w słowniku', plUrl, false, 2], 'the Polish dictionary button stays visible offline even after the browser call fails');
  check(opened.splice(0), [{ url: plUrl }], 'the explicit Polish lookup uses the Android browser bridge');
  dictionary().click();
  check(opened.pop(), { url: plUrl }, 'the Polish button still tries to open the dictionary while offline');
  delete navigator.onLine;
  delete window.Capacitor;
  dialogs()[0].querySelector('.gs-close').click();

  window.pywebview = { api: { open_url: url => opened.push(url) } };
  word('żółć').click();
  await settle();
  requests[2]({ ok: false, status: 503 });
  await settle();
  check([dictionary().value, opened.pop()], [plUrl, plUrl], 'a failed request offers SJP and opens it through the Windows bridge');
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
    dictionary().value, opened.pop()],
    ['Znaczenie', 'ŻÓŁĆ', plUrl, [plUrl, '_blank', 'noopener']], 'Check Word opens the same dictionary fallback');
  dialogs()[0].querySelector('.gs-close').click();
  setLang('en');

  const triggers = document.createElement('div');
  triggers.innerHTML = meaningButton('EMPTY', 'en') + wordLink('ŻÓŁĆ', 'pl');
  document.body.append(triggers);
  for (const [trigger, url] of [[triggers.firstElementChild, enUrl], [triggers.lastElementChild, plUrl]]) {
    trigger.click();
    await settle();
    check([dictionary().value, opened.pop()], [url, [url, '_blank', 'noopener']],
      'the common results button and word link use the same fallback with the word language');
    dialogs()[0].querySelector('.gs-close').click();
  }
  triggers.remove();
  const preview = openMeaningDialog('empty', 'en');
  await settle();
  check([dictionary().value, opened.length], [enUrl, 0], 'a passive missing result only offers the dictionary button');
  preview.close();
  const pending = openMeaningDialog('dismissed', 'en', { explicit: true });
  await settle();
  pending.close();
  requests.at(-1)({ status: 404 });
  await settle();
  check([dialogs().length, opened.length], [0, 0], 'dismissing a pending lookup prevents a late browser launch');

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
  check([[...dialogs()[0].querySelectorAll('.tl-calc-face > span')].map(l => l.textContent).join(''),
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
  let clock, searchBot, landBot, botGame, candidateCount;
  try {
    globalThis.setTimeout = (fn, delay, ...args) => {
      if (delay === 60) { searchBot = fn; return; }
      if (delay === 0 && searchBot) { landBot = fn; return; }
      return timeout(fn, delay, ...args);
    };
    globalThis.setInterval = (fn, delay, ...args) => {
      if (delay === 1000) clock ??= fn;
      return interval(fn, delay, ...args);
    };
    const begun = now();
    Date.now = () => begun;
    const botState = newGame({ lang: 'en', players: [{ name: 'Ola' }, { name: 'Ada' }, { name: 'Bot', cpu: 'medium' }],
      first: 2, seed: 1, rules: { open: true, rating: false } });
    const botId = await start(botState);
    const botTimer = root.querySelector('.mc-thinking [role=timer]');
    const thinkingStatus = root.querySelector('.mc-thinking .mc-thinking-status');
    check([...thinkingStatus.children].map(el => el.className), ['msg', 'tl-dots', 'tl-thinking-time'],
      'thinking text, dots and timer stay in one cell outside the score and badge tracks');
    check(botTimer.textContent, '0:00', 'a computer turn starts at zero');
    Date.now = () => begun + 61001;
    clock();
    check([root.querySelector('.mc-thinking [role=timer]') === botTimer, botTimer.textContent], [true, '1:01'],
      'the computer timer uses elapsed turn time and updates in place');
    candidateCount = findMoves(botState, await loadTileWords('en')).length;
    searchBot();
    globalThis.setTimeout = timeout;
    landBot();
    botGame = getSave(botId).state;
    check(botGame.log.at(-1).botSearch, { p: 2, count: candidateCount }, 'the bot action stores its actual search size');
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
  check(icons(root.querySelectorAll('.tl-fs .player-icon')), players, 'the two-player result uses the same icons');
  root.querySelector('.tl-summary-words').click();
  check([[...dialogs()[0].querySelectorAll('.tl-calc-face > span')].map(l => l.textContent).join(''),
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
  const archive = async state => {
    cleanup();
    const game = save({ mode: 'tiles', lang: 'en', state });
    recordTilesEnd(game);
    location.hash = '#/result/' + game.id;
    cleanup = await tilesGameScreen(root, game.id, true);
  };
  const timeRows = () => [...root.querySelectorAll('.tl-time-rows li')].map(li =>
    [li.querySelector('.tl-end-player').textContent.trim(), li.querySelector('div').textContent]);
  const mixed = { ...apply(botGame, { type: 'end' }), clock: [9000, 0, 0] };
  await archive(mixed);
  const grouped = String(candidateCount).replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f');
  const expectedCount = candidateCount < 10_000 ? String(candidateCount) : grouped;
  check(timeRows(), [['Ola', '9 s'], ['Ada', '0 s'], ['Bot', `Moves considered: ${expectedCount}`]],
    'an unrated archive keeps human time and displays the saved bot search');
  check(root.querySelector('.tl-time-rows li:last-child div b').textContent, expectedCount,
    'only the candidate count is bold');
  await archive({ ...mixed, log: [] });
  check(timeRows(), [['Ola', '9 s'], ['Ada', '0 s']], 'an old result omits the bot time row');

  setLang('pl');
  await archive({ ...mixed, log: [{ botSearch: { p: 2, count: 16458 } }] });
  check(timeRows().at(-1), ['Bot', 'Rozważone ruchy: 16\u202f458'], 'larger counts use a narrow nonbreaking space');
  const outcome = newGame({ lang: 'en', players: [{ name: 'Ola' }, { name: 'Bot', cpu: 'medium' }],
    first: 0, seed: 1, rules: { rating: false, premiums: 'always' } });
  const over = apply(outcome, { type: 'end' });
  const scored = apply({ ...outcome, scores: [309, 321] }, { type: 'resign', p: 0 });
  await start(scored);
  const result = root.querySelector('.tl-result');
  check([result.querySelector('h2').textContent, ...[...result.querySelectorAll('.tl-fs b')].map(el => el.textContent),
    result.querySelector('.tl-fs .lose b').textContent, result.querySelector('.tl-fs .lv').textContent],
  ['Wynik końcowy', '309', '321', '309', 'Średni'], 'the score card keeps seat order, winner emphasis and bot level');
  const resultActions = [...result.querySelectorAll('.result-actions .btn')];
  check(resultActions.map(el => el.textContent.trim()), ['Menu', 'Nowa gra →'],
    'menu and new game share the result action row');
  check(resultActions.map(el => el.getAttribute('href')), ['#/', '#/new/tiles'], 'result actions link to the menu and Tiles setup');
  check(resultActions[0].querySelector('svg path').getAttribute('d'), result.closest('.app').querySelector('.topbar .game-menu svg path').getAttribute('d'),
    'the result Menu reuses the topbar home icon');
  const keep = result.querySelector('.result-head [data-keep]');
  check([keep.getAttribute('aria-pressed'), keep.getAttribute('aria-label'), keep.title], ['false', 'Zapisz grę', 'Zapisz grę'],
    'the unpressed corner star has a Polish label and tooltip');
  keep.click();
  check([keep.getAttribute('aria-pressed'), keep.getAttribute('aria-label'), keep.title], ['true', 'Zapisana', 'Zapisana'],
    'the corner star saves the game and updates its label and tooltip');
  const botStarts = newGame({ lang: 'en', players: [{}, { cpu: 'medium' }], first: 1, seed: 1, rules: { rating: false } });
  await start(botStarts, { toasted: false, firstSet: true });
  const starter = root.querySelector('.tl-starter[role=status]');
  check([starter.querySelector('.eyebrow').textContent, starter.querySelector('strong').textContent,
    !!starter.querySelector('.bot-level-icon')], ['Zaczyna', 'Komputer', true], 'the board card identifies the starting bot');
  starter.dispatchEvent(new window.Event('pointerdown', { bubbles: true }));
  check(root.querySelector('.tl-starter'), null, 'the starter card dismisses on a tap');
  const moves = [
    { ...wordMove('play', 0, 'quiz'), score: 44, placed: [{ r: 7, c: 7 }], words: [{ w: 'quiz', score: 44, r: 7, c: 7, across: true }] },
    { ...wordMove('play', 1, 'longword'), score: 12, placed: [{ r: 0, c: 0 }], words: [{ w: 'longword', score: 12, r: 6, c: 7, across: false }] },
    { ...wordMove('vetoed', 0, 'vetoed'), placed: [{ r: 0, c: 0 }] },
  ];
  await archive({ ...over, moves,
    log: [{ type: 'pass', botSearch: { p: 1, count: 6000 } }, { type: 'pass', botSearch: { p: 1, count: 458 } }] });
  check(timeRows().at(-1), ['Bot', 'Rozważone ruchy: 6458'], 'the Polish result totals candidate counts without grouping four-digit numbers');
  const highlights = () => [...root.querySelectorAll('.tl-highlights dl>div')].map(card => [
    [...card.querySelectorAll('dt span')].map(el => el.textContent),
    card.querySelector('.mt-row').getAttribute('aria-label'),
    card.querySelector('.tl-end-player').textContent.trim(),
    card.querySelector('.tl-highlight-meta strong').textContent,
  ]);
  const longest = [['Najdłuższe słowo', '8 liter'], 'LONGWORD', 'Bot', '12 pkt'];
  const best = [['Najwyżej punktowane słowo'], 'QUIZ', 'Ola', '44 pkt'];
  check(highlights(), [longest, best], 'two distinct plays get two cards with player and word points');
  const extras = [wordMove('play', 0, 'apple'), wordMove('play', 1, 'cat'),
    wordMove('play', 1, 'quiz'), { ...wordMove('play', 0, 'unranked'), words: [{ w: 'unranked', score: 2 }] }];
  await archive({ ...over, moves: [...moves, ...extras] });
  await settle();
  check(highlights(), [longest, [['Najrzadsze słowo'], 'CAT', 'Bot', '5 pkt'], best],
    'three cards use dictionary order for rarity, skip vetoes and unranked words for rarity, and keep the higher-scoring occurrence');
  const rareBest = { ...extras[1], score: 60, words: extras[1].words.map(word => ({ ...word, score: 60 })) };
  await archive({ ...over, moves: [...moves, extras[0], rareBest] });
  await settle();
  check(highlights(), [longest, [['Najrzadsze słowo'], 'CAT', 'Bot', '60 pkt'],
    [['Najwyżej punktowane słowo'], 'CAT', 'Bot', '60 pkt']], 'the rarest word can also have the highest score');
  await archive({ ...over, moves: [moves[0], extras[2]] });
  check(highlights(), [[['Najdłuższe słowo', '4 litery'], 'QUIZ', 'Ola', '44 pkt'], best],
    'the longest word can also have the highest score');
  await archive({ ...over, moves });
  const bonusRows = () => [...root.querySelectorAll('.tl-bonus-rows li')].map(li => [li.querySelector('.tl-end-player').textContent.trim(),
    ...[...li.querySelectorAll('li > div > span')].map(span => span.textContent)]);
  check(bonusRows(),
  [['Ola', '0 × 3S', '1 × 2S', '0 × 3L', '0 × 2L'], ['Bot', '1 × 3S', '1 × 2S', '0 × 3L', '1 × 2L']],
  'per-player premiums include reused word and letter squares, count a square once per move and skip vetoes');
  check([...root.querySelectorAll('.tl-bonus-rows li:first-child .q')].map(badge => badge.getAttribute('aria-label')),
    ['T', 'D', 't', 'd'].map(kind => t('stats.tiles.bonus.' + kind)), 'premium badges have accessible names');
  await archive({ ...over, moves, rules: { ...over.rules, premiums: 'once' } });
  check(bonusRows(),
    [['Ola', '0 × 3S', '1 × 2S', '0 × 3L', '0 × 2L'], ['Bot', '1 × 3S', '0 × 2S', '0 × 3L', '0 × 2L']],
    'standard premiums only count squares covered by a new tile');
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
    root.querySelector('[data-accent="pearl"]').click();
    check(star(), starUrl('pearl'), 'the Settings swatch updates the star immediately');
    for (const theme of ['light', 'dark']) {
      root.querySelector(`[data-k="theme"][data-v="${theme}"]`).click();
      check([document.documentElement.dataset.theme, star()], [theme, starUrl('pearl')], `the same pearl star is used in ${theme}`);
    }
    check(root.querySelector('[data-section=about] [href="https://www.wiktionary.org/"]').textContent, credit,
      `${lang}: the credit is linked in About`);
  }
} finally {
  if (cleanup) cleanup();
  window.close();
}
console.log(`Tiles move cards and meanings: ${count} checks passed`);
