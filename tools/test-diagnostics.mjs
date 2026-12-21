import assert from 'node:assert/strict';
import { createDiagnostics } from '../app/js/diagnostics.js';
import { VERSION } from '../app/js/version.js';

const now = { value: 1_800_000_000_000 };
const storage = new Map(), posts = [];
let failures = 0, id = 0, timer = 0;
const browser = {
  __lexlingRelay: 'https://relay.example',
  Date: { now: () => now.value },
  navigator: { onLine: false },
  localStorage: {
    getItem: key => storage.get(key),
    setItem: (key, value) => storage.set(key, value),
    removeItem: key => storage.delete(key),
  },
  crypto: { getRandomValues(bytes) { bytes[0] = ++id; return bytes; } },
  setTimeout() { return ++timer; },
  clearTimeout() {},
  async fetch(url, request) {
    assert.equal(url, 'https://relay.example/v1/lexling/reports');
    assert.equal(request.credentials, 'omit');
    assert.equal(request.redirect, 'error');
    posts.push(JSON.parse(request.body));
    if (failures) { failures--; throw new Error('test network is offline'); }
    return { ok: true, status: 204 };
  },
};

const first = createDiagnostics(browser);
first.record('startup', 'launch_failed');
await first.flush();
assert.equal(storage.size, 0);
assert.deepEqual(posts, []);

assert.equal(first.setEnabled(true), true);
first.record('startup', 'launch_failed');
first.record('startup', 'launch_failed');
first.record('internal', 'anything user-supplied https://invite.example');
first.record('wrong', 'room_socket');
await first.flush();
assert.equal(posts.length, 0);

const restarted = createDiagnostics(browser);
assert.equal(restarted.enabled(), true);
browser.navigator.onLine = true;
failures = 1;
await restarted.flush();
assert.equal(posts.length, 1);
assert.deepEqual(posts[0], {
  id: '01' + '0'.repeat(30), category: 'startup', code: 'launch_failed', app_version: VERSION,
  first_seen: Math.floor(now.value / 1000), count: 2, status: null,
});
await restarted.flush();
assert.equal(posts.length, 1);
now.value += 60_000;
await restarted.flush();
assert.deepEqual(posts, [posts[0], posts[0]], 'retry uses the same durable report ID');
await restarted.flush();
assert.equal(posts.length, 2, 'successful reports are removed');

browser.navigator.onLine = false;
restarted.record('network', 'join_request');
now.value += 7 * 86400 * 1000;
browser.navigator.onLine = true;
await createDiagnostics(browser).flush();
assert.equal(posts.length, 2, 'reports exactly seven days old are dropped');
restarted.record('internal', 'storage_write');
assert.equal(restarted.setEnabled(false), false);
assert.equal(storage.size, 0);
await restarted.flush();
assert.equal(posts.length, 2, 'disabling clears unsent reports');

const concurrent = createDiagnostics(browser);
concurrent.setEnabled(true);
concurrent.record('startup', 'launch_timeout');
concurrent.record('network', 'room_socket');
let ack;
browser.fetch = async (url, request) => {
  posts.push(JSON.parse(request.body));
  return new Promise(resolve => { ack = resolve; });
};
const inFlight = concurrent.flush();
concurrent.setEnabled(false);
concurrent.setEnabled(true);
ack({ ok: true, status: 204 });
await inFlight;
assert.equal(posts.length, 3, 'turning consent off cancels the unsent part of an in-progress batch');
console.log('Lexling diagnostics consent, durable deduplication, retries, expiry and cancellation passed');
