// Android OTA UI and bridge contract. Run: node tools/test-ota-ui.mjs
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { VERSION } from '../app/js/version.js';
import { getLang, setLang, languageName, LANG_NAMES } from '../app/js/i18n.js';
import { checkStatus, connectionNoticeDue, defaults, failureKind, failureStatus, isNewShell, noticeKey, offers, selectFlow, sizeText, speedText, updateAgeAllows } from '../app/js/ota-logic.js';

const tests = [];
const test = (name, run) => tests.push([name, run]);
const update = '9.1.0', appUpdate = '9.2.0';
const readyWeb = { version: update }, readyApp = { version: appUpdate, versionCode: 9200 };
const available = { ...readyWeb, size: 1048576 };
const base = { token: 'launch-token', webVersion: VERSION, shellVersion: VERSION, shellApi: 1, runningShellVersionCode: 7201 };
const prefs = { ...defaults, checkFrequency: '6h', setupAnswered: true, url: 'https://example.com/updates.json' };
const summary = items => items.map(({ channel, phase, version }) => [channel, phase, version]);
const flush = () => new Promise(resolve => setImmediate(resolve));
const pending = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };
let instances = 0, activeWindow, legacy, store;

async function boot({ platform = 'android', hasOta = true, snapshot = {}, hash = '#/', saved = {}, session = {}, overrides = {} } = {}) {
  const { window } = new JSDOM('<html lang="en" data-theme="dark"><body><main id="root"></main><section id="support"></section><section data-ota-versions></section></body></html>', {
    pretendToBeVisual: true, url: 'https://localhost/' + hash,
  });
  // jsdom does not implement the dialog methods.
  window.HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  window.HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
  activeWindow = globalThis.window = window;
  globalThis.document = window.document;
  globalThis.localStorage = window.localStorage;
  globalThis.Event = window.Event;
  globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: window.navigator });
  const html = document.documentElement;
  setLang('en');
  Object.entries(saved).forEach(([key, value]) => localStorage.setItem(key, value));
  Object.entries(session).forEach(([key, value]) => window.sessionStorage.setItem(key, value));
  const state = { ...base, updateSettings: { ...prefs }, ...snapshot };
  const log = [], callbacks = new Map(), frames = [], timers = [], intervals = [];
  let fetched = 0;
  globalThis.fetch = async () => { fetched++; return { ok: true, json: async () => ({ tag_name: update, counts: { pl: 10, en: 10 } }) }; };
  window.requestAnimationFrame = callback => { frames.push(callback); };
  const schedule = window.setTimeout.bind(window);
  window.setTimeout = (callback, ms) => ms === 15000 ? (timers.push(callback), null) : schedule(callback, ms);
  window.setInterval = (callback, ms) => { intervals.push({ callback, ms }); };
  const method = (name, body = () => undefined) => async (...args) => {
    log.push([name, ...args]);
    return (overrides[name] || body)(...args);
  };
  const ota = {
    addListener: method('addListener', (event, callback) => { callbacks.set(event, callback); }),
    info: method('info', () => ({ ...state })),
    appReady: method('appReady', () => ({ accepted: true })),
    getState: method('getState', () => ({ ...state })),
    setSafeToInterrupt: method('setSafeToInterrupt'),
    setUiTheme: method('setUiTheme'),
    setUpdateSettings: method('setUpdateSettings', patch => (state.updateSettings = { ...state.updateSettings, ...patch })),
    claimCheckNotice: method('claimCheckNotice'),
    check: method('check'),
    download: method('download'), downloadShell: method('downloadShell'), downloadCombined: method('downloadCombined'),
    restart: method('restart'), installShell: method('installShell'), installCombined: method('installCombined'),
    openReleases: method('openReleases'), settings: method('settings'), logs: method('logs'),
  };
  window.Capacitor = { getPlatform: () => platform, isNativePlatform: () => platform === 'android',
    Plugins: { ...(hasOta ? { Ota: ota } : {}), AppUpdate: { remove: method('AppUpdate.remove') } } };
  const ui = await import('../app/js/ota.js?test=' + ++instances);
  store ??= await import('../app/js/store.js');
  store.settings.seenVersion = VERSION;
  const get = selector => document.querySelector(selector);
  const click = selector => get(selector).click();
  const calls = name => log.filter(([method]) => name === method).map(([, ...args]) => args);
  const markReady = async () => { html.setAttribute('data-ready', VERSION); await flush(); };
  const frame = async () => { frames.shift()?.(); await flush(); };
  const ready = async () => { await markReady(); await frame(); await frame(); };
  const emit = async (event = 'updateStateChanged', payload) => { callbacks.get(event)?.(payload); await flush(); };
  const navigate = async value => {
    window.history.replaceState(null, '', value);
    window.dispatchEvent(new window.Event('hashchange'));
    await flush();
  };
  const renderSettings = () => ui.renderOtaSettings(get('#root'), get('#support'), get('[data-ota-versions]'));
  return { window, html, state, ui, renderSettings, get, click, calls, log, frames, timers, intervals, markReady, frame, ready, emit, navigate, fetched: () => fetched };
}

test('offers prefer the ready APK, then the ready web update, then APK and web downloads', () => {
  const state = { ...base, available, shellAvailable: readyApp };
  assert.deepEqual(summary(offers(state)), [['shell', 'available', appUpdate], ['web', 'available', update]]);
  Object.assign(state, { staged: readyWeb, shellReady: readyApp });
  assert.deepEqual(summary(offers(state)), [['shell', 'ready', appUpdate], ['web', 'ready', update]]);
  assert.deepEqual(offers({ ...state, trial: true }), []);
});

test('running, ready and installing updates never appear as Get offers', () => {
  const state = { ...base, available, shellAvailable: readyApp };
  assert.deepEqual(offers({ ...state, webVersion: update, runningShellVersionCode: 9200 }), []);
  assert.equal(isNewShell(state, VERSION, state.runningShellVersionCode + 1), true);
  assert.equal(isNewShell(state, appUpdate, state.runningShellVersionCode), false);
  assert.equal(isNewShell(state, appUpdate), true);
  assert.deepEqual(summary(offers({ ...state, staged: readyWeb, installingVersion: update })), [['shell', 'available', appUpdate]]);
  assert.deepEqual(summary(offers({ ...state, shellReady: readyApp, installingVersion: appUpdate, installingChannel: 'shell' })), [['web', 'available', update]]);
});

