// Recent releases in player language (owner, 2026-11-14). Keep the last three at release.
export const whatsnew = [
  { version: '0.79.0', date: '2026-12-02', en: [
    'Tiles: board styles (oak, walnut, ebony, marble, felt) with a choice of bonus squares, and a smoother, faster board.',
    'A new end of game: one summary of all moves, a clearer score chart, highlights drawn in tiles and a result card with artwork.',
    'Games on several phones: joining by code works, every player has their own colour, reactions show who sent them, and a ticking thinking time.',
    'Tap a placed tile to take it back, the computer waits for your points, a shuffle animation and bigger player cards.',
    'Your name is asked once, statistics by language, clearer update settings, a new meaning window and many fixes.',
  ], pl: [
    'Kafelki: style planszy (dąb, orzech, heban, marmur, filc) z wyborem wyglądu pól premiowych oraz płynniejsza, szybsza plansza.',
    'Nowy koniec gry: jedno podsumowanie ruchów, czytelniejszy wykres, najciekawsze słowa z płytek i karta wyniku z grafiką.',
    'Gry na kilku telefonach: dołączanie kodem działa, każdy gracz ma swój kolor, reakcje pokazują, kto je wysłał, a czas namysłu tyka.',
    'Stuknij położoną płytkę, by ją cofnąć, komputer czeka na Twoje punkty, animacja tasowania i większe karty graczy.',
    'Imię ustawiasz raz, statystyki według języka, czytelniejsze ustawienia aktualizacji, nowe okno znaczenia i wiele poprawek.',
  ] },
  { version: '0.78.0', date: '2026-12-01', en: [
    'Tiles: a Big 21 × 21 board with 200 tiles and games for up to 10 players.',
    'New game screens redesigned: illustrated sections, a board window, add players in one tap, and the room code, QR and Start for games on several phones.',
    'Join a game by scanning its QR code, and back up or restore your game data in Settings.',
    'Score animation: +50 flies into its word, each word gets a framed ribbon, and the board always fills the screen width.',
    'Clearer update settings, new back arrow, a "look it up" button for words without a meaning, and many fixes.',
  ], pl: [
    'Kafelki: Duża plansza 21 × 21 z 200 płytkami i gry nawet dla 10 graczy.',
    'Nowe ekrany Nowej gry: ilustrowane sekcje, okno wyboru planszy, dodawanie graczy jednym dotknięciem oraz kod, QR i Start w grach na kilku telefonach.',
    'Dołącz do gry, skanując jej kod QR, i zrób kopię zapasową danych gry w Ustawieniach.',
    'Animacja punktów: +50 leci do swojego słowa, każde słowo ma wstążkę z ramką, a plansza zawsze wypełnia szerokość ekranu.',
    'Czytelniejsze ustawienia aktualizacji, nowa strzałka wstecz, przycisk „Sprawdź, co to znaczy” dla słów bez znaczenia i wiele poprawek.',
  ] },
  { version: '0.77.0', date: '2026-11-30', en: [
    'Tiles: points now fly from the letters into a number for each word, the word bonus multiplies it, and the total flies to whoever made the move.',
    'Tiles: smoother dragging, move cards that never jump, replays that lay words tile by tile, and the wrong word shown right under the board.',
    'New looks: your star in your theme colour, bigger computer owls with a level list, a moving menu wallpaper and new menu buttons.',
    'Clearer windows and settings: one close button style, a Menu label in games, settings split into sections, and sizes in MB.',
    'Notices slide in from the top, language names follow your language, and many small fixes and speed-ups.',
  ], pl: [
    'Kafelki: punkty lecą z liter do liczby nad każdym słowem, premia słowna ją mnoży, a suma leci do tego, kto zagrał.',
    'Kafelki: płynniejsze przeciąganie, karty ruchów, które już nie skaczą, powtórka układająca słowa płytka po płytce i błędne słowo tuż pod planszą.',
    'Nowy wygląd: Twoja gwiazdka w kolorze motywu, większe sowy komputera z listą poziomów, ruchoma tapeta menu i nowe przyciski menu.',
    'Czytelniejsze okna i ustawienia: jeden styl zamykania, napis Menu w grach, ustawienia podzielone na sekcje i rozmiary w MB.',
    'Powiadomienia wysuwają się z góry, nazwy języków są w Twoim języku, do tego wiele drobnych poprawek i przyspieszeń.',
  ] },
];

// Owner 2026-12-01: show only the language used by the interface.
export const changesFor = (release, lang) => release[lang] ?? [];

export function newer(a, b) {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}

// No previous version means a fresh install, which quietly remembers this version.
export const whatsnewShown = (seenVersion, version) => !!seenVersion && newer(version, seenVersion);

export const WHATS_NEW_NOTICE_MS = 15000;
