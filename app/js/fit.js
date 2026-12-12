const LABELS = '.btn, .seg button, .chip, .topbar .mode-tag, .topbar .game-menu';
export const BUTTON_SCALES = [1, 1.15, 1.3, 1.5, 1.75];
export const TEXT_SCALES = [.85, .9, 1, 1.15, 1.3, 1.5];
let range;
let lastMenuScale;

function labelOverflows(el) {
  const css = getComputedStyle(el), box = el.getBoundingClientRect();
  range ??= document.createRange();
  range.selectNodeContents(el);
  const text = range.getBoundingClientRect();
  return text.right > box.right - parseFloat(css.paddingRight) - parseFloat(css.borderRightWidth) + 1
    || text.left < box.left + parseFloat(css.paddingLeft) + parseFloat(css.borderLeftWidth) - 1;
}

function fitSegments(root) {
  for (const group of root.querySelectorAll('.seg')) {
    if (!group.offsetWidth || group.closest('.tl-setup-players, .tl-end-summary')) continue;
    const buttons = [...group.children];
    if (!buttons.length || buttons.some(button => !button.matches('button') || button.childElementCount)) continue;
    group.classList.remove('seg-two-columns', 'seg-one-column');
    group.classList.add('seg-text');
    buttons.forEach(button => button.classList.remove('tight-label', 'wrapped'));
    if (!buttons.some(labelOverflows)) continue;
    if (buttons.length > 2) group.classList.add('seg-two-columns');
    if (buttons.some(labelOverflows)) {
      group.classList.remove('seg-two-columns');
      group.classList.add('seg-one-column');
    }
  }
}

function fitLabels(root) {
  fitSegments(root);
  for (const el of root.querySelectorAll(LABELS)) {
    if (!el.offsetWidth || el.parentElement.classList.contains('seg-text')) continue;
    if (el.classList.contains('tight-label') || el.classList.contains('wrapped')) el.classList.remove('tight-label', 'wrapped');
    if (!labelOverflows(el)) continue;
    el.classList.add('tight-label');
    if (labelOverflows(el)) el.classList.add('wrapped');
  }
  const submit = root.querySelector('.guess-input .submit');
  if (submit) submit.previousElementSibling.style.paddingRight = submit.offsetWidth + 16 + 'px';
}

function fitsScreen(screen, viewport) {
  if (screen.scrollWidth > screen.clientWidth + 1) return false;
  if (screen.matches('[data-screen=menu]') || screen.matches('[data-screen=tiles].fit')) {
    return screen.scrollHeight <= viewport.clientHeight;
  }
  if (screen.matches('.fit, [data-screen=games]')) {
    return screen.scrollHeight <= viewport.clientHeight + 1;
  }
  // Long pages can scroll. Keep the part of Guess above its scrolling history in view when possible.
  const entry = screen.querySelector('#entry');
  return !entry || entry.offsetTop + entry.offsetHeight <= viewport.clientHeight + 1;
}

function sizeMenu(style, fits, low, high) {
  const tryScale = scale => {
    style.setProperty('--menu-scale', scale / 100);
    return fits();
  };
  // Returning to the menu usually has exactly the same fit. Verify both sides so a
  // different viewport, language, text size or notice can still change the result.
  if (lastMenuScale >= low && lastMenuScale <= high) {
    if (lastMenuScale < high && tryScale(lastMenuScale + 1)) low = lastMenuScale + 1;
    else if (tryScale(lastMenuScale)) return;
    else high = lastMenuScale - 1;
  }
  // The rendered menu includes the heading, footer and any update notice.
  // Search in one-percent steps so wrapped labels are included in the fit.
  while (low < high) {
    const scale = Math.ceil((low + high) / 2);
    if (tryScale(scale)) low = scale;
    else high = scale - 1;
  }
  lastMenuScale = low;
  style.setProperty('--menu-scale', low / 100);
}

