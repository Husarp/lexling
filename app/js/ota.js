import { VERSION } from './version.js';
import { t, esc, dateTime, checkTime } from './i18n.js';
import { settings, saveSettings } from './store.js';
import { newer, WHATS_NEW_NOTICE_MS } from './whatsnew.js';
import { CLOSE_ICON } from './close-icon.js';
import { defaults, isNewShell, offers, selectFlow, failureStatus, noticeKey, sizeText, amountText, speedText, failureKind, checkStatus, apkDownloadNote, connectionNoticeDue } from './ota-logic.js';

import { animateNotice } from './notice.js';

const plugin = () => typeof window !== 'undefined' && window.Capacitor?.getPlatform?.() === 'android'
  ? window.Capacitor.Plugins?.Ota : null;
export const otaActive = () => !!plugin();

const events = ['updateStateChanged', 'updateAvailable', 'updateStaged', 'updated', 'rolledBack', 'shellUpdateReady', 'updateSettingsChanged'];
const hourlyFrequencies = ['1h', '6h', '24h'];
const button = (action, label, style = 'outline') =>
  `<button type="button" class="btn btn-${style}" data-ota-action="${action}">${label}</button>`;
const icons = {
  download: '<path d="M12 3v12m-5-5 5 5 5-5M5 16v4h14v-4"/>',
  ready: '<path d="m5 12 4 4L19 6"/>',
  installing: '<path d="M20 11a8 8 0 1 0-2 6m2-12v6h-6"/>',
  rollback: '<path d="M9 5l-5 5 5 5m-5-5h10a5 5 0 0 1 0 10"/>',
  warning: '<path d="M12 5v9m0 4h.01"/>',
  settings: '<path d="m9.5 3-.5 2a7.5 7.5 0 0 0-2 1.2l-2-.6-2 3.4L4.5 10a7.5 7.5 0 0 0 0 4L3 15l2 3.4 2-.6A7.5 7.5 0 0 0 9 19l.5 2h5l.5-2a7.5 7.5 0 0 0 2-1.2l2 .6 2-3.4-1.5-1a7.5 7.5 0 0 0 0-4L21 9l-2-3.4-2 .6A7.5 7.5 0 0 0 15 5l-.5-2z"/><circle cx="12" cy="12" r="3"/>',
};
const iconMarkup = name => `<svg class="ota-icon" viewBox="0 0 24 24" aria-hidden="true">${icons[name] || ''}</svg>`;
const progressMarkup = () => `<div class="ota-progress" hidden>
  <progress max="100" aria-label="${t('ota.progress')}"></progress>
  <span class="ota-progress-track" aria-hidden="true"></span>
  <span data-ota-transfer></span><p data-ota-keep-playing>${t('ota.keepPlaying')}</p></div>`;
const updateName = item => t(
  item.channel === 'combined' ? 'ota.combinedName' : item.channel === 'shell' ? 'ota.shellName' : 'ota.webName',
  { v: item.version, web: item.webVersion },
);
const apkNote = item => item.phase !== 'available' ? ''
  : item.channel === 'shell' ? apkDownloadNote(item.size)
    : item.channel === 'combined' ? apkDownloadNote(item.apkSize ?? (item.estimatedSize ? undefined : item.size)) : '';
const actionText = item => item.phase === 'ready' ? t('ota.installRestart') : t('ota.get', { v: updateName(item) });
const checkFrequencies = values => Array.isArray(values?.checkFrequencies) && values.checkFrequencies.includes('open')
  ? ['open', ...hourlyFrequencies] : hourlyFrequencies;
