import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';

const { window } = new JSDOM('<div id="root"></div>', { url: 'https://lexling.test/', pretendToBeVisual: true });
for (const key of ['window', 'document', 'location', 'navigator', 'localStorage', 'getComputedStyle']) {
  Object.defineProperty(globalThis, key, { configurable: true, value: window[key] });
}
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
globalThis.ResizeObserver = class { observe() {} disconnect() {} };
window.HTMLElement.prototype.scrollTo = function () {};
window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
window.HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new window.Event('close')); };
globalThis.fetch = async path => {
  if (path === 'data/index.json') return { json: async () => ({ counts: { pl: 1, en: 1 }, dims: 1 }) };
  if (path.endsWith('/vocab.json')) return { json: async () => ({ words: [], hard: { idx: [], score: [] }, secret: [] }) };
  if (path.endsWith('/pool.json')) return { json: async () => ({ drop: [] }) };
  if (path.endsWith('/ac.bin')) return { arrayBuffer: async () => new ArrayBuffer(0) };
  assert.match(path, /^data\/en\/tiles\.bin$/);
  const buffer = await readFile(new URL('../app/' + path, import.meta.url));
  return { arrayBuffer: async () => Uint8Array.from(buffer).buffer };
};

const { tilesGameScreen } = await import('../app/js/tiles-game.js');
const { settingsScreen } = await import('../app/js/screens.js');
const { newGame: save } = await import('../app/js/store.js');
const { newGame } = await import('../app/js/tiles.js');
const { REACTION_ICONS, REACTION_WINDOW, PROTOCOL } = await import('../app/js/session.js');
const { setLang } = await import('../app/js/i18n.js');
const { CLOSE_ICON } = await import('../app/js/close-icon.js');
const root = document.querySelector('#root');
const $ = s => root.querySelector(s);
const start = (players, link) => {
  const state = newGame({ lang: 'en', players, first: 0, seed: 1, rules: { rating: false } });
  const game = save({ mode: 'tiles', lang: 'en', state, toasted: true, link });
  location.hash = '#/game/' + game.id;
  return tilesGameScreen(root, game.id);
};
let count = 0;
const check = (actual, expected, message) => { assert.deepEqual(actual, expected, message); count++; };

const css = await readFile(new URL('../app/css/app.css', import.meta.url), 'utf8');
const declarations = selector => css.slice(css.indexOf('\n' + selector + '{') + selector.length + 2).split('}')[0];
const lane = declarations('.tl-reaction-lane.has-reactions');
check(lane.includes('grid-template-columns:minmax(0,1fr) 44px') &&
  ['grid-template-rows:44px', 'align-items:stretch'].every(rule => declarations('.tl-reaction-lane').includes(rule)),
  true, 'the lane fixes the row even when reactions are disabled');
check(declarations('.tl-reaction-link').includes('grid-area:1/1'), true, 'the live message sits beside the toggle');
check(declarations('.tl-reaction-lane .mc-link').includes('height:100%;margin-bottom:0'), true,
  'the live message uses the full track height even when its text wraps');

check(['grid-area:1/1/3/2', 'grid-template-columns:repeat(6,minmax(0,45px))'].every(rule =>
  declarations('.tl-reaction-picker').includes(rule)) && declarations('.tl-reaction-picker .btn').includes('aspect-ratio:1'),
  true, 'one grid of square buttons spans the reaction lane and move cards');
check(declarations('.reactions-open .tl-reaction-link,.reactions-open .tl-move-cards').includes('visibility:hidden'), true,
  'opening the picker keeps the message and move card boxes in place');
check(declarations('.tl-reaction-toggle.close-button::before').includes('content:none') &&
  declarations('.tl-reaction-toggle.close-button:focus').includes('outline:none;box-shadow:none'), true,
  'the close icon suppresses both the press background and the focus frame');
check(declarations('.tl-reaction-pops').includes('flex-wrap:wrap') && declarations('.tl-reaction-pops').includes('gap:6px'), true,
  'simultaneous reactions wrap into spaced rows');
check(declarations('.tl-reaction-pop').includes('animation:tl-reaction-hop 3s both') &&
  css.includes('animation-name:tl-reaction-fade;animation-duration:3s!important'), true,
  'reactions last three seconds with both motion preferences');

