import { replaceRoute } from './navigation.js';
import { setupChevron, setupPicker, wireSetupPicker } from './setup-picker.js';
import { BACK_ICON, CLOSE_ICON, MENU_ICON } from './close-icon.js';
import { achievementIcon, tierShape } from './achievement-icons.js';
import { achievementInk, achievementState, achievementPips, achievementBar, achievementDetail } from './achievement-view.js';
// Menu, game picker, new game, statistics, settings. Markup is the design handoff's
// (design/handoff/*.html), with the dummy text replaced by t(...) and live data.
import { t, plural, esc, num, duration, ago, dateTime, checkTime, setLang, getLang, LANG_NAMES, languageName } from './i18n.js';
import { deviceLanguage, settings, saveSettings, stats, listSaves, listKept, listRecentFinished, getSave, putSave, deleteSave, newGame, gameName, collected, totals, setupPractice } from './store.js';
import { net, netKinds, netReady, nearbyHere, openLocation, hostPlayerLimit, advertisedCode, KINDS } from './net.js';
import { createGuest, createLobbyHost, seatName, distinctSeatNames, seatOrder, MIN_VERSION, versionUpdate } from './session.js';
import { lobbyLink } from './tiles-lobby.js';
import { copyInvite, joinPayload, joinQrSvg, scanJoinQr, shareJoinInvite, showQrFullscreen } from './qr-join.js';
import { has } from './dawg.js';
import { TIERS, TIERED, CHALLENGES, progress, gotAt, achievementDots, clearAchievementDot } from './achievements.js';
const NEW_DOT = '<i class="new-dot" aria-hidden="true"></i>';
import { load, loadWords, preload, resolve, pickSecret, secretPool, secretWords, lengthStats } from './engine.js';
import { feedback, pool, pick, LEN_MIN, LEN_MAX, TRIES_MAX } from './letters.js';
import { makePuzzle, RANGE, RING_MIN, RING_MAX, WORD_MIN, visible, isDone } from './connect.js';
import { BOARDS, STANDARD, LEVEL_ORDER, levelKey, boardPlayerLimit, sizeOf, newGame as tilesGame, apply as tilesApply, loadTileWords, valueOf, fullBag } from './tiles.js';
import { nameOf, topics, LABEL, readinessText, boardBonusPicker, wireBoardBonus, BONUS_MARKS, bonusMarksSeg, boardStyleSeg, boardMaterialPicker, wireBoardMaterial, tileSeg, applyTileLook, pointsLettersHtml } from './tiles-game.js';
import { botLevelIcon } from './bot-level-icons.js';
import { UI_ICONS, playerIcon, TILE_SETUP_ICONS, topbar, backLink, fillColor, applyTheme, applyAccent, applyButtonSize, applyTextSize, applyLettersContrast, ACCENTS, DARK_ACCENTS, PALETTES, GLYPH, modeTag, TILE, squares, remindBt, practiceBadge, openDialog, openDeleteDialog, openRules, KEEP_STAR, keepButton, wireKeep, resultHref, soundSettingRows, wireSoundSettingRows } from './ui.js';
import { animateNotice } from './notice.js';
import { fitAll, TEXT_SCALES } from './fit.js';
import { syncSound } from './sound.js';
import { VERSION, REPO } from './version.js';
import { cleanCode, isCode, isJoinCode, newCode } from './net-web.js';
import { paintClock } from './playtime.js';
import { checkUpdate, updateWaiting, recentUpdateShown, closeRecentUpdate, updateShown, closeUpdate, legacyApkNote, openUrl, getUpdate, downloadState, installUpdate, updateReminderShown, closeUpdateReminder } from './update.js';
import { whatsnew, changesFor, updateLabel } from './whatsnew.js';
import { otaActive, renderOtaSettings } from './ota.js';
import { backupMarkup, wireBackup } from './backup-ui.js';
import { humanIcon, playerAppearance, PLAYER_COLOURS, PLAYER_SHAPES, seatPlayerColour } from './player-icons.js';
import { openPlayerIconPicker, playerIconChoiceName, playerIconPicker, wirePlayerIconPicker } from './player-icon-picker.js';

const CATS = ['all', 'animals', 'food', 'household', 'clothing', 'tools', 'tech', 'vehicles', 'buildings',
  'nature', 'weather', 'body', 'people', 'jobs', 'school', 'science', 'sport', 'music', 'feelings',
  'abstract', 'verbs'];
const DIFFS = ['relaxed', 'easy', 'normal', 'hard'];
const BANDS = ['short', 'medium', 'long', 'any'];
const DOT = '<span class="dot">·</span>';
const on = cond => cond ? 'on' : '';
// One name in Settings or on the first Join; changes apply to the next game (owner, 2026-11-14).
const myNameInput = (id = 'my-name') => `<input class="input" type="text" id="${id}" maxlength="16" autocomplete="off" value="${esc(settings.myName ?? '')}" placeholder="${t('set.myNamePh')}" aria-label="${t('set.myName')}">`;
const cleanMyName = value => value.trim().slice(0, 16);
const wireMyName = root => root.querySelectorAll('#my-name').forEach(i => i.addEventListener('input', () => { settings.myName = cleanMyName(i.value); saveSettings(); }));
// "Only new words" (owner, 2026-09-28, with the Collection): a switch on New game - the secret is one not yet in this
// mode's Collection; -2 when every word the choice could hide is there already
const onlyNewCard = () => `<div class="card polish" id="only-new"><div class="row"><div class="row-text"><strong>${UI_ICONS.onlyNew}${t('new.onlyNew')}</strong><span>${t('new.onlyNewDesc')}</span></div>
  <button type="button" class="toggle" role="switch" aria-label="${t('new.onlyNew')}"></button></div></div>`;
const paintOnlyNew = (root, o) => { const b = root.querySelector('#only-new .toggle'); b.classList.toggle('on', !!o.onlyNew); b.setAttribute('aria-checked', !!o.onlyNew); };
function freshPick(m, list, mode, lang) {
  const had = collected(mode, lang), left = list.filter(i => !had.has(m.words[i]));
  return left.length ? left[Math.floor(Math.random() * left.length)] : -2;
}

// A game that is not built yet has its row, saying "soon", but does not open.
const GAMES = ['guess', 'letters', 'connect', 'tiles'];
const READY = new Set(['guess', 'letters', 'connect', 'tiles']);
const NEW_OF = { guess: '#/new', letters: '#/new/letters', connect: '#/new/connect', tiles: '#/new/tiles' };
const LIST_OF = { guess: '#/games/guess', letters: '#/games/letters', connect: '#/games/connect', tiles: '#/games/tiles' };

const SCREEN_ICONS = {
  stats: '<svg viewBox="0 0 24 24"><rect x="4" y="13" width="3" height="7" rx=".5"/><rect x="10.5" y="4" width="3" height="16" rx=".5"/><rect x="17" y="9" width="3" height="11" rx=".5"/></svg>',
  achievements: '<svg viewBox="0 0 24 24"><path d="m12 2 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z"/></svg>',
  collection: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="4" height="15" rx=".5"/><rect x="10" y="3" width="4" height="17" rx=".5"/><path d="m16 6 3-1 3 14-3 1z"/></svg>',
  settings: '<svg viewBox="0 0 24 24"><path d="m9.5 3-.5 2a7.5 7.5 0 0 0-2 1.2l-2-.6-2 3.4L4.5 10a7.5 7.5 0 0 0 0 4L3 15l2 3.4 2-.6A7.5 7.5 0 0 0 9 19l.5 2h5l.5-2a7.5 7.5 0 0 0 2-1.2l2 .6 2-3.4-1.5-1a7.5 7.5 0 0 0 0-4L21 9l-2-3.4-2 .6A7.5 7.5 0 0 0 15 5l-.5-2z"/><circle cx="12" cy="12" r="3"/></svg>',
  'last-games': UI_ICONS.time,
  whatsnew: UI_ICONS.about,
  online: UI_ICONS.online,
  join: UI_ICONS.enter,
  home: MENU_ICON,
};
const screenIcon = key => `<span class="menu-badge" data-icon="${key}" aria-hidden="true">${SCREEN_ICONS[key] ?? GLYPH[key]}</span>`;
const screenTitle = (key, label) => `<h1 class="title">${screenIcon(key)}<span>${t(label)}</span></h1>`;

const apkNoteMarkup = () => {
  const note = legacyApkNote();
  return note ? `<span class="upd-note">${esc(note)}</span>` : '';
};

// the menu's update banner, painted again when a check brings news (update.js)
let menuUpdate = null;
window.addEventListener('lexling:update', () => menuUpdate?.());

export function menu(root, _, refresh) {
  // One compact row per game, all the same size and weight - only the icon differs. Four of the old
  // big cards pushed Statistics and Settings off a phone's first screen. No count of games in progress
  // (owner, 2026-09-25) - only "soon" for a game not built yet.
  const row = key => {
    const live = READY.has(key) ? '' : `<span class="g-live">${t('menu.soon')}</span>`;
    const inner = `<span class="g-name">${t('mode.' + key)}</span><img class="menu-art" src="img/menu/${key}.webp" alt="">${live}`;
    return READY.has(key) ? `<a class="game" href="${LIST_OF[key]}">${inner}<span class="arrow" aria-hidden="true">→</span></a>`
      : `<div class="game soon" aria-disabled="true">${inner}</div>`;
  };
  root.innerHTML = `<div class="app" data-screen="menu">
  <div class="menu-wallpaper" aria-hidden="true"></div>
  ${topbar({})}
  <section class="hero four tight">
    <div class="hero-inner">
      <h1 class="display">${t('menu.h1')}</h1>
      <nav class="games tight" aria-label="${t('menu.modesAria')}">${GAMES.map(row).join('')}</nav>
      <nav class="menu cards" aria-label="${t('menu.nav')}">
        <a href="#/stats" data-icon="stats">${screenIcon('stats')}<span>${t('menu.stats')}</span></a>
        <a href="#/achievements" data-icon="achievements">${screenIcon('achievements')}<span>${t('menu.ach')}</span>${achievementDots().menu ? NEW_DOT : ''}</a>
        <a href="#/collection" data-icon="collection">${screenIcon('collection')}<span>${t('menu.collection')}</span></a>
        <a href="#/settings" data-icon="settings">${screenIcon('settings')}<span>${t('menu.settings')}</span></a>
        <a href="#/last-games" data-icon="last-games">${screenIcon('last-games')}<span>${t('menu.lastGames')}</span></a>
      </nav>
    </div>
  </section>
  <div class="upd-slot"></div>
  <footer class="footer"><span>v${VERSION}</span></footer>
</div>`;
  if (otaActive()) return;
  // Download, or ✕ (hidden until Lexling next starts).
  const slot = root.querySelector('.upd-slot');
  // on Android the download runs here (update.js): its progress, then Android's installer by itself - after its settings
  // screen, the first time (install apps); Install asks again. On Windows too: its progress, then the installer starts
  // and Lexling closes.
  // A failed download: Try again, and GitHub next to it - the release page (owner, 2026-09-27)
  let handed = false;
  const notices = new Map();
  let progressBar, progressTextAt = 0;
  function paintNotice(key, markup) {
    const current = notices.get(key);
    if (markup && current && !current.leaving) {
      if (current.markup !== markup) {
        current.element.innerHTML = markup;
        current.markup = markup;
      }
    } else if (markup) {
      const element = document.createElement('div');
      element.className = key === 'update' ? 'upd upd-release' : 'upd';
      element.setAttribute('role', 'status');
      element.innerHTML = markup;
      slot.append(element);
      notices.set(key, { element, markup });
      animateNotice(element, true);
    } else if (current && !current.leaving) {
      current.leaving = true;
      animateNotice(current.element, false, () => {
        current.element.remove();
        if (notices.get(key) === current) notices.delete(key);
      });
    }
  }
  menuUpdate = () => {
    if (!slot.isConnected) return;
    const d = downloadState(), v = esc(settings.latest);
    const x = `<button class="close-button upd-x" type="button" aria-label="${t('upd.close')}" title="${t('upd.close')}">${CLOSE_ICON}</button>`;
    const btn = (cls, key) => `<button class="btn btn-primary ${cls}" type="button">${t(key)} <span class="arrow">→</span></button>`;
    const update = !updateShown() && d.phase === 'idle' ? ''
      : d.phase === 'running' ? `<span class="upd-text"></span><span class="upd-bar"><i></i></span>`
      : d.phase === 'done' ? `<span class="upd-text">${t(d.asked === 'allow' ? 'upd.allow' : d.asked === 'notAllowed' ? 'upd.notAllowed' : 'upd.confirm', { v })}</span><div class="upd-acts">${btn('upd-install', 'upd.install')}</div>`
      : d.phase === 'starting' ? `<span class="upd-text">${t('upd.starting', { v })}</span>`
      : d.phase === 'failed' ? `<span class="upd-text">${t('upd.failed')}</span><div class="upd-acts">${btn('upd-get', 'upd.again')}<span class="upd-pair"><button class="btn btn-outline upd-gh" type="button">GitHub</button>${x}</span></div>`
      : `<span class="upd-text">${t('upd.available', { v })}</span>${apkNoteMarkup()}<div class="upd-acts">${btn('upd-get', 'upd.get')}${x}</div>${
        handed ? `<span class="upd-note">${t('upd.opened')}</span>` : ''}`;
    paintNotice('update', update);
    if (d.phase === 'running') {
      const element = notices.get('update').element;
      const bar = element.querySelector('.upd-bar i');
      bar.style.width = d.progress + '%';
      const now = performance.now();
      if (progressBar !== bar || now >= progressTextAt || d.pct === 100) {
        const label = element.querySelector('.upd-text');
        const text = t('upd.getting', { v: settings.latest, pct: d.pct });
        if (label.textContent !== text) label.textContent = text;
        progressTextAt = now + 1000;
      }
      progressBar = bar;
    } else {
      progressBar = null;
    }
    paintNotice('reminder', updateReminderShown() ? `<span class="upd-text">${t('ota.staleCheck')}</span><button class="close-button upd-reminder-close" type="button" aria-label="${t('upd.close')}">${CLOSE_ICON}</button>` : '');
    paintNotice('news', recentUpdateShown() ? `<a class="upd-text" href="#/whatsnew">${t('wn.updated', { v: VERSION })}</a><button class="close-button wn-close" type="button" aria-label="${t('upd.close')}">${CLOSE_ICON}</button>${settings.lastCheck
      ? `<time class="upd-note" datetime="${new Date(settings.lastCheck).toISOString()}">${checkTime(settings.lastCheck, 'ota.lastCheck')}</time>` : ''}` : '');
  };
  menuUpdate();
  slot.addEventListener('click', async e => {
    if (e.target.closest('.upd-reminder-close')) { closeUpdateReminder(); return menuUpdate(); }
    if (e.target.closest('.wn-close')) { closeRecentUpdate(); return menuUpdate(); }
    if (e.target.closest('.upd-x')) { closeUpdate(); return menuUpdate(); }
    if (e.target.closest('.upd-gh')) return openUrl(`https://github.com/${REPO}/releases/latest`);
    if (e.target.closest('.upd-install')) return installUpdate();
    if (!e.target.closest('.upd-get')) return;
    if (navigator.onLine === false) return;
    handed = !(await getUpdate());
    menuUpdate();
  });
}

// Unfinished games live in each mode's own list, not here (owner, 2026-12-12).
const LAST_GAMES_SEGMENTS = ['saved', 'recent'];
const LAST_GAMES_ICONS = { saved: KEEP_STAR, recent: UI_ICONS.time };

// The last tab and game are remembered across restarts (owner, 2026-12-08).
const lastGamesView = () => {
  const view = settings.lastGamesView ??= {};
  if (!LAST_GAMES_SEGMENTS.includes(view.segment)) view.segment = 'saved';
  delete view.inProgress;
  for (const k of ['saved', 'recent']) if (!GAMES.includes(view[k])) view[k] = 'guess';
  return view;
};

export function lastGamesScreen(root) {
  const segmentButton = (segment, icon) => `<button type="button" data-segment="${segment}" aria-pressed="false">${icon}${t('lastGames.' + segment)}</button>`;
  const modeButton = mode => {
    const label = esc(t('mode.' + mode));
    return `<button type="button" data-mode="${mode}" aria-pressed="false" aria-label="${label}" title="${label}">${GLYPH[mode]}</button>`;
  };
  root.innerHTML = `<div class="app" data-screen="last-games">
    ${topbar({ left: backLink('#/') })}
    <main class="main">${screenTitle('last-games', 'menu.lastGames')}
      <div class="seg last-games-segments" role="group" aria-label="${t('lastGames.sections')}">
        ${LAST_GAMES_SEGMENTS.map(segment => segmentButton(segment, LAST_GAMES_ICONS[segment])).join('')}
      </div>
      <div class="seg last-games-modes" role="group" aria-label="${t('lastGames.modes')}">${GAMES.map(modeButton).join('')}</div>
      <div class="last-games-list"></div>
    </main></div>`;

  const list = root.querySelector('.last-games-list');
  const segments = root.querySelectorAll('[data-segment]');
  const modes = root.querySelectorAll('[data-mode]');
  function paint() {
    const view = lastGamesView(), segment = view.segment, mode = view[segment];
    segments.forEach(button => button.setAttribute('aria-pressed', button.dataset.segment === segment));
    modes.forEach(button => button.setAttribute('aria-pressed', button.dataset.mode === mode));
    const empty = key => `<div class="empty"><span class="menu-badge" data-icon="last-games" aria-hidden="true">${LAST_GAMES_ICONS[segment]}</span>
      <p class="help">${t(key)}</p></div>`;
    const saved = segment === 'saved';
    const kept = listKept(), keptIds = new Set(kept.map(g => g.id));
    const games = saved ? kept.filter(g => (g.mode || 'guess') === mode) : listRecentFinished(mode, kept);
    if (!games.length) {
      list.innerHTML = empty(saved ? 'lastGames.emptySaved' : 'lastGames.emptyRecent');
      return;
    }
    list.innerHTML = `<div class="saves">${games.map(g => {
      const { winner } = g.state?.over ?? {};
      const result = mode === 'tiles' ? (winner < 0 ? t('tiles.end.draw') : t('tiles.end.wins', { name: esc(nameOf(g.state, winner)) }))
        : t(g.status === 'won' ? mode === 'connect' ? 'cn.solved' : 'end.won' : g.status === 'lost' ? 'end.lost' : 'end.gaveUp');
      return `<div class="card last-game-row">
        <a class="last-game" href="${resultHref(esc(g.id))}">${GLYPH[mode]}
          <span class="last-game-info"><strong>${t('mode.' + mode)}</strong><span>${result}</span>
            <time datetime="${new Date(g.endedAt).toISOString()}">${dateTime(g.endedAt)}</time></span></a>
        ${keepButton(g, keptIds.has(g.id), true)}
      </div>`;
    }).join('')}</div>`;
    list.querySelectorAll('.last-game-row').forEach((row, index) => {
      const game = games[index];
      wireKeep(row, game, () => {
        paint();
        const actions = list.querySelectorAll('[data-keep]');
        const next = actions[Math.min(index, actions.length - 1)];
        (next || root.querySelector('[data-mode][aria-pressed=true]')).focus();
      });
    });
  }
  segments.forEach(button => button.addEventListener('click', () => {
    lastGamesView().segment = button.dataset.segment;
    saveSettings();
    paint();
  }));
  modes.forEach(button => button.addEventListener('click', () => {
    const view = lastGamesView();
    view[view.segment] = button.dataset.mode;
    saveSettings();
    paint();
  }));
  paint();
}

export function chooseFirstLanguage(refresh) {
  if (settings.langChosen) return;

  const dialog = document.createElement('dialog');
  dialog.className = 'game-settings first-language';
  dialog.setAttribute('aria-labelledby', 'first-language-title');
  dialog.innerHTML = `<h2 id="first-language-title" tabindex="-1" autofocus><span lang="en">${t('lang.choose', {}, 'en')}</span>
      <span lang="pl">${t('lang.choose', {}, 'pl')}</span></h2>
    <div class="language-choices">${['pl', 'en'].map(lang =>
      `<button type="button" class="btn btn-outline btn-lg" lang="${lang}" data-lang="${lang}">${LANG_NAMES[lang]}</button>`
    ).join('')}</div>`;
  dialog.addEventListener('cancel', e => e.preventDefault());
  dialog.addEventListener('keydown', e => {
    if (e.key === 'Escape') e.preventDefault();
  });
  dialog.querySelectorAll('[data-lang]').forEach(button => button.addEventListener('click', () => {
    dialog.close();
    dialog.remove();
    switchLang(button.dataset.lang, refresh);
  }));
  document.body.append(dialog);
  dialog.showModal();
}

// Owner 2026-12-01: ask unnamed players once, including upgrades, and remember Skip.
export function chooseFirstName() {
  if (settings.myNameAsked) return;
  if (settings.myName?.trim()) {
    settings.myNameAsked = true;
    saveSettings();
    return;
  }
  const open = document.querySelector('dialog[open]');
  if (open) {
    if (!open.matches('.first-name')) open.addEventListener('close', chooseFirstName, { once: true });
    return;
  }

  const dialog = document.createElement('dialog');
  dialog.className = 'game-settings first-name';
  dialog.setAttribute('aria-labelledby', 'first-name-title');
  dialog.setAttribute('aria-describedby', 'first-name-note');
  dialog.innerHTML = `<form><h2 id="first-name-title" tabindex="-1" autofocus>${t('set.myName')}</h2>
    <p class="help" id="first-name-note">${t('set.myNameDesc')}</p>
    ${myNameInput('first-name-input')}
    <div class="gs-acts"><button class="btn btn-ghost" type="button" data-skip>${t('set.myNameSkip')}</button>
      <button class="btn btn-primary" type="submit" disabled>${t('set.myNameSave')}</button></div></form>`;
  const input = dialog.querySelector('input');
  const save = dialog.querySelector('[type=submit]');
  const finish = name => {
    if (name) settings.myName = name;
    settings.myNameAsked = true;
    saveSettings();
    dialog.close();
    dialog.remove();
  };
  input.addEventListener('input', () => { save.disabled = !cleanMyName(input.value); });
  dialog.querySelector('form').addEventListener('submit', event => {
    event.preventDefault();
    const name = cleanMyName(input.value);
    if (name) finish(name);
  });
  dialog.querySelector('[data-skip]').addEventListener('click', () => finish());
  dialog.addEventListener('cancel', event => { event.preventDefault(); finish(); });
  dialog.addEventListener('keydown', event => {
    if (event.key === 'Escape') event.stopPropagation();
  });
  document.body.append(dialog);
  dialog.showModal();
}

