// Saved games snapshots and read-only result screens (owner, 2026-11-26).
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';

const { window } = new JSDOM('<div id="root"></div>', { url: 'https://lexling.test/' });
for (const key of ['window', 'document', 'location', 'navigator', 'localStorage', 'getComputedStyle', 'CustomEvent']) {
  Object.defineProperty(globalThis, key, { configurable: true, value: window[key] });
}
window.Element.prototype.scrollTo = function ({ top }) { this.scrollTop = top; };
window.scrollTo = () => {};
window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
window.HTMLDialogElement.prototype.close = function () { this.open = false; };
window.Range.prototype.getBoundingClientRect = () => ({ left: 0, right: 0 });
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
globalThis.ResizeObserver = class { observe() {} disconnect() {} };
const fetches = [];
globalThis.fetch = async path => {
  fetches.push(path);
  assert.match(path, /^data\/en\/(?:tiles(?:-familiar)?\.bin|ac\.(?:bin|txt)|extra\.txt|vocab\.json|pool\.json)$/);
  const bytes = await readFile(new URL('../app/' + path, import.meta.url));
  return { arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    json: async () => JSON.parse(bytes.toString()), text: async () => bytes.toString() };
};

const { stats, settings, newGame, getSave, putSave, deleteSave, listFinished, listKept, listRecentFinished, getFinished, recordMove, recordEnd, recordLettersEnd,
  recordConnectEnd, recordTilesEnd } = await import('../app/js/store.js');
const { newGame: newTiles, apply } = await import('../app/js/tiles.js');
const { menu, games, lastGamesScreen, statsScreen } = await import('../app/js/screens.js');
const { gameScreen } = await import('../app/js/game.js');
const { lettersGameScreen } = await import('../app/js/letters-game.js');
const { connectGameScreen } = await import('../app/js/connect-game.js');
const { tilesGameScreen } = await import('../app/js/tiles-game.js');
const { t, setLang, duration } = await import('../app/js/i18n.js');
const root = document.querySelector('#root');

lastGamesScreen(root);
const segment = name => root.querySelector(`[data-segment="${name}"]`);
const modeTab = mode => root.querySelector(`[data-mode="${mode}"]`);
const rows = () => [...root.querySelectorAll('.last-game')].map(el => el.hash.slice('#/result/'.length));
const star = () => root.querySelector('[data-keep]');
const dialog = () => document.querySelector('dialog[open]');
const cancelRemove = () => dialog().querySelector('[data-cancel]').click();
const confirmRemove = () => dialog().querySelector('[data-confirm]').click();

assert.equal(root.querySelector('.empty .help').textContent, t('lastGames.emptySaved'));
assert.equal(root.querySelector('.last-games-segments button'), segment('saved'));
assert.equal(segment('saved').getAttribute('aria-pressed'), 'true');
assert.equal(segment('inProgress'), null);   // unfinished games stay in each mode's list (owner, 2026-12-12)
assert.equal(modeTab('guess').getAttribute('aria-pressed'), 'true');
segment('recent').click();
assert.equal(root.querySelector('.empty .help').textContent, t('lastGames.emptyRecent'));
const discarded = newGame({ lang: 'en' });
deleteSave(discarded.id);
assert.equal(listFinished().length, 0);

const guessWin = () => {
  const game = newGame({ lang: 'en', cat: 'all', secret: 'stare' });
  game.guesses.push({ w: 'stare', rank: 0, pct: 100 });
  recordMove(game, { g: 1, cat: 'all' });
  recordEnd(game, true);
  return game;
};
const oldest = guessWin(), thirdGuess = guessWin(), nextOldest = guessWin();
const guess = guessWin();
guess.guesses[0].w = 'changed';
assert.equal(getFinished(guess.id).guesses[0].w, 'stare');
const letters = newGame({ mode: 'letters', lang: 'en', cat: 'all', len: 5, tries: 1, secret: 'stare' });
letters.guesses.push('stark');
letters.status = 'lost';
recordLettersEnd(letters);
const connect = newGame({ mode: 'connect', lang: 'en', ring: 'stare',
  board: { cols: 5, rows: 1, words: [{ w: 'stare', r: 1, c: 1, d: 'a' }] }, found: [], shown: [], bonus: [], hints: 0 });
connect.status = 'gaveup';
recordConnectEnd(connect, {});
const start = newTiles({ lang: 'en', players: [{ name: '<Ada>' }, {}], first: 0, seed: 1 });
const play = (state, word, r) => apply(state, { type: 'place', ms: 3000, placed: [...word].map((ch, i) => ({ r, c: 7 + i, ch })) },
  w => ['at', 'no', 'an', 'to'].includes(w));
