// Updates (owner, 2026-09-27: "like Car Crash - checked every time the app opens or comes back; a new one shown at the
// top of the menu, dismissed with ✕ or downloaded"): the latest release on GitHub, and its file for this device - the
// APK on Android, the installer on Windows, else the release page.
import { settings, saveSettings } from './store.js';
import { VERSION, REPO } from './version.js';
import { newer, whatsnewShown, WHATS_NEW_NOTICE_MS } from './whatsnew.js';
import { otaActive } from './ota.js';
import { apkDownloadNote, updateAgeAllows } from './ota-logic.js';
export { newer } from './whatsnew.js';

// First install stays quiet; an update is acknowledged by opening What's new or closing its notice (owner, 2026-11-14).
if (!settings.seenVersion) { settings.seenVersion = VERSION; saveSettings(); }
let recentTimer;
export function recentUpdateShown() {
  if (otaActive() || !whatsnewShown(settings.seenVersion, VERSION)) return false;
  if (!recentTimer) recentTimer = window.setTimeout(() => {
    closeRecentUpdate();
    emit();
  }, WHATS_NEW_NOTICE_MS);
  return true;
}
export const closeRecentUpdate = () => {
  if (otaActive() || !whatsnewShown(settings.seenVersion, VERSION)) return;
  window.clearTimeout(recentTimer);
  recentTimer = null;
  settings.seenVersion = VERSION;
  saveSettings();
};

const EVERY = 5 * 60000;   // at most every five minutes: GitHub answers 60 unsigned checks an hour
const REMIND_AFTER = 30 * 24 * 60 * 60000;
let running = null;
let manuallyChecked = null;
let staleCheck = false, reminderVisible = false;
export function updateReminderShown() {
  if (!staleCheck || !settings.updateCheck) return false;
  if (!settings.updateReminderShown) {
    reminderVisible = settings.updateReminderShown = true;
    saveSettings();
  }
  return reminderVisible;
}
export const closeUpdateReminder = () => { reminderVisible = false; };
const firstSeenAt = version => settings.updateFirstSeen && settings.updateFirstSeen[version];
function rememberFirstSeen(version, now) {
  if (version && newer(version, VERSION) && !firstSeenAt(version)) {
    settings.updateFirstSeen = { ...settings.updateFirstSeen, [version]: now };
  }
}
if (settings.latest && !firstSeenAt(settings.latest)) {
  rememberFirstSeen(settings.latest, settings.lastCheck || Date.now());
  saveSettings();
}

// true when the check went through (or one was made just now); the menu hears 'lexling:update' when it has news
export async function checkUpdate(force = false) {
  if (otaActive() || !REPO) return false;
  if (!force && !settings.updateCheck) return false;   // Settings → Check for updates, switched off
  if (!force && Date.now() - (settings.lastCheck || 0) < EVERY) return true;
  if (!settings.lastCheck && !settings.updateCheckSince) {
    settings.updateCheckSince = Date.now();
    saveSettings();
  }
  if (!running && navigator.onLine !== false) running = (async () => {
    try {
      const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 10000);   // ~10 s (APP-STANDARDS.md)
      const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' }, signal: stop.signal });
      clearTimeout(timer);
      if (!r.ok) return false;
      const release = await r.json();
      const file = end => release.assets?.find(a => a.name.toLowerCase().endsWith(end));
      const apk = file('.apk');
      const version = (release.tag_name || '').replace(/^v/i, '');
      const now = Date.now();
      if (settings.latest !== version) manuallyChecked = null;
      rememberFirstSeen(version, now);
      settings.latest = version;
      settings.latestPublishedAt = Date.parse(release.published_at) || null;
      settings.latestFiles = { apk: apk?.browser_download_url || '', apkSize: apk?.size, exe: file('.exe')?.browser_download_url || '' };
      settings.lastCheck = now;
      settings.updateReminderShown = staleCheck = reminderVisible = false;
      saveSettings();
      return true;
    } catch { return false; } finally { running = null; }
  })();
  const checked = running ? await running : false;
  if (checked) {
    if (force) manuallyChecked = settings.latest;
    emit();
  } else {
    staleCheck = Date.now() - (settings.lastCheck || settings.updateCheckSince) > REMIND_AFTER;
    if (staleCheck) emit();
  }
  return checked;
}

// A release that was too new at the last check needs a fresh look at the channel.
export const updateWaiting = () => !otaActive() && !!REPO && !!settings.latest && newer(settings.latest, VERSION) &&
  updateAgeAllows(settings.waitForUpdates !== false, settings.latestPublishedAt, firstSeenAt(settings.latest),
    Math.min(settings.lastCheck || Date.now(), Date.now()), manuallyChecked === settings.latest);
// the menu's banner: a newer version, while Check for updates is on. ✕ hides it until Lexling next starts (owner,
// 2026-09-27): coming back from another app keeps it hidden; a fresh start - closed, or closed by the phone - shows it
let closed = null;
export const closeUpdate = () => { closed = settings.latest; };
export const updateShown = () => updateWaiting() && !!settings.updateCheck && closed !== settings.latest;

const platform = () => window.Capacitor?.getPlatform?.() === 'android' ? 'android' : window.pywebview ? 'windows' : 'web';
const updateUrl = () => (platform() === 'android' && settings.latestFiles?.apk) || (platform() === 'windows' && settings.latestFiles?.exe)
  || `https://github.com/${REPO}/releases/latest`;

export const legacyApkNote = () => platform() === 'android' && settings.latestFiles?.apk
  ? apkDownloadNote(settings.latestFiles.apkSize) : '';

