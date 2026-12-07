// The fit chain and menu scaling, using synthetic layout heights.
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { fitAll, watchResize } from '../app/js/fit.js';

const values = new Map();
const style = {
  setProperty: (key, value) => values.set(key, Number(value)),
  removeProperty: key => values.delete(key),
};
const viewport = { clientWidth: 360, clientHeight: 800 };
let menu = true, noticeHeight = 0, preferredText = 1.15;
const screen = {
  style, clientWidth: 360, scrollWidth: 360,
  matches: selector => selector === '.app' || (menu && selector === '[data-screen=menu]'),
  querySelectorAll: () => [],
  querySelector: () => null,
  get scrollHeight() {
    return Math.ceil(noticeHeight + 100 * (values.get('--spacing') ?? 1)
      + 100 * (values.get('--text-scale') ?? preferredText)
      + 300 * (values.get('--button-scale') ?? 1.3) * (values.get('--menu-scale') ?? 1));
  },
};
viewport.firstElementChild = screen;
globalThis.getComputedStyle = () => ({
  getPropertyValue: key => values.get(key) ?? { '--button-scale': 1.3, '--text-scale': preferredText }[key],
});

let passed = 0;
function check(height, expected, message) {
  viewport.clientHeight = height;
  fitAll(viewport);
  assert.deepEqual(Object.fromEntries(values), expected, message);
  assert.ok(screen.scrollHeight <= height, message);
  passed++;
}

check(800, { '--menu-scale': 1.5 }, 'Growth is capped on a roomy screen');
check(650, { '--menu-scale': 1.11 }, 'Use the tallest scale that fits without scrolling');
noticeHeight = 180;
check(620, { '--spacing': .6, '--menu-scale': .98, '--button-scale': 1, '--text-scale': .85 },
  'A notice uses room and the normal fit chain runs before reducing the menu further');
noticeHeight = 0;
check(615, { '--menu-scale': 1.02 }, 'Removing the notice restores the preferred sizes');
check(565, { '--spacing': .6, '--menu-scale': 1 }, 'Tighten spacing before lowering button size');
check(530, { '--spacing': .6, '--button-scale': 1.15, '--menu-scale': 1.02 },
  'Lower button size before text size');
check(460, { '--spacing': .6, '--button-scale': 1, '--text-scale': 1, '--menu-scale': 1 },
  'Lower text only after reaching the smallest button setting');
preferredText = 1.5;
check(850, { '--menu-scale': 1.5 }, 'Preserve the largest text setting when it fits');
check(490, { '--spacing': .6, '--button-scale': 1, '--text-scale': 1.3, '--menu-scale': 1 },
  'From 150% first step down to 130% once spacing and buttons are at minimum');
check(450, { '--spacing': .6, '--button-scale': 1, '--text-scale': .9, '--menu-scale': 1 },
  'Try 90% before 85%');
check(445, { '--spacing': .6, '--button-scale': 1, '--text-scale': .85, '--menu-scale': 1 },
  'Use 85% before shrinking the menu further');
preferredText = .85;
check(445, { '--spacing': .6, '--button-scale': 1, '--menu-scale': 1 },
  'A saved 85% preference remains in effect while fitting');
menu = false;
values.clear();
check(800, {}, 'Other screens do not grow menu cards');

const { window } = new JSDOM('<main id="root"><div class="app"><div class="upd-slot"></div></div></main>');
const { document } = window, root = document.getElementById('root');
const frames = [], fitted = [];
Object.assign(globalThis, { window, document, MutationObserver: window.MutationObserver,
  ResizeObserver: class { observe() {} },
  requestAnimationFrame: fn => frames.push(fn),
  getComputedStyle: el => { fitted.push(el); return { getPropertyValue: () => '1' }; },
});
const width = el => Object.defineProperty(el, 'clientWidth', { value: 360 });
width(root);
const makeDialog = () => {
  const dialog = document.createElement('dialog');
  width(dialog);
  dialog.open = true;
  document.body.append(dialog);
  return dialog;
};
async function checkFit(expected, message) {
  await Promise.resolve();
  frames.splice(0).forEach(fn => fn());
  assert.deepEqual(fitted.splice(0), expected, message);
  passed++;
}
watchResize(root);
await checkFit([root.firstElementChild], 'Initial viewport fit');
const first = makeDialog();
await checkFit([first], 'Opening fits only the dialog');
const second = makeDialog();
await checkFit([second], 'A stacked dialog leaves the lower dialog and screen alone');
first.innerHTML = '<button>Updated</button>';
await checkFit([first], 'Changing dialog content refits that dialog');
window.dispatchEvent(new window.Event('lexling:size'));
await checkFit([root.firstElementChild, first, second], 'A size preference still refits all visible scopes');
root.querySelector('.upd-slot').textContent = 'Update';
await checkFit([root.firstElementChild], 'An in-menu update still refits the screen');
window.close();

console.log(`all ${passed} menu fit tests passed`);
