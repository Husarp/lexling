import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { buildDawg, toBytes } from '../app/js/dawg.js';

const { window } = new JSDOM('<div id="root"></div>', { url: 'https://lexling.test/' });
const { document } = window, root = document.querySelector('#root');
for (const key of ['window', 'document', 'location', 'navigator', 'localStorage', 'getComputedStyle']) {
  Object.defineProperty(globalThis, key, { configurable: true, value: window[key] });
}
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
globalThis.ResizeObserver = class { observe() {} disconnect() {} };
const graph = toBytes(buildDawg(['at'], 'abcdefghijklmnopqrstuvwxyz'));
globalThis.fetch = async path => {
  if (path.endsWith('/tiles.bin')) return { arrayBuffer: async () => graph.buffer };
  if (path.endsWith('/vocab.json')) return { json: async () => ({ words: [], hard: { idx: [], score: [] }, secret: [] }) };
  if (path.endsWith('/pool.json')) return { json: async () => ({ drop: [] }) };
  if (path.endsWith('/ac.bin')) return { arrayBuffer: async () => new ArrayBuffer(0) };
  return { text: async () => '' };
};

const frames = new Map();
let nextFrame = 0;
globalThis.requestAnimationFrame = callback => { frames.set(++nextFrame, callback); return nextFrame; };
globalThis.cancelAnimationFrame = id => frames.delete(id);
const frame = () => {
  const pending = [...frames.values()];
  frames.clear();
  pending.forEach(callback => callback());
};
const { tilesGameScreen } = await import('../app/js/tiles-game.js');
const { newGame: save, settings } = await import('../app/js/store.js');
const { newGame } = await import('../app/js/tiles.js');
const { loadWords } = await import('../app/js/engine.js');
settings.sound = settings.vibration = false;
await loadWords('en');
const state = newGame({ lang: 'en', players: [{}, {}], first: 0, seed: 1, rules: { open: true, rating: false } });
state.racks[0] = ['t', 'a', 'r', 'e', 's', 'o', 'n'];
const game = save({ mode: 'tiles', lang: 'en', state, toasted: true });
window.location.hash = '#/game/' + game.id;
const cleanup = await tilesGameScreen(root, game.id);

const $ = s => root.querySelector(s);
const play = $('.tl-play'), board = $('.tl-board'), grid = $('.tb'), rack = $('.tl-rack');
let reads = 0, scroll = 0, captured;
const rect = (left, top, width, height) => {
  reads++;
  return { left, top: top - scroll, width, height, right: left + width, bottom: top + height - scroll };
};
const nativeRect = window.HTMLElement.prototype.getBoundingClientRect;
window.HTMLElement.prototype.getBoundingClientRect = function () {
  if (this === play) return rect(0, 0, 300, 500);
  if (this === board || this === grid) return rect(0, 60, 300, 300);
  if (this === rack) return rect(0, 420, 300, 40);
  if (this.parentElement === rack) return rect([...rack.children].indexOf(this) * 40, 420, 40, 40);
  return nativeRect.call(this);
};
play.setPointerCapture = id => { captured = id; };
const pointer = (type, x, y, target = play) => {
  const event = new window.MouseEvent('pointer' + type, { bubbles: true, cancelable: true, clientX: x, clientY: y });
  Object.assign(event, { pointerId: 1, isPrimary: true, pointerType: 'touch' });
  target.dispatchEvent(event);
};

try {
  // Rack lift, then several moves in one frame. Drop highlights touch only the target.
  const square = $('.q[data-square="112"]'), cards = $('.mcards'), status = $('.ps-row');
  pointer('down', 20, 440, $('.rt[data-slot="0"]'));
  assert.equal(captured, 1);
  pointer('move', 130, 190);
  pointer('move', 150, 210);
  assert.equal(frames.size, 1);
  assert.equal($('.tl-drag'), null);
  frame();
  assert.equal($('.q.drop'), square);
  const ghost = $('.tl-drag'), rackTile = $('.rt[data-slot="1"]'), before = reads;
  pointer('move', 130, 170);
  pointer('move', 110, 190);
  assert.equal(frames.size, 1);
  assert.match(ghost.style.transform, /150px, 210px/);
  frame();
  assert.match(ghost.style.transform, /110px, 190px/);
  assert.equal(reads, before);
  assert.equal($('.q[data-square="112"]'), square);
  assert.equal($('.mcards'), cards);
  assert.equal($('.ps-row'), status);
  assert.equal($('.rt[data-slot="1"]'), rackTile);
  assert.ok(!square.classList.contains('drop'));
  const marker = $('.tl-drop');
  assert.equal(marker.style.gridRow, '7 / span 1');
  assert.equal(marker.style.gridColumn, '6 / span 1');

  // A scroll readjusts the cached positions once.
  scroll = 20;
  root.dispatchEvent(new window.Event('scroll'));
  pointer('move', 110, 190);
  frame();
  assert.ok(reads > before);
  assert.equal(marker.style.gridRow, '8 / span 1');
  assert.equal($('.tl-drop'), marker);
  pointer('up', 150, 190);
  assert.equal($('.t.new[data-i="112"]').textContent, 't1');
  assert.equal($('.tl-drag'), null);

  // Release can arrive before the first frame. Its coordinates decide the board tile's destination.
  pointer('down', 150, 190, $('.t.new[data-i="112"]'));
  pointer('move', 170, 190);
  pointer('up', 190, 190);
  assert.equal(frames.size, 0);
  assert.equal($('.t.new[data-i="114"]').textContent, 't1');
  assert.equal($('.tl-drag'), null);

  // Cancellation discards queued work and restores the lifted draft tile.
  pointer('down', 190, 190, $('.t.new[data-i="114"]'));
  pointer('move', 170, 190);
  frame();
  assert.equal($('.t.new[data-i="114"]'), null);
  pointer('move', 150, 190);
  pointer('cancel', 150, 190);
  assert.equal(frames.size, 0);
  assert.ok($('.t.new[data-i="114"]'));
  assert.equal($('.q.drop:not([hidden])'), null);
} finally {
  cleanup();
  window.close();
}

console.log('4 Tiles drag cases passed (frame batching, scroll, release, cancellation)');
