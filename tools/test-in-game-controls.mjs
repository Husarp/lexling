// Exercise the real game screens with their word data (owner, 2026-11-26).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHmac } from 'node:crypto';
import { JSDOM } from 'jsdom';

const { window } = new JSDOM('<meta name="theme-color"><div id="root"></div>', { url: 'https://localhost/', pretendToBeVisual: true });
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
const box = { left: 0, right: 100, top: 0, bottom: 100, width: 100, height: 100 };
let reducedMotion = false;
Object.assign(globalThis, { window, document: window.document, localStorage: window.localStorage,
  CustomEvent: window.CustomEvent,
  location: window.location, innerWidth: 360, getComputedStyle: window.getComputedStyle.bind(window),
  matchMedia: query => ({ matches: query.includes('pointer: fine') || (reducedMotion && query.includes('reduced-motion')), addEventListener() {} }),
  fetch: async url => new Response(readFileSync(new URL('../app/' + url, import.meta.url))),
});
window.Range.prototype.getBoundingClientRect = () => box;
window.HTMLElement.prototype.scrollIntoView = () => {};
window.HTMLElement.prototype.scrollTo = () => {};
window.HTMLElement.prototype.setPointerCapture = () => {};
window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
window.HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new window.Event('close')); };

const { newGame, putSave, getSave, recordConnectEnd, settings } = await import('../app/js/store.js');
const { load, rankAll, pct } = await import('../app/js/engine.js');
const { duration, plural, setLang, t } = await import('../app/js/i18n.js');
const { gameScreen } = await import('../app/js/game.js');
const { lettersGameScreen } = await import('../app/js/letters-game.js');
const { connectGameScreen } = await import('../app/js/connect-game.js');
const { tilesGameScreen } = await import('../app/js/tiles-game.js');
const { newGame: newTiles, apply: tilesApply, resign } = await import('../app/js/tiles.js');
const { games, newGameScreen, lettersNewScreen, settingsScreen, whatsnewScreen } = await import('../app/js/screens.js');
settings.sound = false;
setLang('en');

const root = document.querySelector('#root');
const $ = sel => document.querySelector(sel);
const typed = key => document.dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
const base = mode => ({ id: mode, mode, status: 'playing', lang: 'en', diff: 'normal', timeMs: 0 });
const open = (screen, game) => { putSave(game); location.hash = '#/game/' + game.id; return screen(root, game.id); };
function gameMenu(selector) {
  const menu = $(selector + ' .game-menu');
  assert.equal(menu.textContent, 'Menu');
  assert.equal(menu.getAttribute('href'), '#/');
  assert.equal(menu.querySelector('svg').getAttribute('aria-hidden'), 'true');
  assert.equal(menu.querySelector('svg path').getAttribute('d'), 'm3 11 9-7 9 7M5 10v10h14V10M10 20v-6h4v6');
}
function headerBack(href, label) {
  const links = [...document.querySelectorAll('.topbar a:not(.brand)')];
  assert.equal(links.length, 1);
  const [back] = links;
  assert.ok(back.matches('.game-back'));
  assert.equal(back.getAttribute('href'), href);
  assert.equal(back.getAttribute('aria-label'), label);
  assert.equal(back.textContent, '');
  assert.equal(back.querySelector('svg').getAttribute('aria-hidden'), 'true');
  assert.equal(back.querySelector('svg').getAttribute('viewBox'), '0 0 256 256');
  assert.equal(back.querySelector('svg').getAttribute('fill'), 'currentColor');
  assert.equal(back.querySelector('svg path').getAttribute('d'), 'M228,128a12,12,0,0,1-12,12H69l51.52,51.51a12,12,0,0,1-17,17l-72-72a12,12,0,0,1,0-17l72-72a12,12,0,0,1,17,17L69,116H216A12,12,0,0,1,228,128Z');
}
newGameScreen(root, null, () => {});
headerBack('#/games/guess', 'Back');
setLang('pl');
whatsnewScreen(root);
headerBack('#/settings', 'Wróć');
{ // The releases title appears only for an update with fixes (owner, 2026-12-07).
  const title = root.querySelector('.wn-feature .wn-fixes-title');
  if (title) assert.equal(title.textContent.split(' (')[0], 'Wydania');
  else assert.ok(root.querySelector('.wn-feature .wn-single .wn-changes'));
}
setLang('en');
whatsnewScreen(root);
headerBack('#/settings', 'Back');
{ // Each group's notes live in its release timeline. Older groups start folded.
  const { whatsnew, updateLabel, changesFor } = await import('../app/js/whatsnew.js');
  const labels = [...new Set(whatsnew.map(r => updateLabel(r.version)))];
  const panels = [...root.querySelectorAll('.wn-panel')];
  assert.deepEqual(panels.map(panel => panel.firstElementChild.querySelector('.wn-version').textContent), labels);
  assert.ok(panels.slice(1).every(panel => panel.matches('details.wn-fold:not([open])')));
  assert.equal(root.querySelectorAll('.wn-changes').length, whatsnew.length);
  for (const [index, panel] of panels.entries()) {
    const releases = whatsnew.filter(r => updateLabel(r.version) === labels[index]).reverse();
    const entries = [...panel.querySelectorAll('.wn-timeline .wn-fix')];
    if (releases.length === 1) { // a single release shows its changes without the timeline
      assert.equal(entries.length, 0);
      assert.deepEqual([...panel.querySelectorAll('.wn-single .wn-changes li')].map(li => li.textContent), changesFor(releases[0], 'en'));
      continue;
    }
    assert.deepEqual(entries.map(entry => entry.querySelector('.wn-fix-version').textContent), releases.map(r => r.version));
    for (const [i, entry] of entries.entries()) {
      assert.equal(entry.open, index === 0 && i === entries.length - 1);
      assert.deepEqual([...entry.querySelectorAll('.wn-changes li')].map(li => li.textContent), changesFor(releases[i], 'en'));
    }
  }
}

function openGameOptions() {
  const button = $('.status-actions .game-options-button');
  assert.equal(button.getAttribute('aria-label'), t('tiles.options'));
  assert.equal(button.querySelector('svg path').getAttribute('d'), 'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01');
  button.click();
  const dialog = $('dialog.game-options[open]');
  assert.ok(dialog);
  return dialog;
}