function fitScope(scope, fits) {
  const style = scope.style;
  const menu = scope.matches('[data-screen=menu]');
  const tiles = scope.matches('[data-screen=tiles].fit');
  if (menu) style.removeProperty('--menu-scale');
  if (tiles) scope.classList.remove('compact-tiles');
  style.removeProperty('--spacing');
  style.removeProperty('--button-scale');
  style.removeProperty('--text-scale');
  const css = getComputedStyle(scope);
  const buttonScale = Number(css.getPropertyValue('--button-scale'));
  const textScale = Number(css.getPropertyValue('--text-scale'));
  const fitsWithLabels = () => {
    fitLabels(scope);
    if (!fits()) return false;
    if (menu) sizeMenu(style, fits, 100, 150);
    return true;
  };

  // Always lay out within the safe viewport. Start at the saved sizes on each screen,
  // then tighten spacing, step down button size, and finally step down text size.
  // Stop at the smallest available sizes. Lists can scroll at the chosen sizes. If everything
  // else still needs more room, let the safe viewport (or dialog) scroll too.
  if (fitsWithLabels()) return;
  style.setProperty('--spacing', '.6');
  if (tiles) scope.classList.add('compact-tiles');
  if (fitsWithLabels()) return;
  for (const scale of [...BUTTON_SCALES].reverse().filter(scale => scale < buttonScale)) {
    style.setProperty('--button-scale', scale);
    if (fitsWithLabels()) return;
  }
  for (const scale of [...TEXT_SCALES].reverse().filter(scale => scale < textScale)) {
    style.setProperty('--text-scale', scale);
    if (fitsWithLabels()) return;
  }
  // On very short screens a notice can take up much of the safe viewport.
  if (menu) sizeMenu(style, fits, 60, 99);
}

export function fitAll(root = document.getElementById('root')) {
  const screen = root.firstElementChild;
  if (root.clientWidth && screen?.matches('.app')) {
    fitScope(screen, () => fitsScreen(screen, root));
    if (screen.matches('[data-screen=tiles].fit')) screen.dispatchEvent(new Event('lexling:fit'));
    const pop = screen.querySelector('.cn-pop');
    if (pop) {
      const room = pop.parentElement.getBoundingClientRect().top - root.getBoundingClientRect().top;
      pop.style.maxHeight = Math.max(0, room - 16) + 'px';
    }
  } else if (root.clientWidth && root.matches('dialog, .ota-banner')) {
    fitScope(root, () => root.scrollWidth <= root.clientWidth + 1 && root.scrollHeight <= root.clientHeight + 1);
  } else {
    fitLabels(root);
  }
}

export function watchResize(root) {
  const overlays = 'dialog[open], .ota-banner:not([hidden])';
  const changedOverlays = new Set();
  let frame, viewportChanged = false, screenChanged = false;
  const schedule = () => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (viewportChanged || screenChanged) fitAll(root);
      const toFit = viewportChanged ? document.querySelectorAll(overlays) : changedOverlays;
      for (const overlay of toFit) if (overlay.isConnected && overlay.matches(overlays)) fitAll(overlay);
      viewportChanged = screenChanged = false;
      changedOverlays.clear();
    });
  };
  const fitViewport = () => { viewportChanged = true; schedule(); };
  new ResizeObserver(fitViewport).observe(root);
  window.addEventListener('lexling:size', fitViewport);
  root.addEventListener('toggle', e => {
    if (e.target.matches('details[open]') && e.target.querySelector('.seg')) {
      screenChanged = true;
      schedule();
    }
  }, true);
  new MutationObserver(records => {
    for (const { target, addedNodes, removedNodes, type } of records) {
      if (target.matches?.('.scroll-fade')) continue;
      for (const node of addedNodes) if (node.matches?.(overlays)) changedOverlays.add(node);
      if (type === 'childList' && [...addedNodes, ...removedNodes].every(node => node.matches?.('.scroll-fade'))) continue;
      const overlay = target.closest?.(overlays);
      if (overlay) changedOverlays.add(overlay);
      else if (target.closest?.('.upd-slot')) screenChanged = true;
    }
    // A modal lives outside the screen. Changes inside it only affect its own fit.
    if (changedOverlays.size || screenChanged) schedule();
  }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['open', 'hidden'] });
  fitViewport();
}