const listeners = new Map(), sent = [];
window.__netMock = { lan: {
  state: async () => ({ supported: true, on: true }),
  host: async () => ({}), close: async () => {},
  addListener: (event, fn) => { listeners.set(event, fn); return { remove() { listeners.delete(event); } }; },
  send: async ({ text }) => { sent.push(JSON.parse(text)); },
} };
const peer = (m, id = 'phone') => listeners.get('message')({ id, text: JSON.stringify(m) });
let clean;
const realSetTimeout = globalThis.setTimeout;
const realNow = Date.now;
try {
  const longName = 'Aleksandra Bardzo Długie Nazwisko';
  for (const n of [2, 3, 4]) {
    clean = await start(Array.from({ length: n }, () => ({ name: longName })));
    check($('.tl-reaction-toggle'), null, 'one-phone multiplayer has no reactions');
    const cards = [...document.querySelectorAll('.ps')];
    check(cards.length, n, 'the score row has a card for every seat');
    check(cards.filter(card => card.matches('.on')).map(card => card.dataset.who), ['0'],
      'only the active player is highlighted');
    check(cards.every(card => card.querySelector('.ps-head > .nm')?.textContent === longName &&
      card.querySelector('.ps-scoreline > .sc > .total')?.textContent === '0' &&
      card.querySelector('.ps-scoreline > .tm > svg[aria-hidden="true"]') &&
      card.querySelector('.ps-scoreline > .tm > .tm-value')?.textContent === '0:00'), true,
    'the full name is in the header and the score and clock share the bottom row');
    check($('.ps-bag').previousElementSibling, $('.ps-row'), 'the bag stays beside the player row');
    clean();
  }

  setLang('pl');
  clean = await start([{ name: 'Ania' }, { name: 'Bartek' }, { name: 'Celina' }], { kind: 'lan', role: 'host', me: 0, id: 'game' });
  await new Promise(resolve => setImmediate(resolve));
  const toggle = $('.tl-reaction-toggle'), picker = $('.tl-reaction-picker'), rack = $('.tl-rack');
  check(toggle.hidden, true, 'no button while waiting for the first peer');
  listeners.get('connected')({ id: 'phone', role: 'host', address: 'AA' });
  peer({ t: 'hello', v: PROTOCOL });
  $('[data-act=netLetIn]').click();
  listeners.get('connected')({ id: 'other', role: 'host', address: 'BB' });
  peer({ t: 'hello', v: PROTOCOL }, 'other');
  $('[data-act=netLetIn]').click();
  check([toggle.hidden, toggle.disabled, toggle.getAttribute('aria-label')], [false, false, 'Reakcje'], 'linked play enables the translated button by default');
  check([$('.ps.on .ps-head .nm .you')?.textContent, $('.ps.pc1 .ps-scoreline .tm-value')?.textContent],
    ['(Ty)', '0:00'], 'linked play keeps the local seat label and the remote clock');
  document.dispatchEvent(new window.Event('pause'));
  check([sent.at(-1).t, sent.at(-1).paused, sent.at(-1).away[0]], ['here', true, true], 'Capacitor pause announces that the host is away');
  document.dispatchEvent(new window.Event('resume'));
  check([sent.at(-1).t, sent.at(-1).paused, sent.at(-1).log], ['welcome', false, []], 'Capacitor resume sends a fresh game snapshot');
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
  document.dispatchEvent(new window.Event('visibilitychange'));
  const hidden = sent.length;
  document.dispatchEvent(new window.Event('pause'));
  document.dispatchEvent(new window.Event('resume'));
  check([sent.at(-1).paused, sent.length], [true, hidden], 'duplicate lifecycle events keep the host paused while the document is hidden');
  delete document.visibilityState;
  document.dispatchEvent(new window.Event('visibilitychange'));
  check([sent.at(-1).t, sent.at(-1).paused], ['welcome', false], 'visibility restoration resumes the game after the native resume');
  const face = toggle.innerHTML;
  const close = document.createElement('span');
  close.innerHTML = CLOSE_ICON;
  check([toggle.querySelector('svg').getAttribute('fill'), toggle.querySelector('img')], ['currentColor', null], 'the closed picker shows a monochrome smiley');
  toggle.click();
  check([picker.hidden, picker.children.length, [...picker.children].map(button => button.dataset.reaction)],
    [false, 18, REACTION_ICONS], 'the picker opens with three full rows of six reactions in order');
  check([rack.hidden, rack.querySelectorAll('.rt').length, picker.contains(rack)], [false, 7, false],
    'the tiles stay in their own rack when the picker opens');
  check($('[data-reaction=thumbs-up]').getAttribute('aria-label'), 'Kciuk w górę', 'new reactions have Polish labels');
  check(toggle.classList.contains('close-button'), true, 'the open picker uses the shared close style');
  check([toggle.innerHTML, toggle.getAttribute('aria-label'), toggle.getAttribute('aria-expanded')], [close.innerHTML, 'Zamknij reakcje', 'true'],
    'the open picker shows the close icon and announces its action');
  document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
  check([picker.hidden, document.activeElement === toggle], [true, true], 'Escape closes the picker and restores focus');
  check(toggle.classList.contains('close-button'), false, 'closing restores the reaction button style');
  toggle.click();
  toggle.click();
  check([picker.hidden, toggle.innerHTML, toggle.getAttribute('aria-label'), toggle.getAttribute('aria-expanded')], [true, face, 'Reakcje', 'false'],
    'closing restores the face and its label');
  toggle.click();

  let unlock, now = realNow();
  Date.now = () => now;
  globalThis.setTimeout = (fn, ms, ...args) => {
    if (ms !== 8000) return realSetTimeout(fn, ms, ...args);
    unlock = fn;
    return 0x7fffffff;
  };
  $('[data-reaction=heart]').click();
  const local = $('.tl-reaction-pop');
  check([picker.hidden, toggle.disabled, sent.at(-1), local.querySelector('img').alt], [
    true, false, { t: 'reaction', id: 'game', p: 0, icon: 'heart' }, 'Czerwone serce',
  ], 'sending a reaction closes the picker, relays once and animates locally');
  check([local.querySelector('b').textContent, !!local.querySelector('.tl-player-icon .player-star'), local.classList.contains('pc0')],
    ['Ania', true, true], 'the local reaction shows the name, icon and seat');
  local.dispatchEvent(new window.Event('animationend'));
  check($('.tl-reaction-pop'), null, 'the animation removes the reaction');
  toggle.click();
  $('[data-reaction=wink]').click();
  check(toggle.disabled, false, 'two quick sends leave the toggle enabled');
  toggle.click();
  $('[data-reaction=joy]').click();
  check([toggle.disabled, toggle.classList.contains('cooldown'), picker.hidden],
    [true, true, true], 'the third quick send closes the picker and starts the cooldown indicator');
  toggle.click();
  check(picker.hidden, true, 'the disabled button stays closed');
  now += 8000;
  unlock();
  check([toggle.disabled, toggle.classList.contains('cooldown')], [false, false], 'the toggle unlocks after eight seconds');
  const sentBefore = sent.length;
  toggle.click();
  $('[data-reaction=joy]').click();
  check([toggle.disabled, sent.length], [true, sentBefore], 'a fourth attempt inside the ten-second window locks without sending');
  now += 8000;
  unlock();
  toggle.click();
  $('[data-reaction=snail]').click();
  check([toggle.disabled, sent.at(-1).icon], [false, 'snail'], 'an expired window permits a fresh send');

  peer({ t: 'reaction', id: 'game', icon: 'rage' });
  peer({ t: 'reaction', id: 'game', p: 0, icon: 'heart' }, 'other');
  const incoming = [...document.querySelectorAll('.tl-reaction-pop')].slice(-2);
  check(incoming.map(pop => [pop.querySelector('b').textContent, !!pop.querySelector('.tl-player-icon .player-star'),
    pop.className.replace(' leaving', ''), pop.querySelector('img').alt]), [
    ['Bartek', true, 'tl-reaction-pop pc1', 'Wściekłość'],
    ['Celina', true, 'tl-reaction-pop pc2', 'Czerwone serce'],
  ], 'simultaneous incoming reactions show each connection’s sender and translated emoji');
  // owner 2026-12-02: many at once - repeats count up, at most 3 cards, the oldest leaves
  peer({ t: 'reaction', id: 'game', icon: 'rage' });
  const live = () => [...document.querySelectorAll('.tl-reaction-pop:not(.leaving)')];
  check(live().filter(pop => pop.querySelector('b').textContent === 'Bartek').map(pop => pop.querySelector('.tl-reaction-count')?.textContent),
    ['×2'], 'the same player sending the same emoji again counts up on one card');
  peer({ t: 'reaction', id: 'game', icon: 'joy' });
  peer({ t: 'reaction', id: 'game', p: 0, icon: 'clap' }, 'other');
  check(live().length <= 3, true, 'never more than three reactions on screen');
  $('[data-act=options]').click();
  const dlg = document.querySelector('.game-options');
  dlg.querySelector('[data-tab=players]').click();
  const preference = dlg.querySelector('[data-key=tilesReactions]');
  preference.click();
  check([toggle.hidden, picker.hidden, $('.tl-reaction-pop'), JSON.parse(localStorage.getItem('wg.settings')).tilesReactions],
    [true, true, null, false], 'turning reactions off hides the picker and clears the current reaction immediately');
  now += REACTION_WINDOW;
  peer({ t: 'reaction', id: 'game', icon: 'joy' });
  check($('.tl-reaction-pop'), null, 'muted phones ignore incoming reactions');
  check(sent.at(-1), { t: 'reaction', id: 'game', p: 1, icon: 'joy' }, 'a muted host still relays to other phones');
  preference.click();
  check([toggle.hidden, JSON.parse(localStorage.getItem('wg.settings')).tilesReactions], [false, true], 'turning reactions back on restores the picker');
  dlg.querySelector('.gs-close').click();
  toggle.click();
  listeners.get('disconnected')({ id: 'phone' });
  check(picker.hidden, true, 'losing a peer closes the picker');
  clean();
  clean = null;

  setLang('en');
  await settingsScreen(root, null, () => {});
  check($('[data-section=about] a[href="img/reactions/LICENSE.txt"]').textContent,
    'Reaction icons by Google (Noto Emoji, Apache 2.0)', 'About links to the Noto Emoji licence');
  const settingsToggle = $('[data-section=tiles] [data-toggle=tilesReactions]');
  check([settingsToggle.getAttribute('aria-label'), settingsToggle.getAttribute('aria-checked')], ['Reactions', 'true'], 'Tiles settings expose the same preference in English');
  settingsToggle.click();
  check(JSON.parse(localStorage.getItem('wg.settings')).tilesReactions, false, 'Tiles settings save the preference');
} finally {
  Date.now = realNow;
  globalThis.setTimeout = realSetTimeout;
  if (clean) clean();
  window.close();
}
console.log(`all ${count} Tiles reaction UI tests passed`);
