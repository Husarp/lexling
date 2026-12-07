// AnkiGo AchStyle.shapePath, but common is a square (owner, 2026-11-26): square, diamond, hexagon, sparkle, straight eight-point star.
const mythical = Array.from({ length: 16 }, (_, i) => {
  const a = (-90 + i * 22.5) * Math.PI / 180, r = i % 2 ? 2.9 : i % 4 ? 5.9 : 7.4;
  return `${i ? 'L' : 'M'}${8 + Math.cos(a) * r} ${8 + Math.sin(a) * r}`;
}).join(' ') + 'Z';
const paths=[
'<rect x="3.2" y="3.2" width="9.6" height="9.6" rx="1.4"/>',
'<path d="M8 1.6 14.4 8 8 14.4 1.6 8Z"/>',
'<path d="M8 1.4 13.7 4.7v6.6L8 14.6l-5.7-3.3V4.7Z"/>',
'<path d="M8 .8C8.6 5.4 10.6 7.4 15.2 8 10.6 8.6 8.6 10.6 8 15.2 7.4 10.6 5.4 8.6 .8 8 5.4 7.4 7.4 5.4 8 .8Z"/>',
`<path d="${mythical}"/>`
];
export const achievementLock='<svg class="lock" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="1.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/></svg>';
const rect=(x,y,w=6,h=6)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1"/>`;
const drawings={
 detective:'<path fill="currentColor" stroke="none" fill-rule="evenodd" d="M10 2a8 8 0 1 0 4.6 14.5l5.7 5.7a1.6 1.6 0 0 0 2.2-2.2l-5.8-5.7A8 8 0 0 0 10 2Zm0 3a5 5 0 1 1 0 10 5 5 0 0 1 0-10Z"/>',
 letters:'<rect x="3" y="7" width="14" height="14" rx="2"/><path d="M8 3h13v13"/><path fill="currentColor" stroke="none" fill-rule="evenodd" d="m8.7 9.5-3.4 9h2.3l.6-1.9h3.6l.6 1.9h2.3l-3.4-9Zm.1 5.2 1.2-3.5 1.2 3.5Z"/>',
 connect:'<path d="M4 5.072h16L12 18.928Z"/><g fill="currentColor" stroke="none"><circle cx="4" cy="5.072" r="3"/><circle cx="20" cy="5.072" r="3"/><circle cx="12" cy="18.928" r="3"/></g>',
 builder:'<g transform="rotate(-90 12 12)"><g transform="translate(0 -2) translate(0 24) scale(1 -1)" fill="currentColor" stroke="none">'+rect(3,14,5,5)+rect(9,14,5,5)+rect(15,14,5,5)+rect(9,8,5,5)+rect(15,8,5,5)+rect(15,2,5,5)+'</g></g>',
 points:'<g fill="currentColor" stroke="none"><path d="m8 1 1.9 3.8 4.2.6-3 3 .7 4.2L8 10.6l-3.8 2 .7-4.2-3-3 4.2-.6Z"/><rect x="3" y="17" width="4" height="5" rx="1"/><rect x="10" y="14" width="4" height="8" rx="1"/><rect x="17" y="10" width="4" height="12" rx="1"/></g>',
 seven:'<path fill="currentColor" stroke="none" d="M1 6h6v3l-3 9H1l3.3-9H1Zm8 0h6v3l-3 9H9l3.3-9H9Zm8 0h6v3l-3 9h-3l3.3-9H17Z"/>',
 long:'<rect x="2" y="7" width="20" height="10" rx="2"/><path d="M6 7v5M10 7v3M14 7v5M18 7v3"/>',
 longer:'<path d="M8 5H3v14h5M16 5h5v14h-5M3 12h18M8 9l-3 3 3 3M16 9l3 3-3 3"/>',
 triple:'<g fill="currentColor" stroke="none"><path d="m2 6-2 12h2.3l.4-2.5h2.6l.4 2.5H8L6 6Zm1 7 1-5 1 5Zm7-7L8 18h2.3l.4-2.5h2.6l.4 2.5H16L14 6Zm1 7 1-5 1 5Zm7-7-2 12h2.3l.4-2.5h2.6l.4 2.5H24L22 6Zm1 7 1-5 1 5Z"/></g>',
 rare:'<path d="M6 8h8l3.5 4L10 21l-7.5-9L6 8ZM2.5 12h15m1.5-9v5m-2.5-2.5h5"/>',
 hard:'<path d="M12 3l7.5 2.8v5.6c0 4.6-3.1 8-7.5 9.6-4.4-1.6-7.5-5-7.5-9.6V5.8L12 3Z"/><path stroke-width="2.4" d="m8 12 2.7 2.7 5.3-5.3"/>',
 expert:'<path d="M7.5 3.5h9v6a4.5 4.5 0 0 1-9 0v-6ZM7.5 5.5H4.5v1.5a3.5 3.5 0 0 0 3.4 3.5M16.5 5.5h3v1.5a3.5 3.5 0 0 1-3.4 3.5M12 14v4M8.5 20.5h7M9.5 18h5"/>',
 multi:'<g fill="currentColor" stroke="none"><rect x="2" y="3" width="5" height="5" rx="1"/><rect x="9.5" y="3" width="5" height="5" rx="1"/><rect x="17" y="3" width="5" height="5" rx="1"/></g><path d="M4.5 11v3h15v-3M12 11v10m-3-3 3 3 3-3"/>'
};