// `chosen` = the player picked the interface language themselves (first start or Settings). Until they
// do, the interface follows the language of the game they set up; afterwards their choice is kept.
function switchLang(lang, refresh, chosen = true) {
  if (!chosen && (settings.langChosen || settings.lang === lang)) return false;
  settings.lang = lang;
  settings.langChosen ||= chosen;
  saveSettings();
  setLang(lang);
  refresh();
  return true;
}

function saveMeta(g) {
  return [languageName(g.lang),
    !g.friend && t(g.cat === 'all' ? 'cat.allLong' : 'cat.' + g.cat),
    !g.friend && g.band && g.band !== 'any' && t('band.' + g.band),
    !g.friend && g.diff && t('diff.' + g.diff),
    g.friend && t('new.friend')].filter(Boolean).map(s => `<span>${s}</span>`).join(DOT);
}

function lettersMeta(g) {
  return [languageName(g.lang), t(g.cat === 'all' ? 'cat.allLong' : 'cat.' + g.cat),
    `${g.len} ${plural(g.len, 'lt.letters')}`,
    g.tries ? `${g.tries} ${plural(g.tries, 'lt.triesUnit')}` : t('lt.noLimit'),
    t('diff.' + (g.diffRandom ? 'random' : g.diff)),
    g.marks && t('lt.marksShort')].filter(Boolean).map(s => `<span>${s}</span>`).join(DOT);
}

// Each mode has its own list of games in progress, reached from its card on the menu - never one
// mixed list (owner, 2026-09-25). New game on it starts that mode's game.
// A Connect card shows the words found of the board's, the bonus words, and one square per board word:
// green found, dashed finished by hints, empty still to find (design v4).
function connectMeta(g) {
  return [languageName(g.lang), `${g.letters} ${plural(g.letters, 'lt.letters')}`, t('diff.' + (g.diffRandom ? 'random' : g.diff)),
    g.marks && t('lt.marksShort')].filter(Boolean).map(s => `<span>${s}</span>`).join(DOT);
}

// A Tiles card: language, board, the computers' levels and scores with each player's colour.
function tilesMeta(g) {
  const s = g.state, levels = s.players.filter(x => x.cpu).map(x => t(levelKey(x.cpu)));
  return [languageName(g.lang), t('tiles.board.' + s.board), g.link ? t('net.tag.' + (g.link.kind ?? 'bt')) : levels.length ? [...new Set(levels)].join(', ') : t('stats.tiles.people')]
    .map(v => `<span>${v}</span>`).join(DOT);
}

const savesForMode = mode => listSaves().filter(g => g.mode === mode);

function saveList(saves, mode) {
  const card = (g, meta, progress) => {
    const updated = new Date(g.updated || g.created);
    const title = mode === 'tiles' && g.link ? esc(g.name || linkedGameTitle(g.state)) : nameHtml(g);
    return `<article class="card save" data-id="${esc(g.id)}">
    <div class="save-tools">
      <button class="btn btn-ghost btn-danger save-icon" type="button" data-act="delete" aria-label="${t('games.delete')}" title="${t('games.delete')}">${UI_ICONS.trash}</button>
      <button class="btn btn-ghost save-icon" type="button" data-act="rename" aria-label="${t('games.rename')}" title="${t('games.rename')}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 4 5 5M4 20l5-1L21 7a2 2 0 0 0-5-5L4 14Z"/></svg></button>
    </div>
    <h2 class="save-name">${title}${practiceBadge(g)}</h2>
    ${Number.isFinite(+updated) ? `<time class="save-date" datetime="${updated.toISOString()}" title="${dateTime(updated)}">${UI_ICONS.time}${ago(updated)}</time>` : ''}
    <div class="save-meta">${meta}</div>
    <div class="save-progress">${progress}</div>
    <a class="btn btn-primary save-resume" href="#/game/${esc(g.id)}">${UI_ICONS.resume}${t('games.resume')}</a>
  </article>`;
  };
  const guessCard = g => {
    const best = g.guesses.reduce((b, x) => !b || x.rank < b.rank ? x : b, null);
    const pct = best?.pct ?? 0;
    return card(g, saveMeta(g), `<span><b class="num">${num(g.guesses.length)}</b> ${plural(g.guesses.length, 'n.guesses')}</span>
      <span>${t('games.best')} ${best ? `<strong>${esc(best.w)}</strong> ${DOT} <b class="num">${num(best.rank)}</b>` : '—'}</span>
      <span class="save-track" role="img" aria-label="${t('games.similarity', { n: num(Math.round(pct)) })}"><i style="--pct:${pct}%;--fill:${fillColor(pct)}"></i></span>`);
  };
  // A Letters card shows tries used and the last guess as bare squares - the colours, never the letters.
  const lettersCard = g => {
    const used = g.guesses.length, last = g.guesses.at(-1);
    const count = `<b class="num">${num(used)}</b>`;
    const tries = g.tries ? t('games.triesOf', { g: count, t: g.tries }) : `${count} ${plural(used, 'lt.triesUnit')}`;
    return card(g, lettersMeta(g), last
      ? `<span>${tries}</span>${squares(feedback(last, g.secret).map(f => TILE[f]), 15)}`
      : `<span>${t('games.notStarted')}</span>`);
  };
  const connectCard = g => {
    const vis = visible(g.board, g.found, g.shown);
    const marks = g.board.words.map(x => g.found.includes(x.w) ? 'hit' : isDone(x, g.found, vis) ? 'hintd' : '');
    const done = marks.filter(Boolean).length;
    return card(g, connectMeta(g), `${done || g.bonus.length
      ? `<span><b class="num">${num(done)}</b> / ${g.board.words.length} ${t('cn.wordsLow')}</span>
        <span><b class="num">${num(g.bonus.length)}</b> ${plural(g.bonus.length, 'cn.bonusLow')}</span>`
      : `<span>${t('cn.noWords')}</span>`}<span class="save-words">${squares(marks, 15)}</span>`);
  };
  const tilesCard = g => {
    const s = g.state, np = s.players.length;
    const player = (p, reverse = false) => {
      const face = `<i class="tl-player-icon pc${p}${s.players[p].cpu ? ' has-bot' : ''}" aria-hidden="true">${playerIcon(s, p)}</i>`;
      const name = `<span class="vs-name">${esc(nameOf(s, p))}</span>`;
      const score = `<b class="num">${num(s.scores[p])}</b>`;
      return `<span class="vs-player${reverse ? ' vs-away' : ''}">${reverse ? score + name + face : face + name + score}</span>`;
    };
    const vs = np === 2
      ? `<span class="vs vs-pair">${player(0)}<span aria-hidden="true">:</span>${player(1, true)}</span>`
      : `<span class="vs">${s.players.map((_, p) => player(p)).join('')}</span>`;
    return card(g, tilesMeta(g), vs);
  };
  const renderCard = { guess: guessCard, letters: lettersCard, connect: connectCard, tiles: tilesCard }[mode];
  return `<div class="saves active-saves" data-game="${mode}">${saves.map(renderCard).join('')}</div>`;
}

function wireSaveCards(root, mode, refresh) {
  let resuming = false;
  root.querySelectorAll('.save').forEach(el => {
    const id = el.dataset.id;
    const resume = el.querySelector('.save-resume');
    resume.addEventListener('click', event => {
      if (resuming) { event.preventDefault(); return; }
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      resuming = true;
      resume.setAttribute('aria-busy', 'true');
      resume.setAttribute('aria-disabled', 'true');
      const from = location.hash;
      // Paint the busy state before cached word data can lead straight into game setup.
      requestAnimationFrame(() => requestAnimationFrame(() => {
        if (resume.isConnected && location.hash === from) location.hash = resume.hash;
      }));
    });
    el.querySelector('[data-act=delete]').addEventListener('click', () => {
      const { dlg, close } = openDeleteDialog(t('games.deleteTitle'), t('games.deleteDescription'), UI_ICONS.trash);
      dlg.querySelector('[data-confirm]').addEventListener('click', () => { close(); deleteSave(id); refresh(); });
    });
    el.querySelector('[data-act=rename]').addEventListener('click', () => rename(el, getSave(id), refresh, mode !== 'tiles'));
  });
}

const SAVE_ORDERS = ['newest', 'oldest'];
const TILE_SAVE_FILTERS = { computer: g => g.state.players.some(p => p.cpu), multi: g => !!g.link };

export function games(root, mode, refresh) {
  if (!GAMES.includes(mode)) mode = 'guess';
  const saves = savesForMode(mode);
  const filters = mode === 'tiles' ? Object.keys(TILE_SAVE_FILTERS) : [];
  const savedOrder = settings.gamesOrder?.[mode];
  const order = SAVE_ORDERS.includes(savedOrder) ? savedOrder : 'newest';
  // Older settings stored Tiles filters as sort orders.
  const savedFilter = settings.gamesFilter?.[mode] ?? savedOrder;
  const filter = filters.includes(savedFilter) ? savedFilter : 'all';
  const visibleSaves = filter === 'all' ? saves : saves.filter(TILE_SAVE_FILTERS[filter]);
  if (order === 'oldest') visibleSaves.reverse();
  // Warm the word data for the most likely game to be resumed.
  const newest = visibleSaves[0];
  if (newest) {
    if (mode === 'guess') preload(newest.lang);
    else loadWords(newest.lang).catch(() => {});
    if (mode === 'tiles') {
      loadTileWords(newest.lang, newest.state.rules).catch(() => {});
      if (newest.state.rules?.rating !== false) loadTileWords(newest.lang, { dictionary: 'familiar' }).catch(() => {});
    }
  }
  // Tiles online (several phones): hosting and joining both start here - only where there is Bluetooth or Wi-Fi to do it
  const join = mode === 'tiles' && netKinds().length ? `<a class="btn btn-outline" href="#/online">${t('net.online')}</a>` : '';
  const start = () => `<a class="btn btn-primary new-game-action" href="${NEW_OF[mode]}">${t('games.new')} <span class="arrow">→</span></a>`;
  // The section heading is for saved rows; the empty message sits on the page (owner, 2026-11-26).
  root.innerHTML = `<div class="app" data-screen="games" data-game="${mode}">
  ${topbar({ left: backLink('#/'), right: modeTag(mode) })}
  <main class="main">
    ${saves.length ? `<div class="head">${screenTitle(mode, 'games.title')}</div>` : ''}
    ${saves.length ? `<div class="games-controls">
      ${setupPicker('games-order', '', UI_ICONS.sort, t('games.order'))}
      ${filters.length ? setupPicker('games-filter', '', UI_ICONS.filter, t('games.filter')) : ''}
    </div>` : ''}
    <div class="games-scroll">${visibleSaves.length ? saveList(visibleSaves, mode)
      : saves.length ? `<p class="help" role="status">${t('games.emptyFilter')}</p>` : `<div class="empty">
      <img class="empty-art" src="img/empty.webp" alt=""><img class="empty-art empty-art-light" src="img/empty-light.webp" alt=""><p class="display">${t('games.emptyTitle')}</p>
      <p class="help" style="max-width:36ch">${t('games.emptyText')}</p>
    </div>`}</div>
    <div class="games-actions">${join}${start()}</div>
  </main>
</div>`;
  if (saves.length) {
    const change = (nextOrder, nextFilter, id) => {
      settings.gamesOrder = { ...settings.gamesOrder, [mode]: nextOrder };
      if (filters.length) settings.gamesFilter = { ...settings.gamesFilter, [mode]: nextFilter };
      saveSettings();
      refresh();
      root.querySelector('#' + id)?.focus({ preventScroll: true });
    };
    const pickOrder = wireSetupPicker(root, 'games-order', value => change(value, filter, 'games-order'));
    pickOrder(order, SAVE_ORDERS.map(value => ({ value, label: t('games.order.' + value) })));
    if (filters.length) {
      const button = root.querySelector('#games-filter');
      button.dataset.active = filter !== 'all';
      const label = t('games.filter');
      button.setAttribute('aria-label', filter === 'all' ? label : `${label} (${t('games.filter.' + filter)})`);
      const pickFilter = wireSetupPicker(root, 'games-filter', value => change(order, value, 'games-filter'),
        root.querySelector('.games-controls'));
      pickFilter(filter, ['all', ...filters].map(value => ({ value, label: t('games.filter.' + value) })));
    }
  }
  wireSaveCards(root, mode, refresh);
}

function linkedGameTitle(state) {
  const names = state.players.map((_, p) => nameOf(state, p));
  if (names.length === 2) return t('games.vs', { a: names[0], b: names[1] });
  return t('games.and', { a: names.slice(0, -1).join(', '), b: names.at(-1) });
}

// a card's title: the name, and the number beside it in a quieter colour
const nameHtml = g => g.name ? `${esc(g.name)} <span class="save-no">(${t('games.defaultName', { n: g.auto ?? 1 })})</span>` : esc(gameName(g));
// New game: an optional name (owner, 2026-09-26), just above Start - every mode
const nameField = () => `<div class="field">
        <span class="eyebrow">${t('games.nameLabel')}</span>
        <input class="input" type="text" id="game-name" maxlength="30" autocomplete="off" placeholder="${esc(t('games.defaultName', { n: stats.gameNo + 1 }))}" aria-label="${t('games.nameLabel')}">
      </div>`;
const typedName = () => document.querySelector('#game-name')?.value.trim() ?? '';

function rename(el, game, refresh, keepTitleSpace) {
  const title = el.querySelector('.save-name');
  if (title.querySelector('input')) return;
  const label = keepTitleSpace ? `<span class="save-rename-label">${title.innerHTML}</span>` : '';
  title.innerHTML = `${label}<input class="input" type="text" maxlength="30" aria-label="${t('games.nameLabel')}">`;
  const input = title.querySelector('input');
  input.value = game.name;
  input.placeholder = t('games.defaultName', { n: game.auto ?? 1 });
  input.focus();
  input.select();
  let done = false;
  const finish = keep => {
    if (done) return;
    done = true;
    const name = input.value.trim();
    if (keep && name !== game.name) { game.name = name; putSave(game); }   // empty: back to its number alone
    refresh();
  };
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter') finish(true);
    else if (e.key === 'Escape') { finish(false); e.stopPropagation(); }   // Esc cancels the rename, not the screen
  });
  input.addEventListener('blur', () => finish(true));
}

// Every game's help opens the same chapter reader; Tiles keeps its illustrated topics.
const howTo = mode => `<button type="button" class="card howto" data-howto="${mode}"><span class="eyebrow">${UI_ICONS.howTo}${t('howto.title')}</span><span class="arrow" aria-hidden="true">›</span></button>`;
document.addEventListener('click', e => {
  const mode = e.target.closest?.('[data-howto]')?.dataset.howto;
  if (mode) openRules(mode, mode === 'tiles' ? topics() : null);
});

// Every game starts from the same footing - the settings of the last one are rarely what you want for
// the next. The language is the exception: that is a preference, not a per-game choice.
// "Remember my New game choices" (Settings, owner 2026-09-26): each New game screen starts from the choices of the last
// game of its kind, saved as it starts - never its name, never a friend's word; off, from the defaults.
const remembered = mode => settings.rememberSetup ? settings.setup?.[mode] ?? {} : {};
const remember = (mode, choices) => { if (settings.rememberSetup) settings.setup = { ...settings.setup, [mode]: choices }; };

const modeSetup = (mode, body) => `<div class="app tl-setup word-setup" data-screen="new" data-game="${mode}">
  ${topbar({ left: backLink(LIST_OF[mode]), right: modeTag(mode) })}
  <main class="main">
    <div class="word-setup-title">${screenTitle(mode, 'new.title')}${howTo(mode)}</div>
    <form class="form" id="${mode}-setup-form" novalidate>
      ${body}
    </form>
  </main>
  <div class="tl-setup-footer tl-start-footer setup-start-fade">
    <p class="help err" id="new-err" role="alert" hidden></p>
    <button class="btn btn-primary" type="submit" form="${mode}-setup-form">${t('new.start')} <span class="arrow">→</span></button>
  </div>
</div>`;
const modeSetupDetails = (label, icon, body, state = '', open = false) => `<details class="tl-setup-details"${open ? ' open' : ''}>
  <summary>${icon}<span>${t(label)}</span>${state}${setupChevron}</summary>
  <div class="word-setup-options">${body}</div>
</details>`;
const modeSetupLevel = (label, diff, help) => setupSection('level', label,
  setupSeg('diff', label, DIFFS.map(d => [d, t('diff.' + d)]), diff) + help);
const modeSetupLanguage = lang => setupSeg('lang', 'new.lang', ['pl', 'en'].map(l => [l, languageName(l)]), lang);
const modeSetupCategory = () => setupPicker('category', t('new.cat'), UI_ICONS.rules);
const categoryOptions = letters => CATS.map(value => ({
  value, label: t('cat.' + value),
  description: t('about.' + value) + (letters && value !== 'all' && value !== 'verbs' ? ' ' + t('lt.catNouns') : ''),
}));
function wireSetupChoices(root, o, keys, change) {
  const groups = keys.map(key => [key, root.querySelectorAll(`[data-${key}]`)]);
  for (const [key, buttons] of groups) buttons.forEach(b => b.addEventListener('click', () => {
    o[key] = b.dataset[key];
    change(key);
  }));
  return () => {
    for (const [key, buttons] of groups) buttons.forEach(b => {
      const selected = o[key] === b.dataset[key];
      b.classList.toggle('on', selected);
      b.setAttribute('aria-pressed', selected);
    });
  };
}

const NEW_GAME = { cat: 'all', band: 'any', diff: 'normal', friend: false, onlyNew: false };
let pending = null;   // choices half-made, kept only across the re-render that a language switch causes

export function newGameScreen(root, _, refresh) {
  const o = pending ?? { ...NEW_GAME, ...remembered('guess'), lang: settings.newGame.lang || settings.lang };
  pending = null;
  root.innerHTML = modeSetup('guess', `
    ${modeSetupLevel('new.diff', o.diff, `<p class="help">${t('new.diffHelp')}</p>`)}
    ${setupSection('word', 'new.wordLang', `
      ${modeSetupLanguage(o.lang)}
      <div class="field">
        ${setupSeg('band', 'new.lenAria', BANDS.map(b => [b, t('band.' + b)]), o.band)}
        <div class="hist" aria-hidden="true" id="hist"></div>
        <div class="readout" id="readout"></div>
      </div>
      ${modeSetupCategory()}`)}
    ${setupSection('rules', 'tiles.rules', modeSetupDetails('new.moreOptions', UI_ICONS.general, `
      <div class="card friend">
        <div class="row">
          <div class="row-text"><strong>${UI_ICONS.friend}${t('new.friend')}</strong><span>${t('new.friendDesc')}</span></div>
          <button type="button" class="toggle" role="switch" aria-label="${t('new.friend')}"></button>
        </div>
        <p class="help" id="practice-setup" hidden>${t('help.setupPractice')}</p>
        <div class="field" id="secret-field">
          <div class="field-head"><span class="eyebrow">${t('new.secret')}</span><span class="help">${t('new.secretHint')}</span></div>
          <input class="input" type="password" autocomplete="off" autocapitalize="none" spellcheck="false" aria-label="${t('new.secretAria')}">
          <p class="help"><span class="arrow">→</span> <span id="forms-help"></span></p>
        </div>
      </div>
      ${onlyNewCard()}
      ${nameField()}`, '', o.friend))}`);
  const $ = sel => root.querySelector(sel);
  const form = $('form'), err = $('#new-err'), toggle = $('.friend .toggle'), secret = $('input[type=password]');
  const sync = () => {
    paintChoices();
    lengths();
    toggle.classList.toggle('on', o.friend);
    toggle.setAttribute('aria-checked', o.friend);
    $('#practice-setup').hidden = !o.friend;
    $('#secret-field').hidden = !o.friend;
    $('#only-new').hidden = o.friend;
    paintOnlyNew(root, o);
    $('#forms-help').innerHTML = t('new.formsHelp', { forms: o.lang === 'pl' ? '<em>żyrafie</em>, <em>żyrafy</em>' : '<em>giraffes</em>, <em>mice</em>' });
    paintCategory(o.cat, categories);
    err.hidden = true;
  };

  // The histogram is this language and category's real word lengths, so it can only be drawn once the
  // word data is here (~1.3 s for Polish). Until then the bars stay flat rather than showing a guess.
  let token = 0;
  async function lengths() {
    const mine = ++token;
    const m = await load(o.lang).catch(() => null);
    if (!m || mine !== token || !form.isConnected) return;
    const hist = form.querySelector('#hist'), readout = form.querySelector('#readout');
    if (!hist || !readout) return;
    const stats = lengthStats(m, o);
    const tallest = Math.max(...stats.bars.map(b => b.count), 1);
    hist.innerHTML = stats.bars.map(b =>
      `<span class="${b.on ? 'on' : ''}"><b style="height:${Math.round(b.count / tallest * 52) + (b.count ? 4 : 2)}px"></b><em>${b.len}${b.last ? '+' : ''}</em></span>`).join('');
    readout.innerHTML = stats.count
      ? `<span class="num">${stats.from === stats.to ? stats.from : `${stats.from}–${stats.to}`}</span><span class="help">${
        t('new.lenCount', { n: num(stats.count), words: plural(stats.count, 'n.words') })}</span>`
      : `<span class="num">0</span><span class="help">${t('new.lenEmpty')}</span>`;
    fitAll(root);
  }
  $('#hist').innerHTML = Array.from({ length: 10 }, () => '<span><b style="height:2px"></b><em>&nbsp;</em></span>').join('');
  const paintChoices = wireSetupChoices(root, o, ['diff', 'lang', 'band'], key => {
    if (key === 'lang') {                 // the interface follows, unless the player has chosen one
      settings.newGame = { lang: o.lang };
      saveSettings();
      pending = o;                         // this re-render is ours: keep what is already filled in
      if (switchLang(o.lang, refresh, false)) return;
      pending = null;                      // …no re-render happened after all
    }
    sync();
  });
  const categories = categoryOptions(false);
  const paintCategory = wireSetupPicker(root, 'category', value => { o.cat = value; sync(); });
  sync();
  toggle.addEventListener('click', () => { o.friend = !o.friend; sync(); if (o.friend) secret.focus(); });
  $('#only-new .toggle').addEventListener('click', () => { o.onlyNew = !o.onlyNew; sync(); });
  secret.addEventListener('input', () => { err.hidden = true; });

  form.addEventListener('submit', async e => {
    e.preventDefault();
    const m = await load(o.lang);
    if ($('form') !== form) return;
    const idx = o.friend ? resolve(m, secret.value)?.idx ?? -1 : o.onlyNew ? freshPick(m, secretPool(m, o), 'guess', o.lang) : pickSecret(m, o);
    if (idx < 0) {
      err.textContent = t(o.friend ? 'new.errUnknown' : idx === -2 ? 'new.errAllFound' : 'new.errNoWords');
      err.hidden = false;
      return;
    }
    settings.newGame = { lang: o.lang };   // the next game starts from NEW_GAME again - or from these, remembered
    remember('guess', { cat: o.cat, band: o.band, diff: o.diff, friend: o.friend, onlyNew: o.onlyNew });
    saveSettings();
    const game = newGame({ ...o, secret: m.words[idx], name: typedName() });
    replaceRoute('#/game/' + game.id);   // Back from the game goes to the picker, not to this form
  });
}

