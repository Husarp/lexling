import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';

const { window } = new JSDOM('<div id="root"></div>', { url: 'https://lexling.test/' });
const { document } = window, root = document.querySelector('#root');
for (const key of ['window', 'document', 'location', 'navigator', 'localStorage', 'getComputedStyle']) {
  Object.defineProperty(globalThis, key, { configurable: true, value: window[key] });
}
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
globalThis.ResizeObserver = class { observe() {} disconnect() {} };
window.HTMLElement.prototype.scrollTo = function () {};
window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
window.HTMLDialogElement.prototype.close = function () { this.open = false; };

const requests = [];
globalThis.fetch = async path => {
  if (path.startsWith('https://en.wiktionary.org/')) return new Promise(resolve => requests.push(resolve));
  if (path === 'data/index.json') return { json: async () => ({ counts: { pl: 1, en: 1 }, dims: 1 }) };
  if (path.endsWith('/vocab.json')) return { json: async () => ({ words: [], hard: { idx: [], score: [] }, secret: [] }) };
  if (path.endsWith('/pool.json')) return { json: async () => ({ drop: [] }) };
  if (path.endsWith('/ac.bin')) return { arrayBuffer: async () => new ArrayBuffer(0) };
  if (path.endsWith('.txt')) return { text: async () => '' };
  assert.equal(path, 'data/en/tiles.bin');
  const bytes = await readFile(new URL('../app/' + path, import.meta.url));
  return { arrayBuffer: async () => Uint8Array.from(bytes).buffer };
};

const { tilesGameScreen } = await import('../app/js/tiles-game.js');
const { settingsScreen } = await import('../app/js/screens.js');
const { newGame: save } = await import('../app/js/store.js');
const { newGame, pass } = await import('../app/js/tiles.js');
const { setLang } = await import('../app/js/i18n.js');
const settle = () => new Promise(resolve => setImmediate(resolve));
let cleanup, count = 0;
const check = (actual, expected, name) => { assert.deepEqual(actual, expected, name); count++; };
const wordMove = (kind, p, w) => ({ kind, p, score: 5, words: [{ w, score: 5 }] });
const start = async state => {
  if (cleanup) cleanup();
  const game = save({ mode: 'tiles', lang: 'en', state, toasted: true });
  location.hash = '#/game/' + game.id;
  cleanup = await tilesGameScreen(root, game.id);
  await settle();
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
  const word = w => root.querySelector(`[data-definition="${w}"]`);
  const dialogs = () => [...document.querySelectorAll('dialog[open]')];
  word('example').click();
  const [dlg] = dialogs();
  check(dlg.querySelector('.def-loading').textContent.trim(), 'Loading meaning…', 'loading appears in the click handler');
  word('example').click();
  word('empty').click();
  await settle();
  check([dialogs().length, dialogs()[0] === dlg, requests.length], [1, true, 1], 'additional taps are ignored while the request is pending');
  requests[0]({ ok: true, json: async () => ({ en: [{ definitions: [{ definition: 'A sample.' }] }] }) });
  await settle();
  check([dlg.querySelector('.def-loading'), dlg.querySelector('.word-meaning').textContent], [null, 'A sample.'],
    'the same popup shows the result without a credit line');
  dlg.querySelector('.gs-close').click();

  word('example').click();
  await settle();
  check([dialogs()[0].querySelector('li').textContent, requests.length], ['A sample.', 1], 'opening again uses the cached result');
  dialogs()[0].querySelector('.gs-close').click();

  word('empty').click();
  await settle();
  requests[1]({ status: 404 });
  await settle();
  check(dialogs()[0].querySelector('.word-meaning').textContent, 'No meaning found for empty', 'the empty result replaces loading');
  cleanup();
  cleanup = null;
  check(dialogs().length, 0, 'leaving Tiles closes the meaning popup');

  for (const [lang, credit] of [['en', 'Wiktionary, CC BY-SA'], ['pl', 'Wikisłownik, CC BY-SA']]) {
    setLang(lang);
    await settingsScreen(root, null, () => {});
    check(root.querySelector('[data-section=about] [href="https://www.wiktionary.org/"]').textContent, credit,
      `${lang}: the credit is linked in About`);
  }
} finally {
  if (cleanup) cleanup();
  window.close();
}
console.log(`Tiles move cards and meanings: ${count} checks passed`);
