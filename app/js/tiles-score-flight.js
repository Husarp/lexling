// Demo timings at 1×, in milliseconds. Stretch the letters and word bonuses,
// then shorten everything from the word merge through the scoreboard count.
export const SCORE_TIMING = {   // owner's tuned values (score-tune page, 2026-12-01), rounded to 10 ms
  speed: 1, buildSpeed: .6, finishDuration: .6, landingDelay: 100,
  wordAppear: 180, letterHit: 140,
  across: [650, 230], down: [720, 230], main: [670, 240],
  right: [850, 240], left: [780, 230], bingo: [550, 180],
  letter: { span: 370, release: 170 },
  premium: { span: 530, release: 320, reveal: 100 },
  lift: 110, sparkAppear: 80,
  bonusWait: 160, bingoBonusWait: 120, bonus: 550, bingoBonus: 470,
  factorAppear: 90, factorFade: 110, bonusCountDelay: 130, bonusCountTail: 100, bonusPulseTail: 100,
  bingoWait: 110, bingoAppear: 190, bingoHold: 270, bingoFlight: 250, bingoCountWait: 0, bingoCount: 260,
  mergeWait: 100, mergeStagger: 140, merge: 660, mergeAppear: 80, totalPulse: 150,
  promoteWait: 0, promote: 200,
  flyWait: 390, multiFlyWait: 830, bingoFlyWait: 730, bingoSingleFlyWait: 590,
  fly: 440, bingoFly: 390, cardWait: 0, card: 290, bingoCard: 240,
};

const HIT = .85;   // share of a spark's path after which its points count
const CUE_GAP = 70;   // ms between two scoring sounds at the least
const limit = (value, min, max) => Math.min(max, Math.max(min, value));
const progress = (time, start, duration) => time < start ? 0 : duration <= 0 ? 1 : limit((time - start) / duration, 0, 1);
const mix = (a, b, amount) => a + (b - a) * amount;
const blend = (a, b, amount) => ({ x: mix(a.x, b.x, amount), y: mix(a.y, b.y, amount) });
const around = (point, x, y) => ({ x: point.x + x, y: point.y + y });
const curve = (from, bend, to, amount) => blend(blend(from, bend, amount), blend(bend, to, amount), amount);
const easeOut = value => 1 - (1 - value) ** 2;
const smooth = value => value * value * (3 - 2 * value);
const accelerate = value => value * (.55 + .45 * value);
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
// Owner 2026-12-02: the number that flies to the card starts small and grows with the points it takes in.
const grow = value => .62 + .48 * Math.min(1, Math.sqrt(Math.max(0, value) / 50));
const pulse = (time, start, duration) => time < start ? 0 : Math.sin(Math.PI * progress(time, start, duration));
const rectGap = (a, b) => Math.max(b.left - a.right, a.left - b.right, b.top - a.bottom, a.top - b.bottom);
const boundsAt = ({ x, y }, left, right, top, bottom) =>
  ({ left: x - left, right: x + right, top: y - top, bottom: y + bottom });

export function setScoreText(node, value) {
  const text = String(value);
  if (node.textContent !== text) node.textContent = text;
}

function position(node, point, scale, opacity) {
  const hidden = opacity < .001;
  if (node.hidden !== hidden) node.hidden = hidden;
  if (node.hidden) return;
  node.style.transform = `translate3d(${point.x}px,${point.y}px,0) translate(-50%,-50%) scale(${scale})`;
  node.style.opacity = opacity;
}