// ── Letters: new game ────────────────────────────────────────────────────────────────────────────
// Same footing rule as above: every game starts from these; the language and "Allow Polish letters" carry over.
const LT_NEW = { cat: 'all', len: 5, anyLen: false, tries: 6, unlimited: false, diff: 'normal', onlyNew: false };
let ltPending = null;

export function lettersNewScreen(root, _, refresh) {
  const o = ltPending ?? { ...LT_NEW, ...remembered('letters'), lang: settings.newGame.lang || settings.lang, marks: settings.polish?.letters ?? true };
  ltPending = null;
  const lengths = Array.from({ length: LEN_MAX - LEN_MIN + 1 }, (_, i) => LEN_MIN + i);
  const stepper = (id, less, more) => `<div class="stepper" id="${id}"><button type="button" data-step="-1" aria-label="${less}">−</button><output></output><button type="button" data-step="1" aria-label="${more}">+</button></div>`;
  root.innerHTML = modeSetup('letters', `
    ${modeSetupLevel('new.diff', o.diff, `<p class="help">${t('lt.diffHelp')}</p>`)}
    ${setupSection('word', 'new.wordLang', `
      ${modeSetupLanguage(o.lang)}
      <div class="field">
        <div class="tries" role="group" aria-label="${t('lt.len')}">
          ${stepper('len', t('lt.shorter'), t('lt.longer'))}
          <button type="button" class="chip" role="switch" id="any-len"><span class="num" aria-hidden="true">?</span>${t('lt.anyLen')}</button>
        </div>
        <div class="hist" role="group" aria-label="${t('lt.len')}" id="hist">${lengths.map(len =>
          `<button type="button" data-len="${len}" aria-label="${len}"><b style="height:3px"></b><em>${len}</em></button>`).join('')}</div>
        <div class="readout" id="readout"></div>
      </div>
      ${modeSetupCategory()}`)}
    ${setupSection('rules', 'tiles.rules', `
      <p class="help" id="practice-setup" hidden>${t('help.setupPractice')}</p>
      ${modeSetupDetails('lt.tries', UI_ICONS.rules, `
        <p class="help">${t('lt.triesHint')}</p>
        <div class="tries">
          ${stepper('tries', t('lt.fewer'), t('lt.more'))}
          <button type="button" class="chip" role="switch" id="unlimited"><span class="num" aria-hidden="true">∞</span>${t('lt.unlimited')}</button>
        </div>`, '<span class="state" id="tries-state"></span>')}
      ${modeSetupDetails('tiles.setup.moreRules', UI_ICONS.general, `
        <div class="card polish" id="polish">
          <div class="row">
            <div class="row-text"><strong>${t('lt.polish')}</strong><span class="marks">ą ć ę ł ń ó ś ź ż</span></div>
            <button type="button" class="toggle" role="switch" aria-label="${t('lt.polish')}"></button>
          </div>
          <p class="help"><span class="arrow">→</span> <span id="polish-help"></span></p>
        </div>
        <div class="row">
          <div class="row-text"><strong>${t('set.phoneKb')}</strong><span id="phone-kb-desc">${t('set.phoneKbDesc')}</span></div>
          <button type="button" id="phone-kb" class="toggle" role="switch" aria-label="${t('set.phoneKb')}" aria-describedby="phone-kb-desc"></button>
        </div>
        ${onlyNewCard()}
        ${nameField()}`)}`)}`);
  const $ = sel => root.querySelector(sel);
  const form = $('form'), err = $('#new-err'), start = $('[type=submit]'), toggle = $('#polish .toggle'), unlimited = $('#unlimited'), anyLen = $('#any-len');
  // Polish letters are a Polish-only choice; an English word never has them to begin with
  const marks = () => o.lang === 'pl' && o.marks;
  const choice = () => ({ cat: o.cat, diff: o.diff, marks: o.lang !== 'pl' || o.marks });

  const sync = () => {
    paintChoices();
    paintCategory(o.cat, categories);
    paintOnlyNew(root, o);
    const [shorter, longer] = $('#len').querySelectorAll('button');
    // "any" = the game picks: a random word of any length, so lengths come up as often as words of them do
    $('#len').classList.toggle('off', o.anyLen);
    $('#len output').innerHTML = o.anyLen ? `<span class="num">${LEN_MIN}–${LEN_MAX}</span><span class="help">${plural(LEN_MAX, 'lt.letters')}</span>`
      : `<span class="num">${o.len}</span><span class="help">${plural(o.len, 'lt.letters')}</span>`;
    shorter.disabled = o.anyLen || o.len <= LEN_MIN;
    longer.disabled = o.anyLen || o.len >= LEN_MAX;
    anyLen.classList.toggle('on', o.anyLen);
    anyLen.setAttribute('aria-checked', o.anyLen);
    $('#practice-setup').hidden = !o.unlimited;
    const [fewer, more] = $('#tries').querySelectorAll('button');
    $('#tries output').innerHTML = o.unlimited ? '<span class="num">∞</span><span class="help"></span>'
      : `<span class="num">${o.tries}</span><span class="help">${plural(o.tries, 'lt.triesUnit')}</span>`;
    $('#tries-state').textContent = o.unlimited ? t('lt.unlimited') : `${o.tries} ${plural(o.tries, 'lt.triesUnit')}`;
    fewer.disabled = !o.unlimited && o.tries <= 1;
    more.disabled = o.unlimited;
    unlimited.classList.toggle('on', o.unlimited);
    unlimited.setAttribute('aria-checked', o.unlimited);
    $('#polish').hidden = o.lang !== 'pl';
    toggle.classList.toggle('on', o.marks);
    toggle.setAttribute('aria-checked', o.marks);
    $('#polish-help').innerHTML = t(o.marks ? 'lt.polishOn' : 'lt.polishOff');
    counts();
    fitAll(root);
  };

  // The bars are how many words each length can hide with the other choices as they are, so they need
  // the word data (~9 MB for Polish). Until it is here they stay flat, and the readout empty.
  const ready = {};
  function counts() {
    const hist = form.querySelector('#hist'), readout = form.querySelector('#readout');
    if (!hist || !readout) return;
    const lang = o.lang, m = ready[lang];
    const bars = [...hist.children];
    if (!m) {
      bars.forEach(bar => { bar.className = o.anyLen || +bar.dataset.len === o.len ? 'on' : ''; });
      readout.innerHTML = '';
      loadWords(lang).then(data => { ready[lang] = data; if (form.isConnected && o.lang === lang) counts(); }).catch(() => {});
      return;
    }
    const n = new Map(lengths.map(len => [len, pool(m, { len, ...choice() }).length]));
    const tallest = Math.max(...n.values(), 1);
    bars.forEach(bar => {
      const len = +bar.dataset.len, c = n.get(len);
      bar.className = [(o.anyLen || len === o.len) && 'on', !c && 'none'].filter(Boolean).join(' ');
      bar.firstElementChild.style.height = (c ? Math.round(c / tallest * 52) + 4 : 3) + 'px';
    });
    const here = o.anyLen ? pool(m, choice()).length : n.get(o.len);
    readout.className = 'readout' + (here ? '' : ' none');
    readout.innerHTML = `<span class="num">${num(here)}</span><span class="help">${t(here ? 'lt.canHide' : 'lt.none')}</span>`;
    err.textContent = t('lt.errNoWords');
    err.hidden = !!here;
    start.disabled = !here;
  }

  const paintChoices = wireSetupChoices(root, o, ['diff', 'lang'], key => {
    if (key === 'lang') {                 // the interface follows, unless the player has chosen one
      settings.newGame = { lang: o.lang };
      saveSettings();
      ltPending = o;                       // this re-render is ours: keep what is already filled in
      if (switchLang(o.lang, refresh, false)) return;
      ltPending = null;                    // …no re-render happened after all
    }
    sync();
  });
  const categories = categoryOptions(true);
  const paintCategory = wireSetupPicker(root, 'category', value => { o.cat = value; sync(); });
  sync();
  $('#len').addEventListener('click', e => {
    const step = +e.target.closest('[data-step]')?.dataset.step;
    if (step) { o.len = Math.min(LEN_MAX, Math.max(LEN_MIN, o.len + step)); sync(); }
  });
  $('#hist').addEventListener('click', e => {
    const bar = e.target.closest('[data-len]');
    if (bar) { o.len = +bar.dataset.len; o.anyLen = false; sync(); }
  });
  $('#tries').addEventListener('click', e => {
    const step = +e.target.closest('[data-step]')?.dataset.step;
    if (!step) return;
    // ∞ is the step after the most tries (owner, 2026-09-25): + at 20 turns Unlimited on, − from it gives 20
    if (o.unlimited) { if (step < 0) { o.unlimited = false; o.tries = TRIES_MAX; } }
    else if (step > 0 && o.tries >= TRIES_MAX) o.unlimited = true;
    else o.tries = Math.min(TRIES_MAX, Math.max(1, o.tries + step));
    sync();
  });
  unlimited.addEventListener('click', () => { o.unlimited = !o.unlimited; sync(); });
  anyLen.addEventListener('click', () => { o.anyLen = !o.anyLen; sync(); });
  $('#only-new .toggle').addEventListener('click', () => { o.onlyNew = !o.onlyNew; sync(); });
  toggle.addEventListener('click', () => { o.marks = !o.marks; settings.polish = { ...settings.polish, letters: o.marks }; saveSettings(); sync(); });
  const phoneKb = $('#phone-kb');
  const paintPhoneKb = () => {
    phoneKb.classList.toggle('on', !!settings.phoneKb);
    phoneKb.setAttribute('aria-checked', !!settings.phoneKb);
  };
  paintPhoneKb();
  phoneKb.addEventListener('click', () => {
    settings.phoneKb = !settings.phoneKb;
    saveSettings();
    paintPhoneKb();
  });

  form.addEventListener('submit', async e => {
    e.preventDefault();
    const m = await loadWords(o.lang);
    if ($('form') !== form) return;
    const opts = { len: o.anyLen ? null : o.len, ...choice() };
    const idx = o.onlyNew ? freshPick(m, pool(m, opts), 'letters', o.lang) : pick(m, opts);
    if (idx < 0) { err.textContent = t(idx === -2 ? 'new.errAllFound' : 'lt.errNoWords'); err.hidden = false; return; }
    settings.newGame = { lang: o.lang };
    saveSettings();
    remember('letters', Object.fromEntries(Object.keys(LT_NEW).map(k => [k, o[k]])));
    saveSettings();
    const game = newGame({ name: typedName(), mode: 'letters', lang: o.lang, cat: o.cat, len: [...m.words[idx]].length, tries: o.unlimited ? 0 : o.tries,
      diff: o.diff, marks: marks(), secret: m.words[idx] });
    replaceRoute('#/game/' + game.id);   // Back from the game goes to the picker, not to this form
  });
}

// ── Connect: new game ────────────────────────────────────────────────────────────────────────────
const CN_NEW = { letters: 6, diff: 'normal', two: false };
let cnPending = null;

export function connectNewScreen(root, _, refresh) {
  const o = cnPending ?? { ...CN_NEW, ...remembered('connect'), lang: settings.newGame.lang || settings.lang, marks: settings.polish?.connect ?? true };
  cnPending = null;
  root.innerHTML = modeSetup('connect', `
    ${modeSetupLevel('cn.level', o.diff, `<p class="help" id="level-help"></p>`)}
    ${setupSection('board', 'tiles.setup.boardLang', `
      ${modeSetupLanguage(o.lang)}
      <span class="tl-setup-label" id="circle-count-label">${t('cn.count')}</span>
      <div class="stepper" id="letters" role="group" aria-labelledby="circle-count-label"><button type="button" data-step="-1" aria-label="${t('lt.fewer')}">−</button><output></output><button type="button" data-step="1" aria-label="${t('lt.more')}">+</button></div>
      <div class="readout" id="range"></div>`)}
    ${setupSection('rules', 'tiles.rules', modeSetupDetails('new.moreOptions', UI_ICONS.general, `
      <div class="card polish" id="two">
        <div class="row">
          <div class="row-text"><strong>${t('cn.two')}</strong></div>
          <button type="button" class="toggle" role="switch" aria-label="${t('cn.two')}"></button>
        </div>
        <p class="help"><span class="arrow">→</span> <span id="two-help"></span></p>
      </div>
      <div class="card polish" id="polish">
        <div class="row">
          <div class="row-text"><strong>${t('cn.polish')}</strong><span class="marks">ą ć ę ł ń ó ś ź ż</span></div>
          <button type="button" class="toggle" role="switch" aria-label="${t('cn.polish')}"></button>
        </div>
        <p class="help"><span class="arrow">→</span> <span id="polish-help"></span></p>
      </div>
      ${nameField()}`))}`);
  const $ = sel => root.querySelector(sel);
  const form = $('form'), err = $('#new-err'), toggle = $('#polish .toggle');
  const marks = () => o.lang === 'pl' && o.marks;
  const sync = () => {
    paintChoices();
    const [fewer, more] = $('#letters').querySelectorAll('button');
    $('#letters output').innerHTML = `<span class="num">${o.letters}</span><span class="help">${plural(o.letters, 'lt.letters')}</span>`;
    fewer.disabled = o.letters <= RING_MIN;
    more.disabled = o.letters >= RING_MAX;
    // how many words a circle of this size usually gives
    $('#range').innerHTML = `<span class="num">${RANGE[o.letters].join('–')}</span><span class="help">${t('cn.readout')}</span>`;
    $('#level-help').textContent = t('cn.lv.' + o.diff);
    $('#polish').hidden = o.lang !== 'pl';
    toggle.classList.toggle('on', o.marks);
    toggle.setAttribute('aria-checked', o.marks);
    $('#polish-help').textContent = t(o.marks ? 'cn.polishOn' : 'cn.polishOff');
    $('#two .toggle').classList.toggle('on', !!o.two);
    $('#two .toggle').setAttribute('aria-checked', !!o.two);
    $('#two-help').textContent = t(o.two ? 'cn.twoOn' : 'cn.twoOff');
    err.hidden = true;
    fitAll(root);
  };
  const paintChoices = wireSetupChoices(root, o, ['diff', 'lang'], key => {
    if (key === 'lang') {
      settings.newGame = { lang: o.lang };
      saveSettings();
      cnPending = o;
      if (switchLang(o.lang, refresh, false)) return;
      cnPending = null;
      loadWords(o.lang).catch(() => {});
    }
    sync();
  });
  sync();
  loadWords(o.lang).catch(() => {});      // the word data, ready by the time Start is pressed
  $('#letters').addEventListener('click', e => {
    const step = +e.target.closest('[data-step]')?.dataset.step;
    if (step) { o.letters = Math.min(RING_MAX, Math.max(RING_MIN, o.letters + step)); sync(); }
  });
  toggle.addEventListener('click', () => { o.marks = !o.marks; settings.polish = { ...settings.polish, connect: o.marks }; saveSettings(); sync(); });
  $('#two .toggle').addEventListener('click', () => { o.two = !o.two; sync(); });

  form.addEventListener('submit', async e => {
    e.preventDefault();
    const m = await loadWords(o.lang);
    if ($('form') !== form) return;
    const diff = o.diff;
    const puzzle = makePuzzle(m, { letters: o.letters, diff, marks: o.lang !== 'pl' || o.marks, two: !!o.two });
    if (!puzzle) { err.textContent = t('cn.errNone'); err.hidden = false; return; }
    settings.newGame = { lang: o.lang };
    saveSettings();
    remember('connect', Object.fromEntries(Object.keys(CN_NEW).map(k => [k, o[k]])));
    saveSettings();
    const game = newGame({ name: typedName(), mode: 'connect', lang: o.lang, letters: o.letters, diff, marks: marks(),
      ring: puzzle.ring, key: puzzle.key, board: puzzle.board, found: [], shown: [], bonus: [], hints: 0, two: !!o.two });
    replaceRoute('#/game/' + game.id);   // Back from the game goes to the list, not to this form
  });
}

// ── Tiles: New game, also the waiting room when hosting ──
const TL_NEW = () => ({ board: 'classic', players: [{ name: '', cpu: null }, { name: '', cpu: 'medium' }], random: true, rules: { ...STANDARD } });
const TL_TIMES = { move: [30, 60, 120, 180], game: [600, 1200, 1500, 1800] };   // seconds: per move, per game
const TL_RULES = [['dictionary', ['full', 'familiar']], ['premiums', ['once', 'always']], ['check', ['auto', 'challenge']], ['exchange', ['bag7', 'always']], ['bingo', [50, 0]],
  ['open', [false, true]]];
// Assists, a section of their own (owner, 2026-10-12: the settings behind the "this game leaves the records" warning were
// "hidden in the rules ... the user might not know where they are"): hints, undo, move ratings
const TL_ASSISTS = [['undo', [false, true]], ['veto', [false, true]], ['wordsVote', [false, true]], ['rating', [false, 'score', true]]];
const TL_RULE_KEYS = [...TL_RULES.map(([k]) => k), 'time'];
// hints: how many of each level a player may take (null = no limit, 0 = that level off)
const TL_HINT_MAX = [0, 1, 3, 5, 10, null];
const setupSvg = shape => `<svg class="app-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${shape}</svg>`;
const SETUP_ICON = {
  crown: setupSvg('<path d="m3 7 4.5 4L12 4l4.5 7L21 7l-2 11H5z" fill="currentColor" fill-opacity=".26"/><path d="M6 21h12"/>'),
  person: setupSvg('<circle cx="12" cy="7" r="4"/><path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1"/>'),
  computer: setupSvg('<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M12 16v4m-5 0h10"/>'),
  edit: setupSvg('<path d="m15 5 4 4M4 20l4.5-1 11-11a2.8 2.8 0 0 0-4-4l-11 11z"/>'),
  grip: setupSvg('<path d="M8 5h.01M16 5h.01M8 12h.01M16 12h.01M8 19h.01M16 19h.01" stroke-width="3"/>'),
  copy: setupSvg('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M14 4H6a2 2 0 0 0-2 2v8"/>'),
  share: setupSvg('<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 10.5 6.8-4m-6.8 7 6.8 4"/>'),
  qr: setupSvg('<path d="M3 3h6v6H3zm12 0h6v6h-6zM3 15h6v6H3zm12-3v3h-3v6m6-6h3v6h-6v-3h3z"/>'),
  scan: setupSvg('<path d="M9 3H3v6m12-6h6v6M3 15v6h6m12-6v6h-6M6 12h12"/>'),
};
const hostCrown = () => `<span class="tl-crown" role="img" aria-label="${t('net.hostLabel')}" title="${t('net.hostLabel')}">${SETUP_ICON.crown}</span>`;
const setupSection = (key, title, body) => `<section class="tl-setup-section tl-setup-${key}"><header><h2>${t(title)}</h2>
  ${key === 'players' ? '<span class="tl-setup-count"></span>' : ''}<span class="tl-setup-art" aria-hidden="true"></span></header>
  <div class="tl-setup-content">${body}</div></section>`;
const setupSeg = (key, label, values, active) => `<div class="seg tl-setup-seg" role="group" aria-label="${t(label)}">${values.map(([value, name]) =>
  `<button type="button" data-${key}="${value}" class="${on(value === active)}" aria-pressed="${value === active}">${name}</button>`).join('')}</div>`;
const setupIconButton = (act, label, icon) => `<button type="button" class="tl-setup-tool" data-room-act="${act}" aria-label="${t(label)}" title="${t(label)}">${icon}</button>`;

