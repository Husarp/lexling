// Recent releases in player language (owner, 2026-11-14). Keep the last three at release.
export const whatsnew = [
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
  { version: '0.76.0', date: '2026-11-30', en: [
    'Tiles: swap a selected letter with one you placed, tiles fly back to your rack, a compact points window, and the wrong word is named.',
    'New looks for Tiles: computer owls by level, wood and carved board frames, and star and plus bonus marks (in Settings).',
    'Games with other phones show when the host is away and keep your word until the host confirms it.',
    'Same Save & exit and Give up in every game, 12 colour themes, more text sizes, and clearer How to play guides.',
    'Android: a steadier screen with the keyboard and the navigation bar, a start screen that lingers a moment, and no more false "no internet" notices.',
  ], pl: [
    'Kafelki: zamień wybraną literę z położoną, płytki wracają na ławkę z animacją, zwięzłe okno punktów, a komunikat podaje błędne słowo.',
    'Nowy wygląd Kafelków: sowy komputera według poziomu, drewniana i rzeźbiona rama planszy oraz gwiazdki i plusy na premiach (w Ustawieniach).',
    'Gry na kilku telefonach pokazują, gdy gospodarz jest nieobecny, i trzymają Twoje słowo, aż gospodarz je potwierdzi.',
    'Ten sam Zapisz i wyjdź oraz Poddaj się w każdej grze, 12 kolorów motywu, więcej rozmiarów tekstu i czytelniejsze poradniki Jak grać.',
    'Android: stabilny ekran przy klawiaturze i pasku nawigacji, ekran startowy zostaje chwilę dłużej i koniec fałszywych komunikatów o braku internetu.',
  ] },
  { version: '0.75.0', date: '2026-11-27', en: [
    'Tiles: points fly from your letters into your score, new tiles come out of the bag one by one, and the opponent\'s last move lands tile by tile with its score.',
    'Tiles online: send quick reactions to the other players. You can turn them off in Settings.',
    'Saved games has Saved and Recent tabs, and a clear Save game button with a star that turns gold.',
    'Tiles: coloured player icons, a clearer points breakdown, and the message names the word that is not allowed.',
    'Play time counts only while you are playing, and the menu buttons grow on bigger screens. New updates wait two hours before they are offered, unless you check yourself. You can turn this off in Settings.',
  ], pl: [
    'Kafelki: punkty lecą z liter do Twojego wyniku, nowe płytki wychodzą z worka po kolei, a ostatni ruch przeciwnika ląduje płytka po płytce razem z wynikiem.',
    'Kafelki online: wysyłaj innym graczom szybkie reakcje. Możesz je wyłączyć w Ustawieniach.',
    'Zapisane gry mają zakładki Zapisane i Ostatnie oraz wyraźny przycisk Zapisz grę z gwiazdką, która robi się złota.',
    'Kafelki: kolorowe ikony graczy, czytelniejsze wyliczenie punktów, a komunikat podaje, którego słowa nie ma.',
    'Czas gry liczy się tylko podczas gry, a przyciski w menu są większe na większych ekranach. Nowe aktualizacje czekają dwie godziny, zanim się pojawią, chyba że sam je sprawdzisz. Możesz to wyłączyć w Ustawieniach.',
  ] },
];

export const changesFor = (release, lang) => release[lang]?.length ? release[lang] : release.en;

export function newer(a, b) {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}

// No previous version means a fresh install, which quietly remembers this version.
export const whatsnewShown = (seenVersion, version) => !!seenVersion && newer(version, seenVersion);

export const WHATS_NEW_NOTICE_MS = 15000;
