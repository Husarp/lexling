// Owner, 2026-11-20: the same quiet continuation cue on pages and in floating windows.
export const hasMoreBelow = el => el.scrollHeight - el.clientHeight - el.scrollTop > 1;
const SCROLLERS = [
  '.games-scroll', '.lt-board', '.tl-vote', '.tl-hand', '.tl-pick', '.tl-toast', '.cn-pop',
  '.op-content', '.chapter-body', 'dialog[open]', '.tl-panel', '.tl-messages', '.tl-dock',
  '.word-meaning', '.cat-about', '#level-help', '#msg', '.msg', '.hist',
  '.ps-row', '.board-swatch-picker', '.tl-others', '.tl-move-error', '.tl-reaction-picker',
  '.tl-reaction-lane .mc-link > span:first-of-type', '.meaning-notice', '.achievement-notice', '.ota-banner',
].join(', ');
const scrollable = overflow => overflow === 'auto' || overflow === 'scroll';
const transparent = color => color === 'transparent' || color === 'rgba(0, 0, 0, 0)';
const DEPTH = 28;

// Use the scrollport, inside any borders and scrollbars.
function scrollport(el) {
  const rect = el.getBoundingClientRect();
  const top = rect.top + el.clientTop, left = rect.left + el.clientLeft;
  return { top, left, bottom: Math.min(rect.bottom, top + el.clientHeight), right: Math.min(rect.right, left + el.clientWidth) };
}

