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
const $ = selector => document.querySelector(selector);
const row = seat => root.querySelector(`[data-seat="${seat}"] .top`);
const trigger = seat => root.querySelector(`[data-edit-player="${seat}"]`);
const nameOfRow = seat => row(seat).querySelector('.tl-setup-name').textContent;
const iconOfRow = seat => row(seat).querySelector('.player-icon').dataset;
const levelOfRow = seat => row(seat).querySelector('.tl-setup-who small').textContent;
const owl = el => el.querySelector('img').getAttribute('src');
setLang('pl');
settings.newGame = { lang: 'en' };
settings.rememberSetup = true;
settings.setup = { tiles: { board: 'classic', players: [{ name: '', cpu: null }, { name: 'Sowa', cpu: 'medium' }] } };
const cleanup = tilesNewScreen(root, null, () => {});
$('[data-order=list]').click();
assert.equal(trigger(0).getAttribute('aria-label'), 'Edytuj');
assert.equal(nameOfRow(1), 'Sowa');
assert.equal(trigger(1).getAttribute('aria-label'), 'Edytuj');
assert.equal(levelOfRow(1), t(levelKey('medium')));
assert.equal(owl(row(1)), 'img/bots/owl-medium.webp');
assert.ok($('#board-size-list').classList.contains('setup-picker-list-framed'));
assert.equal($('.tl-players [role=switch]'), null);
assert.equal(row(0).querySelector('[data-rm]').disabled, true);
assert.equal(row(1).querySelector('[data-rm]').disabled, true);
assert.equal($('#tl-min-players').textContent, t('tiles.setup.minPlayers'));
row(1).querySelector('[data-rm]').click();
assert.ok(row(1));

$('[data-add]').click();
assert.equal($('dialog').getAttribute('aria-label'), 'Dodaj gracza');
assert.deepEqual([...document.querySelectorAll('[data-player-type]')].map(b => b.textContent), ['Osoba', 'Komputer']);
$('[data-player-type=person]').click();
const addPerson = $('.tl-person-form');
const iconField = (form, field) => form.querySelector(`[data-icon-field=${field}]`);
const chooseIcon = (form, field, value) => {
  iconField(form, field).click();
  const picker = $('.player-icon-dialog[open]');
  assert.ok(picker);
  picker.querySelector(`[data-icon-option=${value}]`).click();
  picker.querySelector('[data-icon-confirm]').click();
};
assert.equal(addPerson.elements.name.value, '');
// the Settings-style preview row: an unset half shows "?" and "Wybierz" (owner, 2026-12-16)
assert.ok(addPerson.querySelector('.player-icon-picker'));
assert.deepEqual([...addPerson.querySelectorAll('[data-icon-field]')].map(button => button.getAttribute('aria-label')), ['Ikona: Wybierz', 'Kolor: Wybierz']);
assert.deepEqual([...addPerson.querySelectorAll('.player-icon-caption')].map(caption => caption.textContent), ['Wybierz', 'Wybierz']);
assert.equal(row(2), null);
addPerson.elements.name.value = 'Kasia';
const ownerAppearance = [settings.iconShape, settings.iconColor, localStorage.getItem('wg.settings')];
iconField(addPerson, 'iconShape').click();
assert.equal($('.player-icon-dialog [aria-pressed=true]'), null);
assert.equal($('.player-icon-dialog [data-icon-confirm]').disabled, true);
$('.player-icon-dialog [data-icon-option=rabbit]').click();
window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
assert.equal($('.player-icon-dialog'), null);
assert.equal(iconField(addPerson, 'iconShape').getAttribute('aria-label'), 'Ikona: Wybierz');
chooseIcon(addPerson, 'iconShape', 'cat');
assert.equal(iconField(addPerson, 'iconShape').getAttribute('aria-label'), 'Ikona: ' + t('player.shape.cat'));
assert.equal(iconField(addPerson, 'iconColor').getAttribute('aria-label'), 'Kolor: Wybierz');
chooseIcon(addPerson, 'iconColor', 'blue');
assert.deepEqual([settings.iconShape, settings.iconColor, localStorage.getItem('wg.settings')], ownerAppearance);
assert.equal(row(2), null);
addPerson.querySelector('[type=submit]').click();
await setImmediate();
assert.equal($('dialog'), null);
assert.equal(document.activeElement, $('[data-add]'));
assert.equal(nameOfRow(2), 'Kasia');
trigger(2).click();
const editPerson = $('.tl-person-form');
assert.equal(editPerson.elements.name.value, 'Kasia');
assert.equal(iconField(editPerson, 'iconShape').getAttribute('aria-label'), 'Ikona: ' + t('player.shape.cat'));
assert.equal(iconField(editPerson, 'iconColor').getAttribute('aria-label'), 'Kolor: ' + t('accent.blue'));
iconField(editPerson, 'iconColor').click();
assert.equal($('.player-icon-dialog [aria-pressed=true]').dataset.iconOption, 'blue');
$('.player-icon-dialog .gs-close').click();
editPerson.elements.name.value = 'Ania';
editPerson.querySelector('[type=submit]').click();
await setImmediate();
assert.equal(nameOfRow(2), 'Ania');
assert.equal(iconOfRow(2).playerShape, 'cat');
assert.equal(iconOfRow(2).playerColor, 'blue');
assert.equal(document.activeElement, trigger(2));
assert.equal($('#tl-min-players'), null);
assert.equal(row(2).querySelector('[data-rm]').disabled, false);
$('[data-order=random]').click();
assert.equal(nameOfRow(2), 'Ania');
row(2).querySelector('[data-rm]').click();
assert.equal(row(2), null);
assert.equal(row(1).querySelector('[data-rm]').disabled, true);

