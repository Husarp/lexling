import { esc, t } from './i18n.js';
import { humanIcon, PLAYER_COLOURS, PLAYER_SHAPES } from './player-icons.js';
import { settings, saveSettings } from './store.js';
import { openDialog } from './ui.js';

const fields = {
  iconShape: { label: 'player.shape', caption: 'player.shapeCaption', options: PLAYER_SHAPES, name: shape => t('player.shape.' + shape) },
  iconColor: { label: 'player.colour', caption: 'player.colourCaption', options: Object.keys(PLAYER_COLOURS), name: colour => t('accent.' + colour) },
};

export function playerIconPicker() {
  return `<div class="player-icon-picker" role="group" aria-label="${t('player.icon')}">${Object.entries(fields).map(([field, { caption }]) =>
    `<button type="button" data-icon-field="${field}" aria-haspopup="dialog">
      ${humanIcon(settings)}<span class="player-icon-caption">${t(caption)}</span></button>`).join('')}</div>`;
}

export function wirePlayerIconPicker(root) {
  const row = root.querySelector('.player-icon-picker');
  row?.addEventListener('click', event => {
    const trigger = event.target.closest('[data-icon-field]');
    if (!trigger) return;
    const field = trigger.dataset.iconField, { label, options, name } = fields[field];
    let selected = settings[field];
    const title = t(label);
    const preview = value => humanIcon({ ...settings, [field]: value });
    const { dlg, close } = openDialog(title, `
      <div class="player-icon-preview">${preview(selected)}<span aria-live="polite">${esc(name(selected))}</span></div>
      <div class="player-icon-options">${options.map(value => `<button type="button" data-icon-option="${value}"
        aria-label="${esc(name(value))}" title="${esc(name(value))}" aria-pressed="${selected === value}"${selected === value ? ' autofocus' : ''}>
        ${preview(value)}</button>`).join('')}</div>
      <button class="btn btn-primary btn-block" type="button" data-icon-confirm>${t('player.choose')}</button>`, {
      className: 'player-icon-dialog',
      onClose: () => { window.removeEventListener('hashchange', close); },
    });
    dlg.setAttribute('aria-label', title);
    window.addEventListener('hashchange', close);
    dlg.addEventListener('cancel', event => { event.preventDefault(); close(); });

    const image = dlg.querySelector('.player-icon-preview');
    const choices = dlg.querySelectorAll('[data-icon-option]');
    choices.forEach(button => button.addEventListener('click', () => {
      selected = button.dataset.iconOption;
      choices.forEach(option => option.setAttribute('aria-pressed', String(option === button)));
      image.querySelector('.player-icon').outerHTML = preview(selected);
      image.querySelector('span[aria-live]').textContent = name(selected);
    }));
    dlg.querySelector('[data-icon-confirm]').addEventListener('click', () => {
      settings[field] = selected;
      saveSettings();
      row.querySelectorAll('.player-icon').forEach(icon => { icon.outerHTML = humanIcon(settings); });
      close();
      trigger.focus();
    });
  });
}
