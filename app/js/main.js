import { settings, getSave, getFinished } from './store.js';
import { setLang, t } from './i18n.js';
import { applyTheme, applyButtonSize, applyTextSize, applyLettersContrast, confirmLeaveLinkedGame, topbar, backLink } from './ui.js';
import { fitAll, watchResize } from './fit.js';
import { watchScrollFades } from './scroll-fades.js';
import { menu, chooseFirstLanguage, chooseFirstName, games, lastGamesScreen, newGameScreen, lettersNewScreen, connectNewScreen, tilesNewScreen, tilesJoinScreen, tilesOnlineScreen, statsScreen, achievementsScreen, whatsnewScreen, settingsScreen, collectionScreen } from './screens.js';
import { gameScreen } from './game.js';
import { lettersGameScreen } from './letters-game.js';
import { connectGameScreen } from './connect-game.js';
import { tilesGameScreen, applyTileLook } from './tiles-game.js';
import { VERSION } from './version.js';
import { checkUpdate, cleanUpdate } from './update.js';
import { otaSetupReady } from './ota.js';
import { startPlaytime, paintClock } from './playtime.js';
import { parseJoinRoute } from './qr-join.js';
import { back, exitGame, recordRoute, replaceRoute } from './navigation.js';

// Routes name the mode where it matters: #/new is Guess, #/new/letters, #/new/connect, #/new/tiles the others,
// and #/game/<id> takes the mode from the save itself.
// Tiles online: #/online, #/host/<kind>, #/join/<kind> (with an optional one-time QR invite).
const gameView = mode => ({ letters: lettersGameScreen, connect: connectGameScreen, tiles: tilesGameScreen }[mode] ?? gameScreen);
const ROUTES = { '': menu, games, 'last-games': lastGamesScreen, 'kept-games': () => { replaceRoute('#/last-games'); },
  stats: statsScreen, achievements: achievementsScreen, settings: settingsScreen, whatsnew: whatsnewScreen, collection: collectionScreen, online: tilesOnlineScreen,
  join: (root, kind, _, code) => {
    const invite = parseJoinRoute(location.hash);
    const manual = code && location.hash === '#/join/' + kind + '/' + code;
    if (invite || manual) history.replaceState(history.state, '', '#/join/' + kind);
    return tilesJoinScreen(root, kind, invite || (manual ? code : ''));
  },
  host: (root, kind, refresh) => tilesNewScreen(root, 'tiles', refresh, kind),
  new: (root, mode, refresh) => ({ letters: lettersNewScreen, connect: connectNewScreen, tiles: tilesNewScreen }[mode] ?? newGameScreen)(root, mode, refresh),
  game: (root, id) => gameView(getSave(id)?.mode)(root, id),
  // Finished results have their own fallback (owner, 2026-11-26).
  result: (root, id) => resultScreen(root, id),
  'kept-result': (_, id) => { replaceRoute('#/result/' + id); },
};
function resultScreen(root, id) {
  const game = getFinished(id);
  if (!game) { replaceRoute('#/last-games'); return; }
  return gameView(game.mode)(root, id, true);
}
const root = document.getElementById('root');
let cleanup, shown, latest = 0;

// Hash routes (#/games/letters, #/game/<id>) so the Android back button and Alt+← walk the screens.
async function render(navigated = true) {
  const [name, param, code] = location.hash.replace(/^#\/?/, '').split('/');
  const mine = ++latest;
  if (navigated) { cleanup?.(); cleanup = null; }
  const refresh = () => render(false);   // same screen again (language / theme / list changed): no fade, no scroll jump
  const resume = name === 'game' && root.querySelector('.save-resume[aria-busy=true]');
  const resumeFrom = resume && resume.hash === location.hash ? shown : null;
  let done;
  try {
    done = await (ROUTES[name] || menu)(root, param, refresh, code);
  } catch (error) {
    if (!document.documentElement.dataset.ready && !resumeFrom) throw error;
    window.LXDiagnostics?.record('internal', 'render_failed');
    if (mine !== latest) return;
    if (resumeFrom) {
      console.error(error);
      if (location.hash === resume.hash) replaceRoute(resumeFrom);
    } else {
      root.innerHTML = `<div class="app">${topbar({ left: backLink('#/') })}<main class="main">
        <p role="alert">${t('screen.loadFailed')}</p>
        <button type="button" class="btn btn-primary">${t('ota.retry')}</button>
      </main></div>`;
      root.querySelector('main button').addEventListener('click', () => render());
    }
    return;
  }
  // A screen may await its word data (~1.3 s for Polish). If the player navigated on meanwhile, this
  // render lost the race: undo it rather than leaving its timer running over somebody else's screen.
  if (mine !== latest) return done?.();
  if (navigated) cleanup = done;
  paintClock();
  fitAll(root);
  if (navigated && shown !== location.hash) {
    root.scrollTo(0, 0);
    root.firstElementChild?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: 'ease-out' });
  }
  shown = location.hash;
}

setLang(settings.lang);
applyTheme();
applyTileLook();
applyButtonSize();
applyTextSize();
applyLettersContrast();