const state = apply(apply(play(play(start, 'at', 7), 'no', 8), { type: 'pass', ms: 7000 }), { type: 'resign', p: 1, ms: 11000 });
const cross = state.moves[1];
const tiles = newGame({ mode: 'tiles', lang: 'en', state, evals: [{ word: 'at', best: 6 }, { word: 'no', best: 8 }],
  link: { role: 'host', me: 0, kind: 'web', room: 'test-room', conn: 'test-conn' } });
tiles.timeMs = 1122000;
recordMove(tiles, {});
recordTilesEnd(tiles, 0, {});
recordTilesEnd(tiles, 0, {});
const guest = newGame({ mode: 'tiles', lang: 'en', state, live: true, link: { role: 'guest', me: 1 } });
recordTilesEnd(guest, 1, {});

const newest = [tiles, connect, letters, guess, nextOldest].map(g => g.id);
assert.deepEqual(listFinished().map(g => g.id), newest);
assert.equal(getFinished(oldest.id), undefined);
assert.deepEqual(listRecentFinished('guess').map(g => g.id), [guess.id, nextOldest.id, thirdGuess.id]);
assert.equal(getFinished(thirdGuess.id).id, thirdGuess.id);
assert.equal(stats.rec[oldest.id].end, 'won');
assert.ok(newest.every(id => !getSave(id)));
assert.deepEqual(getFinished(tiles.id).link, { role: 'host', me: 0 });
assert.deepEqual(getFinished(tiles.id).state.racks, state.racks);
const reloaded = await import('../app/js/store.js?reload');
assert.deepEqual(reloaded.listFinished(), listFinished());

