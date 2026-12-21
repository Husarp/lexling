import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

const { window } = new JSDOM('<div id="root"></div>', { url: 'https://localhost/', pretendToBeVisual: true });
const { document } = window;
Object.assign(globalThis, { window, document, localStorage: window.localStorage, location: window.location,
  matchMedia: () => ({ matches: false, addEventListener() {} }),
});
window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
window.HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new window.Event('close')); };

const { joinPayload, parseJoinPayload, joinRoute, parseJoinRoute, joinQrSvg, showQrFullscreen, scanJoinQr } = await import('../app/js/qr-join.js');
const { tilesJoinScreen } = await import('../app/js/screens.js');
const { createLobbyHost } = await import('../app/js/session.js');
const { setLang } = await import('../app/js/i18n.js');
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
let checks = 0;
const check = () => { checks++; };

const invites = [
  [{ kind: 'web', code: '012-345' }, { kind: 'web', address: '012345' }],
  [{ kind: 'lan', address: '192.168.4.17:47123' }, { kind: 'lan', address: '192.168.4.17:47123' }],
  [{ kind: 'lan', address: 'fd11::1234:47123' }, { kind: 'lan', address: 'fd11::1234:47123' }],
  [{ kind: 'bt', address: 'ab:cd:ef:12:34:56' }, { kind: 'bt', address: 'AB:CD:EF:12:34:56' }],
  [{ kind: 'bt', name: "Ola / Łódź #%?" }, { kind: 'bt', name: "Ola / Łódź #%?" }],
  [{ kind: 'near', address: 'aka9psz2' }, { kind: 'near', address: 'aka9psz2' }],
  [{ kind: 'lan', address: '192.168.4.17:47123', code: 'KQ7M2P' }, { kind: 'lan', address: '192.168.4.17:47123', code: 'KQ7M2P' }],
  [{ kind: 'bt', name: 'Ola', code: 'KQ7M2P' }, { kind: 'bt', name: 'Ola', code: 'KQ7M2P' }],
];
for (const [host, expected] of invites) {
  const payload = joinPayload(host);
  assert.ok(payload.startsWith('lexling:join/'));
  assert.deepEqual(parseJoinPayload(payload), expected);
  const route = joinRoute(payload);
  assert.ok(route.startsWith('#/join/' + host.kind + '/'));
  assert.deepEqual(parseJoinRoute(route), expected);
  assert.equal(parseJoinRoute(payload), null);
  assert.equal(parseJoinPayload(route), null);
  check();
}
for (const value of ['web/', 'web/KQ7M2P', 'web/012345/extra', 'web/012345?x', 'web/%ZZ',
  'lan/192.168.1.256%3A22', 'lan/127.0.0.1%3A65536', 'lan/example.org%3A80', 'lan/ab%3A%3A%3A1%3A80',
  'lan/192.168.1.1%3A22%0A', 'bt/invalid', 'bt/~%00', 'bt/~%20', 'near/12345678', 'near/aka9psz2%0A',
  'near/aka9psz2/', 'near/aka9psz2/000000', 'near/aka9psz2/KQ7M2P/extra', 'other/abc']) {
  assert.equal(parseJoinPayload('lexling:join/' + value), null);
  assert.equal(parseJoinRoute('#/join/' + value), null);
}
assert.equal(parseJoinRoute('#/join/bt'), null);
assert.equal(joinPayload({ kind: 'lan' }), '');
assert.equal(joinPayload({ kind: 'bt', name: '\uD800' }), '');
assert.equal(joinRoute('https://example.org/'), '');
check();

const payload = joinPayload(invites[0][0]);
showQrFullscreen(payload);
assert.equal(document.querySelector('.qr-fullscreen svg rect').getAttribute('fill'), 'white');
assert.match(document.querySelector('.qr-fullscreen p').textContent, /brightness/i);
const escape = new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
document.dispatchEvent(escape);
assert.equal(escape.defaultPrevented, true);
assert.equal(document.querySelector('dialog'), null);
showQrFullscreen(payload);
document.querySelector('.gs-close').click();
assert.equal(document.querySelector('dialog'), null);
check();

const media = getUserMedia => Object.defineProperty(window.navigator, 'mediaDevices', {
  configurable: true, value: getUserMedia ? { getUserMedia } : undefined,
});
const root = document.querySelector('#root');
window.__netMock = { web: {} };
setLang('pl');
media(async () => { throw Object.assign(new Error(), { name: 'NotAllowedError' }); });
scanJoinQr();
await tick();
assert.equal(document.querySelector('.qr-scanner').getAttribute('aria-label'), 'Zeskanuj kod');
assert.match(document.querySelector('.qr-camera-note').textContent, /Brak zgody/);
document.querySelector('#qr-join-code').value = '012-345';
document.querySelector('.qr-entry').dispatchEvent(new window.Event('submit', { cancelable: true }));
assert.equal(location.hash, joinRoute(payload));
assert.equal(document.querySelector('dialog'), null);
await tick();
check();

