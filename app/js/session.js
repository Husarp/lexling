// The host commits moves and relays them to the other phones. Each phone saves the round it received.
// A returning phone presents its saved history so the host can check for divergence and recover missing moves.
//
//   host → phone: lobby {board, lang, rules, players, host, you}, welcome {seat, seatKey, id, title, setup, log, here, paused},
//                 act {id, n, a}, here {here, paused}, names {names, appearances?}, reject {id, n}, refused, full, version {app, min}, started,
//                 badCode, saveConflict, differentGame, end {why}, draft {id, n, placing}, reaction {id, p, icon}, ping, pong
//   phone → host: hello {v, app, name, iconShape?, iconColor?, big, lobby, code, resume?}, move {id, n, a}, app {open}, draft {id, n, placing}, reaction {id, icon}, ping, pong, bye
import { boardPlayerLimit, STANDARD } from './tiles.js';
import { playerAppearance } from './player-icons.js';
import { VERSION } from './version.js';

// Raise PROTOCOL and MIN_VERSION together only when multiplayer messages or game rules change. Leave both alone for looks-only releases.
export const PROTOCOL = 2;
export const MIN_VERSION = '0.78.0';

const refusal = t => t === 'version' ? { t, app: VERSION, min: MIN_VERSION } : { t };

export function versionUpdate({ app, min }) {
  const valid = value => typeof value === 'string' && /^\d+\.\d+\.\d+$/.test(value);
  if (!valid(app) || !valid(min)) return null;
  const order = app.localeCompare(VERSION, 'en', { numeric: true });
  if (!order) return null;
  return { key: order > 0 ? 'net.updateThisPhone' : 'net.updateHostPhone', vars: { host: app, you: VERSION } };
}

export const QUIET = 15000;   // nothing heard for this long: the connection counts as gone
// a phone showing another app: Android may pause Lexling there, so its pings can stop - only a closed connection counts
export const QUIET_AWAY = 300000;
const MOVE_WAIT = 5000;      // the log or a fresh welcome must answer a submitted move
export const REACTION_WINDOW = 10000;
export const REACTION_ICONS = ['joy', 'wink', 'sunglasses', 'exploding-head', 'thinking', 'monocle',
  'pleading', 'rage', 'crying', 'yawning', 'clap', 'snail', 'heart', 'thumbs-up', 'partying',
  'sleeping', 'melting', 'shushing'];   // owner 2026-12-02: a sixth column, his three picks

function reactionLimit() {
  const received = new Map();
  return p => {
    const now = Date.now();
    const recent = (received.get(p) || []).filter(at => now - at < REACTION_WINDOW);
    if (recent.length >= 4) return false;
    recent.push(now);
    received.set(p, recent);
    return true;
  };
}

// a seat takes its first name for the whole game, even when another phone takes over (owner, 2026-11-14)
export const seatName = (current, offered) => current || String(offered ?? '').trim().slice(0, 16);

// Owner, 2026-12-02: equal nicknames need distinct labels in the same online game.
export function distinctSeatNames(names) {
  const reserved = new Set(names);
  const used = new Set();
  return names.map(name => {
    if (!name) return name;
    let label = name;
    if (used.has(label)) {
      let suffix = 2;
      do { label = name + ' ' + suffix++; } while (used.has(label) || reserved.has(label));
    }
    used.add(label);
    return label;
  });
}

export function nameJoinedSeat(names, seat, offered) {
  if (names[seat]) return names;
  const label = distinctSeatNames([...names, seatName('', offered)]).pop();
  return names.map((name, p) => p === seat ? label : name);
}



const parse = text => { try { return JSON.parse(text); } catch { return null; } };
const sameAction = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Player labels can change while the initial setup and the action history stay the same.
const roundSetup = ({ lang, board = 'classic', first, seed, words = 0, rules, players }) =>
  ({ lang, board, first, seed, words, rules: { ...STANDARD, ...rules }, players: players.map(p => p.cpu ?? null) });
