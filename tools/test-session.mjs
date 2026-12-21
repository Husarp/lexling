// Tests for app/js/session.js - Tiles on several phones. A host and phones play the real
// engine (tiles.js) over pretend connections: joining, being asked about, turned away, moving, a phone dropping out and
// coming back to its own seat, going quiet, the end.
// Run: node tools/test-session.mjs
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createHmac } from 'node:crypto';
import { newGame, apply, voteFits } from '../app/js/tiles.js';
import { createHost, createGuest, createLobbyHost, seatName, distinctSeatNames, nameJoinedSeat, versionUpdate, PROTOCOL, MIN_VERSION, QUIET, QUIET_AWAY, REACTION_WINDOW } from '../app/js/session.js';

import { VERSION } from '../app/js/version.js';

let pass = 0, fail = 0;
const check = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++; else { fail++; console.log('✗', name, '\n   got ', JSON.stringify(got), '\n   want', JSON.stringify(want)); }
};
const isWord = () => true;   // any move the rules allow will do here
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const setupOf = s => ({ lang: s.lang, board: s.board, players: s.players, first: s.start.first, seed: s.start.seed, words: s.words, rules: s.rules });
const place = s => ({ type: 'place', placed: s.racks[s.turn].slice(0, 2).map((ch, i) => ({ r: 7, c: 7 + i, ch: ch === '?' ? 'e' : ch, ...(ch === '?' ? { blank: true } : {}) })) });

// the host's phone: its game, its session; the line to each phone is a queue flushed by run()
function table(players = 3, rules = {}, board = 'classic', saved) {
  const q = [], h = { id: 'g1', S: newGame({ lang: 'en', board, players: Array.from({ length: players }, () => ({ name: '' })), first: 0, seed: 11, rules: { exchange: 'always', ...rules } }), asks: [], changes: [], filter: () => true };
  if (saved?.state) h.S = saved.state;
  h.conflicts = [];
  const phones = new Map();   // conn → phone
  h.phones = phones;
  h.session = createHost({
    players, me: 0, known: saved?.known, locked: !!saved?.known,
    game: () => ({ id: h.id, title: 'Game 1', setup: setupOf(h.S), log: h.S.log }),
    extra: () => h.extra ?? {},
    ...(saved ? { restore: log => {
      try { h.S = log.slice(h.S.log.length).reduce((s, action) => apply(s, action, isWord), h.S); }
      catch { return false; }
      return true;
    }, onConflict: p => h.conflicts.push(p) } : {}),
    take: (seat, n, a) => {
      if (a.type === 'vote') { if (voteFits(h.S, seat, a)) h.play(a); return true; }
      if (a.type === 'voteEnd' || (h.S.vote && a.type === 'timeout')) return false;
      if (n !== h.S.log.length || h.session.missing().length || (a.type === 'resign' ? a.p !== seat : h.S.turn !== seat)) return false;
      h.S = apply(h.S, a, isWord);
      h.session.flush(h.S.log);
      return true;
    },
    send: (conn, text) => q.push([phones.get(conn), text]),
    drop: conn => q.push(['drop', conn]),
    onChange: c => {
      h.changes.push(c);
      if (!c.left) {
        const names = nameJoinedSeat(h.S.players.map(x => x.name), c.seat, c.name);
        h.S = { ...h.S, players: h.S.players.map((x, i) => ({ ...x, name: names[i] })) };
        h.session.names(names);
      }
    },
    onAsk: a => h.asks.push(a),
  });
  h.play = a => { h.S = apply(h.S, a, isWord); h.session.flush(h.S.log); };
  // A phone connects as `conn` from `address` and can start with a copy read from storage.
  h.phone = (conn, address, name = '', copy = null) => {
    const p = { conn, address, S: null, seat: -1, here: null, events: [], up: false };
    p.snapshot = () => p.S ? { id: p.id, seat: p.seat, key: p.key, setup: setupOf(p.S), log: p.S.log } : copy;
    p.guest = createGuest({ name, saved: () => saved ? p.snapshot() : null, send: text => q.push(['host', text, conn]), on: {
      welcome: m => {
        p.id = m.id; p.seat = m.seat; p.key = m.seatKey; p.here = m.here;
        p.S = m.log.reduce((s, a) => apply(s, a, isWord), newGame(m.setup)); p.events.push('welcome');
      },
      act: m => { p.S = apply(p.S, m.a, isWord); },
      here: m => { p.here = m.here; },
      names: m => { if (p.S) p.S = { ...p.S, players: p.S.players.map((x, i) => ({ ...x, name: m.names[i] })) }; },
      moveRejected: reason => p.events.push(reason),
      refused: () => p.events.push('refused'), full: () => p.events.push('full'), version: m => { p.versionRefusal = m; p.events.push('version'); }, end: m => p.events.push('end:' + m.why),
      saveConflict: () => p.events.push('saveConflict'), differentGame: () => p.events.push('differentGame'),
      wrongHost: () => p.events.push('wrongHost'), updateHost: () => p.events.push('updateHost'),
    } });
    p.move = a => p.guest.move(p.S.log.length, a);
    p.connect = () => { phones.set(conn, p); p.up = true; h.session.connected(conn, { name: 'Phone ' + conn, address }); p.guest.connected(); };
    p.cut = () => { p.up = false; p.guest.disconnected(); h.session.disconnected(conn); };
    return p;
  };
  h.run = async () => {
    for (let k = 0; q.length && k < 5000; k++) {
      const [to, text, from] = q.shift();
      if (to !== 'drop' && !h.filter(to === 'host' ? to : to.conn, JSON.parse(text))) continue;
      if (to === 'drop') { const p = phones.get(text); if (p?.up) { p.up = false; p.guest.disconnected(); p.events.push('dropped'); h.session.disconnected(text); } }
      else {
        const result = to === 'host' ? phones.get(from)?.up && h.session.message(from, text) : to?.up && to.guest.message(text);
        if (result instanceof Promise) await result;
      }
    }
  };
  return h;
}
{
  const h = table(2), guest = h.phone('phone', 'address'), messages = [];
  h.filter = (to, m) => { if (to !== 'host' && ['act', 'here', 'welcome'].includes(m.t)) messages.push(m); return true; };
  guest.connect(); h.run(); h.session.letIn(guest.conn); h.run();
  h.S = apply(h.S, place(h.S), isWord);
  const turnAnimation = { id: h.id, n: h.S.log.length, active: true };
  h.extra = { turnAnimation };
  h.session.flush(h.S.log, h.extra); h.run();
  check('an optional animation pause travels alongside, outside of the committed action',
    [messages.at(-1)?.turnAnimation, guest.S.log, guest.S.turn], [turnAnimation, h.S.log, 1]);
  h.session.restart(); h.run();
  check('a reconnect during an animation receives the same pause', [messages.at(-1)?.t, messages.at(-1)?.turnAnimation],
    ['welcome', turnAnimation]);
  h.extra = { turnAnimation: { ...turnAnimation, active: false } };
  h.session.announce(); h.run();
  check('animation release uses the ordinary presence update with the same log', [messages.at(-1)?.t, messages.at(-1)?.turnAnimation, guest.S.log],
    ['here', h.extra.turnAnimation, h.S.log]);
}
{
  const lobby = createLobbyHost({ code: () => '012345', snapshot: () => ({}), canJoin: () => true,
    onJoin() {}, onLeave() {}, send() {}, drop() {} });
  lobby.connected('modern', { address: 'address' });
  lobby.message('modern', JSON.stringify({ t: 'hello', v: PROTOCOL, lobby: true, big: true,
    code: '012345', name: 'Modern', turnClock: true }));
  const [active] = lobby.connections();
  check('lobby handoff carries the guest clock capability before a game hello', active.turnClock, true);
  const ready = [], pings = [];
  const host = createHost({ players: 2, active: [null, active], game: () => ({ id: 'round', log: [] }),
    extra: () => ({ turnAnimation: { id: 'round', n: 0, active: false } }), take: () => false,
    send: (_, text) => pings.push(JSON.parse(text)), drop() {}, onClockReady: (seat, ms) => ready.push([seat, ms]) });
  check('pre-admitted modern guest enables the handover wait', host.clockAware(1), true);
  for (const [id, n, ms] of [['old', 0, 100], ['round', 1, 100], ['round', 0, -1], ['round', 0, 100]]) {
    host.message('modern', JSON.stringify({ t: 'clockReady', id, n, ms }));
  }
  check('readiness must belong to the current round and move', ready, [[1, 100]]);
  host.tick();
  check('a heartbeat repeats the animation release if the first presence message is lost',
    pings.find(m => m.t === 'ping')?.turnAnimation, { id: 'round', n: 0, active: false });
  host.message('modern', JSON.stringify({ t: 'hello', v: PROTOCOL, big: true, lobby: true }));
  check('a legacy hello opts out of the readiness wait', host.clockAware(1), false);
}
{
  for (const [num, board] of [[2, 'classic'], [2, 'big'], [10, 'big']]) {
    const h = table(num, {}, board), old = h.phone('old', 'old');
    h.filter = (to, m) => to !== 'host' || m.t !== 'hello';
    old.connect(); h.run();
    h.session.message('old', JSON.stringify({ t: 'hello', v: PROTOCOL }));
    h.session.letIn('old'); h.run();
    check(`legacy protocol-2 guest can only join a smaller board (${board}, ${num})`,
      old.events, board === 'big' ? ['version', 'dropped'] : ['welcome']);
  }
  const h = table(10, {}, 'big'), guests = Array.from({ length: 9 }, (_, i) => h.phone('p' + i, 'address-' + i));
  for (const p of guests) { p.connect(); h.run(); h.session.letIn(p.conn); h.run(); }
  for (let i = 0; i < 9; i++) h.play({ type: 'pass' });
  h.run();
  guests[8].move({ type: 'pass' }); h.run();
  check('ten-player Big session seats, syncs and accepts Player 10’s turn',
    [h.session.missing(), h.S.turn, guests.map(p => p.seat), guests.every(p => same(p.S, h.S))],
    [[], 0, [1, 2, 3, 4, 5, 6, 7, 8, 9], true]);
}

