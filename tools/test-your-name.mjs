// Your name in Settings, first-time joining and online setup (owner, 2026-11-14).
// Run: node tools/test-your-name.mjs.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { JSDOM } from 'jsdom';
import { boardBonusPreference, boardMaterialPreference } from '../app/js/board-material.js';

let passed = 0;
const check = (name, actual, expected) => { assert.deepEqual(actual, expected, name); passed++; };
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const stored = new Map();
const storage = { getItem: key => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value) };
// Re-run the real settings initialization to cover upgrades and later launches independently.
const init = read('app/js/store.js').split('export const stats')[0].replace(/^import .*;$/gm, '').replace(/export /g, '') + '\nJSON.stringify(settings);';
const boot = saved => {
  stored.clear();
  if (saved) stored.set('wg.settings', JSON.stringify(saved));
  return JSON.parse(runInNewContext(init, { localStorage: storage, navigator: { language: 'en' }, boardMaterialPreference, boardBonusPreference }));
};
check('a new install starts unnamed', boot().myName, '');
check('the old Join name is trimmed and migrated', boot({ btName: '  Łucja  ' }).myName, 'Łucja');
check('migration caps names at 16 characters', boot({ btName: '  abcdefghijklmnopq  ' }).myName, 'abcdefghijklmnop');
check('an existing new name wins over the legacy name', boot({ myName: ' Ola ', btName: 'Old' }).myName, 'Ola');
check('a whitespace-only name still takes the legacy name', boot({ myName: '  ', btName: ' Jan ' }).myName, 'Jan');
const migrated = boot({ btName: 'Old', rememberSetupOn: true, rememberSetup: false });
check('migration is persisted', JSON.parse(stored.get('wg.settings')).myName, 'Old');
check('migration preserves other preferences', migrated.rememberSetup, false);
check('clearing the name does not reimport the old one next launch', boot({ ...migrated, myName: '' }).myName, '');
check('a blank legacy name stays blank', boot({ btName: '   ' }).myName, '');

const { window } = new JSDOM('<main id="root"></main>', { url: 'https://lexling.test/' });
const root = window.document.querySelector('#root');
globalThis.localStorage = storage;
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: window.navigator });
Object.assign(globalThis, { window, document: window.document, getComputedStyle: window.getComputedStyle.bind(window),
  matchMedia: () => ({ matches: false, addEventListener() {} }), location: { replace(hash) { this.hash = hash; } } });
window.Range.prototype.getBoundingClientRect = () => ({ left: 0, right: 0 });
window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
window.HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new window.Event('close')); };
const inputText = (input, value) => {
  input.value = value;
  input.dispatchEvent(new window.Event('input', { bubbles: true }));
};
const submit = () => root.querySelector('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
const move = (seat, key) => root.querySelector(`[data-grip="${seat}"]`).dispatchEvent(new window.KeyboardEvent('keydown', { bubbles: true, key }));
globalThis.fetch = async path => {
  const bytes = readFileSync(new URL('../app/' + path, import.meta.url));
  return { json: async () => JSON.parse(bytes), arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) };
};
const { settings, getSave } = await import('../app/js/store.js');
const { setLang, t } = await import('../app/js/i18n.js');
const { chooseFirstName, settingsScreen, tilesJoinScreen, tilesNewScreen } = await import('../app/js/screens.js');
const { loadTileWords, STANDARD } = await import('../app/js/tiles.js');
const { createHost, createLobbyHost } = await import('../app/js/session.js');
const settle = () => new Promise(resolve => setImmediate(resolve));
const savedName = () => JSON.parse(stored.get('wg.settings')).myName;

settings.myName = 'Łucja';
chooseFirstName();
check('an existing migrated name suppresses the prompt', document.querySelector('dialog[open]'), null);
check('clearing a name later does not reopen setup', boot({ ...JSON.parse(stored.get('wg.settings')), myName: '' }).myNameAsked, true);
check('an unnamed upgrade can show setup', boot({ lang: 'pl', myNameOn: true }).myNameAsked, false);

for (const lang of ['en', 'pl']) {
  setLang(lang);
  Object.assign(settings, { myName: '', myNameAsked: false });
  chooseFirstName();
  const dialog = document.querySelector('.first-name[open]');
  const save = dialog.querySelector('[type=submit]');
  const skip = dialog.querySelector('[data-skip]');
  const input = dialog.querySelector('input');
  check(`${lang}: name prompt localizes its actions`, [save.textContent, skip.textContent], lang === 'pl' ? ['Zapisz', 'Pomiń'] : ['Save', 'Skip']);
  inputText(input, '   ');
  check('blank name cannot be saved', save.disabled, true);
  inputText(input, '  abcdefghijklmnopq  ');
  check('typing enables Save without persisting the name', [save.disabled, settings.myName], [false, '']);
  if (lang === 'pl') save.click();
  else skip.click();
  const restarted = boot(JSON.parse(stored.get('wg.settings')));
  check(`${lang}: setup result survives restart`, [restarted.myName, restarted.myNameAsked], [lang === 'pl' ? 'abcdefghijklmnop' : '', true]);
  chooseFirstName();
  check('answered name setup does not reopen', document.querySelector('dialog[open]'), null);
}