function sameValue(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every(k => Object.hasOwn(b, k) && sameValue(a[k], b[k]));
}
function compareSaves(a, b) {
  const valid = save => Array.isArray(save.setup?.players) && save.setup.players.every(p => p && typeof p === 'object')
    && Array.isArray(save.log);
  if (a.id !== b.id || !valid(a) || !valid(b) || !sameValue(roundSetup(a.setup), roundSetup(b.setup))) return null;
  const length = Math.min(a.log.length, b.log.length);
  for (let i = 0; i < length; i++) if (!sameValue(a.log[i], b.log[i])) return null;
  return Math.sign(a.log.length - b.log.length);
}
const seatKey = () => Array.from(crypto.getRandomValues(new Uint32Array(4)), n => n.toString(16).padStart(8, '0')).join('');

// The waiting room has no game or fixed seats. A peer keeps its transport identity when the roster is reordered.
export function createLobbyHost({ code, snapshot, canJoin, starting = () => false, onJoin, onLeave, send, drop }) {
  const pending = new Map(), peers = new Map();
  const say = (id, m) => send(id, JSON.stringify(m));
  const update = () => {
    for (const [id, peer] of peers) say(id, { t: 'lobby', ...snapshot(peer.address) });
  };
  function disconnected(id) {
    pending.delete(id);
    const peer = peers.get(id);
    if (!peer) return;
    peers.delete(id);
    onLeave(peer);
    update();
  }
  function refuse(id, t) {
    pending.delete(id);
    say(id, refusal(t));
    drop(id);
  }
  return {
    update,
    connected(id, { name = '', address = '' }) {
      pending.set(id, { address: address || id, device: name, heard: Date.now() });
    },
    disconnected,
    message(id, text) {
      const m = parse(text), pendingPeer = pending.get(id), peer = peers.get(id);
      if (!m) return;
      if (peer) {
        peer.heard = Date.now();
        if (m.t === 'app') peer.bg = !m.open;
        if (m.t === 'hello') update();
        if (m.t === 'ping') say(id, { t: 'pong' });
        if (m.t === 'bye') { disconnected(id); drop(id); }
      } else if (pendingPeer && m.t === 'hello') {
        if (m.v !== PROTOCOL || m.lobby !== true || m.big !== true) return refuse(id, 'version');
        if (m.resume) return refuse(id, 'differentGame');
        const expected = code();
        if (expected && m.code !== expected) return refuse(id, 'badCode');
        if (starting()) return refuse(id, 'started');
        if (!canJoin() || Array.from(peers.values()).some(p => p.address === pendingPeer.address)) return refuse(id, 'full');
        pending.delete(id);
        pendingPeer.heard = Date.now();
        peers.set(id, pendingPeer);
        onJoin({ ...pendingPeer, name: seatName('', m.name), ...playerAppearance(m) });
        update();
      }
    },
    kick(address) {
      for (const [id, peer] of peers) {
        if (peer.address !== address) continue;
        disconnected(id);
        refuse(id, 'refused');
        break;
      }
    },
    connections: () => Array.from(peers, ([conn, peer]) => ({ conn, ...peer })),
    tick() {
      const now = Date.now();
      for (const [id, p] of pending) {
        if (now - p.heard > QUIET) { pending.delete(id); drop(id); }
      }
      for (const [id, p] of peers) {
        if (now - p.heard > (p.bg ? QUIET_AWAY : QUIET)) { disconnected(id); drop(id); }
        else say(id, { t: 'ping' });
      }
    },
    end: () => peers.forEach((_, id) => say(id, { t: 'end', why: 'left' })),
  };
}

export function seatOrder(players, random, rng = Math.random) {
  const order = players.slice();
  if (random) {
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
  }
  return order;
}