test('Get, queued download, download, ready, installing, then updated snapshots', () => {
  const state = { ...base, available };
  const get = selectFlow(state);
  const requested = { ...get, phase: 'downloading', until: 1000 };
  assert.equal(get.phase, 'available');
  assert.equal(selectFlow(state, requested, get, VERSION, 1), requested);
  const transferring = { ...state, busy: true, webDownloadVersion: update, webTransfer: { done: 100, total: 1000, speed: 20 } };
  const download = selectFlow(transferring, requested, get);
  assert.equal(download.phase, 'downloading');
  assert.equal(download.transfer.done, 100);
  const staged = { ...transferring, staged: readyWeb };
  assert.equal(selectFlow(staged, null, download).phase, 'ready');
  assert.equal(selectFlow({ ...staged, installingVersion: update }).phase, 'installing');
  assert.equal(selectFlow({ ...staged, webVersion: update, updated: { to: update } }), null);
});

test('failed or expired requests return to the actionable offer', () => {
  const state = { ...base, staged: readyWeb };
  const ready = selectFlow(state);
  const request = { ...ready, phase: 'installing', until: 1000 };
  assert.equal(selectFlow(state, request, ready, VERSION, 10), request);
  assert.equal(selectFlow(state, request, ready, VERSION, 1000).phase, 'ready');
  const failed = { ...state, status: 'Restart failed; see Logs', shellStatus: 'Shell update processing failed' };
  assert.equal(selectFlow(failed, request, ready, VERSION, 10).phase, 'ready');
  assert.equal(failureStatus(failed, 'shell'), failed.shellStatus);
  assert.equal(failureStatus({ status: '9.0.0: Not enough storage; skipped' }), '9.0.0: Not enough storage; skipped');
});

test('notice keys include the phase and version, with APK code as its identity', () => {
  assert.equal(noticeKey('ready', update, 'web'), 'ready:web:' + update);
  assert.notEqual(noticeKey('ready', update, 'web'), noticeKey('available', update, 'web'));
  assert.notEqual(noticeKey('ready', update, 'web'), noticeKey('ready', appUpdate, 'web'));
  assert.notEqual(noticeKey('available', update, 'shell', 9123), noticeKey('available', update, 'shell', 9124));
});

test('decimal download size and speed use the current language', async () => {
  await boot({ hasOta: false });
  assert.equal(sizeText(undefined), '');
  assert.equal(sizeText(0), '0.0 MB');
  assert.equal(sizeText(3400000), '3.4 MB');
  assert.equal(sizeText(1572864), '1.6 MB');
  assert.equal(speedText(2560), '3 kB/s');
  assert.equal(speedText(0), '');
  setLang('pl');
  assert.equal(getLang(), 'pl');
  assert.equal(speedText(1572864), '1,6 MB/s');
});

for (const [code, message, kind] of [
  ['OFFLINE', "Can't check for updates — no internet", 'offline'],
  ['UNREACHABLE', "Can't reach the update server", 'blocked'],
  ['TIMEOUT', 'The update server took too long to respond', 'blocked'],
  ['TLS', "Couldn't make a secure connection to the update server", 'blocked'],
  ['NOT_FOUND', "The update file wasn't found", 'blocked'],
  ['DENIED', 'The update server refused the request', 'blocked'],
  ['RATE_LIMITED', 'Too many update requests — try again later', 'blocked'],
  ['SERVER', 'The update server returned an error — try again later', 'blocked'],
  ['MANIFEST', "Can't check for updates — signature or manifest problem", 'invalid'],
]) test('classifies native check failure ' + code + ' with or without its code', () => {
  assert.equal(failureKind(code, 'localized result'), kind);
  assert.equal(failureKind(undefined, message), kind);
});

test('check status prefers failure codes and uses attempt timestamps when supplied', () => {
  const web = { code: 'MANIFEST', error: 'localized', lastAttemptAt: 20, lastSuccessAt: 10 };
  assert.deepEqual(checkStatus({ ...base, updateChecks: { web } }), { kind: 'invalid', last: 20, previousSuccess: false });
  delete web.lastAttemptAt;
  assert.deepEqual(checkStatus({ ...base, updateChecks: { web } }), { kind: 'invalid', last: 10, previousSuccess: true });
  assert.equal(checkStatus({ ...base, status: 'Checking…' }).kind, 'checking');
  assert.equal(checkStatus({ ...base, updateChecks: { web: { lastSuccessAt: 10 } } }).kind, 'upToDate');
});

test('an offline attempt from an older Android shell leaves the last successful check visible', () => {
  const web = { code: 'OFFLINE', lastAttemptAt: 20, lastSuccessAt: 10 };
  const shell = { lastAttemptAt: 10, lastSuccessAt: 10 };
  assert.deepEqual(checkStatus({ ...base, updateChecks: { web, shell, failed: true } }, 25),
    { kind: 'upToDate', last: 10 });
  assert.deepEqual(checkStatus({ ...base, updateChecks: { web: { ...web, lastSuccessAt: 0 }, failed: true } }, 25),
    { kind: 'neverChecked', last: 0 });
});

test('a successful check with neither manifest available clears the blocked status', async () => {
  const game = await boot({ snapshot: { updateChecks: { failed: true, web: { code: 'NOT_FOUND', lastAttemptAt: 10 } } } });
  await game.ready();
  game.renderSettings();
  const label = game.get('[data-ota-check]');
  assert.equal(label.textContent, 'Couldn’t check for updates');
  const success = { lastAttemptAt: 20, lastSuccessAt: 20 };
  game.state.updateChecks = { failed: false, web: success, shell: success };
  await game.emit();
  assert.equal(label.textContent, 'Up to date');
  assert.match(game.get('[data-ota-check-time]').textContent, /^Last checked /);
  setLang('pl');
  await game.emit();
  assert.equal(label.textContent, 'Masz aktualną wersję');
});

test('Android without Ota preserves the old updater and creates no OTA UI', async () => {
  const game = await boot({ hasOta: false });
  legacy = await import('../app/js/update.js');
  await game.ready();
  assert.equal(game.ui.otaActive(), false);
  assert.equal(game.log.length, 0);
  assert.equal(game.get('.ota-banner, dialog'), null);
  assert.equal(await legacy.checkUpdate(true), true);
  assert.equal(game.fetched(), 1);
  assert.equal(legacy.updateShown(), true);
});

test('the update delay uses publication or first sight and handles a future publication', () => {
  const seen = 10_000_000, twoHours = 7_200_000;
  const published = seen - 60000;
  assert.equal(updateAgeAllows(true, published, seen, published + twoHours - 1), false);
  assert.equal(updateAgeAllows(true, published, seen, published + twoHours), true);
  for (const timestamp of [null, seen + 60000]) {
    assert.equal(updateAgeAllows(true, timestamp, seen, seen), false);
    assert.equal(updateAgeAllows(true, timestamp, seen, seen + twoHours - 1), false);
    assert.equal(updateAgeAllows(true, timestamp, seen, seen + twoHours), true);
  }
});