// ── two phones join a game for three: each asked about, let in, given the whole game ──
{
  const h = table(3, { dictionary: 'familiar' }), a = h.phone('c1', 'AA'), b = h.phone('c2', 'BB', 'Kasia');
  a.connect(); h.run();
  check('the host is asked about the first phone', [h.asks.at(-1)?.conn, h.asks.at(-1)?.device, h.asks.at(-1)?.seat], ['c1', 'Phone c1', 1]);
  b.connect(); h.run();
  check('one at a time: still the first', h.asks.at(-1)?.conn, 'c1');
  h.session.letIn('c1'); h.run();
  check('the first gets seat 1 and the game', [a.seat, a.events, same(a.S, h.S)], [1, ['welcome'], true]);
  check('then the second is asked about, with its name', [h.asks.at(-1)?.conn, h.asks.at(-1)?.name], ['c2', 'Kasia']);
  h.session.letIn('c2'); h.run();
  check('the second gets seat 2, named', [b.seat, h.S.players[2].name, b.S.players[2].name], [2, 'Kasia', 'Kasia']);
  check('both guests retain the host word list', [a.S.rules.dictionary, b.S.rules.dictionary], ['familiar', 'familiar']);
  check('everyone here, on every phone', [h.session.missing(), a.here, b.here], [[], [true, true, true], [true, true, true]]);
  check('nobody left to ask about', h.asks.at(-1), null);

  // ── moves: the host's, then a phone's - all three the same game ──
  h.play(place(h.S)); h.run();
  check('the host\'s move reaches both', [a.S.log.length, b.S.log.length, same(a.S, h.S), same(b.S, h.S)], [1, 1, true, true]);
  a.move({ type: 'pass' }); h.run();
  check('a phone\'s move goes through the host to everyone', [h.S.log.length, same(a.S, h.S), same(b.S, h.S), h.S.turn], [2, true, true, 2]);
  a.move({ type: 'pass' }); h.run();
  check('an out-of-turn move is rejected with no change to the guest board', [a.events.includes('rejected'), a.S.log.length, same(a.S, h.S)], [true, 2, true]);
  b.move({ type: 'resign', p: 2 }); h.run();
  check('giving up is for one\'s own seat, any time', [h.S.log.length, same(b.S, h.S)], [3, true]);

  // ── a phone drops out, the game waits for it, and it comes back to its own seat without asking ──
  a.cut(); h.run();
  check('the seat is empty, the others told', [h.session.missing(), b.here], [[1], [true, false, true]]);
  a.S = null;   // it kept nothing
  const asksBefore = h.asks.length;
  a.connect(); h.run();
  check('back to its own seat, not asked about', [a.seat, h.asks.length === asksBefore || h.asks.at(-1) === null, same(a.S, h.S), b.here], [1, true, true, [true, true, true]]);
}
// ── a stranger: asked about, refused; a full table; another version ──
{
  const h = table(2), a = h.phone('c1', 'AA'), x = h.phone('c9', 'XX');
  a.connect(); h.run(); h.session.letIn('c1'); h.run();
  x.connect(); h.run();
  check('a full game turns a new phone away', x.events, ['full', 'dropped']);
  a.cut(); h.run();
  const y = h.phone('c7', 'YY'); y.connect(); h.run();
  check('a different phone for the empty seat is asked about', h.asks.at(-1)?.conn, 'c7');
  h.session.refuse('c7'); h.run();
  check('refused: told, and let go', y.events, ['refused', 'dropped']);
  const z = h.phone('c8', 'ZZ');
  h.phones.set('c8', z);
  h.session.connected('c8', { name: 'Old', address: 'ZZ' });
  z.up = true;
  z.guest.connected();
  h.session.message('c8', JSON.stringify({ t: 'hello', v: PROTOCOL + 1, name: '' }));
  h.run();
  check('game host includes its version and minimum in the refusal', z.versionRefusal,
    { t: 'version', app: VERSION, min: MIN_VERSION });
}
// Version refusals from newer, older and legacy hosts.
{
  const sent = [], updates = [];
  const guest = createGuest({ send: text => sent.push(JSON.parse(text)),
    on: { version: m => updates.push(versionUpdate(m)) } });
  guest.connected();
  check('guest hello advertises the app version', sent[0].app, VERSION);
  const [major] = VERSION.split('.').map(Number);
  const newer = `${major + 1}.0.0`, older = '0.9.0';
  guest.message(JSON.stringify({ t: 'version', app: newer, min: newer }));
  check('a newer host tells the guest to update this phone', updates.at(-1),
    { key: 'net.updateThisPhone', vars: { host: newer, you: VERSION } });
  guest.message(JSON.stringify({ t: 'version', app: older, min: older }));
  check('an older host needs the update', updates.at(-1),
    { key: 'net.updateHostPhone', vars: { host: older, you: VERSION } });
  guest.message(JSON.stringify({ t: 'version' }));
  check('a legacy refusal falls back to the original message', updates.at(-1), null);
}
// ── quiet phones are let go; the end reaches everyone ──
{
  const h = table(2), a = h.phone('c1', 'AA');
  a.connect(); h.run(); h.session.letIn('c1'); h.run();
  const real = Date.now;
  Date.now = () => real() + QUIET + 1000;
  h.session.tick(); h.run();
  Date.now = real;
  check('a phone quiet too long: its seat emptied', [h.session.missing(), a.events.includes('dropped')], [[1], true]);
  a.connect(); h.run();
  h.session.end('left'); h.run();
  check('the host leaving: every phone told', a.events.at(-1), 'end:left');
  check('guest: a quiet host shows up in tick()', (() => { const g = createGuest({ name: '', send: () => {} }); g.connected(); Date.now = () => real() + QUIET + 1; const r = g.tick(); Date.now = real; return r; })(), true);
  const g = createGuest({ name: '', send: () => {} });
  g.connected();
  Date.now = () => real() + QUIET + 1;
  g.message(JSON.stringify({ t: 'ping' }));
  check('a heartbeat without a welcome does not keep an unsynced guest connected indefinitely', g.tick(), true);
  Date.now = real;
}

