// Fair, live achievement progress; no browser required.
import { spawnSync } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { JSDOM } from 'jsdom';
let pass = 0, fail = 0;
const check = (name, got, want) => {
  if (JSON.stringify(got) === JSON.stringify(want)) pass++;
  else { fail++; console.log('✗', name, '\n got ', got, '\n want', want); }
};
const storage = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
  getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, String(v)),
} });
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { language: 'en' } });
const realNow = Date.now, now = 1800000000000;
Date.now = () => now;
const { stats, newGame, markPractice, counts, getSave, putSave, recordMove, noteMove, recordLettersMove,
  recordLettersEnd, recordTilesEnd, playClock, restoreBackup, backupData } = await import('../app/js/store.js');
const { TIERS, TIERED, CHALLENGES, playChallenges, gameChallenges, bump, grant, progress, gotAt,
  recordAchievementEnd, recordConnectBonus, recordAchievementBest, recordTilesBoardSize, migrateAchievements,
  tilesSizesNeeded, achievementDots, clearAchievementDot } = await import('../app/js/achievements.js');
const { newGame: newTiles, apply: tilesApply } = await import('../app/js/tiles.js');
const { checkedBackup } = await import('../app/js/backup-data.js');
const def = id => TIERED.find(d => d.id === id);
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const clean = { mode: 'guess', guesses: [] };
const multiplayerWins = 'tiles.multiplayerWins';
const multiplayerChallenges = ['tiles.winFour', 'tiles.winByHundred', 'tiles.fiveRivals'];
check('twelve ladders', TIERED.length, 12);
check('twenty-three challenges', CHALLENGES.length, 23);
check('multiplayer wins end at legendary', def(multiplayerWins).th, [1, 10, 25, 50]);
check('earlier ladders stay in place', TIERED.slice(0, 7).map(d => d.id), ['guess.finished','letters.finished','connect.words','tiles.words','tiles.letters','connect.boards','connect.bonus']);
check('new tile thresholds', def('tiles.letters').th, [100,500,2000,10000,30000]);
check('cumulative bonus thresholds', def('connect.bonus').th, [10,50,150,500,1500]);
const newLadders = {
  'general.time': [1, 5, 15, 50, 200],
  'general.days': [3, 10, 30, 100, 365],
  'letters.green': [25, 75, 200, 500, 1000],
  'tiles.bestMove': [50, 60, 70, 85, 100],
};
for (const [id, thresholds] of Object.entries(newLadders)) check(id + ' thresholds', def(id).th, thresholds);
const newChallenges = ['letters.fast', 'letters.lastTry',
  'letters.yellowRow', 'letters.newGreens', 'tiles.topLetter', 'tiles.boardSizes', 'tiles.twoBlanks', 'tiles.smallTriple'];
for (const id of newChallenges) check(id + ' challenge', CHALLENGES.some(d => d.id === id), true);
for (const d of TIERED) {
  d.th.forEach((th, i) => {
    stats.ach.n[d.id] = th - 1;
    check(`${d.id} below tier ${i}`, gotAt(`${d.id}#${i}`), null);
    check(`${d.id} crosses tier ${i}`, bump(d.id, 1, clean).includes(`${d.id}#${i}`), true);
    check(`${d.id} date ${i}`, gotAt(`${d.id}#${i}`), now);
    check(`${d.id} tier ${i}`, progress(d).tiers, i + 1);
    check(`${d.id} no duplicate ${i}`, bump(d.id, 1, clean), []);
  });
  check(`${d.id} complete`, progress(d).next, null);
}
for (const by of [NaN, Infinity, -1, 0]) check('invalid increment ' + by, bump('guess.finished', by, clean), []);
check('missing game cannot write progress', bump('guess.finished'), []);
check('missing game cannot grant awards', grant('tiles.len8'), []);
check('retired challenge never granted', grant('tiles.move100', clean), []);
for (const id of ['guess.sharpshooter','letters.lucky','connect.unaided','tiles.move100','tiles.points'])
  check('retired definition ' + id, [...TIERED, ...CHALLENGES].some(d => d.id === id), false);
const retiredMeaning = ['guess.fast', 'guess.hardWord', 'guess.categories', 'guess.bothLanguages'];
const fixture = { cn: { bonus: 7 }, rec: { a: { m: 'connect', b: 8 } }, ach: { since: 123, n: {
  'guess.won': 51, 'letters.won': 25, 'tiles.points': 9999, 'connect.words': 260, 'connect.bonusHunter': 30,
  'guess.categories': 3,
}, got: { 'guess.won#0': 11, 'guess.won#2': 12, 'letters.won#1': 13, 'tiles.points#1': 14,
 'guess.streak#0': 15, 'letters.lucky': 16, 'connect.bonusHunter': 17, unknown: 18,
 'guess.fast': 19, 'guess.hardWord': 20, 'guess.categories#0': 21, 'guess.bothLanguages': 22 },
 lengths: [3,8], streak: { guess: 8 } } };
const original = structuredClone(fixture);
migrateAchievements(fixture);
check('renamed counts carried', [fixture.ach.n['guess.finished'],fixture.ach.n['letters.finished']], [51,25]);
check('renamed earned dates carried', [fixture.ach.got['guess.finished#2'],fixture.ach.got['letters.finished#1']], [12,13]);
check('bonus seeded from saved totals', fixture.ach.n['connect.bonus'], 15);
check('tiles start at zero', fixture.ach.n['tiles.letters'], 0);
for (const [key, value] of Object.entries(original.ach.got)) check('kept award ' + key, fixture.ach.got[key], value);
for (const [key, value] of Object.entries(original.ach.n)) check('kept counter ' + key, fixture.ach.n[key], value);
check('kept lengths and old fields', [fixture.ach.lengths,fixture.ach.streak,fixture.ach.since], [[3,8],{guess:8},123]);
const once = structuredClone(fixture);
migrateAchievements(fixture);
check('migration is idempotent', fixture, once);
const empty = {};
migrateAchievements(empty);
check('no old bonus total starts at zero', empty.ach.n['connect.bonus'], 0);
// Reload the real modules twice, including unknown and retired keys.
const reload = (saved, history = {}) => spawnSync(process.execPath, ['--input-type=module','-e', `
  const saved = JSON.parse(process.argv[1]);
  const history = JSON.parse(process.argv[2]);
  Object.defineProperty(globalThis,'localStorage',{value:{getItem:k=>JSON.stringify(k==='wg.stats'?saved:history[k]??null),setItem(){}}});
  Object.defineProperty(globalThis,'navigator',{value:{language:'en'}});
  let notices = 0;
  globalThis.document = { dispatchEvent() { notices++; } };
  const {stats}=await import(${JSON.stringify(new URL('../app/js/store.js',import.meta.url).href)});
  await import(${JSON.stringify(new URL('../app/js/achievements.js',import.meta.url).href)});
  console.log(JSON.stringify({ach:stats.ach, notices}));
`, JSON.stringify(saved), JSON.stringify(history)], {encoding:'utf8'});
const first = reload(original);
check('fresh migration succeeds', first.status, 0);
const restored = JSON.parse(first.stdout);
const second = reload({ach:restored.ach});
check('second reload succeeds', second.status, 0);
check('reload migration remains idempotent', JSON.parse(second.stdout).ach, restored.ach);
check('retired award date survives reload', restored.ach.got['tiles.points#1'], 14);
check('unknown award survives reload', restored.ach.got.unknown, 18);
check('removed Meaning keys load without active definitions',
  retiredMeaning.map(id => [restored.ach.got[id === 'guess.categories' ? id + '#0' : id], [...TIERED, ...CHALLENGES].some(d => d.id === id)]),
  [[19, false], [20, false], [21, false], [22, false]]);

const practice = newGame({friend:true, lang:'en'}), before = structuredClone(stats.ach);
for (const d of TIERED) bump(d.id, 10000, practice);
for (const d of CHALLENGES) grant(d.id, practice);
check('setup practice writes no achievements', stats.ach, before);
const live = newGame({lang:'en'});
stats.ach.n['guess.finished'] = 4;
delete stats.ach.got['guess.finished#0'];
bump('guess.finished', 1, live);
const earned = gotAt('guess.finished#0');
markPractice(live);
bump('guess.finished', 100, live);
check('hint keeps prior progress and earned award', [stats.ach.n['guess.finished'],gotAt('guess.finished#0')], [5,earned]);
check('hint stops later challenge', grant('tiles.len10', live), []);
const end = (mode, fields={}) => recordAchievementEnd({mode, status:'won', secret:'cat', guesses:[], diff:'normal', ...fields},mode);
end('letters',{secret:'abcdefgh',tries:0});
check('unlimited tries cannot earn long haul',gotAt('letters.longHaul'),null);
end('letters',{secret:'abcdefgh',tries:6});
check('finite tries earn long haul',gotAt('letters.longHaul'),now);
for(let n=3;n<=12;n++) end('letters',{secret:'a'.repeat(n),tries:6});
end('letters',{secret:'a'.repeat(13),tries:6,status:'lost'});
check('lost final length does not qualify',gotAt('letters.everyLength'),null);
end('letters',{secret:'a'.repeat(13),tries:6});
check('every length challenge',gotAt('letters.everyLength'),now);
const priorBoards=stats.ach.n['connect.boards'];
end('connect',{hints:1,shown:['1-1'],diff:'hard'});
check('hinted completion adds nothing',[stats.ach.n['connect.boards'],gotAt('connect.hardBoard')],[priorBoards,null]);
end('connect',{hints:0,shown:[],diff:'hard'});
check('hard board qualifies',gotAt('connect.hardBoard'),now);
stats.ach.n['connect.bonus']=0;
for(let n=0;n<12;n++) recordConnectBonus({mode:'connect',bonus:[n],hints:0,shown:[]});
check('bonus accumulates across boards',stats.ach.n['connect.bonus'],12);
recordConnectBonus({mode:'connect',hints:1,shown:[],bonus:['helped']});
check('practice bonus excluded',stats.ach.n['connect.bonus'],12);