const boardMini = (b, px) => {
  const rows = BOARDS[b], n = rows.length, mid = (n - 1) / 2;
  let cells = '';
  rows.forEach((row, r) => [...row].forEach((k, c) => {
    const cls = r === mid && c === mid ? 'st' : LABEL[k];
    if (cls) cells += `<i class="${cls}" style="grid-row:${r + 1};grid-column:${c + 1}"></i>`;
  }));
  return `<span class="tl-mini" style="--n:${n};--m:${Math.max(1, Math.floor(px / n) - 1)}px" aria-hidden="true">${cells}</span>`;
};
const boardMeta = (b, lang) => {
  const n = sizeOf(b), tiles = fullBag(lang, b).length;
  return `${n} × ${n} ${DOT} ${tiles} ${plural(tiles, 'tiles.tilesN')}`;
};
const boardLabel = (b, lang) => `<span><strong>${t('tiles.board.' + b)}</strong><small class="meta">${boardMeta(b, lang)}</small></span>`;
const boardSummary = (b, lang) => boardMini(b, 47) + boardLabel(b, lang);
const roomLabel = code => 'Lexling ' + code;
const ROOM_ACTIVITY = {
  joined: 'net.playerJoined', rejoined: 'net.lobby.rejoined', left: 'net.lobby.left',
  disconnected: 'net.lobby.disconnected', removed: 'net.lobby.removed',
  away: 'net.lobby.backgrounded', active: 'net.lobby.back',
};
const ROOM_VISIBILITY_EVENTS = ['visibilitychange', 'pause', 'resume'];
function trackRoomVisibility() {
  let paused = false;
  return event => {
    if (event?.type === 'pause') paused = true;
    if (event?.type === 'resume') paused = false;
    return !paused && document.visibilityState === 'visible';
  };
}
function rememberTransport(kind) {
  if (kind === 'lan' || settings.netKind === kind) return;
  settings.netKind = kind;
  saveSettings();
}
const timeValue = ({ seconds }) => seconds < 60 ? t('tiles.sec', { n: seconds }) : t('tiles.min', { n: seconds / 60 });

function httpErrorHint(status) {
  return Number.isInteger(status) && status >= 300 && status <= 599 && status !== 400 && status !== 404
    ? ` (HTTP ${status})` : '';
}

