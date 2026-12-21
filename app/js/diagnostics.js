import { ONLINE_RELAY } from './online-config.js';
import { VERSION } from './version.js';

const CONSENT = 'wg.diagnostics.enabled', QUEUE = 'wg.diagnostics.queue';
const EXPIRY = 7 * 86400, LIMIT = 24, BURST = 4;
const RETRY = 60 * 1000;
const CODES = {
  startup: ['launch_failed', 'launch_timeout', 'script_load'],
  internal: ['render_failed', 'runtime_exception', 'unhandled_rejection', 'storage_write'],
  network: ['host_request', 'join_request', 'room_socket'],
};
const validCode = (category, code) => Object.hasOwn(CODES, category) && CODES[category].includes(code);
const validVersion = version => typeof version === 'string' && version.length <= 24 && /^\d+(?:\.\d+)+(?![\s\S])/.test(version);
const httpStatus = (category, status) => category === 'network' && Number.isInteger(status)
  && status >= 300 && status <= 599 ? status : null;

export function createDiagnostics(browser) {
  let timer, pending, sending, retryAt = 0;
  const now = () => Math.floor(browser.Date.now() / 1000);
  function enabled() {
    try { return browser.localStorage.getItem(CONSENT) === '1'; } catch { return false; }
  }
  function save(reports) {
    try { browser.localStorage.setItem(QUEUE, JSON.stringify(reports.slice(-LIMIT))); } catch {}
  }
  function entries() {
    try {
      const reports = JSON.parse(browser.localStorage.getItem(QUEUE));
      if (!Array.isArray(reports)) return [];
      const stamp = now();
      return reports.slice(-LIMIT).filter(value => value && typeof value.id === 'string' && value.id.length === 32
        && /^[a-f0-9]{32}$/.test(value.id) && validCode(value.category, value.code) && validVersion(value.app_version)
        && Number.isSafeInteger(value.first_seen) && value.first_seen > stamp - EXPIRY && value.first_seen <= stamp + 5 * 60
        && Number.isInteger(value.count) && value.count >= 1 && value.count <= 1000)
        .map(({ id, category, code, app_version, first_seen, count, status }) => (
          { id, category, code, app_version, first_seen, count, status: httpStatus(category, status) }));
    } catch { return []; }
  }
  function schedule(delay) {
    if (timer !== undefined || !enabled() || browser.navigator.onLine === false) return;
    timer = browser.setTimeout(() => { timer = undefined; flush(); }, delay);
  }
  function setEnabled(on) {
    try {
      if (on === true) browser.localStorage.setItem(CONSENT, '1');
      else {
        browser.localStorage.removeItem(CONSENT);
        browser.localStorage.removeItem(QUEUE);
        if (timer !== undefined) browser.clearTimeout(timer);
        timer = undefined;
        retryAt = 0;
      }
    } catch {}
    return enabled();
  }
  function record(category, code, status) {
    if (!enabled() || !validCode(category, code) || !validVersion(VERSION)) return;
    try {
      const reports = entries(), stamp = now();
      const codeStatus = httpStatus(category, status);
      const last = reports.findLast(v => v.id !== sending && v.category === category && v.code === code
        && v.status === codeStatus && v.app_version === VERSION && stamp - v.first_seen < 600);
      if (last) last.count = Math.min(1000, last.count + 1);
      else {
        const bytes = browser.crypto.getRandomValues(new Uint8Array(16));
        const id = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
        reports.push({ id, category, code, app_version: VERSION, first_seen: stamp, count: 1, status: codeStatus });
      }
      save(reports);
      schedule(Math.max(100, retryAt - browser.Date.now()));
    } catch {}
  }
  async function send(report) {
    let timeout;
    const controller = typeof browser.AbortController === 'function' ? new browser.AbortController() : null;
    try {
      const endpoint = new URL(browser.__lexlingRelay ?? ONLINE_RELAY);
      if (endpoint.protocol !== 'https:' && !(endpoint.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(endpoint.hostname))) return false;
      const deadline = new Promise(resolve => {
        timeout = browser.setTimeout(() => { controller?.abort(); resolve(null); }, 8000);
      });
      const response = await Promise.race([deadline, browser.fetch(endpoint.origin + '/v1/lexling/reports', {
        method: 'POST', credentials: 'omit', redirect: 'error',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(report),
        ...(controller ? { signal: controller.signal } : {}),
      })]);
      return !!response && (response.ok || response.status === 400);
    } catch { return false; }
    finally { browser.clearTimeout(timeout); }
  }
  async function drain() {
    const reports = entries();
    save(reports);
    if (browser.navigator.onLine === false) return;
    for (const report of reports.slice(0, BURST)) {
      if (!enabled()) return;
      if (!entries().some(row => row.id === report.id)) continue;
      sending = report.id;
      const accepted = await send(report);
      sending = undefined;
      if (!enabled()) return;
      if (!accepted) {
        retryAt = browser.Date.now() + RETRY;
        schedule(RETRY);
        return;
      }
      save(entries().filter(row => row.id !== report.id));
    }
    if (entries().length) {
      retryAt = browser.Date.now() + RETRY;
      schedule(RETRY);
    }
  }
  function flush() {
    if (!enabled()) return Promise.resolve();
    if (timer !== undefined) browser.clearTimeout(timer);
    timer = undefined;
    if (pending) return pending;
    const delay = retryAt - browser.Date.now();
    if (delay > 0) { schedule(delay); return Promise.resolve(); }
    pending = drain().catch(() => {}).finally(() => { pending = undefined; });
    return pending;
  }
  return { enabled, setEnabled, record, flush };
}

if (typeof window !== 'undefined') {
  const diagnostics = window.LXDiagnostics = createDiagnostics(window);
  for (const code of window.LXStartup?.takeDiagnostics?.() ?? []) diagnostics.record('startup', code);
  window.addEventListener('online', () => diagnostics.flush());
  document.addEventListener('visibilitychange', () => { if (!document.hidden) diagnostics.flush(); });
  window.addEventListener('error', event => {
    if (event.target === window && document.documentElement.dataset.ready) diagnostics.record('internal', 'runtime_exception');
  });
  window.addEventListener('unhandledrejection', () => {
    if (document.documentElement.dataset.ready) diagnostics.record('internal', 'unhandled_rejection');
  });
  diagnostics.flush();
}
