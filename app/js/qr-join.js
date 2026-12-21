import { replaceRoute } from './navigation.js';
import { t } from './i18n.js';
import { netKinds } from './net.js';
import { cleanCode, isCode, isOnlineCode, isJoinCode } from './net-web.js';
import { openDialog } from './ui.js';
import qrcode from './vendor/qrcode-generator.js';

const PAYLOAD = 'lexling:join/', ROUTE = '#/join/';
const MAC = /^(?:[0-9A-F]{2}:){5}[0-9A-F]{2}$/;

function lanAddress(address) {
  const colon = address.lastIndexOf(':');
  if (colon < 0) return false;
  const ip = address.slice(0, colon), port = address.slice(colon + 1);
  if (!/^\d{1,5}$/.test(port) || +port < 1 || +port > 65535) return false;
  if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(ip)) return ip.split('.').every(n => String(+n) === n && +n <= 255);
  if (!ip.includes(':') || !/^[\da-f:.]+$/i.test(ip)) return false;
  try { return Boolean(new URL('http://[' + ip + ']/').hostname); } catch { return false; }
}

function invite(kind, data) {
  if (/[\x00-\x1f\x7f]/.test(data)) return null;
  if (kind === 'web' && isOnlineCode(data) ||
      kind === 'near' && /^[abcdefghijkmnpqrstuvwxyz23456789]{8}$/.test(data) ||
      kind === 'lan' && lanAddress(data) ||
      kind === 'bt' && MAC.test(data)) return { kind, address: data };
  // Android does not expose the host's own Bluetooth MAC. Match the discoverable name instead.
  if (kind === 'bt' && data[0] === '~' && data.length <= 249) {
    const name = data.slice(1);
    if (name.trim()) return { kind, name };
  }
  return null;
}

