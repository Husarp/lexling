import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';

const { window } = new JSDOM('<div id="root"></div>', { url: 'https://lexling.test/' });
const { document } = window, root = document.querySelector('#root');
for (const key of ['window', 'document', 'location', 'navigator', 'localStorage', 'getComputedStyle']) {
  Object.defineProperty(globalThis, key, { configurable: true, value: window[key] });
}
globalThis.matchMedia = query => ({ matches: query === '(pointer: coarse)', addEventListener() {} });
globalThis.ResizeObserver = class { observe() {} disconnect() {} };
window.innerWidth = 390;
window.innerHeight = 800;
const viewport = Object.assign(new window.EventTarget(), { height: 800, offsetTop: 0 });
window.visualViewport = viewport;

const lockedHeight = () => root.style.getPropertyValue('--safe-height');
const resize = px => {
  viewport.height = px;
  viewport.dispatchEvent(new window.Event('resize'));
};
const event = name => window.dispatchEvent(new window.Event(name));

let finishWords;
const words = new Promise(resolve => { finishWords = resolve; });
globalThis.fetch = async path => {
  if (path.endsWith('/vocab.json')) return { json: () => words };
  if (path.endsWith('/pool.json')) return { json: async () => ({ drop: [] }) };
  if (path.endsWith('/ac.bin')) return { arrayBuffer: async () => new ArrayBuffer(0) };
  if (path.endsWith('.txt')) return { text: async () => '' };
  assert.match(path, /^data\/en\/tiles\.bin$/);
  const bytes = await readFile(new URL('../app/' + path, import.meta.url));
  return { arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) };
};

const { tilesGameScreen } = await import('../app/js/tiles-game.js');
const { newGame: save } = await import('../app/js/store.js');
const { newGame } = await import('../app/js/tiles.js');
const { loadWords } = await import('../app/js/engine.js');
const state = newGame({ lang: 'en', players: [{}, {}], first: 0, seed: 1, rules: { open: true, rating: false } });
const game = save({ mode: 'tiles', lang: 'en', state, toasted: true });
window.location.hash = '#/game/' + game.id;
let cleanup = await tilesGameScreen(root, game.id);

try {
  const board = root.querySelector('.tl-bwrap .tl-board');
  const note = root.querySelector('#tl-move-error');
  assert.equal(board.nextElementSibling, note);
  assert.equal(note.getAttribute('role'), 'status');

  const nativeFocus = window.HTMLInputElement.prototype.focus;
  let focusOptions;
  window.HTMLInputElement.prototype.focus = function (options) {
    focusOptions = options;
    nativeFocus.call(this, options);
  };
  const openCheck = () => root.querySelector('[data-open=check]').click();
  openCheck();
  const panel = root.querySelector('.tl-check-panel'), input = panel.querySelector('input');
  panel.getBoundingClientRect = () => ({ top: 130 });
  root.querySelector('.tl-bwrap').getBoundingClientRect = () => ({ bottom: 460 });
  assert.equal(document.activeElement, input);
  assert.deepEqual(focusOptions, { preventScroll: true });
  assert.equal(panel.querySelector('button[type=submit] svg').outerHTML, root.querySelector('[data-open=check] svg').outerHTML);

  // A keyboard that overlaps the board only caps the panel.
  resize(420);
  assert.equal(panel.style.maxHeight, '290px');
  assert.equal(lockedHeight(), '');

  // Background word data keeps the unchanged move card and the focused check field.
  input.value = 'at';
  input.setSelectionRange(1, 1);
  panel.querySelector('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  const result = panel.querySelector('.res');
  assert.match(result.textContent, /AT/);
  const moveCard = root.querySelector('.mcards .mc');
  finishWords({ words: [], hard: { idx: [], score: [] }, secret: [] });
  await loadWords('en');
  await Promise.resolve();
  assert.equal(root.querySelector('.mcards .mc'), moveCard);
  assert.equal(root.querySelector('.tl-check input'), input);
  assert.equal(document.activeElement, input);
  assert.equal(input.selectionStart, 1);
  assert.equal(panel.querySelector('.res'), result);

  // Android Back can dismiss the keyboard while the input keeps focus.
  resize(800);
  assert.equal(panel.style.maxHeight, '');
  assert.equal(lockedHeight(), '');
  assert.equal(document.activeElement, input);

  // Older WebViews only send window resize.
  cleanup();
  delete window.visualViewport;
  cleanup = await tilesGameScreen(root, game.id);
  openCheck();
  const legacyPanel = root.querySelector('.tl-check-panel');
  legacyPanel.getBoundingClientRect = () => ({ top: 130 });
  root.querySelector('.tl-bwrap').getBoundingClientRect = () => ({ bottom: 460 });
  window.innerHeight = 400;
  event('resize');
  assert.equal(legacyPanel.style.maxHeight, '270px');
  assert.equal(lockedHeight(), '');
  cleanup();
  cleanup = null;
  event('resize');
  assert.equal(legacyPanel.style.maxHeight, '');
} finally {
  if (cleanup) cleanup();
  window.close();
}
console.log('5 Tiles layout cases passed (validation placement, keyboard resize, repaint, keyboard dismissal, legacy resize and cleanup)');