function sharedOptions(mode) {
  const dialog = openGameOptions();
  const tabs = [...dialog.querySelectorAll('[role=tab]')];
  assert.deepEqual(tabs.map(tab => tab.dataset.tab), ['look', 'sound']);
  assert.deepEqual([...new Set([...dialog.querySelectorAll('#op-look [data-key]')].map(button => button.dataset.key))],
    mode === 'letters' ? ['buttonSize', 'theme', 'phoneKb', 'lettersContrast'] : ['buttonSize', 'theme']);
  const size = settings.buttonSize;
  dialog.querySelector('[data-key=buttonSize][data-v="150"]').click();
  assert.equal(document.documentElement.style.getPropertyValue('--button-scale'), '1.5');
  assert.equal(JSON.parse(localStorage.getItem('wg.settings')).buttonSize, '150');
  dialog.querySelector(`[data-key=buttonSize][data-v="${size}"]`).click();

  tabs[0].dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  assert.equal(document.activeElement, tabs[1]);
  assert.equal(tabs[1].getAttribute('aria-selected'), 'true');
  assert.ok(dialog.querySelector('#op-look').hidden);
  assert.ok(!dialog.querySelector('#op-sound').hidden);
  const sliders = [...dialog.querySelectorAll('[data-sound-volume]')];
  assert.equal(sliders.length, 6);
  assert.ok(sliders.every(slider => slider.disabled));
  dialog.querySelector('[data-toggle=sound]').click();
  assert.ok(sliders.every(slider => !slider.disabled));
  const [master] = sliders;
  const volume = master.value;
  for (const value of ['45', volume]) {
    master.value = value;
    master.dispatchEvent(new window.Event('change', { bubbles: true }));   // saved on release
    assert.equal(JSON.parse(localStorage.getItem('wg.settings')).volume, +value);
  }
  const vibration = dialog.querySelector('[data-toggle=vibration]');
  const wasOn = settings.vibration;
  vibration.click();
  assert.equal(vibration.getAttribute('aria-checked'), String(!wasOn));
  assert.equal(JSON.parse(localStorage.getItem('wg.settings')).vibration, !wasOn);
  vibration.click();
  dialog.querySelector('[data-toggle=sound]').click();

  dialog.querySelector('.gs-close').click();
  const reopened = openGameOptions();
  assert.equal(reopened.querySelector('[aria-selected=true]').dataset.tab, 'sound');
  reopened.querySelector('[data-tab=look]').click();
  reopened.querySelector('.gs-close').click();
  assert.equal(document.activeElement, $({ guess: '#entry input', letters: '.lt-board', connect: '.cw' }[mode]));
}

function guide(mode, board) {
  assert.equal($('.topbar'), null);
  const before = $(board), hash = location.hash;
  assert.equal($('.status-actions .save-exit').getAttribute('href'), '#/games/' + mode);
  assert.equal($('.status-actions .op-quit'), null);
  sharedOptions(mode);
  openGameOptions();
  assert.equal($('dialog .gs-head').nextElementSibling, $('dialog [role=tablist]'));
  assert.equal($('dialog').lastElementChild, $('dialog .op-foot'));
  assert.equal($('dialog .op-how span').textContent, t('howto.title'));
  assert.ok($('dialog .op-how svg') && $('dialog .op-quit svg'));
  const quit = $('dialog .op-quit');
  quit.click();
  assert.equal(quit.dataset.armed, '1');
  assert.ok($(board));
  $('dialog .op-how').click();
  assert.equal(document.querySelectorAll('dialog').length, 1);
  assert.equal($('dialog h2').textContent, t(`howto.${mode}.0`));
  const dots = $('.chapter-dots'), prev = $('[data-step="-1"]'), next = $('[data-step="1"]');
  const page = () => dots.style.getPropertyValue('--chapter');
  assert.equal(page(), '0');
  assert.ok(prev.disabled);
  next.click();
  assert.equal($('.chapter-dots'), dots);
  assert.equal(page(), '1');
  assert.ok(!prev.disabled);
  if (mode === 'guess') assert.match($('.chapter-body').textContent, /rank in order of similarity/);
  window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowLeft' }));
  assert.equal(page(), '0');
  for (let i = 1; i < dots.children.length; i++) next.click();
  assert.equal(page(), String(dots.children.length - 1));
  assert.ok(next.disabled);
  for (let i = 1; i < dots.children.length; i++) prev.click();
  assert.equal(page(), '0');
  if (mode !== 'guess') {
    $('[data-step="1"]').click();
    if (mode === 'connect') {
      assert.match($('.chapter-body').textContent, /Cofnij palec na poprzednią literę/);
    } else {
      const example = [...document.querySelectorAll('.chapter-body .lt')];
      const pl = document.documentElement.lang === 'pl';
      assert.equal(example.map(tile => tile.textContent).join(''), pl ? 'KAKAO' : 'EERIE');
      assert.deepEqual(example.map(tile => tile.classList[1]), pl ?
        ['hit', 'miss', 'miss', 'miss', 'near'] : ['miss', 'miss', 'near', 'miss', 'hit']);
      $('[data-step="1"]').click();
      const controls = document.querySelectorAll('.chapter-body ul li');
      assert.equal(controls.length, 3);
      assert.match(controls[2].textContent, pl ? /^Klawisze strzałek/ : /^Arrow keys/);
    }
  }
  $('dialog .gs-close.close-button svg').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  assert.equal(document.activeElement, $('dialog .op-how'));
  assert.equal($('dialog .op-quit').dataset.armed, undefined);
  $('dialog .gs-close').click();
  assert.equal($('dialog'), null);
  assert.equal(location.hash, hash);
  assert.equal($(board), before);
}

const m = await load('en'), secret = 'cat', rank = rankAll(m, m.words.indexOf(secret));
const guesses = ['dog', 'horse', 'mouse', 'lion', 'tiger', 'spaceship'].map(w => {
  const r = rank[m.words.indexOf(w)];
  assert.ok(r, w);
  return { w, rank: r, pct: pct(r, m.count) };
}).sort((a, b) => a.rank - b.rank);
const outside = guesses.pop();
const guess = { ...base('guess'), cat: 'all', secret, guesses };
let stop = await open(gameScreen, guess);
assert.equal($('.guesses.top .guess.new').dataset.w, guesses.at(-1).w);
assert.equal($('.guesses:not(.top)'), null);
const input = $('#entry input');
input.value = outside.w;
guide('guess', '#board');
assert.equal(input.value, outside.w);
$('#entry .submit').click();
assert.equal($('.guesses:not(.top) .guess.new').dataset.w, outside.w);
assert.equal($('.guesses.top .guess.new'), null);
stop();