// ── the host picks the seat; a seat out of the game is not taken; a player removed ──
{
  const h = table(3), a = h.phone('c1', 'AA'), b = h.phone('c2', 'BB');
  a.connect(); h.run();
  check('the host is offered the free seats', h.asks.at(-1)?.seats, [1, 2]);
  h.session.letIn('c1', 2); h.run();
  check('the phone sits where the host put it', a.seat, 2);
  b.connect(); h.run();
  h.session.letIn('c2', 2); h.run();
  check('a taken seat: not let in there', b.seat, -1);
  h.session.letIn('c2', 1); h.run();
  check('… the free one then', b.seat, 1);
}
// ── a phone showing another app: the host told, and it is not let go for being quiet ──
{
  const h = table(2), a = h.phone('c1', 'AA');
  a.connect(); h.run(); h.session.letIn('c1'); h.run();
  a.guest.app(false); h.run();
  a.up = false;   // paused in the background: it answers nothing
  const now = Date.now;
  Date.now = () => now() + QUIET + 5000;
  h.session.tick(); h.run();
  Date.now = now;
  check('in the background: still seated after the usual quiet time', [h.session.missing(), a.events.includes('dropped')], [[], false]);
  Date.now = () => now() + QUIET_AWAY + 5000;
  h.session.tick(); h.run();
  Date.now = now;
  check('… but not for ever', h.session.missing(), [1]);
}
{
  const gone = new Set([2]);
  // a host whose seat 2 is out of the game
  const s2 = createHost({ players: 3, me: 0, game: () => ({ id: 'g', title: '', setup: {}, log: [] }), take: () => false, send: () => {}, drop: () => {}, usable: i => !gone.has(i), onAsk: () => {} });
  check('a seat out of the game: neither missing nor free', s2.missing(), [1]);
}

// the first name belongs to the seat for this game, not to the latest phone (owner, 2026-11-14)
{
  check('an unnamed seat takes the offered name', seatName('', 'Kasia'), 'Kasia');
  check('old saves without a name take the offered name', seatName(undefined, 'Jan'), 'Jan');
  check('a missing offered name stays empty', seatName('', undefined), '');
  check('an empty offered name stays empty', seatName('', ''), '');
  check('only spaces do not name a seat', seatName('', '   '), '');
  check('an offered name is trimmed', seatName('', '  Łucja  '), 'Łucja');
  check('an offered name is capped at 16 characters', seatName('', '  abcdefghijklmnopq  '), 'abcdefghijklmnop');
  check('an existing name stays exactly as it was', seatName('For this game', 'New name'), 'For this game');
}
{
  const h = table(3), a = h.phone('c1', 'AA', 'Kasia'), b = h.phone('c2', 'BB', 'Łucja');
  a.connect(); h.run();
  check('first phone: the next free seat and only empty choices', [h.asks.at(-1)?.seat, h.asks.at(-1)?.seats], [1, [1, 2]]);
  h.session.letIn('c1'); h.run();
  check('first phone names its seat before welcome', [h.S.players[1].name, a.S.players[1].name], ['Kasia', 'Kasia']);
  b.connect(); h.run();
  check('second phone: the next free seat is the only choice', [h.asks.at(-1)?.seat, h.asks.at(-1)?.seats], [2, [2]]);
  const changesBefore = h.changes.length;
  h.session.letIn('c2', 1); h.run();
  check('an occupied seat cannot be replaced or renamed', [b.seat, h.changes.length, h.S.players[1].name, a.up, a.here], [-1, changesBefore, 'Kasia', true, [true, true, false]]);
  h.session.letIn('c2'); h.run();
  check('the next name reaches the host, joining phone and existing phone', [h.S.players[2].name, b.S.players[2].name, a.S.players[2].name], ['Łucja', 'Łucja', 'Łucja']);

  a.cut(); h.run();
  const back = h.phone('c3', 'AA', 'Changed in Settings');
  back.connect(); h.run();
  check('the same phone returns to its own seat automatically', [back.seat, h.asks.at(-1), back.events], [1, null, ['welcome']]);
  check('reconnecting with another name keeps the first name everywhere', [h.S.players[1].name, back.S.players[1].name, b.S.players[1].name], ['Kasia', 'Kasia', 'Kasia']);

  h.play(place(h.S)); h.run();
  back.cut(); h.run();
  const replacement = h.phone('c4', 'CC', 'New person');
  replacement.connect(); h.run();
  check('mid-game: a new phone is offered only the missing seat', [h.S.log.length, h.asks.at(-1)?.conn, h.asks.at(-1)?.seat, h.asks.at(-1)?.seats], [1, 'c4', 1, [1]]);
  h.session.letIn('c4', 1); h.run();
  check('a replacement plays under that seat\'s original name everywhere', [replacement.seat, replacement.S.players[1].name, h.S.players[1].name, b.S.players[1].name], [1, 'Kasia', 'Kasia', 'Kasia']);
  replacement.move({ type: 'pass' }); h.run();
  check('the replacement can play on with the same game and names', [h.S.log.length, same(replacement.S, h.S), same(b.S, h.S)], [2, true, true]);
}

{
  check('duplicate labels skip an existing suffixed nickname', distinctSeatNames(['Ania', 'Ania', 'Ania 2', 'Ania']), ['Ania', 'Ania 3', 'Ania 2', 'Ania 4']);
  const h = table(3), a = h.phone('c1', 'AA', 'Ania'), b = h.phone('c2', 'BB', 'Ania');
  a.connect(); h.run(); h.session.letIn('c1', 1); h.run();
  b.connect(); h.run(); h.session.letIn('c2', 2); h.run();
  check('equal nicknames have different labels on the host and both guests',
    [a.seat, b.seat, ...[h, a, b].map(p => p.S.players.slice(1).map(x => x.name))],
    [1, 2, ['Ania', 'Ania 2'], ['Ania', 'Ania 2'], ['Ania', 'Ania 2']]);
  b.cut(); a.cut(); h.run();
  const back = h.phone('c3', 'BB', 'Ania');
  back.connect(); h.run();
  check('the second phone returns to its own seat even with both seats free',
    [back.seat, back.S.players[back.seat].name, h.session.missing()], [2, 'Ania 2', [1]]);
}