// The host. players: how many seats; me: the host's own seat. known: per seat, the phone that sat there last
// ({ address, device }) - that phone goes straight back to its seat. game(): what a joining phone gets
// ({ id, title, setup, log }). take(seat, n, action): a phone's move - the host plays it (true) or not (false).
// send(conn, text) / drop(conn): the connections. onChange({ seat, name, left }): a seat filled or emptied.
// onAsk(phone | null): a phone waits to be let in (one at a time), or nobody does any more. usable(seat): a seat a
// phone can take (not a player out of the game). extra(): more for every phone with who is here (who is away).
// onApp(seat, open): that phone shows Lexling again, or another app.
// onDraft(seat, activity): an optional turn status, with no tiles or positions (owner, 2026-11-26).
// reactionsOpen(): whether the round still accepts reactions. onReaction(icon, p): show one on this phone.
export function createHost({ players, me = 0, known = [], active = [], local = [], locked = false, game, restore, take, send, drop, onChange = () => {}, onAsk = () => {}, onConflict = () => {}, usable = () => true, extra = () => ({}), onApp = () => {}, onDraft = () => {}, reactionsOpen = () => true, onReaction = () => {} }) {
  const seats = Array.from({ length: players }, (_, i) => ({
    conn: null, heard: 0, address: known[i]?.address ?? null, device: known[i]?.device ?? '',
    key: known[i]?.key ?? (restore && active[i]?.conn ? seatKey() : undefined), ...active[i],
  }));
  const onHost = i => i === me || local.includes(i);
  const waiting = new Map();   // conn → { device, address, name, said } - connected, not seated yet
  let asking = null, sent = game().log.length, paused = false;
  const say = (conn, m) => send(conn, JSON.stringify(m));
  const others = () => seats.map((s, i) => i).filter(i => !onHost(i));
  const seatOf = conn => others().find(i => seats[i].conn === conn) ?? -1;
  const here = () => seats.map((s, i) => onHost(i) || !!s.conn);
  const everyone = (m, except = -1) => others().forEach(i => { if (i !== except && seats[i].conn) say(seats[i].conn, m); });
  const allowReaction = reactionLimit();
  function reaction(p, id, icon) {
    if (!reactionsOpen() || !REACTION_ICONS.includes(icon) || (p !== me && !allowReaction(p))) return false;
    // The guest that sent it already showed it locally. Take the seat from the connection.
    everyone({ t: 'reaction', id, p, icon }, p);
    onReaction(icon, p);
    return true;
  }
  const empty = () => others().filter(i => !seats[i].conn && usable(i));
  const free = () => empty()[0] ?? -1;
  const welcome = (conn, seat) => say(conn, { t: 'welcome', v: PROTOCOL, seat, ...game(), here: here(), paused, ...extra(), seatKey: seats[seat].key });
  const announce = () => everyone({ t: 'here', here: here(), paused, ...extra() });
  const heartbeat = t => ({ t, id: game().id, n: sent, paused });
  function restart() {
    sent = game().log.length;
    others().forEach(i => { if (seats[i].conn) welcome(seats[i].conn, i); });
  }
  function sit(conn, seat) {
    const w = waiting.get(conn);
    waiting.delete(conn);
    if (asking === conn) asking = null;
    const key = seats[seat].address === w.address || seats[seat].key === w.resume?.key ? seats[seat].key : null;
    const appearance = seats[seat].address ? {} : playerAppearance(w);
    seats[seat] = { conn, heard: Date.now(), address: w.address, device: w.device, bg: false,
      key: key ?? (restore ? seatKey() : undefined) };
    onChange({ seat, name: w.name, ...appearance });   // the welcome carries the player's details
    welcome(conn, seat);
    announce();
  }
  function turnAway(conn, t) {
    waiting.delete(conn);
    if (asking === conn) asking = null;
    say(conn, refusal(t));
    drop(conn);
  }
  function resume(conn, saved, seat, seated = false) {
    const current = game();
    const refuse = t => { if (seated) gone(conn); turnAway(conn, t); };
    if (saved.id !== current.id) return refuse('differentGame');
    const order = compareSaves(saved, current);
    if (order === null || (order > 0 && !restore(saved.log, seat))) {
      onConflict(seat);
      return refuse('saveConflict');
    }
    if (order > 0) restart();
    if (!seated) sit(conn, seat);
    else if (order <= 0) welcome(conn, seat);
  }
  // the phones that said hello: back to their own seat, turned away when every seat is taken, else asked about -
  // one at a time
  function review() {
    for (const [conn, w] of [...waiting]) {
      if (!w.said || conn === asking) continue;
      // (a player out of the game too: their phone may come back to watch)
      const own = others().find(i => !seats[i].conn && (!w.resume || w.resume.seat === i) &&
        (w.resume?.key && seats[i].key ? w.resume.key === seats[i].key : seats[i].address === w.address)) ?? -1;
      if (own >= 0 && w.resume && restore) resume(conn, w.resume, own);
      else if (own >= 0) sit(conn, own);
      else if (w.resume) turnAway(conn, w.resume.id === game().id ? 'refused' : 'differentGame');
      else if (locked) turnAway(conn, 'started');
      else if (free() < 0) turnAway(conn, 'full');
    }
    if (asking && waiting.has(asking)) return;
    if (free() < 0) for (const [conn, w] of [...waiting]) if (w.said) turnAway(conn, 'full');
    asking = [...waiting].find(([, w]) => w.said)?.[0] ?? null;
    onAsk(asking === null ? null : { conn: asking, ...waiting.get(asking), seat: free(), seats: empty() });
  }
  function gone(conn) {
    const i = seatOf(conn), was = waiting.delete(conn);
    if (asking === conn) asking = null;
    if (i >= 0) {
      seats[i].conn = null;
      onChange({ seat: i, left: true });
      announce();
    }
    if (was || i >= 0) review();
  }
  return {
    here,
    announce,
    missing: empty,
    // who sat where last - saved with the game, so they go straight back to their seats next time
    known: () => seats.map((s, i) => onHost(i) ? null : { address: s.address, device: s.device, ...(s.key ? { key: s.key } : {}) }),
    connected(conn, { name = '', address = '' } = {}) { waiting.set(conn, { device: name, address: address || conn, name: '', said: false }); },
    message(conn, text) {
      const m = parse(text);
      if (!m) return;
      const i = seatOf(conn);
      if (i >= 0) seats[i].heard = Date.now();
      if (m.t === 'hello') {
        // Keep protocol 2 compatible for the smaller boards. Older guests have no Big capability.
        if (m.v !== PROTOCOL || (locked && m.lobby !== true) || (m.big !== true && (game().setup?.board === 'big' || players > boardPlayerLimit('classic'))))
          return turnAway(conn, 'version');
        if (i >= 0) return m.resume && restore ? resume(conn, m.resume, i, true) : welcome(conn, i);
        const w = waiting.get(conn);
        if (!w) return;
        w.name = String(m.name ?? '').trim().slice(0, 16);
        w.iconShape = m.iconShape;
        w.iconColor = m.iconColor;
        w.resume = m.resume;
        w.said = true;
        review();
      } else if (i < 0) return;
      else if (m.t === 'move') {
        const { id } = game();
        if (paused || (m.id !== undefined && m.id !== id)) return welcome(conn, i);
        if (m.id !== undefined && m.a && m.a.type !== 'vote' && m.n !== sent) return welcome(conn, i);
        if (!m.a || !take(i, m.n, m.a)) say(conn, { t: 'reject', id, n: m.n });
      }
      else if (m.t === 'ping') say(conn, heartbeat('pong'));
      else if (m.t === 'app') { seats[i].bg = !m.open; onApp(i, !!m.open); }
      else if (m.t === 'draft' && typeof m.placing === 'boolean') onDraft(i, { id: m.id, n: m.n, placing: m.placing });
      else if (m.t === 'reaction' && m.id === game().id) reaction(i, m.id, m.icon);
      else if (m.t === 'bye') { gone(conn); drop(conn); }
    },
    disconnected: gone,
    // let it in - into the seat the host picked, or the first free one
    letIn(conn, seat = free()) {
      if (!waiting.get(conn)?.said || !empty().includes(seat)) return;
      sit(conn, seat);
      review();
    },
    refuse(conn) {
      if (waiting.has(conn)) turnAway(conn, 'refused');
      review();
    },
    // the host's game moved on (its own move, or one it took from a phone): everyone gets it
    flush(log, latest = {}) {
      const { id } = game();
      for (let n = sent; n < log.length; n++) everyone({ t: 'act', id, n, a: log[n], ...(n === log.length - 1 ? latest : {}) });
      sent = log.length;
    },
    // A fresh round uses the same welcome as reconnecting: old apps already understand it.
    restart,
    app(open) {
      if (paused === !open) return;
      paused = !open;
      if (paused) announce();
      else {
        // Both ends may have missed heartbeats while Android suspended the WebView.
        for (const s of seats) s.heard = Date.now();
        restart();
      }
    },
    names: (names, appearances) => everyone({ t: 'names', names, appearances }),
    draft: ({ id, n, placing }) => everyone({ t: 'draft', id, n, placing }),
    react: icon => seats.some(s => s.conn) && reaction(me, game().id, icon),
    end: why => everyone({ t: 'end', why }),
    // every few seconds: a ping keeps the line alive; a phone quiet for too long is let go
    tick() {
      if (paused) return;
      const now = Date.now();
      for (const i of others()) {
        const s = seats[i];
        if (!s.conn) continue;
        if (now - s.heard > (s.bg ? QUIET_AWAY : QUIET)) { const conn = s.conn; gone(conn); drop(conn); } else say(s.conn, heartbeat('ping'));
      }
    },
  };
}