const hints = { ...base('guess'), id: 'guess-hints', cat: 'all', secret, guesses: [] };
stop = await open(gameScreen, hints);
assert.deepEqual([...$('.empty-ranks').querySelectorAll('text')].map(el => el.textContent), ['WORD', 'LETTER', 'TERM', '642', '42', '1']);
$('#hint').click();
assert.equal($('dialog .help').textContent, 'Use a hint? This game becomes practice.');
assert.equal($('[data-keep]').textContent, 'Keep playing');
$('[data-keep]').click();
assert.equal(hints.practice, undefined);
assert.equal(hints.guesses.length, 0);
$('#hint').click();
assert.equal($('[data-use]').textContent, 'Use hint');
$('[data-use]').click();
assert.equal(hints.practice, true);
const badge = $('.status-actions .practice-badge');
assert.equal(badge.textContent, '');
assert.equal(badge.getAttribute('aria-label'), t('practice'));
assert.equal(badge.getAttribute('title'), t('practice'));
assert.equal(badge.innerHTML, $('#hint').innerHTML);
assert.equal($('#hint-note').textContent, t('game.hintsUsed', { n: 1 }));
assert.equal(hints.guesses.filter(g => g.hint).length, 1);
assert.equal($('.empty-ranks'), null);
$('#hint').click();
assert.equal($('dialog'), null);
assert.equal(hints.guesses.filter(g => g.hint).length, 2);
assert.equal(JSON.parse(localStorage.getItem('wg.saves')).find(g => g.id === hints.id).practice, true);
stop();

games(root, 'guess', () => {});
const savedBadge = $('[data-id="guess-hints"] .save-name .practice-badge');
assert.equal(savedBadge.outerHTML, badge.outerHTML);

const letters = { ...base('letters'), len: 3, tries: 6, secret, guesses: [] };
function openLettersSetup() {
  location.hash = '#/new/letters';
  lettersNewScreen(root, 'letters', () => {});
  const toggle = $('.tl-setup-rules [role="switch"][aria-describedby="phone-kb-desc"]');
  toggle.closest('details').open = true;
  return toggle;
}
const setupPhoneKb = openLettersSetup();
assert.equal(setupPhoneKb.getAttribute('aria-label'), 'Phone keyboard');
assert.equal(setupPhoneKb.getAttribute('aria-checked'), 'false');
setupPhoneKb.click();
assert.equal(setupPhoneKb.getAttribute('aria-checked'), 'true');
assert.ok(setupPhoneKb.classList.contains('on'));
assert.equal(settings.phoneKb, true);
assert.equal(JSON.parse(localStorage.getItem('wg.settings')).phoneKb, true);

stop = await open(lettersGameScreen, letters);
guide('letters', '.lt-board');
$('.game-options-button').click();
const gearPhoneKb = () => $('dialog [data-key="phoneKb"]');
assert.equal(gearPhoneKb().getAttribute('aria-checked'), 'true');
gearPhoneKb().click();
assert.equal(gearPhoneKb().getAttribute('aria-checked'), 'false');
assert.equal(JSON.parse(localStorage.getItem('wg.settings')).phoneKb, false);
const contrast = () => $('dialog [data-key="lettersContrast"]');
assert.equal(contrast().getAttribute('aria-label'), 'High contrast letters');
assert.equal(contrast().getAttribute('aria-checked'), 'false');
contrast().click();
assert.equal(document.documentElement.dataset.lettersContrast, 'true');
assert.equal(JSON.parse(localStorage.getItem('wg.settings')).lettersContrast, true);
$('dialog .gs-close').click();
stop();

setLang('pl');
const reopenedPhoneKb = openLettersSetup();
assert.equal(reopenedPhoneKb.getAttribute('aria-label'), 'Klawiatura telefonu');
assert.equal(reopenedPhoneKb.getAttribute('aria-checked'), 'false');
assert.equal(reopenedPhoneKb.classList.contains('on'), false);
await settingsScreen(root, null, () => {});
assert.match($('.about p').textContent, /Znaczenie, Litery, Połącz i Kafelki/);
const appearanceSection = () => $('[data-section="display"]');
const soundSection = () => $('[data-section="sound"]');
assert.equal(appearanceSection().nextElementSibling, soundSection());
assert.equal(soundSection().querySelector('summary > span:nth-child(2)').textContent, 'Dźwięk');
appearanceSection().open = true;
appearanceSection().dispatchEvent(new window.Event('toggle'));
await settingsScreen(root, null, () => {});
assert.equal(appearanceSection().open, true);
assert.equal(soundSection().open, false);
appearanceSection().open = false;
appearanceSection().dispatchEvent(new window.Event('toggle'));
soundSection().open = true;
soundSection().dispatchEvent(new window.Event('toggle'));
await settingsScreen(root, null, () => {});
assert.equal(appearanceSection().open, false);
assert.equal(soundSection().open, true);
assert.ok(soundSection().querySelector('[data-toggle="vibration"]'));
const otherSounds = soundSection().querySelector('.sound-kinds');
assert.equal(otherSounds.querySelector('summary').textContent, 'Pozostałe dźwięki');
assert.equal(otherSounds.open, false);
const soundSliders = [...root.querySelectorAll('[data-sound-volume]')];
assert.deepEqual(soundSliders.map(input => input.labels[0].textContent),
  ['Głośność ogólna', 'Ruchy', 'Punkty', 'Przyciski', 'Wyniki', 'Osiągnięcia']);
assert.deepEqual([...otherSounds.querySelectorAll('input[type=range]')], soundSliders.slice(1));
assert.ok(soundSliders.every(input => input.type === 'range' && input.step === '1'));
assert.deepEqual(soundSliders.map(input => input.nextElementSibling.textContent),
  ['70%', '100%', '100%', '100%', '100%', '100%']);