export function tilesNewScreen(root, _, refresh, hostKind = null) {
  const kinds = netKinds({ legacy: hostKind === 'lan' });
  if (hostKind && !kinds.includes(hostKind)) return tilesOnlineScreen(root);
  const r = remembered('tiles');
  const o = { ...TL_NEW(), lang: settings.newGame.lang || settings.lang };
  if (r.board) {
    o.board = r.board;
    o.players = r.players.map(x => ({ ...x }));
    o.random = r.random === undefined ? !(r.first >= 0) : r.random;
    if (r.random === undefined && r.first > 0) o.players = o.players.slice(r.first).concat(o.players.slice(0, r.first));
    o.rules = { ...STANDARD, ...r.rules };
  }
  const firstHuman = o.players.find(player => !player.cpu);
  if (firstHuman) Object.assign(firstHuman, playerAppearance(settings));
  let kind = null, wire, lobby, link, code = '', qrPayload = '', ready = false, opening = null, beat = 0;
  let reactions = true;
  let handedOff = false, closed = false, starting = false, bigSuggested = o.players.length >= 4, pendingJoin = null;
  let joinPrompt, roomActivity;
  const inRoom = trackRoomVisibility();
  let dialog = null, drag = null;
  let maxPlayers = hostPlayerLimit(null);
  let approvalManual = o.approvalNeedManual ?? Number.isFinite(o.rules.approvalNeed);
  let vetoManual = o.vetoNeedManual ?? Number.isFinite(o.rules.vetoNeed);
  const canStart = () => !starting && !pendingJoin && (!kind || ready) && o.players.length >= 2 && o.players.length <= maxPlayers;
  const canRemove = player => !!player && !player.host && o.players.length > 2;
  root.innerHTML = `<div class="app tl-setup" data-screen="new" data-game="tiles">
  ${topbar({ left: backLink(hostKind ? '#/online' : LIST_OF.tiles), right: modeTag('tiles') })}
  <main class="main">
    ${screenTitle('tiles', 'new.title')}
    <form class="form" id="tiles-setup-form" novalidate>
      ${setupSection('players', 'tiles.new.players', `
        <div class="tl-room-pick"${kinds.length ? '' : ' hidden'}>${setupSeg('room-kind', 'net.step.kind',
          kinds.map(k => [k, t('net.kind.' + k)]), null)}</div>
        <div class="tl-room-info" hidden><span class="tl-room-kind"></span><p class="help tl-room-note" role="status"></p>
          <button type="button" class="btn btn-outline" data-room-act="retry" hidden>${t('tiles.bt.retry')}</button>
          <button type="button" class="btn btn-outline" data-room-act="visible" hidden>${t('net.visible')}</button>
          <button type="button" class="btn btn-outline" data-room-act="location" hidden>${t('tiles.bt.locationOpen')}</button></div>
        <div class="tl-order"></div>
        <div class="tl-players"></div><p class="tl-joined-note" role="status"></p>`)}
      ${setupSection('board', 'tiles.setup.boardLang', `
        ${setupPicker('board-size', t('tiles.new.board'))}
        <span class="tl-setup-label">${t('new.lang')}</span>
        ${setupSeg('lang', 'new.lang', ['pl', 'en'].map(l => [l, languageName(l)]), o.lang)}
        <details class="tl-setup-details" id="colours"><summary>${UI_ICONS.display}<span>${t('tiles.visual')}</span>${setupChevron}</summary>
          <div class="row"><div class="row-text"><strong>${t('tiles.tile')}</strong></div></div>
          <div id="tile-looks">${tileSeg()}</div>
          <p class="help"><span class="arrow">→</span> ${t('tiles.tileHelp')}</p>
          <div class="row"><div class="row-text"><strong id="bonus-marks-label">${t('tiles.bonusMarks')}</strong></div></div>
          <div id="bonus-marks">${bonusMarksSeg()}</div>
          ${boardMaterialPicker()}
          ${boardBonusPicker()}
          <div class="row"><div class="row-text"><strong>${t('tiles.cb')}</strong><span>${t('tiles.cbHelp')}</span></div>
            <button type="button" id="tiles-cb" class="toggle" role="switch" aria-label="${t('tiles.cb')}"></button></div>
          <div data-board-colours${settings.tilesBoardMaterial === 'plain' ? '' : ' hidden'}>
            <div class="row"><div class="row-text"><strong>${t('tiles.boardStyle')}</strong></div></div>
            <div id="board-style">${boardStyleSeg()}</div>
            <p class="help"><span class="arrow">→</span> ${t('tiles.boardStyleHelp')}</p>
          </div>
        </details>`)}
      ${setupSection('time', 'tiles.setup.time', '<div class="time-body"></div>')}
      ${setupSection('rules', 'tiles.rules', `
        <p class="help-warn" role="status" hidden><span></span> <button type="button" class="btn-link" data-assists>${t('help.change')}</button></p>
        <details class="tl-setup-details tl-rules">
          <summary><span>${t('tiles.setup.moreRules')}</span><span class="state"></span>${setupChevron}</summary>
          <div class="rules-body"></div>
          ${nameField()}
          ${howTo('tiles')}
        </details>
        <details class="tl-setup-details tl-assists">
          <summary>${UI_ICONS.assists}<span>${t('tiles.assists')}</span><span class="state"></span>${setupChevron}</summary>
          <p class="help">${t('tiles.assists.help')}</p>
          <div class="tl-hints" id="hints"></div>
          <div class="assists-body"></div>
        </details>`)}
    </form>
  </main>
  <div class="tl-setup-footer tl-start-footer setup-start-fade">
    <div class="tl-invite" hidden>
      <span class="tl-invite-code"><small>${t('net.web.code')}</small><strong>–</strong></span>
      ${setupIconButton('copy', 'net.copy', SETUP_ICON.copy)}
      ${setupIconButton('qr', 'net.qr', SETUP_ICON.qr)}
      ${setupIconButton('share', 'net.share', SETUP_ICON.share)}
    </div>
    <button class="btn btn-primary" type="submit" form="tiles-setup-form"><span data-start-label>${t('new.start')}</span> <span class="arrow">→</span></button>
    <p class="help tl-start-note" id="tl-start-note" role="status" hidden></p>
  </div>
</div>`;
  const $ = sel => root.querySelector(sel);
  const app = root.firstElementChild, form = $('form');
  const onlineNames = () => distinctSeatNames(o.players.map(x => x.name.trim()));
  const displayName = (x, p) => (kind ? onlineNames()[p] : seatName('', x.name)) || nameOf({ players: o.players }, p);
  const standard = () => TL_RULE_KEYS.every(k => o.rules[k] === STANDARD[k]);
  const alone = () => !kind && o.players.filter(x => !x.cpu).length === 1 && o.players.some(x => x.cpu);
  const canVeto = () => !!kind || o.players.filter(x => !x.cpu).length > 1;
  const helps = () => setupPractice({ mode: 'tiles', rules: { ...o.rules, undo: alone() && o.rules.undo,
    open: !kind && o.players.filter(x => !x.cpu).length > 1 && o.rules.open } }) ? [t('practice')] : [];

  function paintPlayers() {
    $('.tl-setup-count').textContent = `${o.players.length} / ${maxPlayers}`;
    $('.tl-order').innerHTML = setupSeg('order', 'tiles.setup.order', [['random', t('tiles.setup.random')], ['list', t('tiles.setup.list')]], o.random ? 'random' : 'list');
    $('.tl-players').innerHTML = o.players.map((x, p) => {
      const label = esc(displayName(x, p));
      const icon = playerIcon(o, p);
      const remove = x.host ? '<span class="tl-remove-slot" aria-hidden="true"></span>'
        : `<button type="button" class="tl-setup-tool tl-remove-slot" data-rm="${p}" aria-label="${esc(t('tiles.remove', { name: displayName(x, p) }))}"${canRemove(x) ? '' : ' disabled aria-describedby="tl-min-players"'}>${CLOSE_ICON}</button>`;
      return `<div class="tl-prow pc${p}" data-seat="${p}">
        <div class="top"><i class="tl-player-icon" aria-hidden="true">${icon}</i>
          <div class="tl-setup-who">
            <div class="tl-setup-name"><strong>${label}</strong>${x.host ? hostCrown() : ''}</div>
            ${x.cpu ? `<small>${t(levelKey(x.cpu))}</small>` : ''}
            ${x.address && x.device ? `<small>${esc(x.device)}</small>` : ''}
          </div>
          <div class="tl-setup-row-actions">
            ${x.address || x.away ? `<small class="tl-setup-joined${x.away ? ' away' : ''}">${t(x.away ? 'net.lobby.away' : 'net.joined')}</small>` : ''}
            <button type="button" class="tl-setup-tool tl-edit-player" data-edit-player="${p}" aria-haspopup="dialog" aria-label="${t('tiles.editPlayer')}" title="${t('tiles.editPlayer')}">${SETUP_ICON.edit}</button>
            ${!o.random ? `<button type="button" class="tl-setup-tool tl-grip" data-grip="${p}" aria-label="${esc(t('tiles.setup.reorder', { name: displayName(x, p) }))}" title="${esc(t('tiles.setup.reorderHelp'))}">${SETUP_ICON.grip}</button>` : ''}
            ${remove}
          </div>
        </div>
      </div>`;
    }).join('') + (o.players.length === 2 ? `<p class="help tl-player-min" id="tl-min-players">${t('tiles.setup.minPlayers')}</p>` : '')
      + (o.players.length < maxPlayers ? `<button type="button" class="btn btn-outline" data-add aria-haspopup="dialog"><i class="tl-setup-icon" aria-hidden="true">${TILE_SETUP_ICONS.addPlayer}</i>${t('tiles.addPlayer')}</button>` : '');
  }

  function showSetupDialog(title, body, options, className, trigger) {
    if (dialog) dialog.close();
    const opened = openDialog(title, body, { ...options, className });
    dialog = opened;
    opened.dlg.addEventListener('close', () => {
      if (dialog !== opened) return;
      dialog = null;
      const focus = typeof trigger === 'function' ? trigger() : trigger;
      if (focus && focus.isConnected) focus.focus();
    }, { once: true });
    return opened;
  }
  function showPlayerPicker(player) {
    const addTitle = t('tiles.addPlayer'), levelTitle = t('tiles.computerLevel'), personTitle = t('tiles.person');
    const types = `<div class="tl-player-types">
      <button type="button" data-player-type="person" autofocus>${SETUP_ICON.person}${t('tiles.person')}</button>
      <button type="button" data-player-type="computer">${SETUP_ICON.computer}${t('tiles.cpu')}</button>
    </div>`;
    const levels = () => `<div class="tl-level-list">${LEVEL_ORDER.map((level, i) => {
      const selected = player && level === player.cpu;
      const helpKey = 'tiles.lvHelp.' + level, help = t(helpKey);
      return `<button type="button" class="tl-level-option" data-level-colour="${level}"${player ? ` aria-pressed="${selected}"` : ''}${selected || (!player && i === 0) ? ' autofocus' : ''}>
        ${botLevelIcon(level)}<span><strong class="tl-level-name">${t(levelKey(level))}</strong>${help === helpKey ? '' : `<small>${help}</small>`}</span>
        ${selected ? '<span aria-hidden="true">✓</span>' : ''}
      </button>`;
    }).join('')}</div>`;
    const seat = player ? o.players.indexOf(player) : o.players.length;
    let appearance = playerAppearance(player ?? {});
    let iconPicker;
    const currentAppearance = () => player
      ? { iconShape: 'star', iconColor: seatPlayerColour(seat), ...appearance }
      : appearance;
    // The same preview row as Settings (owner, 2026-12-16): each half shows the choice, an unset half says "Wybierz".
    const iconRow = () => {
      const a = currentAppearance(), preview = { iconShape: a.iconShape ?? 'star', iconColor: a.iconColor ?? 'pearl' };
      const half = (field, caption) => `<button type="button" data-icon-field="${field}" aria-haspopup="dialog"
        aria-label="${esc(t(caption) + ': ' + playerIconChoiceName(field, a[field]))}">${a[field] === undefined
          ? '<span class="player-icon player-icon-unset" aria-hidden="true">?</span>' : humanIcon(preview, seat)}<span
          class="player-icon-caption">${a[field] === undefined ? t('player.choose') : t(caption)}</span></button>`;
      return `<div class="player-icon-picker" role="group" aria-label="${t('player.icon')}">${half('iconShape', 'player.shapeCaption')}${half('iconColor', 'player.colourCaption')}</div>`;
    };
    const human = () => {
      const prospective = player ? o.players : [...o.players, { cpu: null }];
      const placeholder = nameOf({ players: prospective.map(x => ({ cpu: x.cpu })) }, seat);
      return `<form class="tl-person-form">
        <label class="field"><span>${t('tiles.nameAria', { n: seat + 1 })}</span>
          <input class="input" name="name" maxlength="16" value="${esc(player?.name ?? '')}" placeholder="${esc(placeholder)}" autofocus></label>
        ${iconRow()}
        <button type="submit" class="btn btn-primary">${t('save')}</button>
      </form>`;
    };
    let added;
    const focusPlayer = x => $(`[data-edit-player="${o.players.indexOf(x)}"]`);
    const title = player ? (player.cpu ? levelTitle : personTitle) : addTitle;
    const markup = player ? (player.cpu ? levels() : human()) : types;
    const { dlg, close } = showSetupDialog(title, `<div class="tl-picker-body">${markup}</div>`,
      { onClose: () => { if (iconPicker?.dlg.open) iconPicker.close(); } },
      'tl-level-dialog', () => player ? focusPlayer(player) : $('[data-add]') || (added && focusPlayer(added)));
    dlg.setAttribute('aria-label', title);
    const heading = dlg.querySelector('.gs-head .eyebrow'), body = dlg.querySelector('.tl-picker-body');
    const showStep = (title, markup) => {
      heading.innerHTML = title === addTitle ? title
        : `<button type="button" class="tl-setup-tool" data-player-back aria-label="${t('back')}">${BACK_ICON}</button>${title}`;
      dlg.setAttribute('aria-label', title);
      body.innerHTML = markup;
      body.querySelector('[autofocus]').focus();
    };
    const confirm = changes => {
      if (player && o.players.includes(player)) Object.assign(player, changes);
      else if (!player && o.players.length < maxPlayers) {
        added = { name: '', cpu: null, ...changes };
        o.players.push(added);
      }
      sync();
      close();
      if (added) suggestBig();
    };
    body.addEventListener('submit', e => {
      e.preventDefault();
      if (!player) {
        const used = o.players.flatMap((other, index) => other.cpu ? [] : [
          { iconShape: 'star', iconColor: seatPlayerColour(index), ...playerAppearance(other) },
        ]);
        appearance.iconShape ??= PLAYER_SHAPES.find(shape => used.every(other => other.iconShape !== shape));
        appearance.iconColor ??= Object.keys(PLAYER_COLOURS).find(colour => used.every(other => other.iconColor !== colour));
      }
      confirm({ name: e.target.elements.name.value, ...appearance });
    });
    dlg.addEventListener('click', e => {
      const button = e.target.closest('button');
      if (!button) return;
      if (button.hasAttribute('data-player-back')) { appearance = {}; showStep(addTitle, types); return; }
      if (button.dataset.playerType === 'computer') { showStep(levelTitle, levels()); return; }
      if (button.dataset.playerType === 'person') { showStep(personTitle, human()); return; }
      const field = button.dataset.iconField;
      if (field) {
        iconPicker = openPlayerIconPicker(field, currentAppearance(), button, value => {
          appearance[field] = value;
          body.querySelector('.player-icon-picker').outerHTML = iconRow();
        }, seat);
        return;
      }
      const level = button.dataset.levelColour;
      if (level) confirm({ cpu: level });
    });
  }
  function confirmGuestRemoval(player) {
    const title = t('tiles.setup.removeGuest');
    const { dlg, close } = showSetupDialog(title,
      `<p class="help">${esc(t('tiles.setup.removeGuestHelp', { name: displayName(player, o.players.indexOf(player)) }))}</p>
        <div class="gs-acts"><button type="button" class="btn btn-ghost" data-cancel autofocus>${t('tiles.cancel')}</button>
          <button type="button" class="btn btn-ghost btn-danger" data-confirm-remove>${t('tiles.setup.removePlayer')}</button></div>`,
      { showClose: false }, 'tl-remove-dialog', () => $(`[data-rm="${o.players.indexOf(player)}"]`) || $('[data-add]'));
    dlg.setAttribute('aria-label', title);
    dlg.querySelector('[data-cancel]').addEventListener('click', close);
    dlg.querySelector('[data-confirm-remove]').addEventListener('click', () => {
      if (o.players.includes(player) && canRemove(player)) lobby.kick(player.address);
      close();
    });
  }
  function suggestBig() {
    if (bigSuggested || o.players.length < 4) return;
    bigSuggested = true;
    if (o.board === 'big') return;
    const { dlg, close } = showSetupDialog(boardLabel('big', o.lang), `<p>${t('tiles.setup.bigHelp')}</p>
      <div class="gs-acts"><button type="button" class="btn btn-primary" data-big autofocus>${t('tiles.setup.useBig')}</button></div>`,
    { icon: boardMini('big', 70) }, 'tl-big-dialog', null);
    dlg.querySelector('[data-big]').addEventListener('click', () => { o.board = 'big'; close(); sync(false); });
  }
  // Hints, a section of its own (owner, 2026-09-26): on or off, and how many of each level every player may take
  function paintHints() {
    const allowed = o.rules.hints !== false, max = o.rules.hintMax ?? {};
    $('#hints').innerHTML = `<div class="rule"><span class="eyebrow">${t('tiles.r.hints')}</span><div class="seg">${[false, true].map(v =>
      `<button type="button" data-hints="${v}" class="${on(o.rules.hints !== false === v)}">${t('tiles.r.hints.' + v)}</button>`).join('')}</div></div>${allowed ? `
      <div class="rule"><span class="eyebrow">${t('tiles.hints.max')}</span>${['small', 'big', 'master'].map(l => `<div class="hint-max"><span>${t('tiles.hint.' + l)}</span><div class="seg">${
        TL_HINT_MAX.map(v => `<button type="button" data-level="${l}" data-max="${v}" class="${on((max[l] ?? null) === v)}">${v === null ? '∞' : v}</button>`).join('')}</div></div>`).join('')}
        <p class="help"><span class="arrow">→</span> ${t('tiles.hints.maxHelp')}</p></div>
      <div class="rule"><span class="eyebrow">${t('tiles.hints.cost')}</span><div class="seg">${[null, 'low', 'high'].map(v =>
        `<button type="button" data-cost="${v}" class="${on((o.rules.hintCost ?? null) === v)}">${t('tiles.hints.cost.' + (v ?? 'none'))}</button>`).join('')}</div>
        <p class="help"><span class="arrow">→</span> ${t('tiles.hints.costHelp')}</p></div>` : ''}`;
  }
  const ruleRows = list => list.map(([k, vals]) => `<div class="rule"><span class="eyebrow">${t('tiles.r.' + k)}</span><div class="seg">${vals.map(v =>
    `<button type="button" data-rule="${k}" data-v="${v}" class="${on(String(o.rules[k]) === String(v))}">${t(`tiles.r.${k}.${v}`)}</button>`).join('')}</div>${
    ['dictionary', 'check', 'undo', 'open', 'rating', 'veto', 'wordsVote'].includes(k) ? `<p class="help">${t(`tiles.r.${k}Help`)}</p>` : ''}</div>`).join('');
  const voterMax = () => Math.max(1, o.players.filter(x => !x.cpu).length - 1);
  function paintAssists() {
    // Follow the player list until the host sets a count by hand (owner, 2026-11-14).
    o.rules.vetoNeed = Math.min(voterMax(), Math.max(1, vetoManual ? o.rules.vetoNeed : Math.ceil(voterMax() / 2)));
    o.vetoNeedManual = vetoManual;
    o.rules.approvalNeed = Math.min(voterMax(), Math.max(1, approvalManual ? o.rules.approvalNeed : Math.ceil(voterMax() / 2)));
    o.approvalNeedManual = approvalManual;
    if (!canVeto() || o.rules.check === 'challenge') o.rules.wordsVote = false;
    $('.assists-body').innerHTML = TL_ASSISTS.filter(([k]) => (k !== 'undo' || alone()) && (!['veto', 'wordsVote'].includes(k) || canVeto())).map(([k, vals]) => ruleRows([[k, vals]])
      + (k === 'veto' && o.rules.veto ? `<div class="rule"><span class="eyebrow">${t('tiles.r.vetoNeed')}</span><div class="seg"><button type="button" data-veto-step="-1" aria-label="${esc(t('tiles.r.vetoNeed'))} −" ${o.rules.vetoNeed <= 1 ? 'disabled' : ''}>−</button><output>${o.rules.vetoNeed}</output><button type="button" data-veto-step="1" aria-label="${esc(t('tiles.r.vetoNeed'))} +" ${o.rules.vetoNeed >= voterMax() ? 'disabled' : ''}>+</button></div></div>` : '') + (k === 'wordsVote' && o.rules.wordsVote ? `<div class="rule"><span class="eyebrow">${t('tiles.r.approvalNeed')}</span><div class="seg"><button type="button" data-approval-step="-1" aria-label="${esc(t('tiles.r.approvalNeed'))} −" ${o.rules.approvalNeed <= 1 ? 'disabled' : ''}>−</button><output>${o.rules.approvalNeed}</output><button type="button" data-approval-step="1" aria-label="${esc(t('tiles.r.approvalNeed'))} +" ${o.rules.approvalNeed >= voterMax() ? 'disabled' : ''}>+</button></div></div>` : '')).join('');
    const used = helps();
    $('.tl-assists').classList.toggle('used', used.length > 0);
    // the closed row says only on / off (owner, 2026-12-12); the help inside explains the rest
    $('.tl-assists .state').textContent = t(used.length ? 'tiles.assists.on' : 'tiles.assists.off');
    // Keep the practice warning with Assists and leave the Start button on its own (owner, 2026-11-26).
    $('.help-warn').hidden = !used.length;
    $('.help-warn span').textContent = used.length ? t('help.setupPractice') : '';
  }
  function paintRules() {
    const r = o.rules, per = r.time ? r.time.per : 'none';
    const friends = o.players.filter(x => !x.cpu).length > 1 && !kind;
    $('.rules-body').innerHTML = ruleRows(TL_RULES.filter(([k]) => k !== 'open' || friends))
      + (kind ? `<div class="row"><div class="row-text"><strong>${t('tiles.reactions')}</strong><span>${t('tiles.reaction.hostHelp')}</span></div>
        <button type="button" class="toggle ${on(reactions)}" role="switch" aria-label="${t('tiles.reactions')}"
          aria-checked="${reactions}" data-allow-reactions></button></div>` : '')
      + (standard() ? '' : `<div class="rule"><button type="button" class="btn btn-outline" data-reset-rules>${t('tiles.rules.restore')}</button></div>`);
    $('.time-body').innerHTML = setupSeg('time', 'tiles.r.time', ['none', 'move', 'game'].map(v => [v, t('tiles.r.time.' + v)]), per)
      + (per === 'none' ? '' : setupSeg('secs', 'tiles.r.time', TL_TIMES[per].map(seconds => [seconds, timeValue({ seconds })]), r.time.seconds)
      + `<p class="help">${t('tiles.r.timeHelp.' + per)}</p>`);
    $('.tl-rules .state').textContent = t(standard() ? 'tiles.rules.standard' : 'tiles.rules.own');
  }
  const snapshot = address => ({
    board: o.board, lang: o.lang, rules: o.rules, random: o.random, reactions, activity: roomActivity,
    host: o.players.findIndex(x => x.host),
    you: o.players.findIndex(x => x.address === address),
    players: o.players.map((x, p) => ({ name: displayName(x, p), cpu: x.cpu, device: x.device,
      joined: !!x.address, away: !!x.away, ...playerAppearance(x) })),
  });
  function paintStart() {
    const button = $('[type=submit]');
    button.disabled = !canStart();
    const reason = $('#tl-start-note');
    // owner 2026-12-01: explain why Start is disabled directly below it.
    const note = !pendingJoin && kind && o.players.length < 2 ? 'net.startMinPlayers' : '';
    reason.hidden = !note;
    reason.textContent = note ? t(note) : '';
    if (pendingJoin) button.setAttribute('aria-describedby', 'tl-join-prompt');
    else if (reason.hidden) button.removeAttribute('aria-describedby');
    else button.setAttribute('aria-describedby', reason.id);
  }
  const paintBoard = wireSetupPicker(root, 'board-size', value => { o.board = value; sync(false); });
  function sync(players = true, broadcast = true) {
    if (o.players.length > boardPlayerLimit(o.board)) o.board = 'big';
    if (players) paintPlayers();
    paintBoard(o.board, Object.keys(BOARDS).map(value => {
      const max = boardPlayerLimit(value), disabled = o.players.length > max;
      return { value, label: t('tiles.board.' + value), disabled, icon: boardMini(value, 42),
        detail: `<small>${boardMeta(value, o.lang)}</small><small>${t(`tiles.board.${value}.what`)}
          ${disabled ? `<span class="tl-board-limit"> · ${t('tiles.board.playerLimit', { n: max })}</span>` : ''}</small>` };
    }));
    root.querySelectorAll('[data-lang]').forEach(b => {
      const current = b.dataset.lang === o.lang;
      b.classList.toggle('on', current);
      b.setAttribute('aria-pressed', current);
    });
    paintHints();
    paintAssists();
    paintRules();
    paintStart();
    if (lobby && broadcast) lobby.update();
    fitAll(root);
  }

  function roomNote(key = '', vars, status) {
    $('.tl-room-note').textContent = key ? t(key, vars) + httpErrorHint(status) : '';
    $('[data-room-act=retry]').hidden = ready || !key || key === 'net.opening';
    $('[data-room-act=location]').hidden = !key.endsWith('.location');
  }
  function showCode() {
    $('.tl-invite-code strong').textContent = ready ? code : '–';
    for (const act of ['copy', 'share']) $(`[data-room-act=${act}]`).disabled = !ready;
    const qr = $('[data-room-act=qr]');
    qr.disabled = !qrPayload;
    qr.innerHTML = qrPayload ? joinQrSvg(qrPayload) : SETUP_ICON.qr;
    paintStart();
  }
  async function visible() {
    const result = await wire.beVisible(300).catch(() => ({}));
    if (!closed) $('[data-room-act=visible]').hidden = !!result.visible;
  }
  function openRoom() {
    if (opening || ready || closed) return;
    roomNote('net.opening');
    opening = (async () => {
      await link.listen();
      if (closed) return;
      const status = await netReady(kind).catch(() => 'retry');
      if (closed) return;
      if (status !== 'ok') { roomNote(readinessText(kind, status)); return; }
      const state = await wire.state().catch(() => ({}));
      if (closed) return;
      if (kind === 'lan' && state.on === false) { roomNote('net.noWifi'); return; }
      const hosted = await wire.host(kind === 'web' ? displayName(o.players[0], 0) : roomLabel(code), code);
      if (closed) return;
      code = hosted && hosted.code || code;
      qrPayload = joinPayload({ kind, ...hosted, code });
      ready = true;
      roomNote(kind === 'bt' ? 'tiles.bt.thisPhone' : '', { name: state.name || 'Lexling' });
      showCode();
      if (kind === 'bt' && !state.visible) visible();
      beat = setInterval(() => {
        lobby.tick();
        if (kind === 'bt') wire.state().then(state => {
          if (!closed && !handedOff) $('[data-room-act=visible]').hidden = state.visible !== false;
        }).catch(() => {});
      }, 5000);
    })().catch(error => {
      if (!closed) roomNote(error?.status === 429 ? 'net.web.busy' : 'net.cannotHost', {}, error?.status);
    }).then(() => { opening = null; });
  }
  const inviteText = () => t('net.shareText', { code, kind: t('net.kind.' + kind) });

  function closeJoinPrompt() {
    const prompt = joinPrompt;
    joinPrompt = null;
    prompt?.close(false);
  }
  function showJoinPrompt(player) {
    pendingJoin = player;
    paintStart();
    const message = player ? t('net.lobby.ask', { name: player.name || t('net.lobby.anonymous') }) : '';
    if (joinPrompt && joinPrompt.id === player?.id) {
      joinPrompt.dlg.querySelector('[data-join-prompt]').textContent = message;
      return;
    }
    closeJoinPrompt();
    if (!player || closed) return;
    const id = player.id;
    const prompt = { id };
    Object.assign(prompt, openDialog(t('net.lobby.request'), `
      <p id="tl-join-prompt" data-join-prompt>${esc(message)}</p>
      <div class="gs-acts tl-room-approval-actions">
        <button type="button" class="btn btn-primary" data-room-act="admit">${t('tiles.bt.letIn')}</button>
        <button type="button" class="btn btn-outline" data-room-act="decline">${t('tiles.bt.refuse')}</button>
      </div>`, {
      icon: UI_ICONS.online, className: 'tl-room-approval', showClose: false,
      onClose: () => {
        if (joinPrompt !== prompt) return;
        joinPrompt = null;
        Promise.resolve().then(() => { if (!closed && pendingJoin?.id === id) lobby.decline(id); });
      },
    }));
    joinPrompt = prompt;
    prompt.dlg.setAttribute('aria-label', t('net.lobby.request'));
    prompt.dlg.setAttribute('aria-describedby', 'tl-join-prompt');
    prompt.dlg.addEventListener('cancel', event => { event.preventDefault(); prompt.close(false); });
    for (const action of ['admit', 'decline']) {
      prompt.dlg.querySelector(`[data-room-act=${action}]`).addEventListener('click', () => {
        if (joinPrompt !== prompt) return;
        closeJoinPrompt();
        lobby[action](id);
      });
    }
  }
  function activity(action, name) {
    roomActivity = { action, name };
    $('.tl-joined-note').textContent = t(ROOM_ACTIVITY[action], { name });
  }
  function hostVisibility(event) {
    if (!kind || closed) return;
    const index = o.players.findIndex(x => x.host);
    const player = o.players[index], away = !inRoom(event);
    if (!!player.away === away) return;
    player.away = away;
    activity(away ? 'away' : 'active', displayName(player, index));
    sync();
  }
  function chooseRoom(selected) {
    if (kind) return;
    kind = selected;
    rememberTransport(kind);
    code = kind === 'web' ? '' : newCode();
    wire = net(kind);
    maxPlayers = hostPlayerLimit(kind);
    const previousHost = o.players[0];
    o.players = [{ host: true, cpu: null, name: (!previousHost.cpu && previousHost.name.trim()) || settings.myName || '',
      ...playerAppearance(settings) }];
    o.rules = { ...o.rules, hints: false, undo: false, open: false, rating: o.rules.rating === false ? false : 'score' };
    bigSuggested = false;
    $('.tl-room-pick').hidden = true;
    $('.tl-room-info').hidden = false;
    $('.tl-room-kind').textContent = t('net.kind.' + kind);
    $('.tl-invite').hidden = false;
    $('.tl-setup-footer').classList.replace('setup-start-fade', 'tl-host-footer');
    $('[data-start-label]').textContent = t('tiles.setup.start');
    lobby = createLobbyHost({
      code: () => kind === 'web' ? '' : code,
      snapshot, canJoin: () => o.players.length < maxPlayers, starting: () => starting,
      onAsk: kind === 'web' ? showJoinPrompt : undefined,
      onJoin: ({ address, device, name, iconShape, iconColor, bg }, { rejoined }) => {
        const player = { address, device, name, cpu: null, away: !!bg, ...playerAppearance({ iconShape, iconColor }) };
        if (kind === 'lan' && address === device) player.device = '';
        o.players.push(player);
        activity(rejoined ? 'rejoined' : 'joined', displayName(player, o.players.length - 1));
        sync(true, false);
        suggestBig();
      },
      onLeave: (peer, reason) => {
        const index = o.players.findIndex(player => player.address === peer.address);
        if (index < 0) return;
        activity(reason, displayName(o.players[index], index));
        o.players.splice(index, 1);
        sync(true, false);
      },
      onPresence: peer => {
        const index = o.players.findIndex(player => player.address === peer.address);
        if (index < 0) return;
        const player = o.players[index];
        player.away = peer.bg;
        activity(player.away ? 'away' : 'active', displayName(player, index));
        sync(true, false);
      },
      send: (id, text) => { wire.send(id, text).catch(() => {}); },
      drop: id => {
        const close = () => wire.close(id).catch(() => {});
        if (kind === 'web') close();
        else setTimeout(close, 300);
      },
    });
    link = lobbyLink(kind, lobby);
    ROOM_VISIBILITY_EVENTS.forEach(event => document.addEventListener(event, hostVisibility));
    hostVisibility();
    showCode();
    sync();
    openRoom();
  }

  function movePlayer(from, to) {
    if (o.random || to === from || to < 0 || to >= o.players.length) return;
    o.players.splice(to, 0, o.players.splice(from, 1)[0]);
    sync();
    $(`[data-grip="${to}"]`).focus();
  }
  const playersEl = $('.tl-players');
  playersEl.addEventListener('pointerdown', e => {
    const grip = e.target.closest('[data-grip]');
    if (!grip || e.button !== 0) return;
    drag = { from: +grip.dataset.grip, id: e.pointerId };
    grip.setPointerCapture(e.pointerId);
  });
  playersEl.addEventListener('pointerup', e => {
    if (!drag || drag.id !== e.pointerId) return;
    const target = document.elementFromPoint(e.clientX, e.clientY);
    const row = target && target.closest('[data-seat]');
    const from = drag.from;
    drag = null;
    if (row && playersEl.contains(row)) movePlayer(from, +row.dataset.seat);
  });
  playersEl.addEventListener('pointercancel', () => { drag = null; });
  playersEl.addEventListener('keydown', e => {
    const grip = e.target.closest('[data-grip]');
    if (!grip || !['ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    movePlayer(+grip.dataset.grip, +grip.dataset.grip + (e.key === 'ArrowUp' ? -1 : 1));
  });
  app.addEventListener('click', async e => {
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    const d = b.dataset;
    if (d.roomKind) chooseRoom(d.roomKind);
    else if (d.lang) {
      o.lang = d.lang;
      settings.newGame = { lang: o.lang };
      saveSettings();
      loadTileWords(o.lang, o.rules).catch(() => {});
      sync(false);
    } else if (d.order) {
      o.random = d.order === 'random';
      sync();
      $(`[data-order="${d.order}"]`).focus();
    } else if (d.editPlayer !== undefined) showPlayerPicker(o.players[+d.editPlayer]);
    else if (d.rm !== undefined) {
      const player = o.players[+d.rm];
      if (!canRemove(player)) return;
      if (player.address) confirmGuestRemoval(player);
      else { o.players.splice(+d.rm, 1); sync(); }
    } else if (d.add !== undefined && o.players.length < maxPlayers) {
      showPlayerPicker();
    } else if (d.roomAct === 'retry') openRoom();
    else if (d.roomAct === 'location') openLocation(kind);
    else if (d.roomAct === 'visible') visible();
    else if (d.roomAct === 'qr') showQrFullscreen(qrPayload, kind === 'web' ? inviteText() : '');
    else if (d.roomAct === 'copy' || d.roomAct === 'share') {
      const share = d.roomAct === 'share';
      const text = share ? inviteText() : code;
      try {
        if (share && await shareJoinInvite(qrPayload, text)) return;
        const copied = await copyInvite(text);
        if (!closed) $('.tl-room-note').textContent = t(copied ? 'net.copied' : 'net.copyFailed');
      } catch (error) {
        if (error.name !== 'AbortError' && !closed) $('.tl-room-note').textContent = t('net.copyFailed');
      }
    }
  });

  $('#tile-looks').addEventListener('click', e => { const b = e.target.closest('[data-tc]'); if (b) { settings.tilesTile = b.dataset.tc; saveSettings(); applyTileLook(); $('#tile-looks').innerHTML = tileSeg(); } });
  wireBoardBonus(root);
  $('#bonus-marks').addEventListener('click', e => { const b = e.target.closest('[data-bonus-marks]'); if (b) { settings.tilesBonusMarks = b.dataset.bonusMarks; saveSettings(); $('#bonus-marks').innerHTML = bonusMarksSeg(); } });
  $('#board-style').addEventListener('click', e => { const b = e.target.closest('[data-board-style]'); if (b) { settings.tilesBoardStyle = b.dataset.boardStyle; saveSettings(); $('#board-style').innerHTML = boardStyleSeg(); } });
  wireBoardMaterial(root);
  $('#tiles-cb').addEventListener('click', e => {
    settings.tilesCb = !settings.tilesCb;
    saveSettings();
    e.currentTarget.classList.toggle('on', settings.tilesCb);
    e.currentTarget.setAttribute('aria-checked', settings.tilesCb);
  });
  $('#tiles-cb').classList.toggle('on', !!settings.tilesCb);
  $('#tiles-cb').setAttribute('aria-checked', !!settings.tilesCb);
  $('[data-assists]').addEventListener('click', () => {
    $('.tl-assists').open = true;   // its own row under Własne zasady (owner, 2026-12-12)
    $('.tl-assists').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  $('#hints').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.hints) o.rules.hints = b.dataset.hints === 'true';
    else if (b.dataset.level) o.rules.hintMax = { ...(o.rules.hintMax ?? {}), [b.dataset.level]: b.dataset.max === 'null' ? null : +b.dataset.max };
    else if (b.dataset.cost) o.rules.hintCost = b.dataset.cost === 'null' ? null : b.dataset.cost;
    else return;
    sync(false);
  });
  const onRule = e => {
    const b = e.target.closest('button');
    if (!b) return;
    const v = b.dataset.v;
    if (b.dataset.allowReactions !== undefined && kind) {
      reactions = !reactions;
      b.classList.toggle('on', reactions);
      b.setAttribute('aria-checked', reactions);
      lobby.update();
      return;
    }
    if (b.dataset.approvalStep) { approvalManual = true; o.rules.approvalNeed += +b.dataset.approvalStep; }
    else if (b.dataset.vetoStep) { vetoManual = true; o.rules.vetoNeed += +b.dataset.vetoStep; }
    else if (b.dataset.rule) o.rules[b.dataset.rule] = b.dataset.rule === 'bingo' ? +v : v === 'true' ? true : v === 'false' ? false : v;
    else if (b.dataset.time) o.rules.time = b.dataset.time === 'none' ? null : { per: b.dataset.time, seconds: b.dataset.time === 'move' ? 60 : 1500 };
    else if (b.dataset.secs) o.rules.time = { ...o.rules.time, seconds: +b.dataset.secs };
    else if (b.dataset.resetRules !== undefined) TL_RULE_KEYS.forEach(k => { o.rules[k] = STANDARD[k]; });
    else return;
    sync(false);
  };
  for (const field of ['.rules-body', '.assists-body', '.time-body']) $(field).addEventListener('click', onRule);

  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (!canStart()) return;
    starting = true;
    paintStart();
    const lang = o.lang, dictionary = o.rules.dictionary;
    const dict = await loadTileWords(lang, o.rules).catch(() => null);
    starting = false;
    if (closed || !form.isConnected) return;
    paintStart();
    if (!dict || lang !== o.lang || dictionary !== o.rules.dictionary || !canStart()) return;
    starting = true;
    paintStart();
    const order = seatOrder(o.players, o.random);
    const names = kind ? onlineNames() : o.players.map(x => x.name.trim());
    const players = order.map(x => ({ name: names[o.players.indexOf(x)], cpu: x.cpu, ...playerAppearance(x) }));
    settings.newGame = { lang };
    if (!kind) remember('tiles', { board: o.board, players: o.players.map(({ name, cpu }) => ({ name, cpu })), random: o.random, rules: o.rules });
    saveSettings();
    const friends = players.filter(x => !x.cpu).length > 1;
    const state = tilesGame({ lang, board: o.board, players, first: 0, words: dict.tag,
      rules: { ...o.rules, undo: alone() && o.rules.undo, open: !kind && friends && o.rules.open,
        wordsVote: friends && o.rules.check !== 'challenge' && o.rules.wordsVote === true, veto: friends && o.rules.veto === true } });
    const room = kind ? {
      kind, role: 'host', started: true, room: code, reactions, me: order.findIndex(x => x.host),
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
      local: order.map((x, i) => !x.address && !x.host ? i : -1).filter(i => i >= 0),
      seats: order.map(x => x.address ? { address: x.address, device: x.device } : null),
    } : null;
    // Freeze the assignments while the game screen loads its dictionaries.
    const game = newGame({ name: typedName(), mode: 'tiles', lang, state, firstSet: !o.random, order: [], turnMs: 0,
      ...(room ? { link: room } : {}) });
    if (room) {
      handedOff = true;
      link.handOff(game.id);
    }
    replaceRoute('#/game/' + game.id);
  });

  sync();
  if (hostKind) chooseRoom(hostKind);
  loadTileWords(o.lang, o.rules).catch(() => {});
  return () => {
    closed = true;
    closeJoinPrompt();
    ROOM_VISIBILITY_EVENTS.forEach(event => document.removeEventListener(event, hostVisibility));
    if (dialog) dialog.close();
    dialog = null;
    clearInterval(beat);
    if (link && !handedOff) {
      lobby.end();
      link.stop();
      Promise.resolve(opening).then(() => wire.close()).catch(() => {});
      if (kind === 'bt' || kind === 'near') remindBt();
    }
  };
}

// ── Tiles: Play online (owner, 2026-09-27: "a button that says just play online ... first the type of connection ...
// then join or host") ── the connection (Bluetooth, or the local network - Wi-Fi), then: host a game (New game, online)
// or join one. The connection chosen is remembered for next time.
// Owner, 2026-12-01: one row of connection choices and their shared help, then actions and device info.
// which phones can play (owner, 2026-09-27, after a Pixel would not connect over Bluetooth: "add an alert that only some
// devices support it")
const devicesInfo = kinds => `<div class="card tl-hostinfo"><span class="eyebrow">${t('net.devices.title')}</span><ul>${
  ['android', 'version', 'near', 'bt'].filter(k => !['near', 'bt'].includes(k) || kinds.includes(k)).map(k =>
    `<li>${t(k === 'android' && kinds.includes('web') ? 'net.devices.androidWeb' : 'net.devices.' + k, { min: MIN_VERSION, v: VERSION })}</li>`).join('')}</ul></div>`;