// A phone keyboard eats about half the screen, and that is the state the game is played in. When the
// viewport is short AND something is focused, the document is marked so the game screen can compact
// itself (css: [data-kb]). Both Android keyboard modes are covered: if the WebView resizes, innerHeight
// shrinks; if it pans, visualViewport.height shrinks. Either way the visible box is what is measured.
const KEYBOARD_BELOW = 560;
function keyboardCheck() {
  const height = window.visualViewport?.height ?? window.innerHeight;
  const typing = document.activeElement?.matches?.('input, textarea') ?? false;
  const keyboard = typing && height < KEYBOARD_BELOW;
  const html = document.documentElement;
  html.toggleAttribute('data-kb', keyboard);
  // Dynamic viewport units handle normal resizes. Some keyboards only shrink the visual viewport.
  if (keyboard && height < window.innerHeight) html.style.setProperty('--vvh', height + 'px');
  else html.style.removeProperty('--vvh');
}
keyboardCheck();
for (const event of ['focusin', 'focusout', 'resize', 'orientationchange']) window.addEventListener(event, keyboardCheck);
window.visualViewport?.addEventListener('resize', keyboardCheck);

// Esc uses the top bar's Back behavior. It listens on the document, so anything
// that consumes Esc first (the autocomplete, renaming a game) stops it with stopPropagation().
// Each mode has its own games list, so "up" from a new game or a game is that mode's list. A game
// that has just ended is no longer saved, so its mode is read off the screen instead.
const PARENT = { whatsnew: () => '#/settings', games: () => '#/', stats: () => '#/', achievements: () => '#/', settings: () => '#/', collection: () => '#/', online: () => '#/games/tiles', join: () => '#/online', host: () => '#/online',
  'last-games': () => '#/', result: () => '#/last-games',
  new: mode => ['letters', 'connect', 'tiles'].includes(mode) ? '#/games/' + mode : '#/games/guess',
  game: () => document.querySelector('[data-screen=letters]') ? '#/games/letters'
    : document.querySelector('[data-screen=connect]') ? '#/games/connect'
      : document.querySelector('[data-screen=tiles]') ? '#/games/tiles' : '#/games/guess' };
const guardedBack = fallback => confirmLeaveLinkedGame(() => back(fallback)) || back(fallback);
function backFromRoute() {
  const [name, param] = location.hash.replace(/^#\/?/, '').split('/');
  return guardedBack(root.querySelector('.topbar a.game-back')?.hash || PARENT[name]?.(param));
}
window.LXNavigationBack = backFromRoute;
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !e.defaultPrevented) backFromRoute();
});
root.addEventListener('click', e => {
  if (e.defaultPrevented || e.button !== 0 || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  const link = e.target.closest('a[href^="#/"]');
  if (!link) return;
  const { hash } = link;
  if (link.matches('.game-back')) {
    e.preventDefault();
    guardedBack(hash);
  } else if (link.matches('.save-exit, .tl-exit')) {
    e.preventDefault();
    const leave = () => exitGame(hash);
    if (!confirmLeaveLinkedGame(leave)) leave();
  } else if (hash !== location.hash && confirmLeaveLinkedGame(() => { location.hash = hash; })) {
    e.preventDefault();
  }
});
async function start() {
  // First paint happens only when the bundled fonts are ready: no fallback-font frame, no layout shift.
  await Promise.all(['800 1em "Barlow Condensed"', '700 1em "Barlow Condensed"', '400 1em Inter', '500 1em Inter', '600 1em Inter']
    .map(font => document.fonts.load(font)));
  window.LXStartup?.step('Fonts loaded');
  // Android may close the page while Lexling is in the background (memory): back within half an hour, the screen it was on
  // opens again instead of the menu (owner, 2026-09-27: "you get teleported to the main menu"). A game joined on another
  // phone lives in memory only: its Join screen then, and the host puts the phone straight back in its seat.
  const BACK = 'wg.back';
  const pageVisibility = () => document.documentElement.classList.toggle('page-hidden', document.hidden);
  pageVisibility();
  document.addEventListener('visibilitychange', () => {
    pageVisibility();
    if (document.visibilityState !== 'hidden') return;
    const [name, id] = location.hash.replace(/^#\/?/, '').split('/');
    const g = name === 'game' ? getSave(id) : null;
    try { localStorage.setItem(BACK, JSON.stringify({ hash: g?.live ? '#/join/' + (g.link?.kind ?? 'bt') : location.hash, at: Date.now() })); } catch { /* storage off */ }
  });
  if (!location.hash || location.hash === '#/') {
    try {
      const b = JSON.parse(localStorage.getItem(BACK) || 'null');
      localStorage.removeItem(BACK);
      const [name, id] = (b?.hash ?? '').replace(/^#\/?/, '').split('/');
      if (b?.hash && Date.now() - b.at < 30 * 60000 && (name !== 'game' || getSave(id))) {
        history.replaceState(history.state, '', b.hash);
      }
    } catch { /* nothing to go back to */ }
  }
  recordRoute(false);
  window.addEventListener('hashchange', e => {
    recordRoute(true, new URL(e.oldURL).hash);
    render();
  });
  await render();
  const languageReady = settings.langChosen ? Promise.resolve() : new Promise(resolve => {
    chooseFirstLanguage(() => resolve(render(false)));
  });
  window.LXStartup?.step('First screen drawn');
  // The desktop wrapper keeps its window hidden until this appears (no half-drawn first frame), and the
  // build's self-test compares it with the version it packaged.
  document.documentElement.dataset.ready = VERSION;
  window.LXStartup?.finish();
  watchResize(root);
  watchScrollFades(root);
  // a newer version: looked for on opening, and on coming back to the app (update.js - not more than every few minutes)
  cleanUpdate();
  startPlaytime();   // the time on screen, and the play-time reminder (Settings)
  checkUpdate();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkUpdate(); });
  await languageReady;
  await otaSetupReady();
  chooseFirstName();
}

start().catch(error => window.LXStartup?.fail(error));