for (const id of Object.keys(newLadders)) {
  stats.ach.n[id] = 0;
  TIERS.forEach((_, i) => { delete stats.ach.got[`${id}#${i}`]; });
}
const has = id => gotAt(id) !== null;
const e7Day = (n, h = 12) => new Date(2026, 0, n, h).getTime();
Date.now = () => e7Day(1, 23);
const byDay = newGame({ mode: 'letters', lang: 'en', tries: 0 });
check('creating a game leaves the day count alone', progress(def('general.days')).value, 0);
recordMove(byDay, {});
recordMove(byDay, {});
check('practice moves and same-day repeats give one play day', progress(def('general.days')).value, 1);
Date.now = () => e7Day(2, 0);
noteMove(byDay, {});
check('background record updates give no new day', progress(def('general.days')).value, 1);
recordMove(byDay, {});
check('resuming across local midnight gives another play day', progress(def('general.days')).value, 2);
Date.now = () => e7Day(4);
recordMove(newGame({ mode: 'connect', lang: 'pl' }), {});
check('distinct nonconsecutive days and modes share one ladder',
  [progress(def('general.days')).value, gotAt('general.days#0')], [3, e7Day(4)]);
check('a new general achievement stores a dot on All',
  stats.ach.dots.tabs.filter(tab => tab === 'all' || tab === 'general'), ['all']);
Date.now = () => now;

const clockEvents = new Map(), clockWindow = new Map();
const { setInterval: realInterval, clearInterval: realClear } = globalThis;
let tick;
globalThis.setInterval = fn => { tick = fn; };
globalThis.clearInterval = () => {};
globalThis.window = { addEventListener: (k, fn) => clockWindow.set(k, fn), removeEventListener: k => clockWindow.delete(k) };
globalThis.document = { visibilityState: 'visible', querySelector: () => null, dispatchEvent() {} };
globalThis.location = { hash: '#/game/' + byDay.id };
const clockScreen = {
  isConnected: true, addEventListener: (k, fn) => clockEvents.set(k, fn), removeEventListener: k => clockEvents.delete(k),
};
stats.timeMs = 3600000 - 1000;
const stopClock = playClock(clockScreen, byDay);
tick();
check('inactive clock cannot unlock the first hour', has('general.time#0'), false);
clockEvents.get('pointerdown')();
tick();
check('the active clock unlocks at exactly one hour', [progress(def('general.time')).value, gotAt('general.time#0')], [1, now]);
tick();
check('continued play updates fractional-hour progress', progress(def('general.time')).value, (3600000 + 1000) / 3600000);
stopClock();
check('clock stores active-time progress', JSON.parse(storage.get('wg.stats')).ach.n['general.time'], 1);
check('clock activity alone adds no play day', progress(def('general.days')).value, 3);
Object.assign(globalThis, { setInterval: realInterval, clearInterval: realClear });
delete globalThis.window;
delete globalThis.document;
delete globalThis.location;

end('letters', { guesses: ['cat', 'bat', 'rat'], tries: 4 });
end('letters', { guesses: ['cat', 'bat'], tries: 2, status: 'lost' });
check('Letters speed and last-try awards require the matching win', ['letters.fast', 'letters.lastTry'].map(has), [false, false]);
end('letters', { guesses: ['cat', 'bat'], tries: 4 });
check('exactly two guesses wins the speed award only', ['letters.fast', 'letters.lastTry'].map(has), [true, false]);
const letters = newGame({ mode:'letters', lang:'en', secret:'abcde', len:5, tries:4 });
const playRow = (game, word) => { game.guesses.push(word); recordLettersMove(game, word); };
for (const word of ['abced', 'abxyz', 'xxcde', 'xbcde']) playRow(letters, word);
check('earlier green fields still count toward total greens', progress(def('letters.green')).value, 12);
check('old greens and mixed green/yellow rows do not qualify', ['letters.newGreens', 'letters.yellowRow'].map(has), [false, false]);
letters.status = 'won';
recordLettersEnd(letters);
recordAchievementEnd(letters, 'letters');
check('last allowed try award and limit persist in lifetime history',
  [gotAt('letters.lastTry'), JSON.parse(storage.get('wg.stats')).rec[letters.id].tries], [now, 4]);
const colors = newGame({ mode:'letters', lang:'en', secret:'abcde', len:5, tries:6 });
playRow(colors, 'bcxxa');
check('three yellow fields cannot earn the signal', has('letters.yellowRow'), false);
playRow(colors, 'bcdfa');
check('exactly four yellow fields and no green qualify', has('letters.yellowRow'), true);
playRow(colors, 'abxde');
check('four new greens qualify on a non-winning row', [has('letters.newGreens'), colors.status], [true, 'playing']);
const freeRows = newGame({ mode:'letters', lang:'en', secret:'abcde', tries:0 });
playRow(freeRows, 'abcde');
check('practice guesses add no green fields', progress(def('letters.green')).value, 16);

const move=(words=['cat'],fields={})=>({kind:'play',words:words.map(w=>({w})),score:20,placed:Array(3).fill({ch:'a'}),...fields});
const placed = (ch, r = 0, c = 0, blank = false) => ({ ch, r, c, blank });
const premiumMove = (lang, board, tiles, score = 20, options = {}) =>
  playChallenges(move(['cat'], { placed: tiles, score, ...options }), { state: { lang, board } });
for (const [lang, letter] of [['pl', 'ź'], ['en', 'q'], ['en', 'z']]) {
  check(lang + ' top letter ' + letter, premiumMove(lang, 'bonus', [placed(letter)]), ['tiles.topLetter']);
  check(lang + ' top letter blank ' + letter, premiumMove(lang, 'bonus', [placed(letter, 0, 0, true)]), []);
}
check('Polish z is not worth the most', premiumMove('pl', 'bonus', [placed('z')]), []);
check('English x is not worth the most', premiumMove('en', 'bonus', [placed('x')]), []);
check('top letter outside a triple-letter square', premiumMove('pl', 'classic', [placed('ź')]), []);
check('one blank is insufficient', premiumMove('en', 'classic', [placed('c', 0, 0, true), placed('a', 0, 1)]), []);
check('two blanks in one move qualify', premiumMove('en', 'classic', [placed('c', 0, 0, true), placed('a', 0, 1, true)]), ['tiles.twoBlanks']);
check('nine points on triple word qualify', premiumMove('en', 'classic', [placed('a')], 9), ['tiles.smallTriple']);
check('ten points on triple word do not qualify', premiumMove('en', 'classic', [placed('a')], 10), []);
check('triple letter under ten is irrelevant', premiumMove('en', 'bonus', [placed('a')], 9), []);
check('hinted placements are excluded', premiumMove('en', 'bonus', [placed('z')], 20, { hinted: 'small' }), []);
check('vote-approved placements are excluded', premiumMove('en', 'bonus', [placed('z')], 20, { approved: ['cat'] }), []);
check('reused triple word qualifies when rules score it again',
  playChallenges(move(['cat'], { placed:[placed('a', 0, 1)], score:9, words:[{ w:'cat', r:0, c:0, across:true }] }),
    { state:{ board:'classic', lang:'en', rules:{ premiums:'always' } } }), ['tiles.smallTriple']);
const fairTiles = { mode: 'tiles', state: { rules: {} } };
check('score below thirty keeps the best without awarding a tier',
  [recordAchievementBest('tiles.bestMove', 29, fairTiles), progress(def('tiles.bestMove')).value], [[], 29]);
check('lower scores cannot replace the best', recordAchievementBest('tiles.bestMove', 12, fairTiles), []);
check('a value of 100 earns all single-move tiers', recordAchievementBest('tiles.bestMove', 100, fairTiles).length, 5);
recordAchievementBest('tiles.bestMove', 102, { ...fairTiles, practice:true });
check('practice cannot replace the best eligible score', progress(def('tiles.bestMove')).value, 100);