// A vote proposal neither changes the log nor takes the pending move slot.
{
  const messages = [], g = createGuest({ name: '', send: text => messages.push(JSON.parse(text)) });
  g.connected();
  g.message(JSON.stringify({ t: 'welcome', id: 'g1', log: [{ type: 'pass' }] }));
  const vote = { type: 'vote', p: 1, veto: true, at: 0, ms: 123 };
  g.propose(1, vote);
  check('propose sends the exact move envelope', messages.at(-1), { t: 'move', id: 'g1', n: 1, a: vote });
  g.move(1, { type: 'pass', ms: 7 });
  check('propose leaves the log index free for the next move', messages.at(-1), { t: 'move', id: 'g1', n: 1, a: { type: 'pass', ms: 7 } });
  const count = messages.length;
  g.disconnected(); g.propose(3, vote);
  check('a disconnected guest sends no proposal', messages.length, count);
}

// Three phones: a guest's word, simultaneous votes, stale messages, acceptance, silence and the clock.
for (const outcome of ['veto', 'accept', 'silence', 'timeout']) {
  const h = table(3, { veto: true }), a = h.phone('v1', 'VA', 'Ada'), b = h.phone('v2', 'VB', 'Ben');
  a.connect(); h.run(); h.session.letIn('v1'); h.run();
  b.connect(); h.run(); h.session.letIn('v2'); h.run();
  h.play({ type: 'pass', ms: 10 }); h.run();   // seat 1 plays the first word
  const originalRack = [...a.S.racks[1]], originalCells = [...a.S.cells];
  a.move({ ...place(a.S), ms: 100 }); h.run();
  const at = h.S.vote.at;
  check(`${outcome}: a guest's word opens the same vote everywhere`, [h.S.vote.p, same(h.S, a.S), same(h.S, b.S), h.S.moves.at(-1).kind], [1, true, true, 'pass']);

  if (outcome === 'veto' || outcome === 'accept') {
    const vote = { type: 'vote', p: 2, veto: false, at, ms: 1800 }, n = b.S.log.length;
    b.guest.propose(n, vote);
    check(`${outcome}: a phone's vote is not applied before the host echoes it`, [b.S.log.length, b.S.vote.votes], [n, {}]);
    // The host votes before the guest's queued proposal arrives: its n is now behind, but the vote still fits.
    h.play({ type: 'vote', p: 0, veto: outcome === 'veto', at, ms: 1200 });
    b.guest.propose(n, { ...vote, at: at - 1 });
    b.guest.propose(n, { ...vote, p: 0 });
    b.guest.propose(n, vote);   // duplicate after closure
    h.run();
    check(`${outcome}: concurrent votes close on the host, with the expected result`, [h.S.vote, h.S.moves.at(-1).kind, h.S.log.length, h.S.clock[1]], [null, outcome === 'veto' ? 'vetoed' : 'play', outcome === 'veto' ? 3 : 4, 100]);
    check(`${outcome}: every phone has the identical JSON state`, [JSON.stringify(a.S), JSON.stringify(b.S)], [JSON.stringify(h.S), JSON.stringify(h.S)]);
    check(`${outcome}: stale, forged and duplicate votes need no rejection or resync`, [a.events, b.events], [['welcome'], ['welcome']]);
    if (outcome === 'veto') {
      check('veto: the guest keeps its rack, board, turn and used time', [h.S.racks[1], h.S.cells, h.S.turn, h.S.used], [originalRack, originalCells, 1, 100]);
      a.move({ ...place(a.S), ms: 200 }); h.run();
      check('veto: playing again opens a fresh vote on all phones', [h.S.vote.at > at, same(a.S, h.S), same(b.S, h.S)], [true, true, true]);
      const before = JSON.stringify(h.S);
      b.guest.propose(b.S.log.length, vote); h.run();
      check('veto: a previous proposal cannot vote on the next word', [JSON.stringify(h.S), b.events], [before, ['welcome']]);
      const now = h.S.vote.at;
      b.guest.propose(b.S.log.length, { ...vote, at: now, veto: false, ms: 400 }); h.run();
      const afterVote = JSON.stringify(h.S);
      b.guest.propose(b.S.log.length, { ...vote, at: now, veto: true, ms: 500 }); h.run();
      check('veto: a repeated vote while still open is silently ignored', [JSON.stringify(h.S), b.events], [afterVote, ['welcome']]);
      h.play({ type: 'vote', p: 0, veto: false, at: now, ms: 600 }); h.run();
      check('veto: the re-move can be accepted and is identical everywhere', [h.S.moves.map(m => m.kind), h.S.turn, h.S.clock[1], same(a.S, h.S), same(b.S, h.S)], [['pass', 'vetoed', 'play'], 2, 300, true, true]);
    }
  } else {
    h.play(outcome === 'silence' ? { type: 'voteEnd', ms: 20000 } : { type: 'timeout', ms: 900 }); h.run();
    check(`${outcome}: the authority closes the unvoted word everywhere`, [h.S.vote, h.S.moves.at(-1).kind, h.S.turn, same(a.S, h.S), same(b.S, h.S)], [null, outcome === 'silence' ? 'play' : 'timeout', 2, true, true]);
    check(`${outcome}: the mover's clock includes the proposal but not the vote wait (owner 2026-12-03)`, h.S.clock[1], outcome === 'silence' ? 100 : 1000);
  }
}

// Make a round on two phones, then reopen serialised saves in new session objects.
{
  const copy = value => JSON.parse(JSON.stringify(value));
  const original = table(2, {}, 'classic', {}), guest = original.phone('first', 'old-address', 'Ola');
  guest.connect(); original.run(); original.session.letIn(guest.conn); original.run();
  original.play(place(original.S)); original.run();
  const early = copy({ host: { state: original.S, known: original.session.known() }, guest: guest.snapshot() });
  guest.move({ type: 'pass', ms: 4 }); original.run();
  const late = copy({ host: { state: original.S, known: original.session.known() }, guest: guest.snapshot() });
  guest.guest.leave(); original.run();
  check('graceful guest exit leaves its accepted moves and seat with the host',
    [original.session.here(), same(original.S, guest.S), original.session.known()[1]], [[true, false], true, late.host.known[1]]);

  for (const [label, host, savedGuest] of [['host ahead', late.host, early.guest], ['guest ahead', early.host, late.guest]]) {
    const h = table(2, {}, 'classic', copy(host));
    const returning = h.phone('returning', 'changed-address', 'Renamed phone', copy(savedGuest));
    returning.connect(); await h.run();
    check(label + ' resumes the same round and seat after the address changes',
      [returning.id, returning.seat, returning.S?.players[1].name, h.session.here(), returning.guest.ready],
      ['g1', 1, 'Ola', [true, true], true]);
    check(label + ' preserves every move from the longer copy', [same(h.S, late.host.state), same(h.S, returning.S)], [true, true]);
    check(label + ' replaces the seat key in both saved copies',
      [returning.key !== savedGuest.key, returning.snapshot().key === h.session.known()[1].key], [true, true]);
    h.play({ type: 'pass', ms: 9 }); h.run();
    returning.move({ type: 'pass', ms: 3 }); h.run();
    check(label + ' can keep playing after reconciliation', [h.S.log.length, same(h.S, returning.S)], [4, true]);
    const previousKey = returning.key;
    returning.cut(); await h.run();
    returning.connect(); await h.run();
    check(label + ' resumes again with the rotated key and replaces it again',
      [returning.guest.ready, returning.key !== previousKey, h.session.known()[1].key === returning.key], [true, true, true]);
  }

  for (const [label, savedGuest, outcome] of [
    ['different move in common history', { ...late.guest, log: [{ type: 'pass' }, ...late.guest.log.slice(1)] }, 'saveConflict'],
    ['different initial setup', { ...late.guest, setup: { ...late.guest.setup, seed: 42 } }, 'saveConflict'],
    ['invalid suffix', { ...late.guest, log: [...late.guest.log, { type: 'timeout' }, { type: 'invalid' }] }, 'saveConflict'],
    ['another round', { ...late.guest, id: 'g2' }, 'differentGame'],
    ['wrong seat credential', { ...late.guest, key: '0'.repeat(32) }, 'wrongHost'],
  ]) {
    const h = table(2, {}, 'classic', copy(early.host));
    const returning = h.phone('returning', 'changed-address', '', copy(savedGuest));
    returning.connect(); await h.run();
    check(label + ' refuses without changing either save', [returning.events[0], same(h.S, early.host.state),
      same(returning.snapshot(), savedGuest), h.session.here(), h.conflicts], [outcome, true, true, [true, false],
        outcome === 'saveConflict' ? [1] : []]);
  }
}