const before = { ...localStorage };
const starShape = segment('saved').querySelector('svg path').getAttribute('d');
for (const [game, screen, mode, result] of [
  [guess, gameScreen, 'game', '.guess.secret'], [letters, lettersGameScreen, 'letters', '.lt-board .lt-row + .lt-row'],
  [connect, connectGameScreen, 'connect', '.cw-flow .c.left'], [tiles, tilesGameScreen, 'tiles', '.tl-final .tb'],
]) {
  location.hash = '#/result/' + game.id;
  const cleanup = await screen(root, game.id, true);
  assert.ok(root.querySelector(`[data-screen="${mode}"] ${result}`));
  assert.equal(root.querySelectorAll('.outcome .mark').length, 1);
  if (game === tiles) assert.equal(root.querySelector('.outcome .tl-outcome-art').getAttribute('src'), 'img/tiles-results/won.svg');
  else assert.ok(root.querySelector('.outcome .outcome-pattern'));
  if (game === letters) assert.equal(root.querySelector('.lt-board .lt-row:last-child').textContent, 'stare');
  const back = root.querySelector('.topbar .game-back[href="#/last-games"]');
  assert.equal(back.textContent, '');
  assert.equal(back.getAttribute('aria-label'), 'Back');
  assert.equal(back.querySelector('svg').getAttribute('aria-hidden'), 'true');
  assert.equal(root.querySelector('input, #give-up, .tl-play, [href^="#/new"], [data-rematch]'), null);
  assert.ok(star().closest('.result-head'));
  assert.equal(root.querySelector('.result-actions'), null);
  assert.equal(star().getAttribute('aria-pressed'), 'false');
  assert.equal(star().textContent, '');
  assert.equal(star().getAttribute('aria-label'), t('lastGames.keep'));
  assert.equal(star().title, t('lastGames.keep'));
  assert.equal(star().querySelector('svg path').getAttribute('d'), starShape);
  if (game === tiles) {
    const highlighted = [...root.querySelectorAll('.tl-highlights .mt-row')];
    assert.deepEqual(highlighted.map(el => el.getAttribute('aria-label')), ['AT', 'AT']);
    assert.deepEqual(highlighted.map(el => el.previousElementSibling.firstElementChild.textContent),
      [t('tiles.match.longest'), t('tiles.match.highestScoring')]);
    assert.equal(root.querySelector('.tl-round-time b').textContent, '24 s');
    assert.deepEqual([...root.querySelectorAll('.tl-time-rows .tl-end-player')].map(el => el.textContent), ['<Ada>', 'Player 2']);
    assert.deepEqual([...root.querySelectorAll('.tl-score-chart li')].map(el => el.textContent), ['<Ada>', 'Player 2']);
    assert.deepEqual([...root.querySelectorAll('.tl-score-chart polyline')].map(el => el.getAttribute('points').split(' ').length),
      [4, 4]);
    const chart = root.querySelector('.tl-score-chart');
    assert.equal(chart.querySelector('text[transform]').textContent, t('tiles.match.points'));
    assert.equal(chart.querySelectorAll('.guide').length, 3);
    for (const line of chart.querySelectorAll('polyline')) {
      const dots = line.parentElement.querySelectorAll('circle');
      assert.equal(dots.length, 1);
      const endpoint = line.getAttribute('points').split(' ').at(-1).split(',').map(Number);
      const dot = [Number(dots[0].getAttribute('cx')), Number(dots[0].getAttribute('cy'))];
      assert.ok(dot.every((coordinate, i) => Math.abs(coordinate - endpoint[i]) < 0.01));
    }
    assert.deepEqual([...chart.querySelectorAll('.value')].map(el => el.textContent), ['8', '4']);
    const board = root.querySelector('.tl-final .tb'), final = board.innerHTML;
    const replay = root.querySelector('[data-replay]'), controls = root.querySelector('.tl-replay-controls');
    const step = key => controls.querySelector(`[data-step="${key}"]`);
    const marker = root.querySelector('.replay-marker');
    const counter = () => controls.querySelector('b').textContent;
    settings.tilesLast = false; // Replay shows the selected move even with live highlights off.
    replay.click();
    assert.equal(counter(), 'Move 0 / 3');
    assert.equal(board.querySelectorAll('.t').length, 0);
    assert.equal(marker.getAttribute('visibility'), 'visible');
    assert.ok(step('first').disabled && step('prev').disabled);
    step('next').click();
    assert.equal(counter(), 'Move 1 / 3');
    assert.equal(controls.querySelector('p').textContent, `<Ada> · AT · ${state.moves[0].score} pts`);
    assert.equal(board.querySelectorAll('.t.last').length, 2);
    assert.equal(marker.getAttribute('x1'), '128');
    step('last').click();
    assert.equal(counter(), 'Move 3 / 3');
    assert.ok(controls.querySelector('p').textContent.includes(t('tiles.hist.passed')));
    assert.equal(board.querySelectorAll('.t.last').length, 0);
    assert.equal(marker.getAttribute('x1'), '280');
    assert.ok(step('next').disabled && step('last').disabled);
    step('prev').click();
    assert.equal(counter(), 'Move 2 / 3');
    step('first').click();
    assert.equal(counter(), 'Move 0 / 3');
    settings.tilesLast = true;
    replay.click();
    assert.equal(marker.getAttribute('visibility'), 'hidden');
    assert.equal(board.innerHTML, final);
    await new Promise(resolve => setTimeout(resolve, 80));
    const history = root.querySelector('.tl-end-summary');
    assert.equal(root.querySelector('.tl-look, .tl-end-history'), null);
    assert.equal(history.querySelector('h2').textContent, t('tiles.summary'));
    assert.equal(history.querySelector('[data-share]').textContent, t('tiles.share'));
    const rating = history.querySelector('.tl-summary-rating');
    assert.equal(rating.hidden, false);
    assert.equal(rating.tagName, 'SECTION');
    assert.equal(rating.querySelector('h3').textContent, t('tiles.eval'));
    assert.ok(rating.querySelector('.tl-evals .rate'));
    const moveRows = () => [...history.querySelectorAll('.tl-summary-moves > li:not([hidden]) .tl-summary-words')].map(el => el.textContent);
    const crossLabel = cross.words.map(w => w.w.toUpperCase() + ' ' + w.score).join(' + ');
    assert.deepEqual(moveRows(), [t('tiles.hist.passed'), crossLabel, 'AT']);
    // owner 2026-12-02: no per-move expansion; the row carries the rating
    assert.equal(history.querySelector('[data-player="1"] details'), null);
    assert.equal(history.querySelector('[data-player="1"] [data-end-rating]').textContent, '100%');
    history.querySelector('[data-filter="1"]').click();
    assert.deepEqual(moveRows(), [crossLabel]);
    history.querySelector('[data-filter="0"]').click();
    assert.deepEqual(moveRows(), [t('tiles.hist.passed'), 'AT']);
    history.querySelector('[data-filter=""]').click();
    assert.deepEqual(moveRows(), [t('tiles.hist.passed'), crossLabel, 'AT']);
    const canvas = window.HTMLCanvasElement.prototype;
    const noop = () => {};
    canvas.getContext = () => ({
      measureText: () => ({ width: 0 }), fillText: noop, fillRect: noop,
      beginPath: noop, moveTo: noop, arcTo: noop, closePath: noop, fill: noop,
    });
    canvas.toDataURL = () => 'data:image/png;base64,iVBORw0KGgo=';
    let saves = 0;
    window.pywebview = { api: { save_tiles_image: async () => { saves++; return true; } } };
    const share = history.querySelector('[data-share]');
    share.click();
    assert.equal(share.disabled, true);
    share.click();
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(saves, 1);
    assert.equal(share.disabled, false);
    assert.equal(history.querySelector('.tl-share-status').textContent, t('tiles.share.saved'));
    delete window.pywebview;
  }
  cleanup?.();
}
assert.deepEqual({ ...localStorage }, before);
assert.deepEqual(fetches.sort(), [
  'data/en/ac.bin', 'data/en/ac.txt', 'data/en/extra.txt', 'data/en/pool.json', 'data/en/tiles-familiar.bin', 'data/en/tiles.bin', 'data/en/vocab.json',
]);

