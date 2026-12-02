// Recent releases in player language (owner, 2026-11-14). Keep the last three at release.
export const whatsnew = [
  { version: '0.80.3', date: '2026-12-02', en: [
    'The update notice now shows only after two weeks without internet; going online starts the two weeks again.',
  ], pl: [
    'Powiadomienie o aktualizacjach pojawia się dopiero po dwóch tygodniach bez internetu; połączenie z siecią liczy je od nowa.',
  ] },
  { version: '0.80.2', date: '2026-12-02', en: [
    'Tiles: the turn passes to the next player only after the points finish counting up.',
    'Update notices no longer pop up whenever you are offline: only after two weeks without internet.',
  ], pl: [
    'Kafelki: tura przechodzi na kolejnego gracza dopiero, gdy skończą liczyć się punkty.',
    'Powiadomienie o aktualizacjach nie wyskakuje już za każdym razem bez internetu: dopiero po dwóch tygodniach bez sieci.',
  ] },
  { version: '0.80.1', date: '2026-12-02', en: [
    'Tiles: opening the move history no longer shrinks the screen or pushes the rack down, and your last move card is never squeezed into a narrow strip.',
  ], pl: [
    'Kafelki: otwarcie historii ruchów nie zmniejsza już ekranu ani nie spycha stojaka w dół, a karta Twojego ostatniego ruchu nie ściska się w wąski pasek.',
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