test('only web fixes for the installed X.Y bypass the automatic update delay', () => {
  const seen = 10_000_000, twoHours = 7_200_000;
  assert.equal(updateAgeAllows(true, null, null, seen, false, false, '1.2.0', '1.2.1'), true);
  for (const candidate of ['1.3.0', '1.3.1', '2.2.1']) {
    assert.equal(updateAgeAllows(true, seen, seen, seen + twoHours - 1, false, false, '1.2.0', candidate), false);
    assert.equal(updateAgeAllows(true, seen, seen, seen + twoHours, false, false, '1.2.0', candidate), true);
    assert.equal(updateAgeAllows(true, seen, seen, seen, true, false, '1.2.0', candidate), true);
  }
  assert.equal(updateAgeAllows(true, seen, seen, seen), false, 'installers still wait');
});

test('installer updates stay hidden until eligible, manually checked, or delay is off', async () => {
  const game = await boot({ platform: 'windows' });
  await game.ready();
  const settings = store.settings;
  const saved = { ...settings };
  const realNow = Date.now;
  let now = realNow();
  let version = '9.3.0';
  let published = new Date(now).toISOString();
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ tag_name: version, published_at: published }) });
  try {
    Date.now = () => now;
    settings.lastCheck = 0;
    assert.equal(await legacy.checkUpdate(), true);
    assert.equal(legacy.updateWaiting(), false);
    assert.equal(legacy.updateShown(), false);
    now += 7_200_000;
    assert.equal(legacy.updateWaiting(), false, 'a cached young version stays hidden until the channel is rechecked');
    assert.equal(await legacy.checkUpdate(), true);
    assert.equal(legacy.updateShown(), true);
    version = '9.3.1';
    published = new Date(now).toISOString();
    settings.lastCheck = 0;
    assert.equal(await legacy.checkUpdate(), true);
    const seen = settings.updateFirstSeen[version];
    assert.equal(await legacy.checkUpdate(true), true);
    assert.equal(settings.updateFirstSeen[version], seen);
    assert.equal(legacy.updateWaiting(), true);
    version = '9.3.2';
    settings.lastCheck = 0;
    assert.equal(await legacy.checkUpdate(), true);
    assert.equal(legacy.updateShown(), false);
    settings.waitForUpdates = false;
    assert.equal(legacy.updateShown(), true);
    assert.equal(JSON.parse(game.window.localStorage.getItem('wg.settings')).updateFirstSeen['9.3.1'], seen);
  } finally { Date.now = realNow; Object.assign(settings, saved); }
});

test('Windows polls progress serially and keeps the download bar mounted between reports', async () => {
  const game = await boot({ platform: 'windows' });
  const settings = store.settings;
  const saved = { ...settings };
  const install = pending();
  let sample = pending();
  let calls = 0;
  const timers = [];
  const schedule = game.window.setTimeout;
  game.window.setTimeout = (callback, ms) => ms === 100 ? timers.push(callback) : schedule(callback, ms);
  game.window.pywebview = { api: {
    install_update: () => install.promise,
    update_progress: () => { calls++; return sample.promise; },
  } };
  try {
    Object.assign(settings, { latest: update, latestFiles: { exe: 'installer.exe' }, waitForUpdates: false, updateCheck: true });
    const { menu } = await import('../app/js/screens.js');
    menu(game.get('#root'));
    const download = legacy.getUpdate();
    const bar = game.get('.upd-bar i');
    const label = game.get('.upd-text');
    const first = timers.shift()();
    assert.equal(calls, 1);
    assert.equal(timers.length, 0);
    sample.resolve({ done: 25, total: 200 });
    await first;
    assert.equal(bar.style.width, '12.5%');
    const previousLabel = label.textContent;
    sample = pending();
    const second = timers.shift()();
    sample.resolve({ done: 26, total: 200 });
    await second;
    assert.equal(game.get('.upd-bar i'), bar);
    assert.equal(bar.style.width, '13%');
    assert.equal(label.textContent, previousLabel);
    sample = pending();
    const late = timers.shift()();
    install.resolve('ok');
    await download;
    sample.resolve({ done: 27, total: 200 });
    await late;
    assert.equal(legacy.downloadState().phase, 'starting');
    assert.equal(game.get('.upd-bar'), null);
    assert.equal(timers.length, 0);
  } finally { Object.assign(settings, saved); }
});

test('legacy update reminder waits 30 days, stays dismissed across restarts, and resets on success', async () => {
  const game = await boot({ platform: 'web' });
  const first = await import('../app/js/update.js?stale-first');
  const { settings } = store;
  const saved = { ...settings };
  const realNow = Date.now, month = 30 * 24 * 60 * 60000;
  let now = realNow(), online = false;
  Object.defineProperty(navigator, 'onLine', { get: () => online });
  try {
    Date.now = () => now;
    Object.assign(settings, { lastCheck: 0, updateCheckSince: 0, updateReminderShown: false, updateCheck: true });
    assert.equal(await first.checkUpdate(), false);
    assert.equal(first.updateReminderShown(), false);
    now += month;
    assert.equal(await first.checkUpdate(), false);
    assert.equal(first.updateReminderShown(), false);
    now++;
    assert.equal(await first.checkUpdate(), false);
    assert.equal(first.updateReminderShown(), true);
    assert.equal(JSON.parse(game.window.localStorage.getItem('wg.settings')).updateReminderShown, true);
    first.closeUpdateReminder();
    assert.equal(first.updateReminderShown(), false);
    const restarted = await import('../app/js/update.js?stale-restart');
    assert.equal(await restarted.checkUpdate(), false);
    assert.equal(restarted.updateReminderShown(), false);
    online = true;
    assert.equal(await restarted.checkUpdate(), true);
    assert.equal(settings.lastCheck, now);
    assert.equal(settings.updateReminderShown, false);
    online = false;
    now += month + 1;
    assert.equal(await restarted.checkUpdate(), false);
    assert.equal(restarted.updateReminderShown(), true);
  } finally { Date.now = realNow; Object.assign(settings, saved); }
});

for (const platform of ['web', 'ios', 'windows']) {
  test(platform + ' never calls OTA even if a plugin with that name exists', async () => {
    const game = await boot({ platform, snapshot: { available } });
    await game.ready();
    game.renderSettings();
    assert.equal(game.ui.otaActive(), false);
    assert.equal(game.log.length, 0);
    assert.equal(game.get('#root').innerHTML, '');
    assert.equal(game.get('.ota-banner, dialog'), null);
  });
}

