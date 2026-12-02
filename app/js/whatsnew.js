// Recent releases in player language (owner, 2026-11-14). Keep the last three at release.
export const whatsnew = [
  { version: '0.80.4', date: '2026-12-02', en: [
    'Tiles: a tile you tap onto the board now flies there from the rack, like taking it back in reverse.',
  ], pl: [
    'Kafelki: płytka położona stuknięciem leci teraz na planszę ze stojaka, jak przy zdejmowaniu, tylko odwrotnie.',
  ] },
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