export function tilesOnlineScreen(root, showUnavailable = false) {
  const kinds = netKinds();
  if (!kinds.length) {
    root.innerHTML = `<div class="app">${topbar({ left: backLink(LIST_OF.tiles) })}<main class="main"><p role="status">${t(showUnavailable === true ? 'net.qr.unavailable' : 'net.unavailable')}</p></main></div>`;
    return;
  }
  let kind = kinds.includes(settings.netKind) ? settings.netKind : kinds[0];
  root.innerHTML = `<div class="app tl-online" data-screen="new" data-game="tiles">
  ${topbar({ left: backLink(LIST_OF.tiles), right: modeTag('tiles') })}
  <main class="main">
    ${screenTitle('online', 'net.online')}
    ${showUnavailable === true ? `<p class="help" role="status">${t('net.qr.unavailable')}</p>` : ''}
    <div class="field">
      <div class="seg tl-kinds" role="group" aria-label="${t('net.step.kind')}">${kinds.map(k =>
        `<button type="button" data-kind-net="${k}">${t(k === 'lan' ? 'net.kindShort.lan' : 'net.kind.' + k)}</button>`).join('')}</div>
      <div class="card help tl-kind-help" role="status">
        <p data-kind-help></p>
        <p id="kind-no" hidden>${t('net.kindNo.near')}</p>
      </div>
    </div>
    <div class="tl-roles">
      <a class="btn btn-primary btn-lg" data-role="host">${UI_ICONS.online}<span>${t('net.host')}</span></a>
      <a class="btn btn-outline btn-lg" data-role="join">${UI_ICONS.enter}<span>${t('net.join')}</span></a>
    </div>
    ${devicesInfo(kinds)}
  </main>
</div>`;
  const screen = root.firstElementChild;
  const chips = [...screen.querySelectorAll('[data-kind-net]')];
  const help = screen.querySelector('[data-kind-help]');
  const actions = screen.querySelector('.tl-roles');
  const paint = () => {
    chips.forEach(chip => {
      const selected = chip.dataset.kindNet === kind;
      chip.classList.toggle('on', selected);
      chip.setAttribute('aria-pressed', selected);
    });
    help.textContent = kind ? t('net.kindHelp.' + kind) : '';
    actions.hidden = !kind;
    if (kind) actions.querySelectorAll('a').forEach(a => { a.href = '#/' + a.dataset.role + '/' + kind; });
  };
  chips.forEach(chip => chip.addEventListener('click', () => {
    kind = chip.dataset.kindNet;
    rememberTransport(kind);
    paint();
  }));
  paint();
  fitAll(root);
  // Nearby needs Google Play services: without it, greyed out, and said why
  if (kinds.includes('near')) nearbyHere().then(ok => {
    if (ok || !screen.isConnected) return;
    screen.querySelector('[data-kind-net=near]').disabled = true;
    screen.querySelector('#kind-no').hidden = false;
    if (kind === 'near') { kind = kinds.find(k => k !== 'near'); paint(); }
  });
}

// ── Tiles: Join a room, then follow the host's setup until the game starts ──
export function tilesJoinScreen(root, chosen, invite) {
  const requested = invite?.kind || chosen;
  const kinds = netKinds({ legacy: requested === 'lan' });
  const unavailable = KINDS.includes(requested) && !kinds.includes(requested);
  if (!kinds.length || unavailable) return tilesOnlineScreen(root, unavailable);
  const kind = kinds.includes(requested) ? requested : kinds.includes(settings.netKind) ? settings.netKind : kinds[0];
  if (requested === kind) rememberTransport(kind);
  const wire = net(kind), found = new Map(), handles = [];
  const pending = invite && invite.kind === kind ? invite : {};
  const suppliedCode = typeof invite === 'string' ? invite : pending.code;
  let gone = false, joined = false, busy = false, searching = false, available = false;
  const inviteCode = pending.code || (kind === 'web' ? pending.address : '') || '';
  const initialCode = suppliedCode && isJoinCode(kind, suppliedCode) ? suppliedCode : inviteCode;
  let wanted = '', qrName, qrNote = '', stopScanner;
  let party, conn, closeConn, room, address, gameCode, welcome;
  const inRoom = trackRoomVisibility();
  let beat, retry, handshake, searchTimer, readinessTimer;
  root.innerHTML = `<div class="app tl-setup tl-join-page" data-screen="new" data-game="tiles">
    ${topbar({ left: backLink('#/online'), right: modeTag('tiles') })}
    <main class="main">
      <div class="tl-join-entry">
        ${screenTitle('join', 'net.join')}
        ${settings.myName ? `<p>${t('net.joinAs', { name: `<strong>${esc(settings.myName)}</strong>` })} <a class="btn-link" href="#/settings">${t('net.joinAsChange')}</a></p>` : `<div class="field"><label class="eyebrow" for="my-name">${t('set.myName')}</label>${myNameInput()}</div>`}
        ${playerIconPicker()}
        <form class="tl-join-form" id="join-form">
          <label for="join-code" class="tl-setup-label">${t('net.web.code')}</label>
          <div class="tl-coderow"><input class="input" id="join-code" maxlength="9" value="${esc(initialCode || (kind === 'web' && isJoinCode(kind, settings.webCode) ? settings.webCode : ''))}" autocomplete="off" ${kind === 'web' ? 'inputmode="numeric"' : 'autocapitalize="characters"'} spellcheck="false" placeholder="${kind === 'web' ? '012345' : 'KQ7M2P'}">
            <button class="btn btn-primary" type="submit">${t('net.web.join')} <span class="arrow">→</span></button></div>
          <button type="button" class="btn btn-outline" data-scan>${SETUP_ICON.scan}${t('net.scan')}</button>
        </form>
        <p class="tl-join-note help" role="status">${t('net.joinHelp.' + kind)}</p>
        <button type="button" class="btn btn-outline" data-location hidden>${t('tiles.bt.locationOpen')}</button>
        <div class="tl-devices"></div>
      </div>
      <div class="tl-guest-room" hidden></div>
    </main>
    <div class="tl-setup-footer tl-guest-footer" hidden>
      <p class="tl-guest-status" role="status"></p><a class="btn btn-outline" href="#/online">${UI_ICONS.saveExit}<span>${t('net.leaveRoom')}</span></a>
    </div>
  </div>`;
  const $ = sel => root.querySelector(sel);
  const app = root.firstElementChild;
  const note = (key, vars, dots, status) => {
    $('.tl-join-note').innerHTML = (dots ? '<span class="tl-dots" aria-hidden="true"><i></i><i></i><i></i></span> ' : '') + t(key, vars)
      + httpErrorHint(status);
    $('[data-location]').hidden = !key.endsWith('.location');
  };
  const roomStatus = (key, vars) => { $('.tl-guest-status').textContent = t(key, vars); };
  wireMyName(root);
  wirePlayerIconPicker(root);
  function paint() {
    $('#join-form [type=submit]').disabled = busy || !available;
    $('[data-scan]').disabled = busy;
    $('.tl-devices').innerHTML = [...found].sort(([, a], [, b]) => (b.rssi ?? -999) - (a.rssi ?? -999)).map(([address, { name }]) =>
      `<button type="button" class="tl-device" data-address="${esc(address)}"${busy ? ' disabled' : ''}><strong>${esc(name || address)}</strong>${name && kind === 'bt' ? `<span class="help">${esc(address)}</span>` : ''}</button>`).join('');
  }
  async function on(event, fn) {
    const handle = await wire.on(event, fn);
    if (gone) handle.remove();
    else handles.push(handle);
  }
  async function start() {
    paint();
    const ready = await netReady(kind, true).catch(() => 'unsupported');
    if (gone) return;
    if (ready !== 'ok') {
      note(readinessText(kind, ready));
      readinessTimer = setInterval(async () => {
        const st = await wire.state().catch(() => ({}));
        if (gone || !st.on || !st.allowed || st.locationOff) return;
        clearInterval(readinessTimer);
        start();
      }, 3000);
      return;
    }
    await on('message', ({ id, text }) => { if (!gone && id === conn) party.message(text); });
    await on('disconnected', ({ id }) => { if (!gone && id === conn) lost(); });
    if (kind !== 'web') {
      await on('found', d => {
        if (gone || (kind === 'bt' && ![0x100, 0x200, 0x1f00, 0, -1].includes(d.major ?? -1))) return;
        const was = found.get(d.address), name = d.name || (was && was.name) || '';
        found.set(d.address, { name, rssi: d.rssi ?? (was && was.rssi), seen: Date.now() });
        if (!busy && !qrName && wanted && advertisedCode(name) === wanted) return join(d.address, wanted);
        paint();
      });
      await on('searchDone', () => {
        searching = false;
        if (gone || busy) return;
        for (const [a, d] of found) if (Date.now() - d.seen > 45000) found.delete(a);
        paint();
        if (qrName) {
          const matches = [...found].filter(([, d]) => d.name === qrName);
          qrName = '';
          if (matches.length === 1) return join(matches[0][0], wanted || advertisedCode(matches[0][1].name));
          qrNote = matches.length ? 'net.qr.btMultiple' : 'net.qr.btNotFound';
        }
        if (qrNote) note(qrNote);
        else if (wanted && kind === 'bt' && !found.size) note('net.none.bt', {}, true);
        else if (wanted && kind === 'bt') note('net.pickBluetooth', { code: wanted });
        else if (wanted) note('net.codeNotFound', { code: wanted });
        else note(found.size ? 'net.pick.' + kind : 'net.none.' + kind, {}, !found.size);
        searchTimer = setTimeout(search, 1000);
      });
      if (kind === 'bt') await on('pairing', () => { if (busy && !conn && !gone) note('tiles.bt.pairing', {}, true); });
    }
    if (gone) return;
    available = true;
    paint();
    // Let invitees choose their icon before the first hello, including when a QR supplied the address.
    if (pending.address || pending.name || initialCode) note('net.confirmJoin');
    else if (kind === 'web') note('net.web.enterCode');
    else search();
  }
  async function search() {
    if (busy || gone || searching || kind === 'web') return;
    searching = true;
    if (kind === 'lan' && !(await wire.state().catch(() => ({}))).on) {
      searching = false;
      if (!gone && !busy) { note('net.noWifi'); searchTimer = setTimeout(search, 3000); }
      return;
    }
    if (gone || busy) { searching = false; return; }
    if (!qrNote && (!wanted || qrName) && !found.size) note('net.searching.' + kind, {}, true);
    try { await wire.search(); } catch (e) {
      searching = false;
      if (gone || busy) return;
      const reason = String(e?.message ?? e);
      note(kind !== 'lan' && /permission/.test(reason) ? readinessText(kind, 'denied') : /location/.test(reason) ? 'tiles.bt.location' : 'tiles.bt.searchFailed');
      searchTimer = setTimeout(search, 3000);
    }
  }
  function closeConnection() {
    clearTimeout(handshake);
    clearInterval(beat);
    const close = closeConn;
    conn = null;
    closeConn = null;
    if (party) party.disconnected();
    party = null;
    if (close) return close().catch(() => {});
  }
  function fail(key, vars, status) {
    closeConnection();
    room = null;
    welcome = null;
    $('.tl-join-entry').hidden = false;
    $('.tl-guest-room').hidden = $('.tl-guest-footer').hidden = true;
    wanted = '';
    busy = false;
    paint();
    note(key, { name: esc((found.get(address) || {}).name || address), ...vars }, false, status);
    searchTimer = setTimeout(search, 2500);
  }
  function lost() {
    if (gone) return;
    closeConnection();
    if (welcome) return; // the play screen will reconnect after loading the game
    if (!room) return fail('tiles.bt.joinFailed');
    roomStatus('net.hostDisconnected');
    clearTimeout(retry);
    retry = setTimeout(() => join(address, gameCode), 3000);
  }

  function showRoom(m) {
    if (!Object.prototype.hasOwnProperty.call(BOARDS, m.board) || !['pl', 'en'].includes(m.lang) ||
      !m.rules || !Array.isArray(m.players) || m.players.some(p => !p || typeof p.name !== 'string')) return;
    clearTimeout(handshake);
    room = m;
    $('.tl-join-entry').hidden = true;
    const view = $('.tl-guest-room');
    const expanded = view.querySelector('details');
    const rows = m.players.map((p, i) => `<div class="tl-prow pc${i}"><div class="top">
      <i class="tl-player-icon" aria-hidden="true">${playerIcon(m, i)}</i>
      <div class="tl-setup-who"><div class="tl-setup-name"><strong>${esc(p.name)}</strong>${i === m.host ? hostCrown() : ''}</div>
        <small>${i === m.you ? t('net.thisDevice') : p.cpu ? esc(t(levelKey(p.cpu))) : esc(p.device || '')}</small></div>
      ${p.joined || p.away ? `<small class="tl-setup-joined${p.away ? ' away' : ''}">${t(p.away ? 'net.lobby.away' : 'net.joined')}</small>` : ''}</div></div>`).join('');
    const clock = m.rules.time;
    const value = (label, text) => `<div class="tl-room-value"><span>${t(label)}</span><strong>${esc(text)}</strong></div>`;
    const ruleSummary = [...TL_RULES, ...TL_ASSISTS, ['hints']].filter(([key]) => !['open', 'undo'].includes(key))
      .map(([key]) => value('tiles.r.' + key, t(`tiles.r.${key}.${m.rules[key]}`))).join('')
      + value('tiles.reactions', t(m.reactions !== false ? 'tiles.assists.on' : 'tiles.assists.off'));
    const latestActivity = m.activity && Object.hasOwn(ROOM_ACTIVITY, m.activity.action) && typeof m.activity.name === 'string'
      ? t(ROOM_ACTIVITY[m.activity.action], { name: m.activity.name }) : '';
    view.innerHTML = screenTitle('tiles', 'new.title')
      + setupSection('players', 'tiles.new.players', `<div class="tl-players">${rows}</div>
        <p class="tl-joined-note" role="status">${esc(latestActivity)}</p>`)
      + setupSection('board', 'tiles.setup.boardLang', `<div class="tl-bcard tl-board-summary">${boardSummary(m.board, m.lang)}</div>${value('new.lang', languageName(m.lang))}`)
      + setupSection('time', 'tiles.setup.time', value('tiles.r.time', t('tiles.r.time.' + (clock ? clock.per : 'none')) + (clock ? ' · ' + timeValue(clock) : '')))
      + setupSection('rules', 'tiles.rules', `<details class="tl-setup-details"${expanded && expanded.open ? ' open' : ''}><summary><span>${t('tiles.setup.moreRules')}</span>${setupChevron}</summary>${ruleSummary}</details>`);
    view.querySelector('.tl-setup-count').textContent = m.players.length;
    view.hidden = $('.tl-guest-footer').hidden = false;
    roomStatus('net.waitForStart');
    fitAll(root);
  }

  async function began(m) {
    if (welcome) return;
    welcome = m;
    clearTimeout(handshake);
    const dict = await loadTileWords(m.setup.lang, m.setup.rules).catch(() => null);
    if (gone || welcome !== m) return;
    if (!dict || dict.tag !== m.setup.words) return fail('tiles.bt.words');
    const saved = getSave(m.id);
    const roomCode = kind === 'web' ? address : m.room || gameCode;
    // A host's game id must never replace one of this phone's own games, only its own guest copy.
    if (saved && (saved.link?.role !== 'guest' || saved.link.me !== m.seat)) return fail('net.ended.saveConflictHelp');
    if (saved?.link?.role === 'guest') {
      Object.assign(saved.link, { kind, conn, room: roomCode || saved.link.room, hostAddress: address, reactions: m.reactions !== false });
      putSave(saved);
    } else {
      const state = m.log.reduce((st, x) => tilesApply(st, x, w => has(dict, w)), tilesGame(m.setup));
      newGame({ id: m.id, mode: 'tiles', lang: m.setup.lang, title: m.title, state, firstSet: true, order: [], turnMs: 0,
        link: { kind, role: 'guest', started: m.started === true, me: m.seat, id: m.id, conn, hostAddress: address,
          hostSeat: m.host, room: roomCode, key: m.seatKey, fresh: true, reactions: m.reactions !== false } });
    }
    joined = gone = true;
    replaceRoute('#/game/' + m.id);
  }

  async function join(target, code = '') {
    if (stopScanner) stopScanner();
    qrName = qrNote = '';
    clearTimeout(searchTimer);
    busy = true;
    address = target;
    gameCode = code;
    rememberTransport(kind);
    $('.tl-guest-footer').hidden = false;
    paint();
    let name = esc((found.get(target) || {}).name || target);
    if (room) roomStatus('net.hostDisconnected');
    else note('tiles.bt.joining', { name }, true);
    await wire.stopSearch().catch(() => {});
    searching = false;
    if (gone) return;
    let connection;
    try { connection = await wire.join(target, true); } catch (e) {
      if (gone) return;
      const reason = String(e?.message ?? e);
      if (room) return kind === 'web' && /no game/.test(reason) ? fail('net.roomClosed') : lost();
      if (kind !== 'web') return fail(kind !== 'lan' && /permission/.test(reason) ? readinessText(kind, 'denied') : 'net.localJoinFailed');
      fail(/no game/.test(reason) ? 'net.web.noGame' : /bad code/.test(reason) ? 'net.web.badCode'
        : /busy/.test(reason) ? 'net.web.busy' : 'net.web.joinFailed', {}, e?.status);
      return;
    }
    const close = connection.close || (() => wire.close(connection.id));
    if (gone) { close().catch(() => {}); return; }
    conn = connection.id;
    closeConn = close;
    if (connection.name) name = esc(connection.name);
    if (kind === 'web') { settings.webCode = target; saveSettings(); }
    const current = conn;
    party = createGuest({ name: settings.myName || '', ...playerAppearance(settings), code, send: text => { wire.send(current, text).catch(() => {}); }, on: {
      lobby: showRoom, welcome: began, end: () => fail('net.roomClosed'), refused: () => fail('tiles.bt.refused'),
      full: () => fail('net.full'), started: () => fail('net.alreadyStarted'), version: m => {
        const update = versionUpdate(m);
        fail(update?.key ?? 'tiles.bt.version', update?.vars);
      }, badCode: () => fail('net.wrongCode'),
    } });
    if (!room) note('tiles.bt.letInWait', { name }, true);
    handshake = setTimeout(() => room ? lost() : fail('tiles.bt.noGame'), room ? 15000 : 120000);
    beat = setInterval(() => { if (room && !welcome && party && party.tick()) lost(); }, 3000);
    party.connected();
    party.app(inRoom());
  }
  function enterCode(code) {
    qrName = qrNote = '';
    wanted = code;
    if (kind === 'web') return join(code);
    const match = [...found].find(([, device]) => advertisedCode(device.name) === code);
    if (match) return join(match[0], wanted);
    note(kind === 'bt' ? 'net.pickBluetooth' : 'net.findCode', { code }, kind !== 'bt');
    search();
  }
  app.addEventListener('click', e => {
    if (e.target.closest('[data-scan]')) {
      if (!busy) stopScanner = scanJoinQr(kind);
      return;
    }
    if (e.target.closest('[data-location]')) return openLocation(kind);
    const d = e.target.closest('[data-address]');
    if (d && !busy && available) {
      const typed = cleanCode($('#join-code').value);
      const code = isCode(typed) ? typed : advertisedCode(found.get(d.dataset.address).name);
      join(d.dataset.address, code);
    }
  });
  $('#join-form').addEventListener('submit', e => {
    e.preventDefault();
    if (busy || !available) return;
    const code = cleanCode($('#join-code').value);
    // owner 2026-12-01: Dołącz with the scanned code should retry the same host.
    if (code === inviteCode) {
      if (pending.address) return join(pending.address, kind === 'web' ? '' : code);
      if (pending.name) {
        qrName = pending.name;
        qrNote = '';
        wanted = code;
        note('net.searching.bt', {}, true);
        return search();
      }
    }
    if (!isJoinCode(kind, code)) return note(kind === 'web' ? 'net.web.badCode' : 'net.qr.bad');
    enterCode(code);
  });
  function shown(event) {
    const active = inRoom(event);
    party?.app(active);
  }
  ROOM_VISIBILITY_EVENTS.forEach(event => document.addEventListener(event, shown));
  start();
  return () => {
    gone = true;
    if (stopScanner) stopScanner();
    handles.splice(0).forEach(h => h.remove());
    ROOM_VISIBILITY_EVENTS.forEach(event => document.removeEventListener(event, shown));
    clearTimeout(retry);
    clearTimeout(searchTimer);
    clearTimeout(handshake);
    clearInterval(beat);
    clearInterval(readinessTimer);
    wire.stopSearch().catch(() => {});
    if (!joined && conn) {
      party.leave();
      const close = closeConn;
      setTimeout(() => close().catch(() => {}), 300);
    }
    if (!joined && (kind === 'bt' || kind === 'near')) remindBt();
  };
}

let statsTab = 'general';   // which tab the stats screen shows, kept while the app is open
// General, then one tab per game (Statistics v2 design, 2026-09-28)
const STAT_TABS = ['general', 'guess', 'letters', 'connect', 'tiles'];
const statFilter = {};      // language shown per game, kept while the app is open
const MODES = ['guess', 'letters', 'connect', 'tiles'];

