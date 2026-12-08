// Exercise continuation cues without a browser: edges, sticky bars, dialog layers, updates and cleanup.
import assert from 'node:assert/strict';
import { hasMoreBelow, watchScrollFades } from '../app/js/scroll-fades.js';
let pass = 0;
const check = (actual, expected) => { assert.deepEqual(actual, expected); pass++; };
class Element {
  constructor({ height = 100, total = height, top = 0, left = 0, width = 300, totalWidth = width,
    overflow = 'visible', overflowX = overflow, position = 'static', visibility = 'visible',
    background = 'rgb(20, 20, 20)' } = {}) {
    Object.assign(this, { clientHeight: height, scrollHeight: total, clientWidth: width, scrollWidth: totalWidth,
      clientTop: 0, clientLeft: 0, scrollTop: 0, scrollLeft: 0, top, left, overflow, overflowX, position, visibility, background,
      isConnected: true, children: [], nodeType: 1, className: '', style: {} });
    this.classList = { contains: name => this.className.split(' ').includes(name) };
  }
  get firstElementChild() { return this.children[0]; }
  getBoundingClientRect() {
    return { top: this.top, bottom: this.top + this.clientHeight, left: this.left, right: this.left + this.clientWidth, height: this.clientHeight };
  }
  setAttribute(name, value) { this[name] = value; }
  querySelector(name) { return this.children.find(el => el.selector === name); }
  contains(el) { return this === el || this.children.some(child => child.contains(el)); }
  closest(name) { return this.selector === name ? this : this.parentElement?.closest(name); }
  append(el) { this.children.push(el); el.parentElement = this; }
  remove() {
    this.isConnected = false;
    this.parentElement.children = this.parentElement.children.filter(el => el !== this);
    this.parentElement = null;
  }
}

for (const [height, total, scroll, expected] of [[100,100,0,false],[100,300,0,true],[100,300,150,true],[100,300,199,false],[100,300,200,false],[100,300,210,false]])
  check(hasMoreBelow({ clientHeight:height, scrollHeight:total, scrollTop:scroll }), expected);

const body = new Element();
const page = new Element({ height: 584, total: 1000, top: 32, left: 9, width: 336, overflow: 'auto' });
const topbar = new Element({ height: 80, top: 32, position: 'sticky' });
topbar.selector = '.topbar';
const list = new Element({ total: 300, top: 150, left: 10, overflow: 'auto' });
const row = new Element({ height: 60, top: 120, left: 24, width: 180, totalWidth: 450, overflowX: 'auto' });
const dialog = new Element({ height: 260, top: 60, left: 10, overflow: 'auto' });
dialog.selector = 'dialog';
const options = new Element({ total: 500, top: 100, left: 12, overflow: 'auto' });
body.append(page);
page.append(topbar);
page.append(list);
page.append(row);
body.append(dialog);
dialog.append(options);

let candidates = [list, row, options], scheduled, mutation, resized, selector;
let frames = 0;
const events = new Map(), windowEvents = new Map(), observed = new Set();
globalThis.document = { body, documentElement: { style: { setProperty: (_, value) => { topbar.measured = value; } } },
  createElement: () => new Element(), querySelectorAll: value => { selector = value; return candidates; },
  addEventListener: (type, fn) => events.set(type, fn), removeEventListener: type => events.delete(type) };
globalThis.window = { addEventListener: (type, fn) => windowEvents.set(type, fn), removeEventListener: type => windowEvents.delete(type) };
globalThis.getComputedStyle = el => ({ position: el.position, visibility: el.visibility, overflowY: el.overflow, overflowX: el.overflowX,
  backgroundColor: el.background, zIndex: el.zIndex });
globalThis.requestAnimationFrame = fn => { frames++; scheduled = fn; return frames; };
globalThis.cancelAnimationFrame = () => { scheduled = null; };
globalThis.ResizeObserver = class { constructor(fn) { resized = fn; } observe(el) { observed.add(el); } unobserve(el) { observed.delete(el); } disconnect() { observed.clear(); } };
globalThis.MutationObserver = class { constructor(fn) { mutation = fn; } observe() {} disconnect() {} };
const flush = () => { const fn = scheduled; scheduled = null; fn?.(); };
const scroll = () => { events.get('scroll')(); flush(); };
const decorations = el => el.children.filter(child => child.classList.contains('scroll-fade'));
const edge = (el, side, index = 0) => decorations(el).filter(child => child.classList.contains('scroll-fade-' + side))[index];
const geometry = (fade, coords) => check(fade.style.cssText.startsWith(coords), true);
const stop = watchScrollFades(page); flush();
for (const match of ['.ps-row', '.board-swatch-picker', '.tl-others', '.tl-move-error', '.tl-reaction-picker',
  '.tl-reaction-lane .mc-link > span:first-of-type', '.meaning-notice', '.achievement-notice', '.ota-banner']) {
  check(selector.split(', ').includes(match), true);
}
check(topbar.measured, '80px');
check(decorations(body).length, 3); // page and list bottoms, row right
geometry(edge(body, 'bottom'), 'left:9px;top:588px;width:336px;height:28px');
geometry(edge(body, 'right'), 'left:176px;top:120px;width:28px;height:60px');
check(edge(body, 'top'), undefined);
check(edge(body, 'left'), undefined);
check(decorations(dialog).length, 1);
const optionsBottom = edge(dialog, 'bottom');
geometry(optionsBottom, 'left:12px;top:172px;width:298px;height:28px');
check(optionsBottom['aria-hidden'], 'true');
check(optionsBottom.hidden, false);