const frequencyValue = (value, frequencies) => {
  if (frequencies.includes(value)) return value;
  return value !== 'manual' && frequencies.includes(defaults.checkFrequency) ? defaults.checkFrequency : '6h';
};
const route = () => window.location.hash.replace(/^#\/?/, '').split('/')[0];
const gameOnScreen = () => ['game', 'host', 'join', 'online'].includes(route());

function selectOptions(key, values) {
  return values.map(value => {
    const title = key === 'checkFrequency' ? t('ota.frequency.' + value)
      : value === -1 ? t('ota.noLimit') : value === 0 ? t('ota.never') : t('ota.mb', { n: value });
    return `<option value="${value}">${title}</option>`;
  }).join('');
}

function controlsMarkup() {
  const select = (key, values, shortLabel) => `<label class="ota-select" data-ota-field="${key}">
    <span>${t('ota.' + (shortLabel || key))}</span>
    <select class="input" aria-label="${t('ota.' + key)}">${selectOptions(key, values)}</select></label>`;
  const switches = keys => keys.map(key => {
    const label = t(key === 'waitForUpdates' ? 'ota.verifiedReleases' : 'ota.' + key);
    return `<div class="row ota-control" data-ota-field="${key}"><strong class="row-text">${label}</strong>
      <button type="button" class="toggle" role="switch" aria-label="${label}"></button></div>`;
  }).join('');
  return `${select('checkFrequency', hourlyFrequencies)}
    ${settingsGroup('automatic', switches(['smallFixes', 'majorUpdates', 'shellUpdates']))}
    ${settingsGroup('notifications', switches(['updateNotifications', 'waitForUpdates']))}
    ${settingsGroup('limits', `<div class="ota-limits">
      ${select('wifiLimitMb', [5, 20, 50, 100, -1], 'wifi')}
      ${select('mobileLimitMb', [0, 5, 20, 50, -1], 'mobile')}</div>
      <p class="ota-muted">${t('ota.limitNote')}</p>`)}`;
}

const settingsGroup = (title, contents) => `<section class="ota-group" data-ota-group="${title}">
  <h3>${t('ota.group.' + title)}</h3>${contents}</section>`;

function paintControls(container, values, disabled) {
  for (const row of container.querySelectorAll('[data-ota-field]')) {
    const key = row.dataset.otaField;
    row.hidden = ['updateNotifications', 'waitForUpdates'].includes(key) && typeof values?.[key] !== 'boolean';
    const control = row.querySelector('button, select');
    if (control.matches('button')) {
      const on = values?.[key] === true;
      control.classList.toggle('on', on);
      control.setAttribute('aria-checked', on);
    } else {
      let value = values?.[key];
      if (key === 'checkFrequency') {
        const frequencies = checkFrequencies(values);
        if (control.options.length !== frequencies.length) control.innerHTML = selectOptions(key, frequencies);
        value = frequencyValue(value, frequencies);
      }
      if (control.value !== String(value ?? '')) control.value = value ?? '';
    }
    control.disabled = disabled || !values;
  }
}

function controlChange(target) {
  const control = target.closest('[data-ota-field] button, [data-ota-field] select');
  if (!control) return null;
  const key = control.closest('[data-ota-field]').dataset.otaField;
  return { [key]: control.matches('button') ? control.getAttribute('aria-checked') !== 'true'
    : key === 'checkFrequency' ? control.value : Number(control.value) };
}

function setText(element, text) {
  if (element.textContent !== text) element.textContent = text;
}

const transferTextAt = new WeakMap();
function paintProgress(container, item) {
  const wrap = container.querySelector('.ota-progress');
  wrap.hidden = item?.phase !== 'downloading';
  if (wrap.hidden) {
    transferTextAt.delete(wrap);
    return;
  }
  const { done, total, speed } = item.transfer || {};
  const bar = wrap.querySelector('progress');
  if (total >= 0) bar.value = total === 0 ? 100 : 100 * Math.min(total, Math.max(0, done || 0)) / total;
  else bar.removeAttribute('value');
  const track = wrap.querySelector('.ota-progress-track');
  track.style.setProperty('--progress', bar.value / 100);
  const key = noticeKey('downloading', item.version, item.channel, item.versionCode, item.webVersion);
  const previous = transferTextAt.get(wrap);
  const now = performance.now();
  // Owner, 2026-12-01: move the bar with each report and keep the transfer text steady.
  if (key !== previous?.key || now >= previous.next || (done > 0 && !previous.started) || bar.value === 100) {
    const percent = bar.hasAttribute('value') ? Math.floor(bar.value) + '%' : '';
    setText(wrap.querySelector('[data-ota-transfer]'), [percent, amountText(done, total), speedText(speed)].filter(Boolean).join(' · '));
    transferTextAt.set(wrap, { key, next: now + 1000, started: done > 0 });
  }
  bar.setAttribute('aria-label', t('ota.progress'));
  setText(wrap.querySelector('[data-ota-keep-playing]'), t('ota.keepPlaying'));
}

function versionLine(channel, state) {
  const dates = state[channel + 'Timestamps'];
  const version = channel === 'web' ? t('ota.webName', { v: state.webVersion })
    : t('ota.appVersion', { v: state.shellVersion, api: state.shellApi });
  const times = ['publishedAt', 'availableAt', 'downloadedAt', 'installedAt'].filter(key => dates?.[key] > 0)
    .map(key => t('ota.date.' + key, { d: dateTime(dates[key]) }));
  return `<div class="row"><div class="row-text"><strong>${esc(version)}</strong>${times.length ? `<span>${esc(times.join(' · '))}</span>` : ''}</div></div>`;
}

function mount(ota) {
  const doc = window.document;
  const html = doc.documentElement;
  let panel, versions, banner, bannerKey, shown;
  let launch, state, unavailable = false, pendingRefresh, refreshAgain = false;
  let flow, request, actionBusy = false, actionMessage = '', messageTimer, updatedTimer;
  let requestedAt = 0, retryNotice, claiming = false, claimAttempted = false, checkBusy = false;
  let staleNotice, claimingStale = false;
  let updateNotice, rollbackNotice, releaseNotes, shellUpgrade, firstSnapshot = true;
  let savedTheme, themeTask, safeSent, safeTask;
  let saving, policyRevision = 0, saveError = false;
  let setup, setupChosen = false, configuring = false, openPanel = false;
  let resolveSetupReady;
  const setupReady = new Promise(resolve => { resolveSetupReady = resolve; });

  const dismissed = new Set();
  const read = (key, session = false) => {
    try { return (session ? window.sessionStorage : window.localStorage).getItem(key); }
    catch { return null; }
  };
  const write = (key, value, session = false) => {
    try { (session ? window.sessionStorage : window.localStorage).setItem(key, value); }
    catch { /* storage blocked */ }
  };
  const dismissal = key => 'lx.ota.dismiss:' + key;
  const isDismissed = key => dismissed.has(key) || read(dismissal(key)) === '1';
  const dismiss = key => { dismissed.add(key); write(dismissal(key), '1'); };
  let checkClaimed = read('lx.ota.checkClaimed', true) === '1';

  function nativeAwait(label, action, ms = 3000) {
    if (window.LXStartup?.bounded) return window.LXStartup.bounded('OTA ' + label, action, ms);
    let timer;
    const deadline = new Promise((_, reject) => {
      timer = window.setTimeout(() => reject(new Error('OTA ' + label + ' timed out')), ms);
    });
    return Promise.race([Promise.resolve().then(action), deadline]).finally(() => window.clearTimeout(timer));
  }
  const call = (method, args, ms) => nativeAwait(method, () => args === undefined ? ota[method]() : ota[method](args), ms);

  const canInterrupt = () => !gameOnScreen();
  function syncSafety() {
    if (!state) return Promise.resolve();
    if (safeTask) return safeTask.then(syncSafety);
    const safe = canInterrupt();
    if (safeSent === safe) return Promise.resolve();
    safeTask = call('setSafeToInterrupt', { safe }).then(() => { safeSent = safe; }).finally(() => { safeTask = null; });
    return safeTask.then(() => syncSafety());
  }

  function syncTheme() {
    if (!launch || themeTask) return;
    const theme = html.dataset.theme === 'light' ? 'light' : 'dark';
    const lang = html.lang === 'pl' ? 'pl' : 'en';
    const accent = window.getComputedStyle(html).getPropertyValue('--accent').trim() || '#DB5126';
    const appearance = theme + ':' + lang + ':' + accent;
    if (savedTheme === appearance) return;
    savedTheme = appearance;
    themeTask = call('setUiTheme', { theme, lang, accent }).catch(() => {}).finally(() => {
      themeTask = null;
      syncTheme();
    });
  }

  function say(key) {
    actionMessage = key;
    window.clearTimeout(messageTimer);
    messageTimer = window.setTimeout(() => { actionMessage = ''; paint(); }, 5000);
    paint();
  }

  async function activate(item) {
    if (!item || actionBusy || item.needsShell) return;
    if (item.phase === 'ready' && !canInterrupt()) return say('finishGame');
    actionBusy = true;
    request = {
      channel: item.channel, version: item.version, versionCode: item.versionCode, webVersion: item.webVersion,
      phase: item.phase === 'ready' ? 'installing' : 'downloading',
      transfer: { done: 0, total: item.estimatedSize ? undefined : item.size },
      baseline: failureStatus(state, item.channel), until: Date.now() + (item.phase === 'ready' ? 60000 : 6000),
    };
    paint();
    const combined = { versionCode: item.versionCode, webVersion: item.webVersion };
    try {
      if (item.phase === 'ready') {
        await syncSafety();
        if (!canInterrupt()) { request = null; return say('finishGame'); }
        if (item.channel === 'combined') await call('installCombined', combined, 60000);
        else await call(item.channel === 'web' ? 'restart' : 'installShell', undefined, item.channel === 'shell' ? 60000 : 3000);
        if (request) request.until = Date.now() + 6000;
      } else {
        if (item.channel === 'combined') await call('downloadCombined', combined);
        else await call(item.channel === 'web' ? 'download' : 'downloadShell', { downloadOnly: true });
      }
    } catch { request = null; say('actionFailed'); }
    finally { actionBusy = false; void refresh(); }
  }

  async function check() {
    if (!state || checkBusy) return;
    checkBusy = true;
    retryNotice = null;
    if (!checkClaimed) claimAttempted = false;
    paint();
    try { await call('check'); requestedAt = Date.now(); }
    catch { say('actionFailed'); }
    finally { checkBusy = false; void refresh(); }
  }

  async function claimCheckNotice() {
    if (doc.hidden || checkClaimed || claiming || claimAttempted || !state.updateChecks?.noticePending) return;
    claiming = true;
    claimAttempted = true;
    try {
      const failure = await call('claimCheckNotice', { token: launch.token });
      if (!failure?.message && !failure?.code) return;
      const kind = failureKind(failure.code, failure.message);
      if (kind === 'offline') return;
      const manual = requestedAt && Date.now() - requestedAt < 120000;
      const quiet = kind === 'blocked' && !manual;
      if (quiet) {
        if (!read('lx.ota.firstSeenAt')) write('lx.ota.firstSeenAt', String(Date.now()));
        if (!connectionNoticeDue(state.updateChecks, {
          shownAt: Number(read('lx.ota.connectionNoticeAt')) || 0, firstSeenAt: Number(read('lx.ota.firstSeenAt')) || 0,
        })) return;
        write('lx.ota.connectionNoticeAt', String(Date.now()));
      }
      checkClaimed = true;
      write('lx.ota.checkClaimed', '1', true);
      retryNotice = { type: 'retry', kind, quiet, version: VERSION };
      paint();
    } catch { claimAttempted = false; }
    finally { claiming = false; }
  }

  async function claimStaleNotice() {
    if (doc.hidden || !canInterrupt() || claimingStale || staleNotice || !state?.updateChecks?.stalePending
      || (shown && !['available', 'ready'].includes(shown.type))) return;
    claimingStale = true;
    try {
      const result = await call('claimCheckNotice', { token: launch.token, stale: true });
      const since = result?.staleSince;
      if (!since || since !== state.updateChecks?.staleSince) return;
      staleNotice = { type: 'stale', key: 'stale-check:' + since, version: VERSION, since };
      paint();
    } catch { /* retry when the next state arrives */ }
    finally { claimingStale = false; }
  }

  function trackRelease(current) {
    const rolled = current.rolledBack;
    if (rolled?.from && rolled.to === VERSION) {
      const key = noticeKey('rollback', rolled.from, 'web');
      if (!isDismissed(key)) rollbackNotice = { ...rolled, type: 'rollback', key };
    }
    const update = current.updated?.to === VERSION ? current.updated : null;
    const { shellVersion, runningShellVersionCode: versionCode } = current;
    let webUpgrade = !!update;
    if (firstSnapshot) {
      let oldShell;
      try { oldShell = JSON.parse(read('lx.ota.appVersion')); } catch { /* old entry */ }
      shellUpgrade = oldShell && isNewShell({
        shellVersion: oldShell.version, runningShellVersionCode: oldShell.versionCode,
      }, shellVersion, versionCode);
      webUpgrade ||= !!settings.seenVersion && newer(VERSION, settings.seenVersion);
      if (shellVersion) write('lx.ota.appVersion', JSON.stringify({ version: shellVersion, versionCode }));
      firstSnapshot = false;
    }
    webUpgrade &&= rolled?.to !== VERSION;
    const key = webUpgrade ? noticeKey('updated', VERSION) : noticeKey('updated', shellVersion, 'shell', versionCode);
    if ((webUpgrade || shellUpgrade) && !isDismissed(key)) {
      updateNotice = {
        type: 'updated', key, channel: webUpgrade ? (shellUpgrade ? 'combined' : 'web') : 'shell',
        version: shellUpgrade ? shellVersion : VERSION, webVersion: VERSION, versionCode,
      };
      if (webUpgrade && shellUpgrade) dismiss(noticeKey('updated', shellVersion, 'shell', versionCode));
    }
    const notes = update?.notes || (shellUpgrade && current.shellNotes);
    const version = update ? VERSION : shellVersion;
    if (notes && (releaseNotes?.version !== version || releaseNotes.notes !== notes)) {
      releaseNotes = { version, notes };
      write('lx.ota.releaseNotes', JSON.stringify(releaseNotes));
    }
  }

  function refresh() {
    if (!launch || doc.hidden) return Promise.resolve();
    if (pendingRefresh) { refreshAgain = true; return pendingRefresh; }
    const policy = policyRevision;
    pendingRefresh = call('getState').then(current => {
      // The old page can still be on screen during a restart. Its Installing notice
      // stays up until the native handoff, even if the bridge already has a new token.
      if (current?.token !== launch.token || current.webVersion !== VERSION) return;
      if (!current.updateChecks?.noticePending) claimAttempted = false;
      if (staleNotice && staleNotice.since !== current.updateChecks?.staleSince) staleNotice = null;
      state = policy === policyRevision ? current : { ...current, updateSettings: state.updateSettings };
      trackRelease(state);
      paint();
      void claimCheckNotice();
    }).catch(() => { if (!state) resolveSetupReady(); }).finally(() => {
      pendingRefresh = null;
      if (refreshAgain) { refreshAgain = false; void refresh(); }
    });
    return pendingRefresh;
  }

  function nextBanner() {
    if (!state || doc.hidden) return null;
    const canOffer = canInterrupt() && flow?.phase !== 'installing' && flow?.phase !== 'downloading';
    const queued = [
      flow?.phase === 'installing' && { ...flow, type: 'installing' },
      actionMessage && { type: 'message', kind: actionMessage, version: VERSION },
      rollbackNotice, updateNotice,
      flow?.phase === 'downloading' && { ...flow, type: 'downloading' },
      retryNotice,
      canOffer && failureStatus(state) && { type: 'failed', version: flow?.version || VERSION, channel: flow?.channel },
      canOffer && staleNotice && !staleNotice.dismissed && staleNotice,
      ...(canOffer ? currentOffers().map(item => ({ ...item, type: item.phase })) : []),
    ];
    for (const item of queued) {
      if (!item) continue;
      const subtype = item.type === 'message' || item.type === 'retry' ? ':' + item.kind : '';
      item.key ||= noticeKey(item.type + subtype, item.version, item.channel, item.versionCode, item.webVersion);
      if (item.key === shown?.key || !isDismissed(item.key)) return item;
    }
    return null;
  }

  function dismissBanner() {
    if (!shown) return;
    if (shown.type === 'stale') staleNotice.dismissed = true;
    else dismiss(shown.key);
    if (shown.type === 'updated') { updateNotice = null; window.clearTimeout(updatedTimer); }
    if (shown.type === 'rollback') rollbackNotice = null;
    if (shown.type === 'retry') retryNotice = null;
    if (shown.type === 'message') actionMessage = '';
    shown = null;
    paint();
  }

  function paintNotice(item) {
    let label, note = '', action = '', icon = 'warning';
    const args = { v: updateName(item) };
    if (item.type === 'ready' || item.type === 'available') {
      icon = item.type === 'ready' ? 'ready' : 'download';
      if (item.needsShell) {
        label = t('ota.appRequired');
        note = t('ota.needsApp');
        action = button('details', t('ota.details'), 'primary');
      } else {
        label = t(item.type === 'ready' ? 'ota.ready' : 'ota.updateVersion', args);
        note = apkNote(item);
        const size = item.type === 'available' && item.channel !== 'shell' && !item.estimatedSize
          && !(item.channel === 'combined' && (item.apkSize ?? item.size) === item.size) && sizeText(item.size);
        if (size) label += ' · ' + size;
        action = button('offer', t(item.type === 'available' ? 'ota.download' : 'ota.installRestart'), 'primary');
      }
    } else if (item.type === 'updated') {
      icon = 'ready';
      label = t('ota.updated', args);
      action = `<a class="ota-notice-link" data-ota-news href="#/whatsnew">${t('ota.whatsNew')} <span aria-hidden="true">→</span></a>`;
    } else if (item.type === 'rollback') {
      icon = 'rollback';
      label = t('ota.rollback', { v: item.to });
      note = t('ota.rollbackNote', { v: item.from });
      action = button('logs', t('ota.rollbackDetails'), 'primary');
    } else if (item.type === 'retry') {
      label = t(item.quiet ? 'ota.connectionQuiet' : 'ota.check.' + item.kind);
      if (item.quiet) note = t('ota.connectionQuietNote');
      else if (item.kind === 'blocked') note = t('ota.blockedHint');
      action = button('check', t('ota.retry'), 'primary');
    } else if (item.type === 'stale') {
      label = t('ota.staleCheck');
    } else if (item.type === 'message') {
      label = t('ota.' + item.kind);
      if (item.kind === 'finishGame') note = t('ota.finishGameNote');
    } else if (item.type === 'failed') {
      label = t('ota.failed');
      note = t('ota.failedNote');
      action = button('details', t('ota.details'), 'primary');
    } else {
      icon = item.type === 'installing' ? 'installing' : 'download';
      label = t('ota.' + item.type, args);
    }
    banner.querySelector('svg').innerHTML = icons[icon];
    setText(banner.querySelector('strong'), label);
    setText(banner.querySelector('[data-ota-note]'), note);
    const actions = banner.querySelector('[data-ota-notice-action]');
    if (actions.otaMarkup !== action) { actions.otaMarkup = action; actions.innerHTML = action; }
    const close = banner.querySelector('.ota-dismiss');
    close.hidden = item.type === 'installing';
    close.setAttribute('aria-label', t('ota.dismiss'));
  }

  function paintBanner() {
    const item = nextBanner();
    if (!item) {
      if (bannerKey) animateNotice(banner, false, () => { banner.hidden = true; });
      shown = null; bannerKey = null;
      return;
    }
    if (!banner) {
      banner = doc.createElement('aside');
      banner.className = 'ota-banner';
      banner.hidden = true;
      // Keep the banner and progress nodes mounted across phases (owner, 2026-11-26).
      banner.innerHTML = `<span class="ota-symbol" aria-hidden="true"><svg viewBox="0 0 24 24"></svg></span>
        <div class="ota-notice-body"><strong role="status"></strong><p class="ota-muted" data-ota-note></p>
        ${progressMarkup()}<div data-ota-notice-action></div></div>
        <button type="button" class="close-button ota-dismiss" data-ota-action="dismiss">${CLOSE_ICON}</button>`;
      banner.addEventListener('click', event => {
        const action = event.target.closest('button')?.dataset.otaAction;
        if (event.target.closest('[data-ota-news]')) {
          window.location.hash = '#/whatsnew';
          dismissBanner();
        }
        if (action === 'dismiss') dismissBanner();
        if (action === 'offer') void activate(shown);
        if (action === 'check') void check();
        if (action === 'details') showSettings();
        if (action === 'logs') void call('logs').catch(() => say('actionFailed'));
      });
      doc.body.append(banner);
    }
    const entering = !bannerKey;
    const identity = item.key + ':' + html.lang + ':' + item.version
      + (item.type === 'available' ? ':' + [item.size, item.apkSize, item.estimatedSize, item.needsShell].join(':') : '');
    if (identity !== bannerKey) {
      paintNotice(item);
      banner.dataset.notice = item.type;
      bannerKey = identity;
    }
    shown = item;
    banner.hidden = false;
    if (entering) animateNotice(banner, true);
    paintProgress(banner, item);
    if (item.type === 'rollback') dismiss(item.key);
    if (item.type === 'updated' && !isDismissed(item.key)) {
      dismiss(item.key);
      if (!settings.seenVersion || newer(VERSION, settings.seenVersion)) {
        settings.seenVersion = VERSION;
        saveSettings();
      }
      updatedTimer = window.setTimeout(() => { updateNotice = null; paint(); }, WHATS_NEW_NOTICE_MS);
    }
  }

  function paintPanel() {
    if (!panel?.isConnected) { panel = null; return; }
    const values = state?.updateSettings;
    paintControls(panel, saving ? { ...values, ...saving } : values, !!saving);
    const find = selector => panel.querySelector(selector);
    const notifications = find('[data-ota-group=notifications]');
    notifications.hidden = !notifications.querySelector('.ota-control:not([hidden])');
    const checkButton = find('[data-ota-action="check"]');
    checkButton.disabled = !state || checkBusy;
    const get = find('[data-ota-action="offer"]');
    const item = panelOffer();
    get.hidden = !item;
    if (item) setText(get, actionText(item));
    else get.textContent = '';
    const status = state && checkStatus(state, requestedAt);
    const label = unavailable ? t('ota.unavailable') : checkBusy ? t('ota.check.checking')
      : status ? t('ota.check.' + status.kind, { v: status.item ? updateName(status.item) : '' }) : '';
    const time = status?.last ? t(status.previousSuccess ? 'ota.lastSuccess' : 'ota.checkedAt', { d: checkTime(status.last) }) : '';
    setText(find('[data-ota-check]'), label);
    setText(find('[data-ota-check-time]'), time);
    const checkState = find('.ota-check-state');
    const kind = unavailable ? 'warning' : checkBusy ? 'checking' : status?.kind;
    const symbol = kind ? { upToDate: 'ready', checking: 'installing', available: 'download', neverChecked: '' }[kind] ?? 'warning' : '';
    checkState.dataset.check = symbol;
    const icon = checkState.querySelector('.ota-icon');
    const checkIcon = icons[symbol] || '';
    if (icon.otaMarkup !== checkIcon) { icon.otaMarkup = checkIcon; icon.innerHTML = checkIcon; }
    setText(find('[data-ota-feedback]'), saveError ? t('ota.saveFailed')
      : actionMessage ? t('ota.' + actionMessage)
      : flow?.phase === 'installing' ? t('ota.installing', { v: updateName(flow) })
        : state && failureStatus(state) ? t('ota.actionFailed') : '');
    const requires = state && currentOffers().find(offer => offer.needsShell);
    setText(find('[data-ota-needs-app]'), requires ? t('ota.needsApp') : '');
    setText(find('[data-ota-apk-note]'), item ? apkNote(item) : '');
    paintProgress(panel, flow);
    const markup = state ? versionLine('web', state) + versionLine('shell', state) : '';
    if (versions.otaMarkup !== markup) { versions.otaMarkup = markup; versions.innerHTML = markup; }
  }

  function panelOffer() {
    if (!state || actionBusy || flow?.phase === 'installing' || flow?.phase === 'downloading') return null;
    return currentOffers().find(item => !item.needsShell);
  }

  function currentOffers() {
    const items = offers(state);
    if (flow?.phase === 'ready') return [flow, ...items.filter(item => item.channel !== flow.channel || item.phase !== flow.phase)];
    // Older shells can expose a prerequisite while briefly omitting their APK during a check.
    if (state.busy && state.status === 'Checking…' && ['shell', 'combined'].includes(shown?.channel)
      && ['available', 'ready'].includes(shown.phase) && items.length && items.every(item => item.needsShell)) return [shown];
    const waiting = items.find(item => !item.needsShell
      && noticeKey(item.phase, item.version, item.channel, item.versionCode, item.webVersion) === shown?.key);
    return waiting ? [waiting, ...items.filter(item => item !== waiting)] : items;
  }

  function showSettings() {
    window.location.hash = '#/settings';
    // The Settings route can await its data index before attaching the panel.
    if (panel?.isConnected) revealPanel();
    else openPanel = true;
  }

  function revealPanel() {
    const section = panel.closest('details') || panel;
    section.setAttribute('open', '');
    // Scroll after the router resets the new screen to the top.
    window.requestAnimationFrame(() => {
      if (!section.isConnected || route() !== 'settings') return;
      section.scrollIntoView?.();
      const topbar = section.closest('.app')?.querySelector('.topbar');
      if (topbar) {
        const overlap = topbar.getBoundingClientRect().bottom - section.getBoundingClientRect().top;
        if (overlap > 0) doc.getElementById('root').scrollTop -= overlap;
      }
    });
  }

  function renderSettings(container, support, installedVersions) {
    panel = container;
    versions = installedVersions;
    panel.classList.add('ota-settings');
    panel.innerHTML = `<div class="ota-check-state">
      <div role="status">${iconMarkup()}<div><strong data-ota-check></strong><small class="ota-muted" data-ota-check-time></small></div></div>
      ${button('check', iconMarkup('installing') + t('set.check'))}</div>
      ${button('offer', '', 'primary')}
      <p class="ota-muted" data-ota-apk-note></p>
      <p class="ota-muted" data-ota-needs-app></p>
      ${progressMarkup()}<p class="ota-muted" data-ota-feedback role="status"></p>
      ${controlsMarkup()}
      <div class="ota-actions ota-links"><a class="btn btn-ghost" href="#/whatsnew">${t('ota.whatsNew')}</a>
      ${button('github', t('ota.github'), 'ghost')}</div>`;
    support.innerHTML = `<div class="row ota-actions">${button('maintenance', t('ota.maintenance'))}${button('logs', t('ota.logs'))}</div>`;
    panel.onchange = event => {
      const patch = controlChange(event.target);
      if (patch) void savePreferences(patch);
    };
    support.onclick = panel.onclick = event => {
      const patch = event.target.closest('button') && controlChange(event.target);
      if (patch) { void savePreferences(patch); return; }
      const action = event.target.closest('button')?.dataset.otaAction;
      if (action === 'check') void check();
      if (action === 'offer') void activate(panelOffer());
      const methods = { github: 'openReleases', maintenance: 'settings', logs: 'logs' };
      if (methods[action]) void call(methods[action]).catch(() => say(action === 'github' ? 'browserUnavailable' : 'actionFailed'));
    };
    if (openPanel) {
      openPanel = false;
      revealPanel();
    }
    const section = container.closest('details');
    if (section) {
      section.addEventListener('toggle', () => {
        if (section.isConnected && !section.open) finishConfiguration();
      });
    }
    paintPanel();
  }

  function finishConfiguration() {
    if (!configuring) return;
    configuring = false;
    if (state?.updateSettings?.setupAnswered === false && !saving) void savePreferences({ setupAnswered: true });
  }

  async function savePreferences(patch, recommended = false) {
    if (!state?.updateSettings || saving) return;
    if (configuring && state.updateSettings.setupAnswered === false) patch.setupAnswered = true;
    if (typeof state.updateSettings.waitForUpdates !== 'boolean') delete patch.waitForUpdates;
    if ('checkFrequency' in patch) {
      patch.checkFrequency = frequencyValue(patch.checkFrequency, checkFrequencies(state.updateSettings));
    }
    saving = patch;
    saveError = false;
    paintPanel();
    paintSetup();
    try {
      if (patch.setupAnswered) await syncSafety();
      if (recommended && state.updateSettings.setupAnswered !== false) return;
      const values = await call('setUpdateSettings', patch);
      ++policyRevision;
      state.updateSettings = { ...state.updateSettings, ...patch, ...values };
      if (typeof patch.waitForUpdates === 'boolean') {
        settings.waitForUpdates = state.updateSettings.waitForUpdates;
        saveSettings();
      }
    } catch { saveError = true; }
    finally {
      saving = null;
      paint();
      void refresh();
    }
  }

  function closeSetup() {
    setup.close();
    setup.remove();
    setup = null;
  }

  function paintSetup() {
    const unanswered = state?.updateSettings?.setupAnswered === false;
    if (setup && (!unanswered || gameOnScreen())) closeSetup();
    // Owner 2026-12-01: the name prompt follows update setup, including the Configure path.
    if (state && (!unanswered || (setupChosen && !configuring))) resolveSetupReady();
    if (!setup && unanswered && !setupChosen && !doc.hidden && !gameOnScreen()
      && !doc.querySelector('dialog[open]') && flow?.phase !== 'installing') {
      setup = doc.createElement('dialog');
      setup.className = 'game-settings ota-setup';
      setup.setAttribute('aria-labelledby', 'ota-setup-title');
      setup.setAttribute('aria-describedby', 'ota-setup-note');
      setup.innerHTML = `<div class="ota-setup-head"><span class="ota-symbol">${iconMarkup('download')}</span>
        <h2 id="ota-setup-title" tabindex="-1">${t('set.section.updates')}</h2></div>
        <p id="ota-setup-note">${t('ota.setupNote')}</p><p class="ota-muted" data-ota-setup-error role="status"></p>
        <div class="ota-actions">${button('recommended', iconMarkup('ready') + t('ota.recommended'), 'primary')}
        ${button('configure', iconMarkup('settings') + t('ota.configure'))}</div>`;
      setup.addEventListener('cancel', event => event.preventDefault());
      setup.addEventListener('keydown', event => { if (event.key === 'Escape') event.preventDefault(); });
      setup.querySelector('[data-ota-action=recommended]').onclick = () => {
        void savePreferences({ ...defaults, waitForUpdates: settings.waitForUpdates, setupAnswered: true }, true);
      };
      setup.querySelector('[data-ota-action=configure]').onclick = () => {
        setupChosen = configuring = true;
        closeSetup();
        showSettings();
      };
      doc.body.append(setup);
      setup.showModal();
      setup.querySelector('h2').focus();
    }
    if (!setup) return;
    setup.querySelectorAll('button').forEach(control => { control.disabled = !!saving; });
    setText(setup.querySelector('[data-ota-setup-error]'), saveError ? t('ota.saveFailed') : '');
  }

  function paint() {
    if (state) {
      flow = selectFlow(state, request, flow);
      if (request) request = flow?.until ? flow : null;
    }
    paintPanel();
    paintBanner();
    paintSetup();
    void claimStaleNotice();
    void syncSafety().catch(() => {});
  }

  function waitForScreen() {
    if (html.hasAttribute('data-ready')) return Promise.resolve();
    return new Promise(resolve => {
      const observer = new window.MutationObserver(() => {
        if (!html.hasAttribute('data-ready')) return;
        observer.disconnect();
        resolve();
      });
      observer.observe(html, { attributes: true, attributeFilter: ['data-ready'] });
    });
  }

  async function initialize() {
    const screen = waitForScreen();
    await Promise.all(events.map(event => {
      const subscribe = () => ota.addListener(event, () => { void refresh(); });
      return nativeAwait('listen for ' + event, subscribe).catch(() => {});
    }));
    await screen;
    await new Promise(resolve => window.requestAnimationFrame(() => window.requestAnimationFrame(resolve)));
    // A slow phone's first bridge calls can take seconds; giving up here would leave a working start unacknowledged.
    const info = await call('info', undefined, 10000);
    if (info?.webVersion !== VERSION || !info.token) throw new Error('OTA launch does not match the rendered version');
    if (!(await call('appReady', { version: VERSION, token: info.token, checkNotices: true, staleCheckNotice: true }, 10000))?.accepted) {
      throw new Error('OTA readiness was not accepted');
    }
    launch = info;
    new window.MutationObserver(syncTheme).observe(html, { attributes: true, attributeFilter: ['data-theme', 'lang', 'style'] });
    syncTheme();
    window.addEventListener('hashchange', () => {
      if (route() !== 'settings') {
        openPanel = false;
        finishConfiguration();
      }
      paint();
    });
    doc.addEventListener('visibilitychange', () => { if (!doc.hidden) void refresh(); });
    void refresh();
    window.setInterval(() => { if (!doc.hidden) void refresh(); }, 1000);
  }

  void initialize().catch(() => { unavailable = true; resolveSetupReady(); paintPanel(); });
  return {
    renderSettings,
    waitForSetup() {
      paintSetup();
      return setupReady;
    },
    releaseNotes() {
      if (releaseNotes) return releaseNotes;
      try { return JSON.parse(read('lx.ota.releaseNotes')); } catch { return null; }
    },
  };
}

const ota = plugin();
const ui = ota ? mount(ota) : null;
export const renderOtaSettings = (container, support, versions) => ui?.renderSettings(container, support, versions);
export const otaReleaseNotes = () => ui?.releaseNotes();
export const otaSetupReady = () => ui?.waitForSetup();
