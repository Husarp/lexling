// Demo timings at 1×, in milliseconds. Stretch the letters and word bonuses,
// then shorten everything from the word merge through the scoreboard count.
const SCORE_TIMING = {
  buildSpeed: .6, finishDuration: .6, landingDelay: 100,
  wordAppear: 180, letterHit: 140,
  across: [650, 230], down: [720, 230], main: [665, 240],
  right: [850, 235], left: [775, 230], bingo: [550, 175],
  letter: { span: 365, release: 169 },
  premium: { span: 525, release: 324, reveal: 102 },
  lift: 110, sparkAppear: 76,
  bonusWait: 160, bingoBonusWait: 115, bonus: 550, bingoBonus: 470,
  factorAppear: 86, factorFade: 105, bonusCountDelay: 130, bonusCountTail: 100, bonusPulseTail: 95,
  mergeWait: 95, mergeStagger: 135, merge: 410, mergeAppear: 82, totalPulse: 145, promote: 145,
  bingoWait: 32, bingoAppear: 90, bingoHold: 125, bingoFlight: 153, bingoCount: 190,
  flyWait: 240, bingoFlyWait: 140, multiHold: 590,  // multiHold: the merged total (several words or +50) rests before flying; +50 30% sooner (owner, 2026-11-30)
  fly: 440, bingoFly: 390, card: 290, bingoCard: 240,
};

const limit = (value, min, max) => Math.min(max, Math.max(min, value));
const progress = (time, start, duration) => limit((time - start) / duration, 0, 1);
const mix = (a, b, amount) => a + (b - a) * amount;
const blend = (a, b, amount) => ({ x: mix(a.x, b.x, amount), y: mix(a.y, b.y, amount) });
const around = (point, x, y) => ({ x: point.x + x, y: point.y + y });
const curve = (from, bend, to, amount) => blend(blend(from, bend, amount), blend(bend, to, amount), amount);
const easeOut = value => 1 - (1 - value) ** 2;
const smooth = value => value * value * (3 - 2 * value);
const accelerate = value => value * (.55 + .45 * value);
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const pulse = (time, start, duration) => time < start ? 0 : Math.sin(Math.PI * progress(time, start, duration));

export function setScoreText(node, value) {
  const text = String(value);
  if (node.textContent !== text) node.textContent = text;
}

function position(node, point, scale, opacity) {
  node.hidden = opacity < .001;
  if (node.hidden) return;
  node.style.transform = `translate3d(${point.x}px,${point.y}px,0) translate(-50%,-50%) scale(${scale})`;
  node.style.opacity = opacity;
}

