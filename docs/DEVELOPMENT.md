# Lexling for developers

How Lexling is built, tested and packaged. What the game is: [README](../README.md).

- The whole game is one HTML/JS web app in `app/`, with no build step and no dependencies. On Windows it runs in a
  native window (**pywebview / WebView2**); on Android the same app is packaged with **Capacitor**.
- Four games: **Guess**, **Letters**, **Connect** and **Tiles**, in Polish and English (interface and words are chosen
  separately).
- Closeness in Guess comes from **word embeddings** (precomputed fastText vectors) shipped as a compact binary file:
  60 000 Polish and 41 158 English words. The scoring and all word lists are offline.
- `CHANGELOG.md`, `PLAN.md` and `DESIGN.md`, which some code comments mention, are working documents kept out of the
  repository.

## Run it

Needs only Node.js. From the project folder:

```bash
node tools/serve.mjs
```

then open http://127.0.0.1:5173. (A server is required — ES modules and `fetch()` don't work from `file://`.) In a
browser, Tiles offers only the internet connection; Nearby and Bluetooth are Android plugins.

## Tests

```bash
npm install
npm test
```

runs every `tools/test-*.mjs`. One at a time: `node tools/test-letters.mjs`, `node tools/test-connect.mjs` and
`node tools/test-tiles.mjs` check the rules against the real word data, `node tools/test-session.mjs` the online games'
protocol. The Android update code has Kotlin tests in `android/core/` and `android/app/src/test/`.
`node tools/bot-strength.mjs` measures how strongly each Tiles computer level plays.

## Install on Windows / ship an update

```powershell
& ".\scripts\build.ps1"
```

produces `build\LexlingSetup.exe` (~3 minutes; published as `LexlingSetup-X.Y.Z.exe`). Run it: it installs for your account only (no
admin prompt) into `%LOCALAPPDATA%\Programs\Lexling`, adds Start-menu and desktop shortcuts and an
"Apps & features" entry. **The same exe is the updater**: run a newer one and it offers *Update*
and replaces the program in place. Saved games and statistics live in
`%LOCALAPPDATA%\Lexling` — outside the program folder — so updates never touch them; uninstalling
keeps them unless you tick the box.

During every build the script starts the freshly built game hidden and refuses to package it
unless it boots with the right version, its fonts work, saves are writable and both languages'
word data loads. To bump the version, change it in `app/js/version.js` only.

The build needs Python with `pywebview` and `pyinstaller`, in `.venv` in this folder:

```powershell
python -m venv .venv ; .venv\Scripts\pip install pywebview pyinstaller pillow
```

## Build the Android APK

```powershell
& ".\scripts\build-android.ps1"             # build\Lexling-release.apk, signed with Lexling's key
& ".\scripts\build-android.ps1" -Install    # …and push it to a connected phone
& ".\scripts\build-android.ps1" -DebugBuild # build\Lexling-debug.apk, signed with the debug key
```

**The release key.** The APK is signed with Lexling's own key (since 0.22.5; releases carry it),
which lives outside the repository; `android/keystore.properties` (git-ignored, never commit it) says
where it is and holds its password. **Back up both the key file and the password.** Android installs an update only over an app
signed with the same key: without them no update can ever be signed again, and every player would
have to uninstall — losing their saves — to move to a newly signed Lexling. Without the file the script
stops (an unsigned APK cannot be installed); `-DebugBuild` still works.

Needs the Android SDK (`%LOCALAPPDATA%\Android\Sdk`) and Android Studio's bundled JDK 21 — the script
points at both, so neither has to be on PATH — plus `npm install` once for the Capacitor CLI. The APK
wraps the same `app/` folder as the desktop build, bundled for older Android WebViews
(`scripts/build-web.mjs`) and synced into `android/` by `scripts/ota-prepare-android.mjs`.