media();
const close = scanJoinQr();
assert.match(document.querySelector('.qr-camera-note').textContent, /niedostępny/);
assert.ok(document.querySelector('#qr-join-code'));
close();
window.__netMock = { lan: {} };
scanJoinQr('lan');
document.querySelector('#qr-join-code').value = 'KQ7-M2P';
document.querySelector('.qr-entry').dispatchEvent(new window.Event('submit', { cancelable: true }));
assert.equal(location.hash, '#/join/lan/KQ7M2P');
await tick();
setLang('en');
check();

let stops = 0;
const track = Object.assign(new window.EventTarget(), { stop: () => { stops++; } });
const camera = { getTracks: () => [track], getVideoTracks: () => [track] };
let grant;
media(() => new Promise(resolve => { grant = resolve; }));
scanJoinQr();
document.querySelector('.gs-close').click();
grant(camera);
await tick();
assert.equal(stops, 1, 'a stream granted after closing is stopped');
check();

// Rasterize the displayed SVG modules for the real fallback decoder using a mock camera frame.
const image = joinQrSvg(joinPayload(invites[4][0]));
const scale = 6, side = Number(/viewBox="0 0 (\d+)/.exec(image)[1]) * scale;
const pixels = new Uint8ClampedArray(side * side * 4).fill(255);
for (const [, x, y] of image.matchAll(/M(\d+),(\d+)l/g)) {
  for (let row = y * scale; row < (+y + 1) * scale; row++) {
    for (let col = x * scale; col < (+x + 1) * scale; col++) {
      pixels.fill(0, 4 * (row * side + col), 4 * (row * side + col) + 3);
    }
  }
}
window.HTMLCanvasElement.prototype.getContext = function () {
  return { canvas: this, drawImage() {}, getImageData: () => ({ data: pixels }) };
};
Object.defineProperties(window.HTMLVideoElement.prototype, {
  videoWidth: { get: () => side }, videoHeight: { get: () => side }, readyState: { get: () => 2 },
  play: { value: async () => {} },
});
media(async constraints => {
  assert.equal(constraints.audio, false);
  assert.equal(constraints.video.facingMode.ideal, 'environment');
  return camera;
});
for (const [host] of [invites[1], invites[4]]) {
  window.__netMock = { lan: {}, bt: {} };
  window.BarcodeDetector = host.kind === 'lan' ? class {
    constructor({ formats }) { assert.deepEqual(formats, ['qr_code']); }
    async detect() { return [{ rawValue: 'https://example.org' }, { rawValue: joinPayload(host) }]; }
  } : class { async detect() { throw new Error('Unsupported'); } };
  const changed = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Scanner did not join')), 1500);
    window.addEventListener('hashchange', () => { clearTimeout(timer); resolve(); }, { once: true });
  });
  scanJoinQr();
  await changed;
  assert.equal(location.hash, joinRoute(joinPayload(host)));
  assert.equal(document.querySelector('dialog'), null);
  check();
}
assert.equal(stops, 3);

async function openJoin(host, send = async () => {}, invite = parseJoinRoute(joinRoute(joinPayload(host)))) {
  const listeners = new Map(), joins = [], closes = [];
  let searches = 0, connect, rejectJoin;
  window.__netMock = { [host.kind]: {
    state: async () => ({ supported: true, on: true, allowed: true }),
    search: async () => { searches++; },
    stopSearch: async () => {},
    addListener(event, callback) {
      listeners.set(event, callback);
      return { remove: () => listeners.delete(event) };
    },
    join(args) { joins.push(args); return new Promise((resolve, reject) => { connect = resolve; rejectJoin = reject; }); },
    close: async ({ id }) => { closes.push(id); },
    send,
  } };
  const cleanup = tilesJoinScreen(root, host.kind, invite);
  await tick();
  return { listeners, joins, closes, get searches() { return searches; }, cleanup,
    connect: () => connect({ id: 'guest' }), reject: () => rejectJoin(new Error('unreachable')) };
}
const joinButton = () => root.querySelector('#join-form button[type=submit]');
for (const [host, expected] of [invites[0], invites[1], invites[3], invites[5]]) {
  const join = await openJoin(host);
  assert.equal(join.searches, 0);
  assert.deepEqual(join.joins, [], 'an invitation leaves time to choose a player icon');
  joinButton().click();
  await tick();
  assert.equal(root.querySelector('.tl-guest-footer').hidden, false, 'Leave room is visible while joining');
  assert.match(root.querySelector('.tl-guest-footer a').textContent, /Leave room/);
  assert.deepEqual(join.joins, [{ address: expected.address, pair: true }]);
  assert.ok(join.listeners.has('message'));
  join.cleanup();
  join.connect();
  await tick();
  assert.deepEqual(join.closes, ['guest']);
  check();
}
// A real form click must keep using the scanned address when the first connection failed.
const [lanWithCode] = invites[6];
const lanRetry = await openJoin(lanWithCode);
joinButton().click();
await tick();
lanRetry.reject();
await tick();
assert.equal(root.querySelector('#join-code').value, lanWithCode.code);
joinButton().click();
await tick();
assert.deepEqual(lanRetry.joins, Array(2).fill({ address: lanWithCode.address, pair: true }));
lanRetry.cleanup();
lanRetry.connect();
await tick();
check();