export function animateScoreFlight(motion, board, grid, n, breakdown, waitForTiles, scoreText, count, finish, motionOn,
  { timing: T = SCORE_TIMING, schedule } = {}) {
  const quick = T.finishDuration;
  const multi = breakdown.words.length > 1, bingo = breakdown.bonus || 0;
  const main = breakdown.words[0];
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
    const liftSide = across ? 0 : Math.sign(options[0].x - middle.x);
    const [first, spacing] = multi ? (index ? ((liftSide || side) > 0 ? T.right : T.left) : T.main)
      : bingo ? T.bingo : across ? T.across : T.down;
    const node = float(multi ? 'tl-score-word tl-score-branch' : 'tl-score-word');
    node.classList.toggle('triple', multiplier % 3 === 0);
    const valueText = makeText('tl-score-value', node);
    if (bingo && !multi) {
      valueText.style.display = 'inline-block';
      valueText.style.transformOrigin = '50% 100%';
    }
    const factorText = float('tl-score-factor', node);
    factorText.textContent = '×' + multiplier;
    const nameText = multi ? makeText('tl-score-word-name') : null;
    if (nameText) nameText.textContent = word.w.toUpperCase();
    const letters = word.letters.map(({ value, multiplier: factor }, k) => {
      const spark = float('tl-score-spark');
      spark.dataset.factor = factor;
      const arrival = first + k * spacing, { span, release } = factor > 1 ? T.premium : T.letter;
      // The points count when the spark reaches its number, a little before its path ends.
      return { value, factor, points: value * factor, arrival, hit: arrival - (span - release) * (1 - HIT),
        x: c + (across ? k : 0), y: r + (across ? 0 : k), spark };
    });
    const bonus = index === 0 ? bingo : 0;
    return { options, side: liftSide, multiplier, score, bonus, mergeScore: score + bonus, node, valueText, factorText, nameText, letters,
      base: letters.reduce((sum, letter) => sum + letter.points, 0) };
  });
  const total = multi ? float('tl-score-total') : words[0].node;
  const bingoText = bingo ? float('tl-score-bingo') : null;
  if (bingoText) bingoText.textContent = '+' + bingo;
  const lastLetter = Math.max(...words.map(word => word.letters[word.letters.length - 1].arrival));
  const bonusStart = lastLetter + (bingo ? T.bingoBonusWait : T.bonusWait);
  const bonusDuration = bingo ? T.bingoBonus : T.bonus;
  const buildDuration = (bonusStart + bonusDuration) / T.buildSpeed;
  const bingoFlightStart = T.bingoWait + T.bingoAppear + T.bingoHold;
  const bingoCountStart = bingoFlightStart + T.bingoFlight + T.bingoCountWait;
  const wordsReady = bingo ? bingoCountStart + T.bingoCount : 0;
  const branches = multi ? words.slice().sort((a, b) => a.mergeScore - b.mergeScore) : [];
  branches.forEach((word, i) => {
    word.launch = wordsReady + T.mergeWait + i * T.mergeStagger;
    word.land = word.launch + T.merge;
  });
  const promoteStart = wordsReady + T.promoteWait;
  const ready = multi ? branches[branches.length - 1].land : promoteStart + T.promote;
  const flyWait = multi ? (bingo ? T.bingoFlyWait : T.multiFlyWait) : (bingo ? T.bingoSingleFlyWait : T.flyWait);
  const flyStart = ready + flyWait;
  const flyEnd = flyStart + (bingo ? T.bingoFly : T.fly);
  const cardStart = flyEnd + T.cardWait, cardDuration = bingo ? T.bingoCard : T.card;
  const end = cardStart + cardDuration;
  const delay = waitForTiles ? T.landingDelay : 0;
  // The words join away from their numbers. At a board edge the far side is cut off, so take the other one
  // (owner 2026-12-06: a word along the bottom row faded out, its number sat on the joining point).
  const mergeAt = side => main.across
    ? { x: limit(main.c + (main.letters.length - 1) / 2 + .5, 1, n - 2), y: limit(main.r + 5.15 * side, 1, n - 2) }
    : { x: limit(main.c + 2 * side, 1, n - 2), y: limit(main.r + (main.letters.length - 1) / 2 - 3, 1, n - 2) };
  const away = main.across && words[0].options[0].y > main.r ? -1 : 1;
  const mergeOptions = [mergeAt(away), mergeAt(-away)];
  let layout, sizes;

  function measureText() {
    // Measure the widest score strings together, before the frame starts changing the text.
    for (const word of words) {
      setScoreText(word.valueText, '+' + word.mergeScore);
      for (const letter of word.letters) {
        setScoreText(letter.spark, letter.factor > 1 ? `${letter.value}×${letter.factor}` : '+' + letter.points);
      }
    }
    if (multi) setScoreText(total, '+' + breakdown.score);
    const size = (node, height, width = node.textContent.length * height * .63) =>
      ({ width: node.offsetWidth || width, height: node.offsetHeight || height });
    for (const word of words) {
      word.size = size(word.node, multi ? 26 : 31);
      word.factorSize = size(word.factorText, multi ? 21 : 23);
      if (multi) word.nameSize = size(word.nameText, 18, 16 + word.nameText.textContent.length * 7);
      for (const letter of word.letters) letter.size = size(letter.spark, 19);
    }
    return { total: multi ? size(total, 41) : words[0].size, bingo: bingo ? size(bingoText, 27) : null };
  }

  function measure() {
    const bounds = motion.getBoundingClientRect(), box = grid.getBoundingClientRect();
    const boardBox = board.getBoundingClientRect(), card = scoreText().getBoundingClientRect();
    const scale = grid.offsetWidth ? box.width / grid.offsetWidth : 1;
    const pitch = (box.width + scale) / n;
    const rowPitch = (box.height + scale) / n;
    const local = (x, y) => ({ x: x - bounds.left, y: y - bounds.top });
    const clip = { left: Math.max(0, boardBox.left - bounds.left), right: Math.min(bounds.width, boardBox.right - bounds.left),
      top: Math.max(0, boardBox.top - bounds.top), bottom: Math.min(bounds.height, boardBox.bottom - bounds.top) };
    const first = local(box.left + (pitch - scale) / 2, box.top + (rowPitch - scale) / 2);
    const target = local(card.left + card.width / 2, card.top + card.height / 2);
    const geometry = [first.x, first.y, pitch, rowPitch, clip.left, clip.right, clip.top, clip.bottom];
    if (layout && geometry.every((value, i) => value === layout.geometry[i])) {
      layout.target = target;
      return layout;
    }
    const at = ({ x, y }) => ({ x: first.x + pitch * x, y: first.y + rowPitch * y });
    const fit = ({ x, y }, left, right, top, bottom) => ({
      x: limit(x, clip.left + left, clip.right - right),
      y: limit(y, clip.top + top, clip.bottom - bottom),
    });
    const contain = (point, size, scale = 1) => {
      const wide = size.width * scale / 2 + 3, high = size.height * scale / 2 + 3;
      return fit(point, wide, wide, high, high);
    };
    const occupied = [];
    for (const word of words) {
      const { width, height } = word.size;
      const scale = multi ? 1.24 : 1.46;
      const half = width * scale / 2 + 4;
      const right = word.multiplier > 1
        ? Math.max(half, (width / 2 + 7 + word.factorSize.width) * (multi ? 1 : 1.2) + 4) : half;
      const top = height * (multi ? .74 : .95) + 4, bottom = height * scale / 2 + 4;
      const labelHalf = multi ? word.nameSize.width / 2 + 4 : 0;
      const labelHeight = multi ? word.nameSize.height : 0;
      const place = point => {
        const anchor = fit(point, half, right, top, bottom);
        const label = multi ? {
          x: limit(anchor.x, clip.left + labelHalf, clip.right - labelHalf),
          y: anchor.y + height / 2 + labelHeight + 4 <= clip.bottom
            ? anchor.y + height / 2 + labelHeight / 2 + 2
            : anchor.y - top - labelHeight / 2,
        } : null;
        const parts = [boundsAt(anchor, half, right, top, bottom)];
        if (label) parts.push(boundsAt(label, labelHalf, labelHalf, labelHeight / 2, labelHeight / 2));
        const overlap = parts.reduce((sum, a) => sum + occupied.reduce((area, b) => area
          + Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left))
          * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)), 0), 0);
        return { anchor, label, parts, overlap };
      };
      const preferred = word.options.map(at);
      let chosen = place(preferred[0]);
      for (const point of preferred.slice(1)) {
        if (!chosen.overlap) break;
        const option = place(point);
        if (option.overlap < chosen.overlap) chosen = option;
      }
      // Crowded or zoomed boards can push several preferred positions against the same edge.
      // Search nearby screen positions before accepting an overlap.
      for (let radius = 24; chosen.overlap && radius < Math.max(clip.right - clip.left, clip.bottom - clip.top); radius += 24) {
        for (let y = -radius; y <= radius && chosen.overlap; y += 24) {
          for (let x = -radius; x <= radius && chosen.overlap; x += 24) {
            if (Math.max(Math.abs(x), Math.abs(y)) !== radius) continue;
            const option = place(around(preferred[0], x, y));
            if (option.overlap < chosen.overlap) chosen = option;
          }
        }
      }
      word.anchor = chosen.anchor;
      word.bounds = chosen.parts;
      occupied.push(...chosen.parts);
      if (chosen.label) {
        word.nameText.style.left = chosen.label.x + 'px';
        word.nameText.style.top = chosen.label.y + 'px';
      }
    }
    const clearance = point => Math.min(...words.map(word => distance(point, word.anchor)));
    const goals = mergeOptions.map(point => contain(at(point), sizes.total, 1.23));
    const goal = multi ? goals.find(point => clearance(point) >= 55)
      || goals.reduce((best, point) => clearance(point) > clearance(best) ? point : best) : words[0].anchor;
    return { geometry, pitch, clip, at, target, goal, contain };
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
      const scale = mix(.72, 1, rise);
      position(spark, layout.contain(blend(source, lift, easeOut(rise)), letter.size, scale), scale, progress(age, 0, T.sparkAppear));
      return;
    }
    setScoreText(spark, '+' + points);
    const travel = progress(age, timing.release, timing.span - timing.release);
    const bend = around(blend(lift, target, .55), word.side * pitch * .44, -pitch * .3);
    const scale = mix(1, .55, travel);
    const point = layout.contain(curve(lift, bend, target, smooth(travel)), letter.size, scale);
    position(spark, point, scale, progress(distance(point, target), 12, 15));
  }

  function renderTotal(time, start, scale, opacity) {
    start = layout.contain(start, sizes.total, scale);
    const travel = progress(time, flyStart, flyEnd - flyStart);
    const bend = around(blend(start, layout.target, .46), layout.pitch * .7, -layout.pitch * 1.6);
    position(total, curve(start, bend, layout.target, smooth(travel)), scale * mix(1, .47, travel),
      opacity * (1 - progress(travel, .8, .2)));
  }

  function render(elapsed) {
    sizes ??= measureText();
    layout = measure();
    const time = Math.min(elapsed, buildDuration) * T.buildSpeed;
    const finishTime = (elapsed - buildDuration) / quick;
    const { goal } = layout;
    const bingoProgress = bingo ? easeOut(progress(finishTime, bingoCountStart, T.bingoCount)) : 0;
    const bingoHit = bingo ? pulse(finishTime, bingoCountStart, T.bingoCount) : 0;
    const plus = value => value > 0 ? '+' + value : '';   // no 0 before the first points arrive; '+' from the start
    const appear = progress(time, 0, T.wordAppear);
    const merging = multi && finishTime > branches[0].launch && finishTime < branches[branches.length - 1].land;
    const moving = [];
    for (const word of words) {
      const target = word.anchor;
      let value = 0, bounce = 0, factorAlpha = 0;
      for (const letter of word.letters) {
        renderLetter(letter, word, target, time);
        if (time >= letter.hit) value += letter.points;
        // Branch numbers start pulsing as the spark disappears and its points count.
        bounce = Math.max(bounce, pulse(time, multi ? letter.hit : letter.arrival, T.letterHit));
      }
      if (word.multiplier > 1 && time >= bonusStart) {
        const age = time - bonusStart, countDelay = Math.min(T.bonusCountDelay, bonusDuration);
        const countSpan = bonusDuration - countDelay - T.bonusCountTail;
        value = finishTime >= 0 ? word.score : Math.floor(mix(word.base, word.score, easeOut(progress(age, countDelay, countSpan))));
        factorAlpha = finishTime >= 0 ? 0 : progress(age, 0, T.factorAppear)
          * (1 - progress(age, bonusDuration - T.factorFade, T.factorFade));
        bounce = Math.max(bounce, pulse(age, countDelay, countSpan + T.bonusCountTail - T.bonusPulseTail));
      }
      value += Math.floor(word.bonus * bingoProgress);
      const bonusBounce = word.bonus ? bingoHit : 0;
      word.factorText.style.opacity = factorAlpha;
      const restScale = multi ? mix(.72, 1, easeOut(appear)) : mix(.72, 1, easeOut(appear)) * grow(value) + bounce * .10;
      setScoreText(word.valueText, plus(value));
      const numberBounce = multi ? Math.max(bounce, bonusBounce) : bonusBounce;
      word.valueText.style.transform = numberBounce > 0 ? `scale(${1 + numberBounce * .24})` : '';
      if (multi) {
        const travel = progress(finishTime, word.launch, word.land - word.launch);
        // Keep the label in place until it fades during the merge.
        const labelOpacity = appear * (1 - progress(travel, 0, .27));
        const hidden = labelOpacity < .001;
        if (word.nameText.hidden !== hidden) word.nameText.hidden = hidden;
        if (!hidden) word.nameText.style.opacity = labelOpacity;
        const bend = around(blend(target, goal, .35), (target.x - goal.x) * .18, -layout.pitch * .65);
        const scale = mix(restScale, .73, travel);
        const point = travel ? layout.contain(curve(target, bend, goal, accelerate(travel)), word.size, scale * 1.24) : target;
        const shown = travel ? appear * progress(distance(point, goal), 24, 18) : appear;
        if (merging && travel > 0 && travel < 1 && shown > .001) {
          const half = word.size.width * scale * .62 + 3, high = word.size.height * scale * .74 + 3;
          moving.push({ word, point, scale, shown, bounds: boundsAt(point, half, half, high, high) });
        } else {
          position(word.node, point, scale, shown);
        }
      } else {
        const rise = easeOut(progress(finishTime, promoteStart, T.promote));
        renderTotal(finishTime, target, restScale * mix(1, 41 / 31, rise), appear);
      }
    }
    if (moving.length) {
      // Stationary scores take priority. Of the words already moving, the first to launch does.
      const obstacles = branches.filter(word => finishTime <= word.launch).flatMap(word => word.bounds);
      moving.sort((a, b) => a.word.launch - b.word.launch);
      for (const { word, point, scale, shown, bounds } of moving) {
        const clearance = Math.min(...obstacles.map(other => rectGap(bounds, other)));
        const opacity = shown * progress(clearance, 0, 7);
        position(word.node, point, scale, opacity);
        if (opacity > .001) obstacles.push(bounds);
      }
    }
    if (multi) {
      const hits = branches.filter(word => finishTime >= word.land);
      const value = hits.reduce((sum, word) => sum + word.mergeScore, 0);
      const alpha = progress(finishTime, branches[0].land, T.mergeAppear);
      const hit = hits.length ? pulse(finishTime, hits[hits.length - 1].land, T.totalPulse) : 0;
      setScoreText(total, plus(value));
      renderTotal(finishTime, goal, grow(value) + hit * .13, alpha);
    }
    if (bingo) {
      const target = words[0].anchor;
      const pitch = layout.pitch, direction = target.x + pitch * 3.65 < layout.clip.right - 16 ? 1 : -1;
      const source = around(target, direction * pitch * 3.65, pitch * .1);
      const travel = progress(finishTime, bingoFlightStart, T.bingoFlight);
      const alpha = progress(finishTime, T.bingoWait, T.bingoAppear);
      const scale = mix(.78, 1, easeOut(alpha)) * mix(1, .53, travel);
      const point = layout.contain(curve(source, around(blend(source, target, .48), 0, -pitch), target, accelerate(travel)),
        sizes.bingo, scale);
      position(bingoText, point, scale, alpha * progress(distance(point, target), 26, 16));
    }
    count(Math.floor(breakdown.score * easeOut(progress(finishTime, cardStart, cardDuration))));
  }

  // Every sound is planned up front on the animation's clock, so it plays as its points show up.
  const atBuild = time => time / T.buildSpeed, atFinish = time => buildDuration + time * quick;
  const plan = [];
  for (const word of words) {
    for (const letter of word.letters) if (letter.points > 0) plan.push(['scorePoint', atBuild(letter.hit)]);
    if (word.multiplier > 1 && word.score > word.base) {
      // A tick as the multiplied number counts up, the last one as it reaches its value.
      const countDelay = Math.min(T.bonusCountDelay, bonusDuration), countSpan = bonusDuration - countDelay - T.bonusCountTail;
      for (let value = word.base + 1; value <= word.score; value++) {
        const share = (value - word.base) / (word.score - word.base);
        plan.push(['scorePoint', atBuild(bonusStart + countDelay + (1 - Math.sqrt(1 - share)) * countSpan), value === word.score]);
      }
    }
  }
  if (bingo) plan.push(['scorePoint', atFinish(bingoCountStart)]);
  for (const word of branches) plan.push(['scorePoint', atFinish(word.land)]);
  plan.push(['scoreFly', atFinish(flyStart)], ['scoreCount', atFinish(cardStart)]);
  plan.sort((a, b) => a[1] - b[1]);
  const cues = [];
  for (const [event, at, keep] of plan) {
    const last = cues[cues.length - 1];
    if (last && at - last.at < CUE_GAP * T.speed) {
      // Too close to hear apart: the final tick of a count or a stronger cue takes the place of a plain one.
      if (event === 'scorePoint' && !keep) continue;
      if (last.event === 'scorePoint' && !last.keep) cues.pop();
    }
    cues.push({ event, at, keep });
  }

  const started = performance.now() + delay / T.speed;
  const stopSounds = schedule?.(cues.map(({ event, at }) => ({ event, at: started + at / T.speed }))) ?? (() => {});
  const visibility = () => { if (document.visibilityState === 'hidden') finish(false); };
  let frame = requestAnimationFrame(tick);
  layer.hidden = true;
  document.addEventListener('visibilitychange', visibility);
  function tick(stamp) {
    if (!motion.isConnected || document.visibilityState === 'hidden' || !motionOn()) { finish(false); return; }
    const elapsed = (stamp - started) * T.speed;
    if (elapsed >= buildDuration + end * quick) { finish(true); return; }
    if (elapsed >= 0) {
      if (layer.hidden) layer.hidden = false;
      render(elapsed);
    }
    frame = requestAnimationFrame(tick);
  }
  return () => {
    stopSounds();
    cancelAnimationFrame(frame);
    document.removeEventListener('visibilitychange', visibility);
    layer.remove();
  };
}