On Linux: `npm run android:debug` (debug APK) or `npm run android:release` (signed; release passwords from the
environment variables named in `ota.config.json`, or the key's properties file).

**Live updates (Android).** The Android app downloads only the changed files of a new Lexling version and starts
it on the next launch, with a signed list of files (Ed25519; the private key stays outside the repository, the
public one is `keys/public-key.b64`) and an automatic way back if a version doesn't start. App identity, update
addresses and keys are set in `ota.config.json`; `npm run android:ota:bundle` / `android:ota:shell` prepare an
update, `android:ota:publish` uploads it to the fixed `channel` / `shell-channel` pre-releases. Normal releases
keep **Latest** for the Windows installer, fresh installs and older APKs. Windows keeps its installer updates.

The app runs on Android 8 (API 26) and newer.

## Updates inside the app

- **Windows:** the app asks GitHub for the latest release when it opens and when you come back to it. A newer one shows
  on the menu; closing the notice hides it until Lexling next starts. Lexling downloads `LexlingSetup-X.Y.Z.exe`, starts it
  and closes. A failed download offers *Try again* or *GitHub*.
- **Android:** live updates and app updates come through the two update channels described above. The player chooses how
  often to check, what downloads by itself, and the size limits for Wi-Fi and mobile data. An app update goes to
  Android's installer, which the first time asks to let Lexling install apps.
- New X.Y versions wait two hours before they are offered (a setting); fixes to the installed X.Y come at once.

## Tiles on several devices

Three connections, behind one interface in `app/js/net.js`:

| Connection | Where | How |
|---|---|---|
| Nearby | Android | Google's Nearby Connections (Bluetooth and Wi-Fi together, no pairing); needs Google Play services |
| Bluetooth | Android | `BluetoothLinkPlugin`, up to 8 players |
| Internet | Android and Windows | WebSockets through Lexling's Cloudflare Worker |

The local-network plugin (`LanLinkPlugin`) is no longer offered for new games; it stays so that older saved games can be
opened again.

The host's device keeps the game, commits every move and relays it to the others; each device saves the round it
received. A returning device and the host prove that they share the saved seat's key (HMAC-SHA256 with fresh nonces).
While a device is away the others play on, and only its own turn waits. The host can skip a move, make a player give up
or end the game. `PROTOCOL` and `MIN_VERSION` in `app/js/session.js` say which versions can play together; raise them only
when the messages or the rules change.

**The internet room.** Choose **Tiles → Play online → Internet → Host a game**. The room has a six-digit code, including any
leading zero. Guests choose **Join a game** and type the code or scan the QR; the host lets each of them in or refuses.
The Worker is deployed separately. Its public origin is in `app/js/online-config.js`. For local development, set
`window.__lexlingRelay` to the loopback origin of the Worker before opening the room screen. The server keeps room access
and delivery information for up to 24 hours. Moves and game history are saved on the devices. Closing the host's app frees
its connection; opening a recent save can reopen its room with the same code. A room that has expired gets a new code.

## Saves, statistics and reports

- Everything the player owns is in `localStorage` (`app/js/store.js`): settings, up to 20 unfinished games per mode,
  finished games and statistics. The wrappers keep that storage outside the program folder.
- Every game keeps its own record from its first move, so leaving or deleting a game keeps its numbers. A game with no
  move made does not count. Games played with help (hints, undo, best move shown, a word chosen by a friend) are marked as
  practice and stay out of records and averages. Numbers from before 0.60.0 cannot be split that way; they are kept, not
  mixed in.
- **Backup** (Settings → Technical support / Advanced) writes a compressed `.lexling` file with an integrity check. From an
  edited file only the settings are restored.
- **Diagnostic reports** (`app/js/diagnostics.js`) are off by default. A report holds a random report id, a category and
  code from a fixed list, the HTTP status for network errors, the app version, the time and a repeat count. Unsent reports
  are dropped after seven days.
- **Word meanings** (`app/js/meaning.js`) are fetched from Wiktionary on request and kept in memory for the session; the
  dictionary button opens sjp.pl or Wiktionary in the browser.

## Rebuilding the word data

`app/data/` is generated — never edit it by hand. It only needs rebuilding after changing
something in `tools/` (most likely the never-secret list or the category examples in
`tools/seeds.mjs`):

```bash
node tools/build-data.mjs
```

Takes ~2 minutes and prints a report (category samples, weakest category members, most generic
words, sanity checks such as *pies (dog) → kot (cat) close, śruba (screw) far*). It needs:

- `tools/raw/cc.pl.300.vec.gz` and `tools/raw/cc.en.300.vec.gz` (2.6 GB, git-ignored) from
  https://dl.fbaipublicfiles.com/fasttext/vectors-crawl/ ;
- LibreOffice installed with the Polish and English dictionaries (default location
  `C:/Program Files/LibreOffice/share/extensions/`, override with the `WG_DICTS` variable).

Tiles has word files of its own, `app/data/<lang>/tiles.bin` (a word graph, `app/js/dawg.js`), built from
two word-game lists by `node tools/build-tiles-words.mjs` (~20 s). It needs, in `tools/raw/tiles/` (git-ignored):
`slowa.txt` from sjp.pl's "słownik do gier" (word-games dictionary; https://sjp.pl/sl/growy/ - unzip `sjp-YYYYMMDD.zip`) and
`enable1.txt` (https://raw.githubusercontent.com/dolph/dictionary/master/enable1.txt), plus the LibreOffice
dictionaries above (to leave out every form of a slur or vulgar word).

`app/data/<lang>/pool.json` - the words Letters, Connect and Guess never hide (not in the word-game list, plain English,
abbreviations riding on a real word) and the words let back in (gra, muzyka) - is built by
`node tools/build-pool-fix.mjs` from the same `slowa.txt`, sjp.pl's inflection list `tools/raw/tiles/odm.txt`
(https://sjp.pl/sl/odmiany/ - unzip `sjp-odm-YYYYMMDD.zip`) and `tools/raw/cc.pl.tokens.txt`.

`app/data/<lang>/spoken.txt` - the Tiles words people really say, most said first, which the computer's levels below Hard
keep to - is built by `node tools/build-spoken.mjs` (after the Tiles word files); it downloads FrequencyWords' subtitle
lists into `tools/raw/spoken/` itself.

`app/data/<lang>/tiles-familiar.bin` - the shorter "Familiar words" list for Tiles - is built by
`node tools/build-familiar-words.mjs`, then `node tools/build-familiar-lemmas.mjs` for Polish; the downloads they need
are named at the top of each script. `tools/familiar-block-pl.txt` lists the Polish spellings left out;
`node tools/apply-familiar-block.mjs` applies that list to the shipped file without the raw sources.

## Data sources & licences

The shipped word data is *derived from* these sources. The app lists them under Settings → About the game / Licences;
the full notices are in `app/data/` (`familiar-sources.txt`, `SCOWL-Copyright.txt`, `Polimorf-Copyright.txt`) and
`app/licenses/`. Not legal advice; check the terms before selling.

| Source | Used for | Licence |
|---|---|---|
| fastText `cc.pl.300` / `cc.en.300` (Facebook AI Research) | word vectors | CC BY-SA 3.0 — attribution + share-alike |
| sjp.pl Polish Hunspell dictionary (M. Futrega) | Polish words + inflection | GPL / LGPL / MPL / Apache 2.0 / CC SA (your choice) |
| SCOWL `en_US` Hunspell dictionary | English words + inflection | permissive (BSD-like), attribution |
| WordNet-based LibreOffice thesaurus | English parts of speech | WordNet licence (permissive, attribution) |
| SJP.PL "słownik do gier" (word-games dictionary, sjp.pl) | Tiles: Polish words (`app/data/pl/tiles.bin`; changed: slurs and vulgar words left out) | GPL 2 or CC BY 4.0 — we use CC BY 4.0: attribution |
| ENABLE word list | Tiles: English words (`app/data/en/tiles.bin`) | public domain |
| SJP.PL "odmiany" (sjp.pl inflection list) | Letters / Connect: which words are base words (`app/data/pl/pool.json`) | GPL 2, LGPL 2.1, Apache 2.0 or CC BY 4.0 — we use CC BY 4.0: attribution |
| FrequencyWords (Hermit Dave), from OpenSubtitles 2018 | Tiles: the words people say, for the computer's levels (`app/data/<lang>/spoken.txt`) | CC BY-SA 4.0 — attribution + share-alike |
| Polimorf 20261115 (Morfeusz / SGJP) | Tiles: base forms for the Polish "Familiar words" list (`app/data/pl/tiles-familiar.bin`) | BSD 2-clause |
| NKJP 1-grams (Institute of Computer Science, Polish Academy of Sciences) | Tiles: corpus counts used to choose the Polish familiar words; no corpus text ships | CC BY |
| SCOWL 2020.12.07, size ≤ 60 (Kevin Atkinson and contributors) | Tiles: the English "Familiar words" list (`app/data/en/tiles-familiar.bin`) | permissive, notices kept |
| Wiktionary | word meanings, fetched when a player asks for one; nothing ships | CC BY-SA |
| Barlow Condensed, Inter | fonts | SIL OFL (licence files in `app/fonts/`) |
| [Google Noto Emoji](https://github.com/googlefonts/noto-emoji/tree/v2.042/svg) | Tiles reactions | Apache-2.0 ([licence](../app/img/reactions/LICENSE.txt)) |
| ambientCG, 3D Textures, Poly Haven | Tiles board textures ([list](../app/licenses/board-textures.txt)) | CC0 1.0 |
| Phosphor Icons, fflate, qrcode-generator | an icon, backup compression, QR codes | MIT (`app/licenses/`) |
| jsQR | reading QR codes | Apache-2.0 ([notices](../app/licenses/qr.txt)) |
| fast-sha256 | checks of backup files and saved seats | Unlicense |

The familiar-word graphs are distributed under CC BY-SA 4.0, with the SJP, NKJP and SCOWL notices kept.

## The rename (0.18.0)

The app was called **WordGuess** until 0.18.0. On Windows, installing Lexling over WordGuess is an
ordinary update: the setup recognises the old install, removes the old program and shortcuts, and
moves the saves folder `%LOCALAPPDATA%\WordGuess` to `%LOCALAPPDATA%\Lexling` whole (the game does
the same on its first start, whichever comes first). On Android the app ID changed to
`com.husarp.lexling`, so Android sees a new app: it installs next
to the old one, and games saved in the old app do not carry over. The GitHub repository moved to
`Husarp/lexling`; GitHub forwards the old address, so older versions' update check still works.

## Project layout

```
app/                the game itself — single-page app, no build step, no dependencies
  index.html        shell: no-flash boot (page colour + theme before first paint, fonts preloaded)
  css/app.css       design tokens, shared styles and per-screen styles
  js/boot.js        first code to run: saved look, startup checks · js/compat.js  gaps in older WebViews
  js/main.js        boot + hash router (#/games, #/game/<id> … so Back works on Android)
  js/navigation.js  Back and the menu fallback
  js/screens.js     menu, game lists, new game (all modes), joining, statistics, collection, settings
  js/setup-picker.js, js/player-icons.js, js/player-icon-picker.js, js/board-material.js   parts of those screens
  js/engine.js      word data loading, rank scoring, form→lemma, autocomplete, secret picking
  js/game.js        the Guess game screen (input, autocomplete, guess boxes, history, win / give-up)
  js/letters.js     Letters rules: feedback, the keyboard, which words can be hidden · js/letters-game.js  its screen
  js/connect.js     Connect rules: the crossword and the circle · js/connect-game.js  its screen
  js/tiles.js       Tiles rules: the boards, letter sets, bag and racks, checking and scoring a move, the end
  js/tiles-moves.js Tiles move finder (every legal move for a rack) and the computer player's levels
  js/tiles-game.js  the Tiles game screen: board, rack, zoom, placing, the computer's turns, the hand-over
                    between people, the history / letters-left / check panel, the end and the look-back
  js/tiles-clock.js, js/tiles-lobby.js, js/tiles-score-flight.js, js/tiles-share.js   clocks, waiting room, points
                    animation, the picture to share
  js/session.js     Tiles online: what the host and the joining devices say (tests: tools/test-session.mjs)
  js/net.js         Tiles online: the Nearby and Bluetooth Android plugins, or the internet adapter
  js/net-web.js     internet rooms on Lexling's Cloudflare Worker using WebSockets and room tickets
  js/qr-join.js     QR invitations: making and reading them
  js/dawg.js        the word graph Tiles looks words up in (build, save to bytes, load, walk)
  js/rarity.js, js/offensive.js, js/meaning.js   how rare a word is, words never used, meanings
  js/store.js       settings, saved games, statistics, collection (localStorage)
  js/backup-*.js    backup file: contents, format, screens
  js/achievements.js, js/achievement-view.js, js/playtime.js   achievements, clock and play-time reminder
  js/update.js      update check and What's new · js/ota.js, js/ota-logic.js  Android live updates
  js/whatsnew.js    release notes shown in the app · js/diagnostics.js  optional error reports
  js/i18n.js        every UI string in EN + PL, plural rules, number/time formatting
  js/fit.js         text-fit guarantee (long labels shrink / wrap, never overflow)
  js/sound.js  js/ui.js  js/notice.js  js/version.js
  js/vendor/        fast-sha256, fflate, jsQR, qrcode-generator
  img/              art, board textures, icons · fonts/  Barlow Condensed + Inter · licenses/
  data/             generated word data (build output, not hand-edited)
tools/              serve.mjs (dev server), test-*.mjs (tests), run-tests.mjs, and the word-data pipeline:
  build-data.mjs    the pipeline itself — every tuning number lives at its top
  lexicon.mjs       base words, parts of speech, inflected forms (Polish + English rules)
  hunspell.mjs      Hunspell .aff/.dic reader · fasttext.mjs  streaming .vec.gz reader + caches
  vecmath.mjs       normalise / centre · seeds.mjs  category examples + never-secret stoplist
  build-tiles-words.mjs, build-spoken.mjs, build-pool-fix.mjs, build-familiar-*.mjs   the other word files
  make-icon.py      draws the app icon
  raw/              downloaded sources + caches (2.6 GB, git-ignored, build-time only)
desktop/main.py     the Windows app: WebView2 window + local server around app/ (saves, caching, self-test)
installer/          setup.py (LexlingSetup.exe: install / update / uninstall), lexling.spec (PyInstaller)
scripts/            build.ps1 (Windows installer) · build-android.ps1, android-release.mjs (APK) ·
                    build-web.mjs, webview-compat.mjs (the bundle for older WebViews) · ota-*.mjs (live updates)
android/            Capacitor project: app/ (activity, plugins, update screens), core/ (update logic + tests)
assets/             lexling.ico / .png / -1024.png — the app icon; icon.png, splash*.png — Android masters
keys/               the public key for live updates · ota.config.json  app identity, channels, key locations
```

## Licence

All rights reserved, see [LICENSE](../LICENSE). The third-party parts above keep their own licences: the word data derived
from fastText stays under CC BY-SA 3.0, the Polish Tiles word file derived from SJP.PL under CC BY 4.0, the spoken-word and
familiar-word lists under CC BY-SA 4.0, and the fonts under the SIL OFL.