// Lose the rotated welcome, then reopen the host save before the guest retries.
{
  const original = table(2, {}, 'classic', {}), phone = original.phone('first', 'old-address');
  phone.connect(); await original.run(); original.session.letIn(phone.conn); await original.run();
  const saved = phone.snapshot();
  phone.cut(); await original.run();
  original.filter = (to, m) => to === 'host' || m.t !== 'welcome';
  phone.connect(); await original.run();
  const missedKey = original.session.known()[1].key;
  check('losing a rotated welcome leaves the host with a new key and the guest with its old one',
    [missedKey !== saved.key, phone.key, original.session.known()[1].previousKey], [true, saved.key, saved.key]);
  phone.cut(); await original.run();

  const hostSave = JSON.parse(JSON.stringify({ state: original.S, known: original.session.known() }));
  const h = table(2, {}, 'classic', hostSave), returning = h.phone('returning', 'new-address', '', phone.snapshot());
  returning.connect(); await h.run();
  const retryKey = returning.key;
  check('after the host reopens, the old key can resume and receive another rotated key',
    [returning.guest.ready, ![saved.key, missedKey].includes(retryKey), h.session.known()[1].key, h.session.known()[1].previousKey],
    [true, true, retryKey, saved.key]);

  returning.cut(); await h.run();
  returning.connect(); await h.run();
  check('a resume proving the current key retires the older key and keeps the key just proved',
    [returning.guest.ready, returning.key !== retryKey, h.session.known()[1].key, h.session.known()[1].previousKey],
    [true, true, returning.key, retryKey]);

  returning.cut(); await h.run();
  const stale = h.phone('stale', 'new-address', '', saved);
  stale.connect(); await h.run();
  check('the retired key can no longer resume', [stale.events, h.session.here()], [['wrongHost'], [true, false]]);
}

// Wire-level resume checks, using a distinct host and guest for each attempted connection.
{
  const original = table(2, {}, 'classic', {}), phone = original.phone('original', 'old-address');
  phone.connect(); await original.run(); original.session.letIn(phone.conn); await original.run();
  const saved = phone.snapshot(), hostSave = { state: original.S, known: original.session.known() };

  for (const reply of ['wrongProof', 'refused', 'welcome']) {
    const sent = [], events = [];
    const guest = createGuest({ code: 'ABCDEF', saved: () => saved, send: text => sent.push(JSON.parse(text)), on: {
      wrongHost: () => events.push('wrongHost'), updateHost: () => events.push('updateHost'), welcome: () => events.push('welcome'),
    } });
    guest.connected();
    guest.tick();
    const { code, resumeProof, resume } = sent[0];
    check(reply + ': the hello for the advertised code reveals only the game, seat and fresh nonce',
      [code, resumeProof, Object.keys(resume), resume.id, resume.seat, /^[a-f0-9]{32}$/.test(resume.n)],
      ['ABCDEF', true, ['id', 'seat', 'n'], saved.id, saved.seat, true]);
    const hNonce = 'ab'.repeat(16);
    // Even a genuine host proof for a different nonce is useless for this connection.
    const proof = createHmac('sha256', saved.key).update(`host|${saved.id}|${saved.seat}|${'cd'.repeat(16)}|${hNonce}`).digest('hex');
    await guest.message(JSON.stringify(reply === 'wrongProof' ? { t: 'resumeChallenge', hNonce, proof }
      : { t: reply, id: saved.id, seat: saved.seat, setup: saved.setup, log: saved.log }));
    check(reply + ': a fake or legacy host receives no guest proof, key or saved history',
      [sent.map(m => m.t), events, guest.ready, guest.up], [['hello'], [reply === 'wrongProof' ? 'wrongHost' : 'updateHost'], false, false]);
  }

  const h = table(2, {}, 'classic', hostSave), wire = [];
  h.filter = (to, m) => { wire.push([to, m]); return to !== 'host' || m.t !== 'resumeProof'; };
  const waiting = h.phone('waiting', 'different-address', '', saved);
  waiting.connect(); await h.run();
  const hello = wire.find(([to, m]) => to === 'host' && m.t === 'hello')[1];
  const challenge = wire.find(([, m]) => m.t === 'resumeChallenge')[1];
  const response = wire.find(([to, m]) => to === 'host' && m.t === 'resumeProof')[1];
  const { id, seat, n } = hello.resume;
  const { hNonce } = challenge;
  const mac = (...fields) => createHmac('sha256', saved.key).update(fields.join('|')).digest('hex');
  check('each proof binds both nonces, the role, game and seat',
    [/^[a-f0-9]{32}$/.test(hNonce), challenge.proof, response.proof],
    [true, mac('host', id, seat, n, hNonce), mac('guest', id, seat, hNonce, n)]);
  check('a challenge alone cannot claim the seat or rotate its key', [h.session.here(), h.session.known()[1].key], [[true, false], saved.key]);
  const realNow = Date.now;
  Date.now = () => realNow() + QUIET + 1;
  try {
    check('a guest awaiting a resume welcome times out', waiting.guest.tick(), true);
    h.session.app(false);
    h.session.tick(); await h.run();
    check('a half-finished host handshake expires even while paused',
      [wire.some(([to, m]) => to === waiting.conn && m.t === 'refused'), waiting.events], [true, ['dropped']]);
  } finally { Date.now = realNow; h.session.app(true); }

  const replay = h.phone('replay', 'other-address');
  h.filter = (to, m) => to !== 'host' || m.t !== 'hello';
  replay.connect(); await h.run();
  await h.session.message(replay.conn, JSON.stringify(hello)); await h.run();
  check('a timed-out guest nonce cannot start another handshake', [replay.events, h.session.here()], [['refused', 'dropped'], [true, false]]);

  h.filter = (to, m) => to !== 'host' || m.t !== 'resumeProof';
  const retry = h.phone('retry', 'other-address', '', saved);
  retry.connect(); await h.run();
  await h.session.message(retry.conn, JSON.stringify(response)); await h.run();
  check('a replayed guest proof fails on a fresh challenge even with the same seat key',
    [retry.events, h.session.here(), h.session.known()[1].key], [['refused', 'dropped'], [true, false], saved.key]);

  const legacy = h.phone('legacy', 'legacy-address');
  h.filter = (to, m) => to !== 'host' || m.t !== 'hello';
  legacy.connect(); await h.run();
  h.session.message(legacy.conn, JSON.stringify({ t: 'hello', v: PROTOCOL, big: true, lobby: true, resume: saved }));
  await h.run();
  check('an old raw-key guest still resumes from a changed address and receives a rotated key',
    [legacy.seat, legacy.key !== saved.key, h.session.known()[1].key === legacy.key], [1, true, true]);
  legacy.cut(); await h.run();
  const stale = h.phone('stale-key', 'legacy-address');
  stale.connect(); await h.run();
  h.session.message(stale.conn, JSON.stringify({ t: 'hello', v: PROTOCOL, big: true, lobby: true, resume: saved }));
  await h.run();
  check('rotation invalidates the previous key even on the legacy path', [stale.events, h.session.here()],
    [['refused', 'dropped'], [true, false]]);
}