// A resumable game still has its section heading and card (owner, 2026-11-26).
for (const [lang, warning] of [['en', 'You will lose this game forever.'], ['pl', 'Ta gra zniknie na zawsze.']]) {
  setLang(lang);
  const resumable = newGame({ lang, cat: 'all', diff: 'normal' });
  const refresh = () => games(root, 'guess', refresh);
  const trash = () => root.querySelector('.save [data-act="delete"]');
  refresh();
  assert.equal(root.querySelector('h1').textContent, t('games.title'));
  assert.equal(root.querySelector('.empty'), null);
  trash().click();
  assert.equal(document.getElementById(dialog().getAttribute('aria-describedby')).textContent, warning);
  assert.equal(dialog().getAttribute('aria-label'), t('games.deleteTitle'));
  assert.equal(dialog().querySelector('[data-confirm].btn-danger').textContent, t('games.delete'));
  assert.equal(dialog().querySelector('[data-cancel][autofocus]').textContent, t('tiles.cancel'));
  assert.equal(getSave(resumable.id), resumable);
  cancelRemove();
  assert.equal(dialog(), null);
  assert.equal(getSave(resumable.id), resumable);
  trash().click();
  window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape' }));
  assert.equal(dialog(), null);
  assert.equal(getSave(resumable.id), resumable);
  trash().click();
  confirmRemove();
  assert.equal(dialog(), null);
  assert.equal(getSave(resumable.id), undefined);
  assert.equal(trash(), null);
}

// The active lists share the card frame and keep each mode's own progress.
const meaningSave = newGame({ lang: 'en', name: '<Animals>', cat: 'animals', diff: 'hard' });
meaningSave.guesses.push({ w: 'cat', pct: 71, rank: 25 }, { w: 'hat', pct: 16, rank: 545 });
const lettersSave = newGame({ mode: 'letters', lang: 'en', cat: 'all', len: 5, tries: 6, diff: 'normal', secret: 'stare' });
lettersSave.guesses.push('stark');
const connectSave = newGame({ mode: 'connect', lang: 'en', ring: 'stare', letters: 5, diff: 'hard',
  board: connect.board, found: ['stare'], shown: [], bonus: ['tear'] });
for (const [save, check] of [
  [meaningSave, card => {
    assert.match(card.querySelector('.save-name').textContent, /^<Animals>/);
    assert.deepEqual([...card.querySelectorAll('.save-progress .num')].map(el => el.textContent), ['2', '25']);
    assert.equal(card.querySelector('.save-track').getAttribute('aria-label'), t('games.similarity', { n: 71 }));
    assert.equal(card.querySelector('.save-track i').style.getPropertyValue('--pct'), '71%');
  }],
  [lettersSave, card => {
    assert.equal(card.querySelector('.save-progress .num').textContent, '1');
    assert.equal(card.querySelectorAll('.save-progress .mt.hit').length, 4);
    assert.equal(card.querySelectorAll('.save-progress .mt.miss').length, 1);
  }],
  [connectSave, card => {
    assert.deepEqual([...card.querySelectorAll('.save-progress .num')].map(el => el.textContent), ['1', '1']);
    assert.ok(card.querySelector('.save-words .mt.hit'));
  }],
]) {
  games(root, save.mode, () => {});
  const card = root.querySelector('.save');
  assert.ok(root.querySelector('#games-order'));
  assert.equal(root.querySelector('#games-filter'), null);
  assert.equal(card.querySelector('.mode-tag'), null);   // owner 2026-12-07: the top bar already names the game
  assert.equal(card.querySelector('.save-date').dateTime, new Date(save.updated).toISOString());
  assert.equal(card.querySelector('.save-resume').hash, '#/game/' + save.id);
  check(card);
  deleteSave(save.id);
}