export function animateScoreFlight(motion, board, grid, n, breakdown, waitForTiles, scoreText, count, finish, motionOn) {
  const T = SCORE_TIMING, quick = T.finishDuration;
  const multi = breakdown.words.length > 1, bingo = breakdown.bonus;
  const main = breakdown.words[0], anchors = [];
  const layer = document.createElement('div');
  layer.className = 'tl-score-flight';
  motion.append(layer);
  const makeText = (className, parent = layer) => {
    const node = document.createElement('span');
    node.className = className;
    parent.append(node);
    return node;
  };
  const float = (className, parent) => makeText('tl-score-float ' + className, parent);

  const words = breakdown.words.map((word, index) => {
    const { r, c, across, multiplier, score } = word;
    const half = (word.letters.length - 1) / 2;
    const middle = { x: c + (across ? half : 0), y: r + (across ? 0 : half) };
    const room = across ? middle.y : middle.x;
    const preferred = across ? (multi && !index ? 1 : -1) : (!multi || !index || c >= main.c + 2 ? 1 : -1);
    const side = room + 2 * preferred < 0 || room + 2 * preferred >= n - 1 ? -preferred : preferred;
    const gap = multi && index ? (side > 0 ? 2.98 : 1.53) : across ? (multi ? 1.82 : bingo ? 1.8 : 2.08) : 2.4;
    const along = across ? (multi ? -.05 : bingo ? -.2 : 0) : multi && index ? (side > 0 ? .57 : -.25) : -.05;
    const anchorAt = (direction, shift = along) => ({
      x: limit(middle.x + (across ? shift : gap * direction), .5, n - 1.5),
      y: limit(middle.y + (across ? gap * direction : shift), .65, n - 1.65),
    });
    const options = [anchorAt(side), anchorAt(-side), anchorAt(side, -2.5), anchorAt(side, 2.5)];
    const anchor = options.find(point => anchors.every(other => distance(point, other) >= 2.4)) || options[0];
    anchors.push(anchor);
    const liftSide = across ? 0 : Math.sign(anchor.x - middle.x);
    const [first, spacing] = multi ? (index ? ((liftSide || side) > 0 ? T.right : T.left) : T.main)
      : bingo ? T.bingo : across ? T.across : T.down;
    const node = float(multi ? 'tl-score-word tl-score-branch' : 'tl-score-word');
    node.classList.toggle('triple', multiplier % 3 === 0);
    const valueText = makeText('tl-score-value', node);
    const factorText = float('tl-score-factor', node);
    factorText.textContent = '×' + multiplier;
    const nameText = multi ? makeText('tl-score-word-name', node) : null;
    if (nameText) nameText.textContent = word.w.toUpperCase();
    const letters = word.letters.map(({ value, multiplier: factor }, k) => {
      const spark = float('tl-score-spark');
      spark.dataset.factor = factor;
      return { value, factor, points: value * factor, arrival: first + k * spacing,
        x: c + (across ? k : 0), y: r + (across ? 0 : k), spark };
    });
    return { anchor, side: liftSide, multiplier, score, node, valueText, factorText, nameText, letters,
      base: letters.reduce((sum, letter) => sum + letter.points, 0) };
  });
  const total = multi ? float('tl-score-total') : words[0].node;
  const bingoText = bingo ? float('tl-score-bingo') : null;
  if (bingoText) bingoText.textContent = '+' + bingo;
  const lastLetter = Math.max(...words.map(word => word.letters[word.letters.length - 1].arrival));
  const bonusStart = lastLetter + (bingo ? T.bingoBonusWait : T.bonusWait);
  const bonusDuration = bingo ? T.bingoBonus : T.bonus;
  const buildDuration = (bonusStart + bonusDuration) / T.buildSpeed;
  const branches = multi ? words.slice().sort((a, b) => a.score - b.score) : [];
  branches.forEach((word, i) => {
    word.launch = T.mergeWait + i * T.mergeStagger;
    word.land = word.launch + T.merge;
  });
  const mergedAt = multi ? branches[branches.length - 1].land : 0;
  const bingoStart = mergedAt + T.bingoWait;
  const bingoLand = bingoStart + T.bingoHold + T.bingoFlight;
  const ready = bingo ? bingoLand + T.bingoCount : mergedAt;
  const flyStart = ready + (bingo ? T.bingoFlyWait : T.flyWait) + (multi || bingo ? T.multiHold : 0);
  const flyEnd = flyStart + (bingo ? T.bingoFly : T.fly);
  const end = flyEnd + (bingo ? T.bingoCard : T.card);
  const delay = waitForTiles ? T.landingDelay : 0;
  const merge = { x: limit(main.c + (main.across ? (main.letters.length - 1) / 2 + .5 : 2), 1, n - 2),
    y: limit(main.r + (main.across ? (words[0].anchor.y > main.r ? -5.15 : 5.15) : (main.letters.length - 1) / 2 - 3), 1, n - 2) };
  let layout;

  function measure() {
    const bounds = motion.getBoundingClientRect(), box = grid.getBoundingClientRect();
    const boardBox = board.getBoundingClientRect(), card = scoreText().getBoundingClientRect();
    const scale = grid.offsetWidth ? box.width / grid.offsetWidth : 1;
    const pitch = (box.width + scale) / n;
    const local = (x, y) => ({ x: x - bounds.left, y: y - bounds.top });
    const clip = { left: boardBox.left - bounds.left, right: boardBox.right - bounds.left,
      top: boardBox.top - bounds.top, bottom: boardBox.bottom - bounds.top };
    const at = ({ x, y }) => local(box.left + pitch * (x + .5) - scale / 2, box.top + pitch * (y + .5) - scale / 2);
    return {
      pitch, clip, at, target: local(card.left + card.width / 2, card.top + card.height / 2),
      anchor: point => {
        const { x, y } = at(point);
        return { x: limit(x, clip.left + 18, clip.right - 34), y: limit(y, clip.top + 17, clip.bottom - 28) };
      },
    };
  }

  function renderLetter(letter, word, target, time) {
    const { spark, factor, value, points } = letter;
    const timing = factor > 1 ? T.premium : T.letter;
    const age = time - letter.arrival + timing.span;
    if (age <= 0 || age >= timing.span) { spark.hidden = true; return; }
    const source = layout.at(letter), { pitch, clip } = layout, { x, y } = source;
    if (x < clip.left || x > clip.right || y < clip.top || y > clip.bottom) { spark.hidden = true; return; }
    const lift = around(source, pitch * word.side * (multi && word.side > 0 ? 1.22 : .72),
      pitch * (word.side ? (multi && word.side > 0 ? -.48 : -.24) : -.68));
    if (age < timing.release) {
      setScoreText(spark, factor > 1 && age >= timing.reveal ? `${value}×${factor}` : '+' + value);
      const rise = progress(age, 0, T.lift);
      position(spark, blend(source, lift, easeOut(rise)), mix(.72, 1, rise), progress(age, 0, T.sparkAppear));
      return;
    }
    setScoreText(spark, '+' + points);
    const travel = progress(age, timing.release, timing.span - timing.release);
    const bend = around(blend(lift, target, .55), word.side * pitch * .44, -pitch * .3);
    const point = curve(lift, bend, target, smooth(travel)), shown = progress(distance(point, target), 12, 15);
    if (travel >= .85) letter.inside = true;   // counted as it disappears into the number, not after (owner, 2026-11-30)
    position(spark, point, mix(1, .55, travel), shown);
  }

  function renderTotal(time, start, scale, opacity) {
    const travel = progress(time, flyStart, flyEnd - flyStart);
    const bend = around(blend(start, layout.target, .46), layout.pitch * .7, -layout.pitch * 1.6);
    position(total, curve(start, bend, layout.target, smooth(travel)), scale * mix(1, .47, travel),
      opacity * (1 - progress(travel, .8, .2)));
  }

  function render(elapsed) {
    layout = measure();
    const time = Math.min(elapsed, buildDuration) * T.buildSpeed;
    const finishTime = (elapsed - buildDuration) / quick;
    const goal = layout.anchor(multi ? merge : words[0].anchor);
    const bingoProgress = bingo ? easeOut(progress(finishTime, bingoLand, T.bingoCount)) : 0;
    const bingoPoints = Math.floor(bingo * bingoProgress);
    const bingoHit = bingo ? pulse(finishTime, bingoLand, T.bingoCount) * .11 : 0;
    const plus = value => value > 0 ? '+' + value : '';   // no 0 before the first points arrive; '+' from the start
    const appear = progress(time, 0, T.wordAppear);
    for (const word of words) {
      const target = layout.anchor(word.anchor);
      let value = 0, bounce = 0, factorAlpha = 0;
      for (const letter of word.letters) {
        renderLetter(letter, word, target, time);
        if (letter.inside || time >= letter.arrival) value += letter.points;
        bounce = Math.max(bounce, pulse(time, letter.arrival, T.letterHit));
      }
      if (word.multiplier > 1 && time >= bonusStart) {
        const age = time - bonusStart, countSpan = bonusDuration - T.bonusCountDelay - T.bonusCountTail;
        value = Math.floor(mix(word.base, word.score, easeOut(progress(age, T.bonusCountDelay, countSpan))));
        factorAlpha = finishTime >= 0 ? 0 : progress(age, 0, T.factorAppear)
          * (1 - progress(age, bonusDuration - T.factorFade, T.factorFade));
        bounce = Math.max(bounce, pulse(age, T.bonusCountDelay, countSpan + T.bonusCountTail - T.bonusPulseTail));
      }
      word.factorText.style.opacity = factorAlpha;
      const restScale = mix(.72, 1, easeOut(appear)) + (multi ? 0 : bounce * .10);
      if (multi) {
        setScoreText(word.valueText, plus(value));
        word.valueText.style.transform = bounce ? `scale(${1 + bounce * .14})` : '';   // only the number grows, upwards
        const travel = progress(finishTime, word.launch, word.land - word.launch);
        word.nameText.style.opacity = 1 - progress(travel, 0, .27);
        const bend = around(blend(target, goal, .35), (target.x - goal.x) * .18, -layout.pitch * .65);
        const point = curve(target, bend, goal, accelerate(travel));
        const shown = appear * progress(distance(point, goal), 24, 18);
        if (travel >= .85) word.inside = true;
        position(word.node, point, mix(restScale, .73, travel), shown);
      } else {
        setScoreText(word.valueText, plus(value + bingoPoints));
        const rise = easeOut(progress(finishTime, 0, T.promote));
        renderTotal(finishTime, target, mix(restScale, 41 / 31, rise) + bingoHit, appear);
      }
    }
    if (multi) {
      const hits = branches.filter(word => word.inside || finishTime >= word.land);
      const value = hits.reduce((sum, word) => sum + word.score, bingoPoints);
      const alpha = progress(finishTime, branches[0].land, T.mergeAppear);
      const hit = hits.length ? pulse(finishTime, hits[hits.length - 1].land, T.totalPulse) : 0;
      setScoreText(total, plus(value));
      renderTotal(finishTime, goal, mix(.76, 1.04, hits.length / branches.length) + hit * .13 + bingoHit, alpha);
    }
    if (bingo) {
      const pitch = layout.pitch, direction = goal.x + pitch * 3.65 < layout.clip.right - 16 ? 1 : -1;
      const source = around(goal, direction * pitch * 3.65, pitch * .1);
      const travel = progress(finishTime, bingoStart + T.bingoHold, T.bingoFlight);
      const alpha = progress(finishTime, bingoStart, T.bingoAppear);
      const point = curve(source, around(blend(source, goal, .48), 0, -pitch), goal, accelerate(travel));
      position(bingoText, point, mix(.78, 1, easeOut(alpha)) * mix(1, .53, travel),
        alpha * progress(distance(point, goal), 26, 16));
    }
    count(Math.floor(breakdown.score * easeOut(progress(finishTime, flyEnd, end - flyEnd))));
  }

  const started = performance.now() + delay;
  const visibility = () => { if (document.visibilityState === 'hidden') finish(); };
  let frame = requestAnimationFrame(tick);
  layer.hidden = true;
  document.addEventListener('visibilitychange', visibility);
  function tick(stamp) {
    if (!motion.isConnected || document.visibilityState === 'hidden' || !motionOn()) { finish(); return; }
    const elapsed = stamp - started;
    if (elapsed >= buildDuration + end * quick) { finish(); return; }
    if (elapsed >= 0) { layer.hidden = false; render(elapsed); }
    frame = requestAnimationFrame(tick);
  }
  return () => {
    cancelAnimationFrame(frame);
    document.removeEventListener('visibilitychange', visibility);
    layer.remove();
  };
}
