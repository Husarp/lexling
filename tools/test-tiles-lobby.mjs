import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setImmediate } from 'node:timers/promises';
import { JSDOM } from 'jsdom';

const { window } = new JSDOM('<div id="root"></div>', { url: 'https://lexling.test/', pretendToBeVisual: true });
Object.assign(globalThis, { window, document: window.document, localStorage: window.localStorage,
  location: { replace(hash) { this.hash = hash; } }, history: window.history,
  CustomEvent: window.CustomEvent,
  getComputedStyle: window.getComputedStyle.bind(window), matchMedia: () => ({ matches: false, addEventListener() {} }),
  ResizeObserver: class { observe() {} disconnect() {} } });
window.Range.prototype.getBoundingClientRect = () => ({ left: 0, right: 0 });
window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
window.HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new window.Event('close')); };
globalThis.fetch = async path => new Response(readFileSync(new URL('../app/' + path, import.meta.url)));

const { tilesNewScreen } = await import('../app/js/screens.js');
const { tilesGameScreen } = await import('../app/js/tiles-game.js');
const { createGuest, PROTOCOL, seatOrder } = await import('../app/js/session.js');
const { joinPayload, joinQrSvg } = await import('../app/js/qr-join.js');
const { settings, listSaves } = await import('../app/js/store.js');
const { setLang, t } = await import('../app/js/i18n.js');
const root = document.querySelector('#root'), $ = sel => root.querySelector(sel);
let checks = 0;
const check = (actual, expected, message) => { assert.deepEqual(actual, expected, message); checks++; };
const names = ['Host', 'Ola', 'Ada', 'Jan'];
check(seatOrder(names, true, () => 0), ['Ola', 'Ada', 'Jan', 'Host'], 'random mode shuffles the whole order');
check(seatOrder(names, false, () => 0), names, 'list mode keeps the seat order');
check(names[0], 'Host', 'shuffling keeps the room roster intact');

const events = new Map(), clients = new Map(), messages = [];
let advertised = 0, closed = 0;
const mock = {
  state: async () => ({ supported: true, on: true }),
  host: async () => { advertised++; return { code: 'KQ7M2P' }; },
  close: async ({ id }) => { if (!id) closed++; },
  addListener: (event, fn) => { events.set(event, fn); return { remove() { events.delete(event); } }; },
  send: async ({ id, text }) => {
    messages.push({ id, ...JSON.parse(text) });
    const guest = clients.get(id);
    if (guest) guest.message(text);
  },
};
window.__netMock = { web: mock };
const send = (id, message) => events.get('message')({ id, text: JSON.stringify(message) });
const connect = (id, address = id) => events.get('connected')({ id, address, name: 'Phone', role: 'host' });
const addGuest = (id, name, address = id) => {
  const guest = {};
  const party = createGuest({ name, send: text => events.get('message')({ id, text }),
    on: { lobby: room => { guest.room = room; }, welcome: game => { guest.game = game; } } });
  clients.set(id, party);
  connect(id, address);
  party.connected();
  return guest;
};

Object.assign(settings, { lang: 'en', myName: 'Host', newGame: { lang: 'en' } });
setLang('en');
const closeSetup = tilesNewScreen(root, null, () => {});
$('[data-room-kind=web]').click();
await setImmediate();
check($('.tl-invite-code strong').textContent, 'KQ7M2P', 'the room opens from New game');
check($('.tl-setup-footer [type=submit]').disabled, true, 'a one-player room cannot start');
check(root.querySelectorAll('[data-add]').length, 1, 'one add-player control');
check($('.tl-crown').previousElementSibling.value, 'Host', 'crown follows the name');
check($('[data-seat="0"] [data-rm]'), null, 'the host has no remove button');
check(root.querySelectorAll('[data-grip]').length, 0, 'random order hides the handles');
let invitation;
window.Capacitor = { getPlatform: () => 'android', Plugins: { AppUpdate: { shareRoomInvite: async message => { invitation = message; } } } };
check([...root.querySelectorAll('.tl-invite button')].map(b => b.dataset.roomAct), ['copy', 'qr', 'share'], 'the QR sits between copy and share');
const expectedQr = joinQrSvg(joinPayload({ kind: 'web', code: 'KQ7M2P' }));
const qr = document.createElement('div');
qr.innerHTML = expectedQr;
check($('[data-room-act=qr] svg path').getAttribute('d'), qr.querySelector('path').getAttribute('d'), 'the lobby shows the advertised room QR');
$('[data-room-act=share]').click();
$('[data-room-act=qr]').click();
check(invitation.text.includes('KQ7M2P'), true, 'the Android share control passes the room code');
check(document.querySelector('.qr-display svg path').getAttribute('d'), qr.querySelector('path').getAttribute('d'), 'the preview opens the same QR full screen');
document.querySelector('.qr-fullscreen .gs-close').click();

