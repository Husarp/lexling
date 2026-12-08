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
const { newGameScreen, lettersNewScreen, connectNewScreen, tilesNewScreen } = await import('../app/js/screens.js');
setLang('en');
settings.lang = 'en';
settings.langChosen = true;
settings.newGame = { lang: 'en' };
const root = document.querySelector('#root');
const $ = sel => root.querySelector(sel);

function checkStartFooter(label = 'Start game') {
  const footer = $('.app > .main + .tl-start-footer.setup-start-fade');
  assert.ok(footer);
  const start = footer.querySelector('button[type=submit]');
  assert.equal(start.form, $('form'));
  assert.equal(start.querySelector('.arrow').textContent, '→');
  assert.equal(start.textContent.trim(), label + ' →');
}

function open(screen, mode, middle) {
  location.hash = '#/new/' + mode;
  screen(root, mode, () => {});
  const sections = [...root.querySelectorAll('form > .tl-setup-section')];
  assert.deepEqual(sections.map(s => s.classList[1]), ['tl-setup-level', 'tl-setup-' + middle, 'tl-setup-rules']);
  assert.ok(sections.every(s => s.querySelector('header > .tl-setup-art')));
  assert.ok([...root.querySelectorAll('details')].every(d => !d.open));
  assert.equal($('#game-name').closest('details').open, false);
  checkStartFooter();
}

async function start() {
  $('.tl-setup-footer button').click();
  await setImmediate();
  return getSave(location.hash.split('/').pop());
}

function chooseCategory(viaKeyboard) {
  const field = $('#category'), list = $('#category-list');
  const key = (node, name) => node.dispatchEvent(new window.KeyboardEvent('keydown', { key: name, bubbles: true }));
  const rows = [...list.querySelectorAll('[role=option]')];
  let top = 200;
  field.getBoundingClientRect = () => ({ top, bottom: top + 44, left: 20, width: 350 });
  Object.defineProperties(list, {
    scrollHeight: { value: 900 },
    offsetHeight: { get: () => Number.parseFloat(list.style.maxHeight) || 218 },
    clientHeight: { get: () => list.offsetHeight - 2 },
  });
  assert.equal(list.hidden, true);
  assert.equal(field.getAttribute('aria-expanded'), 'false');
  assert.equal(rows[0].getAttribute('aria-selected'), 'true');
  field.click();
  assert.equal(list.hidden, false);
  assert.equal(field.getAttribute('aria-expanded'), 'true');
  assert.equal(document.activeElement, list);
  assert.equal(list.style.top, '249px');
  assert.equal(list.style.maxHeight, '218px');
  assert.equal(list.getAttribute('aria-activedescendant'), rows[0].id);
  field.click();
  assert.equal(list.hidden, true);
  field.click();
  $('.tl-setup-rules h2').click();
  assert.equal(list.hidden, true);
  top = window.innerHeight - 110;
  field.click();
  assert.equal(list.style.top, top - 5 - 218 + 'px');
  key(list, 'Escape');
  assert.equal(list.hidden, true);
  assert.equal(document.activeElement, field);
  key(field, 'ArrowDown');
  if (viaKeyboard) {
    key(list, 'ArrowDown');
    assert.equal(list.getAttribute('aria-activedescendant'), rows[1].id);
    assert.equal(rows[0].getAttribute('aria-selected'), 'true');
    key(list, 'Enter');
  } else {
    rows[1].querySelector('span').click();
  }
  assert.equal(list.hidden, true);
  assert.equal(field.getAttribute('aria-expanded'), 'false');
  assert.equal(field.querySelector('.setup-picker-value').textContent, 'Animals');
  assert.equal(list.querySelector('[aria-selected=true]').dataset.value, 'animals');
}
const css = readFileSync(new URL('../app/css/app.css', import.meta.url), 'utf8');
assert.match(css, /\.setup-picker-list\{[^}]*position:fixed[^}]*overflow:auto/);
assert.match(css, /\.tl-start-footer\{[^}]*position:sticky;bottom:0;[^}]*padding:6px max\(var\(--gutter\),calc\(\(100% - var\(--col\)\) \/ 2 \+ var\(--gutter\)\)\) 8px\s*\}/);
assert.match(css, /\.tl-start-footer > \[type=submit\]\{width:100%;min-height:calc\(43px \* var\(--button-scale\)\)/);
assert.match(css, /\.setup-start-fade\{border-top:0\}/);
assert.match(css, /\.setup-start-fade::before\{[^}]*height:28px;[^}]*background:linear-gradient\(/);
assert.match(css, /\.tl-setup \.main\{[^}]*padding-bottom:24px/);
assert.match(css, /#root\{[^}]*height:var\(--safe-height\)/);
assert.match(css, /--safe-b:max\(env\(safe-area-inset-bottom,0px\),var\(--safe-area-inset-bottom,0px\)\)/);

open(newGameScreen, 'guess', 'word');
chooseCategory(true);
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
chooseCategory(false);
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
assert.equal(settings.setup.letters.cat, 'animals');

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

location.hash = '#/new/tiles';
const closeTiles = tilesNewScreen(root, 'tiles', () => {});
checkStartFooter();
closeTiles?.();

setLang('pl');
for (const [mode, screen] of Object.entries({
  guess: newGameScreen, letters: lettersNewScreen, connect: connectNewScreen, tiles: tilesNewScreen,
})) {
  location.hash = '#/new/' + mode;
  const close = screen(root, mode, () => {});
  checkStartFooter('Rozpocznij grę');
  close?.();
}

console.log('4 New game setups share a pinned Start with a fade and EN/PL labels; 3 word setups submit; 2 category pickers covered');
