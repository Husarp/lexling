// Pass this function to page.evaluate on the dev server, at each phone size and theme.
export default async function tilesCardBoxes(theme) {
  const { newGame, pass } = await import('/js/tiles.js');
  const { settings, newGame: save } = await import('/js/store.js');
  const { applyTheme } = await import('/js/ui.js');
  const { setLang } = await import('/js/i18n.js');
  const $ = selector => document.querySelector(selector);
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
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
  async function open(state, toasted, ready) {
    const game = save({ mode: 'tiles', lang: 'en', state, toasted });
    const previous = $('.tl-play');
    location.hash = '#/game/' + game.id;
    await until(() => $('.tl-play') !== previous && $(ready), 'fixture did not open');
    await document.fonts.ready;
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
    return ['.mc.me', '.mc.them'].map(boxOf);
  }
  const initial = boxes(), checked = ['opening toast expiry'];
  function same(name) {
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
  function place(slot, column) {
    tap($('.rt[data-slot="' + slot + '"]'));
    const box = $('.tb').getBoundingClientRect();
    tap($('.tl-board'), box.left + (column + .5) * box.width / 15, box.top + box.height / 2);
  }

  place(0, 7);
  same('one tile and validation');
  place(1, 8);
  same('two tiles and live score');
  click('recall');
  same('recall');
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
  same('invalid word under the board');
  click('recall');
  same('invalid word cleared');
  click('exchange');
  same('exchange prompt');
  tap($('.rt[data-slot="2"]'));
  same('exchange selection');
  click('cancel');
  click('hint');
  same('hint picker');
  await until(() => $('[data-level=big]:enabled'), 'hints did not finish evaluating');
  same('hint evaluation');
  click('cancel');
  click('pass');
  same('pass confirmation');
  click('cancel');
  place(0, 7);
  place(1, 8);
  if ($('[data-act=play]').disabled) throw new Error('fixture could not play AT');
  click('play');
  same('play, rating and drawn letters');
  const firstFlight = $('.tl-score-flight');
  const ownScore = Number($('.ps.pc0').getAttribute('aria-label').split(': ').pop());
  if (!firstFlight || $('.ps.pc0 .total').textContent !== '0') {
    throw new Error('your points did not start the count-up on your score card');
  }
  if (!$('.mc-bag').textContent) throw new Error('fixture did not draw letters');
  await until(() => $('.mc.them button.pt'), 'computer did not play a word');
  same('computer play');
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
  same('computer score count-up');
  await until(() => !$('.mc-bag').textContent, 'drawn letters did not expire');
  same('five-second drawn-letters expiry and clock ticks');
  click('exchange');
  tap($('.rt[data-slot="0"]'));
  click('swap');
  same('exchange commit');
  return { theme: document.documentElement.dataset.theme, viewport: [innerWidth, innerHeight],
    board: Math.round($('.tl-board').getBoundingClientRect().width), boxes: boxes(), checked };
}