assert.ok(soundSliders.every(input => input.disabled));
const soundSwitch = soundSection().querySelector('[data-toggle="sound"]');
soundSwitch.click();
assert.ok(soundSliders.every(input => !input.disabled));
otherSounds.querySelector('summary').click();
assert.equal(otherSounds.open, true);
const previewNotes = [];
window.AudioContext = class {
  state = 'running';
  currentTime = 0;
  destination = {};
  createGain() { return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect: target => target }; }
  createOscillator() {
    return { frequency: {}, connect: target => target, start() { previewNotes.push(this.frequency.value); }, stop() {} };
  }
};
for (const [i, firstNote] of [587, 659, 520, 523, 430].entries()) {
  const input = soundSliders[i + 1];
  // dragging: the bar follows smoothly, the value shown and kept snaps to 5; storage only on release
  const stored = () => JSON.parse(localStorage.getItem('wg.settings'))[input.dataset.soundVolume];
  const before = stored();
  input.value = '57';
  input.dispatchEvent(new window.Event('input', { bubbles: true }));
  await new Promise(resolve => setTimeout(resolve, 40));
  assert.equal(input.nextElementSibling.textContent, '55%');
  assert.equal(input.style.getPropertyValue('--volume-fill'), '57%');
  assert.equal(stored(), before);
  previewNotes.length = 0;   // a longer cue from the previous slider may still be playing
  input.dispatchEvent(new window.Event('change', { bubbles: true }));
  assert.equal(stored(), 55);
  assert.equal(input.value, '55');
  assert.equal(input.getAttribute('aria-valuetext'), '55%');
  assert.equal(input.style.getPropertyValue('--volume-fill'), '55%');
  assert.equal(previewNotes.splice(0)[0], firstNote);
}
soundSwitch.click();
assert.ok(soundSliders.every(input => input.disabled));
delete window.AudioContext;
const appearanceContrast = $('[data-section="display"] [data-toggle="lettersContrast"]');
assert.equal(appearanceContrast.getAttribute('aria-label'), 'Wysoki kontrast liter');
assert.equal(appearanceContrast.getAttribute('aria-checked'), 'true');
appearanceContrast.click();
assert.equal(appearanceContrast.getAttribute('aria-checked'), 'false');
assert.equal(document.documentElement.dataset.lettersContrast, 'false');
assert.equal(JSON.parse(localStorage.getItem('wg.settings')).lettersContrast, false);

stop = await open(lettersGameScreen, letters);
$('.game-options-button').click();
assert.equal(contrast().getAttribute('aria-checked'), 'false');
$('dialog .gs-close').click();
$('.kb [data-k="c"]').click();
guide('letters', '.lt-board');
assert.equal($('.lt-row.now').textContent, 'c');
stop();

const polishLetters = { ...letters, id: 'letters-polish', lang: 'pl', secret: 'dux' };
stop = await open(lettersGameScreen, polishLetters);
for (const ch of 'qvx') assert.equal($(`.kb [data-k="${ch}"]`).disabled, false);
for (const ch of 'dux') $(`.kb [data-k="${ch}"]`).click();
assert.equal($('.lt-row.now').textContent, 'dux');
{ // holding backspace clears the word; the key's letter bubble lingers briefly after release (owner, 2026-12-08)
  window.HTMLElement.prototype.setPointerCapture ??= function () {};
  const backKey = $('.kb [data-act="back"]');
  backKey.dispatchEvent(new window.MouseEvent('pointerdown', { bubbles: true, cancelable: true }));
  assert.equal($('.lt-row.now').textContent, 'du');
  await new Promise(resolve => setTimeout(resolve, 560));
  assert.equal($('.lt-row.now').textContent, '');
  backKey.dispatchEvent(new window.Event('lostpointercapture'));
  assert.ok(backKey.classList.contains('down'));
  await new Promise(resolve => setTimeout(resolve, 160));
  assert.ok(!backKey.classList.contains('down'));
  for (const ch of 'du') $(`.kb [data-k="${ch}"]`).click();
  assert.equal($('.lt-row.now').textContent, 'du');
  // a quick tap only takes one letter
  backKey.dispatchEvent(new window.MouseEvent('pointerdown', { bubbles: true, cancelable: true }));
  backKey.dispatchEvent(new window.Event('lostpointercapture'));
  await new Promise(resolve => setTimeout(resolve, 560));
  assert.equal($('.lt-row.now').textContent, 'd');
}
stop();

for (const reduce of [false, true]) {
  reducedMotion = reduce;
  const win = { ...base('letters'), id: 'letters-win-' + reduce, len: 3, tries: 6, secret, guesses: [] };
  stop = await open(lettersGameScreen, win);
  for (const key of ['c', 'a', 't', 'Enter']) typed(key);
  assert.equal(win.status, 'won');
  await new Promise(resolve => setTimeout(resolve, 260));
  assert.ok($('.outcome.won'));
  assert.deepEqual([...document.querySelectorAll('.result-actions a')].map(a => a.hash), ['#/', '#/new/letters']);
  assert.ok($('.result-actions .btn-outline svg[aria-hidden=true]'));
  assert.equal($('.result-actions .btn-primary span').textContent, t('games.new'));
  assert.equal($('.result-head [data-keep]').getAttribute('aria-pressed'), 'false');
  assert.ok($('.result .mean'));
  assert.equal(!!$('.lt-win-pulse'), !reduce);
  assert.equal(document.querySelectorAll('.lt-confetti i').length, reduce ? 0 : 48);
  stop();
  location.hash = '#/result/' + win.id;
  await lettersGameScreen(root, win.id, true);
  assert.ok($('.outcome.won'));
  assert.equal($('.lt-confetti, .lt-win-pulse'), null);
  assert.equal($('.result-actions'), null);
  assert.ok($('.result-head [data-keep]'));
}
reducedMotion = false;

const connect = { ...base('connect'), ring: 'scat', found: [], shown: [], bonus: [], hints: 0,
  board: { rows: 4, cols: 4, words: ['cat', 'act', 'sat', 'scat'].map((w, i) => ({ w, r: i + 1, c: 1, d: 'a' })) } };
const { setInterval: realInterval, clearInterval: realClear } = globalThis;
const intervals = new Set();
globalThis.setInterval = fn => { intervals.add(fn); return fn; };
globalThis.clearInterval = fn => intervals.delete(fn);
const tick = () => { for (const fn of [...intervals]) fn(); };
stop = await open(connectGameScreen, connect);
const ring = $('.cn-ring'), coords = [[50, 16], [84, 50], [50, 84], [16, 50]];
ring.getBoundingClientRect = () => box;
function pointer(type, i) {
  const [clientX, clientY] = coords[i];
  const e = new window.MouseEvent('pointer' + type, { bubbles: true, cancelable: true, clientX, clientY });
  Object.defineProperties(e, { pointerId: { value: 1 }, isPrimary: { value: true } });
  ring.dispatchEvent(e);
}
const tap = i => { pointer('down', i); pointer('up', i); };
const draft = () => $('.say .w')?.textContent;
assert.ok($('.cn-tap-actions').hidden);
tap(1);
tick();
const connectTime = connect.timeMs;
assert.ok(connectTime > 0);
$('.cn-bonus').click();
assert.ok($('.cn-pop'));
assert.equal($('.cn-pop .cn-bonus-art').getAttribute('aria-hidden'), 'true');
tick();
assert.equal(connect.timeMs, connectTime);
$('.cn-bonus').click();
assert.equal($('[data-remove]').textContent, 'Usuń ostatnią');
assert.equal($('[data-submit]').textContent, 'Sprawdź');
assert.ok($('[data-submit]').disabled);
tap(1);
tap(2);
assert.equal(draft(), 'ca');
assert.equal($('polyline').getAttribute('points'), '84,50 50,84');
$('[data-remove]').click();
assert.equal(draft(), 'c');
guide('connect', '.cw');
assert.equal(draft(), 'c');
tap(2);
tap(3);
assert.equal(draft(), 'cat');
$('[data-submit]').click();
assert.deepEqual(connect.found, ['cat']);
assert.ok($('.cn-tap-actions').hidden);