// A phone in someone else's game. Only the host's log commits an action. Keep one move across pauses and reconnects.
export function createGuest({ name, iconShape, iconColor, code, saved = () => null, send, on = {} }) {
  let up = false, heard = 0, syncAt = null, paused = false, pending = null, resuming = null;
  let round = null, seat = -1, players = 0, host = 0, log = [];
  const allowReaction = reactionLimit();
  const say = m => { if (up) send(JSON.stringify(m)); };
  const ready = () => up && syncAt === null && round !== null && !paused;
  const sync = () => {
    if (!up || syncAt !== null) return;
    syncAt = Date.now();
    say({ t: 'hello', v: PROTOCOL, app: VERSION, name, ...playerAppearance({ iconShape, iconColor }), big: true, lobby: true,
      code, ...(resuming ? { resume: resuming } : {}) });
    if (on.sync) on.sync();
  };
  function sendMove() {
    if (!ready() || !pending) return;
    pending.sentAt = Date.now();
    say({ t: 'move', id: pending.id, n: pending.n, a: pending.a });
  }
  function resolveMove(reason) {
    const { a } = pending;
    pending = null;
    if (reason && on.moveRejected) on.moveRejected(reason, a);
  }
  return {
    get up() { return up; },
    get ready() { return ready(); },
    get seated() { return round !== null; },
    get paused() { return paused; },
    get pending() { return !!pending; },
    connected() { up = true; heard = Date.now(); syncAt = null; resuming = saved(); sync(); },
    disconnected() { up = false; syncAt = null; },
    message(text) {
      const m = parse(text);
      if (!m || !up) return;
      heard = Date.now();
      if (m.t === 'lobby') {
        if (resuming) { up = false; on.differentGame?.(); return; }
        if (round !== null) return;
        syncAt = null;
        if (on.lobby) on.lobby(m);
        return;
      }
      if (m.t === 'welcome') {
        // A game id ends up in saves, routes and markup: accept only plain ids from a host.
        if (typeof m.id !== 'string' || !/^[A-Za-z0-9_-]{1,40}$/.test(m.id)) { up = false; on.differentGame?.(); return; }
        const copy = resuming ?? saved();
        if (copy && (resuming || copy.id === m.id)) {
          const order = compareSaves(copy, m);
          const problem = copy.id !== m.id ? 'differentGame'
            : order === null || order > 0 || copy.seat !== m.seat ? 'saveConflict' : '';
          if (problem) { up = false; on[problem]?.(); return; }
        }
        resuming = null;
        if (pending) {
          const { id, n, a } = pending;
          const sameBase = id === m.id && seat === m.seat && n <= m.log.length
            && log.slice(0, n).every((entry, i) => sameAction(entry, m.log[i]));
          if (!sameBase) resolveMove('changed');
          else if (n < m.log.length) resolveMove(sameAction(m.log[n], a) ? '' : 'changed');
        }
        round = m.id; seat = m.seat; host = m.host === undefined ? 0 : m.host;
        players = Array.isArray(m.here) ? m.here.length : 0;
        log = m.log.slice();
        paused = m.paused === true || !!(m.away && m.away[host]);
        syncAt = null;
        if (on.welcome) on.welcome(m);
        sendMove();
        return;
      }
      if (m.t === 'act') {
        if (syncAt !== null || round === null) return;
        if ((m.id !== undefined && m.id !== round) || m.n > log.length) return sync();
        if (m.n < log.length) {
          if (!sameAction(log[m.n], m.a)) sync();
          return;
        }
        if (m.n !== log.length) return sync();
        if (pending) resolveMove(sameAction(pending.a, m.a) ? '' : 'changed');
        log.push(m.a);
        if (on.act && on.act(m) === false) sync();
        return;
      }
      if (m.t === 'reject') {
        if (pending && m.n === pending.n && (m.id === undefined || m.id === pending.id)) {
          resolveMove('rejected');
          sync();
        }
        return;
      }
      if (m.t === 'ping' || m.t === 'pong' || m.t === 'here') {
        const wasPaused = paused;
        if (typeof m.paused === 'boolean') paused = m.paused;
        else if (m.t === 'here' && m.away) paused = !!m.away[host];
        if (m.t === 'ping') say({ t: 'pong' });
        if (!paused && (wasPaused || (round !== null && m.n !== undefined && (m.id !== round || m.n !== log.length)))) sync();
        if (wasPaused !== paused && on.sync) on.sync();
        if (m.t !== 'here') return;
      }
      if (m.t === 'reaction') {
        const { p, id, icon } = m;
        if (up && round != null && id === round && Number.isInteger(p) && p >= 0 && p < players && p !== seat
          && REACTION_ICONS.includes(icon) && allowReaction(p)) {
          on.reaction?.(icon, p);
        }
        return;
      }
      on[m.t]?.(m);
    },
    move(n, a) {
      if (round === null || pending || n !== log.length) return false;
      pending = { id: round, n, a, sentAt: null };
      sendMove();
      return true;
    },
    // Concurrent votes are tied to the proposal and may arrive after another vote advances the log.
    propose: (n, a) => { if (ready()) say({ t: 'move', id: round, n, a }); },
    resync: sync,
    // this phone shows Lexling again, or another app
    app: open => say({ t: 'app', open }),
    draft: ({ id, n, placing }) => { if (ready()) say({ t: 'draft', id, n, placing }); },
    react(icon) {
      if (!ready() || !Number.isInteger(seat) || seat < 0 || seat >= players || !REACTION_ICONS.includes(icon)) return false;
      say({ t: 'reaction', id: round, icon });
      on.reaction?.(icon, seat);
      return true;
    },
    tick() {
      if (!up) return false;
      const now = Date.now();
      if (now - heard > (paused ? QUIET_AWAY : QUIET) || (syncAt !== null && now - syncAt > QUIET)) return true;
      if (ready() && pending && now - pending.sentAt >= MOVE_WAIT) sync();
      say({ t: 'ping' });
      return false;
    },
    leave() { say({ t: 'bye' }); up = false; },
  };
}