function readInvite(text, prefix) {
  if (typeof text !== 'string' || !text.startsWith(prefix) || text.length > 2300) return null;
  const [kind, data, code, ...extra] = text.slice(prefix.length).split('/');
  if (!data || !/^[-\w.!~*'()%]+$/.test(data) || extra.length ||
      (code !== undefined && (kind === 'web' || !isCode(code)))) return null;
  try {
    const link = invite(kind, decodeURIComponent(data));
    if (link && code) link.code = code;
    return link;
  } catch { return null; }
}

// Pass { kind, ...result } from net(kind).host() once the host is listening. An empty string means no invite is available.
export function joinPayload(link) {
  if (!link) return '';
  const { kind } = link;
  let data = link.address;
  if (kind === 'web') data = cleanCode(link.code || link.room || data);
  if (kind === 'bt') data = typeof data === 'string' ? data.toUpperCase() : typeof link.name === 'string' ? '~' + link.name : '';
  if (typeof data !== 'string' || !invite(kind, data)) return '';
  // Local transports use an address or name to connect and a room code to admit guests.
  const code = kind === 'web' ? '' : cleanCode(link.code);
  if (code && !isCode(code)) return '';
  try { return PAYLOAD + kind + '/' + encodeURIComponent(data) + (code ? '/' + code : ''); } catch { return ''; }
}

export const parseJoinPayload = text => readInvite(text, PAYLOAD);
export const parseJoinRoute = hash => readInvite(hash, ROUTE);
export function joinRoute(payload) {
  const link = parseJoinPayload(payload);
  return link ? ROUTE + joinPayload(link).slice(PAYLOAD.length) : '';
}

export function joinQrSvg(payload) {
  if (!parseJoinPayload(payload)) return '';
  const qr = qrcode(0, 'M');
  qr.addData(payload);
  qr.make();
  return qr.createSvgTag({ cellSize: 1, scalable: true }).replace('<svg ', '<svg aria-hidden="true" shape-rendering="crispEdges" ');
}

function qrPng(payload) {
  const qr = qrcode(0, 'M');
  qr.addData(payload);
  qr.make();
  const modules = qr.getModuleCount(), size = 8;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = (modules + 8) * size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#000';
  for (let r = 0; r < modules; r++) for (let c = 0; c < modules; c++) {
    if (qr.isDark(r, c)) ctx.fillRect((c + 4) * size, (r + 4) * size, size, size);
  }
  return canvas.toDataURL('image/png').split(',')[1];
}

export async function shareJoinInvite(payload, text) {
  const withQr = parseJoinPayload(payload)?.kind === 'web';
  const title = t('net.share');
  const C = window.Capacitor;
  if (C?.getPlatform?.() === 'android') {
    const app = C.Plugins?.AppUpdate ?? C.registerPlugin?.('AppUpdate');
    const png = withQr && app?.shareTilesImage && qrPng(payload);
    if (png && await app.shareTilesImage({ png, caption: text, title }).then(() => true, () => false)) return true;
    if (app?.shareRoomInvite && await app.shareRoomInvite({ text, title }).then(() => true, () => false)) return true;
  }
  if (navigator.share) {
    const png = withQr && navigator.canShare && qrPng(payload);
    const files = png && [new File([Uint8Array.from(atob(png), c => c.charCodeAt(0))], 'Lexling-room.png', { type: 'image/png' })];
    try {
      if (files && navigator.canShare({ files })) await navigator.share({ files, text, title });
      else await navigator.share({ text, title });
      return true;
    } catch (error) {
      if (error.name === 'AbortError') throw error;
    }
  }
  return false;
}

export async function copyInvite(text) {
  if (navigator.clipboard) {
    try { await navigator.clipboard.writeText(text); return true; } catch {}
  }
  const field = document.createElement('textarea'), focused = document.activeElement;
  field.value = text;
  field.className = 'tl-clipboard';
  field.setAttribute('readonly', '');
  (document.querySelector('dialog[open]') || document.body).appendChild(field);
  field.select();
  try { return document.execCommand('copy'); } finally { field.remove(); focused?.focus(); }
}

export function showQrFullscreen(payload, text = '') {
  const image = joinQrSvg(payload);
  if (!image) return;
  const title = t('net.qr.show');
  const { dlg, close } = openDialog(title, `<div class="qr-display">${image}<p>${t('net.qr.brightness')}</p>
    ${text ? `<button class="btn btn-outline" type="button" data-qr-share>${t('net.share')}</button><p role="status" data-qr-note></p>` : ''}</div>`);
  dlg.classList.add('qr-fullscreen');
  dlg.setAttribute('aria-label', title);
  window.addEventListener('hashchange', close);
  dlg.addEventListener('close', () => window.removeEventListener('hashchange', close), { once: true });
  dlg.querySelector('[data-qr-share]')?.addEventListener('click', async () => {
    const note = dlg.querySelector('[data-qr-note]');
    try {
      if (await shareJoinInvite(payload, text)) return;
      note.textContent = t(await copyInvite(text) ? 'net.copied' : 'net.copyFailed');
    } catch (error) {
      if (error.name !== 'AbortError') note.textContent = t('net.copyFailed');
    }
  });
  return close;
}

function qrDetector() {
  try { return new window.BarcodeDetector({ formats: ['qr_code'] }); } catch { return null; }
}

const stopCamera = stream => stream.getTracks().forEach(track => track.stop());

// Call from a user click. The returned function also closes the scanner and releases its camera.
export function scanJoinQr(kind = 'web') {
  const title = t('net.qr.scan');
  const { dlg, close } = openDialog(title, `
    <p class="help qr-camera-note" role="status">${t('net.qr.cameraHelp')}</p>
    <video class="qr-camera" muted playsinline hidden></video>
    <p class="help qr-scan-note" role="status" hidden></p>
    <form class="qr-entry">
      <label class="eyebrow" for="qr-join-code">${t('net.qr.manual')}</label>
      <input class="input" id="qr-join-code" maxlength="2300" ${kind === 'web' ? 'inputmode="numeric"' : ''} autocomplete="off" spellcheck="false">
      <button class="btn btn-outline" type="submit">${t('net.web.join')}</button>
    </form>`);
  dlg.classList.add('qr-scanner');
  dlg.setAttribute('aria-label', title);
  const video = dlg.querySelector('video'), cameraNote = dlg.querySelector('.qr-camera-note'), scanNote = dlg.querySelector('.qr-scan-note');
  let stream, timer, detector = qrDetector(), context, decode;
  const active = () => dlg.open && dlg.isConnected;
  function releaseCamera() {
    clearTimeout(timer);
    if (stream) { stopCamera(stream); stream = null; }
    video.srcObject = null;
    video.hidden = true;
  }
  function dismiss() {
    releaseCamera();
    if (active()) close();
  }
  const leaving = () => { if (document.hidden && stream) dismiss(); };
  window.addEventListener('hashchange', dismiss);
  window.addEventListener('pagehide', dismiss);
  document.addEventListener('visibilitychange', leaving);
  dlg.addEventListener('close', () => {
    releaseCamera();
    window.removeEventListener('hashchange', dismiss);
    window.removeEventListener('pagehide', dismiss);
    document.removeEventListener('visibilitychange', leaving);
  });
  function say(key) {
    const message = t(key);
    if (scanNote.textContent !== message) scanNote.textContent = message;
    scanNote.hidden = false;
  }
  function navigate(route, transport) {
    if (!netKinds({ legacy: transport === 'lan' }).includes(transport)) return say('net.qr.unavailable');
    dismiss();
    const current = window.location.hash;
    if (current === '#/join' || current.startsWith(ROUTE)) replaceRoute(route);
    else window.location.hash = route;
  }
  function join(payload) {
    const link = parseJoinPayload(payload);
    if (!link) return say('net.qr.bad');
    navigate(joinRoute(payload), link.kind);
  }
  dlg.querySelector('form').addEventListener('submit', event => {
    event.preventDefault();
    const value = dlg.querySelector('input').value.trim();
    if (parseJoinPayload(value)) return join(value);
    const code = cleanCode(value);
    if (!isJoinCode(kind, code)) return say(kind === 'web' ? 'net.web.badCode' : 'net.qr.bad');
    navigate(ROUTE + kind + '/' + code, kind);
  });

  async function readFrame() {
    if (detector) {
      try { return (await detector.detect(video)).map(code => code.rawValue); } catch { detector = null; }
    }
    if (!decode) {
      context = document.createElement('canvas').getContext('2d');
      decode = (await import('./vendor/jsqr.js')).default;
    }
    if (!active() || !stream) return [];
    const scale = Math.min(1, 640 / Math.max(video.videoWidth, video.videoHeight));
    const width = Math.max(1, Math.round(video.videoWidth * scale)), height = Math.max(1, Math.round(video.videoHeight * scale));
    if (context.canvas.width !== width) context.canvas.width = width;
    if (context.canvas.height !== height) context.canvas.height = height;
    context.drawImage(video, 0, 0, width, height);
    const code = decode(context.getImageData(0, 0, width, height).data, width, height, { inversionAttempts: 'dontInvert' });
    return code ? [code.data] : [];
  }
  function cameraFailed(key) {
    releaseCamera();
    cameraNote.textContent = t(key);
  }
  async function scan() {
    if (!active() || !stream) return;
    try {
      if (video.readyState >= 2 && video.videoWidth) {
        const codes = await readFrame();
        if (!active() || !stream) return;
        const payload = codes.find(parseJoinPayload);
        if (payload) join(payload);
        else if (codes.length) say('net.qr.bad');
      }
      if (active()) timer = setTimeout(scan, 180);
    } catch { if (active()) cameraFailed('net.qr.noCamera'); }
  }
  async function startCamera() {
    const media = window.navigator.mediaDevices;
    if (!media || !media.getUserMedia) return cameraFailed('net.qr.noCamera');
    try {
      const camera = await media.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 640 } } });
      if (!active()) return stopCamera(camera);
      stream = camera;
      stream.getVideoTracks().forEach(track => track.addEventListener('ended', () => {
        if (active() && stream === camera) cameraFailed('net.qr.noCamera');
      }));
      video.srcObject = stream;
      video.hidden = false;
      await video.play();
      if (!active() || stream !== camera) return;
      cameraNote.textContent = t('net.qr.aim');
      scan();
    } catch (error) {
      if (active()) cameraFailed(error && /^(NotAllowed|PermissionDenied|Security)Error$/.test(error.name) ? 'net.qr.denied' : 'net.qr.noCamera');
    }
  }
  startCamera();
  return dismiss;
}