tap(0);
pointer('down', 2);
pointer('cancel', 2);
assert.equal(draft(), 's');
pointer('down', 2);
pointer('move', 1);
pointer('move', 2);
assert.equal(draft(), 'a');
pointer('move', 1);
pointer('move', 3);
pointer('up', 3);
assert.deepEqual(connect.found, ['cat', 'act']);
assert.ok($('.cn-tap-actions').hidden);
for (const key of ['s', 'a', 't', 'Enter']) typed(key);
assert.deepEqual(connect.found, ['cat', 'act', 'sat']);
tap(0);
$('[data-remove]').click();
assert.ok($('.cn-tap-actions').hidden);
assert.equal($('polyline').getAttribute('points'), '');
connect.bonus.push('cast');
$('.cn-bonus').click();
assert.equal($('.cn-pop .cn-bonus-art'), null);
assert.equal($('.cn-pop .words').textContent, 'cast');
stop();

const practiceResult = { ...connect, id: 'connect-practice-result', status: 'gaveup',
  practice: true, hints: 1, shown: ['4-1'] };
recordConnectEnd(practiceResult, { h: 1 });
location.hash = '#/result/' + practiceResult.id;
await connectGameScreen(root, practiceResult.id, true);
const resultBadge = $('.topbar .practice-badge');
assert.equal(resultBadge.textContent, '');
assert.equal(resultBadge.getAttribute('aria-label'), 'Trening');
assert.equal(resultBadge.getAttribute('title'), 'Trening');
assert.equal(resultBadge.innerHTML, badge.innerHTML);

const tiles = newGame({ mode: 'tiles', lang: 'en', toasted: true,
  state: newTiles({ lang: 'en', players: [{}, { cpu: 'expert' }], first: 0, seed: 3, rules: { rating: false } }) });
location.hash = '#/game/' + tiles.id;
stop = await tilesGameScreen(root, tiles.id);
assert.equal($('.topbar'), null);
assert.equal($('.tl-exit').getAttribute('href'), '#/games/tiles');
assert.equal($('.tl-exit').textContent, 'Zapisz i wyjdź');
const tilesOptions = openGameOptions();
assert.deepEqual([...tilesOptions.querySelectorAll('[role=tab]')].map(tab => tab.dataset.tab), ['history', 'look', 'players', 'sound']);
tilesOptions.querySelector('.gs-close').click();
$('[data-open="hist"][data-who="0"]').click();
assert.ok($('.tl-panel-head .tl-x.close-button svg'));
$('.tl-x').click();
assert.equal($('.tl-panel'), null);
const flights = new Map();
const scoreFrames = new Map();
let frameId = 0;
globalThis.requestAnimationFrame = fn => { scoreFrames.set(++frameId, fn); return frameId; };
globalThis.cancelAnimationFrame = id => scoreFrames.delete(id);
function stepScore(ms) {
  for (const [id, fn] of [...scoreFrames]) {
    scoreFrames.delete(id);
    fn(performance.now() + ms);
  }
}
window.HTMLElement.prototype.animate = function () {
  const animation = { finished: Promise.resolve(), cancel() {} };
  flights.set(this, animation);
  return animation;
};
Object.defineProperty($('.tl-motion'), 'offsetWidth', { value: 100 });
const measure = window.HTMLElement.prototype.getBoundingClientRect;
window.HTMLElement.prototype.getBoundingClientRect = () => box;
const activity = () => root.firstElementChild.dispatchEvent(new window.Event('pointerdown', { bubbles: true }));
activity();
tick();
assert.equal(tiles.timeMs, 1000);
$('[data-open="check"]').click();
assert.ok($('.tl-panel'));
tick();
assert.equal(tiles.timeMs, 2000);   // Tiles counts while a panel is open and during the others' turns
$('[data-act="close"]').click();
$('[data-act="pass"]').click();
$('[data-act="passYes"]').click();
assert.equal(tiles.state.turn, 1);
activity();
tick();
assert.equal(tiles.timeMs, 3000);
await new Promise(resolve => setTimeout(resolve, 1000));
const computerScore = tiles.state.moves.at(-1).score;
assert.ok($('.tl-score-flight') && computerScore > 0);
assert.ok([...flights.keys()].some(el => el.matches('.tb .t')));
assert.equal($('.ps.pc0 .total').textContent, '0');
assert.equal($('.ps.pc1 .total').textContent, '0');
assert.equal($('.ps.pc1 .delta').textContent, '+0');
// Opening History during the flight leaves the count running on the computer's card.
$('[data-open="hist"][data-who="1"]').click();
assert.ok($('.tl-panel'));
stepScore(20000);
assert.equal($('.tl-score-flight'), null);
assert.equal($('.ps.pc1 .total').textContent, String(computerScore));
assert.equal($('.ps.pc1 .delta').textContent, '+' + computerScore);
delete globalThis.requestAnimationFrame;
delete globalThis.cancelAnimationFrame;
delete window.HTMLElement.prototype.animate;
window.HTMLElement.prototype.getBoundingClientRect = measure;
stop();