{
  const original = table(3, {}, 'classic', {}), a = original.phone('a', 'AA'), b = original.phone('b', 'BB');
  for (const phone of [a, b]) { phone.connect(); original.run(); original.session.letIn(phone.conn); original.run(); }
  const hostSave = { state: original.S, known: original.session.known() }, aSave = a.snapshot();
  original.play(place(original.S)); original.run();
  const reopened = table(3, {}, 'classic', hostSave);
  const first = reopened.phone('a2', 'AA', '', aSave), second = reopened.phone('b2', 'BB', '', b.snapshot());
  first.connect(); await reopened.run();
  second.connect(); await reopened.run();
  check('a later guest with a longer save also updates guests already reseated',
    [same(reopened.S, original.S), same(first.S, reopened.S), same(second.S, reopened.S)], [true, true, true]);
}

// Rematch uses welcome again, with the same connections and fresh action counters.
{
  const h = table(), a = h.phone('a', 'addr-a', 'Alice'), b = h.phone('b', 'addr-b', 'Bob');
  a.connect(); h.run(); h.session.letIn('a'); h.run();
  b.connect(); h.run(); h.session.letIn('b'); h.run();
  h.play({ type: 'pass' }); h.run();
  h.play({ type: 'resign', p: 2 }); h.run();
  h.play({ type: 'resign', p: 1 }); h.run();
  check('rematch fixture has ended', !!h.S.over, true);
  const old = h.S, known = h.session.known();
  h.id = 'g2';
  h.S = newGame({ ...setupOf(old), seed: old.start.seed + 1 });
  h.session.restart(); h.run();
  check('rematch preserves connected seats', [h.session.here(), a.seat, b.seat, h.session.known()], [[true, true, true], 1, 2, known]);
  check('rematch preserves names and rules, changes seed and clears log', [h.S.players, h.S.rules, h.S.start.seed !== old.start.seed, a.S.log, b.S.log], [old.players, old.rules, true, [], []]);
  check('both guests automatically rebuild the new round', [same(a.S, h.S), same(b.S, h.S)], [true, true]);
  h.play({ type: 'pass' }); h.run();
  a.move({ type: 'pass' }); h.run();
  check('host and guest counters restart at zero', [h.S.log.length, same(a.S, h.S), same(b.S, h.S)], [2, true, true]);
  b.cut(); h.run(); b.connect(); h.run();
  check('reconnecting after a rematch restores the new game', [b.seat, same(b.S, h.S)], [2, true]);
}

// Host pause, including a word already in flight when Android signals the pause.
for (const inFlight of [false, true]) {
  const h = table(2), a = h.phone('a', 'AA');
  a.connect(); h.run(); h.session.letIn('a'); h.run();
  h.play({ type: 'pass' }); h.run();
  const word = place(a.S);
  if (inFlight) a.move(word);
  h.session.app(false); h.run();
  if (!inFlight) a.move(word);
  check('host pause keeps the submitted word pending and leaves both committed boards alone',
    [a.guest.paused, a.guest.ready, a.guest.pending, h.S.log.length, same(h.S, a.S)], [true, false, true, 1, true]);
  h.session.app(true); h.run();
  check('host resume sends a snapshot and commits a queued word exactly once',
    [a.guest.ready, a.guest.pending, h.S.log.length, h.S.moves.at(-1).kind, same(h.S, a.S)], [true, false, 2, 'play', true]);
}

// A quiet host without a pause signal, or a live transport that drops a write or its acknowledgment.
for (const lost of ['link', 'move', 'act']) {
  let now = 100000;
  const realNow = Date.now;
  Date.now = () => now;
  try {
    const h = table(2), a = h.phone('a', 'AA');
    a.connect(); h.run(); h.session.letIn('a'); h.run();
    h.play({ type: 'pass' }); h.run();
    const word = place(a.S);
    let sends = 0;
    h.filter = (to, m) => {
      if (to === 'host' && m.t === 'move') sends++;
      return lost !== 'link' && m.t !== lost;
    };
    a.move(word); h.run();
    check(lost + ': guest holds a word while waiting for a host log entry', [a.S.log.length, a.guest.pending], [1, true]);
    if (lost === 'link') {
      now += QUIET + 1;
      check('a socket with no host traffic times out without the pause signal', a.guest.tick(), true);
      a.cut();
      h.filter = () => true;
      a.connect();
    } else {
      h.filter = (to, m) => { if (to === 'host' && m.t === 'move') sends++; return true; };
      now += 5000;
      check(lost + ': an unconfirmed move starts a resync on the same link', [a.guest.tick(), a.guest.ready], [false, false]);
    }
    h.run();
    check(lost + ': welcome reconciles the move exactly once', [a.guest.ready, a.guest.pending, h.S.log.length, same(a.S, h.S)], [true, false, 2, true]);
    if (lost !== 'link') check(lost + ': resend only when the snapshot shows the word was never accepted', sends, lost === 'move' ? 2 : 1);
  } finally { Date.now = realNow; }
}

{
  const h = table(2), a = h.phone('a', 'AA');
  a.connect(); h.run(); h.session.letIn('a'); h.run();
  // Only the last act is lost. The next heartbeat must repair the turn even when no more moves arrive.
  h.filter = (_, m) => m.t !== 'act';
  h.play({ type: 'pass' }); h.run();
  check('lost last act leaves the guest behind while the transport is up', [a.S.turn, a.guest.ready], [0, true]);
  h.session.tick(); h.run();
  check('a heartbeat repairs the dropped turn change', [a.S.turn, same(a.S, h.S), a.guest.ready], [1, true, true]);

  a.cut(); a.move(place(a.S));
  h.play({ type: 'pass', away: true }); h.run();
  a.connect(); h.run();
  check('a host skip while the guest is out rejects the queued move with a reason', [a.events.includes('changed'), a.guest.pending, a.S.log.length, same(a.S, h.S)], [true, false, 2, true]);

  h.id = 'g2'; h.S = newGame({ ...setupOf(h.S), first: 1, seed: 42 });
  h.session.restart(); h.run();
  h.session.message('a', JSON.stringify({ t: 'move', id: 'g1', n: 0, a: { type: 'pass' } })); h.run();
  check('a delayed move with a valid sequence number cannot affect a rematch', [h.S.log.length, a.S.log.length, a.S.turn], [0, 0, 1]);
}