// Both roles have cards. A guest copy is still there after loading storage in a fresh store.
{
  const tileState = (...players) => newTiles({ lang: 'en', players: players.map(name => typeof name === 'string' ? { name } : name),
    first: 0, seed: 1 });
  const local = newGame({ mode: 'tiles', lang: 'en', state: tileState('Adam', 'Tymon') });
  const computer = newGame({ mode: 'tiles', lang: 'en', state: tileState('Adam', { cpu: 'easy' }) });
  const hosted = newGame({ mode: 'tiles', lang: 'en', state: tileState('Adam', 'Ola', 'Tymon'),
    link: { kind: 'web', role: 'host', me: 0 } });
  const joined = newGame({ mode: 'tiles', lang: 'en', id: 'guest-save', state: apply(tileState('<Adam>', 'Tymon'), { type: 'pass' }),
    link: { kind: 'lan', role: 'guest', id: 'guest-save', me: 1, room: 'ABCDEF', key: 'seat-key', conn: 'old-conn' } });
  [local.updated, computer.updated, hosted.updated, joined.updated] = [1, 2, 3, 4];
  const disk = await import('../app/js/store.js?guest-save');
  assert.deepEqual(disk.getSave(joined.id).state.log, [{ type: 'pass' }]);
  assert.equal(disk.getSave(joined.id).link.key, 'seat-key');
  assert.equal(disk.getSave(joined.id).link.conn, undefined);
  const refresh = () => games(root, 'tiles', refresh);
  const shown = () => [...root.querySelectorAll('.save')].map(card => card.dataset.id);
  const card = game => root.querySelector(`.save[data-id="${game.id}"]`);
  const title = game => card(game).querySelector('.save-name').textContent;
  const field = () => root.querySelector('#games-order .setup-picker-value').textContent;
  const filter = () => root.querySelector('#games-filter');
  const options = kind => [...document.querySelectorAll(`#games-${kind}-list [role=option]`)].map(el => el.dataset.value);
  const choose = (kind, value) => {
    root.querySelector('#games-' + kind).click();
    document.querySelector(`#games-${kind}-list [data-value="${value}"]`).click();
  };
  setLang('pl');
  refresh();
  assert.equal(field(), 'Najnowsze');
  assert.equal(filter().dataset.active, 'false');
  assert.deepEqual(options('order'), ['newest', 'oldest']);
  assert.deepEqual(options('filter'), ['all', 'computer', 'multi']);
  assert.deepEqual(shown(), [joined.id, hosted.id, computer.id, local.id]);
  assert.equal(title(joined), '<Adam> vs Tymon');
  assert.equal(card(joined).querySelector('.save-name').children.length, 0);
  assert.equal(card(joined).querySelector('.save-resume').hash, '#/game/' + joined.id);
  assert.equal(title(hosted), 'Adam, Ola i Tymon');
  assert.equal([...card(joined).querySelectorAll('.save-meta > span')].at(-1).textContent, t('net.tag.lan'));
  choose('order', 'oldest');
  assert.deepEqual(shown(), [local.id, computer.id, hosted.id, joined.id]);
  assert.equal(field(), 'Najstarsze');
  choose('filter', 'computer');
  assert.deepEqual(shown(), [computer.id]);
  assert.equal(field(), 'Najstarsze');
  assert.equal(filter().dataset.active, 'true');
  assert.equal(filter().getAttribute('aria-label'), 'Filtruj (Z komputerem)');
  choose('filter', 'multi');
  assert.deepEqual(shown(), [hosted.id, joined.id]);
  choose('order', 'newest');
  assert.deepEqual(shown(), [joined.id, hosted.id]);
  assert.equal(field(), 'Najnowsze');
  const stored = JSON.parse(localStorage.getItem('wg.settings'));
  assert.equal(stored.gamesFilter.tiles, 'multi');
  assert.equal(stored.gamesOrder.tiles, 'newest');
  joined.name = 'Finał';
  putSave(joined);
  setLang('en');
  refresh();
  assert.equal(title(joined), 'Finał');
  assert.equal(title(hosted), 'Adam, Ola and Tymon');
  assert.equal(filter().getAttribute('aria-label'), 'Filter (Multiplayer)');
  deleteSave(joined.id);
  deleteSave(hosted.id);
  refresh();
  assert.equal(root.querySelector('.games-scroll [role=status]').textContent, 'No games match this filter.');
  choose('filter', 'all');
  assert.deepEqual(shown(), [computer.id, local.id]);
  assert.equal(filter().dataset.active, 'false');
  delete settings.gamesFilter;
  settings.gamesOrder.tiles = 'computer';
  refresh();
  assert.deepEqual(shown(), [computer.id]);
  choose('order', 'oldest');
  assert.deepEqual(shown(), [computer.id]);
  assert.equal(settings.gamesFilter.tiles, 'computer');
  choose('filter', 'all');
  assert.deepEqual(shown(), [local.id, computer.id]);
  deleteSave(computer.id);
  deleteSave(local.id);
}

