// Pass this function to page.evaluate on the dev server, at each phone size and theme.
export default async function tilesCardBoxes(theme) {
  const { newGame, pass } = await import('/js/tiles.js');
  const { settings, newGame: save } = await import('/js/store.js');
  const { applyTheme, applyTextSize } = await import('/js/ui.js');
  const { setLang } = await import('/js/i18n.js');
  const { PROTOCOL } = await import('/js/session.js');
  const $ = selector => document.querySelector(selector);
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const frame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  async function until(test, name, timeout = 5000) {
    for (let i = 0; i < timeout / 50; i++) {
      if (test()) return;
      await sleep(50);
    }
    throw new Error(name);
  }

  settings.theme = theme;
  settings.tilesRate = true;
  settings.tilesUnder = 'both';
  setLang('pl');
  applyTheme();
  const start = newGame({ lang: 'en', players: [{}, { cpu: 'normal' }], first: 0, seed: 1,
    rules: { hints: true, rating: true } });
  async function open(state, toasted, ready, link) {
    const game = save({ mode: 'tiles', lang: 'en', state, toasted, link });
    const previous = $('.tl-play');
    location.hash = '#/game/' + game.id;
    await until(() => $('.tl-play') !== previous && $(ready), 'fixture did not open');
    await document.fonts.ready;
    await frame();
  }
  const boxOf = selector => {
    const { x, y, width, height } = $(selector).getBoundingClientRect();
    return [x, y, width, height];
  };
  await open(start, false, '.tl-toast');
  const beforeToast = boxOf('.mc.me');
  await until(() => !$('.tl-toast'), 'opening toast did not expire');
  if (String(boxOf('.mc.me')) !== String(beforeToast)) throw new Error('opening toast moved the card');

  const state = pass(pass(start));
  state.racks = [[...'atxzefg'], [...'catsren']];
  await open(state, true, '.mc.them');

  function boxes() {
    return ['.mc.me', '.mc.them', '.tl-board'].map(boxOf);
  }
  let initial = boxes();
  const checked = ['opening toast expiry'];
  async function same(name) {
    await frame();
    const actual = boxes();
    if (JSON.stringify(actual) !== JSON.stringify(initial)) {
      throw new Error(name + ' changed card boxes: ' + JSON.stringify({ initial, actual }));
    }
    checked.push(name);
  }
  const click = act => $('[data-act="' + act + '"]').click();
  function tap(el, clientX = 0, clientY = 0) {
    for (const type of ['pointerdown', 'pointerup']) {
      el.dispatchEvent(new PointerEvent(type, { bubbles: true, isPrimary: true, pointerId: 1, clientX, clientY }));
    }
  }
  function cell(column) {
    const box = $('.tb').getBoundingClientRect();
    tap($('.tl-board'), box.left + (column + .5) * box.width / 15, box.top + box.height / 2);
  }
  function place(slot, column) {
    tap($('.rt[data-slot="' + slot + '"]'));
    cell(column);
  }

  place(0, 7);
  await same('one tile and validation');
  place(1, 8);
  await same('two tiles and live score');
  cell(7);
  const selected = $('[data-i="112"].sel');
  if (!selected || getComputedStyle(selected, '::before').borderTopWidth !== '3px')
    throw new Error('the first draft tap did not highlight its tile');
  cell(8);
  if (!$('[data-i="112"].new').textContent.startsWith('t') ||
      !$('[data-i="113"].new').textContent.startsWith('a')) throw new Error('the second draft tap did not swap');
  cell(8);
  tap($('.rt[data-slot="2"]'));
  if ($('[data-i="113"].new')) throw new Error('tapping the rack did not return the selected draft');
  await same('draft tap swap and return');
  click('recall');
  await same('recall');
  const note = $('#tl-move-error');
  const reserved = boxOf('#tl-move-error');
  place(2, 7);
  place(3, 8);
  if (!note.classList.contains('visible') || !note.textContent.includes('Brak w słowniku: XZ')
      || note.scrollHeight > note.clientHeight) {
    throw new Error('missing dictionary validation below the board');
  }
  if (note.getBoundingClientRect().top !== $('.tl-board').getBoundingClientRect().bottom
      || String(boxOf('#tl-move-error')) !== String(reserved)) throw new Error('validation moved out of its reserved strip');
  await same('invalid word under the board');
  click('recall');
  await same('invalid word cleared');
  click('exchange');
  await same('exchange prompt');
  tap($('.rt[data-slot="2"]'));
  await same('exchange selection');
  click('cancel');
  click('hint');
  await same('hint picker');
  await until(() => $('[data-level=big]:enabled'), 'hints did not finish evaluating');
  await same('hint evaluation');
  click('cancel');
  click('pass');
  await same('pass confirmation');
  click('cancel');
  place(0, 7);
  place(1, 8);
  if ($('[data-act=play]').disabled) throw new Error('fixture could not play AT');
  click('play');
  await same('play, rating and drawn letters');
  const firstFlight = $('.tl-score-flight');
  const ownScore = Number($('.ps.pc0').getAttribute('aria-label').split(': ').pop());
  if (!firstFlight || $('.ps.pc0 .total').textContent !== '0') {
    throw new Error('your points did not start the count-up on your score card');
  }
  if (!$('.mc-bag').textContent) throw new Error('fixture did not draw letters');
  await until(() => $('.mc.them button.pt'), 'computer did not play a word');
  await same('computer play');
  if (firstFlight.isConnected || $('.ps.pc0 .total').textContent !== String(ownScore)) {
    throw new Error('the computer move did not settle the earlier score flight');
  }
  const points = $('.mc.them button.pt');
  if (getComputedStyle(points).textDecorationLine !== 'none') throw new Error('opponent points are underlined');
  points.click();
  if (!$('.tl-points-dialog[open]')) throw new Error('opponent points are not tappable');
  $('.tl-points-dialog [data-close], .tl-points-dialog .gs-close').click();

  const other = $('.ps.pc1'), total = other.querySelector('.total');
  const gain = $('.tl-score-flight');
  const expected = Number(other.getAttribute('aria-label').split(': ').pop());
  if (!gain || total.textContent !== '0') {
    throw new Error('computer points did not start the count-up on its score card');
  }
  await until(() => total.textContent === String(expected), 'computer score did not count up', 8000);
  await same('computer score count-up');
  await until(() => !$('.mc-bag').textContent, 'drawn letters did not expire');
  await same('five-second drawn-letters expiry and clock ticks');
  click('exchange');
  tap($('.rt[data-slot="0"]'));
  click('swap');
  await same('exchange commit');

  for (const approval of [false, true]) {
    const label = approval ? 'approval' : 'veto';
    const ballot = pass(pass(newGame({ lang: 'en', players: [{}, {}], first: 0, seed: 1,
      rules: { open: true, rating: false, veto: !approval, wordsVote: approval } })));
    ballot.racks[0] = [...'atxzefg'];
    await open(ballot, true, '.mc.them');
    initial = boxes();
    place(approval ? 2 : 0, 7);
    place(approval ? 3 : 1, 8);
    click('play');
    if (!$('.tl-vote:not([hidden])')) throw new Error(label + ' did not open');
    await same(label + ' vote start');
    const vote = boxOf('.tl-vote'), area = boxOf('.tl-messages');
    if (JSON.stringify(vote) !== JSON.stringify(area)) throw new Error(label + ' does not fit the reserved area');
    $('.tl-voter [data-veto="' + approval + '"]').click();
    if (!$('.tl-vote-result.yes')) throw new Error(label + ' was not accepted');
    await same(label + ' vote end');
    await until(() => $('.tl-vote[hidden]'), 'vote result did not expire');
    await same(label + ' result expiry');
    click('pass');
    await same(label + ' pass confirmation');
    click('passYes');
    await same(label + ' pass commit');
  }

  const handlers = new Map(), sent = [];
  window.__netMock = { lan: {
    state: async () => ({ supported: true, on: true }), host: async () => ({}), close: async () => {},
    addListener(event, fn) { handlers.set(event, fn); return { remove() { handlers.delete(event); } }; },
    send: async ({ text }) => sent.push(JSON.parse(text)),
  } };
  settings.tilesReactions = true;
  const linked = pass(pass(newGame({ lang: 'en', players: [{}, {}], first: 0, seed: 1, rules: { rating: false } })));
  await open(linked, true, '.mc.them', { kind: 'lan', role: 'host', me: 0, id: 'boxes' });
  await until(() => handlers.has('connected'), 'host did not start');
  handlers.get('connected')({ id: 'peer', role: 'host', address: 'AA' });
  handlers.get('message')({ id: 'peer', text: JSON.stringify({ t: 'hello', v: PROTOCOL }) });
  click('netLetIn');
  await until(() => $('.tl-reaction-toggle:not([hidden]):enabled'), 'reaction button not available');
  initial = boxes();
  $('.tl-reaction-toggle').click();
  if ($('#tl-reaction-picker').hidden) throw new Error('reaction picker did not open');
  await same('reaction picker open');
  $('.tl-reaction-toggle').click();
  await same('reaction picker close');
  $('.tl-reaction-toggle').click();
  $('[data-reaction="joy"]').click();
  if (!sent.some(x => x.t === 'reaction')) throw new Error('reaction was not sent');
  await same('reaction send');

  settings.textSize = '150';
  applyTextSize();
  const long = newGame({ lang: 'en', board: 'big', players: [{}, {}], first: 0, seed: 1, rules: { open: true, rating: false } });
  const words = ['electroencephalograms', 'interdepartmental', 'spectrophotometry', 'anthropomorphising',
    'professionalisation', 'internationalisation', 'characteristically', 'counterdemonstrations'];
  long.moves = [0, 1].map(p => ({ p, kind: 'play', bingo: true, score: 200,
    words: words.map(w => ({ w, score: 20 })) }));
  await open(long, true, '.mc.them');
  initial = boxes();
  const fits = selector => {
    for (const el of document.querySelectorAll(selector)) {
      if (el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight || getComputedStyle(el).overflow !== 'hidden')
        throw new Error('card content overflows: ' + el.className + ' ' + el.textContent);
    }
  };
  fits('.mc .w');
  if (document.querySelectorAll('.mc .w .mw').length !== 2 * words.length) throw new Error('long move lost words');
  checked.push('long multiword cards at largest text size');
  click('exchange');
  for (let i = 0; i < 7; i++) tap($('.rt[data-slot="' + i + '"]'));
  fits('.mc .msg, .mc .w');
  await same('large exchange text');
  settings.textSize = '100';
  applyTextSize();
  return { theme: document.documentElement.dataset.theme, viewport: [innerWidth, innerHeight],
    board: Math.round($('.tl-board').getBoundingClientRect().width), boxes: boxes(), checked };
}