function finishTiles(board, reason, practice = false) {
  const state = newTiles({ lang:'en', board, players:[{}, { cpu:'hard' }] });
  state.moves.push({ kind:'pass', p:0 });
  state.over = { reason, winner: 1 };
  const game = newGame({ mode:'tiles', lang:'en', state, practice });
  recordMove(game, {});
  const result = recordTilesEnd(game, 0, {});
  if (result.finished) recordTilesBoardSize(game, result.boardSize);
  return result;
}
check('three distinct sizes are supported', tilesSizesNeeded, 3);
finishTiles('quick', 'passes');
finishTiles('classic', 'out');
finishTiles('bonus', 'out');
finishTiles('big', 'resign');
finishTiles('big', 'out', true);
check('same-sized layouts, resignations and practice cannot complete the size award',
  [Object.keys(stats.ach.tilesSizes), has('tiles.boardSizes')], [['11', '15'], false]);
check('loss on the third size qualifies', [finishTiles('big', 'passes').finished, has('tiles.boardSizes')], [1, true]);

delete stats.ach.n[multiplayerWins];
for (let i = 0; i < 4; i++) delete stats.ach.got[`${multiplayerWins}#${i}`];
const mpCount = () => progress(def(multiplayerWins)).value;
const mpState = (names, setup = {}) => newTiles({ lang: 'en', first: 0, seed: 3,
  players: names.map(name => ({ name })), rules: { rating: false }, ...setup });
const mpLink = { role: 'host', kind: 'web', me: 0, local: [] };
const mpFinish = (state, link = mpLink) => {
  const game = newGame({ mode: 'tiles', state, lang: state.lang, link });
  if (state.moves.some(m => m.p === link?.me)) recordMove(game, {});
  recordTilesEnd(game, link?.me ?? -1, {});
  return game;
};
const mpResult = (names, scores, winner, setup = {}) => {
  const state = mpState(names, setup);
  state.moves = names.map((_, p) => ({ kind: 'pass', p }));
  state.scores = scores;
  state.over = { reason: 'passes', winner };
  return state;
};
const firstMpGame = mpFinish(mpResult(['Ola', 'Jan'], [150, 51], 0));
check('first linked win earns the common tier with a date', [mpCount(), gotAt(multiplayerWins + '#0')], [1, now]);
check('a margin of 99 points does not earn the challenge', has('tiles.winByHundred'), false);
recordTilesEnd(firstMpGame, 0, {});
check('reprocessing the finished round does not count it twice', mpCount(), 1);
mpFinish(mpResult(['Ola', 'JAN'], [80, 80], -1), { ...mpLink, kind: 'bt' });
check('a draw records the rival once and awards no win', [mpCount(), Object.keys(stats.ach.tilesRivals)], [1, ['name:jan']]);
mpFinish(mpResult(['Ola', 'Mia'], [30, 50], 1), { ...mpLink, kind: 'lan' });
check('the losing phone records the rival without a win', [mpCount(), stats.ach.tilesRivals['name:mia']], [1, true]);
mpFinish(mpResult(['Ola', 'Excluded'], [190, 2], 0, { rules: { undo: true } }));
mpFinish(mpResult(['Ola', 'Local'], [190, 2], 0), null);
check('practice and a shared-phone game give no multiplayer credit', [mpCount(), Object.keys(stats.ach.tilesRivals)], [1, ['name:jan', 'name:mia']]);

const duelState = mpState(['Ola', 'Jan']);
const olaPassed = tilesApply(duelState, { type: 'pass' });
mpFinish(tilesApply(olaPassed, { type: 'resign', p: 1 }));
mpFinish(tilesApply(tilesApply(olaPassed, { type: 'pass', away: true }), { type: 'resign', p: 1 }));
mpFinish(tilesApply(tilesApply(olaPassed, { type: 'timeout' }), { type: 'resign', p: 1 }));
check('early resignation, host skip and timeout do not give a win', mpCount(), 1);
const bothPassed = tilesApply(olaPassed, { type: 'pass' });
mpFinish(tilesApply(bothPassed, { type: 'resign', p: 1, removed: true }));
check('taking a disconnected opponent out does not award a win', mpCount(), 1);
mpFinish(tilesApply(bothPassed, { type: 'resign', p: 1 }));
check('voluntary resignation after both players move counts', mpCount(), 2);

const fourNames = ['Ola', 'Jan', 'Mia', 'Lee'];
const guest = { role: 'guest', kind: 'lan', me: 0 };
mpFinish(mpResult(fourNames, [140, 50, 40, 35], 0, { hostLocal: [1] }), guest);
mpFinish(mpResult(fourNames, [140, 50, 40, 35], 0), guest);
mpFinish(mpResult(fourNames, [140, 50, 40, 35], 0, { hostLocal: [],
  players: fourNames.map((name, p) => ({ name, cpu: p === 3 ? 'easy' : null })) }), guest);
check('four-way challenge excludes shared phones, legacy unknown seats and computers', has('tiles.winFour'), false);
mpFinish(mpResult(fourNames, [140, 40, 35, 38], 0, { hostLocal: [] }), guest);
check('four separate human players and a 100-point lead award both challenges on the guest phone',
  [has('tiles.winFour'), has('tiles.winByHundred')], [true, true]);
mpFinish(mpResult(['Ola', 'Bo', 'Iga'], [20, 20, 20], -1));
check('five named rivals across games unlock the challenge on a draw',
  [Object.keys(stats.ach.tilesRivals).sort(), gotAt('tiles.fiveRivals')],
  [['name:bo', 'name:iga', 'name:jan', 'name:lee', 'name:mia'], now]);
const mpBackup = structuredClone(backupData(['achievements']));
restoreBackup(checkedBackup({ data: { achievements: { n: {}, got: {},
  tilesRivals: { 'name:jan': true, 'name:zoe': true, 'name:ewa': true } } } }), 'replace');
restoreBackup(checkedBackup({ data: mpBackup }), 'merge');
check('backup merges the rival set without duplicates and keeps the earned date',
  [Object.keys(stats.ach.tilesRivals).sort(), gotAt('tiles.fiveRivals'), mpCount()],
  [['name:bo', 'name:ewa', 'name:iga', 'name:jan', 'name:lee', 'name:mia', 'name:zoe'], now, 6]);
restoreBackup(checkedBackup({ data: mpBackup }), 'replace');
check('backup replacement restores the saved rivals', stats.ach.tilesRivals, mpBackup.achievements.tilesRivals);
restoreBackup({ achievements: { n: {}, got: {}, tilesRivals: { 'name:jan': true, 'name:zoe': true, 'name:ewa': true } } }, 'replace');
restoreBackup({ achievements: { n: {}, got: {}, tilesRivals: { 'name:jan': true, 'name:bo': true, 'name:iga': true } } }, 'merge');
check('merging two incomplete sets can earn five rivals', [Object.keys(stats.ach.tilesRivals).length, has('tiles.fiveRivals')], [5, true]);
restoreBackup(mpBackup, 'replace');

const oldStats = {
  timeMs: 16 * 3600000,
  ach: { since: 123, fair: 1, n: { 'connect.bonus': 50 }, got: { 'connect.bonus#0': 456 } },
  rec: {
    g: { m:'guess', end:'won', at:e7Day(1), ea:e7Day(1), g:6, cat:'animals', lang:'en' },
    l: { m:'letters', end:'won', at:e7Day(2), ea:e7Day(3), g:2, tries:2, gr:24 },
    c: { m:'connect', end:'left', at:e7Day(4), ea:e7Day(25), b:10 },
    pc: { m:'connect', at:e7Day(4), b:50, pr:1 },
    t: { m:'tiles', end:'done', at:e7Day(4), ea:e7Day(5), finished:1, boardSize:11, ownBest:{ score:60 } },
    t2: { m:'tiles', end:'done', at:e7Day(5), ea:e7Day(5), finished:1, boardSize:15 },
    t3: { m:'tiles', end:'done', at:e7Day(5), ea:e7Day(5), finished:1, boardSize:21 },
  },
};
const oldGame = { id:'l', mode:'letters', lang:'en', tries:2, status:'won', secret:'abcde',
  guesses:['bcdea', 'abcde'], endedAt:e7Day(3) };
const oldActive = { id:'a', mode:'letters', lang:'en', tries:6, status:'playing', secret:'abcde',
  guesses:['abxde'], updated:e7Day(6) };
const oldTiles = { id:'x', mode:'tiles', lang:'pl', status:'over', endedAt:e7Day(7),
  state:{ lang:'pl', board:'bonus', players:[{}, {}], rules:{}, moves:[
    move(['a'], { p:0, placed:[placed('ź'), placed('a', 0, 1, true), placed('b', 0, 2, true)], score:45 }),
    move(['a'], { p:1, placed:[placed('a', 1, 3)], score:3 }),
  ] } };
const oldHistory = { 'wg.saves':[oldActive], 'wg.finished':[oldGame, oldTiles],
  'wg.kept':[oldGame, { id:'empty', mode:'letters', lang:'pl', guesses:[], status:'gaveup', endedAt:e7Day(9) }] };
const historical = reload(oldStats, oldHistory);
check('old stats, saves and kept games load together', historical.status, 0);
const migrated = JSON.parse(historical.stdout);
check('startup backfill is silent', migrated.notices, 0);
check('migration preserves previously earned tier dates', migrated.ach.got['connect.bonus#0'], 456);
check('historical hours, days, greens and best move',
  Object.keys(newLadders).map(id => migrated.ach.n[id]), [16, 7, 28, 60]);