test('appReady follows all listeners, data-ready, then two animation frames', async () => {
  const game = await boot();
  assert.equal(game.calls('addListener').length, 7);
  assert.equal(game.calls('info').length, 0);
  await game.markReady();
  assert.equal(game.frames.length, 1);
  await game.frame();
  assert.equal(game.calls('info').length, 0);
  assert.equal(game.calls('appReady').length, 0);
  await game.frame();
  assert.deepEqual(game.calls('appReady'), [[{ version: VERSION, token: base.token, checkNotices: true, staleCheckNotice: true }]]);
  assert.ok(game.log.findIndex(([name]) => name === 'getState') > game.log.findIndex(([name]) => name === 'appReady'));
  assert.deepEqual(game.intervals.map(({ ms }) => ms), [1000]);
});

for (const mismatch of [{ webVersion: update }, { token: '' }]) {
  test('rejects launch ' + Object.keys(mismatch)[0] + ' mismatch', async () => {
    const game = await boot({ snapshot: { ...mismatch, available } });
    await game.ready();
    assert.equal(game.calls('info').length, 1);
    assert.equal(game.calls('appReady').length, 0);
    assert.equal(game.calls('getState').length, 0);
    assert.equal(game.get('.ota-banner'), null);
  });
}

test('a stalled bridge uses the startup bound and never acknowledges it', async () => {
  const game = await boot({ overrides: { info: () => new Promise(() => {}) } });
  const labels = [];
  game.window.LXStartup = { bounded(label, action, ms) {
    labels.push([label, ms]);
    return label.endsWith(' info') ? Promise.reject(new Error('bounded')) : Promise.resolve().then(action);
  } };
  await game.ready();
  assert.deepEqual(labels.at(-1), ['OTA info', 10000]);
  assert.equal(game.calls('appReady').length, 0);
  game.renderSettings();
  assert.equal(game.get('[data-ota-check]').textContent, 'Updates are unavailable.');
});

test('game and online routes set false and returning to menu sets true', async () => {
  const game = await boot({ hash: '#/game/x', snapshot: { staged: readyWeb } });
  await game.ready();
  assert.deepEqual(game.calls('setSafeToInterrupt'), [[{ safe: false }]]);
  assert.equal(game.get('.ota-banner'), null);
  for (const path of ['host/bt', 'join/lan', 'online']) await game.navigate('#/' + path);
  assert.equal(game.calls('setSafeToInterrupt').length, 1);
  await game.navigate('#/');
  assert.deepEqual(game.calls('setSafeToInterrupt').at(-1), [{ safe: true }]);
  game.window.history.replaceState(null, '', '#/game/x');
  game.click('.ota-banner [data-ota-action=offer]');
  assert.match(game.get('.ota-banner').textContent, /Finish your game first/);
  assert.equal(game.calls('restart').length, 0);
});

test('legacy APK prompts and network check are disabled on OTA while cleanup still runs', async () => {
  const game = await boot();
  store.settings.latest = appUpdate;
  store.settings.updateFile = { id: 'cache', version: VERSION };
  store.settings.seenVersion = '0.1.0';
  assert.equal(await legacy.checkUpdate(true), false);
  assert.equal(game.fetched(), 0);
  assert.equal(legacy.updateWaiting(), false);
  assert.equal(legacy.updateShown(), false);
  assert.equal(legacy.recentUpdateShown(), false);
  legacy.cleanUpdate();
  assert.deepEqual(game.calls('AppUpdate.remove'), [[{ id: 'cache' }]]);
});

test('dismissed offers stay hidden through replay and reload but Settings and new versions still offer them', async () => {
  const game = await boot({ snapshot: { available } });
  await game.ready();
  assert.equal(game.get('.ota-banner strong').textContent, 'Update for Lexling 9.1.0 · 1.0 MB');
  assert.equal(game.get('.ota-banner [data-ota-action=offer]').textContent, 'Download update');
  game.click('.ota-banner [data-ota-action=dismiss]');
  const key = 'lx.ota.dismiss:available:web:' + update;
  assert.equal(localStorage.getItem(key), '1');
  await game.emit('updateAvailable', readyApp);
  assert.equal(game.get('.ota-banner').hidden, true);
  game.window.close();
  const reloaded = await boot({ snapshot: { available }, saved: { [key]: '1' } });
  await reloaded.ready();
  assert.equal(reloaded.get('.ota-banner'), null);
  reloaded.renderSettings();
  assert.equal(reloaded.get('[data-ota-action=offer]').textContent, 'Download Lexling ' + update);
  reloaded.state.available = { version: appUpdate, size: 1024 };
  await reloaded.emit();
  assert.match(reloaded.get('.ota-banner').textContent, /9\.2\.0/);
});

test('web flow preserves progress DOM, uses downloadOnly and holds Installing through handoff', async () => {
  const game = await boot({ snapshot: { available } });
  await game.ready();
  const banner = game.get('.ota-banner');
  const title = game.get('.ota-banner strong');
  const progress = game.get('.ota-banner progress');
  assert.equal(progress.parentElement.hidden, true);
  game.click('.ota-banner [data-ota-action=offer]');
  assert.equal(banner.hidden, false);
  assert.equal(progress.parentElement.hidden, false);
  await flush();
  assert.deepEqual(game.calls('download'), [[{ downloadOnly: true }]]);
  Object.assign(game.state, { busy: true, webDownloadVersion: update, webTransfer: { done: 262144, total: 1048576, speed: 1024 } });
  await game.emit();
  assert.equal(game.get('.ota-banner progress'), progress);
  assert.equal(progress.value, 25);
  const track = game.get('.ota-banner .ota-progress-track');
  const label = game.get('.ota-banner [data-ota-transfer]');
  assert.equal(track.style.getPropertyValue('--progress'), '0.25');
  assert.equal(label.textContent, '25% · 0.3 / 1.0 MB · 1 kB/s');
  game.state.webTransfer = { done: 524288, total: 1048576, speed: 1024 };
  await game.emit();
  assert.equal(progress.value, 50);
  assert.equal(game.get('.ota-banner .ota-progress-track'), track);
  assert.equal(track.style.getPropertyValue('--progress'), '0.5');
  assert.equal(label.textContent, '25% · 0.3 / 1.0 MB · 1 kB/s');
  assert.match(game.get('.ota-banner').textContent, /You can keep playing/);
  // Native can report the offer removed and the transfer cleared before staged is visible.
  Object.assign(game.state, { busy: false, webDownloadVersion: null, webTransfer: null, available: null });
  await game.emit();
  assert.equal(banner.hidden, false);
  assert.equal(banner.dataset.notice, 'downloading');
  assert.equal(progress.value, 50);
  Object.assign(game.state, { busy: false, staged: readyWeb });
  await game.emit('updateStaged');
  assert.equal(game.get('.ota-banner'), banner);
  assert.equal(game.get('.ota-banner strong'), title);
  assert.equal(title.textContent, 'Ready to install Lexling ' + update);
  assert.equal(progress.parentElement.hidden, true);
  assert.equal(game.get('.ota-banner [data-ota-action=offer]').textContent, 'Install & restart');
  game.click('.ota-banner [data-ota-action=offer]');
  await flush();
  assert.equal(game.calls('restart').length, 1);
  assert.equal(game.get('.ota-banner').dataset.notice, 'installing');
  assert.equal(title.textContent, 'Installing Lexling ' + update + '…');
  assert.equal(progress.parentElement.hidden, true);
  Object.assign(game.state, { token: 'next-token', webVersion: update, staged: null });
  await game.emit('updated');
  assert.equal(game.get('.ota-banner').dataset.notice, 'installing');
});

