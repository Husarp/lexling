import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setImmediate, setTimeout as delay } from 'node:timers/promises';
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

const { tilesNewScreen, tilesOnlineScreen } = await import('../app/js/screens.js');
const { tilesGameScreen } = await import('../app/js/tiles-game.js');
const { VERSION } = await import('../app/js/version.js');
const { createGuest, PROTOCOL, MIN_VERSION, seatOrder } = await import('../app/js/session.js');
const { joinPayload, joinQrSvg } = await import('../app/js/qr-join.js');
const { settings, listSaves } = await import('../app/js/store.js');
const { setLang, t } = await import('../app/js/i18n.js');
const root = document.querySelector('#root'), $ = sel => root.querySelector(sel);
const prompt = () => document.querySelector('dialog.tl-room-approval[open]');
const promptAction = action => prompt()?.querySelector(`[data-room-act=${action}]`);
let checks = 0;
const check = (actual, expected, message) => { assert.deepEqual(actual, expected, message); checks++; };
const names = ['Host', 'Ola', 'Ada', 'Jan'];
check(seatOrder(names, true, () => 0), ['Ola', 'Ada', 'Jan', 'Host'], 'random mode shuffles the whole order');
check(seatOrder(names, false, () => 0), names, 'list mode keeps the seat order');
check(names[0], 'Host', 'shuffling keeps the room roster intact');

const events = new Map(), clients = new Map(), messages = [], hostedRooms = [];
let advertised = 0, closed = 0;
const mock = {
  state: async () => ({ supported: true, on: true }),
  host: async ({ room }) => { advertised++; hostedRooms.push(room); return { code: '012345' }; },
  close: async ({ id }) => { if (!id) closed++; },
  addListener: (event, fn) => { events.set(event, fn); return { remove() { events.delete(event); } }; },
  send: async ({ id, text }) => {
    messages.push({ id, ...JSON.parse(text) });
    const guest = clients.get(id);
    if (guest) guest.message(text);
  },
};
window.__netMock = { near: mock, bt: mock, lan: mock, web: mock };
settings.netKind = 'lan';
setLang('pl');
tilesOnlineScreen(root);
const online = $('.tl-online .main');
check([...online.querySelectorAll('.tl-kinds button')].map(b => b.textContent), ['W pobliżu', 'Bluetooth', 'Internet'], 'the Polish picker replaces Wi-Fi with Internet');
check(online.lastElementChild.className, 'card tl-hostinfo', 'device information is below both actions');
check($('[data-kind-net][aria-pressed=true]').dataset.kindNet, 'near', 'an old Wi-Fi selection falls back to an available transport');
$('[data-kind-net=web]').click();
check($('[data-kind-net][aria-pressed=true]').dataset.kindNet, 'web', 'the new connection is selected');
check($('[data-kind-help]').textContent, t('net.kindHelp.web'), 'only the selected connection has help');
check([...online.querySelectorAll('.tl-roles a')].map(a => a.getAttribute('href')), ['#/host/web', '#/join/web'], 'both actions follow the selected connection');
check([...online.querySelectorAll('.tl-roles a')].every(a => a.classList.contains('btn-lg') && a.querySelector('svg')), true, 'both actions have the same size class and an icon');
check(JSON.parse(localStorage.getItem('wg.settings')).netKind, 'web', 'the selected connection is remembered');

window.__netMock = { near: { state: async () => ({ supported: false }) }, bt: mock, web: mock };
settings.netKind = 'near';
tilesOnlineScreen(root);
await setImmediate();
check($('[data-kind-net=near]').disabled, true, 'Nearby remains visible but disabled without Google Play services');
check($('#kind-no').hidden, false, 'unavailable Nearby is explained in the help box');
check($('[data-kind-net][aria-pressed=true]').dataset.kindNet, 'bt', 'an unavailable saved connection falls back to Bluetooth');
check($('[data-role=host]').getAttribute('href'), '#/host/bt', 'the fallback updates the action route');

window.__netMock = { web: mock };
const send = (id, message) => events.get('message')({ id, text: JSON.stringify(message) });
const connect = (id, address = id) => events.get('connected')({ id, address, name: 'Phone', role: 'host' });
async function waitFor(predicate) {
  for (let i = 0; i < 100; i++) {
    if (predicate()) return;
    await delay(10);
  }
  assert.fail('Timed out waiting for a resume message');
}
const addGuest = (id, name, address = id, saved, appearance, permit = true) => {
  const guest = {};
  const party = createGuest({ name, saved: () => saved, send: text => {
    const message = JSON.parse(text);
    // Send the supplied appearance as received from another version of the app.
    send(id, message.t === 'hello' ? { ...message, ...appearance } : message);
  },
    on: { lobby: room => { guest.room = room; }, welcome: game => { guest.game = game; } } });
  clients.set(id, party);
  connect(id, address);
  party.connected();
  if (permit) promptAction('admit')?.click();
  return guest;
};

