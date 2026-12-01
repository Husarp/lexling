import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setImmediate } from 'node:timers/promises';
import { JSDOM } from 'jsdom';

const { window } = new JSDOM('<div id="root"></div>', { url: 'https://lexling.test/' });
Object.assign(globalThis, { window, document: window.document, localStorage: window.localStorage, location: window.location,
  getComputedStyle: window.getComputedStyle.bind(window), matchMedia: () => ({ matches: false, addEventListener() {} }),
  fetch: async path => new Response(readFileSync(new URL('../app/' + path, import.meta.url))),
});
window.Range.prototype.getBoundingClientRect = () => ({ left: 0, right: 0 });

const { settings, getSave } = await import('../app/js/store.js');
const { setLang } = await import('../app/js/i18n.js');
const { newGameScreen, lettersNewScreen, connectNewScreen } = await import('../app/js/screens.js');
setLang('en');
settings.lang = 'en';
settings.langChosen = true;
settings.newGame = { lang: 'en' };
const root = document.querySelector('#root');
const $ = sel => root.querySelector(sel);

function open(screen, mode, middle) {
  location.hash = '#/new/' + mode;
  screen(root, mode, () => {});
  const sections = [...root.querySelectorAll('form > .tl-setup-section')];
  assert.deepEqual(sections.map(s => s.classList[1]), ['tl-setup-level', 'tl-setup-' + middle, 'tl-setup-rules']);
  assert.ok(sections.every(s => s.querySelector('header > .tl-setup-art')));
  assert.ok([...root.querySelectorAll('details')].every(d => !d.open));
  assert.equal($('#game-name').closest('details').open, false);
  const start = $('.tl-setup-footer button');
  assert.equal(start.form, $('form'));
}

async function start() {
  $('.tl-setup-footer button').click();
  await setImmediate();
  return getSave(location.hash.split('/').pop());
}

function chooseCategory(category, label) {
  const select = $('#category');
  select.closest('details').open = true;
  select.value = category;
  select.dispatchEvent(new window.Event('change'));
  assert.equal($('#cat-state').textContent, label);
}

open(newGameScreen, 'guess', 'word');
chooseCategory('animals', 'Animals');
$('[data-band=short]').click();
assert.equal($('[data-band=short]').getAttribute('aria-pressed'), 'true');
$('.friend').closest('details').open = true;
$('.friend .toggle').click();
assert.equal($('#only-new').hidden, true);
assert.equal(document.activeElement, $('input[type=password]'));
assert.equal(await start(), undefined);
assert.equal($('#new-err').hidden, false);
$('input[type=password]').value = 'cat';
assert.equal((await start()).secret, 'cat');
assert.equal(settings.setup.guess.cat, 'animals');

open(lettersNewScreen, 'letters', 'word');
chooseCategory('animals', 'Animals');
$('#any-len').click();
assert.equal($('#len [data-step="1"]').disabled, true);
$('#hist [data-len="4"]').click();
assert.equal($('#any-len').getAttribute('aria-checked'), 'false');
$('#tries').closest('details').open = true;
$('#unlimited').click();
assert.equal($('#tries-state').textContent, 'Unlimited');
assert.equal($('#practice-setup').hidden, false);
await setImmediate();
const letters = await start();
assert.equal(letters.len, 4);
assert.equal(letters.tries, 0);

open(connectNewScreen, 'connect', 'board');
$('[data-diff=easy]').click();
assert.equal($('[data-diff=easy]').getAttribute('aria-pressed'), 'true');
assert.equal($('[data-diff=normal]').getAttribute('aria-pressed'), 'false');
$('#letters [data-step="1"]').click();
$('#two').closest('details').open = true;
$('#two .toggle').click();
$('#game-name').value = 'Circle';
const connect = await start();
assert.equal(connect.letters, 7);
assert.equal(connect.diff, 'easy');
assert.equal(connect.two, true);
assert.equal(connect.name, 'Circle');

console.log('3 New game setups keep their controls and submit from the sticky footer');
