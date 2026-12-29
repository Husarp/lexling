<div align="center">

# Lexling

**Find the secret word by what it means, not by how it is spelled.**

Four word games in one app, alone or with up to ten players.

[**Download for Android and Windows**](https://github.com/Husarp/lexling/releases/latest) · English and Polish

<img src="docs/img/lexling-guess.webp" width="24%" alt="Guess: words sorted by how close they are to the secret word"> <img src="docs/img/lexling-tiles.webp" width="24%" alt="Tiles: a board with crossing words and a rack of letters"> <img src="docs/img/lexling-connect.webp" width="24%" alt="Connect: a small crossword above a circle of letters"> <img src="docs/img/lexling-letters.webp" width="24%" alt="Letters: a hidden word with green, yellow and grey clues">

</div>

## The games

Type any word and Lexling tells you how close you are: *sea* is warm, *island* is hot, *music* is miles away. Follow the trail until you land on the secret word. When you want something different, three more games wait on the menu.

| | |
|---|---|
| **Guess** | Hunt for a secret word by its meaning. |
| **Letters** | Find a hidden word from green, yellow and grey clues. |
| **Connect** | Swipe letters into words and fill a small crossword. |
| **Tiles** | Lay words on a board, against the computer or other people. |
| **As much as you like** | A new word every game, no daily limit, no account. |
| **Stop any time** | Games save themselves, and you can have several going at once. |

It all works without the internet. Only updates, word meanings and online games need a connection.

## Install

1. Download the newest version from [Releases](https://github.com/Husarp/lexling/releases/latest): the `.apk` file for Android, `LexlingSetup` for Windows.
2. Open it. Android asks once to allow apps from your browser. If Windows warns you about a new app, choose *More info*, then *Run anyway*.
3. Pick your language and play. Lexling tells you when there is an update.

---

## In detail

<details><summary><b>Everything it can do</b></summary>

- **Guess:** 20 categories or all words, short to long secrets, four levels, hints, and suggestions while you type. A friend can also type the secret word for you.
- **Letters:** words of 3 to 13 letters, as many tries as you choose or no limit, its own keyboard on the screen.
- **Connect:** circles of 4 to 10 letters, four levels, bonus words that are not on the board, hints.
- **Tiles:** five boards, from a quick one to a big one for ten players; six computer levels; a clock, hints, undo, challenges, votes and other rules to switch on or off; ratings of your moves and a replay after the game.
- **Your progress:** statistics for every game, achievements, and a collection of the words you have used.
- **Your look:** dark or light theme, colours, text and button size, board and tile styles, high-contrast letters and a colour-blind friendly board.
- **Your time:** a clock on the screen and a reminder of how long you have been playing, both off until you want them.
- **Backup:** save your data to a file and restore it on another device.

</details>

<details><summary><b>How Guess knows what is close</b></summary>

Lexling comes with a map of tens of thousands of words, made from how people use them in real texts. Words that turn up in similar company lie close together.

Every guess gets its place in the queue to the secret word. Number 1 is the closest word there is, and a number in the thousands means it is time to try something else. Forms of a word count as the word itself, so *cats* is *cat*.

The whole map is inside the app, so this works without the internet.

</details>

<details><summary><b>How playing together works</b></summary>

Tiles is the game for several people:

- **One device:** pass it on; your letters stay hidden until you take it.
- **Internet:** Android and Windows. The host shares a six-digit code or a QR code and lets each player in.
- **Nearby or Bluetooth:** Android phones close to each other, without the internet. Nearby needs Google Play services.

Up to five people play on most boards and up to ten on the big one (eight over Bluetooth). Everybody needs a recent version of Lexling. If you lose the connection, you come back to your own seat, and an unfinished game can be opened again another day.

</details>

<details><summary><b>What the app stores and sends</b></summary>

Your games, statistics and settings stay on your device. If your phone backs up its apps, Lexling can be part of that backup. There are no ads and no account.

Lexling goes online for these things only:

- **Updates:** it asks GitHub whether there is a newer version. On Android, small fixes download by themselves if you leave that on. You can change this in the settings.
- **Word meanings:** when you tap a word to see its meaning, that word is sent to Wiktionary. A button can also open it in an online dictionary in your browser.
- **Internet games:** they go through Lexling's server. It gets the name you play under, and may get the name of your device, and passes the moves on without keeping them. The room and the names in it are deleted within 24 hours of the host last opening it.
- **Error reports:** off unless you turn them on. They hold an error code, the app's version, the time and how often it happened. No names, no words, no games.

</details>

<details><summary><b>Questions</b></summary>

- **Which Android do I need?** Android 8 or newer.
- **Is there an iPhone version?** No.
- **Can I play in one language and have the menus in another?** Yes. You choose the language of the words for each game.
- **Will an update delete my games?** No. On Windows, uninstalling also keeps them unless you tick the box. On Android, uninstalling removes them, so make a backup first.
- **Where do the words come from?** From open word lists and dictionaries. All of them, with their licences, are [listed here](docs/DEVELOPMENT.md#data-sources--licences).

</details>

All rights reserved, see the [licence](LICENSE). [For developers](docs/DEVELOPMENT.md)
