import { replaceRoute } from './navigation.js';
// The Letters game screen - markup from handoff-letters/game-letters.html (playing) and
// game-letters-end.html (won / lost / gave up), with the dummy text replaced by t(...) and live data.
// The on-screen keyboard and editing a tile are design v4 ("Lexling Letters Keyboard").
import { t, plural, esc, languageName } from './i18n.js';
import { settings, getSave, getFinished, putSave, recordLettersMove, recordLettersEnd, playClock, collect } from './store.js';
import { loadWords, resolve } from './engine.js';
import { feedback, typeLetter, eraseLetter, skipTile, keyStates, MARKED, isLetterKey } from './letters.js';
import { UI_ICONS, topbar, backToResults, resultHeading, resultActions, wireKeep, resultHref, practiceBadge, saveExitButton, TILE, outcome, gameOptionsButton, wireGameOptions, meaningButton, gameTitle } from './ui.js';
import { fitAll } from './fit.js';
import { playCue } from './sound.js';
import { offensive } from './offensive.js';
import { bump, recordAchievementEnd } from './achievements.js';

const KEY_BUBBLE_MS = 120;   // how long a key's letter bubble stays after the finger lifts
const BACK_HOLD_MS = 500;    // holding backspace this long clears the word

const ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
// A row of its own in a Polish game that allows them. A game that does not has neither the letters in the
// word nor the keys to type them: no using them to your advantage either (owner, 2026-09-25).
const PL_ROW = 'ąćęłńóśźż';
const LEFT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 19-7-7 7-7"></path><path d="M19 12H5"></path></svg>';
const RIGHT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"></path><path d="m12 5 7 7-7 7"></path></svg>';
const BACKSPACE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 5a2 2 0 0 0-1.344.519l-6.328 5.74a1 1 0 0 0 0 1.481l6.328 5.741A2 2 0 0 0 10 19h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2z"></path><path d="m12 9 6 6"></path><path d="m18 9-6 6"></path></svg>';