// Typing a room code uses discovery and the same Join button without a scanned address.
for (const host of [lanWithCode, { ...invites[5][0], code: lanWithCode.code }]) {
  const manual = await openJoin(host, undefined, null);
  root.querySelector('#join-code').value = 'kq7-m2p';
  joinButton().click();
  manual.listeners.get('searchDone')();
  assert.match(root.querySelector('.tl-join-note').textContent, /No game with code KQ7M2P found/);
  manual.listeners.get('found')({ address: host.address, name: 'Lexling ' + host.code });
  await tick();
  assert.deepEqual(manual.joins, [{ address: host.address, pair: true }]);
  manual.cleanup();
  manual.connect();
  await tick();
  check();
}

const [bluetooth] = invites[4];
for (const count of [1, 2]) {
  const join = await openJoin(bluetooth);
  joinButton().click();
  await tick();
  assert.equal(join.searches, 1);
  for (let i = 0; i < count; i++) join.listeners.get('found')({ address: 'AB:CD:EF:12:34:5' + i, name: bluetooth.name });
  join.listeners.get('searchDone')();
  await tick();
  if (count === 1) assert.deepEqual(join.joins, [{ address: 'AB:CD:EF:12:34:50', pair: true }]);
  else {
    assert.deepEqual(join.joins, []);
    assert.match(root.querySelector('.tl-join-note').textContent, /same name|that name/);
  }
  join.cleanup();
  if (count === 1) join.connect();
  check();
}

// Bluetooth's advertised name is the phone name. After a discovery miss, the code alone can't find it.
const [btWithCode] = invites.at(-1);
const btRetry = await openJoin(btWithCode);
joinButton().click();
await tick();
btRetry.listeners.get('searchDone')();
assert.match(root.querySelector('.tl-join-note').textContent, /Couldn’t find/);
joinButton().click();
btRetry.listeners.get('found')({ name: btWithCode.name, address: 'AB:CD:EF:12:34:50' });
btRetry.listeners.get('searchDone')();
await tick();
assert.deepEqual(btRetry.joins, [{ address: 'AB:CD:EF:12:34:50', pair: true }]);
btRetry.cleanup();
btRetry.connect();
await tick();
check();

const typedBt = await openJoin(btWithCode, undefined, null);
root.querySelector('#join-code').value = btWithCode.code;
joinButton().click();
typedBt.listeners.get('found')({ name: btWithCode.name, address: 'AB:CD:EF:12:34:50' });
typedBt.listeners.get('searchDone')();
assert.match(root.querySelector('.tl-join-note').textContent, /Choose the host’s phone/);
root.querySelector('[data-address]').click();
await tick();
assert.deepEqual(typedBt.joins, [{ address: 'AB:CD:EF:12:34:50', pair: true }]);
typedBt.cleanup();
typedBt.connect();
await tick();
check();

window.__netMock = { web: {} };
for (const invite of [parseJoinRoute(joinRoute(joinPayload(lanWithCode))), lanWithCode.code]) {
  tilesJoinScreen(root, 'lan', invite);
  assert.match(root.querySelector('[role=status]').textContent, /connection unavailable/);
  assert.equal(root.querySelector('#join-form'), null);
  check();
}

for (const [host] of invites.slice(-2)) {
  let guest, admitted;
  const lobby = createLobbyHost({
    code: () => host.code, canJoin: () => true, starting: () => false,
    snapshot: () => ({ board: 'classic', lang: 'en', rules: {}, host: 0, you: 1,
      players: [{ name: 'Host' }, { name: 'Guest', joined: true }] }),
    onJoin: peer => { admitted = peer; }, onLeave: () => {}, drop: () => {},
    send: (id, text) => guest.listeners.get('message')({ id, text }),
  });
  guest = await openJoin(host, async ({ id, text }) => lobby.message(id, text));
  joinButton().click();
  await tick();
  if (host.kind === 'bt') {
    guest.listeners.get('found')({ name: host.name, address: 'AB:CD:EF:12:34:50' });
    guest.listeners.get('searchDone')();
    await tick();
  }
  lobby.connected('guest', { address: 'guest-phone', name: 'Phone' });
  guest.connect();
  await tick();
  assert.equal(admitted.address, 'guest-phone', host.kind + ' QR supplies the code required for admission');
  assert.equal(root.querySelector('.tl-guest-room').hidden, false, 'the guest sees the new waiting room');
  guest.cleanup();
  await new Promise(resolve => setTimeout(resolve, 320));
  assert.deepEqual(guest.closes, ['guest']);
  check();
}
window.close();
console.log(`${checks} checks passed (payloads, routes, display, scanner and guest handoff)`);
