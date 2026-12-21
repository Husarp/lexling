// Recent releases in player language (owner, 2026-11-14). Keep the last three at release.
// Owner 2026-12-03: the last three updates with every fix between them, each as its own entry.
export const whatsnew = [
  { version: '0.86.1', date: '2026-12-21', en: [
    'See when players leave, reconnect, or switch away from the lobby. Join requests open in a centered dialog.',
    'Online games remember your last connection option. The Host and Join actions and the QR preview are easier to use.',
    'Turn clocks account for network delays, and the activity text stays in place.',
    'Hosts can control reactions. Reactions appear below the board with a five-second cooldown per player.',
  ], pl: [
    'W poczekalni widać, kto wyszedł, wrócił lub przełączył się do innej aplikacji. Prośby o dołączenie pojawiają się w oknie na środku ekranu.',
    'Gra zapamiętuje ostatni sposób połączenia. Poprawiliśmy przyciski tworzenia i dołączania do gry oraz podgląd kodu QR.',
    'Zegary uwzględniają opóźnienia połączenia, a tekst o ruchu gracza pozostaje w miejscu.',
    'Gospodarz może włączyć lub wyłączyć reakcje. Pojawiają się pod planszą i można je wysyłać co pięć sekund.',
  ] },
  { version: '0.86.0', date: '2026-12-21', en: [
    'Play Tiles online on Android or Windows. Share a six-digit room code or QR invite, and let each guest in when they arrive.',
    'Return to your saved seat after a disconnect. If the room has expired, enter the new code from the host.',
    'Send diagnostic reports is off by default. You can turn it on in Settings to help us fix errors.',
  ], pl: [
    'Graj w Kafelki przez internet na Androidzie lub Windowsie. Udostępnij sześciocyfrowy kod pokoju albo zaproszenie QR i zdecyduj, kogo wpuścić.',
    'Po rozłączeniu wróć na swoje miejsce. Gdy pokój wygaśnie, wpisz nowy kod od gospodarza.',
    'Wysyłanie raportów diagnostycznych jest domyślnie wyłączone. Możesz je włączyć w ustawieniach, by pomóc nam naprawiać błędy.',
  ] },
  { version: '0.85.1', date: '2026-12-17', en: [
    'Tiles score animations stay within the board and keep word totals apart.',
    'The game summary shows letter and word premiums as coloured badges, with a simpler score chart and computer move count.',
    'Adding a player uses the same icon and colour picker as Settings. Unset appearance is picked automatically. Assists have their own row in setup.',
  ], pl: [
    'Animacje punktacji w Kafelkach mieszczą się na planszy, a wyniki słów się nie zasłaniają.',
    'Podsumowanie pokazuje premie literowe i słowne na kolorowych plakietkach. Uprościliśmy wykres i zapis liczby ruchów rozważonych przez komputer.',
    'Przy dodawaniu gracza ikonę i kolor wybierasz tak jak w ustawieniach. Brakujący wygląd dobieramy automatycznie. Ułatwienia mają własny wiersz w zasadach.',
  ] },
  { version: '0.85.0', date: '2026-12-12', en: [
    'Tiles New game: an edit button on every player - change a computer\'s difficulty any time; clearer lists.',
    'Your games: separate sort and filter buttons.',
    'Updates: fixes for the version you have arrive at once; only new versions wait 2 hours.',
    'Safer rejoining of multiplayer games.',
    'Fixes: Tiles best word and game time, Enter after Options, labels with big text, and more.',
  ], pl: [
    'Kafelki, Nowa gra: przycisk edycji przy każdym graczu - poziom komputera zmienisz w każdej chwili; wyraźniejsze listy.',
    'Twoje gry: osobne przyciski sortowania i filtrów.',
    'Aktualizacje: poprawki do Twojej wersji przychodzą od razu; tylko nowe wersje czekają 2 godziny.',
    'Bezpieczniejsze wracanie do gier wieloosobowych.',
    'Poprawki: najlepsze słowo i czas gry w Kafelkach, Enter po Opcjach, napisy przy dużym tekście i inne.',
  ] },
  { version: '0.84.0', date: '2026-12-09', en: [
    'No meaning in the app? A button opens the word in an online dictionary; word forms now find their meaning too.',
    '4 new icon colours: pearl, lime, ice blue and caramel.',
    'Smoother volume sliders; settings pickers like the Your games filter; fewer, clearer settings.',
    'Achievements sorted by progress; Saved games remembers its tab.',
    'Letters: hold backspace to clear the word; and small fixes.',
  ], pl: [
    'Brak opisu w aplikacji? Przycisk otwiera słowo w słowniku online; formy słów też znajdują znaczenie.',
    '4 nowe kolory ikon: perłowa biel, limonka, lodowy błękit i karmelowy.',
    'Płynniejsze suwaki głośności; listy w ustawieniach jak filtr Twoich gier; mniej, ale jaśniejszych ustawień.',
    'Osiągnięcia ułożone według postępu; Zapisane gry pamiętają zakładkę.',
    'Litery: przytrzymaj kasowanie, by wyczyścić słowo; oraz drobne poprawki.',
  ] },
];

// Owner 2026-12-01: show only the language used by the interface.
// The update a version belongs to (0.80.5 -> 0.80): What's new keeps the last three.
export const updateLabel = version => version.split('.').slice(0, 2).join('.');

export const changesFor = (release, lang) => release[lang] ?? [];

export function newer(a, b) {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}

// No previous version means a fresh install, which quietly remembers this version.
export const whatsnewShown = (seenVersion, version) => !!seenVersion && newer(version, seenVersion);

export const WHATS_NEW_NOTICE_MS = 15000;