for (const lang of ['en', 'pl']) {
  setLang(lang);
  settings.myName = 'Łucja';
  await settingsScreen(root, null, () => {});
  check(`${lang}: What's new follows Updates`, root.querySelector('[data-section="updates"]').nextElementSibling.dataset.section, 'whatsnew');
  check(`${lang}: Your name is in Online`, root.querySelector('[data-section="online"]').querySelector('.row').querySelector('label').textContent, t('set.myName'));
  const input = root.querySelector('#my-name');
  check(`${lang}: migrated name displayed with safe input attributes`, [input.value, input.getAttribute('maxlength'), input.getAttribute('autocomplete'), input.getAttribute('aria-label')], ['Łucja', '16', 'off', t('set.myName')]);
  inputText(input, '  Anna Maria  ');
  check(`${lang}: saved immediately, trimmed, without interrupting typing`, [settings.myName, savedName(), input.value], ['Anna Maria', 'Anna Maria', '  Anna Maria  ']);
  inputText(input, 'abcdefghijklmnopq');
  check(`${lang}: save also enforces maximum length`, savedName(), 'abcdefghijklmnop');
  for (const key of ['set.myName', 'set.myNameDesc', 'set.myNamePh', 'net.joinAs', 'net.joinAsChange', 'net.namedOnJoin']) check(`${lang}: translation for ${key}`, t(key) !== key, true);
}

// Join through the real session protocol and a transport stand-in, without opening a browser.
const listeners = new Map(), asks = [];
let host, hello;
window.__netMock = { lan: {
  state: async () => ({ on: true, supported: true }),
  addListener: (event, fn) => { listeners.set(event, fn); return { remove() { listeners.delete(event); } }; },
  search: async () => {}, stopSearch: async () => {}, close: async () => {}, host: async () => ({}),
  join: async () => { host.connected('c1', { name: 'Guest phone', address: 'AA' }); return { id: 'c1' }; },
  send: async ({ id, text }) => { if (JSON.parse(text).t === 'hello') hello = JSON.parse(text); host.message(id, text); },
} };
for (const [initial, typed] of [['', '  Kasia  '], ['<Ada & Jan>', null], ['', null]]) {
  const expected = initial || typed?.trim() || '';
  setLang('en');
  settings.myName = initial; settings.btName = 'Unused legacy name';
  const cleanup = tilesJoinScreen(root, 'lan');
  await settle();
  check('Join removes the old name field', root.querySelector('#bt-name'), null);
  if (initial) {
    check('Join shows escaped bold name', root.querySelector('strong').textContent, initial);
    check('named Join links to Settings', root.querySelector('[href="#/settings"]').textContent, t('net.joinAsChange'));
    check('named Join has no name input', root.querySelector('#my-name'), null);
  } else {
    const input = root.querySelector('#my-name');
    if (typed) {
      inputText(input, typed);
      check('first Join saves the same name setting immediately', [settings.myName, savedName()], [expected, expected]);
    }
  }
  const dict = await loadTileWords('en');
  const setup = { lang: 'en', players: [{ name: 'Host' }, { name: '' }], first: 0, seed: 11, words: dict.tag };
  host = createHost({ players: 2, game: () => ({ id: 'joined', title: 'Game', setup, log: [] }), take: () => false,
    send: (id, text) => listeners.get('message')({ id, text }), drop() {},
    onChange: c => { if (c.name) setup.players[c.seat].name = c.name; }, onAsk: a => { if (a) { asks.push(a); host.letIn(a.conn); } } });
  listeners.get('found')({ address: 'AA', name: 'Host phone' });
  root.querySelector('[data-address="AA"]').click();
  // The screen's click handler starts joining asynchronously; allow its dictionary load and handoff to finish.
  await settle();
  check('hello carries Your name', hello.name, expected);
  check('host receives the saved name and the device identity even when unnamed', [asks.at(-1).name, asks.at(-1).device], [expected, 'Guest phone']);
  check('joined game receives its own seat and name', [getSave('joined').link.me, getSave('joined').state.players[1].name], [1, expected]);
  check('joining leaves the legacy setting untouched', settings.btName, 'Unused legacy name');
  cleanup();
}

