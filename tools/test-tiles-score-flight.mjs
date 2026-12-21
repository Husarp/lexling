import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { newGame, pointsBreakdown } from '../app/js/tiles.js';
import { animateScoreFlight, SCORE_TIMING } from '../app/js/tiles-score-flight.js';

const { window } = new JSDOM('<div id="motion"></div><div id="board"><div id="grid"></div></div><b id="score"></b>',
  { pretendToBeVisual: true });
const { document } = window;
const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const frames = new Map();
let next = 0, checks = 0;
Object.assign(globalThis, { document,
  performance: { now: () => 0 },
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
// The fixtures name their arrival lanes in word order so the checkpoints follow
// timing changes without discovering their own expected states from the DOM.
function run(breakdown, lanes, timing = SCORE_TIMING) {
  const T = timing;
  const { bonus, words } = breakdown;
  const multi = words.length > 1;
  const arrival = (word, letter) => {
    const [first, spacing] = T[lanes[word]];
    return first + letter * spacing;
  };
  const lastLetter = Math.max(...words.map((word, i) => arrival(i, word.letters.length - 1)));
  const bonusStart = lastLetter + (bonus ? T.bingoBonusWait : T.bonusWait);
  const bonusDuration = bonus ? T.bingoBonus : T.bonus;
  const buildDuration = (bonusStart + bonusDuration) / T.buildSpeed;
  const bingoFlight = T.bingoWait + T.bingoAppear + T.bingoHold;
  const bingoCount = bingoFlight + T.bingoFlight + T.bingoCountWait;
  const wordsReady = bonus ? bingoCount + T.bingoCount : 0;
  const land = index => wordsReady + T.mergeWait + index * T.mergeStagger + T.merge;
  const ready = multi ? land(words.length - 1) : wordsReady + T.promoteWait + T.promote;
  const flyWait = multi ? (bonus ? T.bingoFlyWait : T.multiFlyWait) : (bonus ? T.bingoSingleFlyWait : T.flyWait);
  const cardStart = ready + flyWait + (bonus ? T.bingoFly : T.fly) + T.cardWait;
  const cardDuration = bonus ? T.bingoCard : T.card;

  let gained, finished = false, enabled = true;
  const cues = [];
  const cancel = animateScoreFlight($('#motion'), $('#board'), $('#grid'), 15, breakdown, false, () => $('#score'),
    value => { gained = value; }, () => { finished = true; cancel(); }, () => enabled, { timing, schedule: list => { cues.push(...list); return () => { cues.stopped = true; }; } });
  function step(ms) {
    const [[id, fn]] = frames;
    frames.delete(id);
    fn(ms);
    return gained;
  }
  const build = ms => step(ms / T.buildSpeed / T.speed);
  const finish = ms => step((buildDuration + ms * T.finishDuration) / T.speed);
  return {
    arrival, build, finish, bonusStart, bingoFlight, bingoCount, wordsReady, land, cues,
    beforeFly: () => finish(ready + Math.min(flyWait / 2, T.mergeAppear)),
    flying: () => finish(ready + flyWait + 1),
    tally: () => finish(cardStart + cardDuration / 2),
    end: () => finish(cardStart + cardDuration + 1),
    get finished() { return finished; },
    reduce() { enabled = false; },
    cancel,
  };
}

const T = SCORE_TIMING;
const crazy = run(pointsBreakdown(state, placed('crazy', 7, 3)), ['across']);
const premiumStart = crazy.arrival(0, 0) - T.premium.span;
check(crazy.build(premiumStart + T.premium.reveal / 2), 0);
check(words(), [0]);
check(spark(), ['+3']);
crazy.build(premiumStart + (T.premium.reveal + T.premium.release) / 2);
check(spark(), ['3×2']);
crazy.build(premiumStart + T.premium.release + (T.premium.span - T.premium.release) / 4);
check(spark().includes('+6'), true);
crazy.build(crazy.bonusStart - T.bonusWait / 2);
check(words(), [22]);
check(factor().style.opacity, '0');
crazy.build(crazy.bonusStart + T.factorAppear);
check(factor().textContent, '×2');
check(Number(factor().style.opacity) > 0, true);
crazy.build(crazy.bonusStart + T.bonusCountDelay + (T.bonus - T.bonusCountDelay - T.bonusCountTail) / 2);
check(words()[0] > 22 && words()[0] < 44, true);
crazy.beforeFly();
check(factor().style.opacity, '0');
check($('.tl-score-value').textContent, '+44');
crazy.flying();
const middle = crazy.tally();
check(middle > 0 && middle < 44, true);
crazy.tally();
crazy.end();
check([crazy.finished, frames.size, $('.tl-score-flight')], [true, 0, null]);

const withSeeds = seeds => {
  const cells = state.cells.slice();
  for (const tile of seeds) cells[tile.r * 15 + tile.c] = tile;
  return { ...state, cells };
};
const clan = run(pointsBreakdown(withSeeds(placed('snow', 3, 6)), placed('cla', 0, 7, false)), ['down']);
clan.build(clan.bonusStart + T.factorAppear);
check([factor().textContent, Number(factor().style.opacity) > 0], ['×3', true]);
clan.reduce();
clan.build(clan.bonusStart + T.factorAppear + 1);
check([clan.finished, frames.size, $('.tl-score-flight')], [true, 0, null]);

const scale = node => {
  const match = node.style.transform.match(/scale\(([^)]+)\)/);
  return match ? Number(match[1]) : 1;
};
const pairBreakdown = pointsBreakdown(withSeeds(placed('car', 7, 2, false)), placed('basket', 10, 2));
const pair = run(pairBreakdown, ['main', 'left']);
pair.build(T.wordAppear / 2);
const labels = $$('.tl-score-word-name');
const labelAnchors = () => labels.map(label => [label.style.left, label.style.top]);
const anchors = labelAnchors();
check([scale($('.tl-score-branch')) < 1, labels.every(label => label.parentNode === $('.tl-score-flight'))], [true, true]);
for (const index of [0, 1]) {
  const arrival = pair.arrival(index, 0);
  const earlyHit = (T.letter.span - T.letter.release) * .15;
  pair.build(arrival - earlyHit / 2);   // the points have arrived, before the spark's nominal end
  const branch = $$('.tl-score-branch')[index];
  const number = branch.querySelector('.tl-score-value');
  check(number.textContent, '+3');
  check(scale(number) > 1, true);
  check(labelAnchors(), anchors);
  pair.build(arrival - earlyHit + T.letterHit / 2);
  check(scale(number) > 1.2, true);
  check(labelAnchors(), anchors);
}
pair.finish(T.mergeWait + T.merge / 8);
const labelOpacity = Number(labels[1].style.opacity);
check([scale($$('.tl-score-branch')[1]) < 1, labelOpacity > 0 && labelOpacity < 1, labelAnchors()], [true, true, anchors]);
pair.cancel();

const grid = $('#grid');
const originalGridRect = grid.getBoundingClientRect;
Object.defineProperty(grid, 'offsetWidth', { value: 344 });
for (const zoom of [1, 1.75]) {
  const left = 23 - 87 * (zoom - 1), top = 98 - 133 * (zoom - 1);
  grid.getBoundingClientRect = () => box(left, top, 344 * zoom, 344 * zoom);
  const flight = run(pairBreakdown, ['main', 'left']);
  flight.build(T.wordAppear + 1);
  // Owner 2026-12-02: the word ribbon sits right under its number (above it at the bottom edge), never on it.
  $$('.tl-score-word-name').forEach((label, i) => {
    const [, x, y] = $$('.tl-score-branch')[i].style.transform.match(/translate3d\(([-\d.]+)px, *([-\d.]+)px/).map(Number);
    check(label.hidden, false);
    check(Math.abs(parseFloat(label.style.left) - x) <= 8, true, `label x ${label.style.left} vs ${x}`);
    const offset = parseFloat(label.style.top) - y;
    check(offset === 24 || Math.abs(offset - (-32.24)) <= .5, true);
  });
  flight.cancel();
}
grid.getBoundingClientRect = originalGridRect;

const seeded = withSeeds([...placed('coiling', 7, 2), ...placed('clan', 6, 5, false), ...placed('car', 7, 2, false)]);
const breakdown = pointsBreakdown(seeded, placed('basket', 10, 2));
const multi = run(breakdown, ['main', 'left', 'right']);
multi.build(T.wordAppear + 1);
check($$('.tl-score-word-name').map(node => node.textContent), ['BASKET', 'CARB', 'CLANK']);
check($$('.tl-score-spark').length, 15);
multi.finish(T.mergeWait / 2);
check(words(), breakdown.words.map(word => word.score));
multi.finish(multi.land(0) + Math.min(T.mergeStagger, T.mergeAppear) / 2);
// a branch counts the moment it disappears into the total (owner, 2026-11-30), so at least the smallest word is in
check([$('.tl-score-total').hidden, Number($('.tl-score-total').textContent) >= Math.min(...breakdown.words.map(word => word.score))], [false, true]);
const earlyTotal = scale($('.tl-score-total'));
multi.beforeFly();   // the merged total rests before flying
check($('.tl-score-total').textContent, '+' + breakdown.score);
check(scale($('.tl-score-total')) > earlyTotal, true);   // it grew with the points it took in
multi.cancel();
check([frames.size, $('.tl-score-flight')], [0, null]);

const seven = pointsBreakdown(state, placed('planets', 7, 4));
const bingo = run(seven, ['bingo']);
bingo.finish(bingo.bingoFlight - T.bingoHold / 2);
check([$('.tl-score-bingo').textContent, $('.tl-score-bingo').hidden, words()[0]], ['+50', false, seven.score - 50]);
bingo.finish(bingo.bingoCount + T.bingoCount / 2);
check(words()[0] > seven.words[0].score && words()[0] < seven.score, true);
// the number grows with the points it takes in (owner 2026-12-02): a bingo's big total ends larger than a word's
check([scale($('.tl-score-value')) > 1, scale($('.tl-score-word')) > 1, $('.tl-score-value').style.transformOrigin],
  [true, true, '50% 100%']);
bingo.beforeFly();
check($('.tl-score-value').textContent, '+' + seven.score);
bingo.cancel();
const noBingo = run(pointsBreakdown({ ...state, rules: { ...state.rules, bingo: 0 } }, placed('planets', 7, 4)), ['across']);
check($('.tl-score-bingo'), null);
noBingo.cancel();

const sevenWithCross = pointsBreakdown(withSeeds(placed('a', 6, 7)), placed('planets', 7, 4));
const combined = run(sevenWithCross, ['main', 'right']);
const [mainScore, crossScore] = sevenWithCross.words.map(word => word.score);
combined.finish(combined.bingoFlight - T.bingoHold / 2);
const bonusText = $('.tl-score-bingo'), total = $('.tl-score-total');
const [mainBranch, crossBranch] = $$('.tl-score-branch');
const mainNumber = mainBranch.querySelector('.tl-score-value');
const point = node => node.style.transform.match(/translate3d\(([^,]+)px,([^,]+)px/).slice(1).map(Number);
const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

const mainRest = mainBranch.style.transform, crossRest = crossBranch.style.transform;
const distanceBeforeFlight = gap(point(bonusText), point(mainBranch));
check([bonusText.hidden, total.hidden, words()], [false, true, [mainScore, crossScore]]);
combined.finish(combined.bingoFlight + T.bingoFlight / 3);
check([bonusText.hidden, gap(point(bonusText), point(mainBranch)) < distanceBeforeFlight], [false, true]);
combined.finish(combined.bingoCount + T.bingoCount / 2);
check([bonusText.hidden, total.hidden, words()[1]], [true, true, crossScore]);
check(words()[0] > mainScore && words()[0] < mainScore + 50, true);
check([scale(mainNumber) > 1.2, $('.tl-score-word-name').style.opacity,
  mainBranch.style.transform, crossBranch.style.transform], [true, '1', mainRest, crossRest]);
combined.finish(combined.wordsReady + T.mergeWait / 2);
check([total.hidden, words(), mainBranch.style.transform, crossBranch.style.transform],
  [true, [mainScore + 50, crossScore], mainRest, crossRest]);
combined.finish(combined.land(0) + Math.min(T.mergeStagger, T.mergeAppear) / 2);
check([total.hidden, total.textContent], [false, '+' + crossScore]);
combined.beforeFly();
check($('.tl-score-total').textContent, '+' + sevenWithCross.score);
const tally = combined.tally();
check(tally > 0 && tally < sevenWithCross.score, true);
combined.end();
check([combined.finished, frames.size, $('.tl-score-flight')], [true, 0, null]);

// Zoom towards the edge so several words' preferred positions clamp to the same part of the board.
{
  grid.getBoundingClientRect = () => box(-305, -320, 688, 688);
  const crowded = {
    score: 480,
    words: Array.from({ length: 6 }, (_, i) => ({
      w: 'alphabetical', r: 0, c: i, across: false, multiplier: 2, score: 80,
      letters: Array.from({ length: 12 }, () => ({ value: 3, multiplier: 1 })),
    })),
  };
  const flight = run(crowded, ['main', 'left', 'left', 'right', 'right', 'right']);
  flight.build(T.wordAppear + 1);
  const labels = $$('.tl-score-word-name').map(node => [parseFloat(node.style.left), parseFloat(node.style.top)]);
  const scores = $$('.tl-score-branch').map(point);
  for (const [i, [x, y]] of scores.entries()) {
    check(x > 15 + 43 && x < 375 - 65 && y >= 90 + 23 && y <= 450 - 20, true);
    check(scores.slice(0, i).every(([otherX, otherY]) => Math.abs(x - otherX) >= 70 || Math.abs(y - otherY) >= 36), true);
  }
  for (const [i, [x, y]] of labels.entries()) {
    check(x >= 15 + 54 && x <= 375 - 54 && y >= 90 + 9 && y <= 450 - 9, true);
    check(labels.slice(0, i).every(([otherX, otherY]) => Math.abs(x - otherX) >= 100 || Math.abs(y - otherY) >= 18), true);
  }
  flight.cancel();
  grid.getBoundingClientRect = originalGridRect;
}

const tuned = run(sevenWithCross, ['main', 'right'], { ...T, speed: 2, bingoHold: T.bingoHold + T.bingoFlight + T.bingoCount });
tuned.finish(combined.bingoCount + T.bingoCount / 2);   // the longer hold overlaps the usual count-up
check([$('.tl-score-bingo').hidden, $('.tl-score-total').hidden, words()], [false, true, [mainScore, crossScore]]);
tuned.beforeFly();
check($('.tl-score-total').textContent, '+' + sevenWithCross.score);
tuned.cancel();

const instant = run(seven, ['bingo'], { ...T, bingoBonus: 0, bingoAppear: 0, bingoFlight: 0, bingoCount: 0 });
instant.finish(instant.bingoCount + 1);
check([words(), $('.tl-score-bingo').hidden], [[seven.score], true]);
instant.cancel();
// Owner 2026-12-06: the sounds are planned on the animation's clock, each as its points show up.
{
  const breakdown = pointsBreakdown(state, placed('crazy', 7, 3));
  const flight = run(breakdown, ['across']);
  const sounds = flight.cues.map(cue => cue.event);
  check([sounds[0], sounds.at(-2), sounds.at(-1)], ['scorePoint', 'scoreFly', 'scoreCount']);
  check(flight.cues.every((cue, i) => !i || cue.at - flight.cues[i - 1].at >= 70), true);
  const letter = breakdown.words[0].letters[0], timing = letter.multiplier > 1 ? T.premium : T.letter;
  const hit = flight.arrival(0, 0) - (timing.span - timing.release) * .15;
  check(flight.cues[0].at, hit / T.buildSpeed);
  check([flight.build(hit - 1), words()[0] > 0], [0, false]);
  flight.build(hit + 1);
  check(words()[0], letter.value * letter.multiplier);
  // The multiplied number counts up with ticks, the last one as it reaches the word's score.
  const counting = flight.cues.filter(cue => cue.at > flight.bonusStart / T.buildSpeed && cue.event === 'scorePoint');
  check(counting.length > 2, true);
  flight.build(counting.at(-1).at * T.buildSpeed + .01);
  check(words()[0], breakdown.score);
  flight.cancel();
  check(flight.cues.stopped, true);
}

// A word along the bottom row: its number and label stay clear of the point where the words join.
{
  const seeded = withSeeds(placed('sno', 11, 6, false));
  const breakdown = pointsBreakdown(seeded, placed('wall', 14, 6));
  check(breakdown.words.length, 2);
  const flight = run(breakdown, ['main', 'right']);
  flight.build(flight.bonusStart + T.factorAppear);
  const names = $$('.tl-score-word-name');
  check(names.every(name => !name.hidden && Number(name.style.opacity) > .9), true);
  check($$('.tl-score-word').every(word => !word.hidden && Number(word.style.opacity) > .9), true);
  flight.cancel();
}
window.close();
console.log('Tiles score flight: ' + checks + ' checks passed');