// Getting it (APP-STANDARDS.md; owner, 2026-09-27 - the same as Reckless Driving 3.35.0): on Android Lexling downloads
// the APK itself (the progress here) and hands it to Android's installer itself. That needs "install unknown apps" for
// Lexling, once: the first time Android's settings screen for it opens, and coming back from there carries on by itself.
// (0.57.0 used Android's download service and the phone's Downloads: on a phone behind a firewall it never started, and
// it still needed the same permission, for the Files app.) Windows: the desktop app downloads the installer and runs it.
// A browser: the release page.
// Owner, 2026-12-01: poll one bridge request at a time, at most ten times per second.
const PROGRESS_INTERVAL = 100;
let dl = { phase: 'idle' };   // 'running' { pct, progress } | 'done' { version, asked } | 'starting' (Windows) | 'failed' { why }
export const downloadState = () => dl;
const emit = () => window.dispatchEvent(new Event('lexling:update'));
function reportProgress({ done, total }) {
  const progress = total > 0 ? Math.max(0, Math.min(100, done / total * 100)) : 0;
  if (progress === dl.progress) return;
  dl = { phase: 'running', pct: Math.round(progress), progress };
  emit();
}
const updater = () => {
  const C = window.Capacitor;
  if (!C?.isNativePlatform?.() || C.getPlatform?.() !== 'android') return null;
  return C.Plugins?.AppUpdate ?? C.registerPlugin?.('AppUpdate') ?? null;
};
// true: downloading in the app; false: handed to the browser
export async function getUpdate() {
  if (!updateWaiting()) return false;
  const api = window.pywebview?.api;
  if (api?.install_update && settings.latestFiles?.exe) return getSetup(api, settings.latestFiles.exe);
  const P = updater(), url = settings.latestFiles?.apk;
  if (!P || !url) { openUrl(updateUrl()); return false; }
  if (dl.phase === 'running') return true;
  if (dl.phase === 'done' && dl.version === settings.latest) { await install(true); return true; }   // Install again
  if (navigator.onLine === false) return true;
  const version = settings.latest;
  dl = { phase: 'running', pct: 0, progress: 0 };
  emit();
  try {
    // an earlier one, not needed (0.57.x: a download-service id - cancelled if it never finished)
    if (settings.updateFile) await P.remove({ id: settings.updateFile.id }).catch(() => {});
    await P.download({ url, name: `Lexling-${version}.apk` });
    settings.updateFile = { id: 'cache', version };   // removed once this version runs (cleanUpdate)
    saveSettings();
    const poll = async () => {
      const s = await P.progress().catch(() => ({ status: 'failed' }));
      if (s.status === 'running') {
        reportProgress(s);
        window.setTimeout(poll, PROGRESS_INTERVAL);
        return;
      }
      if (s.status !== 'done') { dl = { phase: 'failed', why: 'download' }; emit(); return; }
      dl = { phase: 'done', version };
      install(true);
    };
    window.setTimeout(poll, PROGRESS_INTERVAL);
  } catch { dl = { phase: 'failed', why: 'download' }; emit(); }
  return true;
}
// the downloaded file to Android's installer, which asks "Update this app?"; without the permission Android's settings
// screen for it opens first (openSettings), and coming back from there carries on without another tap
let allowing = false;
async function install(openSettings) {
  try {
    await updater().install({ openSettings });
    dl = { ...dl, asked: 'confirm' };
  } catch (e) {
    if (!String(e?.message ?? e).includes('NEEDS_PERMISSION')) dl = { phase: 'failed', why: 'download' };
    else { allowing = openSettings; dl = { ...dl, asked: openSettings ? 'allow' : 'notAllowed' }; }
  }
  emit();
}
export const installUpdate = () => install(true);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !allowing) return;
  allowing = false;
  install(false);
});
// Windows (APP-STANDARDS.md): the desktop app downloads LexlingSetup-X.Y.Z.exe itself (the progress here), starts it
// and closes, so the installer can replace it (desktop/main.py install_update)
async function getSetup(api, url) {
  if (dl.phase === 'running') return true;
  if (navigator.onLine === false) return true;
  dl = { phase: 'running', pct: 0, progress: 0 };
  emit();
  let finished = false;
  const poll = async () => {
    const s = await api.update_progress().catch(() => null);
    if (finished) return;
    if (s) reportProgress(s);
    timer = window.setTimeout(poll, PROGRESS_INTERVAL);
  };
  let timer = window.setTimeout(poll, PROGRESS_INTERVAL);
  const r = await api.install_update(url, settings.latest).catch(e => 'failed: ' + e);
  finished = true;
  window.clearTimeout(timer);
  dl = r === 'ok' ? { phase: 'starting' } : { phase: 'failed', why: 'download' };
  emit();
  return true;
}
// the new version runs: the downloaded file that brought it goes (owner: "after installation remove this file")
export function cleanUpdate() {
  const f = settings.updateFile, P = updater();
  if (!f || !P || newer(f.version, VERSION)) return;
  P.remove({ id: f.id }).catch(() => {});
  delete settings.updateFile;
  saveSettings();
}

// Out of the app: the desktop wrapper through its Python bridge, Android through the update plugin (window.open does
// nothing inside the Android app - Reckless Driving found), a browser the ordinary way.
export async function openUrl(url) {
  try {
    const api = window.pywebview?.api, P = updater();
    if (api?.open_url) await api.open_url(url);
    else if (P?.openUrl) await P.openUrl({ url });
    else window.open(url, '_blank', 'noopener');
  } catch { /* The browser may be unavailable. */ }
}