export async function lettersGameScreen(root, id, archived = false) {
  const game = archived ? getFinished(id) : getSave(id);
  const m = !archived && game && await loadWords(game.lang);
  if (location.hash !== (archived ? resultHref(id) : '#/game/' + id)) return;
  if (!archived && !m) { replaceRoute('#/games/letters'); return; }
  const n = game.len;
  const tries = game.tries || '∞';           // 0 = unlimited
  const playing = () => game.status === 'playing';
  let bad = false;                           // the row was sent short: outlined red until the next key
  // The row being typed: one letter or '' per tile - it can have gaps, because a tapped tile can be
  // emptied or overwritten out of order. `sel` = the tile the player tapped to edit, or null.
  let cur = Array(n).fill(''), sel = null;
  const revealMs = Math.min(30, 300 / n) * (n - 1) + 180;   // = the row's colour reveal (app.css)
  const marksOn = game.lang === 'pl' && game.marks;   // Polish letters allowed: in the word, and on the keyboard
  // No hints in this game (owner, 2026-09-25: it is not endless - run out of tries and it is over, so nobody gets
  // stuck). Saves from 0.28.2-0.33.3 may still carry `hinted`; it is ignored.

  root.innerHTML = `<div class="app" data-screen="letters"${!archived && game.link ? ` data-linked-game="${esc(id)}"` : ''}>
  ${archived ? topbar({ left: backToResults(), right: gameTitle(game, true) }) : ''}
  <main class="main"></main>
</div>`;
  const app = root.firstElementChild, main = app.querySelector('main');
  // the phone's own keyboard: a Letters choice, so in its options (owner, 2026-09-26) - read at each tap, nothing to repaint
  if (!archived) wireGameOptions(root, 'letters', {
    lookExtras: [['phoneKb', t('set.phoneKb'), t('set.phoneKbDesc')], ['lettersContrast', t('set.lettersContrast'), '']],
    focusTarget: '.lt-board',
    onGiveUp: () => playing() && finish('gaveup'),
  });
  const $ = sel => main.querySelector(sel);
  const refit = () => fitAll(root);
  let board, sink, kb;

  // ── rows ──
  const tiles = (cls, letters = []) => cls.map((c, i) => `<span class="lt ${c}" style="--i:${i}">${esc(letters[i] ?? '')}</span>`).join('');
  // once the game is over, a tap on a row opens what its word means (during the game a tap belongs to typing)
  const mean = w => playing() ? '' : ` data-mean="${esc(w)}" data-lang="${game.lang}" title="${t('meaning')}"`;
  const past = (w, reveal) => `<div class="lt-row${reveal ? ' reveal' : ''}" style="--n:${n}" aria-label="${esc(w)}"${mean(w)}>${
    tiles(feedback(w, game.secret).map(f => TILE[f]), [...w])}</div>`;
  const blank = () => Array(n).fill('');

  // Only the row being typed is drawn empty, never the tries still to come: with 20 tries those rows
  // ran the screen out of room (owner, 2026-09-25). A new row appears after each guess and grows in,
  // tile by tile - the status row already says how many tries are left.
  function paintBoard(reveal = false) {
    const rows = game.guesses.map((w, i) => past(w, reveal && i === game.guesses.length - 1));
    if (playing()) rows.push(`<div class="lt-row now grow" style="--n:${n}">${tiles(blank())}</div>`);
    // A game that ends without the word shows it where it would have gone - given up or out of tries:
    // one more row, all green, growing in like a new row does (owner, 2026-09-25).
    if (game.status === 'gaveup' || game.status === 'lost') rows.push(`<div class="lt-row grow" style="--n:${n}" aria-label="${esc(game.secret)}"${mean(game.secret)}>${
      tiles(Array(n).fill('hit'), [...game.secret])}</div>`);
    board.innerHTML = rows.join('');
    if (playing()) paintNow();
  }

  // The current row: its letters, the tapped tile ringed (sel), otherwise the caret in the first gap.
  // `put` = the tile a key has just filled, which pops. Enter wakes up when the row is full.
  function paintNow(put = -1) {
    const now = board.querySelector('.lt-row.now');
    if (!now) return;                        // the game has just ended: no row to type into
    now.classList.toggle('bad', bad);
    const gap = cur.indexOf('');
    [...now.children].forEach((el, i) => {
      el.textContent = cur[i];
      el.className = 'lt' + (cur[i] ? ' typed' : '') + (sel === i ? ' sel' : sel === null && i === gap ? ' caret' : '') + (i === put ? ' put' : '');
    });
    kb.querySelector('.enter').classList.toggle('go', gap < 0);
  }

  // What the game has learnt about each letter, on its key (letters.js, keyStates): the tile colours,
  // and a small count when the letter is known to be in the word more than once. `upto` = only the
  // newest guess's letters up to this one; a key that changes gives a small bounce (app.css .key.pop).
  function paintKeys(guesses = game.guesses, upto = Infinity) {
    const { state, count } = keyStates(guesses, game.secret, upto);
    kb.querySelectorAll('[data-k]').forEach(key => {
      const ch = key.dataset.k, was = key.className + key.innerHTML;
      key.classList.remove('hit', 'near', 'miss');
      if (state[ch]) key.classList.add(state[ch]);
      key.innerHTML = esc(ch) + (count[ch] > 1 ? `<span class="n">${count[ch]}</span>` : '');
      if (upto !== Infinity && key.className + key.innerHTML !== was) {
        key.classList.remove('pop');
        void key.offsetWidth;                 // restart the bounce if it is already running
        key.classList.add('pop');
        setTimeout(() => key.classList.remove('pop'), 200);
      }
    });
  }

  // While playing, the grid is the part that scrolls (the screen fits the window): keep it at the
  // newest row, the one being typed.
  const keepDown = () => {
    if (board?.isConnected && playing()) board.scrollTop = board.scrollHeight;
  };

  function say(text, error = false) {
    const msg = $('.msg');
    msg.textContent = text;
    msg.classList.toggle('err', error);
  }

  function paintStatus() {
    const stat = (label, value, bold = true) => `<div class="stat"><span class="eyebrow">${label}</span><span class="num"${bold ? ' style="font-weight:700"' : ''}>${value}</span></div>`;
    $('.status').innerHTML = stat(t('lt.tries'), `${game.guesses.length}<span class="muted" style="font-weight:700"> / ${tries}</span>`, false)
      + stat(t('lt.length'), n, false)
      + stat(t('game.category'), t('cat.' + game.cat))
      + stat(t('game.language'), languageName(game.lang))
      + `<div class="status-actions">${saveExitButton('letters', game.link)}${practiceBadge(game)}${gameOptionsButton()}</div>`;
  }

  // ── typing: the keys on screen, a computer's keyboard, and (with the setting) the phone's own ──
  function press(ch) {
    if (!playing() || revealing) return;
    if (!marksOn && MARKED.test(ch)) return say(t('lt.marksOffNow'), true);
    let at;
    ({ row: cur, sel, at } = typeLetter(cur, sel, ch));
    if (at < 0) return;                      // the row is full and nothing is selected
    playCue('tile');
    bad = false;
    say('');
    paintNow(at);
  }

  function back() {
    if (!playing() || revealing) return;
    ({ row: cur, sel } = eraseLetter(cur, sel));
    bad = false;
    say('');
    paintNow();
  }

  // Holding backspace clears the whole word and puts the caret at its start (owner, 2026-12-08).
  function clearWord() {
    if (!playing() || revealing) return;
    cur = cur.map(() => '');
    sel = null;
    bad = false;
    say('');
    paintNow();
  }

  const select = i => { sel = i; paintNow(); };

  // Space leaves a tile empty and moves on (owner, 2026-09-25; letters.js skipTile) - on screen and on a PC.
  function space() {
    if (!playing() || revealing) return;
    ({ row: cur, sel } = skipTile(cur, sel));
    bad = false;
    say('');
    paintNow();
  }

  // ← / →: the selection one tile along, from the caret when nothing is selected - the keys under the
  // keyboard (owner, 2026-09-25) and a computer's arrow keys.
  function nudge(d) {
    if (!playing() || revealing) return;
    const gap = cur.indexOf(''), from = sel ?? (gap < 0 ? n - 1 : gap);
    select(Math.min(n - 1, Math.max(0, from + d)));
  }

  function paintPlay() {
    // While playing, the screen is exactly the window's height: status on top, the grid in the middle
    // (it scrolls), the keyboard at the bottom (css: .fit, .kbon). The end screen goes back to an
    // ordinary scrolling page. Enter on the keyboard is the one way to send a guess.
    app.classList.add('fit', 'kbon');
    const key = ch => `<button type="button" class="key" data-k="${ch}" aria-label="${ch}">${ch}</button>`;
    const row = (letters, pads = false) => `<div class="kb-row${letters === PL_ROW ? ' pl' : ''}">${pads ? '<span class="pad"></span>' : ''}${
      [...letters].map(key).join('')}${pads ? '<span class="pad"></span>' : ''}</div>`;
    main.innerHTML = `<div class="status"></div>
    <div class="play">
      <p class="msg help" role="status" aria-live="polite"></p>
      <div class="lt-board" role="grid" tabindex="-1" aria-label="${t('game.guesses')}"></div>
      <div class="kb" role="group" aria-label="${t('kb.label')}">
        ${marksOn ? row(PL_ROW, true) : ''}${row(ROWS[0])}${row(ROWS[1], true)}
        <div class="kb-row"><button type="button" class="key wide enter" data-act="enter" aria-label="${t('kb.enter')}" title="${t('kb.enter')}">${UI_ICONS.enter}</button>${
          [...ROWS[2]].map(key).join('')}<button type="button" class="key wide" data-act="back" aria-label="${t('kb.backspace')}">${BACKSPACE}</button></div>
        <div class="kb-row"><button type="button" class="key wide space" data-act="space">${t('kb.space')}</button><button type="button" class="key wide" data-act="left" aria-label="${t('kb.left')}">${LEFT}</button><button type="button" class="key wide" data-act="right" aria-label="${t('kb.right')}">${RIGHT}</button></div>
      </div>
      <input class="sink" type="text" inputmode="text" enterkeyhint="go" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" maxlength="${n}" aria-label="${t('game.inputAria')}">
    </div>`;
    board = $('.lt-board');
    sink = $('.sink');
    kb = $('.kb');
    paintStatus();
    paintBoard();
    paintKeys();

    // A key acts on pointer-down, at once. preventDefault keeps the focus where it is, so no key ever
    // opens the phone's keyboard - and when the phone's keyboard is open, using the keys on screen
    // closes it (owner, 2026-09-25). The key looks pressed, with its letter above the finger, only while held.
    const act = keyEl => {
      if (document.activeElement === sink) sink.blur();
      const act = keyEl.dataset.act;
      if (act === 'enter') submit();
      else if (act === 'back') back();
      else if (act === 'space') space();
      else if (act === 'left' || act === 'right') nudge(act === 'left' ? -1 : 1);
      else press(keyEl.dataset.k);
    };
    kb.addEventListener('pointerdown', e => {
      const keyEl = e.target.closest('button');
      if (!keyEl) return;
      e.preventDefault();
      clearTimeout(keyEl.upTimer);
      keyEl.classList.add('down');
      keyEl.setPointerCapture(e.pointerId);
      // the letter bubble stays a moment after release (owner, 2026-12-08: it vanished too abruptly)
      const hold = keyEl.dataset.act === 'back' ? setTimeout(clearWord, BACK_HOLD_MS) : 0;
      keyEl.addEventListener('lostpointercapture', () => {
        clearTimeout(hold);
        keyEl.upTimer = setTimeout(() => keyEl.classList.remove('down'), KEY_BUBBLE_MS);
      }, { once: true });
      act(keyEl);
    });
    // a key reached with Tab and pressed with Enter / Space arrives as a click with no pointer
    kb.addEventListener('click', e => { if (e.detail === 0 && e.target.closest('button')) act(e.target.closest('button')); });

    // Tapping a tile of the row being typed selects it (tap it again to let go); a tap between the
    // tiles picks the nearest one. With the "phone keyboard" setting on, the tap opens the phone's
    // keyboard instead, to type with (owner, 2026-09-25).
    board.addEventListener('click', e => {
      const now = e.target.closest('.lt-row.now');
      if (!now || !playing()) return;
      e.stopPropagation();
      if (settings.phoneKb) { sink.blur(); sink.focus(); return; }
      let i = [...now.children].indexOf(e.target.closest('.lt'));
      if (i < 0) {
        const x = e.clientX, boxes = [...now.children].map(el => el.getBoundingClientRect());
        i = boxes.reduce((best, b, k) => Math.abs(x - (b.left + b.right) / 2) < Math.abs(x - (boxes[best].left + boxes[best].right) / 2) ? k : best, 0);
      }
      select(sel === i ? null : i);
    });
    // a tap anywhere else lets the selection go, and closes the phone's keyboard as Android does
    main.addEventListener('click', e => {
      if (!playing() || e.target.closest('.kb, button, a')) return;
      if (sel !== null) select(null);
      sink.blur();
    });

    // The phone's keyboard types into the hidden field, which then IS the row - letters from the left,
    // as the game always worked. Opening it gathers the row's letters into the field (and lets go of
    // any selection); the field is not rewritten while the keyboard composes, which would break it.
    sink.addEventListener('focus', () => {
      sel = null;
      sink.value = cur.filter(Boolean).join('');
      cur = [...sink.value, ...blank()].slice(0, n);
      paintNow();
    });
    sink.addEventListener('input', () => {
      // letters only, never more than the word holds. Case is left alone - rewriting the field while
      // the phone keyboard is composing a word breaks it - and is dropped when the guess is read.
      const clean = [...sink.value].filter(ch => isLetterKey(ch) && (marksOn || !MARKED.test(ch.toLowerCase()))).slice(0, n).join('');
      if (clean !== sink.value) sink.value = clean;
      const next = [...clean.toLowerCase(), ...blank()].slice(0, n);
      if (next.some((ch, i) => ch && ch !== cur[i])) playCue('tile');
      cur = next;
      bad = false;
      say('');
      paintNow();
    });
    sink.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); submit(); }
      // the caret always sits at the end, where the boxes draw it
      else if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) e.preventDefault();
    });
    refit();
    keepDown();
  }

  // A computer's keyboard always types, whatever the setting: letters, Backspace, Enter, Space; Esc lets a
  // selection go (and only then leaves the screen, main.js); the arrows move the selection.
  function onKey(e) {
    if (!playing() || e.defaultPrevented || !app.isConnected || document.activeElement === sink) return;
    if (e.target.closest?.('input, textarea')) return;
    if ((e.key === 'Enter' || e.key === ' ') && e.target.closest?.('button, a')) return;   // a focused button presses itself
    // AltGr (Polish letters on Windows) reports Ctrl + Alt; any other shortcut is not typing
    if (e.metaKey || ((e.ctrlKey || e.altKey) && !e.getModifierState?.('AltGraph'))) return;
    if (isLetterKey(e.key)) { e.preventDefault(); press(e.key.toLowerCase()); }
    else if (e.key === 'Backspace') { e.preventDefault(); back(); }
    else if (e.key === 'Enter') { e.preventDefault(); submit(); }
    else if (e.key === ' ') { e.preventDefault(); space(); }
    else if (e.key === 'Escape' && sel !== null) { e.preventDefault(); select(null); }
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); nudge(e.key === 'ArrowLeft' ? -1 : 1); }
  }

  let revealing = false;
  function submit() {
    if (!playing() || revealing) return;
    const word = cur.join('');
    const k = cur.filter(Boolean).length;
    sel = null;                              // sending the row ends any editing
    if (k < n) {
      playCue('rejected');
      bad = true;
      paintNow();
      return say(t('lt.needN', { n, letters: plural(n, 'lt.letters'), k }), true);
    }
    // a word the list places under a base word, or a stand-alone dictionary form (pasę, poszedłem)
    // ...and never a slur or a vulgar word (owner, 2026-09-25): those get the same answer as a non-word
    if ((!resolve(m, word) && !m.extra.has(word)) || offensive(m, word)) { playCue('rejected'); paintNow(); return say(t('lt.unknown', { w: word }), true); }
    if (game.guesses.includes(word)) {
      playCue('rejected');
      cur = blank();
      sink.value = '';
      paintNow();
      return say(t('lt.already', { w: word }), true);
    }
    game.guesses.push(word);
    recordLettersMove(game, word);
    collect('letters', game.lang, word, game);
    cur = blank();
    sink.value = '';
    say('');
    const won = word === game.secret;
    const out = !won && game.tries && game.guesses.length >= game.tries;
    // decided before drawing, so a winning row is not followed by an empty one while it colours in
    if (won || out) game.status = won ? 'won' : 'lost'; else putSave(game);
    paintStatus();
    paintBoard(true);
    keepDown();
    refit();
    // Each key takes its colour together with its tile, letter by letter as the row colours in (owner,
    // 2026-09-25) - never before its tile, so the keyboard gives nothing away - with a small bounce.
    const step = Math.min(30, 300 / n);     // = the row's reveal, tile after tile (app.css .lt-row.reveal)
    for (let i = 0; i < n; i++) setTimeout(() => { if (kb.isConnected) paintKeys(game.guesses, i); }, i * step);
    if (won || out) finish(game.status, true); else playCue('accepted');
  }

  // The result is recorded at once; the end card waits for the last row to finish colouring in.
  function finish(status, afterReveal = false) {
    game.status = status;
    recordLettersEnd(game);
    if (status === 'won' || status === 'lost') bump('letters.finished', 1, game);
    recordAchievementEnd(game, 'letters');
    const cue = status === 'won' ? 'win' : 'loss';
    if (afterReveal) playCue('accepted', cue); else playCue(cue);
    if (!afterReveal) return paintEnd();
    revealing = true;
    setTimeout(() => { if (app.isConnected) paintEnd(status === 'won'); }, revealMs);
  }

  function celebrateWin() {
    main.querySelector('.outcome').classList.add('lt-win-pulse');
    const confetti = document.createElement('div');
    confetti.className = 'lt-confetti';
    confetti.setAttribute('aria-hidden', 'true');
    // A little jitter in each part of the viewport keeps the burst spread across the screen.
    confetti.innerHTML = Array.from({ length: 48 }, (_, i) => {
      const x = (i % 8 + Math.random()) * 12.5, y = (Math.floor(i / 8) + Math.random()) * (100 / 6);
      const dx = (x - 50) * .22, dy = (y - 40) * .22 + 6;
      const spin = Math.round(Math.random() * 360 - 180), delay = Math.round(Math.random() * 90);
      return `<i style="left:${x}%;top:${y}%;--dx:${dx}vw;--dy:${dy}vh;--spin:${spin}deg;animation-delay:${delay}ms"></i>`;
    }).join('');
    app.append(confetti);
    setTimeout(() => confetti.remove(), 650);
  }

  function paintEnd(freshWin = false) {
    const won = game.status === 'won', g = game.guesses.length, dot = '<span class="dot">·</span>';
    // first the banner - what happened, big, in green or red - then the word and the numbers in a card
    const head = outcome(won, t(won ? 'end.won' : game.status === 'lost' ? 'end.lost' : 'end.gaveUp'),
      `${g}/${tries}`, t('lt.tries'));   // the tries used, however it ended - never X (owner)
    // the category the game was played in, next to the word it hid
    const facts = [`<span>${t('game.endCat')} <b>${t('cat.' + game.cat)}</b></span>`, `<span>${t('end.level')} <b>${t('diff.' + (game.diff ?? 'normal'))}</b></span>`,
      `<span><b>${g}</b> ${plural(g, 'n.guesses')}</span>`];
    const saved = archived ? game : getFinished(id);
    const card = `<div class="card result ${won ? 'won' : 'lost'}">
      ${resultHeading(won ? 'end.wordWon' : 'end.wordLost', saved)}
      <p class="display">${esc(game.secret)}</p>
      <div class="result-stats">${facts.join(dot)}</div>
      ${meaningButton(game.secret, game.lang)}
      ${archived ? '' : resultActions('#/new/letters')}
    </div>`;
    app.classList.remove('fit', 'kbon');
    main.innerHTML = `${head}${card}<div class="lt-board" role="grid" aria-label="${t('game.guesses')}"></div>`;
    if (freshWin && !matchMedia('(prefers-reduced-motion: reduce)').matches) celebrateWin();
    wireKeep(main, saved);
    board = $('.lt-board');
    paintBoard();
    root.scrollTo({ top: 0, behavior: 'smooth' });
    refit();
  }

  if (playing()) paintPlay(); else paintEnd();
  if (archived) return;
  window.addEventListener('resize', keepDown);
  window.visualViewport?.addEventListener('resize', keepDown);
  document.addEventListener('keydown', onKey, true);   // before main.js's Esc-goes-back: Esc first lets a selection go
  const stop = playClock(app, game);
  return () => {
    window.removeEventListener('resize', keepDown);
    window.visualViewport?.removeEventListener('resize', keepDown);
    document.removeEventListener('keydown', onKey, true);
    stop();
  };
}
