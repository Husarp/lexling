import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { newGame, pointsBreakdown } from '../app/js/tiles.js';
import { animateScoreFlight } from '../app/js/tiles-score-flight.js';

const { window } = new JSDOM('<div id="motion"></div><div id="board"><div id="grid"></div></div><b id="score"></b>',
  { pretendToBeVisual: true });
const { document } = window;
const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const frames = new Map();
let next = 0, checks = 0;
Object.assign(globalThis, { document,
  requestAnimationFrame: fn => { frames.set(++next, fn); return next; },
  cancelAnimationFrame: id => frames.delete(id),
});
const check = (actual, expected) => { assert.deepEqual(actual, expected); checks++; };
const box = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height });
for (const [id, rect] of [['motion', box(0, 0, 390, 750)], ['board', box(15, 90, 360, 360)],
  ['grid', box(23, 98, 344, 344)], ['score', box(185, 48, 16, 23)]]) {
  $('#' + id).getBoundingClientRect = () => rect;
}

const state = newGame({ lang: 'en', players: [{}, {}], first: 0, seed: 1 });
const placed = (w, r, c, across = true) => [...w].map((ch, k) => ({ ch, r: r + (across ? 0 : k), c: c + (across ? k : 0) }));
const words = () => $$('.tl-score-word').map(node => Number(node.querySelector('.tl-score-value').textContent));
const spark = () => $$('.tl-score-spark:not([hidden])').map(node => node.textContent);
const factor = () => $('.tl-score-factor');
function run(breakdown) {
  let gained, finished = false, enabled = true;
  const start = performance.now();
  const cancel = animateScoreFlight($('#motion'), $('#board'), $('#grid'), 15, breakdown, false, () => $('#score'),
    value => { gained = value; }, () => { finished = true; cancel(); }, () => enabled);
  return {
    step(ms) {
      const [[id, fn]] = frames;
      frames.delete(id);
      fn(start + ms);
      return gained;
    },
    get finished() { return finished; },
    reduce() { enabled = false; },
    cancel,
  };
}

const crazy = run(pointsBreakdown(state, placed('crazy', 7, 3)));
check(crazy.step(220), 0);
check(words(), [0]);
check(spark(), ['+3']);
crazy.step(420);
check(spark(), ['3×2']);
crazy.step(760);
check(spark().includes('+6'), true);
crazy.step(2640);
check(words(), [22]);
check(factor().style.opacity, '0');
crazy.step(3000);
check(factor().textContent, '×2');
check(Number(factor().style.opacity) > 0, true);
crazy.step(3340);
check(words()[0] > 22 && words()[0] < 44, true);
crazy.step(4010);
check(factor().style.opacity, '0');
check($('.tl-score-value').textContent, '+44');
const middle = crazy.step(4270);
check(middle > 0 && middle < 44, true);
crazy.step(4490);
check([crazy.finished, frames.size, $('.tl-score-flight')], [true, 0, null]);

const withSeeds = seeds => {
  const cells = state.cells.slice();
  for (const tile of seeds) cells[tile.r * 15 + tile.c] = tile;
  return { ...state, cells };
};
const clan = run(pointsBreakdown(withSeeds(placed('snow', 3, 6)), placed('cla', 0, 7, false)));
clan.step(2750);
check([factor().textContent, Number(factor().style.opacity) > 0], ['×3', true]);
clan.reduce();
clan.step(2800);
check([clan.finished, frames.size, $('.tl-score-flight')], [true, 0, null]);

const seeded = withSeeds([...placed('coiling', 7, 2), ...placed('clan', 6, 5, false), ...placed('car', 7, 2, false)]);
const breakdown = pointsBreakdown(seeded, placed('basket', 10, 2));
const multi = run(breakdown);
multi.step(1200);
check($$('.tl-score-word-name').map(node => node.textContent), ['BASKET', 'CARB', 'CLANK']);
check($$('.tl-score-spark').length, 15);
multi.step(4310);
check(words(), breakdown.words.map(word => word.score));
multi.step(4650);
// a branch counts the moment it disappears into the total (owner, 2026-11-30), so at least the smallest word is in
check([$('.tl-score-total').hidden, Number($('.tl-score-total').textContent) >= Math.min(...breakdown.words.map(word => word.score))], [false, true]);
multi.step(5600);   // the merged total rests ~0.5 s longer before flying
check($('.tl-score-total').textContent, '+' + breakdown.score);
multi.cancel();
check([frames.size, $('.tl-score-flight')], [0, null]);

const seven = pointsBreakdown(state, placed('planets', 7, 4));
const bingo = run(seven);
bingo.step(3760);
check([$('.tl-score-bingo').textContent, $('.tl-score-bingo').hidden, words()[0]], ['+50', false, seven.score - 50]);
bingo.step(4190);
check($('.tl-score-value').textContent, '+' + seven.score);
bingo.cancel();
const noBingo = run(pointsBreakdown({ ...state, rules: { ...state.rules, bingo: 0 } }, placed('planets', 7, 4)));
check($('.tl-score-bingo'), null);
noBingo.cancel();

const sevenWithCross = pointsBreakdown(withSeeds(placed('a', 6, 7)), placed('planets', 7, 4));
const combined = run(sevenWithCross);
combined.step(4970);
check([$('.tl-score-bingo').hidden, Number($('.tl-score-total').textContent)], [false, sevenWithCross.score - 50]);
combined.step(5850);   // +0.5 s rest of the merged total
check($('.tl-score-total').textContent, '+' + sevenWithCross.score);
combined.cancel();
window.close();
console.log('Tiles score flight: ' + checks + ' checks passed');