Object.assign(settings, { lang: 'en', myName: 'Host', newGame: { lang: 'en' }, iconShape: 'flower', iconColor: 'ice' });
setLang('en');
const closeSetup = tilesNewScreen(root, null, () => {});
$('[data-room-kind=web]').click();
await setImmediate();
check($('.tl-invite-code strong').textContent, '012345', 'the room opens from New game');
check($('.tl-setup-footer [type=submit]').disabled, true, 'a one-player room cannot start');
const start = $('.tl-host-footer.tl-start-footer > button.btn-primary[type=submit]');
check(start?.form, $('#tiles-setup-form'), 'the lobby uses the shared pinned Start to submit the setup');
check(start.textContent, 'Start →', 'the host lobby retains its Start label');
check(start.nextElementSibling.id, start.getAttribute('aria-describedby'), 'Start describes the reason immediately below it');
check($('#tl-start-note').textContent, t('net.startMinPlayers'), 'the one-player reason is visible');
check(root.querySelectorAll('[data-add]').length, 1, 'one add-player control');
check($('.tl-crown').previousElementSibling.textContent, 'Host', 'crown follows the name');
check($('[data-seat="0"] [data-rm]'), null, 'the host has no remove button');
check(root.querySelectorAll('[data-grip]').length, 0, 'random order hides the handles');
let invitation;
window.Capacitor = { getPlatform: () => 'android', Plugins: { AppUpdate: { shareRoomInvite: async message => { invitation = message; } } } };
check([...root.querySelectorAll('.tl-invite button')].map(b => b.dataset.roomAct), ['copy', 'qr', 'share'], 'the QR sits between copy and share');
const expectedQr = joinQrSvg(joinPayload({ kind: 'web', code: '012345' }));
const qr = document.createElement('div');
qr.innerHTML = expectedQr;
check($('[data-room-act=qr] svg path').getAttribute('d'), qr.querySelector('path').getAttribute('d'), 'the lobby shows the advertised room QR');
$('[data-room-act=share]').click();
$('[data-room-act=qr]').click();
check(invitation.text.includes('012345'), true, 'the Android share control passes the room code');
check(document.querySelector('.qr-display svg path').getAttribute('d'), qr.querySelector('path').getAttribute('d'), 'the preview opens the same QR full screen');
document.querySelector('.qr-fullscreen .gs-close').click();

connect('older');
send('older', { t: 'hello', v: PROTOCOL, big: true });
check(messages.at(-1), { id: 'older', t: 'version', app: VERSION, min: MIN_VERSION }, 'the lobby refusal includes version details for guests that understand them');
const refused = addGuest('request-refused', 'Rejected', undefined, undefined, undefined, false);
check(refused.room, undefined, 'a pending invite cannot see the lobby');
check(prompt().parentNode, document.body, 'a host request uses a modal outside the room layout');
promptAction('decline').click();
check(messages.at(-1), { id: 'request-refused', t: 'refused' }, 'the host can decline a join');
addGuest('request-gone', 'Gone', undefined, undefined, undefined, false);
const staleAdmit = promptAction('admit');
const nextRequest = addGuest('request-next', 'Next', undefined, undefined, undefined, false);
events.get('disconnected')({ id: 'request-gone' });
check(prompt().querySelector('[data-join-prompt]').textContent, t('net.lobby.ask', { name: 'Next' }), 'a disconnected request advances to the next pending guest');
staleAdmit.click();
check(nextRequest.room, undefined, 'the old modal cannot decide for a different guest');
send('request-next', { t: 'bye' });
check(prompt(), null, 'leaving while waiting dismisses the host prompt');
const ola = addGuest('one', 'Ola', undefined, undefined, { iconShape: 'mug', iconColor: 'copper' }, false);
check(prompt().querySelector('[data-join-prompt]').textContent, t('net.lobby.ask', { name: 'Ola' }), 'the host sees who is asking to join');
check(ola.room, undefined, 'the guest waits for the host to accept');
promptAction('admit').click();
check([ola.room.players.length, ola.room.you, ola.game], [2, 1, undefined], 'a join before Start receives only setup');
const appearance = ({ iconShape, iconColor }) => [iconShape, iconColor];
check([...root.querySelectorAll('.tl-prow .player-icon')].map(e => [e.dataset.playerShape, e.dataset.playerColor]),
  [['flower', 'ice'], ['mug', 'caramel']], 'lobby host draws the chosen player icons');
