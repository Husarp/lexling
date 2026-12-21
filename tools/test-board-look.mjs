// Board rendering and look controls, including old saves and the final board (owner, 2026-11-14).
// Run: node tools/test-board-look.mjs.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { JSDOM } from 'jsdom';

let passed = 0;
const check = (name, actual, expected) => { assert.deepEqual(actual, expected, name); passed++; };
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const stored = new Map([['wg.settings', JSON.stringify({ lang: 'en', rememberSetupOn: true })]]);
globalThis.localStorage = { getItem: k => stored.get(k) ?? null, setItem: (k, v) => stored.set(k, v) };
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
globalThis.window = Object.assign(new EventTarget(), { Event });
globalThis.document = { documentElement: { dataset: {}, style: { setProperty(k, v) { this[k] = v; } } }, addEventListener() {}, createRange: () => ({}) };
const { settings } = await import('../app/js/store.js');
const { backupPreferences } = await import('../app/js/backup-data.js');
const { t, setLang, plural } = await import('../app/js/i18n.js');
const { newGame, sizeOf, premiums, apply } = await import('../app/js/tiles.js');
const { BOARD_BONUS_LOOKS } = await import('../app/js/board-material.js');
const { boardInner, boardBonusPicker, wireBoardBonus, boardStyleSeg, boardMaterialPicker, wireBoardMaterial, topics, LABEL, BONUS_MARKS, TILE_LOOKS, RATE_LOOKS, tileSwatch, applyTileLook, finalOrder, removedPlayer } = await import('../app/js/tiles-game.js');
const { settingsScreen, tilesNewScreen } = await import('../app/js/screens.js');
const { playerIcon, openGameOptions, gameOptionsHeading, gameAppearanceRows, gameSoundTab, settingRows } = await import('../app/js/ui.js');
const source = read('app/js/tiles-game.js');
const materials = ['plain', 'oak', 'walnut', 'ebony', 'marble', 'felt'];
check('A fresh save defaults to Plain with automatic bonuses',
  [settings.tilesBoardMaterial, settings.tilesBonusLook], ['plain', 'auto']);