test('APK offers use native APK methods and a web update explains its app requirement', async () => {
  const game = await boot({ snapshot: { available: { ...available, needsShell: true } } });
  await game.ready();
  assert.equal(game.get('.ota-banner strong').textContent, 'App update required');
  assert.equal(game.get('[data-ota-note]').textContent, 'This update needs a newer version of the app. Both download together.');
  assert.equal(game.get('.ota-banner [data-ota-action=offer]'), null);
  game.state.shellAvailable = { ...readyApp, size: 20480000 };
  await game.emit();
  assert.equal(game.get('.ota-banner [data-ota-note]').textContent, 'Download the full app · 20.5 MB');
  game.click('.ota-banner [data-ota-action=offer]');
  await flush();
  assert.deepEqual(game.calls('downloadShell'), [[{ downloadOnly: true }]]);
  game.state.shellReady = readyApp;
  await game.emit('shellUpdateReady');
  game.click('.ota-banner [data-ota-action=offer]');
  await flush();
  assert.equal(game.calls('installShell').length, 1);
});

test('the same waiting download keeps its action when Settings opens and another offer appears', async () => {
  const game = await boot({ snapshot: { available } });
  await game.ready();
  const button = game.get('.ota-banner [data-ota-action=offer]');
  const title = game.get('.ota-banner strong').textContent;
  game.state.shellAvailable = { ...readyApp, size: 22000000 };
  await game.navigate('#/settings');
  game.renderSettings();
  await game.emit();
  assert.equal(game.get('.ota-banner strong').textContent, title);
  assert.equal(game.get('.ota-banner [data-ota-action=offer]'), button);
  assert.equal(button.textContent, 'Download update');
});

test('an older shell checking for updates does not replace a waiting APK with prerequisite wording', async () => {
  const game = await boot({ snapshot: { shellAvailable: { ...readyApp, size: 24700000 } } });
  await game.ready();
  const title = game.get('.ota-banner strong').textContent;
  Object.assign(game.state, { busy: true, status: 'Checking…', shellAvailable: null, available: { ...available, needsShell: true } });
  await game.navigate('#/settings');
  game.renderSettings();
  await game.emit();
  assert.equal(game.get('.ota-banner strong').textContent, title);
  assert.equal(game.get('.ota-banner [data-ota-action=offer]').textContent, 'Download update');
  assert.equal(game.get('[data-ota-apk-note]').textContent, 'Download the full app · 24.7 MB');
  assert.equal(game.get('[data-ota-needs-app]').textContent, '');
  Object.assign(game.state, { busy: false, status: 'Ready' });
  await game.emit();
  assert.equal(game.get('.ota-banner strong').textContent, 'App update required');
});

test('language labels follow the UI while the chooser keeps self-names', async () => {
  await boot({ hasOta: false });
  assert.deepEqual(['pl', 'en'].map(languageName), ['Polish', 'English']);
  setLang('pl');
  assert.deepEqual(['pl', 'en'].map(languageName), ['Polski', 'Angielski']);
  assert.deepEqual(LANG_NAMES, { pl: 'Polski', en: 'English' });
});

test('a combined release uses one download and one install action', async () => {
  const combined = { ...readyApp, webVersion: update, phase: 'available', size: 24000000, apkSize: 22000000, estimatedSize: true };
  const game = await boot({ snapshot: { combined, available: { ...available, needsShell: true }, shellAvailable: readyApp } });
  await game.ready();
  const banner = game.get('.ota-banner');
  assert.match(banner.querySelector('strong').textContent, /Android app 9\.2\.0 and Lexling 9\.1\.0/);
  assert.equal(banner.querySelector('[data-ota-note]').textContent, 'Download the full app · 22.0 MB');
  assert.deepEqual(summary(offers(game.state)), [['combined', 'available', appUpdate]]);
  game.click('.ota-banner [data-ota-action=offer]');
  await flush();
  const target = { versionCode: readyApp.versionCode, webVersion: update };
  assert.deepEqual(game.calls('downloadCombined'), [[target]]);
  game.state.combined = { ...combined, phase: 'downloading', transfer: { done: 24, total: 100 } };
  await game.emit();
  assert.equal(banner.querySelector('progress').value, 24);
  game.state.combined = { ...combined, phase: 'ready' };
  await game.emit();
  game.click('.ota-banner [data-ota-action=offer]');
  await flush();
  assert.deepEqual(game.calls('installCombined'), [[target]]);
  for (const method of ['download', 'downloadShell', 'restart', 'installShell']) assert.deepEqual(game.calls(method), []);
  assert.equal(banner.dataset.notice, 'installing');
});

test('an accepted updated notice lasts fifteen seconds, advances seenVersion and ignores event replay', async () => {
  const notes = 'Literal <b>notes</b>';
  const game = await boot({ snapshot: { updated: { from: '0.1.0', to: VERSION, notes } } });
  store.settings.seenVersion = '0.1.0';
  assert.equal(game.get('.ota-banner'), null);
  await game.ready();
  assert.equal(game.get('.ota-banner strong').textContent, 'Updated to Lexling ' + VERSION);
  assert.equal(game.get('.ota-banner a').textContent, 'What’s new →');
  assert.equal(game.get('.ota-banner a').getAttribute('href'), '#/whatsnew');
  assert.equal(JSON.parse(localStorage.getItem('wg.settings')).seenVersion, VERSION);
  assert.equal(game.ui.otaReleaseNotes().notes, notes);
  assert.equal(game.timers.length, 1);
  game.timers.shift()();
  await game.emit('updated');
  assert.equal(game.get('.ota-banner').hidden, true);
  assert.equal(game.timers.length, 0);
});

