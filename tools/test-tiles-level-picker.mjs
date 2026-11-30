import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setImmediate } from 'node:timers/promises';
import { JSDOM } from 'jsdom';

const { window } = new JSDOM('<main id="root"></main>', { url: 'https://lexling.test/' });
Object.assign(globalThis, { window, document: window.document, localStorage: window.localStorage,
  location: { replace() {} }, getComputedStyle: window.getComputedStyle.bind(window),
  matchMedia: () => ({ matches: false, addEventListener() {} }) });
window.Range.prototype.getBoundingClientRect = () => ({ left: 0, right: 0 });
window.HTMLDialogElement.prototype.showModal = function () {
  this.open = true;
  this.querySelector('[autofocus]').focus();
};
window.HTMLDialogElement.prototype.close = function () {
  this.open = false;
  queueMicrotask(() => this.dispatchEvent(new window.Event('close')));
};
globalThis.fetch = async path => new Response(readFileSync(new URL('../app/' + path, import.meta.url)));

const { setLang, t } = await import('../app/js/i18n.js');
const { games, tilesNewScreen } = await import('../app/js/screens.js');
const { settings, listSaves, newGame: newSave } = await import('../app/js/store.js');
const { LEVEL_ORDER, levelKey } = await import('../app/js/tiles.js');
const root = document.querySelector('#root');
const trigger = seat => root.querySelector(`[data-pick-level="${seat}"]`);
const owl = el => el.querySelector('img').getAttribute('src');
setLang('pl');
settings.newGame = { lang: 'en' };
const cleanup = tilesNewScreen(root, null, () => {});
assert.equal(trigger(0), null);
assert.match(trigger(1).textContent, /Poziom komputera\s+Średni/);
root.querySelector('[data-add]').click();

trigger(1).click();
const dlg = document.querySelector('dialog');
assert.equal(dlg.getAttribute('aria-label'), 'Poziom komputera');
const options = [...dlg.querySelectorAll('.tl-level-option')];
assert.deepEqual(options.map(el => el.dataset.levelColour), LEVEL_ORDER);
for (const [i, level] of LEVEL_ORDER.entries()) {
  assert.equal(owl(options[i]), `img/bots/owl-${level}.webp`);
  assert.equal(options[i].querySelector('strong').textContent, t(levelKey(level)));
  assert.equal(options[i].querySelector('small').textContent, t('tiles.lvHelp.' + level));
}
assert.equal(document.activeElement, dlg.querySelector('[aria-pressed=true]'));
assert.equal(document.activeElement.dataset.levelColour, 'medium');
window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
await setImmediate();
assert.equal(document.querySelector('dialog'), null);
assert.equal(document.activeElement, trigger(1));
assert.equal(trigger(1).dataset.levelColour, 'medium');

trigger(1).click();
document.querySelector('dialog [data-level-colour=expert] img').click();
await setImmediate();
assert.equal(document.activeElement, trigger(1));
assert.equal(owl(trigger(1)), 'img/bots/owl-expert.webp');
assert.equal(owl(root.querySelectorAll('.tl-prow .top')[1]), 'img/bots/owl-expert.webp');
assert.equal(trigger(2).dataset.levelColour, 'medium');

trigger(2).click();
cleanup();
assert.equal(document.querySelector('dialog'), null);
root.querySelector('form').dispatchEvent(new window.Event('submit', { cancelable: true }));
await setImmediate();
assert.deepEqual(listSaves()[0].state.players.map(p => p.cpu), [null, 'expert', 'medium']);
games(root, 'tiles', () => {});
assert.equal(root.querySelectorAll('.vs-player').length, 3);
assert.deepEqual([...root.querySelectorAll('.vs .has-bot')].map(owl),
  ['img/bots/owl-expert.webp', 'img/bots/owl-medium.webp']);
const state = listSaves()[0].state;
newSave({ mode: 'tiles', lang: 'en', state: { ...state, players: state.players.slice(0, 2), scores: [120, 156] } });
games(root, 'tiles', () => {});
const away = [...root.querySelector('.vs-pair .vs-away').children];
assert.equal(away[0].textContent, '156');
assert.equal(away[1].textContent, t('tiles.cpu'));
assert.equal(owl(away[2]), 'img/bots/owl-expert.webp');
window.close();
console.log('Tiles level picker, focus, and saved owls passed');