check(ola.room.players.map(appearance), [['flower', 'ice'], ['mug', 'caramel']], 'lobby snapshots include the migrated guest colour');
check($('.tl-joined-note').textContent, t('net.playerJoined', { name: 'Ola' }), 'host sees the new player');
check($('.tl-setup-footer [type=submit]').disabled, false, 'two players can start');
check([$('#tl-start-note').hidden, start.hasAttribute('aria-describedby')], [true, false], 'the reason disappears when Start is enabled');
check($('[data-rm="1"]').disabled, true, 'the only guest cannot be removed');
check($('#tl-min-players').textContent, t('tiles.setup.minPlayers'), 'the lobby explains the minimum');
send('one', { t: 'app', open: false });
check(ola.room.players[ola.room.you].away, true, 'background presence travels to the guests');
check($('[data-seat="1"] .tl-setup-joined').textContent, t('net.lobby.away'), 'the host sees the background badge');
check(start.disabled, false, 'a connected admitted guest in the background is still playable');
send('one', { t: 'app', open: true });
check($('.tl-joined-note').textContent, t('net.lobby.back', { name: 'Ola' }), 'returning to the app clears the background state');
const spare = addGuest('spare', 'Ewa');
$('[data-rm="1"]').click();
events.get('disconnected')({ id: 'spare' });
document.querySelector('[data-confirm-remove]').click();
check([ola.room.players.length, spare.room.players.length], [2, 3], 'confirmation respects the minimum if a guest leaves meanwhile');
check(ola.room.activity, { action: 'disconnected', name: 'Ewa' }, 'an unknown transport loss is reported as disconnected');
const spareAgain = addGuest('spare-again', 'Ewa', 'spare', undefined, undefined, false);
check(spareAgain.room?.players.length, 3, 'a recently admitted connection can reconnect without a second prompt');
check(ola.room.activity, { action: 'rejoined', name: 'Ewa' }, 'reconnecting is visible to the room');
send('spare-again', { t: 'bye' });
check([ola.room.players.length, ola.room.activity.action], [2, 'left'], 'an explicit exit has its own notice and removes the seat');
const ada = addGuest('two', 'Ada', undefined, undefined, { iconShape: 'constructor', iconColor: 'nowhere' });
check(appearance(ada.room.players[ada.room.you]), [undefined, undefined], 'unknown icon choices are ignored');
addGuest('three', 'Jan');
check(document.querySelector('.tl-big-dialog .gs-head .tl-mini') !== null, true, 'fourth player offers Big with a board beside the title');
document.querySelector('.tl-big-dialog .gs-close').click();
check(document.querySelector('.tl-big-dialog'), null, 'the X closes the suggestion');
addGuest('four', 'Ewa');
check(document.querySelector('.tl-big-dialog'), null, 'the suggestion is shown once');
const boardField = $('#board-size'), boardList = $('#board-size-list');
boardField.click();
check(boardList.hidden, false, 'the board list opens under its field');
check(boardList.querySelector('[aria-selected=true]').dataset.value, 'classic', 'the original board is selected');
boardList.querySelector('[data-value=bonus] span').click();
check(boardList.hidden, true, 'selecting a board closes its list');
check(ola.room.board, 'bonus', 'guest sees the newly selected board');
check(boardField.querySelector('.setup-picker-value').textContent, t('tiles.board.bonus'), 'the selected board appears in the field');
$('[data-time=move]').click();
boardField.click();
addGuest('five', 'Iga');
check(ola.room.board, 'big', 'the sixth player switches the board to Big');
check(ola.room.rules.time, { per: 'move', seconds: 60 }, 'guest sees a host edit');
const disabledBoards = [...boardList.querySelectorAll('[aria-disabled=true]')];
check(disabledBoards.map(b => b.dataset.value), ['classic', 'bonus', 'romb', 'quick'], 'only Big is allowed at six');
check(disabledBoards.every(b => b.querySelector('.tl-board-limit')), true, 'the size cap is visible');
if (boardList.hidden) boardField.click();
disabledBoards[0].click();
check(boardList.hidden, false, 'selecting an unavailable board leaves the list open');
check(boardList.querySelector('[aria-selected=true]').dataset.value, 'big', 'the list reflects the forced board change');
boardField.click();
check(boardList.hidden, true, 'tapping the board field again closes the list');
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
$('[data-edit-player="5"]').click();
document.querySelector('.tl-level-option[data-level-colour=medium]').click();
check(ola.room.players[5].cpu, 'medium', 'a computer level edit is broadcast to guests');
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
const interval = globalThis.setInterval;
let gameTick, closeGame;
try {
  globalThis.setInterval = (fn, delay, ...args) => {
    if (delay === 1000) gameTick ??= fn;
    return interval(fn, delay, ...args);
  };
  closeGame = await tilesGameScreen(root, save.id);
} finally {
  globalThis.setInterval = interval;
}
await setImmediate();
check([advertised, closed], [1, 0], 'Start keeps the hosting transport open');
check([ola.game.seat, ada.game.seat, ola.game.here], [2, 1, [true, true, true, true, true, true]], 'welcome uses the final roster and treats a bot as present');
check([save.state.players, ola.game.setup.players, ada.game.setup.players].map(list => list.slice(0, 3).map(appearance)),
  Array.from({ length: 3 }, () => [['flower', 'ice'], [undefined, undefined], ['mug', 'caramel']]),
  'the saved game and both welcomes preserve the icons after reordering');