// A new room shows a read-only summary on the guest device, and applies later edits live.
settings.myName = 'Kasia';
let roster = [], roomBoard = 'classic', roomLang = 'pl';
const roomRules = { ...STANDARD };
const deliver = (id, message) => listeners.get('message')({ id, text: message });
host = createLobbyHost({
  code: () => 'KQ7M2P',
  snapshot: () => ({ board: roomBoard, lang: roomLang, rules: roomRules, host: 0, you: 1, players: [{ name: 'Ola' }, ...roster] }),
  canJoin: () => true,
  onJoin: p => roster.push({ name: p.name, device: p.device, joined: true }),
  onLeave: () => { roster = []; },
  send: deliver, drop() {},
});
const leaveRoom = tilesJoinScreen(root, 'lan', 'KQ7M2P');
await settle();
listeners.get('found')({ address: 'AA', name: 'Lexling KQ7M2P' });
await settle();
check('a code matches the discovered LAN room', hello.code, 'KQ7M2P');
check('a guest stays in setup and sees both names', [...root.querySelectorAll('.tl-setup-name strong')].map(e => e.textContent), ['Ola', 'Kasia']);
check('the guest sees the host crown after the host name', root.querySelector('.tl-crown').previousElementSibling.textContent, 'Ola');
check('guest summary is read-only and has a Leave action', [root.querySelector('.tl-guest-room').querySelectorAll('button, input, select').length,
  root.querySelector('.tl-guest-footer a').textContent, root.querySelector('.tl-guest-status').textContent], [0, t('net.leave'), t('net.waitForStart')]);
roomBoard = 'big'; roomLang = 'en'; roomRules.check = 'challenge';
host.update();
check('guest receives live board, language and rule changes', ['tiles.board.big', 'tiles.r.check.challenge'].every(k => root.querySelector('.tl-guest-room').textContent.includes(t(k))), true);
check('guest receives the changed language', root.querySelector('.tl-guest-room').textContent.includes('English'), true);
roomRules.check = '<b>unrecognized rule</b>';
host.update();
check('received rule values render as text', root.querySelector('.tl-guest-room .tl-room-value b'), null);
roomRules.check = 'challenge';
leaveRoom();
check('leaving the waiting room sends bye', roster, []);

const enterAgain = tilesJoinScreen(root, 'lan', 'KQ7M2P');
await settle();
listeners.get('found')({ address: 'AA', name: 'Lexling KQ7M2P' });
await settle();
const dict = await loadTileWords('en');
const finalSetup = { lang: 'en', board: 'big', players: [{ name: 'Ola' }, { name: 'Kasia' }],
  first: 0, seed: 11, words: dict.tag, rules: roomRules };
host = createHost({ players: 2, active: [null, { conn: 'c1', address: 'AA', heard: Date.now() }], locked: true,
  game: () => ({ id: 'room-started', title: 'Game', started: true, setup: finalSetup, log: [] }),
  take: () => false, send: deliver, drop() {} });
host.restart();
await settle();
const guest = getSave('room-started');
check('Start advances the waiting guest into play with the same connection', [location.hash, guest.link.conn, guest.link.me, guest.state.board],
  ['#/game/room-started', 'c1', 1, 'big']);
enterAgain();

// The host starts alone, stays editable and can start with a second player on the same device.
settings.lang = 'en'; settings.newGame = { lang: 'en' }; settings.rememberSetup = true;
settings.myName = 'Host'; settings.setup = {};
const cleanHost = tilesNewScreen(root, null, () => {}, 'lan');
await settle();
check('host starts as the only player with Your name', [...root.querySelectorAll('[data-name]')].map(e => e.value), ['Host']);
check('host crown is next to the name', root.querySelector('.tl-crown').previousElementSibling, root.querySelector('[data-name="0"]'));
check('host crown is outside the player icon', root.querySelector('.tl-player-icon .tl-crown'), null);
check('Start requires two players', root.querySelector('.tl-setup-footer button[type=submit]').disabled, true);
inputText(root.querySelector('[data-name="0"]'), 'For this game');
root.querySelector('[data-add]').click();
document.querySelector('[data-player-type=person]').click();
root.querySelector('[data-order=list]').click();
move(0, 'ArrowDown');
check('reordering moves the host name and crown together', root.querySelector('.tl-crown').previousElementSibling.value, 'For this game');
submit();
await settle();
const online = getSave(location.hash.split('/').at(-1));
check('started game keeps the moved host seat and list starter', [online.link.me, online.state.start.first, online.state.players.map(x => x.name)], [1, 0, ['', 'For this game']]);
settings.myName = 'Next game';
check('changing Settings does not rename an existing game', online.state.players[1].name, 'For this game');
cleanHost();
(await import('../app/js/tiles-lobby.js')).takeLobbyLink(online.id).dispose();

settings.setup.tiles = { board: 'classic', players: [{ name: 'Own name', cpu: null }, { name: 'Friend', cpu: null }], first: 1 };
const cleanLocal = tilesNewScreen(root, null, () => {});
check('a remembered starter comes first in the new list', [...root.querySelectorAll('[data-name]')].map(x => x.value), ['Friend', 'Own name']);
submit();
await settle();
const local = getSave(location.hash.split('/').at(-1));
check('local game keeps names and the remembered starter', [local.state.players.map(x => x.name), local.state.start.first, local.link], [['Friend', 'Own name'], 0, undefined]);
cleanLocal();
window.close();
console.log(`all ${passed} your-name tests passed`);
