import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { buildDawg, toBytes } from '../app/js/dawg.js';

const { window } = new JSDOM('<div id="root"></div>', { url: 'https://lexling.test/' });
const { document } = window, root = document.querySelector('#root');
for (const key of ['window', 'document', 'location', 'navigator', 'localStorage', 'getComputedStyle']) {
  Object.defineProperty(globalThis, key, { configurable: true, value: window[key] });
}
let reduced = false;
globalThis.matchMedia = query => ({ matches: reduced && query === '(prefers-reduced-motion: reduce)', addEventListener() {} });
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
state.cells[3 * 15 + 3] = { ch: 'a', by: 1 };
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
  if (this.matches('.tb .t')) {
    const i = +this.dataset.i;
    return rect((i % 15) * 20, 60 + Math.floor(i / 15) * 20, 20, 20);
  }
  return nativeRect.call(this);
};
play.setPointerCapture = id => { captured = id; };
const pointer = (type, x, y, target = play) => {
  const event = new window.MouseEvent('pointer' + type, { bubbles: true, cancelable: true, clientX: x, clientY: y });
  Object.assign(event, { pointerId: 1, isPrimary: true, pointerType: 'touch' });
  target.dispatchEvent(event);
};

try {
  const children = [...grid.children], settled = $('.t[data-i="48"]'), bonus = $('.q[data-square="48"]');
  assert.ok(settled && bonus);
  const observer = new window.MutationObserver(() => {});
  observer.observe(grid, { childList: true, subtree: true, attributes: true });
  pointer('down', 20, 440, $('.rt[data-slot="0"]'));
  pointer('up', 20, 440);
  assert.ok($('.rt[data-slot="0"].sel'));
  pointer('down', 20, 440, $('.rt[data-slot="0"]'));
  pointer('up', 20, 440);
  assert.ok(!$('.rt[data-slot="0"].sel'));
  assert.deepEqual(observer.takeRecords(), []);
  observer.disconnect();
  assert.ok(children.every((el, i) => el === grid.children[i]));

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
  assert.equal($('.t[data-i="48"]'), settled);
  assert.equal($('.q[data-square="48"]'), bonus);
  assert.equal($('.tl-drag'), null);

  // A shadow can move one physical slot, and a loose tile can move across it by one slot.
  const rackLetters = () => [...rack.children].map(tile => tile.textContent);
  const original = rackLetters(), adjacent = [original[1], original[0], ...original.slice(2)];
  pointer('down', 20, 420, $('.rt[data-slot="0"].shadow'));
  pointer('move', 60, 420);
  frame();
  assert.deepEqual(rackLetters(), adjacent, 'the preview opens a gap one slot over');
  assert.equal(rack.children[1].className, 'rt gap');
  assert.equal($('.tl-drag.shadow').textContent, 't1');
  pointer('up', 60, 420);
  assert.deepEqual(rackLetters(), adjacent);
  assert.equal($('.rt.shadow').dataset.slot, '1');
  assert.equal($('.t.new[data-i="112"]').textContent, 't1');
  let located = false;
  $('.t.new[data-i="112"]').animate = () => { located = true; };
  const shadow = $('.rt.shadow');
  pointer('down', 60, 420, shadow);
  pointer('up', 60, 420, shadow);
  shadow.click();
  assert.ok(located, 'tapping the moved shadow finds the same board tile');
  pointer('down', 60, 420, $('.rt.shadow'));
  pointer('move', 190, 190);
  frame();
  assert.equal($('.q.drop:not([hidden])'), null);
  pointer('up', 190, 190);
  assert.deepEqual(rackLetters(), adjacent);
  assert.equal($('.t.new[data-i="112"]').textContent, 't1');
  pointer('down', 20, 420, $('.rt[data-slot="0"]'));
  pointer('move', 60, 420);
  pointer('up', 60, 420);
  assert.deepEqual(rackLetters(), original, 'dropping on a shadow shifts the rack by one slot');
  assert.equal($('.rt.shadow').dataset.slot, '0');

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

  // A return vacates the board during release and keeps an invisible copy at the starting position.
  const motion = $('.tl-motion'), animations = [];
  Object.defineProperty(motion, 'offsetWidth', { value: 300 });
  window.HTMLElement.prototype.animate = function (keyframes, options) {
    const animation = { cancel() {} };
    animations.push({ tile: this, keyframes, options, animation });
    return animation;
  };
  const draft = $('.t.new[data-i="114"]');
  draft.getBoundingClientRect = () => rect(180, 200, 20, 20);
  pointer('down', 190, 190, draft);
  pointer('up', 190, 190);
  assert.equal($('.t.new[data-i="114"]'), null);
  const copy = motion.querySelector('.tl-rack-flight');
  assert.equal(animations.find(({ tile }) => tile === copy).keyframes[0].opacity, 0);

  // An immediate next tap cancels the last decoration. Reduced motion returns without a new copy.
  reduced = true;
  pointer('down', 20, 420, $('.rt[data-slot="0"]'));
  pointer('up', 20, 420);
  assert.equal(motion.querySelector('.tl-rack-flight'), null);
  pointer('down', 150, 190, grid);
  pointer('up', 150, 190);
  const placed = $('.t.new[data-i="112"]');
  assert.ok(placed);
  pointer('down', 150, 190, placed);
  pointer('up', 150, 190);
  assert.equal($('.t.new[data-i="112"]'), null);
  assert.equal(motion.querySelector('.tl-rack-flight'), null);

  // Both swap gestures preserve rack slots and start their two flights on the same timeline.
  reduced = false;
  for (const dragged of [false, true]) {
    if (dragged) {
      const random = Math.random;
      try {
        Math.random = () => 0;
        $('[data-act="shuffle"]').click();
      } finally {
        Math.random = random;
      }
    }
    const letters = [...rack.children].map(tile => tile.textContent);
    if (dragged) assert.notEqual(letters[0], 't1');
    pointer('down', 20, 420, $('.rt[data-slot="0"]'));
    pointer('up', 20, 420);
    pointer('down', 150, 190, grid);
    pointer('up', 150, 190);
    animations.length = 0;
    pointer('down', 60, 420, $('.rt[data-slot="1"]'));
    if (dragged) {
      pointer('move', 150, 190);
      frame();
      $('.tl-drag').getBoundingClientRect = () => rect(124, 145, 52, 52);
      pointer('up', 150, 190);
    } else {
      pointer('up', 60, 420);
      pointer('down', 150, 190, $('.t.new[data-i="112"]'));
      pointer('up', 150, 190);
    }
    assert.equal($('.t.new[data-i="112"]').textContent, letters[1]);
    assert.equal($('.tl-rack .rt[data-slot="0"]:not(.used)').textContent, letters[0]);
    assert.equal($('.tl-rack .rt[data-slot="1"].shadow').textContent, letters[1]);
    assert.deepEqual([...rack.children].map(tile => tile.textContent), letters);
    const flights = animations.filter(({ tile }) => tile.matches('.tl-rack-flight'));
    assert.deepEqual(flights.map(({ tile, options }) => [tile.textContent, options.duration]), [[letters[0], 230], [letters[1], 230]]);
    assert.equal(flights[0].animation.startTime, flights[1].animation.startTime);
    pointer('down', 150, 190, $('.t.new[data-i="112"]'));
    pointer('up', 150, 190);
  }
} finally {
  cleanup();
  window.close();
}

console.log('10 Tiles pointer cases passed (rack selection, drag batching, scroll, shadow reordering, release, cancellation, return, reduced motion, tap and drag swaps)');