check('historical Connect boards never backfill retired progress',
  [migrated.ach.n['connect.bonusBoard'], migrated.ach.got['connect.bonusBoard#0']], [undefined, undefined]);
const retiredBonus = { ...oldStats, ach: {
  ...oldStats.ach,
  n: { ...oldStats.ach.n, 'connect.bonusBoard': 10 },
  got: { ...oldStats.ach.got, 'connect.bonusBoard#0': 123 },
  dots: { menu: true, tabs: ['connect'], ids: ['connect.bonusBoard'] },
} };
const retiredReload = JSON.parse(reload(retiredBonus, oldHistory).stdout).ach;
check('retired bonus progress and award date survive reload',
  [retiredReload.n['connect.bonusBoard'], retiredReload.got['connect.bonusBoard#0']], [10, 123]);
check('a retired bonus board does not leave any new dots', retiredReload.dots, { menu: false, tabs: [], ids: [] });
retiredBonus.ach.dots = { menu: true, tabs: ['connect', 'letters'], ids: ['connect.bonusBoard', 'letters.fast'] };
check('reload preserves active unread achievements and their indicators',
  JSON.parse(reload(retiredBonus, oldHistory).stdout).ach.dots, { menu: true, tabs: ['letters'], ids: ['letters.fast'] });
for (const id of newChallenges) check('saved data backfills ' + id, Number.isFinite(migrated.ach.got[id]), true);
check('historical hours award only reached tiers',
  TIERS.map((_, i) => Number.isFinite(migrated.ach.got['general.time#'+i])), [true, true, true, false, false]);
check('a reload does not rescan or overwrite migrated awards',
  JSON.parse(reload({ ...oldStats, ach:migrated.ach }, oldHistory).stdout).ach, migrated.ach);

const retainedDay = Object.keys(stats.ach.days)[0];
const mergedDays = { [retainedDay]:true, '2026-2-9':true, '2026-2-10':true };
const daysBeforeMerge = Object.keys(stats.ach.days).length;
const restoredData = { achievements:{ n:{}, got:{}, days:mergedDays, tilesSizes:{} } };
restoreBackup(restoredData, 'merge');
check('restoring merges known dates and deduplicates overlaps', progress(def('general.days')).value, daysBeforeMerge + 2);
restoreBackup(restoredData, 'merge');
check('restoring the same date collection twice is idempotent', progress(def('general.days')).value, daysBeforeMerge + 2);
check('the merged play dates belong to the achievement backup', backupData(['achievements']).achievements.days['2026-2-10'], true);
for(const [words,keys] of [[['cat'],[]],[['cat','dog'],[]],[['cat','dog','hen'],['tiles.multi3']],
 [['abcdefgh'],['tiles.len8']],[['abcdefghij'],['tiles.len8','tiles.len10']],[['ananas'],['tiles.triple']]])
 check('move '+words,playChallenges(move(words)),keys);
check('all seven with no bingo bonus',playChallenges(move(['cat'],{placed:Array(7).fill({})})),['tiles.bingo']);
for(const pct of [null,undefined,Infinity,NaN,-1,1.001,50]) check('rarity excluded '+pct,playChallenges(move(),{rarePct:pct}),[]);
for(const pct of [0,.5,1]) check('rarity included '+pct,playChallenges(move(),{rarePct:pct}),['tiles.rare1']);
for(const hinted of [true,'small','big','master']) check('hinted move '+hinted,playChallenges(move(['abcdefghij'],{hinted})),[]);
check('approved move excluded',playChallenges(move(['abcdefghij'],{approved:['abcdefghij']})),[]);
check('no retired point challenge',playChallenges(move(['cat'],{score:1000})),[]);
const duel=(cpu='expert',reason='out')=>({players:[{}, {cpu}],rules:{rating:'score'},log:[],over:{winner:0,reason}});
check('expert duel',gameChallenges(duel(),[0]),['tiles.beatHard','tiles.beatExpert']);
check('hard duel',gameChallenges(duel('hard','passes'),[0]),['tiles.beatHard']);
check('any eligible rules',gameChallenges({...duel(),board:'bonus',rules:{rating:false,bingo:100,time:{seconds:5}}},[0]),['tiles.beatHard','tiles.beatExpert']);
for(const reason of ['resign','ended',undefined]) check('non-natural ending '+reason,gameChallenges(duel('expert',reason),[0]),reason===undefined?['tiles.beatHard','tiles.beatExpert']:[]);
check('remote winner excluded',gameChallenges(duel(),[1]),[]);
check('CPU seat excluded',gameChallenges({...duel(),over:{winner:1,reason:'out'}},[1]),[]);
check('three seats excluded',gameChallenges({...duel(),players:[{}, {cpu:'expert'},{}]},[0,2]),[]);
check('two CPUs excluded',gameChallenges({...duel(),players:[{cpu:'hard'},{cpu:'expert'}]},[0]),[]);
check('practice duel excluded',gameChallenges({...duel(),rules:{rating:true}},[0]),[]);
check('resigned match excluded',gameChallenges({...duel(),log:[{type:'resign',p:1}]},[0]),[]);
check('draw excluded',gameChallenges({...duel(),over:{winner:-1,reason:'out'}},[0]),[]);
// Final-turn scores come from settled plays, not the rack/time-adjusted final totals.
const comeback = {
 players: [{}, {cpu: 'easy'}], rules: {}, log: [], out: [false, false],
 moves: [{p:0,kind:'play',score:10},{p:1,kind:'play',score:20},{p:0,kind:'play',score:15}],
 scores: [30,15], over: {winner:0,reason:'out',adjust:[5,-5]},
};
const photo = (s=comeback, mine=[0]) => gameChallenges(s,mine).includes('tiles.photoFinish');
check('last-turn comeback qualifies',photo(),true);
check('already leading before final turn excluded',photo({...comeback,moves:[{p:0,kind:'play',score:25},{p:1,kind:'play',score:20},{p:0,kind:'play',score:5}]}),false);
check('tied before final turn qualifies',photo({...comeback,moves:[{p:0,kind:'play',score:20},{p:1,kind:'play',score:20},{p:0,kind:'play',score:5}]}),true);
check('practice comeback excluded',photo({...comeback,rules:{undo:true}}),false);
check('remote comeback excluded',photo(comeback,[1]),false);
check('computer comeback excluded',photo({...comeback,players:[{cpu:'easy'},{}]}),false);
check('draw comeback excluded',photo({...comeback,over:{winner:-1,reason:'out'}}),false);
check('resignation comeback excluded',photo({...comeback,over:{winner:0,reason:'resign'}}),false);
check('missing history cannot earn comeback',photo({...comeback,moves:[]}),false);
check('multiplayer human comeback qualifies',photo({...comeback,players:[{},{},{}],scores:[30,15,12],out:[false,false,false]}),true);
check('final pass compares before that pass',photo({...comeback,moves:[...comeback.moves,{p:1,kind:'pass'},{p:0,kind:'pass'}],over:{winner:0,reason:'passes'}}),false);
check('settlement can break tie on final pass',photo({...comeback,moves:[{p:0,kind:'play',score:20},{p:1,kind:'play',score:20},{p:0,kind:'pass'}],over:{winner:0,reason:'passes'}}),true);
check('withdrawn plays do not inflate prior score',photo({...comeback,moves:[{p:0,kind:'withdrawn',score:100},...comeback.moves]}),true);
check('grant comeback records earned date',grant('tiles.photoFinish',{mode:'tiles',state:comeback}),['tiles.photoFinish']);
check('comeback earned date',gotAt('tiles.photoFinish'),now);
// Owner 2026-12-06: a new achievement marks the menu, its game tab and itself; each clears on its own.
check('new achievement marks menu, tab and card', [achievementDots().menu, achievementDots().tabs.includes('tiles'), achievementDots().ids.includes('tiles.photoFinish')], [true, true, true]);
clearAchievementDot('menu');
clearAchievementDot('tabs', 'tiles');
check('opening the screen and the tab keeps the card dot', [achievementDots().menu, achievementDots().tabs.includes('tiles'), achievementDots().ids.includes('tiles.photoFinish')], [false, false, true]);
clearAchievementDot('ids', 'tiles.photoFinish');
check('tapping the achievement clears its dot', achievementDots().ids.includes('tiles.photoFinish'), false);
// Exercise the production settled-move cursor, including remote/CPU/replayed/pending actions.
const source=read('app/js/tiles-game.js');
const hook=source.slice(source.indexOf('  function countAchievements('),source.indexOf('  function pickLetter('));
function counter({linked=false,seat=0,practice=false}={}) {
 const calls=[], game={mode:'tiles',practice,achDone:0};
 const ctx={game,linked,linkMe:seat,lex:{count:100},people:[0,2],counts,cpu:p=>p===1,
 S:{players:[{},{cpu:'expert'},{}],rules:{rating:'score'},moves:[],pending:null,board:'classic',lang:'en'},rankOf:()=>99,
 listedPct:()=>.5,playChallenges,gameChallenges,recordAchievementBest:(id,n)=>calls.push([id,n]),
 bump:(id,n,g)=>{if(counts(g))calls.push([id,n]);},grant:id=>calls.push([id]),putSave(){}};
 return {ctx,calls,count:runInNewContext('('+hook+')',ctx)};
}
for(const options of [{},{linked:true},{linked:true,seat:2},{practice:true}]) {
 const c=counter(options); c.ctx.S.moves=[{...move(),p:0},{...move(),p:1},{...move(),p:2}];
 c.count();const n=options.practice?0:options.linked?1:2;
 check('only owned seats '+JSON.stringify(options),c.calls.filter(x=>x[0]==='tiles.words').length,n);
 check('new tiles counted '+JSON.stringify(options),c.calls.filter(x=>x[0]==='tiles.letters').map(x=>x[1]),Array(n).fill(3));
 check('single-move best only sees owned settled moves '+JSON.stringify(options),
   c.calls.filter(x=>x[0]==='tiles.bestMove').map(x=>x[1]),Array(n).fill(20));
 const before=structuredClone(c.calls);c.count();check('replay does not duplicate '+JSON.stringify(options),c.calls,before);
}
const pending=counter();pending.ctx.S.moves=[{...move(),p:0}];pending.ctx.S.pending={before:{moves:[]}};
pending.count();check('unsettled move waits',pending.calls,[]);
pending.ctx.S.pending=null;pending.count();check('settled move counts once',pending.calls.filter(x=>x[0]==='tiles.words').length,1);
const delayed = counter();
delayed.ctx.lex = null;
delayed.ctx.S.moves = [move(['cat'], { p: 0, score: 60 })];
delayed.count();
check('missing frequencies cannot block settled move progress', delayed.calls,
  [['tiles.words', 1], ['tiles.letters', 3], ['tiles.bestMove', 60]]);