export function watchScrollFades(page) {
  const fades = new Map();
  const styles = new WeakMap();
  let frame = 0;
  let previousTopbarHeight;
  let candidates;
  const schedule = () => { if (!frame) frame = requestAnimationFrame(paint); };
  const rescan = () => { candidates = undefined; schedule(); };
  const resize = new ResizeObserver(rescan);
  const watched = new Set();

  function watchScrollers(topbar, entry, footer) {
    candidates = new Set([page, ...document.querySelectorAll(SCROLLERS)]);
    const nextWatched = new Set([document.body, topbar, entry, footer, ...candidates].filter(Boolean));
    // Content can grow without changing its scroll box (expanded settings, loaded history).
    for (const el of candidates) {
      const child = el.firstElementChild;
      if (child && !child.classList.contains('scroll-fade')) nextWatched.add(child);
    }
    for (const el of watched) if (!nextWatched.has(el)) { resize.unobserve(el); watched.delete(el); }
    for (const el of nextWatched) if (!watched.has(el)) { resize.observe(el); watched.add(el); }
  }

  function paint() {
    frame = 0;
    const safe = scrollport(page);
    const topbar = page.querySelector('.topbar');
    const entry = page.querySelector('#entry');
    const footer = page.querySelector('.tl-setup-footer');
    if (!candidates) watchScrollers(topbar, entry, footer);
    const sticky = el => el && getComputedStyle(el).position === 'sticky';
    const topbarHeight = sticky(topbar) ? topbar.getBoundingClientRect().height : 0;
    const pageBounds = { ...safe, top: safe.top + topbarHeight };
    if (sticky(entry)) {
      const rect = entry.getBoundingClientRect();
      if (rect.top <= pageBounds.top + 1) pageBounds.top = Math.max(pageBounds.top, rect.bottom);
    }
    if (sticky(footer)) {
      const rect = footer.getBoundingClientRect();
      if (rect.bottom >= safe.bottom - 1) pageBounds.bottom = Math.min(safe.bottom, rect.top);
    }

    // Read the scrollports before updating the fixed decorations.
    const updates = [];
    for (const el of candidates) {
      const verticalOverflow = el.scrollHeight - el.clientHeight;
      const horizontalOverflow = el.scrollWidth - el.clientWidth;
      if (verticalOverflow <= 1 && horizontalOverflow <= 1) continue;
      const css = getComputedStyle(el);
      if (css.visibility === 'hidden') continue;
      // Content of a closed <details> is laid out but not shown: no fade for it.
      if (el.checkVisibility && !el.checkVisibility()) continue;
      const vertical = verticalOverflow > 1 && scrollable(css.overflowY);
      const horizontal = horizontalOverflow > 1 && scrollable(css.overflowX);
      // Strength follows the distance left to scroll, so a fade eases in and out instead of popping (owner, 2026-12-07).
      const below = verticalOverflow - el.scrollTop, after = horizontalOverflow - el.scrollLeft;
      const top = vertical && el.scrollTop > 0;
      // New game setup already draws its own persistent footer fade.
      const bottom = vertical && below > 1 && !(el === page && footer?.classList.contains('setup-start-fade'));
      const left = horizontal && el.scrollLeft > 0;
      const right = horizontal && after > 1;
      const strength = d => Math.min(1, d / DEPTH).toFixed(2);
      if (!top && !bottom && !left && !right) continue;

      const rect = el === page ? safe : scrollport(el);
      const onPage = page.contains(el);
      const bounds = onPage ? pageBounds : safe;
      let x = Math.max(bounds.left, rect.left), y = Math.max(bounds.top, rect.top);
      let endX = Math.min(bounds.right, rect.right), endY = Math.min(bounds.bottom, rect.bottom);
      let surface = css.backgroundColor;
      const dialog = el.closest('dialog');
      for (let parent = el.parentElement; parent && parent !== page; parent = parent.parentElement) {
        const parentStyle = getComputedStyle(parent);
        if (transparent(surface)) surface = parentStyle.backgroundColor;
        const clipsX = parentStyle.overflowX !== 'visible';
        const clipsY = parentStyle.overflowY !== 'visible';
        if (clipsX || clipsY) {
          const clip = scrollport(parent);
          if (clipsX) { x = Math.max(x, clip.left); endX = Math.min(endX, clip.right); }
          if (clipsY) { y = Math.max(y, clip.top); endY = Math.min(endY, clip.bottom); }
        }
      }
      if (transparent(surface) && onPage) surface = getComputedStyle(document.body).backgroundColor;
      if (endX <= x || endY <= y) continue;
      // Round the visible box outward. The CSS gradient also bleeds past its solid edge.
      x = Math.floor(x); y = Math.floor(y); endX = Math.ceil(endX); endY = Math.ceil(endY);
      const width = endX - x, height = endY - y;
      const depthY = Math.min(DEPTH, height / 2), depthX = Math.min(DEPTH, width / 2);
      // Modal dialogs live above the document's stacking contexts.
      const layer = dialog ?? document.body;
      const z = css.position === 'fixed' ? Math.max(6, Number(css.zIndex) + 1 || 0) : 6;
      const edges = {};
      if (top) edges.top = [x, y, width, depthY, strength(el.scrollTop)];
      if (bottom) edges.bottom = [x, endY - depthY, width, depthY, strength(below)];
      if (left) edges.left = [x, y, depthX, height, strength(el.scrollLeft)];
      if (right) edges.right = [endX - depthX, y, depthX, height, strength(after)];
      updates.push({ el, edges, surface, layer, z });
    }

    if (topbarHeight !== previousTopbarHeight) {
      document.documentElement.style.setProperty('--topbar-h', `${topbarHeight}px`);
      previousTopbarHeight = topbarHeight;
    }
    const visible = new Set();
    for (const { el, edges, surface, layer, z } of updates) {
      if (!fades.has(el)) fades.set(el, {});
      const group = fades.get(el);
      for (const [edge, [x, y, width, height, opacity]] of Object.entries(edges)) {
        let fade = group[edge];
        if (!fade) {
          fade = document.createElement('div');
          fade.className = `scroll-fade scroll-fade-${edge}`;
          fade.setAttribute('aria-hidden', 'true');
          group[edge] = fade;
        }
        if (fade.parentElement !== layer) layer.append(fade);
        const style = `left:${x}px;top:${y}px;width:${width}px;height:${height}px;z-index:${z};opacity:${opacity};--fade-surface:${surface}`;
        if (styles.get(fade) !== style) {
          fade.style.cssText = style;
          styles.set(fade, style);
        }
        fade.hidden = false;
        visible.add(fade);
      }
    }
    for (const [el, group] of fades) {
      const remove = !candidates.has(el) || !el.isConnected;
      for (const fade of Object.values(group)) {
        if (remove) fade.remove();
        else if (!visible.has(fade)) fade.hidden = true;
      }
      if (remove) fades.delete(el);
    }
  }

  // Ignore our own decorations; otherwise adding a fade would schedule another scan.
  const mutations = new MutationObserver(records => {
    if (records.some(r => !r.target.classList?.contains('scroll-fade') && (r.type !== 'childList' || [...r.addedNodes, ...r.removedNodes].some(n => n.nodeType !== 1 || !n.classList.contains('scroll-fade'))))) rescan();
  });
  mutations.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'hidden', 'open'] });
  mutations.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-palette', 'data-kb'] });
  document.addEventListener('scroll', schedule, true);
  window.addEventListener('resize', schedule);
  window.addEventListener('lexling:size', schedule);
  schedule();
  return () => {
    cancelAnimationFrame(frame); mutations.disconnect(); resize.disconnect();
    document.removeEventListener('scroll', schedule, true);
    window.removeEventListener('resize', schedule);
    window.removeEventListener('lexling:size', schedule);
    for (const group of fades.values()) for (const fade of Object.values(group)) fade.remove();
  };
}