for (const look of [...BOARD_BONUS_LOOKS, 'unknown']) {
  stored.set('wg.settings', JSON.stringify({ ...settings, tilesBonusLook: look }));
  const { settings: reloaded } = await import('../app/js/store.js?bonusLook=' + look);
  check(`Saved bonus look ${look} is validated on reload`, reloaded.tilesBonusLook, look === 'unknown' ? 'auto' : look);
}
for (const [tilesBonus, tilesBonusLook, expected] of [[false, undefined, 'grey'], ['text', undefined, 'engraved'],
    [true, undefined, 'auto'], [undefined, undefined, 'auto'], [false, 'tinted', 'tinted']]) {
  const name = JSON.stringify([tilesBonus, tilesBonusLook]);
  stored.set('wg.settings', JSON.stringify({ lang: 'en', buttonSize130On: true, rememberSetupOn: true, myNameOn: true,
    tilesBonus, tilesBonusLook }));
  const { settings: migrated } = await import('../app/js/store.js?legacyBonus=' + name);
  check('Loads the migrated bonus look ' + name, migrated.tilesBonusLook, expected);
  if (tilesBonus !== undefined) {
    const saved = JSON.parse(stored.get('wg.settings'));
    check('Persists the migration without the legacy field ' + name, [saved.tilesBonusLook, 'tilesBonus' in saved], [expected, false]);
  }
}
check('Settings saved before bonus marks still use letters', settings.tilesBonusMarks, 'letters');
{
  const previous = stored.get('wg.settings');
  stored.set('wg.settings', JSON.stringify({ ...settings, tilesBonusMarks: 'symbols' }));
  const { settings: reloaded } = await import('../app/js/store.js?bonusMarks');
  check('Saved symbols survive reload', reloaded.tilesBonusMarks, 'symbols');
  stored.set('wg.settings', previous);
}
for (const [frame, material] of [['plain', 'plain'], ['wood', 'oak'], ['carved', 'walnut'], ['unknown', 'plain']]) {
  stored.set('wg.settings', JSON.stringify({ lang: 'en', tilesFrame: frame, buttonSize130On: true, rememberSetupOn: true, myNameOn: true }));
  const { settings: reloaded } = await import('../app/js/store.js?frame=' + frame);
  check(`Reloading a saved frame of ${frame} migrates to ${material}`, reloaded.tilesBoardMaterial, material);
  check(`Migration saves the new material and removes the old ${frame} frame`,
    [JSON.parse(stored.get('wg.settings')).tilesBoardMaterial, JSON.parse(stored.get('wg.settings')).tilesFrame], [material, undefined]);
}
for (const material of materials) {
  stored.set('wg.settings', JSON.stringify({ ...settings, tilesBoardMaterial: material, tilesFrame: 'wood' }));
  const { settings: reloaded } = await import('../app/js/store.js?material=' + material);
  check(`Saved ${material} takes precedence over a legacy frame`, reloaded.tilesBoardMaterial, material);
  check(`Backup round-trips ${material}`, backupPreferences({ tilesBoardMaterial: material }, true), { tilesBoardMaterial: material });
}
check('Legacy backup migrates Carved', backupPreferences({ tilesFrame: 'carved' }), { tilesBoardMaterial: 'walnut' });
check('Invalid backup material is ignored', backupPreferences({ tilesBoardMaterial: 'unknown' }, true), {});
// Exercise the live zoom-tool updater across overview, intermediate and maximum scales.
for (const [zoomMax, z] of [[2.5, 1], [2.5, 1.5], [2.5, 2], [2.5, 2.5], [3.5, 2.5], [3.5, 3.5]]) {
  const buttons = { zoomIn: {}, wholeBoard: {} };
  const context = { zoom: { z }, zoomMax, status: { querySelector: selector => buttons[selector.match(/data-act="([^"]+)"/)[1]] } };
  runInNewContext(source.match(/function paintZoomTools\(\) \{[\s\S]*?\n  \}/)[0] + ';paintZoomTools()', context);
  check(`zoom ${z} of ${zoomMax}: only useful zoom actions enabled`, [buttons.zoomIn.disabled, buttons.wholeBoard.disabled], [z >= zoomMax, z <= 1]);
}

check('old preferences receive the classic board and shapes off', [settings.tilesBoardStyle, settings.tilesCb], ['classic', false]);

check('new look defaults', [settings.tilesBoardMaterial, settings.tilesLast, settings.tilesTile], ['plain', true, 'cream']);

const tiles = html => [...html.matchAll(/<b class="t ([^"]*)" data-i="(\d+)"/g)].map(m => ({ classes: m[1].split(' '), i: +m[2] }));
const lastAt = (s, opts) => tiles(boardInner(s, opts)).filter(x => x.classes.includes('last')).map(x => x.i);
for (const board of ['classic', 'bonus', 'quick']) {
  const initial = newGame({ lang: 'en', board, players: [{}, { cpu: 'medium' }], first: 0, seed: 1 });
  const n = sizeOf(board), mid = Math.floor(n / 2), a = mid * n + mid;
  const placed = [{ r: mid, c: mid, ch: 'a' }, { r: mid, c: mid + 1, ch: 't' }];
  const s = apply({ ...initial, racks: [['a', 't'], ['s']] }, { type: 'place', placed }, () => true);
  const snapshot = JSON.stringify(s);
  settings.tilesLast = false;
  check(`${board}: last-move highlight can be disabled`, lastAt(s), []);
  settings.tilesLast = true;
  check(`${board}: first play is outlined`, lastAt(s), [a, a + 1]);
  check(`${board}: a pass keeps the outline`, lastAt(apply(s, { type: 'pass' }, () => true)), [a, a + 1]);
  const swap = apply({ ...s, racks: [s.racks[0], ['e']] }, { type: 'exchange', tiles: ['e'] }, () => true);
  check(`${board}: an exchange keeps the outline`, lastAt(swap), [a, a + 1]);
  const next = apply(s, { type: 'place', placed: [{ r: mid, c: mid + 2, ch: 's' }] }, () => true);
  check(`${board}: the computer's play replaces the whole previous outline`, lastAt(next), [a + 2]);
  for (const kind of ['withdrawn', 'vetoed']) {
    check(`${board}: ${kind} clears the outline despite earlier plays and later passes`,
      lastAt({ ...s, moves: [...s.moves, { kind, placed }, { kind: 'pass' }] }), []);
  }
  check(`${board}: old save without moves renders safely`, lastAt({ ...s, moves: undefined }), []);
  check(`${board}: old move without placement renders safely`, lastAt({ ...s, moves: [{ kind: 'play' }] }), []);
  const preview = tiles(boardInner(s, { hinted: new Set([a]), draft: [{ r: mid, c: mid + 2, ch: 's', hint: true }], peek: a + 1 }));
  check(`${board}: a hint crossing the last word retains its hint look`, preview.find(x => x.i === a).classes.includes('hint'), true);
  check(`${board}: a hint draft shares the pending highlight without a last-move ring`, preview.find(x => x.i === a + 2).classes, ['new', 'hint']);
  check(`${board}: a committed tile crossed by a hint is not marked as new`, preview.find(x => x.i === a).classes.includes('new'), false);
  check(`${board}: a bad hint draft retains the error class`, tiles(boardInner(s, { bad: true, draft: [{ r: mid, c: mid + 2, ch: 's', hint: true }] })).find(x => x.i === a + 2).classes, ['new', 'hint', 'bad']);
  check(`${board}: peek fades the same element as the last ring`, preview.find(x => x.i === a + 1).classes.includes('peek') && preview.find(x => x.i === a + 1).classes.includes('last'), true);
  for (const bad of [false, true]) {
    const draft = tiles(boardInner(s, { bad, draft: [{ r: mid, c: mid + 2, ch: 's' }] })).find(x => x.i === a + 2);
    check(`${board}: a ${bad ? 'bad' : 'valid'} draft has only this turn's ring`, draft.classes, bad ? ['new', 'bad'] : ['new']);
  }
  check(`${board}: rendering does not mutate saved state`, JSON.stringify(s), snapshot);

  const challenged = apply({ ...initial, racks: [['a', 't'], ['s']], rules: { ...initial.rules, check: 'challenge' } }, { type: 'place', placed }, () => false);
  check(`${board}: a challengeable play is outlined`, lastAt(challenged), [a, a + 1]);
  check(`${board}: a successful challenge clears the outline`, lastAt(apply(challenged, { type: 'challenge' }, () => false)), []);
  const voters = { ...s, players: [{}, {}], rules: { ...s.rules, veto: true } };
  const voting = apply(voters, { type: 'place', placed: [{ r: mid, c: mid + 2, ch: 's' }] }, () => true);
  check(`${board}: an unaccepted move keeps the previous outline`, lastAt(voting), [a, a + 1]);
  check(`${board}: accepting the vote moves the outline`, lastAt(apply(voting, { type: 'vote', p: 0, veto: false }, () => true)), [a + 2]);
  check(`${board}: vetoing the vote clears the previous outline too`, lastAt(apply(voting, { type: 'vote', p: 0, veto: true }, () => true)), []);

  for (const lang of ['en', 'pl']) for (const style of ['classic', 'muted']) for (const look of BOARD_BONUS_LOOKS) for (const cb of [false, true]) {
    setLang(lang);
    Object.assign(settings, { tilesBoardStyle: style, tilesBonusLook: look, tilesCb: cb });
    const html = boardInner(initial, { cursor: { r: mid, c: mid, down: true }, drop: 0, draft: placed });
    const squares = [...html.matchAll(/<span class="q ([^"]*)"[^>]*>(.*?)<\/span>/g)];
    const bonuses = squares.filter(m => /\b(l2|l3|w2|w3)\b/.test(m[1]));
    const expected = [...premiums(board)].filter(k => LABEL[k]).length;
    const name = `${board}/${lang}/${style}/${look}/${cb}`;
    check(`${name}: every bonus square exists`, bonuses.length, expected);
    check(`${name}: shapes follow the option`, (html.match(/class="bonus-mark"/g) || []).length, cb ? expected : 0);
    if (cb) check(`${name}: bonus labels survive start, cursor, drop and draft overlays`, bonuses.every(m => m[2].startsWith(t('tiles.label.' + /\b(l2|l3|w2|w3)\b/.exec(m[1])[1]))), true);
    const guide = topics(initial.rules);
    check(`${name}: all four legend shapes follow the option`, (guide.match(/class="bonus-mark"/g) || []).length, cb ? 4 : 0);
    check(`${name}: the guide explains the last move`, guide.includes(t('tiles.looks.last')), true);
  }
}

{
  const state = newGame({ lang: 'en', board: 'classic', players: [{}, {}], first: 0, seed: 1 });
  Object.assign(settings, { tilesBonusMarks: 'symbols', tilesCb: true });
  const html = boardInner(state);
  const glyphs = ['l2', 'l3', 'w2', 'w3'].map(k => html.match(new RegExp(`<span class="q ${k}"[^>]*>(<svg.*?</svg>)`))[1]);
  check('Symbols use the same rounded plus for both letter bonuses', [glyphs[0], glyphs[0].includes('M12 6.5v11M6.5 12h11')], [glyphs[1], true]);
  check('Symbols use the same 90% five-point star for both word bonuses', [glyphs[2], glyphs[2].includes('scale(0.9)') && glyphs[2].includes('M10.9 3.3')], [glyphs[3], true]);
  check('Symbols keep the centre clear for the start marker even with corner shapes', /class="q w2 st"[^>]*><span class="bonus-mark"/.test(html), true);
  for (const lang of ['en', 'pl']) {
    setLang(lang);
    const guide = topics(state.rules);
    check(`${lang}: symbol legend names the four bonuses with the corner shapes on`,
      Object.keys(LABEL).every(k => guide.includes(t('stats.tiles.bonus.' + k))) &&
        guide.includes('tl-legend cb symbols'), true);
  }
  settings.tilesBonusMarks = 'letters';
}

// Minimal DOM stand-ins for the shared Settings controls.
class Element {
  constructor(dataset = {}) {
    this.dataset = dataset; this.attrs = {}; this.listeners = {}; this.children = new Map();
    const classes = new Set();
    this.classList = { contains: k => classes.has(k), add: k => classes.add(k), toggle: (k, on) => on ? classes.add(k) : classes.delete(k) };
  }
  querySelector(selector) {
    if (selector === '.guess-input .submit' || selector === '[data-skipturn]') return null;
    if (!this.children.has(selector)) this.children.set(selector, new Element());
    return this.children.get(selector);
  }
  querySelectorAll() { return []; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
  fire(target = this, type = 'click') { for (const fn of this.listeners[type] ?? []) fn({ target, currentTarget: this }); }
  closest(selector) {
    const key = { '[data-board-choice]': 'boardChoice', '[data-key]': 'key', '[data-bonus-look]': 'bonusLook' }[selector];
    return this.dataset[key] ? this : null;
  }
}
const calls = new JSDOM('<main id="root"></main>');
const mockDocument = document, mockWindow = window;
globalThis.document = calls.window.document;
globalThis.window = calls.window;
globalThis.getComputedStyle = window.getComputedStyle.bind(window);
window.Range.prototype.getBoundingClientRect = () => ({ left: 0, right: 0 });
window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
window.HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new window.Event('close')); };
const rootSetup = document.querySelector('#root');
for (const lang of ['en', 'pl']) {
  setLang(lang);
  Object.assign(settings, { tilesBoardStyle: 'classic', tilesCb: false });
  const clean = tilesNewScreen(rootSetup, null, () => {});
  const $ = sel => rootSetup.querySelector(sel);
  const person = playerIcon({ players: [settings] }, 0), computer = playerIcon({ players: [{ cpu: 'medium' }] }, 0);
  const seatIcons = () => [...rootSetup.querySelectorAll('.tl-prow .tl-player-icon')].map(icon => icon.innerHTML);
  check(`${lang}: setup rows show person and computer symbols`, seatIcons(), [person, computer]);
  const add = $('[data-add]');
  check(`${lang}: Add player is a single control with one symbol and translated text`,
    [rootSetup.querySelectorAll('[data-add]').length, add.querySelectorAll('svg').length, add.textContent.trim()], [1, 1, t('tiles.addPlayer')]);
  for (const section of ['#colours', '.tl-assists', '.tl-rules']) {
    check(`${lang}: ${section} has a full SVG chevron`, $(`${section} > summary .tl-setup-chevron svg path`).getAttribute('d'), 'm6 9 6 6 6-6');
  }
  add.click();
  document.querySelector('[data-player-type=person]').click();
  document.querySelector('.tl-person-form [type=submit]').click();
  const firstIcon = $('[data-seat="0"] .player-icon').dataset;
  const addedIcon = $('[data-seat="2"] .player-icon').dataset;
  check(`${lang}: adding a person shows a distinct shape and colour in the new row`,
    [seatIcons().slice(0, 2), !!addedIcon.playerShape && addedIcon.playerShape !== firstIcon.playerShape,
      !!addedIcon.playerColor && addedIcon.playerColor !== firstIcon.playerColor],
    [[person, computer], true, true]);
  check(`${lang}: New game offers translated board and shapes controls`, ['tiles.boardStyle', 'tiles.boardStyleHelp', 'tiles.cb', 'tiles.cbHelp'].every(k => rootSetup.innerHTML.includes(t(k))), true);
  check(`${lang}: New game offers translated bonus marks`, ['tiles.bonusMarks', 'tiles.bonusMarks.letters', 'tiles.bonusMarks.symbols'].every(k => rootSetup.innerHTML.includes(t(k))), true);
  for (const v of ['symbols', 'letters']) {
    $(`[data-bonus-marks="${v}"]`).click();
    check(`${lang}: New game saves and selects ${v}`, [JSON.parse(stored.get('wg.settings')).tilesBonusMarks,
      $(`[data-bonus-marks="${v}"]`).getAttribute('aria-pressed')], [v, 'true']);
  }
  check(`${lang}: New game shows the board style picker and every translated choice`,
    [t('tiles.boardMaterial'), ...materials.map(v => t('tiles.boardMaterial.' + v))].every(label => rootSetup.innerHTML.includes(label)), true);
  for (const material of [...materials.slice(1), 'plain']) {
    $(`[data-board-choice="${material}"] .board-material-preview`).click();
    check(`${lang}: style click persists and applies ${material}`,
      [JSON.parse(stored.get('wg.settings')).tilesBoardMaterial, document.documentElement.dataset.boardMaterial], [material, material]);
    check(`${lang}: style click updates the accessible selection`, [...rootSetup.querySelectorAll('[data-board-choice][aria-pressed=true]')].map(b => b.dataset.boardChoice), [material]);
    check(`${lang}: board colours appear only for Plain`, $('[data-board-colours]').hidden, material !== 'plain');
  }
  for (const style of ['muted', 'classic']) {
    $(`[data-board-style="${style}"]`).click();
    check(`${lang}: board style click persists`, JSON.parse(stored.get('wg.settings')).tilesBoardStyle, style);
    check(`${lang}: board style click refreshes its selection`, $(`[data-board-style="${style}"]`).classList.contains('on'), true);
  }
  const bonusGroup = $('#board-bonus-look');
  const bonusButtons = [...bonusGroup.querySelectorAll('[data-bonus-look]')];
  check(`${lang}: New game offers the translated looks in order`, bonusButtons.map(button => button.textContent.trim()),
    BOARD_BONUS_LOOKS.map(v => t('tiles.bonusLook.' + v)));
  check(`${lang}: each bonus look previews all four kinds of square`, bonusButtons.every(button =>
    button.querySelectorAll(`.board-bonus-preview.bonus-${button.dataset.bonusLook} .q`).length === 4), true);
  check(`${lang}: bonus look and accessibility switch are adjacent`,
    bonusGroup.closest('.row').nextElementSibling.querySelector('button').id, 'tiles-cb');
  for (const look of [...BOARD_BONUS_LOOKS.slice(1), 'auto']) {
    bonusButtons.find(button => button.dataset.bonusLook === look).click();
    check('New game saves ' + look, JSON.parse(stored.get('wg.settings')).tilesBonusLook, look);
    check('New game selects ' + look, bonusButtons.filter(button => button.getAttribute('aria-pressed') === 'true')
      .map(button => button.dataset.bonusLook), [look]);
    check('How to play includes the grey note only for Grey', topics().includes(t('howto.tiles.points.grey')), look === 'grey');
  }
  for (const cb of [true, false]) {
    $('#tiles-cb').click();
    check(`${lang}: shape switch persists`, JSON.parse(stored.get('wg.settings')).tilesCb, cb);
    check(`${lang}: shape switch updates its accessible state`, $('#tiles-cb').getAttribute('aria-checked'), String(cb));
    check(`${lang}: How to play uses the current shape preference`, topics().includes('tl-legend cb'), cb);
  }
  clean();
}
calls.window.close();
globalThis.document = mockDocument;
globalThis.window = mockWindow;
delete globalThis.getComputedStyle;

globalThis.fetch = async () => ({ json: async () => JSON.parse(read('app/data/index.json')) });
for (const [lang, label] of [['en', 'Walnut'], ['pl', 'Orzech']]) {
  setLang(lang);
  const root = new Element(), button = new Element({ boardChoice: 'walnut' });
  const picker = root.querySelector('[data-board-picker]');
  picker.querySelectorAll = () => [button];
  const bonusGroup = root.querySelector('#board-bonus-look'), cb = new Element({ toggle: 'tilesCb' });
  settings.tilesCb = false;
  const marks = new Element({ k: 'tilesBonusMarks', v: 'symbols' });
  root.querySelectorAll = selector => selector === '[data-k]' ? [marks] : selector === '[data-toggle]' ? [cb] : [];
  settings.tilesBoardMaterial = 'plain';
  settings.tilesBonusMarks = 'letters';
  let refreshed = false;
  await settingsScreen(root, null, () => { refreshed = true; });
  check(`${lang}: Settings shows Walnut`, root.innerHTML.includes('data-board-choice="walnut" aria-pressed="false"') && root.innerHTML.includes(label), true);
  picker.fire(button);
  check(`${lang}: Settings saves and applies Walnut with its selection`,
    [JSON.parse(stored.get('wg.settings')).tilesBoardMaterial, document.documentElement.dataset.boardMaterial, button.attrs['aria-pressed'], refreshed],
    ['walnut', 'walnut', 'true', false]);
  check(`${lang}: Settings offers the translated Symbols choice`,
    root.innerHTML.includes(`data-k="tilesBonusMarks" data-v="symbols" class="" aria-pressed="false">${t('tiles.bonusMarks.symbols')}</button>`), true);
  check(`${lang}: Settings puts the shapes switch after the translated bonus picker`,
    /id="board-bonus-look"[\s\S]*?<\/div>\s*<\/div>\s*<div class="row">[^]*?data-toggle="tilesCb"/.test(root.innerHTML), true);
  bonusGroup.fire(new Element({ bonusLook: 'outlined' }));
  cb.fire();
  check(`${lang}: Settings saves the look and the shapes switch`,
    [JSON.parse(stored.get('wg.settings')).tilesBonusLook, JSON.parse(stored.get('wg.settings')).tilesCb], ['outlined', true]);
  marks.fire();
  check(`${lang}: Settings saves Symbols`, JSON.parse(stored.get('wg.settings')).tilesBonusMarks, 'symbols');
}
settings.tilesBoardMaterial = 'plain';
settings.tilesBonusMarks = 'letters';
settings.tilesCb = false;

// Execute the real closed-over Options function, with a repaint counter and the real shared row wiring.
const optionDom = new JSDOM();
const optionDocument = optionDom.window.document;
optionDom.window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
optionDom.window.HTMLDialogElement.prototype.close = function () { this.open = false; };
document.body = optionDocument.body;
document.createElement = optionDocument.createElement.bind(optionDocument);
let dialog, closeDialog, repaints = 0, boardPaints = 0;
const guideActions = [];
const optionsStart = source.indexOf('  const optionsState = ');
const options = source.slice(optionsStart, source.indexOf('  // ── several phones', optionsStart));
const context = { iconOf: p => playerIcon(context.S, p), S: { rules: {}, players: [{}, { cpu: true }] }, nameOf: (_, p) => p ? 'Computer' : 'You', esc: s => s,
  firstHistoryRows: 18, histHtml: () => ({ html: '<p>History rows</p>', olderRows: [] }), appendOlderHistory() {},
  host: false, linked: false, roomReactions: () => true, settings, t, BONUS_MARKS, TILE_LOOKS, RATE_LOOKS,
  document, gameOptionsHeading, gameAppearanceRows, gameSoundTab, settingRows, boardMaterialPicker, wireBoardMaterial,
  boardBonusPicker, wireBoardBonus, applyTileLook, paintBoard() { boardPaints++; }, repaint() { repaints++; }, confirmClick() {},
  topics: rules => rules, openRules: (mode, rules) => guideActions.push([mode, rules === context.S.rules]), giveUp() {},
  openGameOptions(tabs, state, callbacks) {
    ({ dlg: dialog, close: closeDialog } = openGameOptions(tabs, state, {
      ...callbacks, onClose: () => { guideActions.push('close'); callbacks.onClose(); },
    }));
    return { dlg: dialog, close: closeDialog };
  },
};
const openOptions = () => {
  if (dialog?.open) closeDialog();
  runInNewContext(`(() => { let closeOptions;\n${options}\nopenOptions(); })()`, context);
};
const tab = id => dialog.querySelector(`[data-tab="${id}"]`).click();
openOptions();
check('Options has exactly four tabs with History selected', (dialog.innerHTML.match(/role="tab" /g) || []).length, 4);
check('Options opens History by default', dialog.innerHTML.includes('id="op-tab-history" data-tab="history" aria-controls="op-history" aria-selected="true"'), true);
check('Options starts with only History populated', [...dialog.querySelectorAll('section')].filter(el => el.hasChildNodes()).map(el => el.id), ['op-history']);
check('Options pins the footer after the scrolling content', dialog.innerHTML.includes('</div><footer class="op-foot">'), true);
tab('players');
check('Options Players uses the shared symbols for both seat types',
  [...dialog.querySelectorAll('#op-players .tl-player-icon')].map(el => el.innerHTML), context.S.players.map((_, p) => playerIcon(context.S, p)));
tab('look');
check('Options uses real tiles for all colour choices', (dialog.innerHTML.match(/style="--tl-tile:/g) || []).length, TILE_LOOKS.length);
check('Options has no Settings or Resume action', /tiles.opt.settings|data-go="hist"|op-sec|Resume/.test(dialog.innerHTML), false);
check('Options places matching outline buttons on both sides of its footer',
  /<footer class="op-foot">\s*<button class="btn btn-outline op-how"[^>]*data-guide="">[\s\S]*?<\/button>\s*<button class="btn btn-outline btn-danger op-quit"/.test(dialog.innerHTML), true);
for (const lang of ['en', 'pl']) {
  setLang(lang);
  openOptions();
  const guide = dialog.querySelector('[data-guide]'), quit = dialog.querySelector('[data-confirm-label]');
  check(`${lang}: footer uses translated labels and the book and flag icons`,
    [guide.querySelector('span').textContent, quit.querySelector('.give-up-idle').textContent, !!guide.querySelector('svg'), !!quit.querySelector('svg')],
    [t('howto.title'), t('game.giveUp'), true, true]);
  guideActions.length = 0;
  guide.click();
  check(`${lang}: How to play closes Options before opening the existing rules`, guideActions, ['close', ['tiles', true]]);
}
openOptions();
tab('look');
check('Options keeps bonus marks next to the other board looks',
  [...dialog.innerHTML.matchAll(/data-key="(tilesBonus|tilesBonusMarks|tilesBoardStyle|tilesCb)"/g)].map(m => m[1]).filter((k, i, keys) => i === keys.indexOf(k)),
  ['tilesBonusMarks', 'tilesCb', 'tilesBoardStyle']);
const optionsBonus = dialog.querySelector('#board-bonus-look');
for (const [i, look] of BOARD_BONUS_LOOKS.entries()) {
  optionsBonus.querySelector(`[data-bonus-look="${look}"]`).click();
  check(`Options saves ${look} and updates the board`, [JSON.parse(stored.get('wg.settings')).tilesBonusLook, boardPaints], [look, i + 1]);
}
tab('players');
check('Options puts move details immediately after Rate my moves', dialog.innerHTML.indexOf('data-key="tilesRate"') >= 0 && dialog.innerHTML.indexOf('data-key="tilesRate"') < dialog.innerHTML.indexOf('data-key="tilesUnder"'), true);
for (const [key, v] of [['buttonSize', '100'], ['buttonSize', '115'], ['buttonSize', '130'], ['buttonSize', '150'], ['buttonSize', '175'], ['tilesBonusMarks', 'symbols'], ['tilesBoardStyle', 'muted'], ['tilesCb', undefined], ['tilesLast', undefined], ['tilesUnder', 'rarity'], ['tilesUnder', 'both'], ['tilesUnder', 'rating']]) {
  const before = repaints;
  tab(key === 'tilesUnder' ? 'players' : 'look');
  dialog.querySelector(`[data-key="${key}"]${v === undefined ? '' : `[data-v="${v}"]`}`).click();
  check(`${key}: Options saves the choice`, JSON.parse(stored.get('wg.settings'))[key], key === 'tilesCb' ? true : key === 'tilesLast' ? false : v);
  check(`${key}: Options repaints immediately`, repaints, before + 1);
  if (key === 'buttonSize') check(`Options applies ${v}% immediately`, document.documentElement.style['--button-scale'], +v / 100);
}
check('Options offers all board styles', [...dialog.innerHTML.matchAll(/data-board-choice="([^"]+)"/g)].map(m => m[1]), materials);
tab('look');
for (const material of ['ebony', 'plain']) {
  const button = dialog.querySelector(`[data-board-choice="${material}"]`);
  const before = repaints;
  button.click();
  check(`Options applies ${material} without rebuilding the board`,
    [JSON.parse(stored.get('wg.settings')).tilesBoardMaterial, document.documentElement.dataset.boardMaterial, repaints], [material, material, before]);
  check(`Options updates the ${material} selection and visibility of colours`,
    [button.getAttribute('aria-pressed'), dialog.querySelector('[data-board-colours]').hidden], ['true', material !== 'plain']);
}

context.S.rules.rating = false;
openOptions();
tab('players');
check('Options still offers all move-detail choices when the game disables rating', ['rating', 'rarity', 'both'].every(v => dialog.innerHTML.includes(`data-key="tilesUnder" data-v="${v}"`)), true);

context.host = true;
context.hostSection = () => '<button data-skipturn></button><button data-remove="1"></button>';
const confirmations = [];
context.confirmClick = button => confirmations.push(button);
openOptions();
tab('players');
check('Host end game lives inside Players', /id="op-players"[\s\S]*class="btn btn-ghost btn-danger op-end"[\s\S]*<\/section>/.test(dialog.innerHTML), true);
check('Host management retains confirmation wiring', confirmations.map(b => b.className || Object.keys(b.dataset)[0]),
  ['skipturn', 'remove', 'btn btn-ghost btn-danger op-end']);
const quit = dialog.querySelector('.op-quit');
quit.click();
check('Give up still asks for confirmation', quit.dataset.armed, '1');
check('Host management is not collapsed inside the Players tab', !source.match(/function hostSection\(\)[\s\S]*?\n  \}/)[0].includes('<details'), true);
context.host = false;
closeDialog();
optionDom.window.close();

settings.tilesLast = true;

// Both screen paths use the same look classes and renderer; exercise the class expression for all combinations.
const looks = source.slice(source.indexOf('  const looks = ({ bonus'), source.indexOf('  let boardPreview'));
for (const style of [undefined, 'classic', 'muted']) for (const cb of [undefined, false, true]) for (const raised of [false, true]) {
  Object.assign(settings, { tilesBoardStyle: style, tilesCb: cb, tiles3d: raised });
  const classes = runInNewContext(looks + '\nlooks();', { settings }).split(' ');
  check('board classes reflect all current preferences, including older saves', [classes.includes('muted'), classes.includes('cb'), classes.includes('own'), classes.includes('inks'), classes.includes('raised')], [style === 'muted', !!cb, false, false, raised]);
}
for (const look of BOARD_BONUS_LOOKS) {
  settings.tilesBonusLook = look;
  check(`live and final boards apply class for ${look}`,
    runInNewContext(looks + '\nlooks();', { settings }).includes(' bonus-' + look), true);
}
check('final board shares live-board looks and rendering', source.includes('class="tb n${n}${looks()}" style="--n:${n}">${boardInner(S)}'), true);
check('Symbol setting adds the class used for mono outlines', runInNewContext(looks + '\nlooks();', { settings }).includes(' symbols'), true);
settings.tilesBonusMarks = 'letters';
settings.tilesBoardStyle = undefined;
check('missing style selects Classic', boardStyleSeg().includes('data-board-style="classic" class="on"'), true);
// Result eligibility agrees with the winner, even when an out player has more points.
{
  let state = newGame({ lang: 'en', players: [{}, {}, {}], first: 0, seed: 1 });
  state = apply(state, { type: 'resign', p: 2, removed: true }, () => true);
  state = { ...state, scores: [-10, -6, 3] };
  check('resigned high scorer ranks below eligible players', finalOrder(state), [1, 0, 2]);
  check('host removal is distinguished from giving up', [removedPlayer(state, 2), removedPlayer(state, 1)], [true, false]);
  for (const lang of ['en', 'pl']) {
    setLang(lang);
    check(`${lang}: host removal message exists`, t('net.removed').includes('net.removed'), false);
    for (const [n, bonus, hints] of lang === 'en' ? [[1, 'bonus word', 'hint'], [2, 'bonus words', 'hints']] : [[1, 'słowo bonusowe', 'podpowiedź'], [2, 'słowa bonusowe', 'podpowiedzi'], [5, 'słów bonusowych', 'podpowiedzi']]) {
      check(`${lang}: result plurals for ${n}`, [plural(n, 'cn.bonusLow'), plural(n, 'cn.hintsLow')], [bonus, hints]);
    }
    check(`${lang}: singular exchange`, plural(1, 'tiles.hist.exchanged').replace('{n}', 1), lang === 'en' ? 'Exchanged 1 tile' : 'Wymiana 1 płytki');
  }
}
console.log(`all ${passed} board look tests passed`);