test('APK upgrade is detected from running version code even with an unchanged version name', async () => {
  const key = 'lx.ota.appVersion';
  const game = await boot({ saved: { [key]: JSON.stringify({ version: VERSION, versionCode: 7200 }) } });
  await game.ready();
  assert.equal(game.get('.ota-banner strong').textContent, 'Updated to Android app ' + VERSION);
  assert.equal(JSON.parse(localStorage.getItem(key)).versionCode, 7201);
  game.click('.ota-banner a');
  assert.equal(game.window.location.hash, '#/whatsnew');
  await game.emit('updated');
  assert.equal(game.get('.ota-banner').hidden, true);
});

test('rollback takes priority and stays dismissed across replayed snapshots', async () => {
  const game = await boot({ snapshot: { rolledBack: { from: update, to: VERSION }, available } });
  await game.ready();
  assert.match(game.get('.ota-banner').textContent, /Lexling 9\.1\.0 didn’t start/);
  game.click('.ota-banner [data-ota-action=dismiss]');
  await game.emit('rolledBack');
  assert.equal(game.get('.ota-banner').dataset.notice, 'available');
});

test('a connection failure stays quiet until two weeks without a successful check, then at most every two weeks', async () => {
  const week = 14 * 24 * 60 * 60 * 1000, now = Date.now();
  // being online (a successful check) starts the two weeks again
  assert.equal(connectionNoticeDue({ web: { lastSuccessAt: now - 10 * 86400000 } }, { shownAt: now - 20 * 86400000, now }), false);
  assert.equal(connectionNoticeDue({ web: { lastSuccessAt: now - week + 60000 } }, { now }), false);
  assert.equal(connectionNoticeDue({ web: { lastSuccessAt: now - week } }, { now }), true);
  assert.equal(connectionNoticeDue({ web: { lastSuccessAt: now - 2 * week } }, { shownAt: now - 3 * 86400000, now }), false);
  assert.equal(connectionNoticeDue({}, { firstSeenAt: now - 86400000, now }), false);
  assert.equal(connectionNoticeDue({}, { firstSeenAt: now - week, now }), true);
  const snapshot = { updateChecks: { noticePending: true, failed: true, web: { lastSuccessAt: now - 3600000 } } };
  const game = await boot({ snapshot, overrides: { claimCheckNotice: () => ({ code: 'UNREACHABLE' }) } });
  await game.ready();
  assert.equal(game.calls('claimCheckNotice').length, 1);
  assert.equal(game.get('.ota-banner'), null);
});

test('check failures are claimed once while visible and Retry checks again', async () => {
  const snapshot = { updateChecks: { noticePending: true, failed: true } };
  const game = await boot({ snapshot, saved: { 'lx.ota.firstSeenAt': '1' }, overrides: { claimCheckNotice: () => ({ code: 'TLS' }) } });
  await game.markReady();
  assert.equal(game.calls('claimCheckNotice').length, 0);
  await game.frame();
  await game.frame();
  assert.deepEqual(game.calls('claimCheckNotice'), [[{ token: base.token }]]);
  assert.match(game.get('.ota-banner').textContent, /No update check for two weeks.*works fine offline/s);
  game.click('.ota-banner [data-ota-action=check]');
  await game.emit();
  assert.equal(game.calls('claimCheckNotice').length, 1);
  assert.equal(game.calls('check').length, 1);
  game.window.close();
  const reloaded = await boot({ snapshot, session: { 'lx.ota.checkClaimed': '1' } });
  await reloaded.ready();
  assert.equal(reloaded.calls('claimCheckNotice').length, 0);
});

