// The host commits moves and relays them to the other phones. Each phone saves the round it received.
// A returning phone and the host prove they share the saved seat key using HMAC-SHA256 and fresh 128-bit nonces.
// After verifying the host, the phone presents its saved history for reconciliation. The welcome rotates the key.
// Legacy guests can still send resume {id, seat, key, setup, log}; new guests require a challenge.
//
//   host → phone: lobby {board, lang, rules, players, host, you}, welcome {seat, seatKey, id, title, setup, log, here, paused},
//                 act {id, n, a}, here {here, paused}, names {names, appearances?}, reject {id, n}, refused, full, version {app, min}, started,
//                 badCode, saveConflict, differentGame, end {why}, draft {id, n, placing}, reaction {id, p, icon}, ping, pong,
//                 resumeChallenge {hNonce, proof, previousProof?}; resume refusals carry resumeProof: true and the resume welcome echoes resumeNonce
//   phone → host: hello {v, app, name, iconShape?, iconColor?, big, lobby, code, resumeProof?, resume?: {id, seat, n}},
//                 resumeProof {proof, setup, log}, move {id, n, a}, app {open}, draft {id, n, placing}, reaction {id, icon},
//                 clockReady {id, n, ms}, ping, pong, bye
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
const RESUME_WAIT = QUIET;
const LOBBY_ASK_WAIT = 120000;
// a phone showing another app: Android may pause Lexling there, so its pings can stop - only a closed connection counts
export const QUIET_AWAY = 300000;
const MOVE_WAIT = 5000;      // the log or a fresh welcome must answer a submitted move
export const REACTION_WINDOW = 5000;
export const REACTION_ICONS = ['joy', 'wink', 'sunglasses', 'exploding-head', 'thinking', 'monocle',
  'pleading', 'rage', 'crying', 'yawning', 'clap', 'snail', 'heart', 'thumbs-up', 'partying',
  'sleeping', 'melting', 'shushing'];   // owner 2026-12-02: a sixth column, his three picks