// Game tabs use only glyphs at every width (owner, 2026-11-26).
const gameTabs = (tabs, selected, attr, firstLabel) => `<div class="seg st-tabs" role="tablist">${tabs.map(m => {
  const label = esc(t(m === 'general' || m === 'all' ? firstLabel : 'mode.' + m));
  const icon = m === 'general' ? GLYPH.all : GLYPH[m];
  const dot = attr === 'ach-tab' && achievementDots().tabs.includes(m) ? NEW_DOT : '';
  return `<button type="button" role="tab" data-${attr}="${m}" class="${on(selected === m)}"${attr === 'ach-tab' ? ` tabindex="${selected === m ? 0 : -1}"` : ''} aria-label="${label}" title="${label}" aria-selected="${selected === m}"><span class="tg" aria-hidden="true">${icon}</span>${dot}</button>`;
}).join('')}</div>`;
// Approved square achievement grid; progress and dates come from the live ledger.
let achievementTab = 'all';
function sortedAchievements(definitions, tab) {
  const all = tab === 'all';
  const byName = (a, b) => a.name.localeCompare(b.name, getLang());
  const entries = definitions.filter(d => all || d.game === tab).map(d => {
    const p = d.th ? progress(d) : null;
    const finished = p ? p.next === null : gotAt(d.id) !== null;
    const started = p && (p.value > 0 || p.tiers > 0);
    return {
      d,
      name: t('ach.' + d.id),
      game: d.game ? GAMES.indexOf(d.game) : GAMES.length,
      group: finished ? 1 : started ? 0 : 2,
      tiers: p?.tiers ?? 0,
      nextProgress: p?.next ? p.value / p.next : 0,
      completion: finished ? 1 : p ? Math.max(p.value, d.th[p.tiers - 1] ?? 0) / d.th.at(-1) : 0,
    };
  });
  return entries.sort((a, b) => {
    if (!all) return b.completion - a.completion || byName(a, b);
    if (a.group !== b.group) return a.group - b.group;
    if (a.group === 0) return b.nextProgress - a.nextProgress || b.tiers - a.tiers || a.game - b.game || byName(a, b);
    if (a.group === 1) return b.tiers - a.tiers || a.game - b.game;
    return a.game - b.game || byName(a, b);
  }).map(({ d }) => d);
}

export function achievementsScreen(root) {
  if (achievementTab === 'general') achievementTab = 'all';
  clearAchievementDot('menu');
  clearAchievementDot('tabs', achievementTab);
  const fresh = achievementDots().ids;
  const reached = TIERED.reduce((n, d) => n + d.th.filter((_, i) => gotAt(`${d.id}#${i}`) !== null).length, 0);
  const total = TIERED.reduce((n, d) => n + d.th.length, 0);
  const milestones = sortedAchievements(TIERED, achievementTab);
  const challenges = sortedAchievements(CHALLENGES, achievementTab);
  const tile = d => {
    const level = achievementState(d);
    const game = achievementTab === 'all' && d.game ? `${t('mode.' + d.game)} · ` : '';
    return `<button class="ach-tile ${level < 0 ? 'locked' : 'earned'}" data-ach="${d.id}" style="--ink:${achievementInk(level)}" aria-label="${game}${t('ach.' + d.id)} · ${level < 0 ? t('ach.locked') : level === 5 ? t('ach.earned') : t('tier.' + TIERS[level])} · ${t('ach.detail')}">${game ? GLYPH[d.game] : ''}${achievementIcon(d.id)}${fresh.includes(d.id) ? NEW_DOT : ''}<strong>${t('ach.' + d.id)}</strong>${d.th ? achievementPips(d, level) + achievementBar(d) : ''}</button>`;
  };
  root.innerHTML = `<div class="app" data-screen="achievements">
    ${topbar({ left: backLink('#/') })}
    <main class="main">${screenTitle('achievements', 'ach.title')}
      <div class="ach-summary"><div class="ach-total"><b class="num">${num(reached)}</b><small>${t('ach.tiers', { a: num(reached), b: num(total) })}</small></div>
        <div class="ach-counts">${TIERS.map((tier, i) => {
          const count = TIERED.filter(d => i < d.th.length && gotAt(`${d.id}#${i}`) !== null).length;
          return `<span class="ach-count"><span class="ach-count-pair"><b class="num">${num(count)}</b>${tierShape(i)}</span><small>${t('tier.' + tier)}</small></span>`;
        }).join('')}</div>
      </div>
      ${gameTabs(['all', ...GAMES], achievementTab, 'ach-tab', 'col.all')}
      ${milestones.length ? `<h2 class="ach-heading">${t('ach.milestones')}</h2><div class="ach-grid">${milestones.map(tile).join('')}</div>` : ''}
      ${challenges.length ? `<h2 class="ach-heading">${t('ach.challenges')} · ${num(challenges.filter(d => gotAt(d.id) !== null).length)} / ${num(challenges.length)}</h2><div class="ach-grid">${challenges.map(tile).join('')}</div>` : ''}
    </main></div>`;
  root.querySelectorAll('[data-ach-tab]').forEach(b => {
    b.addEventListener('click', () => { achievementTab = b.dataset.achTab; achievementsScreen(root); root.querySelector('[aria-selected=true]')?.focus(); });
    b.addEventListener('keydown', e => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
      e.preventDefault();
      const tabs = [...root.querySelectorAll('[data-ach-tab]')], i = tabs.indexOf(b);
      tabs[e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : (i + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length].click();
    });
  });
  root.querySelectorAll('[data-ach]').forEach(b => b.addEventListener('click', () => achievementDetail(b.dataset.ach)));
}

const statIcon = drawing => `<svg class="app-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${drawing}</svg>`;
const STAT_ICONS = {
  played: statIcon('<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m10 9 5 3-5 3z"/>'),
  finished: UI_ICONS.finished,
  time: UI_ICONS.time,
  words: statIcon('<path d="M4 6h16M4 12h13M4 18h10"/>'),
  star: statIcon('<path d="m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9Z"/>'),
  longest: statIcon('<rect x="2.5" y="7" width="19" height="10" rx="2"/><path d="M7 7v5m5-5v3m5-3v5"/>'),
  bonus: statIcon('<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M9 9l6 6m0-6-6 6"/>'),
  letters: statIcon('<path d="m3 18 5-12 5 12M5 14h6m4-4h5l-5 8h5"/>'),
  count: statIcon('<path d="m10 3-3 18m10-18-3 18M4 9h17M3 15h17"/>'),
};

// Participation includes practice; quality figures use only unassisted records (owner, 2026-11-20).
export function statsScreen(root, _, refresh) {
  if (!STAT_TABS.includes(statsTab)) statsTab = 'general';
  const f = statFilter[statsTab] ??= { lang: 'all' };
  const values = statsTab === 'general' ? Object.fromEntries(MODES.map(m => [m, totals(m, f.lang)])) : null;
  const cell = (key, value, icon, sub = '', cls = '') => {
    const content = cls === 'word' && value != null ? value
      : `<span class="num">${value == null ? '—' : typeof value === 'number' ? num(value) : value}</span>`;
    return `<div class="scell ${cls}"><dt class="lbl">${STAT_ICONS[icon]}<span>${t(key)}</span></dt><dd>${content}${sub ? `<small class="sub">${sub}</small>` : ''}</dd></div>`;
  };
  const group = (key, cells) => `<section class="st-panel"><h2>${t(key)}</h2><dl class="scells">${cells}</dl></section>`;
  const games = cells => group('stats.g.games', cells);
  const words = cells => group('stats.g.words', cells);
  const letters = cells => group('stats.g.letters', cells);
  const decimal = value => value == null ? null : value.toLocaleString(getLang(), { maximumFractionDigits: 1 });
  const times = value => group('stats.g.time', cell('stats.time', duration(value.timeMs), 'time')
    + cell('stats.avgTime', duration(value.avgTime), 'time'));
  let panel;
  if (statsTab === 'general') {
    const sum = field => MODES.reduce((n, m) => n + values[m][field], 0);
    const timedGames = sum('timedGames'), timedMs = sum('timeMs');
    // Both includes lifetime time from before game records could attribute it to a language.
    panel = games(cell('stats.finished', sum('finished'), 'finished') + cell('stats.played', sum('played'), 'played'))
      + times({ timeMs: f.lang === 'all' ? stats.timeMs : timedMs, avgTime: timedGames ? timedMs / timedGames : null });
  } else {
    const value = totals(statsTab, f.lang);
    const played = cell('stats.played', value.played, 'played');
    const finished = cell('stats.finished', value.finished, 'finished');
    const typed = cell('stats.letters', value.letters, 'letters');
    switch (statsTab) {
      case 'guess':
        panel = games(played + cell('stats.solved', value.finished, 'finished'))
          + words(cell('game.guesses', value.guesses, 'words') + cell('stats.unique', value.distinct, 'words') + typed);
        break;
      case 'letters':
        panel = games(played + finished + cell('stats.won', value.solved, 'finished',
          value.wonPct == null ? '' : `${decimal(value.wonPct)} %`))
          + letters(typed + cell('stats.green', value.green, 'letters') + cell('stats.yellow', value.yellow, 'letters'));
        break;
      case 'connect':
        panel = games(played + cell('stats.boardsCompleted', value.finished, 'finished'))
          + words(cell('stats.wordsFound', value.words, 'words') + cell('stats.bonusWords', value.bonus, 'star')
            + cell('stats.bonusPerGame', decimal(value.bonusPerGame), 'star'));
        break;
      case 'tiles': {
        const best = value.bestWord, bestWithBonus = value.bestWordWithBonus, longest = value.longest;
        const wordCard = (key, word, icon) => {
          if (!word) return cell(key, null, icon, '', 'word');
          const lang = ['en', 'pl'].includes(word.lang) ? word.lang : getLang();
          const letters = [...word.w].map((ch, i) => {
            const value = word.v?.[i], premium = typeof word.p === 'string' ? word.p[i] : '';
            return { ch, value: Number.isFinite(value) ? value : valueOf(lang, ch.toLowerCase()) ?? 0,
              blank: value === 0, premium };
          });
          const points = Number.isFinite(word.score) ? `${num(word.score)} ${t('tiles.hist.pts')}` : '';
          return cell(key, pointsLettersHtml(letters), icon, points, 'word');
        };
        panel = games(played + finished)
          + group('stats.tiles.records', [...new Set(Object.keys(BOARDS).map(sizeOf))].sort((a, b) => a - b)
            .map(n => cell('stats.tiles.best', value.bestGames[n], 'star', `${n} × ${n}`)).join(''))
          + words(cell('stats.tiles.moves', value.words, 'words') + cell('stats.tilesPlaced', value.tiles, 'count')
            + cell('stats.tiles.wordsFormed', value.wordsFormed, 'words')
            + cell('stats.tiles.avgWordPoints', decimal(value.avgWordPoints), 'star')
            + wordCard('stats.tiles.bestWord', best, 'star')
            + (best && bestWithBonus && bestWithBonus.score > best.score
              ? wordCard('stats.tiles.bestWordWithBonus', bestWithBonus, 'star') : '')
            + wordCard('stats.longest', longest, 'longest')
            + cell('stats.tiles.seven', value.seven, 'count'))
          + group('stats.tiles.bonuses', ['d', 't', 'D', 'T'].map(k => cell('stats.tiles.bonus.' + k, value.bonuses[k], 'bonus')).join(''));
        break;
      }
    }
    panel += times(value);
  }
  root.innerHTML = `<div class="app" data-screen="stats">
    ${topbar({ left: backLink('#/') })}
    <main class="main">${screenTitle('stats', 'stats.title')}
      ${gameTabs(STAT_TABS, statsTab, 'tab', 'stats.general')}
      <div class="st-filters"><div class="seg" role="group" aria-label="${t('stats.gameLanguage')}">${['all', 'pl', 'en'].map(l => `<button type="button" data-f-lang="${l}" class="${on(f.lang === l)}" aria-pressed="${f.lang === l}">${l === 'all' ? t('lang.both') : languageName(l)}</button>`).join('')}</div></div>
      <div class="section" role="tabpanel">
        <div class="st-panels">${panel}</div>
        ${statsTab === 'general' ? `<h2 class="eyebrow">${t('stats.byMode')}</h2>
          ${MODES.map(m => `<div class="card st-mode" data-game="${m}"><strong class="lbl">${GLYPH[m]}${t('mode.' + m)}</strong><b class="num">${num(values[m].finished)}</b></div>`).join('')}` : ''}
      </div>
    </main></div>`;
  root.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => { statsTab = b.dataset.tab; refresh(); }));
  root.querySelectorAll('[data-f-lang]').forEach(b => b.addEventListener('click', () => { f.lang = b.dataset.fLang; refresh(); }));
}


// ── The Collection (owner, 2026-09-28: "which words from the category you have ever guessed; the ones you didn't as
// question marks ... and the percentage") ── every word typed in a game (store.js collect) against the words each game
// can hide: per mode, by category (Connect, which has none, by length), and all of them together. Menu → Collection.
const COL_TABS = ['all', 'guess', 'letters', 'connect'];
let colTab = 'all', colLang = null, colCat = null, colLen = 0;   // kept while the app is open
const colPools = new Map();                                        // 'lang|mode|cat' → word indexes, most common first
const colCats = mode => mode === 'connect' ? Array.from({ length: RING_MAX - WORD_MIN + 1 }, (_, i) => String(i + WORD_MIN)) : CATS;
function colPool(m, mode, cat) {
  const k = `${m.lang}|${mode}|${cat}`;
  if (!colPools.has(k)) {
    if (mode === 'connect') {
      const byLength = new Map(colCats(mode).map(n => [n, []]));
      for (const i of colPool(m, 'letters', 'all')) {
        const bucket = byLength.get(String([...m.words[i]].length));
        if (bucket) bucket.push(i);
      }
      for (const [n, indexes] of byLength) colPools.set(`${m.lang}|connect|${n}`, indexes);
      colPools.set(`${m.lang}|connect|all`, [...byLength.values()].flat());
    } else if (mode === 'all') {
      colPools.set(k, [...new Set([...colPool(m, 'guess', cat), ...colPool(m, 'letters', cat)])]);
    } else colPools.set(k, mode === 'guess' ? secretWords(m, cat) : pool(m, { cat, diff: 'random', marks: true }));
  }
  return colPools.get(k);
}

export async function collectionScreen(root, _, refresh) {
  colLang ??= settings.lang;
  const tabs = `${gameTabs(COL_TABS, colTab, 'ctab', 'col.all')}
    <div class="seg co-lang" role="radiogroup">${['all', 'pl', 'en'].map(l => `<button type="button" data-clang="${l}" class="${on(colLang === l)}">${l === 'all' ? t('lang.both') : languageName(l)}</button>`).join('')}</div>`;
  const shell = body => `<div class="app" data-screen="collection">
  ${topbar({ left: backLink('#/') })}
  <main class="main">
    ${screenTitle('collection', 'col.title')}
    ${tabs}
    <section class="section">${body}<p class="co-help">${t('col.help')}</p></section>
  </main>
</div>`;
  // while the words load (~1 s): the line, and quiet rows where the rows will be
  root.innerHTML = shell(`<div class="co-loading"><p>${t('col.loading')}</p>${'<i></i>'.repeat(6)}</div>`);
  const wire = () => {
    root.querySelectorAll('[data-ctab]').forEach(b => b.addEventListener('click', () => { colTab = b.dataset.ctab; colCat = null; refresh(); }));
    root.querySelectorAll('[data-clang]').forEach(b => b.addEventListener('click', () => { colLang = b.dataset.clang; colCat = null; refresh(); }));
    root.querySelectorAll('[data-ccat]').forEach(b => b.addEventListener('click', () => { colCat = b.dataset.ccat; colLen = 0; refresh(); }));
    root.querySelectorAll('[data-clen]').forEach(b => b.addEventListener('click', () => { colLen = +b.dataset.clen; refresh(); }));
    root.querySelector('[data-cback]')?.addEventListener('click', () => { colCat = null; refresh(); });
  };
  wire();
  const loading = root.firstElementChild;
  // Both adds the lexicons' counts; a spelling found in one language only counts there (owner, 2026-11-26).
  const lexicons = await Promise.all((colLang === 'all' ? ['pl', 'en'] : [colLang]).map(loadWords)).catch(() => null);
  if (!lexicons || root.firstElementChild !== loading) return;
  const pctOf = (a, b) => b ? Math.round(a / b * 100) : 0;
  // one bar everywhere, green = found - a sliver as soon as one word is
  const bar = (a, b) => `<span class="co-bar${a ? '' : ' zero'}"><i style="--p:${Math.max(pctOf(a, b), a ? 1 : 0)}%"></i></span>`;
  const pcs = (a, b) => `${pctOf(a, b)}\u202F%`;
  // a row: [glyph] name …… 34 / 120 · 28 %  ›, the bar under it; tapping opens the game or the category
  const row = (attr, name, a, b) => `<li><button type="button" class="co-row${a ? '' : ' none'}" ${attr}><span class="co-top"><span class="co-name">${name}</span><span class="co-count"><b>${num(a)}</b> / ${num(b)} · <span class="pc">${
    pcs(a, b)}</span></span></span><span class="chev" aria-hidden="true">›</span>${bar(a, b)}</button></li>`;
  const countsIn = (mode, indexes) => {
    let found = 0, total = 0;
    for (const m of lexicons) {
      const list = indexes(m), had = mode === 'all'
        ? new Set(COL_TABS.slice(1).flatMap(md => [...collected(md, m.lang)])) : collected(mode, m.lang);
      if (had.size) for (const i of list) if (had.has(m.words[i])) found++;
      total += list.length;
    }
    return [found, total];
  };
  const letters = n => `${n} ${plural(+n, 'lt.letters')}`;
  let body, map = null;
  if (colTab === 'all') {
    // every word any game can hide (Letters' pool holds Connect's), and every one typed in any of them
    const [got, total] = countsIn('all', m => colPool(m, 'all', 'all'));
    body = `<div class="card co-hero"><span class="eyebrow">${t('col.everything')}</span><span class="co-pct">${pctOf(got, total)}<small>%</small></span>
      <p class="co-line">${t('col.totalLine', { n: `<b>${num(got)}</b>`, of: num(total) })}</p>${bar(got, total)}</div>
      <ul class="co-rows">${COL_TABS.slice(1).map(md => {
        const counts = countsIn(md, m => colPool(m, md, 'all'));
        return row(`data-ctab-go="${md}"`, `${GLYPH[md] ?? ''}${t('mode.' + md)}`, ...counts);
      }).join('')}</ul>`;
  } else if (!colCat) {
    body = `<p class="co-lead">${t(colTab === 'connect' ? 'col.byLength' : 'col.byCategory')}</p><ul class="co-rows two">${colCats(colTab).map(c => {
      const [found, total] = countsIn(colTab, m => colPool(m, colTab, c));
      return total ? row(`data-ccat="${c}"`, colTab === 'connect' ? letters(c) : t('cat.' + c), found, total) : '';
    }).join('')}</ul>`;
  } else {
    // one category: its lengths (how many found of each), then the words of one length - the found ones written out,
    // the rest a map, one dot per word, green where found (design option A: thousands of "???" would drown the found)
    const byLen = new Map();
    let found = 0, total = 0;
    for (const m of lexicons) {
      const had = collected(colTab, m.lang);
      for (const i of colPool(m, colTab, colCat)) {
        const word = m.words[i], n = [...word].length, got = had.has(word);
        if (!byLen.has(n)) byLen.set(n, []);
        byLen.get(n).push({ word, got });
        found += +got;
        total++;
      }
    }
    const lens = [...byLen.keys()].sort((x, y) => x - y);
    if (!byLen.has(colLen)) colLen = lens[0];
    const range = lens.length ? Array.from({ length: lens.at(-1) - lens[0] + 1 }, (_, k) => lens[0] + k) : [];
    const words = byLen.get(colLen) ?? [], got = words.filter(w => w.got);
    map = words.map(w => w.got);
    body = `<button type="button" class="game-back co-back" data-cback aria-label="${t('back')}">${BACK_ICON}</button>
      <div class="card co-cat"><h2>${colTab === 'connect' ? letters(colCat) : t('cat.' + colCat)}</h2><p class="co-line"><span><b>${num(found)}</b> / ${num(total)} · ${pcs(found, total)}</span></p>${bar(found, total)}</div>
      ${range.length > 1 ? `<div class="co-lens">${range.map(n => { const ws = byLen.get(n) ?? [], g = ws.filter(w => w.got).length;
        return `<button type="button" class="co-len${n === colLen ? ' on' : ''}${ws.length ? '' : ' empty'}" data-clen="${n}"><span class="num">${n}</span><small class="${g ? 'got' : ''}">${num(g)}</small></button>`; }).join('')}</div>
      <div class="co-lenhead"><strong>${letters(colLen)}</strong><span>${t('col.foundOf', { n: num(got.length), of: num(words.length) })}</span></div>` : ''}
      ${got.length ? `<div class="co-found">${got.map(w => `<span class="co-w">${esc(w.word)}</span>`).join('')}</div>` : ''}
      ${words.length > got.length ? `<div class="co-map"><div class="co-maphead"><span><b>${num(words.length - got.length)}</b> ${t('col.notYet')}</span><span>${t('col.dotIs')}</span></div>
        <canvas class="co-dots" role="img" aria-label="${t('col.foundOf', { n: num(got.length), of: num(words.length) })}"></canvas><span class="co-dots" hidden><i></i><i class="g"></i></span></div>` : ''}`;
  }
  root.innerHTML = shell(body);
  wire();
  root.querySelectorAll('[data-ctab-go]').forEach(b => b.addEventListener('click', () => { colTab = b.dataset.ctabGo; colCat = null; refresh(); }));
  const canvas = root.querySelector('canvas.co-dots');
  if (canvas && map) dotMap(canvas, map);
}

// The words not found yet, as a map: a 6px dot per word in the list's order, 2px apart, green where found - drawn on one
// canvas (a category can hold thousands of words), again when its width changes.
function dotMap(canvas, flags) {
  const probe = canvas.nextElementSibling.children, colour = [getComputedStyle(probe[0]).backgroundColor, getComputedStyle(probe[1]).backgroundColor];
  const draw = () => {
    const w = canvas.clientWidth, cols = Math.max(1, Math.floor((w + 2) / 8)), rows = Math.ceil(flags.length / cols), h = Math.max(6, rows * 8 - 2);
    const step = cols > 1 ? (w - 6) / (cols - 1) : 0, dpr = window.devicePixelRatio || 1;
    canvas.style.height = h + 'px';
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);
    flags.forEach((got, k) => {
      ctx.fillStyle = colour[got ? 1 : 0];
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect((k % cols) * step, Math.floor(k / cols) * 8, 6, 6, 1.5); else ctx.rect((k % cols) * step, Math.floor(k / cols) * 8, 6, 6);
      ctx.fill();
    });
  };
  draw();
  let last = canvas.clientWidth;
  const watch = new ResizeObserver(() => { if (!canvas.isConnected) return watch.disconnect(); if (canvas.clientWidth !== last) { last = canvas.clientWidth; draw(); } });
  watch.observe(canvas);
}