for (const lang of ['en', 'pl']) {
  setLang(lang);
  menu(root, null, () => {});
  const label = lang === 'en' ? 'Saved games' : 'Zapisane gry';
  const nav = root.querySelector('.games + .menu.cards');
  assert.equal(nav.previousElementSibling.children.length, 4);
  assert.deepEqual([...nav.children].map(el => el.hash), ['#/stats', '#/achievements', '#/collection', '#/settings', '#/last-games']);
  assert.equal(nav.lastElementChild.textContent, label);
  assert.equal(root.querySelectorAll('.g-desc').length, 0);
  lastGamesScreen(root);
  assert.equal(root.querySelector('h1').textContent, label);
  assert.equal(segment('recent').textContent, t('lastGames.recent'));
  assert.equal(segment('saved').textContent, t('lastGames.saved'));
  assert.equal(root.querySelectorAll('[data-mode]').length, 4);
  for (const mode of ['guess', 'letters', 'connect', 'tiles']) {
    const tab = modeTab(mode);
    assert.equal(tab.getAttribute('aria-label'), t('mode.' + mode));
    assert.equal(tab.textContent, '');
    assert.ok(tab.querySelector('svg'));
    tab.click();
  }
  assert.deepEqual(rows(), [tiles.id]);
  assert.equal(root.querySelectorAll('.last-game time[datetime]').length, 1);
  assert.ok(root.querySelector('.last-game').textContent.includes(t('tiles.end.wins', { name: '<Ada>' })));
  assert.equal(root.querySelector('a[href="#/kept-games"]'), null);
  for (const mode of ['guess', 'letters', 'connect', 'tiles']) {
    games(root, mode, () => {});
    assert.equal(root.querySelector('h1'), null);
    assert.equal(root.querySelector('.empty .display').textContent, t('games.emptyTitle'));
    assert.equal(root.querySelector('.empty.card'), null);
    assert.equal(root.querySelector('.games-actions .btn-primary').textContent.trim(), `${t('games.new')} →`);
  }
  const hours = lang === 'pl' ? '2 godz. 3 min' : '2 h 3 min';
  assert.deepEqual([null, 0, 57000, 60000, 252000, 7380000].map(duration), [null, '0 s', '57 s', '1 min', '4 min 12 s', hours]);
  stats.timeMs = 7380000;
  stats.rec = Object.fromEntries(['guess', 'letters', 'connect', 'tiles'].map(m => [m, { m, lang, ms: 57000 }]));
  stats.rec.tiles.bw = { w: 'test', score: 28, at: 1700000000000 };
  stats.rec.tiles.long = { w: 'testing', at: 1700000000000 };
  const refresh = () => statsScreen(root, null, refresh);
  refresh();
  const times = () => [...root.querySelectorAll('.scell')].filter(el =>
    [t('stats.time'), t('stats.avgTime')].includes(el.querySelector('.lbl').textContent))
    .map(el => el.querySelector('.num').textContent);
  root.querySelector('[data-tab="general"]').click();
  assert.deepEqual(times(), [hours, '57 s']);
  for (const mode of ['guess', 'letters', 'connect', 'tiles']) {
    root.querySelector(`[data-tab="${mode}"]`).click();
    assert.deepEqual(times(), ['57 s', '57 s']);
  }
  assert.deepEqual([...root.querySelectorAll('.scell.word dd')].map(node => [
    [...node.querySelectorAll('.tl-calc-face span')].map(tile => tile.textContent).join(''),
    node.querySelector('.sub')?.textContent ?? null,
  ]), [['TEST', `28 ${t('tiles.hist.pts')}`], ['TESTING', null]]);
}

// Star from Recent and from a result, then reopen every mode after the reserve fills.
setLang('en');
lastGamesScreen(root);
assert.equal(segment('recent').getAttribute('aria-pressed'), 'true');
assert.equal(modeTab('tiles').getAttribute('aria-pressed'), 'true');
star().click();
assert.deepEqual(rows(), [tiles.id]);
assert.equal(star().getAttribute('aria-pressed'), 'true');
modeTab('connect').click();
star().click();
segment('saved').click();
modeTab('letters').click();
segment('recent').click();
assert.equal(modeTab('connect').getAttribute('aria-pressed'), 'true');
segment('saved').click();
lastGamesScreen(root);
assert.equal(segment('saved').getAttribute('aria-pressed'), 'true');
assert.equal(modeTab('letters').getAttribute('aria-pressed'), 'true');
assert.deepEqual(rows(), []);
for (const [game, screen] of [[guess, gameScreen], [letters, lettersGameScreen]]) {
  location.hash = '#/result/' + game.id;
  await screen(root, game.id, true);
  assert.equal(star().getAttribute('aria-label'), t('lastGames.keep'));
  star().click();
  assert.equal(star().getAttribute('aria-pressed'), 'true');
  assert.equal(star().getAttribute('aria-label'), t('lastGames.kept'));
}
const keptOrder = [tiles, connect, letters, guess].map(g => g.id);
assert.deepEqual(listKept().map(g => g.id), keptOrder);
const later = Array.from({ length: 30 }, guessWin);
assert.equal(listFinished().length, 5);
assert.ok(keptOrder.every(id => !listFinished().some(g => g.id === id)));
assert.ok(JSON.parse(localStorage.getItem('wg.finished')).length <= 25);
const archive = await import('../app/js/store.js?kept-reload');
assert.deepEqual(archive.listKept().map(g => g.id), keptOrder);
assert.deepEqual(archive.listRecentFinished('guess').map(g => g.id), later.slice(-3).reverse().map(g => g.id));
assert.deepEqual(archive.listRecentFinished('letters').map(g => g.id), [letters.id]);
assert.deepEqual(archive.listRecentFinished('connect').map(g => g.id), [connect.id]);
assert.deepEqual(archive.listRecentFinished('tiles').map(g => g.id), [tiles.id]);
const keptTiles = archive.getFinished(tiles.id);
for (const key of ['bag', 'pending', 'seed', 'turn']) assert.ok(!(key in keptTiles.state));
assert.deepEqual(keptTiles.state.moves, state.moves);
assert.deepEqual(keptTiles.state.racks, state.racks);