// Draft activity is optional, scoped to a seated connection and carries no board data (owner, 2026-11-26).
{
  const seen = [], wire = [], received = [], activity = { id: 'g1', n: 1, placing: true };
  const h = createHost({ players: 2, game: () => ({ id: 'g1', log: [{}] }), take: () => false, drop() {},
    send: (_, text) => wire.push(text), onDraft: (p, m) => { seen.push([p, m]); h.draft(m); } });
  const g = createGuest({ send: text => h.message('phone', text), on: { draft: m => received.push(m) } });
  h.connected('phone');
  h.message('phone', JSON.stringify({ t: 'draft', ...activity }));
  check('a phone waiting for a seat cannot send draft activity', seen, []);
  g.connected(); h.letIn('phone'); wire.splice(0).forEach(text => g.message(text));
  h.message('phone', JSON.stringify({ t: 'draft', ...activity, placing: 'true' }));
  g.draft({ ...activity, tiles: ['a'] });
  check('only boolean draft activity reaches the host, attributed to its seat', seen, [[1, activity]]);
  wire.forEach(text => g.message(text));
  check('a relayed draft carries only the round, log number and flag', received, [{ t: 'draft', ...activity }]);
}

// Reactions are transient, limited by seat and scoped to the current round.
{
  let now = 10000, id = 'round1', open = true;
  const received = [[], [], []], relayed = [], sent = [];
  const h = createHost({ players: 3, game: () => ({ id, log: [] }), take: () => false, drop() {},
    send: (p, text) => {
      if (JSON.parse(text).t === 'reaction') relayed.push([p, JSON.parse(text)]);
      guests[p - 1].message(text);
    },
    reactionsOpen: () => open, extra: () => ({ reactions: open }), onReaction: (icon, p) => received[0].push([icon, p]),
  });
  const guests = [1, 2].map(p => createGuest({
    send: text => { sent.push(JSON.parse(text)); h.message(p, text); },
    on: { reaction: (icon, from) => received[p].push([icon, from]) },
  }));
  const guestMessage = (p, fields) => h.message(p, JSON.stringify({ t: 'reaction', id, icon: 'heart', ...fields }));
  const hostMessage = (guest, fields) => guest.message(JSON.stringify({ t: 'reaction', id, p: 0, icon: 'joy', ...fields }));
  const connect = p => { h.connected(p, { address: 'phone-' + p }); guests[p - 1].connected(); };
  const realNow = Date.now;
  Date.now = () => now;
  try {
    const [a, b] = guests;
    check('the host needs a connected guest to send', h.react('joy'), false);
    connect(1);
    guestMessage(1, {});
    check('a guest needs a seat and a welcome', [a.react('heart'), relayed.length], [false, 0]);
    h.letIn(1);
    connect(2); h.letIn(2);
    guestMessage(1, { id: 'previous-round' }); guestMessage(1, { icon: 'unknown' });
    hostMessage(b, { p: 2 }); hostMessage(b, { p: 3 }); hostMessage(b, { p: -1 });
    hostMessage(b, { id: 'stale' }); hostMessage(b, { icon: 'unknown' }); hostMessage(b, { icon: 'fire' });
    check('both ends ignore stale rounds, invalid senders and unknown or retired icons', received, [[], [], []]);
    check('a valid guest reaction is seen once by each phone, including its sender', [a.react('heart'), received],
      [true, [[['heart', 1]], [['heart', 1]], [['heart', 1]]]]);
    check('the guest sends only the round and stable reaction id', sent.at(-1), { t: 'reaction', id, icon: 'heart' });
    check('the host supplies the seat and omits the name', relayed, [[2, { t: 'reaction', id, p: 1, icon: 'heart' }]]);
    for (const icon of ['joy', 'wink', 'snail', 'rage']) guestMessage(1, { p: 0, icon });
    check('the host allows only one reaction per seat every five seconds', relayed.map(([, m]) => [m.p, m.icon]),
      [[1, 'heart']]);
    check('the guest blocks a second local reaction', a.react('wink'), false);
    hostMessage(b, { p: 1, icon: 'rage' });
    check('the guest also ignores extra incoming reactions from a seat', received[2], [['heart', 1]]);
    check('other seats can still send', [h.react('monocle'), b.react('yawning')], [true, true]);
    check('the local host also has a cooldown', h.react('wink'), false);
    h.disconnected(1); a.disconnected(); connect(1);
    now += REACTION_WINDOW - 1;
    guestMessage(1, { icon: 'rage' });
    hostMessage(b, { p: 1, icon: 'rage' });
    check('the receiver window still applies after reconnecting', [received[0].at(-1), received[2].at(-1)], [['yawning', 2], ['yawning', 2]]);
    now++;
    guestMessage(1, { icon: 'rage' });
    check('the cooldown ends after five seconds', [received[0].at(-1), received[2].at(-1)], [['rage', 1], ['rage', 1]]);
    id = 'round2'; h.restart();
    guestMessage(1, { id: 'round1' });
    hostMessage(b, { id: 'round1' });
    check('a rematch ignores old reactions on both ends', [received[0].at(-1), received[2].at(-1)], [['rage', 1], ['rage', 1]]);
    open = false;
    h.announce();
    now += REACTION_WINDOW;
    guestMessage(1, { icon: 'thinking' });
    check('host disabling reactions stops both endpoints from sending', [h.react('thinking'), a.react('thinking'), received[0].at(-1)], [false, false, ['rage', 1]]);
  } finally { Date.now = realNow; }
}

