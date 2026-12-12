import { animateNotice } from './notice.js';
import { BACK_ICON, CLOSE_ICON, MENU_ICON } from './close-icon.js';
import { achievementDetail } from './achievement-view.js';
import { settings, saveSettings, gameName, counts, getFinished, getSave, isKept, toggleKept } from './store.js';
import { t, esc } from './i18n.js';
import { TIERS, tilesSizesNeeded } from './achievements.js';
import { playCue, queueTap, soundVolume, syncSound } from './sound.js';
import { btStillOn, btLetBe, btSettings } from './net.js';
import { feedback } from './letters.js';
import { BUTTON_SCALES, TEXT_SCALES } from './fit.js';
import { botLevelIcon } from './bot-level-icons.js';
import { humanIcon, PLAYER_COLOURS } from './player-icons.js';
import { lookupMeaning, meaningBody, meaningDefinitions, meaningMissing } from './meaning.js';
import { openUrl } from './update.js';

// Owner-picked icons from notes/icon-places/index.html; geometry stays with its proposal.
export const UI_ICONS = {
  bluetooth: '<svg class="app-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m7 7 10 10-5 4V3l5 4L7 17"/></svg>',
  // Drawn in the style of Lucide's wifi-off.
  wifiOff: '<svg class="app-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m3 3 18 18M2 9a15 15 0 0 1 4-2.4m4-1.1A15 15 0 0 1 22 9M5 13a10 10 0 0 1 6-2.5m4.5.6A10 10 0 0 1 19 13M8.5 16.5a5.5 5.5 0 0 1 6-.7M12 20h.01"/></svg>',
  trash: '<svg class="app-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/></svg>',
  download: '<svg class="app-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12m-5-5 5 5 5-5M5 16v4h14v-4"/></svg>',
  general: '<svg class="app-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 5H3"/><path d="M12 19H3"/><path d="M14 3v4"/><path d="M16 17v4"/><path d="M21 12h-9"/><path d="M21 19h-5"/><path d="M21 5h-7"/><path d="M8 10v4"/><path d="M8 12H3"/></svg>',
  display: '<svg class="app-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22a1 1 0 0 1 0-20 10 9 0 0 1 10 9 5 5 0 0 1-5 5h-2.25a1.75 1.75 0 0 0-1.4 2.8l.3.4a1.75 1.75 0 0 1-1.4 2.8z"/><circle cx="13.5" cy="6.5" r=".5" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"/><circle cx="6.5" cy="12.5" r=".5" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"/></svg>',
  sound: '<svg class="app-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4zM15 9a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12"/></svg>',
  playTime: '<svg class="app-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>',
  online: '<svg class="app-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 21a8 8 0 0 0-16 0"/><circle cx="10" cy="8" r="5"/><path d="M22 20c0-3.37-2-6.5-4-8a5 5 0 0 0-.45-8.3"/></svg>',
  about: '<svg class="app-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>',
  saveExit: '<svg class="app-icon" aria-hidden="true" viewBox="0 0 24 24" ><path d="M5 19V5l9-2v18l-9-2ZM14 5h5v14h-5M11 12h.01" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  giveUp: '<svg class="app-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 21V4"/><path d="M5 5c3-2 6 2 9 0s4-1 5 0v8c-1-1-2-2-5 0s-6 2-9 0"/></svg>',
  hint: '<svg class="app-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/></svg>',
  enter: '<svg class="app-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 4v7a4 4 0 0 1-4 4H4"/><path d="m9 10-5 5 5 5"/></svg>',
  howTo: '<svg class="app-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v16"/><path d="M20.001 19A2 2 0 0022 17V5a2 2 0 00-1.999-2L16 3.002A5 5 0 0012 5a5 5 0 00-4-2H4a2 2 0 00-2 2v12a2 2 0 001.999 2H8a5 5 0 014 2 5 5 0 014-2z"/></svg>',
  assists: '<svg class="app-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z"/><path d="M22 10v6"/><path d="M6 12.5V16a6 3 0 0 0 12 0v-3.5"/></svg>',
  rules: '<svg class="app-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 6v14m0-14C9 4 5 4 3 5v14c2-1 6-1 9 1 3-2 7-2 9-1V5c-2-1-6-1-9 1Z"/></svg>',
  friend: '<svg class="app-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><path d="M16 3.128a4 4 0 0 1 0 7.744"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><circle cx="9" cy="7" r="4"/></svg>',
  onlyNew: '<svg class="app-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z"/><path d="M20 2v4"/><path d="M22 4h-4"/><circle cx="4" cy="20" r="2"/></svg>',
  resume: '<svg class="app-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m7 4 13 8-13 8z"/></svg>',
  sort: '<svg class="app-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5h10M4 12h7M4 19h4m10-14v14m-4-4 4 4 4-4"/></svg>',
  filter: '<svg class="app-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 5h18l-7 8v5l-4 2v-7z"/></svg>',
  finished: '<svg class="app-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21.801 10A10 10 0 1 1 17 3.335"/><path d="m9 11 3 3L22 4"/></svg>',
  time: '<svg class="app-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/></svg>',
};

// Shared seat symbols keep setup and play consistent (owner, 2026-11-20).
const playerSvg = paths => `<svg viewBox="0 0 24 24" aria-hidden="true">${paths}</svg>`;
export function playerIcon(S, p) {
  if (S.players[p].cpu) return botLevelIcon(S.players[p].cpu);
  return humanIcon(S.players[p], p);
}
export const TILE_SETUP_ICONS = {
  dice: playerSvg('<rect x="3" y="3" width="18" height="18" rx="3"></rect><path d="M7 7h.01M17 7h.01M12 12h.01M7 17h.01M17 17h.01"></path>'),
  addPlayer: playerSvg('<circle cx="9" cy="7" r="4"></circle><path d="M2 22v-3a7 7 0 0 1 12-4.9M18 13v8M14 17h8"></path>'),
};

