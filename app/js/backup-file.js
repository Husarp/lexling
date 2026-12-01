import { Unzlib, zlibSync } from './vendor/fflate.js';
import { hmac } from './vendor/fast-sha256.js';
import { newer } from './whatsnew.js';
import { VERSION } from './version.js';

const magic = Uint8Array.from('LXBACKUP', letter => letter.charCodeAt(0));
const format = 1;
const tagOffset = magic.length + 1;
const payloadOffset = tagOffset + 32;
// The public app key deters casual edits. It is not a secret or encryption.
const keyText = 'Lexling game-data backup, HMAC-SHA-256, v1';
export const MAX_BACKUP_FILE = 16 * 1024 * 1024;
const MAX_PAYLOAD = 32 * 1024 * 1024;

export class BackupFileError extends Error {}

function canonical(value) {
  return new TextEncoder().encode(JSON.stringify(value, (_, item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return item;
    const sorted = Object.create(null);
    for (const name of Object.keys(item).sort()) {
      if (['__proto__', 'constructor', 'prototype'].includes(name)) throw new BackupFileError('invalid');
      sorted[name] = item[name];
    }
    return sorted;
  }));
}

async function signature(bytes) {
  const key = new TextEncoder().encode(keyText);
  const subtle = typeof crypto !== 'undefined' && crypto.subtle;
  if (subtle) {
    try {
      const mac = await subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
      return new Uint8Array(await subtle.sign('HMAC', mac, bytes));
    } catch { /* Older or restricted WebViews can use the JS implementation. */ }
  }
  return hmac(key, bytes);
}

function bytesEqual(a, b) {
  let diff = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

function assemble(chunks, length) {
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return bytes;
}

async function nativeDeflate(Stream, bytes, limit) {
  const reader = new Response(bytes).body.pipeThrough(new Stream('deflate')).getReader();
  const chunks = [];
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return assemble(chunks, length);
    length += value.length;
    if (length > limit) {
      await reader.cancel();
      throw new BackupFileError('size');
    }
    chunks.push(value);
  }
}

async function compress(bytes) {
  if (typeof CompressionStream === 'function') {
    try { return await nativeDeflate(CompressionStream, bytes, MAX_BACKUP_FILE - payloadOffset); }
    catch (error) { if (error instanceof BackupFileError) throw error; }
  }
  return zlibSync(bytes);
}

async function expand(bytes) {
  if (typeof DecompressionStream === 'function') {
    try { return await nativeDeflate(DecompressionStream, bytes, MAX_PAYLOAD); }
    catch (error) { if (error instanceof BackupFileError) throw error; }
  }
  const chunks = [];
  let length = 0, a = 1, b = 0;
  const unzip = new Unzlib(chunk => {
    length += chunk.length;
    if (length > MAX_PAYLOAD) throw new BackupFileError('size');
    chunks.push(chunk);
    // fflate's reader skips the zlib Adler-32 footer.
    for (const byte of chunk) { a = (a + byte) % 65521; b = (b + a) % 65521; }
  });
  const remaining = bytes.length - 4;
  for (let start = 0; start < remaining; start += 16384) {
    const end = start + 16384 < remaining ? start + 16384 : bytes.length;
    unzip.push(bytes.subarray(start, end), end === bytes.length);
  }
  const adler = new DataView(bytes.buffer, bytes.byteOffset + remaining, 4).getUint32(0);
  if (!chunks.length || adler !== b * 65536 + a) throw new BackupFileError('invalid');
  return assemble(chunks, length);
}

export async function makeBackupFile(data, version = VERSION) {
  const bytes = canonical({ version, data });
  if (bytes.length > MAX_PAYLOAD) throw new BackupFileError('size');
  const tag = await signature(bytes), compressed = await compress(bytes);
  const size = payloadOffset + compressed.length;
  if (size > MAX_BACKUP_FILE) throw new BackupFileError('size');
  const file = new Uint8Array(size);
  file.set(magic);
  file[magic.length] = format;
  file.set(tag, tagOffset);
  file.set(compressed, payloadOffset);
  return file;
}

export async function readBackupFile(file, version = VERSION) {
  if (file.length > MAX_BACKUP_FILE) throw new BackupFileError('size');
  if (file.length <= payloadOffset || !bytesEqual(magic, file.subarray(0, magic.length))) throw new BackupFileError('invalid');
  if (file[magic.length] > format) throw new BackupFileError('newer');
  if (file[magic.length] !== format) throw new BackupFileError('invalid');
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(await expand(file.subarray(payloadOffset)));
    const payload = JSON.parse(text);
    if (!payload || !payload.data || Array.isArray(payload.data) || typeof payload.data !== 'object' ||
        typeof payload.version !== 'string' || !/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(payload.version)) {
      throw new BackupFileError('invalid');
    }
    // Sign the JSON values so whitespace, key order and recompression do not invalidate a backup.
    const edited = !bytesEqual(await signature(canonical(payload)), file.subarray(tagOffset, payloadOffset));
    if (!edited && newer(payload.version, version)) throw new BackupFileError('newer');
    return { data: payload.data, edited };
  } catch (error) {
    if (error instanceof BackupFileError) throw error;
    throw new BackupFileError('invalid');
  }
}