// Each tap restarts from the visible positions, including racks with repeated letters.
const shuffledState = newTiles({ lang: 'en', players: [{}, { cpu: 'expert' }], first: 0, seed: 3 });
shuffledState.racks[0] = [...'letters'];
const shuffledGame = { ...base('tiles'), id: 'tiles-shuffle', state: shuffledState, toasted: true };
stop = await open(tilesGameScreen, shuffledGame);
const rackTiles = () => [...document.querySelectorAll('.tl-rack .rt')];
const rackLetters = () => rackTiles().map(tile => tile.firstChild.textContent).join('');
const shuffle = () => $('[data-act="shuffle"]').click();
const animations = new Map(), random = Math.random;
window.HTMLElement.prototype.getBoundingClientRect = function () {
  if (!this.matches('.tl-rack .rt')) return box;
  return { ...box, left: Number(this.dataset.slot) * 40 + (animations.get(this)?.offset ?? 0) };
};
window.HTMLElement.prototype.animate = function (frames, options) {
  const flight = { frames, options, offset: 20, cancelled: false, cancel() { this.cancelled = true; } };
  animations.set(this, flight);
  return flight;
};
try {
  Math.random = () => 0;
  shuffle();
  assert.equal(rackLetters(), 'ettersl');
  const firstFlights = rackTiles().map(tile => animations.get(tile));
  assert.equal(firstFlights[0].frames[0].transform, 'translate(40px, 0px)');
  assert.equal(firstFlights[0].options.duration, 230);
  shuffle();
  assert.equal(rackLetters(), 'ttersle');
  assert.ok(firstFlights.every(flight => flight.cancelled));
  assert.equal(animations.get(rackTiles()[0]).frames[0].transform, 'translate(60px, 0px)');
  reducedMotion = true;
  shuffle();
  assert.equal(rackLetters(), 'terslet');
  assert.ok(rackTiles().every(tile => !animations.has(tile)));
  assert.equal(animations.size, 14);
} finally {
  stop();
  reducedMotion = false;
  Math.random = random;
  delete window.HTMLElement.prototype.animate;
  window.HTMLElement.prototype.getBoundingClientRect = measure;
}

for (const bonus of [50, 0]) {
  const state = newTiles({ lang: 'en', players: [{}, { cpu: 'expert' }], first: 0, seed: 3, rules: { rating: false, bingo: bonus } });
  state.racks[0] = [...'letters'];
  const game = { ...base('tiles'), id: 'tiles-bingo-' + bonus, state, toasted: true };
  stop = await open(tilesGameScreen, game);
  $('.tl-board').getBoundingClientRect = $('.tb').getBoundingClientRect = () => box;
  for (const type of ['down', 'up']) {
    const e = new window.MouseEvent('pointer' + type, { bubbles: true, cancelable: true, clientX: 50, clientY: 50 });
    Object.defineProperties(e, { pointerId: { value: 1 }, isPrimary: { value: true } });
    $('.tb').dispatchEvent(e);
  }
  typed('l');
  assert.equal($('.tb .t.new.settling').firstChild.textContent, 'l');
  for (const ch of 'etters') typed(ch);
  assert.equal(document.querySelectorAll('.tb .t.new.settling').length, 1);
  assert.equal(document.querySelectorAll('.tb .t.new').length, 7);
  const preview = $('[data-points="draft"]');
  preview.click();
  assert.equal($('.tl-calc-total strong').firstChild.textContent.trim(), preview.textContent);
  $('.tl-points-dialog .gs-close.close-button').click();
  assert.equal($('.tl-points-dialog'), null);
  $('[data-act="play"]').click();
  assert.ok(game.state.moves[0].bingo);
  // the seven-tile bonus is not shown on the player's card any more (owner, 2026-11-30)
  assert.equal($('.ps-bingo'), null);
  stop();
}
const resultStyles = document.createElement('style');
resultStyles.textContent = readFileSync(new URL('../app/css/app.css', import.meta.url), 'utf8');
document.head.append(resultStyles);
for (const hints of [0, 1]) {
  const state = newTiles({ lang: 'en', players: [{}, { cpu: 'expert' }], first: 0, seed: 3 });
  state.hints[0] = hints;
  const game = { ...base('tiles'), id: 'tiles-result-' + hints, state: resign(state, 0), toasted: true };
  stop = await open(tilesGameScreen, game);
  // owner 2026-12-02 (4B): the round settings have their own section; the score card is just "Final score"
  assert.equal($('.result-head > .eyebrow').textContent, t('tiles.end.final'));
  const keep = $('.result-head [data-keep]');
  assert.equal(keep.textContent, '');
  assert.equal(keep.getAttribute('aria-label'), t('lastGames.keep'));
  assert.equal(keep.title, t('lastGames.keep'));
  const button = getComputedStyle(keep);
  assert.equal(button.width, '44px');
  assert.equal(button.minHeight, '44px');
  assert.equal(button.borderTopWidth, '0px');
  assert.equal(button.backgroundColor, 'rgba(0, 0, 0, 0)');
  const star = getComputedStyle(keep.querySelector('svg.keep-star'));
  assert.equal(star.display, 'inline-block');
  assert.equal(star.width, '20px');
  assert.deepEqual([...document.querySelectorAll('.result-stats span')].map(el => el.textContent),
    hints ? [`1 ${plural(1, 'tiles.end.hints')}`] : []);
  stop();
}
resultStyles.remove();
assert.equal(intervals.size, 0);
Object.assign(globalThis, { setInterval: realInterval, clearInterval: realClear });
// Dismiss queued achievement notices before tearing down the document their callbacks use.
while ($('.achievement-notice')) $('.achievement-notice').click();

// Use the real router and browser history, including Back after going Forward.
const waitFor = async (condition, message, attempts = 100) => {
  for (let attempt = 0; attempt < attempts; attempt++) {
    if (condition()) return;
    await new Promise(resolve => setTimeout(resolve, 5));
  }
  assert.fail(message);
};
Object.assign(settings, { lang: 'en', langChosen: true, myName: 'Player', myNameAsked: true, updateCheck: false });
Object.assign(globalThis, {
  history: window.history,
  MutationObserver: window.MutationObserver,
  requestAnimationFrame: window.requestAnimationFrame.bind(window),
  cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
});
document.fonts = { load: async () => {}, ready: Promise.resolve() };
window.HTMLElement.prototype.animate = () => ({ cancel() {} });
window.LXStartup = { step() {}, finish() {}, fail: error => { throw error; } };
history.replaceState(null, '', '#/whatsnew');
const originalSetInterval = globalThis.setInterval;
globalThis.setInterval = (callback, delay) => window.setInterval(callback, delay);
await import('../app/js/main.js');
await waitFor(() => document.documentElement.dataset.ready, 'router starts');
globalThis.setInterval = originalSetInterval;

let navigationChecks = 0;
const screen = async (hash, name) => {
  await waitFor(() => location.hash === hash && root.firstElementChild?.dataset.screen === name,
    `expected ${name} at ${hash}, got ${root.firstElementChild?.dataset.screen} at ${location.hash}`);
  navigationChecks++;
};
const arrow = () => $('.topbar a.game-back').click();
const hardwareBack = () => assert.equal(window.LXNavigationBack(), true);
await screen('#/whatsnew', 'whatsnew');
arrow();
await screen('#/settings', 'settings');
hardwareBack();
await screen('#/', 'menu');
assert.equal(window.LXNavigationBack(), false);
navigationChecks++;