// A small notice on every screen, queued so simultaneous unlocks all get their moment (owner, 2026-11-14).
const achievementQueue = [];
let achievementNotice = null;
function inLinkedGame() {
  const match = window.location?.hash.match(/^#\/game\/([^/]+)$/);
  if (!match) return false;
  const id = match[1];
  // The live screen can still offer a rematch after the finished game has been removed from saves.
  return !!getSave(id)?.link || document.querySelector('#root > [data-linked-game]')?.dataset.linkedGame === id;
}
function showAchievement() {
  if (achievementNotice || !achievementQueue.length) return;
  const [id, tier] = achievementQueue.shift().split('#');
  const name = t('ach.' + id) + (tier === undefined ? '' : ' · ' + t('tier.' + TIERS[+tier]));
  const description = t('ach.' + id + '.d', { n: tilesSizesNeeded });
  const notice = achievementNotice = document.createElement('div');
  notice.className = 'achievement-notice';
  notice.setAttribute('role', 'status');
  notice.innerHTML = `<div class="ach-notice-row">
    <span class="ach-notice-icon"><img src="img/achievement.webp" alt=""></span>
    <div class="ach-notice-text"><strong>${t('ach.unlocked')}</strong><b>${esc(name)}</b><span>${esc(description)}</span></div>
  </div><div class="ach-notice-actions">
    <button type="button" data-see>${t('ach.see')}</button>
    <button type="button" data-dismiss>${t('tiles.close')}${CLOSE_ICON}</button>
  </div>`;
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    animateNotice(notice, false, () => {
      notice.remove();
      achievementNotice = null;
      showAchievement();
    });
  };
  // The dismiss button and the notice body both close the notice.
  notice.addEventListener?.('click', e => { if (!e.target.closest?.('[data-see]')) close(); });
  notice.querySelector?.('[data-see]')?.addEventListener('click', () => {
    if (closed) return;
    close();
    if (confirmLeaveLinkedGame(() => {
      location.hash = '#/achievements';
      achievementDetail(id, { fromNotice: true });
    })) return;
    achievementDetail(id, { fromNotice: true });
  });
  document.body.append(notice);
  animateNotice(notice, true);
  playCue('achievement');
  setTimeout(close, 5000);   // owner 2026-12-08: 3 s was too short
}
document.addEventListener('lexling:achievement', e => {
  achievementQueue.push(...e.detail.keys);
  showAchievement();
});

function showSaveNotice(message, icon) {
  const previous = document.querySelector('.save-notice');
  if (previous) previous.remove();
  const notice = document.createElement('div');
  notice.className = 'meaning-notice save-notice';
  notice.setAttribute('role', 'status');
  notice.innerHTML = `${icon}<span></span>`;
  document.body.append(notice);
  notice.querySelector('span').textContent = message;
  animateNotice(notice, true);
  window.setTimeout(() => { if (notice.isConnected) animateNotice(notice, false, () => notice.remove()); }, 4000);
  return notice;
}

// Owner, 2026-11-20: explain the automatic removal without interrupting play.
document.addEventListener('lexling:save-evicted', () => {
  showSaveNotice(t('games.limitRemoved'), UI_ICONS.trash);
});

// A game's name in its top bar (owner, 2026-09-26: "Name (Game 12)"): a long name gives way, its number always shows.
export const practiceBadge = (g, archived = false) => (archived ? !g.practice : counts(g)) ? '' : `<span class="practice-badge" role="img" aria-label="${t('practice')}" title="${t('practice')}">${UI_ICONS.hint}</span>`;
export const gameTitle = (g, archived = false) => `<span class="eyebrow gname"><span class="nm">${esc(g.name || gameName(g))}</span>${
  g.name ? `<span class="no">(${t('games.defaultName', { n: g.auto ?? 1 })})</span>` : ''}</span>` + practiceBadge(g, archived);

const BOOK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"></path><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"></path></svg>';
// A button under a word ("What it means"), or the word itself in a list.
export const meaningButton = (word, lang, { local = false } = {}) => `<button type="button" class="btn btn-ghost mean" ${local
  ? `data-definition="${esc(word)}"` : `data-mean="${esc(word)}" data-lang="${lang}"`}>${BOOK}${t('meaning')}</button>`;
export const wordLink = (word, lang, text = word) => `<button type="button" class="mw" data-mean="${esc(word)}" data-lang="${lang}" title="${t('meaning')}">${esc(text)}</button>`;
// Buttons that place letters or commit Tiles turns have their own feedback (owner, 2026-11-26).
document.addEventListener('click', e => {
  const control = e.target.closest?.('button, a[href], summary');
  if (control && !control.disabled && !control.matches('.cn-key, .kb [data-k], [data-act="play"], [data-act="swap"], [data-act="passYes"], [data-act="challenge"]')) queueTap();
}, true);
document.addEventListener('click', e => {
  const el = e.target.closest?.('[data-mean]');
  if (el) openMeaningDialog(el.dataset.mean, el.dataset.lang, { explicit: true });
});
// a word link takes no focus: typing stays in the game's field (Guess)
document.addEventListener('pointerdown', e => { if (e.target.closest?.('.mw')) e.preventDefault(); });

const OPTIONS_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"></path></svg>';
export const gameOptionsButton = () => `<button class="btn btn-ghost game-options-button" type="button" data-act="options" aria-label="${t('tiles.options')}" title="${t('tiles.options')}">${OPTIONS_ICON}</button>`;
export const gameExitLabel = linked => t(linked ? 'game.exit' : 'game.saveExit');
export const saveExitButton = (mode, linked) => `<a class="btn btn-ghost save-exit" href="#/games/${mode}">${UI_ICONS.saveExit}<span>${gameExitLabel(linked)}</span></a>`;
const optionsFooter = () => `<footer class="op-foot">
  <button class="btn btn-outline op-how" type="button" data-guide>${UI_ICONS.howTo}<span>${t('howto.title')}</span></button>
  <button class="btn btn-outline btn-danger op-quit" type="button" data-confirm-label>${UI_ICONS.giveUp}<span class="give-up-label"><span class="give-up-idle">${t('game.giveUp')}</span><span class="give-up-sure">${t('sure')}</span></span></button>
</footer>`;
// A tap that did something: the button's frame flashes in the theme colour for a moment (owner, 2026-09-26 - a hint
// was given). A touch screen has no hover to show it.
export function flashTap(el) {
  if (!el) return;
  el.classList.remove('tap-flash');
  void el.offsetWidth;                 // restarts the animation on a quick second tap
  el.classList.add('tap-flash');
  clearTimeout(el.flashTimer);
  el.flashTimer = setTimeout(() => el.classList.remove('tap-flash'), 500);
}
export const gameOptionsHeading = (icon, label) => `<h2><span class="category-icon" aria-hidden="true">${UI_ICONS[icon]}</span>${t(label)}</h2>`;
export const gameAppearanceRows = (extra = []) => settingRows([
  ['buttonSize', t('set.buttonSize'), '', ['100', '115', '130', '150', '175'].map(v => [v, t('set.buttonSizePercent', { n: v })])],
  ['theme', t('set.theme'), '', ['dark', 'light', 'system'].map(v => [v, t('theme.' + v)])],
  ...extra,
]);
export const gameSoundTab = () => ({
  id: 'sound', label: t('set.sound'),
  render: () => gameOptionsHeading('general', 'set.sound') + soundSettingRows('gs-row', 'op-'),
  wire: wireSoundSettingRows,
});