// Exercise the linked screen's exit and reconnect paths without a browser.
{
  const source = readFileSync(new URL('../app/js/tiles-game.js', import.meta.url), 'utf8');
  const part = (a, b) => source.slice(source.indexOf(a), source.indexOf(b, source.indexOf(a)));
  for (const [label, action, log, effects] of [
    ['new host game', 'netLeave', [], ['#/games/tiles']],
    ['host game with moves', 'netLeave', [{}], ['#/games/tiles']],
    ['guest return to games', 'netBack', [], ['#/games/tiles']],
  ]) {
    let accept;
    const calls = [];
    const ctx = {
      S: { log }, game: { id: 'linked-game' },
      confirmLeaveLinkedGame: leave => { accept = leave; },
      stopLink: () => calls.push('stop'),
      deleteSave: id => calls.push(id === 'linked-game' ? 'delete' : id),
      replaceRoute: hash => calls.push(hash),
    };
    runInNewContext(`this.exits = { ${part('    netLeave()', '    netLetIn()')}${part('    netBack()', '    endGo()')} };`, ctx);
    ctx.exits[action]();
    check(label + ' waits for confirmation before leaving', calls, []);
    accept();
    check(label + ' keeps its exit behavior after confirmation', calls, effects);
  }
  for (const kind of ['bt', 'lan', 'near', 'web']) {
    let on = true, joins = 0, retries = 0, now = 100000;
    const ctx = { kind, linked: true, host: false, linkUp: true, linkNote: '', frozenLive: null,
      moveNotice: '', joining: false, localOpen: true, waitingMove: () => false, netOk: () => ctx.party.ready,
      ended: '', seenAt: 98000, retry: 0, webCodeOverride: '',
      S: { vote: {}, over: false, log: [], turn: 0 }, game: { turnMs: 120, link: { conn: 'old', hostAddress: 'host' } },
      turnClock: { running() {}, elapsed: () => 120 }, clockScope: undefined, clockReady: false, clockWaitAt: null,
      Date: { now: () => now }, app: { isConnected: true }, navigator: { onLine: true },
      document: { visibilityState: 'visible' }, paintAll() {}, t: key => key,
      gone: () => [1], isOut: () => false, remote: () => false, linkMe: 0,
      party: { ready: true, connected() { this.ready = false; }, disconnected() { this.ready = false; } },
      wire: { state: async () => ({ on }), join: async () => { joins++; } },
      setTimeout: () => ++retries, clearTimeout() {},
      thinkingDots: '', thinkingTime: () => '', iconOf: () => '' };
    runInNewContext(part('  const voteMs =', '  // The move as it stands:')
      + part('  function linkNotice()', '  function paintRack()')
      + part('  function guestLinkChanged()', '  async function startLink()')
      + part('  function up(', '  function stopLink()') + '\nthis.liveTime = runMs;', ctx);
    ctx.down();
    await ctx.checkConnection();
    now += 90000;
    check(kind + ': lost host freezes live vote clock', ctx.liveTime(), 2000);
    check(kind + ': healthy local network shows host disconnected', ctx.linkLine().includes('net.hostDisconnected'), true);
    await ctx.connect();
    check(kind + ': host loss retries automatically after a minute', [joins, ctx.ended, ctx.linkNote], [1, '', '']);
    on = false;
    await ctx.connect();
    check(kind + ': own network down uses transport message and waits', [joins, ctx.linkNote, retries > 1], [1, 'net.disconnected.' + kind, true]);
    check(kind + ': own disconnection takes priority over host message', ctx.linkLine().includes('net.disconnected.' + kind), true);
    on = true;
    if (kind === 'web') {
      ctx.navigator.onLine = false;
      await ctx.connect();
      check('web: navigator offline overrides available link', [joins, ctx.linkNote], [1, 'net.disconnected.web']);
      ctx.navigator.onLine = true;
    }
    await ctx.connect();
    check(kind + ': own network recovery resumes joining and clears message', [joins, ctx.linkNote], [2, '']);
    ctx.wire.join = async () => { throw new Error('retry'); };
    await ctx.connect();
    await Promise.resolve();
    check(kind + ': failed retry never reports unsupported', ctx.linkNote, '');
    if (kind === 'web') {
      ctx.wire.join = async () => { throw new Error('no game'); };
      await ctx.connect();
      check('web: a missing room offers to use a new code', ctx.ended, 'lost');
      ctx.webCodeOverride = '012345';
      let address;
      ctx.wire.join = async value => { address = value; };
      await ctx.connect();
      check('web: a saved game can retry with the newly shared code', address, '012345');
    }
    ctx.up();
    check(kind + ': a transport reconnect alone does not make the game ready', [ctx.linkUp, ctx.linkLine().includes('net.hostSyncing'), ctx.liveTime()], [true, true, 2000]);
    ctx.party.ready = true;
    ctx.guestLinkChanged();
    check(kind + ': a fresh host snapshot resumes the frozen vote clock', [ctx.frozenLive, ctx.liveTime()], [null, 2000]);
  }
}

// LAN resumes by room code after the old address (including the listening port) has changed.
{
  const { findLanHost } = await import('../app/js/net.js');
  const listeners = new Map(), address = '192.168.4.17:57192';
  let stopped = 0;
  const wire = {
    on: async (name, fn) => { listeners.set(name, fn); return { remove: () => listeners.delete(name) }; },
    search: async () => {
      listeners.get('found')({ name: 'Lexling ABCDEG', address: '192.168.4.15:49010' });
      listeners.get('found')({ name: 'Lexling ABCDEF', address });
      listeners.get('searchDone')();
    },
    stopSearch: async () => { stopped++; },
  };
  check('LAN discovery selects the current address of the saved room', await findLanHost(wire, 'ABCDEF'), address);
  check('LAN discovery releases its listeners after finding the room', [listeners.size, stopped], [0, 1]);
  check('LAN discovery can retry when only other rooms are advertised', await findLanHost(wire, 'KQ7M2P'), '');
  const controller = new AbortController();
  wire.search = async () => controller.abort();
  check('leaving the game cancels the pending LAN search', [await findLanHost(wire, 'ABCDEF', controller.signal), listeners.size], ['', 0]);
}

// The online adapter reuses a server ticket and an old screen cannot close its replacement.
{
  const realFetch = globalThis.fetch, originalSocket = globalThis.WebSocket;
  const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const storage = new Map(), calls = [], sockets = [];
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value),
  } });
  globalThis.window = { __lexlingRelay: 'https://relay.example' };
  const hostTicket = '1'.repeat(32), guestTicket = '2'.repeat(32);
  globalThis.fetch = async (url, { body }) => {
    const { pathname } = new URL(url);
    calls.push([pathname, JSON.parse(body)]);
    return { ok: true, json: async () => ({ code: '012345', name: 'Host', ticket: pathname.endsWith('/rooms') ? hostTicket : guestTicket }) };
  };
  globalThis.WebSocket = class {
    constructor(url) {
      this.sent = [];
      this.url = url;
      sockets.push(this);
      queueMicrotask(() => { this.readyState = 1; this.onopen(); });
    }
    send(text) {
      const data = JSON.parse(text);
      this.sent.push(data);
      if (data.type === 'auth') queueMicrotask(() => this.onmessage({ data: '{"type":"ready"}' }));
    }
    close() { this.readyState = 3; this.onclose(); }
  };
  try {
    const { webLink } = await import('../app/js/net-web.js');
    const web = webLink(), id = '012345';
    const old = await web.join({ address: id });
    await web.close({ id });
    await web.join({ address: id });
    await old.close();
    check('a stale QR join cannot close a new connection to the same room', (await web.state()).connected, true);
    check('rejoining presents the server-issued guest ticket', calls.at(-1)[1].ticket, guestTicket);
    check('the WebSocket URL contains only the room code', sockets.at(-1).url.href, 'wss://relay.example/v1/lexling/socket?code=012345');
    await web.send({ id, text: 'hello' });
    check('the authenticated socket sends the existing game message', sockets.at(-1).sent, [
      { type: 'auth', ticket: guestTicket }, { type: 'data', id, text: 'hello' },
    ]);
    await web.close({ id });
    const first = await web.host({ name: 'Host' });
    await web.stopHosting();
    const reopened = await web.host({ name: 'Host', room: id });
    check('reopening a save presents its private host ticket for the same room', [first, reopened, calls.at(-1)[1]], [
      { code: id }, { code: id }, { name: 'Host', code: id, ticket: hostTicket },
    ]);
    await web.stopHosting();
  } finally {
    globalThis.fetch = realFetch;
    globalThis.WebSocket = originalSocket;
    if (originalStorage) Object.defineProperty(globalThis, 'localStorage', originalStorage);
    else delete globalThis.localStorage;
    delete globalThis.window;
  }
}

console.log(fail ? `${fail} of ${pass + fail} session tests FAILED` : `all ${pass} session tests passed`);
process.exit(fail ? 1 : 0);