settings.seenVersion = '0.65.0';
window.dispatchEvent(new window.Event('lexling:update'));
$('.upd-text[href="#/whatsnew"]').click();
await screen('#/whatsnew', 'whatsnew');
arrow();
await screen('#/', 'menu');
history.forward();
await screen('#/whatsnew', 'whatsnew');
hardwareBack();
await screen('#/', 'menu');

$('[data-icon="settings"]').click();
await screen('#/settings', 'settings');
$('[data-section="whatsnew"]').click();
await screen('#/whatsnew', 'whatsnew');
arrow();
await screen('#/settings', 'settings');
typed('Escape');
await screen('#/', 'menu');

$('[data-icon="achievements"]').click();
await screen('#/achievements', 'achievements');
location.hash = '#/settings';
await screen('#/settings', 'settings');
arrow();
await screen('#/achievements', 'achievements');
hardwareBack();
await screen('#/', 'menu');

location.hash = '#/kept-games';
await screen('#/last-games', 'last-games');
arrow();
await screen('#/', 'menu');

// Resume a saved game from its own list, then save and exit and use the list's Back arrow.
for (const game of [
  { ...base('guess'), cat: 'all', secret, guesses: [] },
  { ...base('letters'), len: 3, tries: 6, secret, guesses: [] },
  { ...connect, found: [], shown: [], bonus: [], hints: 0 },
  { ...base('tiles'), state: newTiles({ lang: 'en', players: [{ name: 'Player' }, { name: 'Opponent' }], first: 0, seed: 3 }) },
]) {
  game.id = 'save-exit-' + game.mode;
  putSave(game);
  const list = '#/games/' + game.mode;
  location.hash = list;
  await screen(list, 'games');
  $(`.save[data-id="${game.id}"] .save-resume`).click();
  await screen('#/game/' + game.id, game.mode === 'guess' ? 'game' : game.mode);
  const exit = $('.save-exit, .tl-exit');
  assert.equal(exit.textContent, 'Save & exit');
  assert.equal(exit.querySelector('svg').getAttribute('aria-hidden'), 'true');
  assert.ok(exit.querySelector('svg path[d^="M5 19V5"]'));
  exit.click();
  await screen(list, 'games');
  assert.ok($(`.save[data-id="${game.id}"] .save-resume`));
  arrow();
  await screen('#/', 'menu');
}

// Continue shows the score immediately, then adds the interactive match details.
{
  let state = newTiles({ lang: 'en', players: [{ name: 'Player' }, { name: 'Opponent' }],
    first: 0, seed: 3, rules: { rating: false } });
  state.racks[0].splice(0, 3, ...'cat');
  state = tilesApply(state, { type: 'place', ms: 1100, placed: [...'cat'].map((ch, i) => ({ r: 7, c: 7 + i, ch })) }, () => true);
  while (!state.over) state = tilesApply(state, { type: 'pass', ms: 1200 });
  const game = { ...base('tiles'), id: 'tiles-continue', state };
  putSave(game);
  location.hash = '#/game/' + game.id;
  await screen(location.hash, 'tiles');
  await waitFor(() => $('[data-act=endGo]'), 'rack settlement shows Continue', 500);
  $('[data-act=endGo]').click();
  assert.ok($('.tl-result'));
  assert.equal($('.tl-endstep, .tl-end-summary'), null);
  await waitFor(() => $('.tl-end-summary'), 'result details are added after the score');
  assert.equal($('.tl-summary-moves').children.length, state.moves.length);
  assert.deepEqual([...document.querySelectorAll('.tl-highlight-words [role=img]')].map(word => word.getAttribute('aria-label')), ['CAT', 'CAT']);
  assert.equal($('.tl-round-time b').textContent, duration(state.log.reduce((ms, action) => ms + action.ms, 0)));
  assert.deepEqual([...document.querySelectorAll('.tl-time-rows b')].map(row => row.textContent), state.clock.map(duration));
  $('[data-replay]').click();
  assert.equal($('.tl-replay-controls').hidden, false);
  $('.result-actions a[href="#/"]').click();
  await screen('#/', 'menu');
}

location.hash = '#/game/save-exit-connect';
await screen('#/game/save-exit-connect', 'connect');
$('.save-exit').click();
await screen('#/games/connect', 'games');
hardwareBack();
await screen('#/', 'menu');

location.hash = '#/settings';
await screen('#/settings', 'settings');
location.hash = '#/games/connect';
await screen('#/games/connect', 'games');
$('.save[data-id="save-exit-connect"] .save-resume').click();
await screen('#/game/save-exit-connect', 'connect');
$('.save-exit').click();
await screen('#/games/connect', 'games');
arrow();
await screen('#/', 'menu');

const dialog = () => $('.leave-linked-game[open]');
function checkLeavePrompt(press, hash, language = 'en') {
  const gameScreen = root.firstElementChild;
  press();
  assert.equal(location.hash, hash);
  assert.equal(dialog().querySelector('.help').textContent, language === 'pl'
    ? 'Opuścisz grę wieloosobową. Wyjść?' : 'You will leave the multiplayer game. Leave?');
  const actions = [...dialog().querySelectorAll('.gs-acts .btn-ghost')];
  assert.deepEqual(actions, [dialog().querySelector('[data-stay]'), dialog().querySelector('[data-leave]')]);
  assert.equal(actions[1].textContent, language === 'pl' ? 'Wyjdź' : 'Leave');
  assert.equal(dialog().querySelector('[data-stay]').textContent, language === 'pl' ? 'Zostań' : 'Stay');
  dialog().querySelector('[data-stay]').click();
  assert.equal(dialog(), null);
  assert.equal(location.hash, hash);
  assert.equal(root.firstElementChild, gameScreen);
  navigationChecks++;
}
window.__netMock = { lan: {
  state: async () => ({ supported: true, on: true }),
  addListener: () => ({ remove() {} }),
  host: async () => ({}),
  close: async () => {},
} };
const tilesLink = { ...base('tiles'), id: 'linked-tiles', link: { kind: 'lan', role: 'host', me: 0, local: [0] },
  state: newTiles({ lang: 'en', players: [{ name: 'Host' }, { name: 'Guest' }], first: 0, seed: 3 }) };