let dataIndex;

const settingsSections = new Set(['general']);
export async function settingsScreen(root, _, refresh) {
  dataIndex ??= await fetch('data/index.json').then(r => r.json());
  const seg = (key, values, label, labelId) => `<div class="seg"${labelId ? ` role="group" aria-labelledby="${labelId}"` : ''}>${values.map(v => `<button type="button" data-k="${key}" data-v="${v}" class="${on(settings[key] === v)}"${labelId ? ` aria-pressed="${settings[key] === v}"` : ''}>${label(v)}</button>`).join('')}</div>`;
  const ota = otaActive();
  const waiting = updateWaiting();
  const updateLine = !REPO ? t('set.noRepo')
    : waiting ? t('set.available', { v: settings.latest })
      : settings.lastCheck ? `${t('set.upToDate')} ${DOT} ${checkTime(settings.lastCheck, 'ota.lastCheck')}` : t('set.never');
  root.innerHTML = `<div class="app" data-screen="settings">
  ${topbar({ left: backLink('#/') })}
  <main class="main">
    ${screenTitle('settings', 'set.title')}
    <details class="settings-section" data-section="general"${settingsSections.has('general') ? ' open' : ''}><summary><span class="category-icon" aria-hidden="true">${UI_ICONS.general}</span><span>${t('set.section.general')}</span><span class="category-arrow" aria-hidden="true">⌄</span></summary><div class="section-content">
      ${playerIconPicker()}
<div class="row"><div class="row-text"><strong>${t('set.lang')}</strong><span>${t('set.langDesc')}</span></div>${seg('lang', ['pl', 'en'], l => languageName(l))}</div><div class="row"><div class="row-text"><strong>${t('set.fuzzy')}</strong><span>${t('set.fuzzyDesc')}</span></div><button type="button" class="toggle ${on(settings.fuzzy)}" data-toggle="fuzzy" role="switch" aria-checked="${settings.fuzzy}" aria-label="${t('set.fuzzy')}"></button></div>
      <div class="row"><div class="row-text"><strong>${t('set.remember')}</strong><span>${t('set.rememberDesc')}</span></div><button type="button" class="toggle ${on(settings.rememberSetup)}" data-toggle="rememberSetup" role="switch" aria-checked="${!!settings.rememberSetup}" aria-label="${t('set.remember')}"></button></div>
    </div></details>
    <details class="settings-section" data-section="tiles"${settingsSections.has('tiles') ? ' open' : ''}><summary><span class="category-icon" aria-hidden="true">${GLYPH.tiles}</span><span>${t('mode.tiles')}</span><span class="category-arrow" aria-hidden="true">⌄</span></summary><div class="section-content">
      ${boardMaterialPicker()}
      ${boardBonusPicker()}
      <div class="row"><div class="row-text"><strong>${t('tiles.cb')}</strong><span>${t('tiles.cbHelp')}</span></div><button type="button" class="toggle ${on(settings.tilesCb)}" data-toggle="tilesCb" role="switch" aria-checked="${!!settings.tilesCb}" aria-label="${t('tiles.cb')}"></button></div>
      <div class="row"><div class="row-text"><strong id="tiles-bonus-marks-label">${t('tiles.bonusMarks')}</strong></div>${seg('tilesBonusMarks', BONUS_MARKS, v => t('tiles.bonusMarks.' + v), 'tiles-bonus-marks-label')}</div>
      <div class="row"><div class="row-text"><strong>${t('tiles.under')}</strong><span>${t('tiles.underHelp')}</span></div>${seg('tilesUnder', ['rating', 'rarity', 'both'], v => t('tiles.under.' + v))}</div>

    </div></details>
    <details class="settings-section" data-section="display"${settingsSections.has('display') ? ' open' : ''}><summary><span class="category-icon" aria-hidden="true">${UI_ICONS.display}</span><span>${t('set.section.display')}</span><span class="category-arrow" aria-hidden="true">⌄</span></summary><div class="section-content">
<div class="row"><div class="row-text"><strong>${t('set.buttonSize')}</strong></div>${seg('buttonSize', ['100', '115', '130', '150', '175'], v => t('set.buttonSizePercent', { n: v }))}</div>
<div class="row"><div class="row-text"><strong id="text-size-label">${t('set.textSize')}</strong></div>${seg('textSize', TEXT_SCALES.map(scale => String(Math.round(scale * 100))), v => t('set.textSize.' + v), 'text-size-label')}</div>
<div class="row"><div class="row-text"><strong>${t('set.theme')}</strong></div>${seg('theme', ['dark', 'light', 'system'], v => t('theme.' + v))}</div><div class="row"><div class="row-text"><strong>${t('set.palette')}</strong><span>${t('set.paletteDesc')}</span></div>
        <div class="palette-swatches">${Object.keys(PALETTES).map(id => `<button type="button" data-palette-choice="${id}" class="${on((settings.palette ?? 'classic') === id)}" aria-label="${t('palette.' + id)}" aria-pressed="${(settings.palette ?? 'classic') === id}"><span class="palette-preview" data-preview="${id}" aria-hidden="true"><i>Aa</i></span><span>${t('palette.' + id)}</span></button>`).join('')}</div></div><div class="row"><div class="row-text"><strong>${t('set.accent')}</strong><span>${t('set.accentDesc')}</span></div>
        <div class="swatches">${Object.entries(ACCENTS).map(([name, hex]) =>
    `<button type="button" data-accent="${name}" class="${on(settings.accent === name)}" style="--swatch:${hex};--swatch-dark:${DARK_ACCENTS[name] || hex}" aria-label="${t('accent.' + name)}" title="${t('accent.' + name)}" aria-pressed="${settings.accent === name}"></button>`).join('')}</div></div>
      <div class="row"><div class="row-text"><strong>${t('set.lettersContrast')}</strong></div><button type="button" class="toggle ${on(settings.lettersContrast)}" data-toggle="lettersContrast" role="switch" aria-checked="${!!settings.lettersContrast}" aria-label="${t('set.lettersContrast')}"></button></div>
    </div></details>
    <details class="settings-section" data-section="sound"${settingsSections.has('sound') ? ' open' : ''}><summary><span class="category-icon" aria-hidden="true">${UI_ICONS.sound}</span><span>${t('set.sound')}</span><span class="category-arrow" aria-hidden="true">⌄</span></summary><div class="section-content">
      ${soundSettingRows()}
    </div></details>
    <details class="settings-section" data-section="time"${settingsSections.has('time') ? ' open' : ''}><summary><span class="category-icon" aria-hidden="true">${UI_ICONS.playTime}</span><span>${t('set.section.time')}</span><span class="category-arrow" aria-hidden="true">⌄</span></summary><div class="section-content">

      <h2 class="title">${t('set.time')}</h2>
      <div class="row"><div class="row-text"><strong>${t('set.clock')}</strong><span>${t('set.clockDesc')}</span></div><button type="button" class="toggle ${on(settings.showClock)}" data-toggle="showClock" role="switch" aria-checked="${!!settings.showClock}" aria-label="${t('set.clock')}"></button></div>
      <div class="row"><div class="row-text"><strong>${t('set.remind')}</strong><span>${t('set.remindDesc')}</span></div><button type="button" class="toggle ${on(settings.playRemind)}" data-toggle="playRemind" role="switch" aria-checked="${!!settings.playRemind}" aria-label="${t('set.remind')}"></button></div>
      <div class="row" id="rm-row"${settings.playRemind ? '' : ' hidden'}><div class="rm-every"><span>${t('set.every')}</span>
        <input class="input" type="number" inputmode="numeric" id="rm-h" min="0" max="12" value="${Math.floor((settings.remindMin || 90) / 60)}" aria-label="${t('set.hours')}"><span>${t('set.hours')}</span>
        <input class="input" type="number" inputmode="numeric" id="rm-m" min="0" max="59" step="5" value="${(settings.remindMin || 90) % 60}" aria-label="${t('set.minutes')}"><span>${t('set.minutes')}</span></div></div>

    </div></details>
    <details class="settings-section" data-section="online"${settingsSections.has('online') ? ' open' : ''}><summary><span class="category-icon" aria-hidden="true">${UI_ICONS.online}</span><span>${t('set.section.online')}</span><span class="category-arrow" aria-hidden="true">⌄</span></summary><div class="section-content">
<div class="row"><div class="row-text"><label for="my-name"><strong>${t('set.myName')}</strong></label><span>${t('set.myNameDesc')}</span></div>${myNameInput()}</div>${netKinds().includes('bt') ? `<div class="row"><div class="row-text"><strong>${t('set.btRemind')}</strong><span>${t('set.btRemindDesc')}</span></div><button type="button" class="toggle ${on(settings.btRemind)}" data-toggle="btRemind" role="switch" aria-checked="${!!settings.btRemind}" aria-label="${t('set.btRemind')}"></button></div>` : ''}
    </div></details>
    <details class="settings-section" data-section="updates"${settingsSections.has('updates') ? ' open' : ''}><summary><span class="category-icon" aria-hidden="true">${UI_ICONS.download}</span><span>${t('set.section.updates')}</span><span class="category-arrow" aria-hidden="true">⌄</span></summary><div class="section-content">
      ${ota ? '<div data-ota-settings></div>' : `
      <div class="row"><div class="row-text"><strong>${t('set.autoCheck')}</strong><span>${t('set.autoCheckDesc')}</span></div><button type="button" class="toggle ${on(settings.updateCheck)}" data-toggle="updateCheck" role="switch" aria-checked="${!!settings.updateCheck}" aria-label="${t('set.autoCheck')}"></button></div>
      <div class="row"><strong class="row-text">${t('ota.waitForUpdates')}</strong><button type="button" class="toggle ${on(settings.waitForUpdates)}" data-toggle="waitForUpdates" role="switch" aria-checked="${settings.waitForUpdates}" aria-label="${t('ota.waitForUpdates')}"></button></div>
      <div class="row"><div class="row-text"><span id="update-line">${updateLine}</span>${waiting ? apkNoteMarkup() : ''}</div>
        <div class="row-actions">${waiting ? `<button type="button" class="btn btn-primary" id="get">${t('set.get')} <span class="arrow">→</span></button>` : ''}
        <button type="button" class="btn btn-outline" id="check" ${REPO ? '' : 'disabled'}>${t('set.check')}</button>
        <button type="button" class="btn btn-ghost" id="manual" ${REPO ? '' : 'disabled'}>${t('set.manual')}</button></div></div>
      `}

    </div></details>
    <a class="settings-section settings-link" data-section="whatsnew" href="#/whatsnew"><span class="category-icon" aria-hidden="true">${UI_ICONS.about}</span><span>${t('wn.title')}</span></a>
    <details class="settings-section" data-section="support"${settingsSections.has('support') ? ' open' : ''}><summary><span class="category-icon" aria-hidden="true">${UI_ICONS.general}</span><span>${t('set.section.support')}</span><span class="category-arrow" aria-hidden="true">⌄</span></summary><div class="section-content">
      ${ota ? '<div data-ota-support></div>' : ''}
      <div class="row"><div class="row-text"><strong>${t('set.diagnostics')}</strong><span>${t('set.diagnosticsDesc')}</span></div>
        <button type="button" class="toggle ${on(window.LXDiagnostics?.enabled() === true)}" data-toggle="diagnostics" role="switch" aria-checked="${window.LXDiagnostics?.enabled() === true}" aria-label="${t('set.diagnostics')}"${window.LXDiagnostics ? '' : ' disabled'}></button></div>
      <details><summary>${t('set.technical')}</summary><dl class="kv"><dt>${t('set.vectors')}</dt><dd>${t('set.vectorsReal', { d: dataIndex.dims })}</dd></dl></details>
      ${backupMarkup()}
    </div></details>
    <details class="settings-section" data-section="about"${settingsSections.has('about') ? ' open' : ''}><summary><span class="category-icon" aria-hidden="true">${UI_ICONS.about}</span><span>${t('set.section.about')}</span><span class="category-arrow" aria-hidden="true">⌄</span></summary><div class="section-content">
      ${ota ? '<div data-ota-versions></div>' : `<p>${t('set.version', { v: VERSION })}</p>`}
      <div class="card about">
        <p>${t('set.aboutText', Object.fromEntries(GAMES.map(mode => [mode, t('mode.' + mode)])))}</p>
        <dl class="kv">
          <dt>${t('set.vocab')}</dt><dd>${t('set.vocabText', { pl: num(dataIndex.counts.pl), en: num(dataIndex.counts.en) })}</dd>
          <dt>${t('set.saves')}</dt><dd>${t('set.savesText')}</dd>
        </dl>
        <details class="about-sources"><summary>${t('set.licences')}</summary><ul>
          <li><a href="data/familiar-sources.txt" target="_blank" rel="noopener">${t('set.wordNotices')}</a></li>
          <li><a href="data/SCOWL-Copyright.txt" target="_blank" rel="noopener">${t('set.scowlNotice')}</a></li>
          <li><a href="img/reactions/LICENSE.txt" target="_blank" rel="noopener">${t('set.reactionNotice')}</a></li>
          <li><a href="licenses/board-textures.txt" target="_blank" rel="noopener">${t('set.boardTextureNotice')}</a></li>
          <li><a href="licenses/Phosphor-LICENSE.txt" target="_blank" rel="noopener">Phosphor Arrow Left Bold (MIT)</a></li>
          <li><a href="licenses/fflate-LICENSE.txt" target="_blank" rel="noopener">fflate (MIT)</a></li>
          <li><a href="licenses/fast-sha256-LICENSE.txt" target="_blank" rel="noopener">fast-sha256 (Unlicense)</a></li>
          <li><a href="https://www.wiktionary.org/" target="_blank" rel="noopener">${t('set.wiktionaryCredit')}</a></li>
        </ul></details>
      </div>

    </div></details>
  </main>
  <footer class="footer"><span>Lexling v${VERSION}</span>${DOT}<span>© 2026 Husarp</span>${DOT}<span>${t('foot.rights')}</span></footer>
</div>`;
  const centerSelectedSwatches = section => {
    for (const row of section.querySelectorAll('.board-swatch-picker')) {
      const selected = row.querySelector('[aria-pressed="true"]');
      if (!selected || row.scrollWidth <= row.clientWidth) continue;
      const rowLeft = row.getBoundingClientRect().left + row.clientLeft;
      const { left, width } = selected.getBoundingClientRect();
      row.scrollLeft += left - rowLeft + (width - row.clientWidth) / 2;
    }
  };
  root.querySelectorAll('details[data-section]').forEach(el => {
    if (el.open) {
      centerSelectedSwatches(el);
      // Font loading widens the labels after the first layout: centre again then.
      document.fonts?.ready.then(() => { if (el.isConnected && el.open) centerSelectedSwatches(el); });
    }
    el.addEventListener('toggle', () => {
      if (el.open) {
        settingsSections.add(el.dataset.section);
        centerSelectedSwatches(el);
      } else settingsSections.delete(el.dataset.section);
    });
  });
  if (ota) renderOtaSettings(root.querySelector('[data-ota-settings]'), root.querySelector('[data-ota-support]'), root.querySelector('[data-ota-versions]'));
  wireBackup(root, () => {
    setLang(settings.lang);
    applyTheme();
    applyTileLook();
    applyButtonSize();
    applyTextSize();
    applyLettersContrast();
    syncSound();
    return refresh();
  });
  wireMyName(root);
  wirePlayerIconPicker(root);
  wireBoardMaterial(root);
  wireBoardBonus(root);
  root.querySelectorAll('[data-k]').forEach(b => b.addEventListener('click', () => {
    if (b.dataset.k === 'lang') return switchLang(b.dataset.v, refresh);
    settings[b.dataset.k] = b.dataset.v;
    saveSettings();
    if (b.dataset.k === 'theme') applyTheme();
    if (b.dataset.k === 'buttonSize') applyButtonSize();
    if (b.dataset.k === 'textSize') {
      applyTextSize();
      b.parentElement.querySelectorAll('button').forEach(option => {
        option.classList.toggle('on', option === b);
        option.setAttribute('aria-pressed', option === b);
      });
      return;
    }
    refresh();
  }));
  wireSoundSettingRows(root);
  root.querySelectorAll('[data-toggle]').forEach(el => el.addEventListener('click', () => {
    const key = el.dataset.toggle;
    if (key === 'sound' || key === 'vibration') return;
    if (key === 'diagnostics') {
      const diagnostics = window.LXDiagnostics;
      if (!diagnostics) return;
      const active = diagnostics.setEnabled(!diagnostics.enabled());
      el.classList.toggle('on', active);
      el.setAttribute('aria-checked', active);
      return;
    }
    settings[key] = !settings[key];
    saveSettings();
    el.classList.toggle('on', settings[key]);
    el.setAttribute('aria-checked', settings[key]);
    if (key === 'lettersContrast') applyLettersContrast();
    if (key === 'updateCheck' && settings.updateCheck) checkUpdate();
    if (key === 'waitForUpdates') refresh();
    if (key === 'showClock') paintClock();
    if (key === 'playRemind') root.querySelector('#rm-row').hidden = !settings.playRemind;
  }));
  root.querySelectorAll('[data-accent]').forEach(el => el.addEventListener('click', () => {
    settings.accent = el.dataset.accent;
    saveSettings();
    applyAccent();
    root.querySelectorAll('[data-accent]').forEach(o => {
      o.classList.toggle('on', o === el);
      o.setAttribute('aria-pressed', o === el);
    });
  }));
  root.querySelectorAll('[data-palette-choice]').forEach(el => el.addEventListener('click', () => {
    settings.palette = el.dataset.paletteChoice;
    saveSettings();
    applyTheme();
    root.querySelectorAll('[data-palette-choice]').forEach(o => {
      o.classList.toggle('on', o === el);
      o.setAttribute('aria-pressed', o === el);
    });
  }));
  // Telling someone an update exists and then leaving them to find it is half an answer, so when one
  // is waiting the button becomes the way to get it: the release page, with the installer and the
  // APK on it. It has to leave the app, and each of the three places this runs needs asking
  // differently - the desktop wrapper through its Python bridge, Android and a browser through the
  // ordinary one, which Capacitor hands to the system browser.
  const open = openUrl;
  // the file for this device (update.js): the APK on Android, the installer on Windows, else the release page
  // on Android the download runs in the app: the menu shows how it goes
  root.querySelector('#get')?.addEventListener('click', async () => { if (await getUpdate()) location.hash = '#/'; });
  // GitHub (was "Check manually" - owner, 2026-09-25: the check sometimes fails): straight to the releases page
  root.querySelector('#manual')?.addEventListener('click', () => open(`https://github.com/${REPO}/releases`));

  // how often the reminder comes: hours and minutes, any mix (owner) - 5 minutes at least
  const every = () => {
    const h = Math.min(12, Math.max(0, parseInt(root.querySelector('#rm-h').value, 10) || 0)), m = Math.min(59, Math.max(0, parseInt(root.querySelector('#rm-m').value, 10) || 0));
    settings.remindMin = Math.max(5, h * 60 + m);
    root.querySelector('#rm-h').value = Math.floor(settings.remindMin / 60);
    root.querySelector('#rm-m').value = settings.remindMin % 60;
    saveSettings();
  };
  root.querySelectorAll('#rm-h, #rm-m').forEach(i => i.addEventListener('change', every));
  const check = root.querySelector('#check');
  check?.addEventListener('click', async () => {
    check.style.width = check.getBoundingClientRect().width + 'px';
    check.disabled = true;
    check.textContent = t('set.checking');
    if (await checkUpdate(true)) return refresh();
    root.querySelector('#update-line').textContent = t('set.failed');
    check.disabled = false;
    check.textContent = t('set.check');
  });
}

// Recent changes, reachable even after the menu notice has been dismissed.
export function whatsnewScreen(root) {
  closeRecentUpdate();
  // Owner 2026-12-01: use the localized lists. OTA manifest notes are untagged release text.
  // The changelog is newest first. Show each group's timeline from its main release onward.
  const groups = [];
  for (const release of whatsnew) {
    const label = updateLabel(release.version), last = groups.at(-1);
    if (last?.label === label) last.releases.push(release); else groups.push({ label, releases: [release] });
  }
  const date = release => release.date ? `<time datetime="${esc(release.date)}">${esc(release.date)}</time>` : '';
  const meta = (group, tag) => `<${tag} class="wn-version">${esc(group.label)}</${tag}>`;
  const notes = release => `<ul class="wn-changes">${changesFor(release, getLang()).map(text => `<li>${esc(text)}</li>`).join('')}</ul>`;
  // Owner 2026-12-07: an update without fixes shows its changes straight away; the release list starts with the first fix.
  const timeline = (group, openNewest) => group.releases.length === 1 ? `<div class="wn-single">${date(group.releases[0])}${notes(group.releases[0])}</div>`
    : `<div class="wn-fixes"><p class="wn-fixes-title">${t('wn.releases')} (${group.releases.length})</p>
    <ol class="wn-timeline">${[...group.releases].reverse().map((release, i) => `<li><details class="wn-fix"${openNewest && i === group.releases.length - 1 ? ' open' : ''}>
      <summary><span class="wn-fix-version">${esc(release.version)}</span>${date(release)}</summary>${notes(release)}</details></li>`).join('')}</ol></div>`;
  const [latest, ...earlier] = groups;
  root.innerHTML = `<div class="app" data-screen="whatsnew">
    ${topbar({ left: backLink('#/settings') })}
    <main class="main">${screenTitle('whatsnew', 'wn.title')}
      <section class="wn-panel wn-feature">
        <div class="wn-meta">${meta(latest, 'h2')}</div>
        ${timeline(latest, true)}
      </section>
      <section class="wn-past" aria-label="${t('wn.earlier')}">
        ${earlier.map(group => `<details class="wn-panel wn-fold">
          <summary>${meta(group, 'span')}</summary>
          <div class="wn-details">${timeline(group, false)}</div>
        </details>`).join('')}
      </section>
    </main></div>`;
}