export function openGameOptions(tabs, state, { onChange, onGiveUp, onGuide, onClose, returnFocus } = {}) {
  const title = t('tiles.options');
  const current = state.tab;
  const { dlg, close } = openDialog(title,
    `<div class="op-tabs" role="tablist" aria-label="${title}">${tabs.map(({ id, label }) => `<button type="button" role="tab" id="op-tab-${id}" data-tab="${id}" aria-controls="op-${id}" aria-selected="${id === current}" tabindex="${id === current ? 0 : -1}">${label}</button>`).join('')}</div>
    <div class="op-content">${tabs.map(({ id, render }) => `<section id="op-${id}" role="tabpanel" aria-labelledby="op-tab-${id}"${id === current ? `>${render(state.scroll)}` : ' hidden>'}</section>`).join('')}</div>${optionsFooter()}`,
    { className: 'game-options', returnFocus, onClose: () => {
      state.scroll = content.scrollTop;
      window.removeEventListener('keydown', tabKeys, true);
      onClose?.();
    } });
  const content = dlg.querySelector('.op-content');
  const buttons = [...dlg.querySelectorAll('[data-tab]')];
  const panels = tabs.map(({ id }) => dlg.querySelector('#op-' + id));
  const selectTab = index => {
    const { id, render, wire, refresh } = tabs[index];
    const panel = panels[index];
    state.tab = id;
    buttons.forEach((button, i) => {
      button.setAttribute('aria-selected', i === index);
      button.tabIndex = i === index ? 0 : -1;
    });
    if (!panel.firstElementChild) {
      panel.innerHTML = render();
      wire?.(panel, close);
    } else refresh?.(panel);
    panels.forEach(p => { p.hidden = p !== panel; });
    content.scrollTop = 0;
  };
  const tabKeys = e => {
    const index = buttons.indexOf(e.target);
    if (index < 0 || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    const step = e.key === 'ArrowRight' ? 1 : -1;
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : (index + step + tabs.length) % tabs.length;
    selectTab(next);
    buttons[next].focus();
  };
  const initial = tabs.findIndex(({ id }) => id === current);
  if (state.scroll) content.scrollTop = state.scroll;
  tabs[initial].wire?.(panels[initial], close);
  buttons.forEach((button, index) => button.addEventListener('click', () => selectTab(index)));
  window.addEventListener('keydown', tabKeys, true);
  dlg.addEventListener('cancel', e => { e.preventDefault(); close(); });
  wireSettingRows(dlg, onChange);
  confirmClick(dlg.querySelector('.op-quit'), () => { close(false); onGiveUp(); });
  dlg.querySelector('.op-how').addEventListener('click', () => { close(false); onGuide(); });
  return { dlg, close };
}

export function wireGameOptions(root, mode, { lookExtras = [], onGiveUp, focusTarget } = {}) {
  const screen = root.firstElementChild;
  const state = { tab: 'look', scroll: 0 };
  const open = (returning = false) => {
    const tabs = [
      { id: 'look', label: t('tiles.visual'), render: () => gameOptionsHeading('display', 'tiles.visual') + gameAppearanceRows(lookExtras) },
      gameSoundTab(),
    ];
    const { dlg } = openGameOptions(tabs, state, {
      onGiveUp,
      returnFocus: () => { if (focusTarget) screen.querySelector(focusTarget)?.focus({ preventScroll: true }); },
      // The guide returns to Options over the same draft.
      onGuide: () => openRules(mode).dlg.addEventListener('close', () => { if (screen.isConnected) open(true); }, { once: true }),
    });
    if (returning) dlg.querySelector('.op-how').focus();
  };
  screen.addEventListener('click', e => {
    if (e.target.closest('.game-options-button')) open();
  });
}
// Esc and the backdrop can dismiss the dialog even when its actions replace the close button.
export function openDialog(title, body, { icon = '', showClose = true, onClose, returnFocus, className = '' } = {}) {
  const dlg = document.createElement('dialog');
  dlg.className = className ? 'card game-settings ' + className : 'card game-settings';
  dlg.innerHTML = `<div class="gs-head"><span class="eyebrow">${icon}${title}</span>${showClose
    ? `<button class="close-button gs-close" type="button" aria-label="${t('tiles.close')}">${CLOSE_ICON}</button>` : ''}</div>${body}`;
  const keys = e => {
    e.stopPropagation();
    if (e.key === 'Escape' && Array.from(document.querySelectorAll('dialog.game-settings[open]')).at(-1) === dlg) {
      e.preventDefault();
      e.stopImmediatePropagation();
      close();
    }
  };
  const close = (restoreFocus = true) => {
    onClose?.();
    window.removeEventListener('keydown', keys, true);
    dlg.close();
    dlg.remove();
    if (restoreFocus) returnFocus?.();
  };
  window.addEventListener('keydown', keys, true);
  dlg.addEventListener('click', e => { if (e.target === dlg || e.target.closest('.gs-close')) close(); });   // the backdrop, or ✕
  document.body.append(dlg);
  dlg.showModal();
  return { dlg, close };
}

export function openMeaningDialog(word, lang, { explicit = false, getBase, onClose } = {}) {
  const title = t('def.title');
  const { dlg, close } = openDialog(title, meaningBody(word), {
    className: 'meaning-dialog',
    onClose: () => {
      window.removeEventListener('hashchange', close);
      onClose?.();
    },
  });
  dlg.setAttribute('aria-label', title);
  window.addEventListener('hashchange', close);
  dlg.addEventListener('cancel', e => { e.preventDefault(); close(); });

  const body = dlg.querySelector('.def-result');
  const showMissing = () => {
    if (!dlg.open || !dlg.isConnected) return;
    body.innerHTML = meaningMissing(word, lang);
    const button = body.querySelector('[data-meaning-dictionary]');
    button.addEventListener('click', () => openUrl(button.value));
    if (explicit) openUrl(button.value);
  };
  if (navigator.onLine === false) {
    showMissing();
  } else {
    const term = word.normalize('NFC').toLowerCase();
    // Every mode looks up the word's base form too, as Tiles does (owner, 2026-12-08): "kotami" finds "kot".
    getBase ??= async w => {
      const { loadWords, resolve } = await import('./engine.js');
      const words = await loadWords(lang), found = resolve(words, w);
      return found ? words.words[found.idx] : w;
    };
    const base = Promise.resolve().then(() => getBase(term)).catch(() => term);
    base.then(baseWord => lookupMeaning(term, lang, baseWord)).then(result => {
      if (!dlg.open || !dlg.isConnected) return;
      if (result.meanings.length) body.innerHTML = meaningDefinitions(result);
      else showMissing();
    }, showMissing);
  }
  return { dlg, close };
}

export function confirmHint(message, use, onClose) {
  const { dlg, close } = openDialog(t('game.hint'), `<p class="help">${t(message)}</p>
    <div class="gs-acts"><button class="btn btn-ghost" type="button" data-keep autofocus>${t('game.keepPlaying')}</button><button class="btn btn-primary" type="button" data-use>${t('game.useHint')}</button></div>`,
  { icon: UI_ICONS.hint, showClose: false, onClose });
  dlg.querySelector('[data-keep]').addEventListener('click', close);
  dlg.querySelector('[data-use]').addEventListener('click', () => { close(); use(); });
  return close;
}

// Return true when the linked-game dialog has taken over the requested navigation.
export function confirmLeaveLinkedGame(leave) {
  if (!inLinkedGame()) return false;
  if (document.querySelector('.leave-linked-game[open]')) return true;
  const from = location.hash;
  const routeChanged = () => { if (location.hash !== from) close(); };
  const title = t('game.exit');
  const { dlg, close } = openDialog(title,
    `<p class="help" id="leave-game-message">${t('net.confirmLeave')}</p>
    <div class="gs-acts"><button class="btn btn-ghost" type="button" data-stay>${t('net.stay')}</button>
      <button class="btn btn-ghost" type="button" data-leave>${t('net.leave')}</button></div>`,
    { className: 'leave-linked-game', showClose: false, onClose: () => window.removeEventListener('hashchange', routeChanged) });
  // Owner, 2026-12-07: no focus ring on Zostań when the warning opens; focus the window itself.
  dlg.tabIndex = -1;
  dlg.focus?.();
  dlg.setAttribute('aria-label', title);
  dlg.setAttribute('aria-describedby', 'leave-game-message');
  dlg.querySelector('[data-stay]').addEventListener('click', close);
  dlg.querySelector('[data-leave]').addEventListener('click', () => {
    close();
    if (location.hash === from) leave();
  });
  dlg.addEventListener('cancel', e => { e.preventDefault(); close(); });
  window.addEventListener('hashchange', routeChanged);
  return true;
}
export function openDeleteDialog(title, description, icon) {
  const { dlg, close } = openDialog(title, `<p class="help" id="delete-description">${description}</p>
    <p class="help delete-status" role="status"></p>
    <div class="gs-acts"><button class="btn btn-ghost" type="button" data-cancel autofocus>${t('tiles.cancel')}</button>
      <button class="btn btn-ghost btn-danger" type="button" data-confirm>${t('games.delete')}</button></div>`,
  { icon, showClose: false, className: 'delete-dialog' });
  dlg.setAttribute('aria-label', title);
  dlg.setAttribute('aria-describedby', 'delete-description');
  dlg.querySelector('[data-cancel]').addEventListener('click', close);
  return { dlg, close };
}
// Bluetooth still on after a game on several phones, and Lexling switched it on: say so, with a way to switch it off
// (owner, 2026-09-27) - Android lets no app do that itself, so the button opens its Bluetooth settings. Settings has a
// switch for this reminder (on by default). Called on leaving: shown only once the next screen is not a game or joining.
export function remindBt() {
  setTimeout(async () => {
    if (/^#\/(game|join)\//.test(location.hash) || !settings.btRemind || !(await btStillOn())) return;
    const { dlg, close } = openDialog(t('net.remind.title'), `<p class="help">${t('net.remind.text')}</p><div class="gs-acts"><button class="btn btn-ghost" type="button" data-ok>${
      t('net.remind.ok')}</button><button class="btn btn-primary" type="button" data-off>${t('net.remind.off')}</button></div>`,
    { icon: UI_ICONS.bluetooth, showClose: false });
    dlg.querySelector('[data-ok]').addEventListener('click', () => { btLetBe(); close(); });
    dlg.querySelector('[data-off]').addEventListener('click', () => { btLetBe(); btSettings(); close(); });
  }, 400);
}
// Larger game tools share one preference in both Look controls (owner, 2026-11-20).
function applySize(property, value, steps, fallback) {
  const scale = Number(value) / 100;
  document.documentElement.style.setProperty(property, steps.includes(scale) ? scale : fallback);
  window.dispatchEvent(new window.Event('lexling:size'));
}

export function applyButtonSize() {
  applySize('--button-scale', settings.buttonSize, BUTTON_SCALES, 1.3);
}

export function applyTextSize() {
  applySize('--text-scale', settings.textSize, TEXT_SCALES, 1);
}

// One Letters display preference for Settings, the game options and the guide example (owner, 2026-11-26).
export function applyLettersContrast() {
  document.documentElement.dataset.lettersContrast = String(settings.lettersContrast === true);
}

const soundLevels = [
  ['volume', 'sound-volume'],
  ['volumeMoves', 'sound-volume-moves', 'move'],
  ['volumePoints', 'sound-volume-points', 'scoreCount'],
  ['volumeButtons', 'sound-volume-buttons', 'tap'],
  ['volumeResults', 'sound-volume-results', 'accepted'],
  ['volumeAchievements', 'sound-volume-achievements', 'achievement'],
];

export function soundSettingRows(rowClass = 'row', idPrefix = '') {
  const toggle = key => `<div class="${rowClass}"><div class="row-text"><strong>${t('set.' + key)}</strong><span>${t('set.' + key + 'Desc')}</span></div><button type="button" class="toggle${settings[key] ? ' on' : ''}" data-toggle="${key}" role="switch" aria-checked="${!!settings[key]}" aria-label="${t('set.' + key)}"></button></div>`;
  const [master, ...kinds] = soundLevels.map(([key, id]) => `<div class="${rowClass} sound-level">
    <label for="${idPrefix + id}"><strong>${t('set.' + key)}</strong></label>
    <input id="${idPrefix + id}" data-sound-volume="${key}" type="range" min="0" max="100" step="1" value="${soundVolume(key)}"${settings.sound ? '' : ' disabled'}>
    <span class="sound-percent" aria-hidden="true"></span>
  </div>`);
  return toggle('sound') + master + `<details class="sound-kinds">
    <summary class="${rowClass}"><strong>${t('set.otherSounds')}</strong></summary>
    ${kinds.join('')}
  </details>` + toggle('vibration');
}

export function wireSoundSettingRows(root) {
  const sliders = root.querySelectorAll('[data-sound-volume]');
  sliders.forEach(input => {
    const key = input.dataset.soundVolume;
    const sample = soundLevels.find(([level]) => level === key)[2];
    const readout = input.nextElementSibling;
    // The bar follows the finger smoothly (step 1); the value itself snaps to steps of 5 (owner, 2026-12-08).
    const snapped = () => Math.round(input.value / 5) * 5;
    const updateReadout = () => {
      const percent = `${snapped()}%`;
      input.style.setProperty('--volume-fill', `${input.value}%`);
      input.setAttribute('aria-valuetext', percent);
      readout.textContent = percent;
    };
    updateReadout();
    let frame = 0;
    input.addEventListener('input', () => {
      // one paint and one volume update per frame; storage is written once, on release
      if (frame) return;
      frame = (globalThis.requestAnimationFrame ?? (f => setTimeout(f, 16)))(() => {
        frame = 0;
        updateReadout();
        settings[key] = snapped();
        syncSound();
      });
    });
    input.addEventListener('change', () => {
      input.value = snapped();
      updateReadout();
      settings[key] = +input.value;
      saveSettings();
      syncSound();
      if (sample) playCue(sample);
    });
  });
  root.querySelectorAll('[data-toggle="sound"], [data-toggle="vibration"]').forEach(button => button.addEventListener('click', () => {
    const key = button.dataset.toggle;
    settings[key] = !settings[key];
    saveSettings();
    button.classList.toggle('on', settings[key]);
    button.setAttribute('aria-checked', settings[key]);
    if (key === 'sound') {
      sliders.forEach(input => { input.disabled = !settings.sound; });
      syncSound();
    }
  }));
}

// Settings as rows: [key, label, help] a switch; [key, label, help, choices] a choice - each [value, label, name], the
// label may be a picture (a colour swatch), `name` then says it.
export const settingRows = items => items.map(([key, label, help, choices]) => choices
  ? `<div class="gs-row col"><div class="row-text"><strong>${label}</strong><span>${help}</span></div><div class="seg" role="radiogroup">${choices.map(([v, text, name]) =>
    `<button type="button" data-key="${key}" data-v="${v}" class="${settings[key] === v ? 'on' : ''}"${name ? ` aria-label="${name}" title="${name}"` : ''}>${text}</button>`).join('')}</div></div>`
  : `<div class="gs-row"><div class="row-text"><strong>${label}</strong><span>${help}</span></div><button type="button" class="toggle${settings[key] ? ' on' : ''}" role="switch" aria-checked="${!!settings[key]}" aria-label="${label}" data-key="${key}"></button></div>`).join('');
// A tap on one of those rows: the setting changes and is saved, then onChange(key).
export function wireSettingRows(el, onChange = () => {}) {
  el.addEventListener('click', e => {
    const toggle = e.target.closest('[data-key]');
    if (!toggle) return;
    const key = toggle.dataset.key, v = toggle.dataset.v;
    if (v === undefined) {
      settings[key] = !settings[key];
      toggle.classList.toggle('on', settings[key]);
      toggle.setAttribute('aria-checked', settings[key]);
    } else {
      settings[key] = v === 'true' ? true : v === 'false' ? false : v;
      el.querySelectorAll(`[data-key="${key}"]`).forEach(b => b.classList.toggle('on', b === toggle));
    }
    saveSettings();
    if (key === 'theme') applyTheme();
    if (key === 'buttonSize') applyButtonSize();
    if (key === 'lettersContrast') applyLettersContrast();
    if (key === 'sound') syncSound(); else onChange(key);
  });
}

export const menuLink = () => `<a class="game-menu" href="#/"><span>${MENU_ICON}${t('menu')}</span></a>`;
export const backLink = (href, label = t('back')) => `<a class="game-back" href="${href}" aria-label="${esc(label)}">${BACK_ICON}</a>`;
export const backToResults = () => backLink('#/last-games');

// Brand centred, whatever sits beside it: back on the left (only when the screen has one), the
// screen's own note on the right. The side slots are equal columns, so the brand stays centred.
export const topbar = ({ left = '', right = '', gameMenu = false } = {}) =>
  `<header class="topbar${gameMenu ? ' game-topbar' : ''}"><span class="side">${gameMenu ? menuLink() : left}</span><a class="brand" href="#/">Lex<b>/</b>ling<small class="tb-clock" aria-live="off"></small></a><span class="side end">${right}</span></header>`;
export const resultHref = id => `#/result/${id}`;

export const KEEP_STAR = '<svg class="keep-star" viewBox="0 0 24 24" aria-hidden="true"><path d="M10.9 3.3Q12 1.8 13.1 3.3L15.4 7.8 20.5 8.5Q22.3 8.8 21 10.2L17.3 13.8 18.2 19Q18.5 20.8 16.9 20L12 17.5 7.1 20Q5.5 20.8 5.8 19L6.7 13.8 3 10.2Q1.7 8.8 3.5 8.5L8.6 7.8Z"/></svg>';
const keepLabel = on => t(on ? 'lastGames.kept' : 'lastGames.keep');
export const keepButton = (game, on = game && isKept(game.id), iconOnly = false) =>
  game ? `<span class="keep-game">
  <button class="btn" type="button" data-keep aria-pressed="${on}"${iconOnly ? ` aria-label="${keepLabel(on)}" title="${keepLabel(on)}"` : ''}>${KEEP_STAR}${iconOnly ? '' : `<span>${keepLabel(on)}</span>`}</button>
</span>` : '';
export const resultHeading = (label, game) => `<div class="result-head">
  <h2 class="eyebrow">${t(label)}</h2>${keepButton(game, undefined, true)}
</div>`;
export const resultActions = (newHref, extra = '') => `<div class="result-actions">
  <a class="btn btn-outline" href="#/">${MENU_ICON}<span>${t('menu')}</span></a>
  <a class="btn btn-primary" href="${newHref}"><span>${t('games.new')}</span> <span class="arrow" aria-hidden="true">→</span></a>
  ${extra}
</div>`;
export function wireKeep(root, game, changed) {
  const button = root.querySelector('[data-keep]');
  if (!button) return;
  let failureNotice;
  const update = () => {
    const on = toggleKept(game);
    if (on === null) return false;
    button.setAttribute('aria-pressed', on);
    const label = button.querySelector('span');
    if (label) label.textContent = keepLabel(on);
    else {
      button.setAttribute('aria-label', keepLabel(on));
      button.title = keepLabel(on);
    }
    return true;
  };
  button.addEventListener('click', () => {
    if (!isKept(game.id)) {
      if (!update()) {
        failureNotice = showSaveNotice(t('lastGames.saveFailed'), KEEP_STAR);
        return;
      }
      if (failureNotice) failureNotice.remove();
      if (changed) changed();
      return;
    }
    const { dlg, close } = openDeleteDialog(t('lastGames.unkeepTitle'), t('lastGames.unkeepDescription'), KEEP_STAR);
    dlg.querySelector('[data-confirm]').addEventListener('click', () => {
      if (isKept(game.id) && !update()) {
        dlg.querySelector('.delete-status').textContent = t('lastGames.keepFailed');
        return;
      }
      close();
      if (changed) changed();
      else if (!getFinished(game.id)) button.disabled = true;
    });
  });
}

// Which game a screen or a save belongs to: the mode's small glyph and its name.
// Chunky line icons from icon proposal C, shared by every mode label and tab.
const gameSvg = (mode, body) => `<svg class="glyph ${mode}" viewBox="0 0 64 64" aria-hidden="true" fill="none" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
export const GLYPH = {
  guess: gameSvg('guess', '<circle cx="28" cy="36" r="24" stroke="#8E6CF0" stroke-width="7"/><circle cx="28" cy="36" r="11" stroke="#B999F5" stroke-width="6"/><path d="m8 22a24 24 0 0 1 27-9" stroke="#BEA2FF" stroke-width="2"/><path d="m28 36 23-23m-3 3 1-8 5-5 1 9 6 1-6 5-7-2Z" stroke="#8E6CF0" stroke-width="5"/><path d="m28 36 23-23m-3 3 1-8 5-5 1 9 6 1-6 5-7-2Z" stroke="#F3E5C8" stroke-width="2.8"/>'),
  letters: gameSvg('letters', '<path d="M10 41 23 9Q25 4 30 4h5q5 0 7 5l12 32q2 5-4 5h-4q-3 0-4-4l-2-5H24l-2 5q-1 4-4 4h-4q-6 0-4-5Z M28 28h9l-5-13Z" fill="#9DDD8D" fill-rule="evenodd" stroke="#4AA33D" stroke-width="3"/><path d="m24 13q2-6 8-6h3" stroke="#C9F1C1" stroke-width="3"/><circle cx="17" cy="56" r="5.5" fill="#58B747"/><circle cx="32" cy="56" r="5.5" fill="#FFCD19"/><circle cx="47" cy="56" r="5.5" fill="#999"/>'),
  connect: gameSvg('connect', '<path d="M32 12 11 52h42Z" stroke="#009E99" stroke-width="6"/><path d="m25 27-6 11m21-12 5 10M23 52h16" stroke="#58C9C1" stroke-width="2"/><g fill="#F3E3C2" stroke="#00A49E" stroke-width="4"><circle cx="32" cy="12" r="9"/><circle cx="11" cy="52" r="9"/><circle cx="53" cy="52" r="9"/></g><path d="M26 7q3-4 8-3M5 48q3-4 7-4m35 4q3-4 7-4" stroke="#75D6CD" stroke-width="2"/>'),
  tiles: gameSvg('tiles', '<g transform="rotate(-11 32 32)"><rect x="7" y="7" width="50" height="50" rx="11" fill="#28231B" stroke="#E9AF25" stroke-width="7"/><rect x="7" y="7" width="50" height="50" rx="11" stroke="#FFD65D" stroke-width="3"/><path d="M18 46 29 20q2-5 5 0l10 26m-22-8h17" stroke="#F3E3C2" stroke-width="7"/><path d="m45 17 3-2v8m-2 0h5" stroke="#F3E3C2" stroke-width="2.5"/><path d="M11 13q2-4 8-4h26" stroke="#FFE8A0" stroke-width="2"/></g>'),
  all: gameSvg('all', '<g stroke="#DC4F1C" stroke-width="4"><rect x="5" y="5" width="24" height="24" rx="7"/><rect x="35" y="5" width="24" height="24" rx="7"/><rect x="5" y="35" width="24" height="24" rx="7"/><rect x="35" y="35" width="24" height="24" rx="7"/></g><path d="M7 9q1-3 5-3h10m15 3q1-3 5-3h10M7 39q1-3 5-3h10m15 3q1-3 5-3h10" stroke="#F99966" stroke-width="2"/>'),
};
export const modeTag = mode => `<span class="mode-tag">${GLYPH[mode]}${t('mode.' + mode)}</span>`;

// Owner 2026-12-02: board-square pattern with one ringed mark on the left (1C).
const RESULT_MARK = { won: 'm3.5 8 3 3 6-6.5', lost: 'm4.5 4.5 7 7m0-7-7 7', draw: 'M4.5 6h7m-7 4h7' };
const TILES_RESULT_ICON = { won: 'crown', lost: 'sunset' };
export function resultBanner(tone, what, count, unit, { winner, winnerIcon, note, tiles = false } = {}) {
  const named = winner != null;
  const icon = tiles && TILES_RESULT_ICON[tone];
  return `<div class="outcome ${tone}${named ? ` named pc${winner}` : ''}${tiles ? ' tl-outcome' : ''}" role="status">
    ${tiles ? `<img class="tl-outcome-art" src="img/tiles-results/${tone}.svg" alt="">` : `<svg class="outcome-pattern" aria-hidden="true" focusable="false">
      <defs><pattern id="outcome-squares" width="23" height="23" patternUnits="userSpaceOnUse" patternTransform="rotate(-16)">
        <rect x="1" y="1" width="19" height="19" rx="4" fill="currentColor" fill-opacity=".08" stroke="currentColor" stroke-opacity=".38"/>
        <path d="M5 5h9" stroke="currentColor" stroke-opacity=".26" stroke-linecap="round"/>
      </pattern></defs>
      <rect width="100%" height="100%" fill="url(#outcome-squares)"/>
    </svg>`}
    <span class="mark" aria-hidden="true">
      ${icon ? `<img src="img/tiles-results/${icon}.svg" alt="">` : `<svg viewBox="16 13 78 78" focusable="false">
        <circle cx="55" cy="52" r="37" fill="currentColor" opacity=".14"/>
        <circle class="outcome-ring" cx="55" cy="52" r="32" stroke="currentColor" stroke-opacity=".75" stroke-width="1.5"/>
        <circle cx="55" cy="52" r="26" fill="currentColor" opacity=".13"/>
        <path d="M36 36a25 25 0 0 1 31-7" fill="none" stroke="currentColor" stroke-opacity=".65" stroke-width="1.5" stroke-linecap="round"/>
        <path d="M83 21q1 5 6 6-5 1-6 6-1-5-6-6 5-1 6-6Z" fill="currentColor"/>
        <circle cx="21" cy="67" r="2.5" fill="currentColor" opacity=".7"/>
        ${named ? '' : `<path d="${RESULT_MARK[tone]}" transform="translate(31 28) scale(3)" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round"/>`}
      </svg>${winnerIcon ?? ''}`}
    </span>
    <span class="outcome-label"><span class="what">${what}</span>${note ? `<small>${note}</small>` : ''}</span>
    ${count == null ? '' : `<span class="count">${count}<small>${unit}</small></span>`}
  </div>`;
}
export const outcome = (won, what, count, unit) => resultBanner(won ? 'won' : 'lost', what, count, unit);

// Letters feedback (letters.js) -> the tile classes: hit = right place, near = elsewhere, miss = not in it.
export const TILE = { green: 'hit', yellow: 'near', grey: 'miss' };
// A row of mini squares, blank or lettered: the saved-game card, the menu cue, the how-to legend.
export const squares = (marks, size, letters = []) => `<span class="mt-row" aria-hidden="true">${marks.map((mark, i) =>
  `<i class="mt ${mark}"${size ? ` style="--s:${size}px"` : ''}>${letters[i] ?? ''}</i>`).join('')}</span>`;

export const ACCENTS = PLAYER_COLOURS;
export const DARK_ACCENTS = { pearl: ACCENTS.pearl, caramel: '#E8B78A', lime: ACCENTS.lime, ice: ACCENTS.ice };
// Keep accent text readable on light surfaces while the icons use the original palette.
const LIGHT_ACCENTS = { pearl: '#5D5751', caramel: '#794920', lime: '#435D14', ice: '#12627A' };

export function applyAccent() {
  const { dataset, style } = document.documentElement;
  const name = Object.hasOwn(ACCENTS, settings.accent) ? settings.accent : 'orange';
  const darkVariant = DARK_ACCENTS[name];
  const dark = dataset.theme === 'dark' && darkVariant;
  const hex = dark || LIGHT_ACCENTS[name] || ACCENTS[name];
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  const hover = [r, g, b].map(c => Math.round(dark ? c + (255 - c) * .22 : c * .78));
  style.setProperty('--accent', hex);
  style.setProperty('--dark-accent', darkVariant || ACCENTS[name]);
  style.setProperty('--player-star', `url("../img/player/star-${name}.webp")`);
  style.setProperty('--accent-hover', `rgb(${hover.join(',')})`);
  style.setProperty('--on-accent', dark ? '#000000' : '#FFFFFF');
  style.setProperty('--accent-soft', `rgba(${r},${g},${b},${darkVariant ? .08 : .16})`);
}

// Fill colour follows closeness continuously along the design's four ramp tokens (cold → warm → mid → hot).
// The stops sit lower than the percentages they colour: with 60k words, rank 25 is already an excellent
// guess but only 71 % "close", so green has to start well before the top of the scale.
const STOPS = [15, 38, 58, 75];
let ramp;
export function fillColor(pct) {
  if (!ramp) {
    const css = getComputedStyle(document.documentElement);
    ramp = ['cold', 'warm', 'mid', 'hot'].map(name => {
      const hex = css.getPropertyValue('--fill-' + name).trim().slice(1);
      return [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16));
    });
  }
  const p = Math.min(Math.max(pct, STOPS[0]), STOPS[3]);
  const i = Math.max(1, STOPS.findIndex(s => p <= s));
  const f = (p - STOPS[i - 1]) / (STOPS[i] - STOPS[i - 1]);
  return `rgb(${ramp[i - 1].map((c, k) => Math.round(c + (ramp[i][k] - c) * f)).join(',')})`;
}

// Destructive buttons ask once: first click turns the label into "Sure?", a second one within 3 s acts.
export function confirmClick(btn, action, refit, iconOnly = false) {
  btn.addEventListener('click', () => {
    if (btn.dataset.armed) return action();
    const label = btn.innerHTML;
    btn.dataset.armed = '1';
    // Both labels already take up space, so arming only changes which one is visible.
    if (btn.dataset.confirmLabel !== undefined) {
      setTimeout(() => { delete btn.dataset.armed; }, 3000);
      return;
    }
    const aria = btn.getAttribute('aria-label'), title = btn.getAttribute('title');
    if (iconOnly) {
      btn.setAttribute('aria-label', t('sure'));
      btn.setAttribute('title', t('sure'));
    } else btn.textContent = t('sure');
    refit();
    setTimeout(() => { if (btn.isConnected) {
      delete btn.dataset.armed;
      btn.innerHTML = label;
      if (iconOnly) { btn.setAttribute('aria-label', aria); btn.setAttribute('title', title); }
      refit();
    } }, 3000);
  });
}

// Whole palettes (owner, 2026-11-14); keep in step with the backgrounds in index.html and css/app.css.
export const PALETTES = { classic: { dark: '#000000', light: '#F5F5F5' }, paper: { dark: '#211D19', light: '#F7F0DF' },
  ocean: { dark: '#101C28', light: '#EDF5FA' }, forest: { dark: '#142019', light: '#EFF5EC' }, contrast: { dark: '#000000', light: '#FFFFFF' } };
const systemLight = matchMedia('(prefers-color-scheme: light)');
export function applyTheme() {
  const theme = settings.theme === 'system' ? (systemLight.matches ? 'light' : 'dark') : settings.theme === 'light' ? 'light' : 'dark';
  const palette = Object.hasOwn(PALETTES, settings.palette) ? settings.palette : 'classic';
  document.documentElement.dataset.theme = theme;
  document.documentElement.dataset.palette = palette;
  document.documentElement.style.backgroundColor = PALETTES[palette][theme];
  document.querySelector('meta[name=theme-color]').content = PALETTES[palette][theme];
  applyAccent();
}
systemLight.addEventListener('change', applyTheme);

// One floating chapter reader for setup help and in-game guides.
export function openRules(mode, topicsHtml = null) {
  let chapters;
  if (topicsHtml) {
    const source = document.createElement('div');
    source.innerHTML = topicsHtml;
    chapters = [...source.querySelectorAll('details')].map(d => ({
      title: d.querySelector('summary').textContent.replace('›', '').trim(),
      body: [...d.children].slice(1).map(el => el.outerHTML).join(''),
    }));
  } else chapters = t('howto.' + mode).split('\n').map((body, i) => ({
    title: t(`howto.${mode}.${i}`),
    body: mode === 'letters' && i === 2 ? `<ul class="help">${t('howto.letters.controls')}</ul>` : `<p class="help">${body}</p>`,
  }));
  if (mode === 'letters') {
    // Use the same scoring and tile colours as the board (owner, 2026-11-26).
    const guess = t('howto.letters.example.guess'), answer = t('howto.letters.example.answer');
    const colours = feedback(guess, answer);
    chapters[1].body += `<div class="lt-board" aria-hidden="true"><div class="lt-row" style="--n:${colours.length};--max:36px">${[...guess].map((ch, i) =>
      `<span class="lt ${TILE[colours[i]]}">${esc(ch)}</span>`).join('')}</div></div><p class="help">${t('howto.letters.example.text', { guess, answer })}</p>`;
  }
  const { dlg, close } = openDialog(`${GLYPH[mode]} ${t('mode.' + mode)} · ${t('howto.title')}`,
    `<div class="chapter-title"><span class="chapter-count"></span><h2 id="rules-chapter"></h2></div><div class="chapter-body"></div>
    <nav class="rules-nav"><button type="button" data-step="-1" aria-label="${t('howto.prev')}">←</button>
      <div class="chapter-dots" aria-hidden="true">${chapters.map(() => '<i></i>').join('')}</div>
      <button type="button" data-step="1" aria-label="${t('howto.next')}">→</button></nav>`, { className: 'rules-window rules-a' });
  dlg.setAttribute('aria-label', `${t('mode.' + mode)} · ${t('howto.title')}`);
  // Keep the same indicator across pages so it can slide between dots (owner, 2026-11-26).
  const dots = dlg.querySelector('.chapter-dots');
  const prev = dlg.querySelector('[data-step="-1"]'), next = dlg.querySelector('[data-step="1"]');
  let at = 0, start = null;
  const paint = () => {
    dlg.querySelector('.chapter-count').textContent = `${at + 1} / ${chapters.length}`;
    dlg.querySelector('h2').textContent = chapters[at].title;
    const body = dlg.querySelector('.chapter-body');
    body.innerHTML = chapters[at].body;
    if (body.scrollTop) body.scrollTop = 0;
    dots.style.setProperty('--chapter', at);
    prev.disabled = at === 0;
    next.disabled = at === chapters.length - 1;
  };
  const step = n => { at = Math.max(0, Math.min(chapters.length - 1, at + n)); paint(); };
  dlg.addEventListener('click', e => { const b = e.target.closest('[data-step]'); if (b) step(+b.dataset.step); });
  // openDialog isolates all keys from the game; this listener handles chapter arrows in capture too.
  const keys = e => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); step(e.key === 'ArrowRight' ? 1 : -1); } };
  window.addEventListener('keydown', keys, true);
  dlg.addEventListener('close', () => window.removeEventListener('keydown', keys, true), { once: true });
  dlg.addEventListener('touchstart', e => { start = [e.changedTouches[0].clientX, e.changedTouches[0].clientY]; }, { passive: true });
  dlg.addEventListener('touchend', e => {
    if (!start) return;
    const dx = e.changedTouches[0].clientX - start[0], dy = e.changedTouches[0].clientY - start[1];
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) step(dx < 0 ? 1 : -1);
    start = null;
  }, { passive: true });
  paint();
  return { dlg, close };
}