tilesLink.link.id = tilesLink.id;
putSave(tilesLink);
const tilesHash = '#/game/' + tilesLink.id;
location.hash = tilesHash;
await screen(tilesHash, 'tiles');
const tilesExit = () => $('.tl-exit').click();
assert.equal($('.tl-exit').textContent, 'Exit');
checkLeavePrompt(tilesExit, tilesHash);
checkLeavePrompt(hardwareBack, tilesHash);
const escBack = () => typed('Escape');
checkLeavePrompt(escBack, tilesHash);
escBack();
escBack();
assert.equal(dialog(), null);
assert.equal(location.hash, tilesHash);
const waitExit = () => $('[data-act="netLeave"]').click();
assert.equal($('[data-act="netLeave"]').textContent, 'Exit');
checkLeavePrompt(waitExit, tilesHash);
assert.equal(getSave(tilesLink.id), tilesLink);
waitExit();
dialog().querySelector('[data-leave]').click();
await screen('#/games/tiles', 'games');
assert.equal(getSave(tilesLink.id), tilesLink);

for (const [game, language] of [
  [{ ...base('letters'), len: 3, tries: 6, secret, guesses: [] }, 'pl'],
  [{ ...connect, ...base('connect'), found: [], shown: [], bonus: [] }, 'en'],
]) {
  setLang(language);
  game.id = 'linked-' + game.mode;
  game.link = { kind: 'bt', role: 'guest' };
  putSave(game);
  const hash = '#/game/' + game.id;
  location.hash = hash;
  await screen(hash, game.mode);
  const exit = () => $('.save-exit').click();
  assert.equal($('.save-exit').textContent, language === 'pl' ? 'Wyjdź' : 'Exit');
  checkLeavePrompt(exit, hash, language);
  if (game.mode === 'connect') {
    // The native entry point follows history even when it differs from the exit link.
    hardwareBack();
    dialog().querySelector('[data-leave]').click();
    await screen('#/games/letters', 'games');
  } else {
    exit();
    dialog().querySelector('[data-leave]').click();
    await screen('#/games/letters', 'games');
  }
}

// Open a guest card through the real router. A restarted LAN host has a new port.
{
  const initial = newTiles({ lang: 'en', players: [{ name: 'Adam' }, { name: 'Tymon' }], first: 0, seed: 3, rules: { rating: false } });
  const id = 'tiles-guest-resume', room = 'ABCDEF', key = '12'.repeat(16), rotatedKey = '34'.repeat(16);
  const guest = { ...base('tiles'), id, state: initial, link: { kind: 'lan', role: 'guest', id, me: 1, started: true, room, key,
    hostAddress: '192.168.4.17:47123' } };
  const address = '192.168.4.17:57192', sockets = new Map(), joins = [];
  const hNonce = '56'.repeat(16);
  let welcomeLog = [{ type: 'pass', ms: 14 }], hostKey = key, guestNonce, hostMode = 'valid';
  const incoming = m => sockets.get('message')({ id: 'guest', text: JSON.stringify(m) });
  const proof = (...fields) => createHmac('sha256', hostKey).update(fields.join('|')).digest('hex');
  window.__netMock.lan = {
    state: async () => ({ on: true }),
    search: async () => { sockets.get('found')({ name: 'Lexling ' + room, address }); },
    stopSearch: async () => {},
    addListener: (event, fn) => { sockets.set(event, fn); return { remove: () => sockets.delete(event) }; },
    join: async ({ address }) => { joins.push(address); sockets.get('connected')({ id: 'guest', role: 'guest' }); },
    send: async ({ text }) => {
      const m = JSON.parse(text);
      if (m.t === 'hello') {
        assert.deepEqual([m.resumeProof, m.resume.id, m.resume.seat, m.resume.key], [true, id, 1, undefined]);
        guestNonce = m.resume.n;
        if (hostMode === 'legacy') return incoming({ t: 'refused' });
        return incoming({ t: 'resumeChallenge', hNonce,
          proof: hostMode === 'wrong' ? '00'.repeat(32) : proof('host', id, 1, guestNonce, hNonce) });
      }
      if (m.t !== 'resumeProof') return;
      assert.equal(m.proof, proof('guest', id, 1, hNonce, guestNonce));
      const { lang, board, players, start, words, rules } = initial;
      hostKey = hostKey === key ? rotatedKey : '78'.repeat(16);
      incoming({ t: 'welcome', id, seat: 1, host: 0, room, setup: { lang, board, players, ...start, words, rules },
        log: welcomeLog, here: [true, true], seatKey: hostKey, resumeProof: true, resumeNonce: guestNonce });
    },
    close: async () => {},
  };
  putSave(guest);
  location.hash = '#/games/tiles';
  await screen('#/games/tiles', 'games');
  const resumeButton = () => $(`.save[data-id="${id}"] .save-resume`);
  await waitFor(resumeButton, 'guest save is listed');
  const resume = () => resumeButton().click();
  resume();
  await screen('#/game/' + id, 'tiles');
  await waitFor(() => guest.state.log.length === 1, 'guest receives the missing move');
  assert.deepEqual([joins, guest.state], [[address], tilesApply(initial, welcomeLog[0])]);
  $('.tl-exit').click();
  dialog().querySelector('[data-leave]').click();
  await screen('#/games/tiles', 'games');
  const stored = JSON.parse(localStorage.getItem('wg.saves')).find(g => g.id === id);
  assert.deepEqual([stored.state.log, stored.link.conn, stored.link.key], [welcomeLog, undefined, rotatedKey]);
  welcomeLog = [{ type: 'pass', ms: 20 }];
  resume();
  await screen('#/game/' + id, 'tiles');
  await waitFor(() => $('.tl-wait strong')?.textContent === t('net.ended.saveConflict'), 'guest sees an incompatible-save message');
  assert.deepEqual(guest.state.log, [{ type: 'pass', ms: 14 }]);
  $('.tl-wait [data-act="netBack"]').click();
  dialog().querySelector('[data-leave]').click();
  await screen('#/games/tiles', 'games');
  for (const [mode, title] of [['wrong', 'wrongHost'], ['legacy', 'updateHost']]) {
    hostMode = mode;
    resume();
    await screen('#/game/' + id, 'tiles');
    await waitFor(() => $('.tl-wait strong')?.textContent === t('net.ended.' + title), 'guest sees ' + title);
    $('.tl-wait [data-act="netBack"]').click();
    dialog().querySelector('[data-leave]').click();
    await screen('#/games/tiles', 'games');
  }
}

root.replaceChildren();
window.close();

console.log(`in-game controls and Connect/Tiles play time passed, ${navigationChecks} navigation checks passed`);