page.scrollTop = 0.25;
row.scrollLeft = 100;
options.scrollTop = 200;
const startFrames = frames;
events.get('scroll')(); events.get('scroll')(); resized();
check(frames - startFrames, 1);
flush();
geometry(edge(body, 'top'), 'left:9px;top:112px;width:336px;height:28px');
geometry(edge(body, 'left'), 'left:24px;top:120px;width:28px;height:60px');
geometry(edge(dialog, 'top'), 'left:12px;top:100px;width:298px;height:28px');
check(edge(body, 'right').hidden, false);
check(optionsBottom.hidden, false);

page.scrollTop = 416;
row.scrollLeft = 270;
options.scrollTop = 400;
scroll();
check([edge(body, 'bottom').hidden, edge(body, 'right').hidden, optionsBottom.hidden], [true, true, true]);
check([edge(body, 'top').hidden, edge(body, 'left').hidden, edge(dialog, 'top').hidden], [false, false, false]);
page.scrollTop = row.scrollLeft = options.scrollTop = 0;
scroll();
check([edge(body, 'top').hidden, edge(body, 'left').hidden, edge(dialog, 'top').hidden], [true, true, true]);
check([edge(body, 'bottom').hidden, edge(body, 'right').hidden, optionsBottom.hidden], [false, false, false]);

const footer = new Element({ top: 536, height: 80, position: 'sticky' });
footer.selector = '.tl-setup-footer';
page.append(footer);
const entry = new Element({ top: 32, height: 46, position: 'sticky' });
entry.selector = '#entry';
page.append(entry);
topbar.position = 'static';
page.scrollTop = 10;
resized(); flush();
check(topbar.measured, '0px');
geometry(edge(body, 'top'), 'left:9px;top:78px;width:336px;height:28px');
geometry(edge(body, 'bottom'), 'left:9px;top:508px;width:336px;height:28px');
footer.className = 'setup-start-fade';
scroll();
check([edge(body, 'bottom').hidden, edge(body, 'top').hidden, optionsBottom.hidden], [true, false, false]);
footer.className = '';
scroll();
check(edge(body, 'bottom').hidden, false);

options.top = 40;
options.scrollTop = 300;
scroll();
geometry(edge(dialog, 'top'), 'left:12px;top:60px;width:298px;height:28px');
options.scrollHeight = 800; resized(); flush(); check(optionsBottom.hidden, false);
mutation([{ type: 'attributes', target: optionsBottom }]); check(scheduled, null);
mutation([{ type: 'childList', target: dialog, addedNodes: [optionsBottom], removedNodes: [] }]); check(scheduled, null);
mutation([{ type: 'attributes', target: options }]); check(typeof scheduled, 'function'); flush();
options.visibility = 'hidden'; resized(); flush();
check([edge(dialog, 'top').hidden, optionsBottom.hidden], [true, true]);
options.visibility = 'visible';
options.overflow = 'hidden'; resized(); flush(); check(optionsBottom.hidden, true);
options.overflow = 'auto'; options.clientHeight = 0; resized(); flush(); check(optionsBottom.hidden, true);
options.clientHeight = 100;
dialog.top = 60.25;
options.top = 320.25; // Touches the dialog's fractional bottom edge without intersecting it.
scroll();
check([edge(dialog, 'top').hidden, optionsBottom.hidden], [true, true]);

row.scrollWidth = row.clientWidth; resized(); flush();
check([edge(body, 'left').hidden, edge(body, 'right').hidden], [true, true]);
options.remove(); row.remove(); candidates = [list];
mutation([{ type: 'childList', target: dialog, addedNodes: [], removedNodes: [options] }]); flush();
check(decorations(dialog).length, 0);
check(observed.has(options), false);
check(edge(body, 'right'), undefined);

const notice = new Element({ height: 24, total: 70, top: 40, left: 15, position: 'fixed', overflow: 'auto' });
notice.zIndex = '1100';
body.append(notice);
candidates.push(notice);
mutation([{ type: 'childList', target: body, addedNodes: [notice], removedNodes: [] }]); flush();
const noticeBottom = edge(body, 'bottom', 2);
geometry(noticeBottom, 'left:15px;top:52px;width:300px;height:12px;z-index:1101');
noticeBottom.remove();
resized(); flush();
check(noticeBottom.parentElement, body);

stop();
check([decorations(body).length, events.size, windowEvents.size, observed.size], [0,0,0,0]);
console.log(`all ${pass} scroll-fade tests passed`);
