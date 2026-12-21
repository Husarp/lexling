// Cloudflare room transport. Game messages stay opaque to the server and use the same
// connect, send and disconnect events as the local transports.
import { ONLINE_RELAY } from './online-config.js';

const LOCAL_CODE = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const newCode = () => Array.from(crypto.getRandomValues(new Uint32Array(6)), n => LOCAL_CODE[n % LOCAL_CODE.length]).join('');
export const cleanCode = s => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
export const isCode = s => s.length === 6 && [...s].every(c => LOCAL_CODE.includes(c));
export const isOnlineCode = s => typeof s === 'string' && s.length === 6 && /^\d{6}$/.test(s);
export const isJoinCode = (kind, s) => kind === 'web' ? isOnlineCode(s) : isCode(s);
const validToken = s => typeof s === 'string' && s.length === 32 && /^[a-f0-9]{32}$/.test(s);
const KEY = 'wg.relay-tickets', API = '/v1/lexling', TIMEOUT = 8500;

function endpoint() {
  try {
    const url = new URL(window.__lexlingRelay ?? ONLINE_RELAY);
    if (url.protocol === 'https:' || url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname)) return url.origin;
  } catch {}
  return '';
}

export const webConfigured = () => !!endpoint();

function savedTickets() {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
}

function ticketFor(role, code) {
  return savedTickets()[role + ':' + code]?.ticket;
}

function rememberTicket(role, code, ticket) {
  try {
    const saved = savedTickets(), key = role + ':' + code;
    saved[key] = { ticket, at: Date.now() };
    const recent = Object.entries(saved).sort(([, a], [, b]) => b.at - a.at).slice(0, 40);
    localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(recent)));
  } catch {}
}

async function request(path, payload) {
  const base = endpoint();
  if (!base) throw new Error('unavailable');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT);
  try {
    const response = await fetch(base + API + path, {
      method: 'POST', credentials: 'omit', redirect: 'error',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload), signal: controller.signal,
    });
    if (!response.ok) {
      const known = { 400: 'bad code', 404: 'no game', 429: 'busy' };
      throw Object.assign(new Error(known[response.status] || 'unavailable'), { status: response.status });
    }
    return await response.json();
  } catch (error) {
    if (error?.status !== 400 && error?.status !== 404) {
      window.LXDiagnostics?.record('network', path === '/rooms' ? 'host_request' : 'join_request', error?.status);
    }
    throw error;
  } finally { clearTimeout(timer); }
}