for (let seat = 2; seat <= 4; seat++) {
  $('[data-add]').click();
  $('[data-player-type=person]').click();
  $('.tl-person-form [type=submit]').click();
  $('.tl-big-dialog .gs-close')?.click();
}
const humans = [0, 2, 3, 4].map(iconOfRow);
assert.ok(humans.every(icon => icon.playerShape && icon.playerColor));
assert.equal(new Set(humans.map(icon => icon.playerShape)).size, humans.length);
assert.equal(new Set(humans.map(icon => icon.playerColor)).size, humans.length);
for (const seat of [4, 3, 2]) row(seat).querySelector('[data-rm]').click();

$('[data-add]').click();
const addDialog = $('dialog');
$('[data-player-type=computer]').click();
assert.equal($('dialog'), addDialog);
assert.equal(addDialog.getAttribute('aria-label'), 'Poziom komputera');
assert.equal(row(2), null);
assert.equal(addDialog.querySelector('[aria-pressed=true]'), null);
$('[data-player-back]').click();
assert.equal($('dialog'), addDialog);
assert.equal(addDialog.getAttribute('aria-label'), 'Dodaj gracza');
$('[data-player-type=computer]').click();
$('dialog [data-level-colour=hard] img').click();
await setImmediate();
assert.equal($('dialog'), null);
assert.equal(owl(row(2)), 'img/bots/owl-hard.webp');
assert.equal(levelOfRow(2), t(levelKey('hard')));
assert.equal(row(2).querySelector('.tl-setup-name').textContent, 'Komputer 2');

$('[data-order=list]').click();
trigger(2).click();
assert.equal($('dialog [aria-pressed=true]').dataset.levelColour, 'hard');
$('dialog [data-level-colour=easy] img').click();
await setImmediate();
assert.equal(document.activeElement, trigger(2));
assert.equal(owl(row(2)), 'img/bots/owl-easy.webp');
assert.equal(levelOfRow(2), t(levelKey('easy')));

trigger(1).querySelector('svg').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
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
assert.equal(owl(row(1)), 'img/bots/owl-medium.webp');

trigger(1).click();
document.querySelector('dialog [data-level-colour=expert] img').click();
await setImmediate();
assert.equal(document.activeElement, trigger(1));
assert.equal(levelOfRow(1), t(levelKey('expert')));
assert.equal(owl(row(1)), 'img/bots/owl-expert.webp');
assert.equal(owl(row(2)), 'img/bots/owl-easy.webp');

root.querySelector('form').dispatchEvent(new window.Event('submit', { cancelable: true }));
await setImmediate();
assert.deepEqual(listSaves()[0].state.players.map(p => p.cpu), [null, 'expert', 'easy']);
trigger(2).click();
cleanup();
assert.equal(document.querySelector('dialog'), null);
games(root, 'tiles', () => {});
assert.equal(root.querySelectorAll('.vs-player').length, 3);
assert.deepEqual([...root.querySelectorAll('.vs .has-bot')].map(owl),
  ['img/bots/owl-expert.webp', 'img/bots/owl-easy.webp']);
const state = listSaves()[0].state;
newSave({ mode: 'tiles', lang: 'en', state: { ...state, players: state.players.slice(0, 2), scores: [9, 156] },
  link: { role: 'host', kind: 'web' } });
games(root, 'tiles', () => {});
const pair = root.querySelector('.vs-pair');
const away = [...pair.querySelector('.vs-away').children];
assert.equal(pair.querySelector('.vs-player:first-child .num').textContent, '9');
assert.equal(pair.children[1].textContent, ':');
assert.equal(away[0].textContent, '156');
assert.equal(away[1].textContent, 'Sowa');
assert.equal(owl(away[2]), 'img/bots/owl-expert.webp');
assert.ok(pair.closest('.save').querySelector('.save-meta').textContent.includes(t('net.tag.web')));

const four = newSave({ mode: 'tiles', lang: 'en',
  state: { ...state, players: [...state.players, { name: '<Alicja>' }], scores: [4, 25, 167, -8] } });
games(root, 'tiles', () => {});
const fourPlayers = root.querySelector(`.save[data-id="${four.id}"] .vs`);
assert.equal(fourPlayers.classList.contains('vs-pair'), false);
assert.deepEqual([...fourPlayers.querySelectorAll('.vs-player .num')].map(el => el.textContent), ['4', '25', '167', '-8']);
assert.equal(fourPlayers.lastElementChild.querySelector('.vs-name').textContent, '<Alicja>');
window.close();
console.log('Tiles player appearance, add, rename, remove, level picker, focus, and saved owls passed');
