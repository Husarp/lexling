import { net } from './net.js';

// Keep the same transport and listeners across the route change. Firebase's host() would recreate the room.
const handoffs = new Map();

export function lobbyLink(kind, lobby) {
  const wire = net(kind), handles = [], connected = new Map(), events = [];
  let target = lobby, stopped = false, expiry;
  const dispatch = (event, ...args) => {
    if (stopped) return;
    if (target) target[event](...args);
    else events.push([event, args]);
  };
  return {
    async listen() {
      if (handles.length) return;
      const listeners = {
        connected: c => {
          if (c.role !== 'host') return;
          connected.set(c.id, c);
          dispatch('connected', c.id, c);
        },
        message: ({ id, text }) => dispatch('message', id, text),
        disconnected: ({ id }) => { connected.delete(id); dispatch('disconnected', id); },
      };
      try {
        for (const event of Object.keys(listeners)) {
          const handle = await wire.on(event, listeners[event]);
          if (stopped) { handle.remove(); return; }
          handles.push(handle);
        }
      } catch (error) {
        clearListeners();
        throw error;
      }
    },
    handOff(id) {
      const active = lobby.connections(), seated = new Set(active.map(p => p.conn));
      target = null;
      connected.forEach((c, conn) => { if (!seated.has(conn)) dispatch('connected', conn, c); });
      const dispose = () => { stop(); wire.close().catch(() => {}); };
      handoffs.set(id, { active, attach, stop, dispose });
      expiry = setTimeout(() => {
        handoffs.delete(id);
        dispose();
      }, 20000);
    },
    stop,
  };
  function attach(party) {
    clearTimeout(expiry);
    target = party;
    events.splice(0).forEach(([event, args]) => dispatch(event, ...args));
  }
  function stop() {
    stopped = true;
    clearTimeout(expiry);
    clearListeners();
  }
  function clearListeners() {
    handles.splice(0).forEach(h => h.remove());
  }
}

export function takeLobbyLink(id) {
  const link = handoffs.get(id);
  handoffs.delete(id);
  return link;
}