export function webLink({ device = async () => '' } = {}) {
  const listeners = new Map(), emit = (event, data) => listeners.get(event)?.forEach(fn => fn(data));
  let room = null, guest = null;
  let joining = 0;
  const active = job => !job.closed && (job.host ? room === job : guest === job);
  function shut(job) {
    if (!job) return;
    job.closed = true;
    clearTimeout(job.retry);
    job.ws?.close();
  }

  function startSocket(job, whenReady, event, disconnected) {
    const url = new URL(endpoint() + API + '/socket');
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    url.searchParams.set('code', job.code);
    const ws = job.ws = new WebSocket(url);
    return new Promise((resolve, reject) => {
      let ready = false, failed = false;
      const current = () => active(job) && job.ws === ws;
      const fail = () => {
        if (failed) return;
        failed = true;
        clearTimeout(timer);
        if (current()) window.LXDiagnostics?.record('network', 'room_socket');
        reject(new Error('unavailable'));
      };
      const timer = setTimeout(() => { fail(); ws.close(); }, TIMEOUT);
      ws.onopen = () => {
        if (current()) ws.send(JSON.stringify({ type: 'auth', ticket: job.ticket }));
        else ws.close();
      };
      ws.onmessage = ({ data }) => {
        if (!current()) return;
        let message;
        try { message = JSON.parse(data); } catch { return; }
        if (message?.type === 'ready' && !ready) {
          ready = true;
          clearTimeout(timer);
          resolve();
          whenReady(message);
        } else if (ready && message) event(message);
      };
      ws.onerror = () => { if (!ready) fail(); };
      ws.onclose = event => {
        clearTimeout(timer);
        if (!ready) fail();
        else if (current()) {
          if (event?.code === 1006) window.LXDiagnostics?.record('network', 'room_socket');
          disconnected();
        }
      };
    });
  }

  function openHost(job) {
    return startSocket(job, () => {}, message => {
      const { id, type, text, name } = message;
      if (typeof id !== 'string') return;
      if (type === 'connected') {
        job.peers.add(id);
        emit('connected', { id, address: id, name, role: 'host' });
      } else if (type === 'data' && typeof text === 'string' && job.peers.has(id)) emit('message', { id, text });
      else if (type === 'disconnected' && job.peers.delete(id)) emit('disconnected', { id });
    }, () => {
      job.peers.forEach(id => emit('disconnected', { id }));
      job.peers.clear();
      function retry() {
        if (!active(job)) return;
        job.retry = setTimeout(() => {
          if (active(job)) openHost(job).catch(retry);
        }, 2000);
      }
      retry();
    });
  }

  async function host({ name = '', room: wanted = '' }) {
    await stopHosting();
    const previous = isOnlineCode(wanted) ? ticketFor('host', wanted) : '';
    const job = room = { host: true, peers: new Set() };
    try {
      const result = await request('/rooms', { name, ...(previous ? { code: wanted, ticket: previous } : {}) });
      if (!active(job) || !isOnlineCode(result.code) || !validToken(result.ticket)) throw new Error('unavailable');
      Object.assign(job, result);
      rememberTicket('host', job.code, job.ticket);
      await openHost(job);
      if (!active(job)) throw new Error('unavailable');
      return { code: job.code };
    } catch (error) {
      if (room === job) { room = null; shut(job); }
      throw error;
    }
  }

  async function stopHosting() {
    const job = room;
    room = null;
    shut(job);
  }

  async function join({ address }) {
    const code = cleanCode(address);
    if (!isOnlineCode(code)) throw new Error('bad code');
    const serial = ++joining;
    shut(guest);
    const job = guest = { code };
    try {
      const ticket = ticketFor('guest', code);
      const result = await request('/join', { code, name: await device(), ...(ticket ? { ticket } : {}) });
      if (!active(job) || serial !== joining || !validToken(result.ticket)) throw new Error('unavailable');
      job.ticket = result.ticket;
      job.name = result.name || 'Lexling';
      rememberTicket('guest', code, job.ticket);
      await startSocket(job, () => {
        setTimeout(() => { if (active(job)) emit('connected', { id: code, name: job.name, address: code, role: 'guest' }); });
      }, ({ type, text }) => {
        if (type === 'data' && typeof text === 'string') emit('message', { id: code, text });
      }, () => {
        guest = null;
        emit('disconnected', { id: code });
      });
      if (!active(job)) throw new Error('unavailable');
      return { id: code, name: job.name, close: async () => { if (guest === job) await close({ id: code }); } };
    } catch (error) {
      if (guest === job) { guest = null; shut(job); }
      throw error;
    }
  }

  async function send({ id, text }) {
    const job = guest?.code === id ? guest : room?.peers.has(id) ? room : null;
    if (job?.ws?.readyState !== 1) throw new Error('not connected');
    job.ws.send(JSON.stringify({ type: 'data', id, text }));
  }

  async function close({ id } = {}) {
    if (guest && (!id || id === guest.code)) {
      const job = guest;
      guest = null;
      shut(job);
    }
    if (id && room?.peers.has(id) && room.ws?.readyState === 1) {
      room.ws.send(JSON.stringify({ type: 'drop', id }));
    }
    if (!id) await stopHosting();
  }

  return {
    state: async () => ({ supported: webConfigured(), allowed: true, on: navigator.onLine !== false,
      name: await device(), code: room?.code ?? '', connected: guest?.ws?.readyState === 1 }),
    host, stopHosting, join, send, close,
    search: async () => {}, stopSearch: async () => {},
    addListener(event, fn) {
      const keep = listeners.get(event) || new Set();
      listeners.set(event, keep);
      keep.add(fn);
      return { remove: () => keep.delete(fn) };
    },
  };
}
