// Recent releases in player language (owner, 2026-11-14). Keep the last three at release.
export const whatsnew = [
  { version: '0.80.2', date: '2026-12-02', en: [
    'Tiles: the turn passes to the next player only after the points finish counting up.',
    'Update notices no longer pop up whenever you are offline: only after a week without a check, and at most once a week.',
  ], pl: [
    'Kafelki: tura przechodzi na kolejnego gracza dopiero, gdy skończą liczyć się punkty.',
    'Powiadomienie o aktualizacjach nie wyskakuje już za każdym razem bez internetu: dopiero po tygodniu bez sprawdzenia i najwyżej raz w tygodniu.',
  ] },
  { version: '0.80.1', date: '2026-12-02', en: [
    'Tiles: opening the move history no longer shrinks the screen or pushes the rack down, and your last move card is never squeezed into a narrow strip.',
  ], pl: [
    'Kafelki: otwarcie historii ruchów nie zmniejsza już ekranu ani nie spycha stojaka w dół, a karta Twojego ostatniego ruchu nie ściska się w wąski pasek.',
  ] },
  { version: '0.80.0', date: '2026-12-02', en: [
    'Tiles: tap a move card to see how its points were counted, and a swapped tile goes back to its own place in the rack.',
    'Player cards: the clock sits next to the score with a clock icon, and names line up on the left.',
    'Your games: new game cards in every game, and Resume reacts at once while the game loads.',
    'Bonus squares: 3W always red, 2W orange, 2L light blue and 3L azure in every look, an even inlay and a full felt grid.',
    'Fades at the top of scrolled lists too, and Settings opens on your chosen board style and bonus look.',
  ], pl: [
    'Kafelki: stuknij kartę ruchu, by zobaczyć, jak policzono punkty, a zamieniona płytka wraca na swoje miejsce na stojaku.',
    'Karty graczy: zegar obok wyniku z ikoną zegara, a imiona wyrównane do lewej.',
    'Twoje gry: nowe karty gier we wszystkich grach, a Wznów reaguje od razu, gdy gra się wczytuje.',
    'Pola premiowe: 3S zawsze czerwone, 2S pomarańczowe, 2L jasnoniebieskie, 3L błękitne w każdym wyglądzie, równa intarsja i pełna siatka na filcu.',
    'Zanikanie także u góry przewijanych list, a Ustawienia otwierają się na wybranym stylu planszy i wyglądzie pól.',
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