delayed.ctx.lex = { count: 100 };
delayed.count();
delayed.count();
check('late frequencies only add the rarity award once', delayed.calls.slice(3), [['tiles.rare1']]);
const placementCounter=counter();
placementCounter.ctx.S.moves=[move(['cat'],{ p:0, score:9, placed:[placed('c',0,0,true),placed('a',0,1,true)] })];
placementCounter.count();
check('settled production move grants both placement awards',
  placementCounter.calls.filter(x=>['tiles.twoBlanks','tiles.smallTriple'].includes(x[0])).map(x=>x[0]), ['tiles.twoBlanks','tiles.smallTriple']);
const finalCounter=counter();
finalCounter.ctx.S={...comeback,players:comeback.players,moves:comeback.moves.map(m=>({...move(),...m}))};
finalCounter.count(true);
check('production end hook grants comeback',finalCounter.calls.some(c=>c[0]==='tiles.photoFinish'),true);
const practiceFinal=counter({practice:true});practiceFinal.ctx.S=finalCounter.ctx.S;practiceFinal.count(true);
check('production practice end excludes comeback',practiceFinal.calls,[]);
check('production end hook includes Letters losses',read('app/js/letters-game.js').includes("status === 'won' || status === 'lost'"),true);
for(const [file,mode] of [['letters-game.js','letters'],['connect-game.js','connect']])
 check('production end hook '+mode,read('app/js/'+file).includes(`recordAchievementEnd(game, '${mode}'`),true);
