// Recent releases in player language (owner, 2026-11-14). Keep the last three at release.
// Owner 2026-12-03: the last three updates with every fix between them, each as its own entry.
export const whatsnew = [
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
  { version: '0.83.1', date: '2026-12-08', en: [
    'New game: a full-width "Start game" button always at the bottom, the same in every game.',
    'End of game: Menu and New game as two buttons, and a star in the corner to keep the game.',
    'Tiles: the next turn and its clock wait until your move has finished animating; a faster summary screen.',
    'New achievements stay on screen for 5 seconds.',
  ], pl: [
    'Nowa gra: przycisk „Rozpocznij grę” na całą szerokość, zawsze na dole, taki sam w każdej grze.',
    'Koniec gry: Menu i Nowa gra jako dwa przyciski, a gwiazdka w rogu zapisuje grę.',
    'Kafelki: kolejna tura i jej zegar czekają, aż skończy się animacja Twojego ruchu; szybszy ekran podsumowania.',
    'Nowe osiągnięcia zostają na ekranie 5 sekund.',
  ] },
  { version: '0.83.0', date: '2026-12-07', en: [
    'Every game has the same options button as Tiles, with appearance and sound inside.',
    'Connect: a lightbulb hint button that asks before your first hint; practice games show a lightbulb instead of a label.',
    'Tiles stats show your best and longest words as tiles with their premiums.',
    'Phones with Lexling 0.78 or newer can play together, and a refused phone is told which one needs an update.',
    'Cleaner player icons, a new mug, sliders with a handle, Settings split into Appearance and Sound, and small fixes.',
  ], pl: [
    'Każda gra ma taki sam przycisk opcji jak Kafelki, z wyglądem i dźwiękiem w środku.',
    'Połącz: podpowiedź pod żarówką pyta przed pierwszym użyciem; gry treningowe mają żarówkę zamiast napisu.',
    'Statystyki Kafelków pokazują najlepsze i najdłuższe słowo jako płytki z premiami.',
    'Telefony z Lexlingiem 0.78 lub nowszym grają razem, a odrzucony telefon wie, który trzeba zaktualizować.',
    'Ładniejsze ikony graczy, nowy kubek, suwaki z uchwytem, Ustawienia podzielone na Wygląd i Dźwięk oraz drobne poprawki.',
  ] },
  { version: '0.82.0', date: '2026-12-07', en: [
    'Pick your player icon: 12 shapes and 12 colours, in Settings and when joining a game.',
    'Multiplayer games are saved on every phone and can be finished later; 4 new achievements for them.',
    'Sound: one overall volume, with separate sliders for each kind of sound underneath.',
    'Tiles: stats show your best word with the +50 bonus; Your games can be sorted and filtered.',
    'Faster windows and small fixes.',
  ], pl: [
    'Wybierz ikonę gracza: 12 kształtów i 12 kolorów, w Ustawieniach i przy dołączaniu do gry.',
    'Gry wieloosobowe zapisują się na każdym telefonie i można je dokończyć później; 4 nowe osiągnięcia dla nich.',
    'Dźwięk: jedna głośność ogólna, a pod nią osobne suwaki dla rodzajów dźwięków.',
    'Kafelki: statystyki pokazują najlepsze słowo z premią +50; Twoje gry można sortować i filtrować.',
    'Szybsze okna i drobne poprawki.',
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