function reactionLimit() {
  const last = new Map();
  return p => {
    const now = Date.now();
    if (now - (last.get(p) ?? -Infinity) < REACTION_WINDOW) return false;
    last.set(p, now);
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
const hex = bytes => Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
const randomToken = () => hex(crypto.getRandomValues(new Uint8Array(16)));
const isToken = value => typeof value === 'string' && /^[a-f0-9]{32}$/.test(value);
const resumeRefusal = t => ({ ...refusal(t), resumeProof: true });
const resumeData = fields => new TextEncoder().encode(fields.join('|'));
const importSeatKey = key => crypto.subtle.importKey('raw', new TextEncoder().encode(key),
  { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
const signResume = async (key, ...fields) => hex(new Uint8Array(await crypto.subtle.sign('HMAC', key, resumeData(fields))));
function verifyResume(key, proof, ...fields) {
  if (typeof proof !== 'string' || !/^[a-f0-9]{64}$/.test(proof)) return false;
  const signature = Uint8Array.from(proof.match(/../g), byte => parseInt(byte, 16));
  // WebCrypto performs the constant-time HMAC comparison.
  return crypto.subtle.verify('HMAC', key, signature, resumeData(fields));
}

// The waiting room has no game or fixed seats. A peer keeps its transport identity when the roster is reordered.
export function createLobbyHost({ code, snapshot, canJoin, starting = () => false, onJoin, onLeave, onAsk, onPresence, send, drop }) {
  const pending = new Map(), peers = new Map(), reconnecting = new Map();
  const say = (id, m) => send(id, JSON.stringify(m));
  const update = () => {
    for (const [id, peer] of peers) say(id, { t: 'lobby', ...snapshot(peer.address) });
  };
  function review() {
    if (!onAsk) return;
    const request = [...pending].find(([, peer]) => peer.name !== undefined);
    onAsk(request ? { id: request[0], name: request[1].name } : null);
  }
  function disconnected(id, reason = 'disconnected') {
    pending.delete(id);
    const peer = peers.get(id);
    if (peer) {
      peers.delete(id);
      if (reason === 'disconnected') {
        reconnecting.set(peer.address, Date.now());
        if (reconnecting.size > 16) reconnecting.delete(reconnecting.keys().next().value);
      } else reconnecting.delete(peer.address);
      onLeave(peer, reason);
      update();
    }
    review();
  }
  function refuse(id, t, resuming = false) {
    pending.delete(id);
    say(id, resuming ? resumeRefusal(t) : refusal(t));
    drop(id);
    review();
  }
  function admit(id) {
    const peer = pending.get(id);
    if (peer?.name === undefined) return;
    if (starting()) return refuse(id, 'started');
    if (!canJoin() || [...peers.values()].some(p => p.address === peer.address)) return refuse(id, 'full');
    pending.delete(id);
    peer.heard = Date.now();
    peers.set(id, peer);
    onJoin(peer, { rejoined: reconnecting.delete(peer.address) });
    review();
    update();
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
        if (m.t === 'app' && typeof m.open === 'boolean' && Boolean(peer.bg) !== !m.open) {
          peer.bg = !m.open;
          onPresence?.(peer);
          update();
        }
        if (m.t === 'hello') {
          peer.turnClock = m.turnClock === true;
          update();
        }
        if (m.t === 'ping') say(id, { t: 'pong' });
        if (m.t === 'bye') { disconnected(id, 'left'); drop(id); }
      } else if (pendingPeer && m.t === 'app' && typeof m.open === 'boolean') {
        pendingPeer.bg = !m.open;
      } else if (pendingPeer && m.t === 'bye') {
        disconnected(id, 'left');
        drop(id);
      } else if (pendingPeer && m.t === 'hello') {
        if (m.v !== PROTOCOL || m.lobby !== true || m.big !== true) return refuse(id, 'version');
        if (m.resume) return refuse(id, 'differentGame', m.resumeProof === true);
        const expected = code();
        if (expected && m.code !== expected) return refuse(id, 'badCode');
        if (starting()) return refuse(id, 'started');
        if (!canJoin() || Array.from(peers.values()).some(p => p.address === pendingPeer.address)) return refuse(id, 'full');
        pendingPeer.heard = Date.now();
        pendingPeer.turnClock = m.turnClock === true;
        Object.assign(pendingPeer, { name: seatName('', m.name), ...playerAppearance(m) });
        const lost = reconnecting.get(pendingPeer.address);
        if (onAsk && (lost === undefined || Date.now() - lost > QUIET_AWAY)) {
          reconnecting.delete(pendingPeer.address);
          review();
        } else admit(id);
      }
    },
    admit,
    decline(id) { if (pending.has(id)) refuse(id, 'refused'); },
    kick(address) {
      for (const [id, peer] of peers) {
        if (peer.address !== address) continue;
        disconnected(id, 'removed');
        refuse(id, 'refused');
        break;
      }
    },
    connections: () => Array.from(peers, ([conn, peer]) => ({ conn, ...peer })),
    tick() {
      const now = Date.now();
      for (const [id, p] of pending) {
        if (now - p.heard > (onAsk && p.name !== undefined ? LOBBY_ASK_WAIT : QUIET)) {
          pending.delete(id);
          drop(id);
          review();
        }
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
export function createHost({ players, me = 0, known = [], active = [], local = [], locked = false, game, restore, take, send, drop, onChange = () => {}, onAsk = () => {}, onConflict = () => {}, usable = () => true, extra = () => ({}), onApp = () => {}, onDraft = () => {}, onClockReady = () => {}, reactionsOpen = () => true, onReaction = () => {} }) {
  const seats = Array.from({ length: players }, (_, i) => ({
    conn: null, heard: 0, address: known[i]?.address ?? null, device: known[i]?.device ?? '',
    key: known[i]?.key ?? (restore && active[i]?.conn ? randomToken() : undefined),
    previousKey: known[i]?.previousKey, ...active[i],
  }));
  const onHost = i => i === me || local.includes(i);
  const waiting = new Map();   // conn → { device, address, name, said } - connected, not seated yet
  const challenges = new Map();
  const usedNonces = new Set();   // the host nonce also changes across host restarts
  let asking = null, sent = game().log.length, paused = false;
  const say = (conn, m) => send(conn, JSON.stringify(m));
  const others = () => seats.map((s, i) => i).filter(i => !onHost(i));
  const seatOf = conn => others().find(i => seats[i].conn === conn) ?? -1;
  const here = () => seats.map((s, i) => onHost(i) || !!s.conn);
  const everyone = (m, except = -1) => others().forEach(i => {
    const { conn } = seats[i];
    if (i !== except && conn && !challenges.has(conn)) say(conn, m);
  });
  const allowReaction = reactionLimit();
  function reaction(p, id, icon) {
    if (!reactionsOpen() || !REACTION_ICONS.includes(icon) || !allowReaction(p)) return false;
    // The guest that sent it already showed it locally. Take the seat from the connection.
    everyone({ t: 'reaction', id, p, icon }, p);
    onReaction(icon, p);
    return true;
  }
  const empty = () => others().filter(i => !seats[i].conn && usable(i));
  const free = () => empty()[0] ?? -1;
  const welcome = (conn, seat, resumeNonce) => say(conn, { t: 'welcome', v: PROTOCOL, seat, ...game(), here: here(), paused, ...extra(),
    seatKey: seats[seat].key, resumeProof: true, resumeNonce });
  const announce = () => everyone({ t: 'here', here: here(), paused, ...extra() });
  const heartbeat = t => {
    const { turnAnimation } = extra();
    return { t, id: game().id, n: sent, paused, ...(turnAnimation ? { turnAnimation } : {}) };
  };
  function restart(except = -1) {
    sent = game().log.length;
    others().forEach(i => {
      const { conn } = seats[i];
      if (i !== except && conn && !challenges.has(conn)) welcome(conn, i);
    });
  }
  function sit(conn, seat, keys, nonce) {
    const w = waiting.get(conn);
    waiting.delete(conn);
    if (asking === conn) asking = null;
    const { address, key, previousKey } = seats[seat];
    const appearance = address ? {} : playerAppearance(w);
    keys ??= address === w.address && key ? { key, previousKey } : { key: restore ? randomToken() : undefined };
    seats[seat] = { conn, heard: Date.now(), address: w.address, device: w.device, bg: false, turnClock: w.turnClock, ...keys };
    onChange({ seat, name: w.name, ...appearance });   // the welcome carries the player's details
    welcome(conn, seat, nonce);
    announce();
  }
  function turnAway(conn, t, secure = false) {
    challenges.delete(conn);
    waiting.delete(conn);
    if (asking === conn) asking = null;
    say(conn, secure ? resumeRefusal(t) : refusal(t));
    drop(conn);
  }
  function refuseResume(conn, t, secure) {
    if (seatOf(conn) >= 0) gone(conn);
    turnAway(conn, t, secure);
  }
  function resume(conn, saved, seat, { nonce, provedKey } = {}) {
    const current = game();
    const refuse = t => refuseResume(conn, t, nonce !== undefined);
    if (saved.id !== current.id) return refuse('differentGame');
    const order = compareSaves(saved, current);
    if (order === null || (order > 0 && !restore(saved.log, seat))) {
      onConflict(seat);
      return refuse('saveConflict');
    }
    const s = seats[seat];
    // Keep the key this guest proved it has in case it misses the next welcome too.
    const keys = { key: randomToken(), previousKey: provedKey ?? s.previousKey };
    const seated = seatOf(conn) === seat;
    if (seated) {
      Object.assign(s, keys);
      onChange({ seat });
    }
    if (order > 0) restart(seat);
    if (seated) welcome(conn, seat, nonce);
    else sit(conn, seat, keys, nonce);
  }
  function challengeCurrent(conn, challenge) {
    if (challenges.get(conn) !== challenge) return false;
    const { expiry, id, seat, key, previousKey } = challenge;
    if (Date.now() >= expiry || id !== game().id || seats[seat].key !== key || seats[seat].previousKey !== previousKey ||
      (seats[seat].conn && seats[seat].conn !== conn)) {
      refuseResume(conn, 'refused', true);
      return false;
    }
    return true;
  }
  async function beginResume(conn, { id, seat, n }) {
    if (id !== game().id) return refuseResume(conn, 'differentGame', true);
    const s = Number.isInteger(seat) && !onHost(seat) ? seats[seat] : null;
    const currentSeat = seatOf(conn);
    if (!restore || !s?.key || (s.conn && s.conn !== conn) || (currentSeat >= 0 && currentSeat !== seat) ||
      !isToken(n) || usedNonces.has(n)) return refuseResume(conn, 'refused', true);
    usedNonces.add(n);
    const hNonce = randomToken();
    const challenge = { id, seat, n, hNonce, key: s.key, previousKey: s.previousKey, expiry: Date.now() + RESUME_WAIT };
    challenges.set(conn, challenge);
    let proof, previousProof;
    try {
      const fields = ['host', id, seat, n, hNonce];
      challenge.hmac = await importSeatKey(challenge.key);
      proof = await signResume(challenge.hmac, ...fields);
      if (challenge.previousKey) {
        challenge.previousHmac = await importSeatKey(challenge.previousKey);
        previousProof = await signResume(challenge.previousHmac, ...fields);
      }
    } catch {
      if (challenges.get(conn) === challenge) refuseResume(conn, 'refused', true);
      return;
    }
    if (challengeCurrent(conn, challenge)) say(conn, { t: 'resumeChallenge', hNonce, proof, previousProof });
  }
  async function finishResume(conn, challenge, { proof, setup, log }) {
    if (!challenge.hmac || challenge.used || !challengeCurrent(conn, challenge)) return;
    challenge.used = true;
    const { id, seat, n, hNonce } = challenge;
    let provedKey;
    try {
      const fields = ['guest', id, seat, hNonce, n];
      if (await verifyResume(challenge.hmac, proof, ...fields)) provedKey = challenge.key;
      else if (challenge.previousHmac && await verifyResume(challenge.previousHmac, proof, ...fields)) provedKey = challenge.previousKey;
    } catch { /* fail closed */ }
    if (!challengeCurrent(conn, challenge)) return;
    if (!provedKey) return refuseResume(conn, 'refused', true);
    challenges.delete(conn);
    resume(conn, { id, setup, log }, seat, { nonce: n, provedKey });
    review();
  }
  // the phones that said hello: back to their own seat, turned away when every seat is taken, else asked about -
  // one at a time
  function review() {
    for (const [conn, w] of [...waiting]) {
      if (!w.said || conn === asking) continue;
      // (a player out of the game too: their phone may come back to watch)
      const own = others().find(i => !seats[i].conn && (!w.resume || w.resume.seat === i) &&
        (w.resume && seats[i].key ? w.resume.key === seats[i].key : seats[i].address === w.address)) ?? -1;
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
    challenges.delete(conn);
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
    clockAware: seat => seats[seat]?.turnClock === true,
    announce,
    missing: empty,
    // who sat where last - saved with the game, so they go straight back to their seats next time
    known: () => seats.map((s, i) => onHost(i) ? null : { address: s.address, device: s.device,
      ...(s.key ? { key: s.key } : {}), ...(s.previousKey ? { previousKey: s.previousKey } : {}) }),
    connected(conn, { name = '', address = '' } = {}) { waiting.set(conn, { device: name, address: address || conn, name: '', said: false }); },
    message(conn, text) {
      const m = parse(text);
      if (!m) return;
      const i = seatOf(conn);
      if (i >= 0) seats[i].heard = Date.now();
      const challenge = challenges.get(conn);
      if (challenge) {
        if (m.t === 'resumeProof') return finishResume(conn, challenge, m);
        if (m.t === 'bye') { gone(conn); drop(conn); }
        return;
      }
      if (m.t === 'hello') {
        const secure = m.resumeProof === true && !!m.resume;
        // Keep protocol 2 compatible for the smaller boards. Older guests have no Big capability.
        if (m.v !== PROTOCOL || (locked && m.lobby !== true) || (m.big !== true && (game().setup?.board === 'big' || players > boardPlayerLimit('classic'))))
          return turnAway(conn, 'version', secure);
        if (i >= 0) {
          seats[i].turnClock = m.turnClock === true;
          if (secure) return beginResume(conn, m.resume);
          return m.resume && restore ? resume(conn, m.resume, i) : welcome(conn, i);
        }
        const w = waiting.get(conn);
        if (!w) return;
        w.name = String(m.name ?? '').trim().slice(0, 16);
        w.iconShape = m.iconShape;
        w.iconColor = m.iconColor;
        w.turnClock = m.turnClock === true;
        if (secure) {
          w.said = false;
          if (asking === conn) { asking = null; review(); }
          return beginResume(conn, m.resume);
        }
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
      else if (m.t === 'clockReady' && !paused && m.id === game().id && m.n === sent
        && Number.isFinite(m.ms) && m.ms >= 0 && m.ms <= 3600000) onClockReady(i, m.ms);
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
    end(why) {
      everyone({ t: 'end', why });
      challenges.clear();
    },
    // every few seconds: a ping keeps the line alive; a phone quiet for too long is let go
    tick() {
      const now = Date.now();
      for (const [conn, challenge] of challenges) {
        if (now >= challenge.expiry) refuseResume(conn, 'refused', true);
      }
      if (paused) return;
      for (const i of others()) {
        const s = seats[i];
        if (!s.conn || challenges.has(s.conn)) continue;
        if (now - s.heard > (s.bg ? QUIET_AWAY : QUIET)) { const conn = s.conn; gone(conn); drop(conn); } else say(s.conn, heartbeat('ping'));
      }
    },
  };
}

// A phone in someone else's game. Only the host's log commits an action. Keep one move across pauses and reconnects.
export function createGuest({ name, iconShape, iconColor, code, saved = () => null, send, on = {} }) {
  let up = false, heard = 0, syncAt = null, paused = false, pending = null, resuming = null;
  let round = null, seat = -1, players = 0, host = 0, log = [];
  let reactions = true;
  const allowReaction = reactionLimit();
  const say = m => { if (up) send(JSON.stringify(m)); };
  const ready = () => up && syncAt === null && round !== null && !paused;
  const sync = () => {
    if (!up || syncAt !== null) return;
    syncAt = Date.now();
    const resume = resuming && { id: resuming.copy.id, seat: resuming.copy.seat, n: resuming.n };
    say({ t: 'hello', v: PROTOCOL, app: VERSION, name, ...playerAppearance({ iconShape, iconColor }), big: true, lobby: true, turnClock: true,
      code, resumeProof: true, ...(resume ? { resume } : {}) });
    if (on.sync) on.sync();
  };
  function resumeFailed(problem, message) {
    up = false;
    syncAt = null;
    resuming = null;
    on[problem]?.(message);
  }
  async function answerChallenge(attempt, { hNonce, proof, previousProof }) {
    if (attempt.challenged) return;
    attempt.challenged = true;
    const { copy: { id, seat, key, setup, log }, n } = attempt;
    if (!isToken(hNonce) || !key) return resumeFailed('wrongHost');
    const current = () => up && resuming === attempt && Date.now() - syncAt < RESUME_WAIT;
    let response;
    try {
      const hmac = await importSeatKey(key);
      const fields = ['host', id, seat, n, hNonce];
      const valid = await verifyResume(hmac, proof, ...fields) || await verifyResume(hmac, previousProof, ...fields);
      if (!current()) return;
      if (valid) response = await signResume(hmac, 'guest', id, seat, hNonce, n);
    } catch { /* fail closed */ }
    if (!current()) return;
    if (!response) return resumeFailed('wrongHost');
    attempt.sent = true;
    say({ t: 'resumeProof', proof: response, setup, log });
  }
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
    connected({ resume = true } = {}) {
      up = true;
      heard = Date.now();
      syncAt = null;
      const copy = resume ? saved() : null;
      resuming = copy ? { copy, n: randomToken() } : null;
      sync();
    },
    disconnected() { up = false; syncAt = null; resuming = null; },
    message(text) {
      const m = parse(text);
      if (!m || !up) return;
      heard = Date.now();
      if (resuming) {
        if (heard - syncAt >= RESUME_WAIT) return;
        if (m.t === 'resumeChallenge') return answerChallenge(resuming, m);
        if (m.t === 'welcome' && resuming.sent && m.resumeNonce === resuming.n) {
          if (!isToken(m.seatKey) || m.seatKey === resuming.copy.key) return resumeFailed('wrongHost');
        } else {
          if (m.resumeProof === true) {
            if (m.t === 'refused') return resumeFailed(resuming.sent ? 'refused' : 'wrongHost', m);
            if (m.t === 'differentGame' || m.t === 'version' || (m.t === 'saveConflict' && resuming.sent))
              return resumeFailed(m.t, m);
          } else if (['welcome', 'lobby', 'refused', 'full', 'started', 'differentGame', 'saveConflict', 'version'].includes(m.t)) {
            return resumeFailed(m.t === 'version' && versionUpdate(m)?.key === 'net.updateThisPhone' ? 'version' : 'updateHost', m);
          }
          return;
        }
      }
      if (m.t === 'lobby') {
        if (round !== null) return;
        syncAt = null;
        if (on.lobby) on.lobby(m);
        return;
      }
      if (m.t === 'welcome') {
        // A game id ends up in saves, routes and markup: accept only plain ids from a host.
        if (typeof m.id !== 'string' || !/^[A-Za-z0-9_-]{1,40}$/.test(m.id)) return resumeFailed('differentGame');
        const copy = resuming?.copy ?? saved();
        if (copy && (resuming || copy.id === m.id)) {
          const order = compareSaves(copy, m);
          const problem = copy.id !== m.id ? 'differentGame'
            : order === null || order > 0 || copy.seat !== m.seat ? 'saveConflict' : '';
          if (problem) return resumeFailed(problem);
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
        reactions = m.reactions !== false;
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
        if (m.t === 'here' && typeof m.reactions === 'boolean') reactions = m.reactions;
        if (typeof m.paused === 'boolean') paused = m.paused;
        else if (m.t === 'here' && m.away) paused = !!m.away[host];
        if (m.t === 'ping') say({ t: 'pong' });
        if (!paused && (wasPaused || (round !== null && m.n !== undefined && (m.id !== round || m.n !== log.length)))) sync();
        if (wasPaused !== paused && on.sync) on.sync();
        if (m.t !== 'here') {
          if (ready() && m.turnAnimation) on.turnAnimation?.(m);
          return;
        }
      }
      if (m.t === 'reaction') {
        const { p, id, icon } = m;
        if (reactions && up && round != null && id === round && Number.isInteger(p) && p >= 0 && p < players && p !== seat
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
    app: open => { if (!resuming) say({ t: 'app', open }); },
    draft: ({ id, n, placing }) => { if (ready()) say({ t: 'draft', id, n, placing }); },
    clockReady: ms => { if (ready()) say({ t: 'clockReady', id: round, n: log.length, ms }); },
    react(icon) {
      if (!reactions || !ready() || !Number.isInteger(seat) || seat < 0 || seat >= players
        || !REACTION_ICONS.includes(icon) || !allowReaction(seat)) return false;
      say({ t: 'reaction', id: round, icon });
      on.reaction?.(icon, seat);
      return true;
    },
    tick() {
      if (!up) return false;
      const now = Date.now();
      if (resuming) return now - syncAt >= RESUME_WAIT;
      if (now - heard > (paused ? QUIET_AWAY : QUIET) || (syncAt !== null && now - syncAt > QUIET)) return true;
      if (ready() && pending && now - pending.sentAt >= MOVE_WAIT) sync();
      say({ t: 'ping' });
      return false;
    },
    leave() { if (!resuming) say({ t: 'bye' }); up = false; resuming = null; },
  };
}