lastGamesScreen(root);
assert.deepEqual(rows(), [letters.id]);
modeTab('tiles').click();
assert.deepEqual(rows(), [tiles.id]);
setLang('pl');
lastGamesScreen(root);
star().click();
assert.equal(dialog().getAttribute('aria-label'), 'Usunąć gwiazdkę?');
assert.equal(document.getElementById(dialog().getAttribute('aria-describedby')).textContent,
  'Gra zostanie usunięta z zapisanych gier. Jeśli jest też w ostatnich grach, pozostanie tam.');
assert.equal(dialog().querySelector('svg path').getAttribute('d'), starShape);
cancelRemove();
assert.deepEqual(rows(), [tiles.id]);
assert.equal(star().getAttribute('aria-pressed'), 'true');
star().click();
confirmRemove();
assert.deepEqual(rows(), []);
assert.equal(document.activeElement, modeTab('tiles'));
segment('recent').click();
modeTab('tiles').click();
assert.deepEqual(rows(), [tiles.id]);
assert.equal(star().getAttribute('aria-pressed'), 'false');
setLang('en');

for (const [game, screen] of [[connect, connectGameScreen], [letters, lettersGameScreen], [guess, gameScreen]]) {
  location.hash = '#/result/' + game.id;
  const cleanup = await screen(root, game.id, true);
  assert.ok(root.querySelector('.topbar a[href="#/last-games"]'));
  assert.equal(star().getAttribute('aria-label'), t('lastGames.kept'));
  assert.equal(star().title, t('lastGames.kept'));
  star().click();
  assert.equal(document.getElementById(dialog().getAttribute('aria-describedby')).textContent,
    'The game will be removed from Saved games. If it’s also in Recent, it will stay there.');
  assert.equal(star().getAttribute('aria-pressed'), 'true');
  cancelRemove();
  assert.equal(star().getAttribute('aria-pressed'), 'true');
  star().click();
  confirmRemove();
  assert.equal(star().getAttribute('aria-pressed'), 'false');
  assert.equal(star().getAttribute('aria-label'), t('lastGames.keep'));
  assert.equal(star().title, t('lastGames.keep'));
  assert.equal(star().disabled, game === guess);
  assert.equal(getFinished(game.id)?.id, game === guess ? undefined : game.id);
  cleanup?.();
}
assert.deepEqual(listKept(), []);
lastGamesScreen(root);
modeTab('guess').click();
const newestId = later.at(-1).id;
const latestGuessIds = later.slice(-3).reverse().map(g => g.id);
assert.deepEqual(rows(), latestGuessIds);

// A rejected storage write shows one app notice and leaves the star available for a retry.
const storage = window.Storage.prototype;
const setItem = storage.setItem;
storage.setItem = function (key, value) {
  if (key === 'wg.kept') throw new window.DOMException('Storage full', 'QuotaExceededError');
  return setItem.call(this, key, value);
};
try {
  star().click();
  star().click();
  const notices = document.querySelectorAll('.meaning-notice.save-notice[role="status"]');
  assert.equal(notices.length, 1);
  assert.equal(notices[0].textContent, t('lastGames.saveFailed'));
  assert.equal(star().getAttribute('aria-pressed'), 'false');
  assert.deepEqual(listKept(), []);
} finally {
  storage.setItem = setItem;
}
star().click();
assert.equal(document.querySelector('.save-notice'), null);
assert.deepEqual(rows(), latestGuessIds);
assert.equal(star().getAttribute('aria-pressed'), 'true');
star().click();
confirmRemove();
assert.deepEqual(rows(), latestGuessIds);
assert.equal(star().getAttribute('aria-pressed'), 'false');