test('the Android reminder uses its own native claim and can recur after a successful check', async () => {
  const checks = { stalePending: true, staleSince: 100 };
  const game = await boot({ hash: '#/game/123', snapshot: { updateChecks: checks }, session: { 'lx.ota.checkClaimed': '1' },
    overrides: { claimCheckNotice: () => { checks.stalePending = false; return { staleSince: checks.staleSince }; } } });
  await game.ready();
  assert.equal(game.calls('claimCheckNotice').length, 0);
  await game.navigate('#/');
  assert.deepEqual(game.calls('claimCheckNotice'), [[{ token: base.token, stale: true }]]);
  assert.equal(game.get('.ota-banner').dataset.notice, 'stale');
  assert.match(game.get('.ota-banner').textContent, /Lexling hasn't checked for updates in a long time/);
  game.click('.ota-banner [data-ota-action=dismiss]');
  await game.emit();
  assert.equal(game.get('.ota-banner').hidden, true);
  Object.assign(checks, { staleSince: 0 });
  await game.emit();
  Object.assign(checks, { staleSince: 200, stalePending: true });
  await game.emit();
  assert.equal(game.calls('claimCheckNotice').length, 2);
  assert.equal(game.get('.ota-banner').hidden, false);
});

test('an older Android shell cannot show an offline check notice', async () => {
  const game = await boot({ snapshot: { updateChecks: { noticePending: true } },
    overrides: { claimCheckNotice: () => ({ code: 'OFFLINE' }) } });
  await game.ready();
  assert.equal(game.calls('claimCheckNotice').length, 1);
  assert.equal(game.get('.ota-banner'), null);
});

test('visible polling and event hints leave a hidden WebView alone', async () => {
  const game = await boot();
  await game.ready();
  const first = game.calls('getState').length;
  Object.defineProperty(document, 'hidden', { configurable: true, value: true });
  game.intervals[0].callback();
  await game.emit('updateStaged');
  assert.equal(game.calls('getState').length, first);
  Object.defineProperty(document, 'hidden', { configurable: true, value: false });
  document.dispatchEvent(new game.window.Event('visibilitychange'));
  await flush();
  assert.equal(game.calls('getState').length, first + 1);
});

test('Settings renders shared pickers and sends partials without losing an in-flight edit', async () => {
  const save = pending();
  const game = await boot({ hash: '#/settings', snapshot: {
    updateSettings: { ...prefs, updateNotifications: false }, staged: readyWeb,
    webTimestamps: { publishedAt: 1000, availableAt: 2000, downloadedAt: 3000, installedAt: 4000 },
    updateChecks: { web: { code: 'OFFLINE', lastAttemptAt: 5000, lastSuccessAt: 4000 } },
  }, overrides: { setUpdateSettings: () => save.promise } });
  await game.ready();
  const host = game.get('#root');
  game.renderSettings();
  const get = selector => game.get('.ota-settings ' + selector);
  assert.equal(get('[data-ota-action=offer]').textContent, 'Install & restart');
  assert.equal(get('.ota-check-state [data-ota-action=check]').textContent, 'Check now');
  assert.deepEqual([...host.querySelector('.ota-links').children].map(control => control.textContent), ['What’s new', 'GitHub releases']);
  assert.equal(get('[data-ota-address]'), null);
  assert.equal(host.querySelectorAll('.toggle').length, 5);
  assert.equal(get('[data-ota-field=updateNotifications]').hidden, false);
  assert.deepEqual([...host.querySelectorAll('h3')].map(heading => heading.textContent),
    ['Update automatically', 'Notifications and new releases', 'Download limits']);
  assert.equal(host.querySelectorAll('.ota-limits .setup-picker-field').length, 2);
  assert.equal(host.querySelectorAll('.setup-picker-field').length, 3);
  assert.ok(game.get('#support [data-ota-action=logs]'));
  assert.equal(get('[data-ota-action=logs]'), null);
  assert.equal(get('[data-ota-check]').textContent, 'Update available for Lexling ' + update);
  assert.match(get('[data-ota-check-time]').textContent, /^Last checked /);
  assert.match(game.get('[data-ota-versions]').textContent, /Published.*Available on this phone.*Downloaded.*Installed/);
  const mobile = get('#ota-mobileLimitMb');
  mobile.click();
  const list = game.get('#ota-mobileLimitMb-list');
  assert.equal(list.getAttribute('aria-label'), 'Mobile data download limit');
  list.querySelector('[data-value="0"]').click();
  await flush();
  assert.deepEqual(game.calls('setUpdateSettings'), [[{ mobileLimitMb: 0 }]]);
  await game.emit('updateSettingsChanged', { mobileLimitMb: 5 });
  assert.equal(list.querySelector('[aria-selected=true]').dataset.value, '0');
  assert.equal(mobile.getAttribute('aria-disabled'), 'true');
  mobile.click();
  assert.equal(list.hidden, true);
  game.state.updateSettings.mobileLimitMb = 0;
  save.resolve(game.state.updateSettings);
  await flush();
  assert.equal(mobile.getAttribute('aria-disabled'), 'false');
  for (const action of ['github', 'maintenance', 'logs']) game.get('[data-ota-action=' + action + ']').click();
  await flush();
  for (const method of ['openReleases', 'settings', 'logs']) assert.equal(game.calls(method).length, 1);
});

test('Settings saves the Wi-Fi download limit as a number and restores it when rendered again', async () => {
  const game = await boot({ hash: '#/settings' });
  await game.ready();
  game.renderSettings();
  game.click('#ota-wifiLimitMb');
  const list = game.get('#ota-wifiLimitMb-list');
  assert.equal(list.getAttribute('aria-label'), 'Wi-Fi download limit');
  assert.match(list.querySelector('[aria-selected=true]').textContent, /20 MB/);
  list.querySelector('[data-value="-1"]').click();
  await flush();
  assert.deepEqual(game.calls('setUpdateSettings'), [[{ wifiLimitMb: -1 }]]);
  game.renderSettings();
  assert.equal(game.get('#ota-wifiLimitMb-list [aria-selected=true]').dataset.value, '-1');
});

test('the delay switch defaults on and saves to localStorage and the OTA bridge', async () => {
  const game = await boot({ hash: '#/settings' });
  await game.ready();
  game.renderSettings();
  const control = game.get('[data-ota-field=waitForUpdates] button');
  assert.equal(control.getAttribute('aria-checked'), 'true');
  control.click();
  await flush();
  assert.deepEqual(game.calls('setUpdateSettings'), [[{ waitForUpdates: false }]]);
  assert.equal(JSON.parse(game.window.localStorage.getItem('wg.settings')).waitForUpdates, false);
  assert.equal(control.getAttribute('aria-checked'), 'false');
  store.settings.waitForUpdates = true;
});

test('Settings adds When Lexling opens after the shell advertises it', async () => {
  const game = await boot({ hash: '#/settings', snapshot: {
    updateSettings: { ...prefs, checkFrequencies: ['open', '1h', '6h', '24h'] },
  } });
  game.renderSettings();
  const field = game.get('#ota-checkFrequency');
  const list = game.get('#ota-checkFrequency-list');
  const options = () => [...list.children].map(option => option.dataset.value);
  assert.deepEqual(options(), ['1h', '6h', '24h']);
  await game.ready();
  assert.deepEqual(options(), ['open', '1h', '6h', '24h']);
  assert.equal(list.firstElementChild.querySelector('span').textContent, 'When Lexling opens');
  assert.equal(list.querySelector('[aria-selected=true]').dataset.value, '6h');
  const key = (element, key) => element.dispatchEvent(new game.window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  field.focus();
  key(field, 'ArrowDown');
  assert.equal(game.window.document.activeElement, list);
  key(list, 'Home');
  key(list, 'Escape');
  assert.equal(game.window.document.activeElement, field);
  assert.deepEqual(game.calls('setUpdateSettings'), []);
  key(field, 'ArrowDown');
  key(list, 'Home');
  key(list, 'Enter');
  assert.equal(game.window.document.activeElement, field);
  await flush();
  assert.deepEqual(game.calls('setUpdateSettings'), [[{ checkFrequency: 'open' }]]);
  setLang('pl');
  game.renderSettings();
  const pl = game.get('#ota-checkFrequency-list');
  assert.equal(pl.querySelector('[aria-selected=true]').dataset.value, 'open');
  assert.deepEqual([...pl.children].map(option => option.querySelector('span').textContent),
    ['Przy otwarciu Lexlinga', 'Także co 1 h', 'Także co 6 h', 'Także co 24 h']);
  assert.equal(game.get('[data-ota-field=waitForUpdates] strong').textContent, 'Czekaj 2 h na nowe wersje X.Y Lexlinga i aktualizacje aplikacji Android');
  assert.equal(game.get('.ota-check-state [data-ota-action=check]').textContent, 'Sprawdź teraz');
});

test('3A waits for the language chooser and the end of a game, then only Recommended saves the defaults', async () => {
  const updateSettings = { ...prefs, checkFrequency: '24h', smallFixes: false, setupAnswered: false,
    checkFrequencies: ['open', '1h', '6h', '24h'] };
  const game = await boot({ hash: '#/game', snapshot: { updateSettings } });
  let setupReady = false;
  void game.ui.otaSetupReady().then(() => { setupReady = true; });
  store.settings.waitForUpdates = false;
  try {
    await game.ready();
    assert.equal(game.get('dialog'), null);
    assert.deepEqual(game.calls('setUpdateSettings'), []);
    assert.deepEqual(game.calls('setSafeToInterrupt'), [[{ safe: false }]]);

    const language = game.window.document.createElement('dialog');
    game.window.document.body.append(language);
    language.showModal();
    await game.navigate('#/');
    assert.equal(game.get('.ota-setup'), null);
    assert.equal(setupReady, false);
    language.close();
    language.remove();
    setLang('pl');
    await game.emit();
    const dialog = game.get('.ota-setup[open]');
    assert.equal(dialog.querySelector('h2').textContent, 'Aktualizacje');
    assert.match(dialog.textContent, /Lexling sprawdza aktualizacje przy otwarciu/);
    assert.deepEqual([...dialog.querySelectorAll('button')].map(button => button.textContent), ['Zalecane', 'Ustaw']);
    assert.equal(dialog.dispatchEvent(new game.window.Event('cancel', { cancelable: true })), false);
    assert.deepEqual(game.calls('setUpdateSettings'), []);
    game.click('[data-ota-action=recommended]');
    await flush();
    assert.deepEqual(game.calls('setUpdateSettings'), [[{ ...defaults, waitForUpdates: false, setupAnswered: true }]]);
    assert.equal(game.state.updateSettings.checkFrequency, 'open');
    await game.emit();
    assert.equal(game.get('dialog'), null);
    assert.equal(setupReady, true);
  } finally { store.settings.waitForUpdates = true; }
});

test('older shells omit unsupported OTA settings and Recommended uses a supported frequency', async () => {
  const { waitForUpdates, ...olderSettings } = prefs;
  const game = await boot({ snapshot: { updateSettings: { ...olderSettings, setupAnswered: false } } });
  await game.ready();
  game.click('[data-ota-action=recommended]');
  await flush();
  const { waitForUpdates: delay, ...recommended } = defaults;
  assert.deepEqual(game.calls('setUpdateSettings'), [[{ ...recommended, checkFrequency: '6h', setupAnswered: true }]]);
  game.renderSettings();
  assert.equal(game.get('[data-ota-field=waitForUpdates]').hidden, true);
  assert.equal(game.get('[data-ota-group=notifications]').hidden, true);
  assert.equal(game.get('[data-ota-field=checkFrequency] option[value=open]'), null);
  assert.equal(game.get('dialog'), null);
});

test('answered policies skip setup and keep their settings', async () => {
  const updateSettings = { ...prefs, smallFixes: false, mobileLimitMb: 0, updateNotifications: false, waitForUpdates: false };
  const game = await boot({ snapshot: { updateSettings } });
  await game.ready();
  assert.deepEqual(game.calls('setUpdateSettings'), []);
  assert.deepEqual(game.state.updateSettings, updateSettings);
  assert.equal(game.get('dialog'), null);
});

for (const completion of ['editing a preference', 'collapsing Updates', 'leaving Settings']) {
  test('Configure opens Updates and completes setup only after ' + completion, async () => {
    const updateSettings = { ...prefs, smallFixes: false, setupAnswered: false };
    const game = await boot({ snapshot: { updateSettings } });
    let setupReady = false;
    void game.ui.otaSetupReady().then(() => { setupReady = true; });
    await game.ready();
    game.click('[data-ota-action=configure]');
    await flush();
    assert.equal(game.window.location.hash, '#/settings');
    assert.equal(game.get('dialog'), null);
    const root = game.get('#root');
    const section = game.window.document.createElement('details');
    let scrolled = false;
    section.scrollIntoView = () => { scrolled = true; };
    root.before(section);
    section.append(root);
    game.renderSettings();
    assert.equal(section.open, true);
    await game.frame();
    assert.equal(scrolled, true);
    assert.deepEqual(game.calls('setUpdateSettings'), []);
    assert.equal(game.state.updateSettings.setupAnswered, false);
    assert.equal(setupReady, false);

    if (completion === 'editing a preference') {
      game.click('[data-ota-field=majorUpdates] button');
    } else if (completion === 'collapsing Updates') {
      section.open = false;
      section.dispatchEvent(new game.window.Event('toggle'));
    } else {
      await game.navigate('#/');
    }
    await flush();
    const patch = completion === 'editing a preference' ? { majorUpdates: true, setupAnswered: true } : { setupAnswered: true };
    assert.deepEqual(game.calls('setUpdateSettings'), [[patch]]);
    assert.deepEqual(game.state.updateSettings, { ...updateSettings, ...patch });
    assert.equal(setupReady, true);
    await game.navigate('#/');
    assert.deepEqual(game.calls('setUpdateSettings'), [[patch]]);
    assert.equal(game.get('dialog'), null);
  });
}

test('a failed Recommended save leaves the choices open and allows a retry', async () => {
  const updateSettings = { ...prefs, setupAnswered: false };
  let fail = true;
  const game = await boot({ snapshot: { updateSettings }, overrides: {
    setUpdateSettings: patch => {
      if (fail) throw new Error('disk full');
      return (game.state.updateSettings = { ...game.state.updateSettings, ...patch });
    },
  } });
  await game.ready();
  game.click('[data-ota-action=recommended]');
  await flush();
  assert.equal(game.state.updateSettings.setupAnswered, false);
  assert.ok(game.get('dialog[open] [data-ota-setup-error]').textContent);
  assert.equal(game.get('[data-ota-action=configure]').disabled, false);
  fail = false;
  game.click('[data-ota-action=recommended]');
  await flush();
  assert.equal(game.state.updateSettings.setupAnswered, true);
  assert.equal(game.get('dialog'), null);
});

test('effective theme, language and accent are forwarded after readiness and on change', async () => {
  const game = await boot({ snapshot: { available } });
  assert.equal(game.calls('setUiTheme').length, 0);
  await game.ready();
  assert.deepEqual(game.calls('setUiTheme'), [[{ theme: 'dark', lang: 'en', accent: '#DB5126' }]]);
  game.html.style.setProperty('--accent', '#B6C3D4');
  await flush();
  assert.deepEqual(game.calls('setUiTheme').at(-1), [{ theme: 'dark', lang: 'en', accent: '#B6C3D4' }]);
  game.html.dataset.theme = 'light';
  game.html.style.setProperty('--accent', '#49566A');
  setLang('pl');
  await flush();
  assert.deepEqual(game.calls('setUiTheme').at(-1), [{ theme: 'light', lang: 'pl', accent: '#49566A' }]);
  await game.emit();
  assert.equal(game.get('.ota-banner strong').textContent, 'Aktualizacja · Lexling 9.1.0 · 1,0 MB');
  assert.equal(game.get('.ota-banner [data-ota-action=offer]').textContent, 'Pobierz aktualizację');
});

let passed = 0;
for (const [name, run] of tests) {
  try { await run(); passed++; }
  catch (error) { console.error('✗ ' + name, error); }
  finally { activeWindow?.close(); activeWindow = null; }
}
console.log(`OTA UI: ${passed} passed, ${tests.length - passed} failed`);
if (passed !== tests.length) process.exitCode = 1;