check(messages.find(m => m.id === 'new-in-transition' && m.t === 'started')?.t, 'started', 'new joins are rejected during the handoff');
$('[data-act=pass]').click();
$('[data-act=passYes]').click();
check($('.mc-link strong').textContent, 'Ada', 'the remote mover is identified');
const realNow = Date.now, turnBegan = realNow();
try {
  Date.now = () => turnBegan + 30000;
  gameTick();
  const timer = $('.mc-link [role=timer]');
  check([$('.mc-link .player-star').classList[1], timer.textContent], ['pc1', '0:30'], 'the still-thinking line times the remote seat');
  Date.now = () => turnBegan + 31000;
  gameTick();
  check([$('.mc-link [role=timer]') === timer, timer.textContent], [true, '0:31'], 'remote time updates without replacing the line');
} finally {
  Date.now = realNow;
}
events.get('disconnected')({ id: 'one' });
connect('unknown');
send('unknown', { t: 'hello', v: PROTOCOL, big: true, lobby: true });
check(messages.at(-1), { id: 'unknown', t: 'started' }, 'an empty seat still rejects new guests');
const returning = addGuest('returned', 'New name', 'one');
check([returning.game.seat, returning.game.setup.players[2].name], [2, 'Ola'], 'the original phone returns to its seat and keeps its name');
check($('.tl-wait'), null, 'a started room has no setup wait card');
closeGame();

const reopening = await tilesGameScreen(root, save.id);
await delay(350);
check([advertised, closed, hostedRooms.at(-1), $('.tl-wait .tl-code').textContent], [2, 1, '012345', '012345'],
  'reopening the host save advertises the same room and waits for players');
const forged = { id: returning.game.id, seat: returning.game.seat, key: returning.game.seatKey,
  setup: returning.game.setup, log: [...returning.game.log, { type: 'pass', ms: 14 }] };
addGuest('forged', 'Forger', 'forged-address', forged);
await waitFor(() => messages.some(m => m.id === 'forged' && m.t === 'saveConflict'));
check(messages.filter(m => m.id === 'forged').at(-1)?.t, 'saveConflict', 'a longer guest history with another seat\'s move is refused');
const guestCopy = { ...forged, log: [...returning.game.log, { type: 'resign', p: returning.game.seat, ms: 14 }] };
const resumed = addGuest('resumed', 'Renamed phone', 'new-address', guestCopy);
await waitFor(() => resumed.game);
check([resumed.game.id, resumed.game.seat, resumed.game.log], [guestCopy.id, guestCopy.seat, guestCopy.log],
  'the reopened host accepts the longer compatible guest history from the same seat');
const savedHost = JSON.parse(localStorage.getItem('wg.saves')).find(g => g.id === save.id);
check(savedHost.state.log, guestCopy.log, 'the restored host history survives a reload');
check([savedHost.link.seats[guestCopy.seat].key, resumed.game.seatKey !== guestCopy.key],
  [resumed.game.seatKey, true], 'the rotated host seat key survives a reload');
reopening();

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