// The board is available even if the optional end-rating dictionary has not loaded (owner, 2026-11-26).
let rejectWords, requests = 0;
const loadingWords = new Promise((_, reject) => { rejectWords = reject; });
globalThis.fetch = () => {
  requests++;
  return loadingWords;
};
const challenge = newTiles({ lang: 'pl', players: [{}, {}], first: 0, seed: 1, rules: { check: 'challenge' } });
const attempt = challenge.racks[0].slice(0, 2).map((ch, i) => ({ r: 7, c: 7 + i, ch }));
const proposed = apply(challenge, { type: 'place', placed: attempt }, () => false);
const withdrawn = apply(proposed, { type: 'challenge' }, () => false);
const challenged = apply(withdrawn, { type: 'resign', p: 1 });
const offline = newGame({ mode: 'tiles', lang: 'pl', state: challenged });
recordTilesEnd(offline, -1, {});
location.hash = '#/result/' + offline.id;
const cleanup = await tilesGameScreen(root, offline.id, true);
assert.ok(requests > 0);
root.querySelector('[data-replay]').click();
root.querySelector('[data-step="next"]').click();
assert.equal(root.querySelectorAll('.tl-final .t.last').length, 2);
root.querySelector('[data-step="next"]').click();
assert.equal(root.querySelectorAll('.tl-final .t').length, 0);
assert.ok(root.querySelector('.tl-replay-controls p').textContent.includes(t('tiles.hist.challengeWon')));
rejectWords(new Error('offline'));
cleanup();

// Owner 2026-12-02: the result card follows the seat or names the shared-device winner.
setLang('pl');
const person = { name: 'Ola' }, bot = { cpu: 'normal' }, rival = { name: '<Jan>' };
for (const [players, scores, winner, tone, title, link] of [
  [[person, bot], [147, 113], 0, 'won', 'Wygrana'],
  [[person, bot], [-3, 147], 1, 'lost', 'Przegrana'],
  [[person, bot], [0, 0], -1, 'draw', 'Remis'],
  [[person, bot, bot], [113, 130, 130], -1, 'lost', 'Przegrana'],
  [[person, rival], [113, 147], 1, 'won', 'Wygrywa <Jan>'],
  [[person, rival], [130, 130], -1, 'draw', 'Remis'],
  [[person, rival], [113, 147], 1, 'won', 'Wygrywa <Jan>', { role: 'host', me: 0, local: [1] }],
]) {
  const state = newTiles({ lang: 'pl', players, seed: 1, rules: { rating: false } });
  Object.assign(state, { scores, over: { winner, reason: 'passes', adjust: scores.map(() => 0) } });
  const game = newGame({ mode: 'tiles', lang: 'pl', state, ...(link ? { link } : {}) });
  recordTilesEnd(game, -1, {});
  location.hash = '#/result/' + game.id;
  const cleanup = await tilesGameScreen(root, game.id, true);
  const banner = root.querySelector('.outcome');
  assert.ok(banner.classList.contains(tone));
  assert.equal(banner.querySelector('.what').textContent, title);
  assert.equal(banner.querySelectorAll('.mark').length, 1);
  assert.equal(banner.querySelector('.tl-outcome-art').getAttribute('src'), `img/tiles-results/${tone}.svg`);
  assert.equal(banner.querySelector('.count'), null);
  assert.deepEqual([...root.querySelectorAll('.tl-fs b, .tl-places li > b')].map(b => Number(b.textContent)).sort(),
    [...scores].sort());
  if (tone === 'draw') {
    assert.ok(banner.querySelector('.mark circle.outcome-ring'));
    assert.ok(banner.querySelector('.mark path[d="M4.5 6h7m-7 4h7"]'));
  } else {
    const icon = tone === 'won' ? 'crown' : 'sunset';
    assert.equal(banner.querySelector('.mark img').getAttribute('src'), `img/tiles-results/${icon}.svg`);
  }
  assert.equal(banner.querySelector('.what').children.length, 0);
  cleanup?.();
}

{ // The last segment and game tab survive a restart through settings (owner, 2026-12-08).
  lastGamesScreen(root);
  root.querySelector('[data-segment="recent"]').click();
  root.querySelector('[data-mode="tiles"]').click();
  const view = JSON.parse(localStorage.getItem('wg.settings')).lastGamesView;
  assert.deepEqual([view.segment, view.recent], ['recent', 'tiles']);
  lastGamesScreen(root);
  assert.equal(root.querySelector('[data-segment="recent"]').getAttribute('aria-pressed'), 'true');
  assert.equal(root.querySelector('[data-mode="tiles"]').getAttribute('aria-pressed'), 'true');
  settings.lastGamesView = { segment: 'bogus', saved: 'nope' };
  lastGamesScreen(root);
  assert.equal(root.querySelector('[data-segment="saved"]').getAttribute('aria-pressed'), 'true');
  assert.equal(root.querySelector('[data-mode="guess"]').getAttribute('aria-pressed'), 'true');
  delete settings.lastGamesView;
}

window.close();
console.log('Saved games, home cards, game lists and statistics duration tests passed');
