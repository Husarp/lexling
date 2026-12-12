import { esc } from './i18n.js';

export const setupChevron = `<span class="tl-setup-chevron" aria-hidden="true"><svg class="app-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg></span>`;

export function setupPicker(id, label, icon = '', listLabel = label) {
  return `<div class="setup-picker">
    <button type="button" class="setup-picker-field" id="${id}" aria-haspopup="listbox" aria-expanded="false"
      aria-controls="${id}-list">${icon}${label ? `<span>${esc(label)}</span>` : ''}<span class="setup-picker-value"></span>${setupChevron}</button>
    <div class="setup-picker-list setup-picker-list-framed" id="${id}-list" role="listbox" aria-label="${esc(listLabel)}" tabindex="-1" hidden></div>
  </div>`;
}

export function wireSetupPicker(root, id, change, horizontalAnchor) {
  const button = root.querySelector('#' + id), list = root.querySelector('#' + id + '-list');
  const field = button.parentElement, label = button.querySelector('.setup-picker-value');
  const doc = root.ownerDocument, win = doc.defaultView, viewport = win.visualViewport;
  let active, observer, currentMarkup;

  function place() {
    const rect = button.getBoundingClientRect();
    const top = viewport?.offsetTop ?? 0, bottom = top + (viewport?.height ?? win.innerHeight);
    if (rect.bottom < top || rect.top > bottom) { close(); return; }
    const gap = 5, edge = 8;
    const below = bottom - rect.bottom - gap - edge, above = rect.top - top - gap - edge;
    const horizontal = horizontalAnchor?.getBoundingClientRect() ?? rect;
    list.style.left = horizontal.left + 'px';
    list.style.width = horizontal.width + 'px';
    const maxHeight = 218;
    const height = Math.min(maxHeight, list.scrollHeight + list.offsetHeight - list.clientHeight);
    const up = below < height && above > below;
    list.style.maxHeight = Math.max(0, Math.min(maxHeight, up ? above : below)) + 'px';
    list.style.top = (up ? rect.top - gap - list.offsetHeight : rect.bottom + gap) + 'px';
  }

  function highlight(option) {
    active?.removeAttribute('data-active');
    active = option;
    if (!active) { list.removeAttribute('aria-activedescendant'); return; }
    active.setAttribute('data-active', '');
    list.setAttribute('aria-activedescendant', active.id);
    // Scroll the popup alone, even when the setup page can also scroll.
    if (active.offsetTop < list.scrollTop) list.scrollTop = active.offsetTop;
    const bottom = active.offsetTop + active.offsetHeight;
    if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
  }

  const outside = e => { if (!field.contains(e.target) && !list.contains(e.target)) close(); };
  function close(focus = false) {
    if (list.hidden) return;
    list.hidden = true;
    field.appendChild(list);
    button.setAttribute('aria-expanded', 'false');
    highlight(null);
    doc.removeEventListener('click', outside, true);
    doc.removeEventListener('focusin', outside);
    win.removeEventListener('scroll', place, true);
    win.removeEventListener('resize', place);
    viewport?.removeEventListener('resize', place);
    viewport?.removeEventListener('scroll', place);
    observer?.disconnect();
    if (focus) button.focus({ preventScroll: true });
  }
  function open() {
    if (button.disabled || button.getAttribute('aria-disabled') === 'true' || !list.firstElementChild) return;
    // owner 2026-12-04: on top of everything - a later section painted over the bottom of the list
    doc.body.appendChild(list);
    list.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    place();
    if (list.hidden) return;
    highlight(list.querySelector('[aria-selected=true]:not([aria-disabled=true])') || list.querySelector('[aria-disabled=false]'));
    list.focus({ preventScroll: true });
    doc.addEventListener('click', outside, true);
    doc.addEventListener('focusin', outside);
    win.addEventListener('scroll', place, true);
    win.addEventListener('resize', place);
    viewport?.addEventListener('resize', place);
    viewport?.addEventListener('scroll', place);
    observer = new win.MutationObserver(() => { if (!button.isConnected) close(); });
    observer.observe(doc.body, { childList: true, subtree: true });
  }
  function choose(option) {
    if (!option || option.getAttribute('aria-disabled') === 'true') return;
    close(true);
    if (option.getAttribute('aria-selected') !== 'true') change(option.dataset.value);
  }

  button.addEventListener('click', () => list.hidden ? open() : close(true));
  list.addEventListener('click', e => choose(e.target.closest('[role=option]')));
  const onKey = e => {
    if (e.key === 'Tab' && !list.hidden) { close(true); return; }
    if (list.hidden && !['ArrowUp', 'ArrowDown'].includes(e.key)) return;
    const keys = ['ArrowUp', 'ArrowDown', 'Home', 'End', 'Escape'];
    if (e.target === list) keys.push('Enter', ' ');
    if (!keys.includes(e.key)) return;
    e.preventDefault();
    e.stopPropagation();
    if (list.hidden) { open(); return; }
    if (e.key === 'Escape') { close(true); return; }
    if (e.key === 'Enter' || e.key === ' ') { choose(active); return; }
    const options = [...list.querySelectorAll('[aria-disabled=false]')], index = options.indexOf(active);
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? options.length - 1
      : Math.max(0, Math.min(options.length - 1, index + (e.key === 'ArrowDown' ? 1 : -1)));
    highlight(options[next]);
  };
  // the open list lives in <body>, so it needs its own key listener
  field.addEventListener('keydown', onKey);
  list.addEventListener('keydown', onKey);

  return (value, options) => {
    const selected = options.find(option => option.value === value);
    const name = selected?.label ?? options[0]?.label ?? '';
    if (label.textContent !== name) label.textContent = name;
    button.setAttribute('aria-description', selected?.description ?? '');
    const markup = options.map(({ value: key, label: name, description, detail = '', icon = '', disabled = false }, i) =>
      `<div id="${id}-option-${i}" role="option" data-value="${esc(key)}" aria-selected="${key === value}" aria-disabled="${disabled}"
        ${description ? `title="${esc(description)}" aria-description="${esc(description)}"` : ''}>
        ${icon}<span>${esc(name)}${detail}</span><span class="setup-picker-check" aria-hidden="true">✓</span>
      </div>`).join('');
    // Preserve the active row and list scroll when an unrelated setup setting changes.
    if (markup === currentMarkup) return;
    currentMarkup = markup;
    const previous = active?.id;
    list.innerHTML = markup;
    if (!list.hidden) {
      place();
      if (!list.hidden) highlight(list.querySelector(previous ? `#${previous}[aria-disabled=false]` : '[aria-selected=true]') || list.querySelector('[aria-selected=true]'));
    }
  };
}