drawings.finish = '<path d="M3 7h4l2-3h6l2 3h4a1.5 1.5 0 0 1 1.5 1.5v10A1.5 1.5 0 0 1 21 20H3a1.5 1.5 0 0 1-1.5-1.5v-10A1.5 1.5 0 0 1 3 7Z"/><circle cx="12" cy="13.5" r="4"/><path d="M18.5 10h1"/>';
const icons = {"guess.won": "detective", "letters.won": "letters", "connect.words": "connect", "tiles.words": "builder", "tiles.points": "points", "tiles.bingo": "seven", "tiles.len8": "long", "tiles.len10": "longer", "tiles.triple": "triple", "tiles.rare1": "rare", "tiles.beatHard": "hard", "tiles.beatExpert": "expert", "tiles.multi3": "multi"};
drawings['connect.boards'] = '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 3v18M15 9v12M9 15h12"/>'; icons['connect.boards'] = 'connect.boards';
drawings['letters.longHaul'] = '<rect x="1" y="8" width="22" height="8" rx="1"/><path d="M6.5 8v8M12 8v8M17.5 8v8M3 20h18m-3-2 3 2-3 2"/>'; icons['letters.longHaul'] = 'letters.longHaul';
drawings['letters.everyLength'] = '<path d="M4 5h4M4 10h7M4 15h10M4 20h13m-3-13 3 3 5-6"/>'; icons['letters.everyLength'] = 'letters.everyLength';
drawings['connect.bonusHunter'] = '<path d="m12 2 3 6 6.6 1-4.8 4.7 1.1 6.6-5.9-3.1-5.9 3.1 1.1-6.6L2.4 9 9 8z"/>'; icons['connect.bonusHunter'] = 'connect.bonusHunter';
drawings['connect.hardBoard'] = '<rect x="2.7" y="2.7" width="18.6" height="18.6" rx="3"/><path d="M7.7 16.3v-8H16"/><g fill="currentColor" stroke="none"><circle cx="7.7" cy="16.3" r="2.25"/><circle cx="7.7" cy="8.3" r="2.25"/><circle cx="16" cy="8.3" r="2.25"/><circle cx="16" cy="16.3" r="1.15"/></g>'; icons['connect.hardBoard'] = 'connect.hardBoard';
Object.assign(icons, { 'tiles.photoFinish': 'finish', 'guess.finished': 'detective', 'letters.finished': 'letters', 'connect.bonus': 'connect.bonusHunter', 'tiles.letters': 'points' });
Object.assign(drawings, {
  'general.time': '<path d="M13.3 3.1A9 9 0 1 1 5.5 5.8m-2.6.9 2.6-.9-.5 3.3M8.3 9.2h3.5m2.8 0h1.8M8.3 12.3h7.5M8.3 15.4h4.1"/>',
  'general.days': '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7.5 2.5v5M16.5 2.5v5M3 10h18m-11 5.5 1.6 1.6 3.4-3.3"/>',
  'letters.fast': '<rect x="2.5" y="5" width="19" height="14" rx="2"/><path d="M7.5 10c0-2 4.5-2.3 4.5.2 0 1.8-4.5 2.6-4.5 5.3H12m2-2.5 1.4 1.4L18 11"/>',
  'letters.lastTry': '<path d="M3.5 3h12M3.5 21h12"/><path d="M5.5 3h8v3c0 2.6-1.8 4.3-3.2 6 1.4 1.7 3.2 3.4 3.2 6v3h-8v-3c0-2.6 1.8-4.3 3.2-6C7.3 10.3 5.5 8.6 5.5 6Z"/><path d="m17.5 8.7-3.3 3.3 3.3 3.3"/>',
  'letters.yellowRow': '<path d="m7 3 4 4-4 4-4-4zm10 0 4 4-4 4-4-4zM7 13l4 4-4 4-4-4zm10 0 4 4-4 4-4-4z"/>',
  'letters.newGreens': '<rect x="2.5" y="2.5" width="8.5" height="8.5" rx="1.5"/><rect x="13" y="2.5" width="8.5" height="8.5" rx="1.5"/><rect x="2.5" y="13" width="8.5" height="8.5" rx="1.5"/><rect x="13" y="13" width="8.5" height="8.5" rx="1.5"/><path d="m4.8 6.9 1.4 1.4 2.6-2.6m6.5 1.2 1.4 1.4 2.6-2.6M4.8 17.4l1.4 1.4 2.6-2.6m6.5 1.2 1.4 1.4 2.6-2.6"/>',
  'letters.green': '<rect x="6" y="2" width="12" height="20" rx="4"/><circle cx="12" cy="7" r="1.35"/><circle cx="12" cy="12" r="1.35"/><path d="m10.2 17.2 1.2 1.2 2.4-2.3"/>',
  'connect.bonusBoard': '<path d="M3 7h7M3 12h5m-5 5h7"/><path stroke-width="2.6" d="M17.5 6.5v10m-5-5h10"/>',
  'tiles.bestMove': '<rect x="2.5" y="9.5" width="12" height="12" rx="2"/><path d="m5.8 18.5 2.7-6.5 2.7 6.5m-4.4-2.3h3.4M16.5 7.5l4-4M17 3.5h3.5V7"/>',
  'tiles.topLetter': '<rect x="2.5" y="3" width="19" height="18" rx="2"/><path d="m6 15 3-7 3 7m-5-2.5h4.1m4-1.5h2.5l-1.7 2.8c2.5-.2 2.7 3.2-.8 3.2"/>',
  'tiles.boardSizes': '<rect x="2.5" y="2.5" width="19" height="19" rx="1.6"/><path d="M6.5 21.5v-14a1 1 0 0 1 1-1h14M11 21.5V12a1 1 0 0 1 1-1h9.5"/>',
  'tiles.twoBlanks': '<rect x="2" y="8" width="9" height="12" rx="1.6" transform="rotate(-12 6.5 14)"/><rect x="13" y="8" width="9" height="12" rx="1.6" transform="rotate(12 17.5 14)"/><path d="M12 2v3m-5-2 1.2 2M17 3l-1.2 2"/>',
  'tiles.smallTriple': '<path d="M3 10l5 5m0-5-5 5m7.5-6h5l-3.5 4h1.4a2 2 0 1 1 0 4H10.5M20.5 7v10m-2.5-2.5 2.5 2.5 2.5-2.5"/>',
  'tiles.multiplayerWins': '<path d="m11 5.2 6.2-2a1.7 1.7 0 0 1 2.15 1.1l2.85 8.8a1.7 1.7 0 0 1-1.1 2.15l-1.6.52"/><rect x="2.5" y="7.5" width="14" height="14" rx="2"/><path d="m6 14.5 2.5 2.5 4.5-5" stroke-width="2.2"/>',
  'tiles.winFour': '<rect x="4" y="2" width="6" height="8" rx="1.4"/><rect x="14" y="2" width="6" height="8" rx="1.4"/><rect x="4" y="14" width="6" height="8" rx="1.4"/><rect x="14" y="14" width="6" height="8" rx="1.4"/><path d="M6.5 7.5h1m9 0h1m-11 12h1m9 0h1"/>',
  'tiles.winByHundred': '<path d="M3 21h18M5 21v-5h5v5m4 0V10h5v11M8 12V4m-3 3 3-3 3 3"/>',
  'tiles.fiveRivals': '<g fill="currentColor" stroke="none"><circle cx="4.5" cy="5.5" r="2"/><circle cx="12" cy="5.5" r="2"/><circle cx="19.5" cy="5.5" r="2"/><circle cx="8.25" cy="14" r="2"/><circle cx="15.75" cy="14" r="2"/></g><path d="M2 11a2.5 2.5 0 0 1 5 0m2.5 0a2.5 2.5 0 0 1 5 0m2.5 0a2.5 2.5 0 0 1 5 0M5.75 20a2.5 2.5 0 0 1 5 0m2.5 0a2.5 2.5 0 0 1 5 0"/>',
});
export const achievementIcon = id => `<svg class="ach-icon" viewBox="0 0 24 24" aria-hidden="true">${drawings[icons[id] ?? id]}</svg>`;
export const tierShape = (i, earned = true) => `<svg class="ach-shape" viewBox="0 0 16 16" aria-hidden="true" style="color:var(--${earned ? 'tier-' + ['common', 'rare', 'epic', 'legendary', 'mythical'][i] : 'line'})">${paths[i]}</svg>`;