connect('older');
send('older', { t: 'hello', v: PROTOCOL, big: true });
check(messages.at(-1), { id: 'older', t: 'version' }, 'the update refusal is kept for older guests');
const ola = addGuest('one', 'Ola');
check([ola.room.players.length, ola.room.you, ola.game], [2, 1, undefined], 'a join before Start receives only setup');
check($('.tl-joined-note').textContent, t('net.playerJoined', { name: 'Ola' }), 'host sees the new player');
check($('.tl-setup-footer [type=submit]').disabled, false, 'two players can start');
check($('[data-rm="1"]').disabled, true, 'the only guest cannot be removed');
check($('#tl-min-players').textContent, t('tiles.setup.minPlayers'), 'the lobby explains the minimum');
const spare = addGuest('spare', 'Ewa');
$('[data-rm="1"]').click();
events.get('disconnected')({ id: 'spare' });
document.querySelector('[data-confirm-remove]').click();
check([ola.room.players.length, spare.room.players.length], [2, 3], 'confirmation respects the minimum if a guest leaves meanwhile');
const ada = addGuest('two', 'Ada');
addGuest('three', 'Jan');
check(document.querySelector('.tl-big-dialog .gs-head .tl-mini') !== null, true, 'fourth player offers Big with a board beside the title');
document.querySelector('.tl-big-dialog .gs-close').click();
check(document.querySelector('.tl-big-dialog'), null, 'the X closes the suggestion');
addGuest('four', 'Ewa');
check(document.querySelector('.tl-big-dialog'), null, 'the suggestion is shown once');
$('[data-boards]').click();
$('[data-time=move]').click();
addGuest('five', 'Iga');
check(ola.room.board, 'big', 'the sixth player switches the board to Big');
check(ola.room.rules.time, { per: 'move', seconds: 60 }, 'guest sees a host edit');
check([...document.querySelectorAll('[data-board]:disabled')].map(b => b.dataset.board), ['classic', 'bonus', 'romb', 'quick'], 'only Big is allowed at six');
check([...document.querySelectorAll('[data-board]:disabled .tl-board-limit')].every(e => !e.hidden), true, 'the size cap is visible');
document.querySelector('.tl-board-dialog .gs-close').click();
$('[data-rm="5"]').click();
check(document.querySelector('.tl-remove-dialog p').textContent, t('tiles.setup.removeGuestHelp', { name: 'Iga' }), 'confirmation names the guest');
document.querySelector('.tl-remove-dialog [data-cancel]').click();
check(messages.some(m => m.id === 'five' && m.t === 'refused'), false, 'cancelling keeps the guest');
$('[data-rm="5"]').click();
document.querySelector('[data-confirm-remove]').click();
check(messages.some(m => m.id === 'five' && m.t === 'refused'), true, 'host can remove a waiting player');
$('[data-add]').click();
document.querySelector('[data-player-type=computer]').click();
document.querySelector('.tl-level-option[data-level-colour=hard]').click();
check(ola.room.players[5].cpu, 'hard', 'the room can add a computer at the selected level');
$('[data-order=list]').click();
check(root.querySelectorAll('[data-grip]').length, 6, 'list mode shows reorder handles');
check([...root.querySelectorAll('[data-grip]')].map(grip => grip.nextElementSibling.classList.contains('tl-remove-slot')),
  [true, true, true, true, true, true], 'every grip sits beside the same remove column, including the host');
$('[data-pick-level="5"]').click();
document.querySelector('.tl-level-option[data-level-colour=medium]').click();
check(ola.room.players[5].cpu, 'medium', 'an owl level change is broadcast to guests');
$('[data-grip="1"]').dispatchEvent(new window.KeyboardEvent('keydown', { bubbles: true, key: 'ArrowDown' }));
check([ola.room.you, ada.room.you], [2, 1], 'both guests see reordered seats');

$('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
connect('new-while-starting');
send('new-while-starting', { t: 'hello', v: PROTOCOL, lobby: true, big: true });
check(messages.at(-1), { id: 'new-while-starting', t: 'started' }, 'the Start press closes admission immediately');
await setImmediate();
const save = listSaves()[0];
check([save.state.players.length, save.state.start.first, save.link.me], [6, 0, 0], 'Start saves the displayed list order');
closeSetup();
connect('new-in-transition');
send('new-in-transition', { t: 'hello', v: PROTOCOL, lobby: true, big: true, name: 'New' });
const closeGame = await tilesGameScreen(root, save.id);
await setImmediate();
check([advertised, closed], [1, 0], 'Start keeps the hosting transport open');
check([ola.game.seat, ada.game.seat, ola.game.here], [2, 1, [true, true, true, true, true, true]], 'welcome uses the final roster and treats a bot as present');
check(messages.find(m => m.id === 'new-in-transition' && m.t === 'started')?.t, 'started', 'new joins are rejected during the handoff');
events.get('disconnected')({ id: 'one' });
connect('unknown');
send('unknown', { t: 'hello', v: PROTOCOL, big: true, lobby: true });
check(messages.at(-1), { id: 'unknown', t: 'started' }, 'an empty seat still rejects new guests');
const returning = addGuest('returned', 'New name', 'one');
check([returning.game.seat, returning.game.setup.players[2].name], [2, 'Ola'], 'the original phone returns to its seat and keeps its name');
check($('.tl-wait'), null, 'a started room has no setup wait card');
closeGame();

const address = '192.168.4.17:47123';
let advertisedCode;
window.__netMock.lan = { ...mock, host: async ({ room }) => { advertisedCode = room; return { address }; } };
const closeLan = tilesNewScreen(root, null, () => {}, 'lan');
await setImmediate();
qr.innerHTML = joinQrSvg(joinPayload({ kind: 'lan', address, code: advertisedCode }));
check($('.tl-invite-code strong').textContent, advertisedCode, 'the LAN footer shows the advertised code');
check($('[data-room-act=qr] svg path').getAttribute('d'), qr.querySelector('path').getAttribute('d'), 'the LAN QR carries its address and lobby code');
closeLan();
window.close();
console.log(`all ${checks} Tiles lobby tests passed`);