// Set a useful mixed ledger for the existing screen/detail/notice checks.
for(const d of TIERED) stats.ach.n[d.id]=0;
for(const key of Object.keys(stats.ach.got)) delete stats.ach.got[key];
stats.ach.n['letters.finished']=5;stats.ach.got['letters.finished#0']=now;
stats.ach.n[multiplayerWins] = 6;
stats.ach.got[multiplayerWins + '#0'] = now;
stats.ach.got['tiles.bingo']=now;stats.ach.got['tiles.points#0']=now-1;
stats.ach.got['connect.bonusBoard#0'] = retiredReload.got['connect.bonusBoard#0'];
// Render the actual screen and run the global notice listener against a tiny DOM stand-in.
const listeners = new Map(), notices = [], timers = [];
globalThis.window = { location: { hash: '#/' }, addEventListener() {} };
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
Object.defineProperty(globalThis, 'document', { configurable: true, writable: true, value: {
  documentElement: {},
  addEventListener(type, fn) { listeners.set(type, [...(listeners.get(type) ?? []), fn]); },
  dispatchEvent(event) { for (const fn of listeners.get(event.type) ?? []) fn(event); },
  createRange() { return {}; },
  createElement() {
    const buttons = { '[data-see]': { hidden: false, addEventListener() {} }, };
    return { attrs: {}, addEventListener(type, fn) { this.onclick = fn; }, setAttribute(k, v) { this.attrs[k] = v; }, remove() { notices.splice(notices.indexOf(this), 1); },
      querySelector(selector) { return this.innerHTML.includes(selector.slice(1, -1)) ? buttons[selector] : null; } };
  },
  body: { append(node) { notices.push(node); } },
} });
const realTimeout = globalThis.setTimeout;
globalThis.setTimeout = (fn, ms) => { timers.push({ fn, ms }); };
const { achievementsScreen, statsScreen } = await import('../app/js/screens.js');
const { t, setLang, num, dateTime } = await import('../app/js/i18n.js');
const tabClicks = new Map();
const root = {
  innerHTML: '',
  querySelector() { return null; },
  querySelectorAll(selector) {
    if (selector !== '[data-ach-tab]') return [];
    return [...this.innerHTML.matchAll(/data-ach-tab="([^"]+)"/g)].map(([, mode]) => ({
      dataset: { achTab: mode },
      addEventListener(type, fn) { if (type === 'click') tabClicks.set(mode, fn); },
    }));
  },
};
const gameTabLabels = (html, firstLabel) => {
  const tabs = [...html.matchAll(/<button([^>]*role="tab"[^>]*)>([\s\S]*?)<\/button>/g)];
  const labels = [firstLabel,
    ...['guess', 'letters', 'connect', 'tiles'].map(mode => 'mode.' + mode)].map(key => t(key));
  return [tabs.map(([, attrs, body]) => [attrs.match(/aria-label="([^"]+)"/)?.[1], body.includes('<svg'), body.replace(/<[^>]+>/g, '')]),
    labels.map(label => [label, true, ''])];
};
achievementsScreen(root);
tabClicks.get('guess')();
stats.ach.dots.tabs.push('general', 'all');
achievementsScreen(root);
check('the legacy general dot appears once on All',
  [achievementDots().tabs.filter(tab => tab === 'general' || tab === 'all'),
    root.innerHTML.match(/data-ach-tab="all"[^>]*>(.*?)<\/button>/)?.[1].includes('class="new-dot"')],
  [['all'], true]);
tabClicks.get('all')();
check('opening All clears both stored tab dots and keeps the general card dot',
  [stats.ach.dots.tabs.filter(tab => tab === 'general' || tab === 'all'),
    root.innerHTML.match(/data-ach="general.days"[^>]*>(.*?)<\/button>/)?.[1].includes('class="new-dot"')],
  [[], true]);
for (const lang of ['en', 'pl']) {
  setLang(lang);
  for (const d of [...TIERED, ...CHALLENGES]) {
    check(`${lang}: achievement name ${d.id}`, t('ach.' + d.id) !== 'ach.' + d.id, true);
    const description = t(`ach.${d.id}.d`);
    check(`${lang}: achievement description ${d.id}`, description !== `ach.${d.id}.d`, true);
    check(`${lang}: concise achievement description ${d.id}`,
      /bez pomocy|niezależnie od wyniku|without (?:help|assists)|unassisted|win or lose/i.test(description)
      || description.includes(t('mode.' + d.game) + ' '), false);
  }
  check(`${lang}: lifetime bonus name`, t('ach.connect.bonus'), lang === 'en' ? 'A little extra' : 'Na dokładkę');
  check(`${lang}: retired bonus text is absent`,
    ['ach.connect.bonusBoard', 'ach.connect.bonusBoard.d'].map(key => t(key)), ['ach.connect.bonusBoard', 'ach.connect.bonusBoard.d']);
  check(`${lang}: every-length description gives both bounds`, /\b3\b.*\b13\b/.test(t('ach.letters.everyLength.d')), true);
  check(`${lang}: final tier names`, TIERS.map(k => t('tier.' + k)), lang === 'en' ? ['Common','Rare','Epic','Legendary','Mythical'] : ['Zwykły','Rzadki','Epicki','Legendarny','Mityczny']);
  check(`${lang}: action language`, t('ach.see'), lang === 'en' ? 'See it' : 'Zobacz');
  achievementsScreen(root);
  const html = root.innerHTML;
  check(`${lang}: Achievements game tabs have icons and translated accessible names`, ...gameTabLabels(html, 'col.all'));
  check(`${lang}: every summary shape has a visible tier label`,
    [...html.matchAll(/class="ach-count"><span class="ach-count-pair"><b class="num">[^<]+<\/b><svg[^]*?<\/svg><\/span><small>([^<]+)<\/small>/g)].map(m => m[1]), TIERS.map(k => t('tier.' + k)));
  check(`${lang}: selected tab name is not repeated as a heading`, html.includes(`>${t('col.all')}</h2>`), false);
  check(`${lang}: thirty-five achievement squares`, (html.match(/data-ach="/g) ?? []).length, 35);
  const cards = [...html.matchAll(/<button[^>]*data-ach="([^"]+)"[^>]*>([\s\S]*?)<\/button>/g)];
  const winsCard = cards.find(([, id]) => id === multiplayerWins)[2];
  check(`${lang}: multiplayer wins show four pips`, (winsCard.match(/class="ach-shape"/g) ?? []).length, 4);
  check(`${lang}: multiplayer wins show progress toward the next threshold`,
    winsCard.match(/aria-valuemax="(\d+)" aria-valuenow="(\d+)"/)?.slice(1), ['10', '6']);
  const achievements = [...TIERED, ...CHALLENGES];
  check(`${lang}: All cards use the corresponding game glyph`,
    cards.map(([, id, body]) => [id, body.match(/class="glyph ([^"]+)"/)?.[1]]).sort(),
    achievements.map(d => [d.id, d.game]).sort());
  for (const game of ['guess', 'letters', 'connect', 'tiles']) {
    tabClicks.get(game)();
    check(`${lang}: ${game} tab shows only its cards`, [...root.innerHTML.matchAll(/data-ach="([^"]+)"/g)].map(m => m[1]).sort(),
      achievements.filter(d => d.game === game).map(d => d.id).sort());
    check(`${lang}: ${game} tab cards omit game glyphs`,
      [...root.innerHTML.matchAll(/<button[^>]*data-ach="[^"]+"[^>]*>([\s\S]*?)<\/button>/g)].some(([, body]) => body.includes('class="glyph ')), false);
  }
  tabClicks.get('all')();
  check(`${lang}: earlier awards section is absent`, html.includes('earlier-ach'), false);
  check(`${lang}: retired award date is hidden`, html.includes(t('ach.got', { d: dateTime(now - 1) })), false);
  check(`${lang}: retired award has no active tile`, html.includes('data-ach="tiles.points"'), false);
  check(`${lang}: twelve progress bars`, (html.match(/role="progressbar"/g) ?? []).length, 12);
  check(`${lang}: fifty-nine tier pips plus summary`, (html.match(/class="ach-shape"/g) ?? []).length, 64);
  check(`${lang}: no challenge frames`, (html.match(/class="ach-frame"/g) ?? []).length, 0);
  check(`${lang}: locked and earned tiles`, html.includes('ach-tile locked') && html.includes('ach-tile earned'), true);
  check(`${lang}: no counted-since timestamp`, html.includes(t('ach.since', { d: dateTime(stats.ach.since) })), false);
  check(`${lang}: summary counts only milestone tiers`, html.includes(t('ach.tiers', {
    a: num(2), b: num(59),
  })), true);
  for (const key of ['tiers', 'milestones', 'challenges', 'see', 'earned', 'detail']) check(`${lang}: translated ${key}`, t('ach.' + key) !== 'ach.' + key, true);
  statsScreen(root, null, () => {});
  check(`${lang}: Statistics game tabs have icons and translated accessible names`, ...gameTabLabels(root.innerHTML, 'stats.general'));
  check(`${lang}: Statistics has no achievements button`, root.innerHTML.includes('href="#/achievements"'), false);
}

const achievementGrids = () => [...JSDOM.fragment(root.innerHTML).querySelectorAll('.ach-grid')]
  .map(grid => [...grid.querySelectorAll('[data-ach]')].map(card => card.dataset.ach));
const { n: priorProgress, got: priorAwards } = stats.ach;
const priorTimeMs = stats.timeMs;
stats.timeMs = 0;
stats.ach.n = {
  'general.time': 0.801, 'guess.finished': 4, 'letters.finished': 20,
  'connect.words': 200, 'connect.boards': 24, 'connect.bonus': 40,
  'letters.green': 1000, 'tiles.words': 5000,
};
stats.ach.got = { 'letters.yellowRow': now, 'tiles.bingo': now, 'tiles.multiplayerWins#3': now };
setLang('en');
achievementsScreen(root);
check('All milestones use next-tier fractions, tier and game order, then name where applicable', achievementGrids()[0], [
  'general.time', 'letters.finished', 'connect.bonus', 'connect.words', 'connect.boards', 'guess.finished',
  'letters.green', 'tiles.words', multiplayerWins, 'tiles.bestMove', 'tiles.letters', 'general.days',
]);
check('All challenges keep their own grid and put earned cards in game order', achievementGrids()[1]?.slice(0, 3),
  ['letters.yellowRow', 'tiles.bingo', 'letters.longHaul']);

stats.ach.n['tiles.bestMove'] = 84;
stats.ach.n['tiles.letters'] = 9000;
tabClicks.get('tiles')();
check('Tiles milestones use overall completion and break ties by English name', achievementGrids()[0],
  [multiplayerWins, 'tiles.words', 'tiles.bestMove', 'tiles.letters']);
check('Tiles challenges put earned cards first and sort locked cards by name', achievementGrids()[1]?.slice(0, 4),
  ['tiles.bingo', 'tiles.winByHundred', 'tiles.boardSizes', 'tiles.smallTriple']);
setLang('pl');
achievementsScreen(root);
check('Tiles milestone ties use the current Polish names', achievementGrids()[0],
  ['tiles.words', multiplayerWins, 'tiles.bestMove', 'tiles.letters']);
tabClicks.get('all')();
Object.assign(stats.ach, { n: priorProgress, got: priorAwards });
stats.timeMs = priorTimeMs;

const { achievementIcon, tierShape } = await import('../app/js/achievement-icons.js');
check('lifetime Connect bonus uses the plus drawing', achievementIcon('connect.bonus').includes('M17.5 6.5v10m-5-5h10'), true);
for (const d of [...TIERED, ...CHALLENGES]) check('drawing: ' + d.id, achievementIcon(d.id).includes('undefined'), false);
const newIconIds = ['connect.bonus', ...Object.keys(newLadders), ...newChallenges, multiplayerWins, ...multiplayerChallenges];
const newDrawings = newIconIds.map(achievementIcon);
check('all seventeen new achievement drawings are distinct', new Set(newDrawings).size, 17);
check('new drawings differ from every old achievement drawing', [...TIERED, ...CHALLENGES]
  .filter(d => !newIconIds.includes(d.id)).some(d => newDrawings.includes(achievementIcon(d.id))), false);
const mythicalPath = tierShape(4).match(/d="([^"]+)"/)[1];
const points = [...mythicalPath.matchAll(/[ML]([^ ]+) ([^LZ ]+)/g)].map(m => [+m[1], +m[2]]);
check('AnkiGo Mythical has sixteen vertices', points.length, 16);
check('AnkiGo Mythical alternating radii', points.every(([x, y], i) => Math.abs(Math.hypot(x - 8, y - 8) - (i % 2 ? 2.9 : i % 4 ? 5.9 : 7.4)) < 1e-9), true);
check('AnkiGo Legendary keeps its four curved points', (tierShape(3).match(/C/g) ?? []).length, 1);
check('builder keeps approved rotation', achievementIcon('tiles.words').includes('rotate(-90 12 12)'), true);
setLang('en');
check('one global achievement listener', listeners.get('lexling:achievement').length, 1);
const announce = keys => listeners.get('lexling:achievement')[0]({ detail: { keys } });
announce(['tiles.bingo', 'guess.finished#0']);
check('only one notice visible at once', notices.length, 1);
check('notice has challenge name and accessible status', [notices[0].innerHTML.includes(t('ach.tiles.bingo')), notices[0].attrs.role], [true, 'status']);
const noticeArtwork = notices[0].innerHTML.split('<div class="ach-notice-actions">')[0];
check('notice shows the artwork without the achievement overlay',
  [noticeArtwork.includes('img/achievement.webp'), noticeArtwork.includes('<svg')], [true, false]);
check('notice lasts five seconds', timers[0].ms, 5000);
announce(['tiles.len10']);
check('later unlock joins the queue', notices.length, 1);
root.innerHTML = '<div>another screen</div>';
timers.shift().fn();
check('tier notice follows across screen changes', notices[0].innerHTML.includes(t('ach.guess.finished') + ' · ' + t('tier.common')), true);
timers.shift().fn();
check('later notice preserves queue order', notices[0].innerHTML.includes(t('ach.tiles.len10')), true);
timers.shift().fn();
check('notice queue clears completely', [notices.length, timers.length], [0, 0]);
announce(['guess.finished#0']);
check('local notice offers detail and dismissal',
  [notices[0].querySelector('[data-see]').hidden, notices[0].innerHTML.includes('data-dismiss'), !!notices[0].onclick], [false, true, true]);
timers.shift().fn();
check('menu link follows Statistics', /href="#\/stats"[^\n]+\n\s+<a href="#\/achievements"/.test(read('app/js/screens.js')), true);
const mainSource = read('app/js/main.js');
check('route opens achievement screen', mainSource.includes('achievements: achievementsScreen'), true);
check('Escape goes up from achievements', mainSource.includes("achievements: () => '#/'"), true);
// Detail renders the same live ledger, including reached dates and the next goal.
const noticeDocument = globalThis.document, dialogs = [];
globalThis.document = {
  documentElement: {},
  querySelectorAll: () => [...dialogs],
  createElement: () => ({ innerHTML: '', attrs: {}, handlers: {}, style: { setProperty() {} },
    setAttribute(k, v) { this.attrs[k] = v; }, addEventListener(k, fn) { this.handlers[k] = fn; },
    showModal() { this.open = true; }, close() { this.open = false; },
    remove() { const i = dialogs.indexOf(this); if (i >= 0) dialogs.splice(i, 1); },
  }),
  body: { append: d => dialogs.push(d) },
};
const { achievementDetail } = await import('../app/js/achievement-view.js');
for (const d of [...TIERED, ...CHALLENGES]) {
  achievementDetail(d.id);
  check('only one detail: ' + d.id, dialogs.length, 1);
  check('detail opens modally: ' + d.id, dialogs[0].open, true);
  check('detail description: ' + d.id, dialogs[0].innerHTML.includes(t('ach.' + d.id + '.d', { n: tilesSizesNeeded })), true);
  const html = dialogs[0].innerHTML;
  check('detail omits the locked label: ' + d.id, html.includes(t('ach.locked')), false);
  if (d.th) check('all detail thresholds: ' + d.id, d.th.every(n => html.includes('· ' + num(n))), true);
  else if (gotAt(d.id) === null) {
    // Owner 2026-12-06: no lock next to the icon - grey already says locked.
    check('locked challenge shows no lock and no steps: ' + d.id,
      !html.includes('class="lock"') && !html.includes('class="ach-step"'), true);
  } else check('earned challenge keeps its date: ' + d.id, html.includes(t('ach.got', { d: dateTime(gotAt(d.id)) })), true);
}
achievementDetail(multiplayerWins);
check('multiplayer win detail has four rows, an earned date and no mythical tier',
  [(dialogs[0].innerHTML.match(/class="ach-step[ "]/g) ?? []).length,
    dialogs[0].innerHTML.includes(t('ach.got', { d: dateTime(now) })),
    dialogs[0].innerHTML.includes(t('tier.mythical'))], [4, true, false]);
setLang('pl');
check('Polish multiplayer win description matches the supplied copy', t('ach.tiles.multiplayerWins.d'),
  'Wygrywaj partie z innymi graczami w trybie wieloosobowym.');
stats.timeMs = 1.5 * 3600000;
achievementDetail('general.time');
check('Polish detail and accessibility expose the current amount and thresholds in hours',
  [dialogs[0].innerHTML.includes('1,5 godz. / 5 godz.'), dialogs[0].innerHTML.includes('aria-valuetext="1,5 godz."'),
    dialogs[0].innerHTML.includes('200 godz.')], [true, true, true]);
setLang('en');
achievementDetail('letters.finished');
check('detail displays only the progress fraction below the bar',
  dialogs[0].innerHTML.match(/<small class="ach-step-count">([^<]+)<\/small>/)?.[1], '5 / 25');
check('detail retains earned tier date', dialogs[0].innerHTML.includes(t('ach.got', { d: dateTime(now) })), true);
let prevented = false, stopped = false;
dialogs[0].handlers.keydown({ key: 'Escape', preventDefault() { prevented = true; }, stopPropagation() { stopped = true; } });
check('Escape closes detail without navigating away', [dialogs[0].open, prevented, stopped], [false, true, true]);
globalThis.document = noticeDocument;
globalThis.setTimeout = realTimeout;

// Play through the production screens and read the notices before animations or results advance.
const dom = new JSDOM('<div id="root"></div>', { url: 'https://localhost/', pretendToBeVisual: true });
const browser = dom.window, boardRoot = browser.document.querySelector('#root');
const box = { left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100 };
const frames = new Map(), intervals = new Set(), gameTimers = [];
let frame = 0, releaseRarity;
const rarity = new Promise(resolve => { releaseRarity = resolve; });
Object.assign(globalThis, {
  window: browser, document: browser.document, location: browser.location, CustomEvent: browser.CustomEvent,
  innerWidth: 360, getComputedStyle: browser.getComputedStyle.bind(browser),
  matchMedia: query => ({ matches: query === '(pointer: fine)', addEventListener() {} }),
  ResizeObserver: class { observe() {} disconnect() {} },
  requestAnimationFrame(fn) { frames.set(++frame, fn); return frame; },
  cancelAnimationFrame(id) { frames.delete(id); },
  setInterval(fn) { intervals.add(fn); return fn; },
  clearInterval(fn) { intervals.delete(fn); },
  setTimeout(fn, ms) { gameTimers.push({ fn, ms }); },
  async fetch(url) {
    if (url === 'data/en/vocab.json') await rarity;
    return new Response(readFileSync(new URL('../app/' + url, import.meta.url)));
  },
});
browser.Range.prototype.getBoundingClientRect = () => box;
browser.HTMLElement.prototype.getBoundingClientRect = () => box;
browser.HTMLElement.prototype.scrollIntoView = browser.HTMLElement.prototype.scrollTo = () => {};
browser.HTMLElement.prototype.animate = function () {
  const animation = { cancel() {} };
  if (this.matches('.achievement-notice')) queueMicrotask(() => animation.onfinish?.());
  return animation;
};
browser.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
browser.HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new browser.Event('close')); };
// ui.js already registered its listener during the notice tests.
document.addEventListener('lexling:achievement', listeners.get('lexling:achievement')[0]);
const { settings } = await import('../app/js/store.js');
const { BLANK, sizeOf } = await import('../app/js/tiles.js');
const { tilesGameScreen } = await import('../app/js/tiles-game.js');
const { lettersGameScreen } = await import('../app/js/letters-game.js');
const { connectGameScreen } = await import('../app/js/connect-game.js');
settings.sound = false;
setLang('pl');
stats.ach.n = {};
stats.ach.got = {};
stats.ach.lengths = [];
stats.ach.days = { '2026-1-1': true, '2026-1-2': true };
stats.ach.tilesSizes = { 11: true, 21: true };
stats.ach.tilesRivals = {};
const query = selector => document.querySelector(selector);
const type = keys => {
  for (const key of keys) document.dispatchEvent(new browser.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
};
const openGame = (screen, fields) => {
  const game = newGame({ lang: 'en', ...fields });
  location.hash = '#/game/' + game.id;
  return screen(boardRoot, game.id).then(stop => ({ game, stop }));
};
const noticesNow = async () => {
  const names = [];
  for (let notice; (notice = query('.achievement-notice'));) {
    names.push(notice.querySelector('.ach-notice-text b').textContent);
    notice.click();
    await Promise.resolve();
  }
  return names.sort();
};
const namesOf = keys => keys.map(key => {
  const [id, tier] = key.split('#');
  return t('ach.' + id) + (tier === undefined ? '' : ' · ' + t('tier.' + TIERS[+tier]));
}).sort();
const clickSquare = (r, c, n) => {
  for (const event of ['pointerdown', 'pointerup']) {
    const pointer = new browser.MouseEvent(event, {
      bubbles: true, cancelable: true, clientX: (c + .5) * 100 / n, clientY: (r + .5) * 100 / n,
    });
    Object.defineProperties(pointer, { pointerId: { value: 1 }, isPrimary: { value: true } });
    query('.tb').dispatchEvent(pointer);
  }
};
const tilesWithRack = (board, rack) => {
  const state = newTiles({ lang: 'en', board, first: 0, seed: 3, players: [{}, { cpu: 'expert' }], rules: { rating: false } });
  state.racks[0] = rack;
  return state;
};
const blankState = tilesWithRack('classic', [BLANK, BLANK]);
blankState.cells[1] = { ch: 'a', by: 1 };
blankState.bag = [];
const blanks = await openGame(tilesGameScreen, { mode: 'tiles', state: blankState, toasted: true });
Object.defineProperty(query('.tl-motion'), 'offsetWidth', { value: 100 });
clickSquare(0, 0, sizeOf(blankState.board));
type('ct');
query('[data-act="play"]').click();
check('human Tiles move stores two assigned blank tiles', blanks.game.state.moves.at(-1)?.placed,
  [{ r: 0, c: 0, ch: 'c', blank: true }, { r: 0, c: 2, ch: 't', blank: true }]);
check('Tiles finishing move starts its score flight', [blanks.game.state.over?.reason, !!query('.tl-score-flight')], ['out', true]);
check('Tiles awards appear during the score flight with rarity still loading', await noticesNow(),
  namesOf(['general.days#0', 'tiles.twoBlanks', 'tiles.smallTriple', 'tiles.boardSizes',
    'tiles.photoFinish', 'tiles.beatHard', 'tiles.beatExpert']));
for (const [id, fn] of [...frames]) {
  frames.delete(id);
  fn(performance.now() + 20000);
}
gameTimers.find(timer => timer.ms === 1400)?.fn();
query('[data-act="endGo"]').click();
check('Tiles results do not repeat notices', [!!query('.result'), await noticesNow()], [true, []]);
blanks.stop();

const highState = tilesWithRack('bonus', ['q', 'a']);
highState.cells[1] = highState.cells[sizeOf(highState.board)] = { ch: 'a', by: 1 };
highState.cells[2] = highState.cells[2 * sizeOf(highState.board)] = { ch: 't', by: 1 };
const high = await openGame(tilesGameScreen, { mode: 'tiles', state: highState, toasted: true });
clickSquare(0, 0, sizeOf(highState.board));
type('q');
query('[data-act="play"]').click();
check('Tiles highest-value letter and score tiers show during play with rarity still loading', await noticesNow(),
  namesOf(['tiles.topLetter', 'tiles.bestMove#0', 'tiles.bestMove#1']));
releaseRarity();
await new Promise(resolve => setImmediate(resolve));
check('loading rarity does not repeat Tiles notices or progress', [await noticesNow(), stats.ach.n['tiles.words']], [[], 2]);
high.stop();

const phoneEvents = new Map(), hostConn = 'host', seatKey = 'ab'.repeat(16);
let resumeHello, proofReceived;
browser.__netMock = { lan: {
  addListener(event, fn) { phoneEvents.set(event, fn); return { remove() { phoneEvents.delete(event); } }; },
  async state() { return { connected: true }; },
  async send({ text }) {
    const m = JSON.parse(text);
    if (m.t === 'hello') resumeHello = m.resume;
    if (m.t === 'resumeProof') proofReceived();
  },
  async close() {},
} };
const fourPhoneSetup = { lang: 'en', first: 0, seed: 3, players: fourNames.map(name => ({ name })), rules: { rating: false } };
const guestRound = await openGame(tilesGameScreen, { id: 'guest-round', mode: 'tiles', state: newTiles(fourPhoneSetup),
  link: { role: 'guest', kind: 'lan', me: 0, conn: hostConn, id: 'guest-round', fresh: true } });
await new Promise(resolve => setImmediate(resolve));
const hostMessage = m => phoneEvents.get('message')({ id: hostConn, text: JSON.stringify(m) });
const passes = fourNames.map(() => ({ type: 'pass' }));
hostMessage({ t: 'welcome', id: guestRound.game.id, host: 1, seat: 0, log: passes, here: fourNames.map(() => true),
  setup: { ...fourPhoneSetup, hostLocal: [] }, seatKey });
phoneEvents.get('disconnected')({ id: hostConn });
check('a live link disconnect produces no multiplayer notice', await noticesNow(), []);
phoneEvents.get('connected')({ id: hostConn, role: 'guest' });
const proofSent = new Promise(resolve => { proofReceived = resolve; });
const { id: resumeId, seat: resumeSeat, n: gNonce } = resumeHello;
const hNonce = 'cd'.repeat(16);
const proof = createHmac('sha256', seatKey).update(`host|${resumeId}|${resumeSeat}|${gNonce}|${hNonce}`).digest('hex');
hostMessage({ t: 'resumeChallenge', hNonce, proof });
await proofSent;
hostMessage({ t: 'welcome', id: guestRound.game.id, host: 1, seat: 0, log: passes.concat(
  [1, 2, 3].map(p => ({ type: 'resign', p }))), here: fourNames.map(() => true), setup: { ...fourPhoneSetup, hostLocal: [] },
  seatKey: 'ef'.repeat(16), resumeProof: true, resumeNonce: gNonce });
check('the winning guest gets live multiplayer notices while catching up after reconnect',
  await noticesNow(), namesOf([multiplayerWins + '#0', 'tiles.winFour']));
check('a guest catch-up does not put the finished game back in active saves',
  [guestRound.game.state.over?.winner, getSave(guestRound.game.id)], [0, undefined]);
guestRound.stop();
delete browser.__netMock;

stats.ach.n['letters.green'] = 20;
stats.timeMs = 3600000 - 1000;
const lettersLive = await openGame(lettersGameScreen, { mode: 'letters', secret: 'rates', len: 5, tries: 2, marks: 'full', cat: 'all' });
type([...'stare', 'Enter']);
check('Letters yellow challenge shows on the submitted row', await noticesNow(), namesOf(['letters.yellowRow']));
for (const fn of intervals) fn();
check('active play clock shows its tier on the crossing tick', await noticesNow(), namesOf(['general.time#0']));
type([...'rates', 'Enter']);
check('Letters row, speed and last-try awards show before the winning reveal ends', await noticesNow(),
  namesOf(['letters.green#0', 'letters.newGreens', 'letters.fast', 'letters.lastTry']));
lettersLive.stop();

stats.ach.dots = { menu: false, tabs: [], ids: [] };
stats.ach.n['connect.bonus'] = 8;
const connectLive = await openGame(connectGameScreen, { mode: 'connect', diff: 'normal', ring: 'scat',
  found: [], shown: [], bonus: ['cat', 'sat'], hints: 0,
  board: { rows: 4, cols: 4, words: [{ w: 'scat', r: 1, c: 1, d: 'a' }] } });
type([...'act', 'Enter']);
check('third Connect bonus adds lifetime progress without a per-board notice',
  [stats.ach.n['connect.bonus'], await noticesNow()], [9, []]);
type([...'cats', 'Enter']);
check('the tenth lifetime bonus shows the renamed achievement',
  query('.achievement-notice b')?.textContent, namesOf(['connect.bonus#0'])[0]);
check('the lifetime bonus unlock marks the card, tab and menu',
  achievementDots(), { menu: true, tabs: ['connect'], ids: ['connect.bonus'] });
query('.achievement-notice [data-see]').click();
check('Zobacz opens the lifetime bonus detail in the game',
  [location.hash, query('.achievement-detail[open] h2')?.textContent], ['#/game/' + connectLive.game.id, 'Na dokładkę']);
check('viewing the bonus clears the card, tab and menu dots',
  achievementDots(), { menu: false, tabs: [], ids: [] });
check('the cleared dots are saved', JSON.parse(storage.get('wg.stats')).ach.dots, achievementDots());
query('.achievement-detail').close();
await Promise.resolve();
connectLive.stop();

location.hash = '#/';
stats.ach.dots = { menu: true, tabs: ['connect', 'tiles'], ids: ['tiles.twoBlanks', 'tiles.bingo', 'connect.hardBoard'] };
announce(['tiles.twoBlanks']);
const notice = query('.achievement-notice');
check('the notice groups artwork and text beside its actions',
  [...notice.children].map(el => el.className), ['ach-notice-row', 'ach-notice-actions']);
check('the notice shows the localized title, award name, and description',
  [...notice.querySelector('.ach-notice-text').children].map(el => el.textContent),
  [t('ach.unlocked'), t('ach.tiles.twoBlanks'), t('ach.tiles.twoBlanks.d')]);
check('See it comes before Close', [...notice.querySelectorAll('.ach-notice-actions button')].map(el => el.textContent),
  [t('ach.see'), t('tiles.close')]);
check('Close has a decorative × icon', notice.querySelector('[data-dismiss] svg').getAttribute('aria-hidden'), 'true');
notice.querySelector('[data-see]').click();
check('See it opens details in place outside linked games', [location.hash, !!query('.achievement-detail[open]')], ['#/', true]);
check('See it keeps indicators for other unread achievements',
  achievementDots(), { menu: true, tabs: ['connect', 'tiles'], ids: ['tiles.bingo', 'connect.hardBoard'] });
query('.achievement-detail').close();
await Promise.resolve();
for (const target of ['[data-dismiss] path', '.ach-notice-text b']) {
  announce(['tiles.twoBlanks']);
  query('.achievement-notice ' + target).dispatchEvent(new window.Event('click', { bubbles: true }));
  await Promise.resolve();
  check(`${target} dismisses the notice in place`, [location.hash, query('.achievement-notice'), query('.achievement-detail')],
    ['#/', null, null]);
}
for (const [kind, role] of [['web', 'host'], ['lan', 'host'], ['bt', 'guest']]) {
  const linked = { id: 'linked-' + kind, mode: 'tiles', live: true, status: 'playing', link: { kind, role } };
  putSave(linked);
  const hash = '#/game/' + linked.id;
  // An offer can already be visible when the player joins a linked game.
  announce(['guess.finished#0']);
  location.hash = hash;
  delete stats.ach.got['tiles.bingo'];
  grant('tiles.bingo', linked);
  query('.achievement-notice [data-see]').click();
  check(kind + ': See it asks before leaving', [location.hash, !!query('.achievement-detail'), query('#leave-game-message').textContent],
    [hash, false, 'Opuścisz grę wieloosobową. Wyjść?']);
  query('[data-stay]').click();
  check(kind + ': Stay keeps the game open', [location.hash, !!query('.leave-linked-game'), !!query('.achievement-detail')], [hash, false, false]);
  await Promise.resolve();
  check(kind + ': queued linked award still offers See it', query('.achievement-notice [data-see]').textContent, 'Zobacz');
  query('.achievement-notice [data-see]').click();
  query('[data-leave]').click();
  check(kind + ': accepting opens Achievements with the selected award', [location.hash, query('#ach-detail-title').textContent],
    ['#/achievements', t('ach.tiles.bingo')]);
  query('.achievement-detail').close();
  await Promise.resolve();
}
boardRoot.replaceChildren();
browser.close();
Date.now = realNow;

console.log(fail ? `${fail} of ${pass + fail} achievement tests FAILED` : `all ${pass} achievement tests passed`);
process.exit(fail ? 1 : 0);
