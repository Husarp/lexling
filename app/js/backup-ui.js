import { t, esc } from './i18n.js';
import { backupData, restoreBackup } from './store.js';
import { BACKUP_SECTIONS, checkedBackup } from './backup-data.js';
import { BackupFileError, MAX_BACKUP_FILE, makeBackupFile, readBackupFile } from './backup-file.js';
import { openDialog } from './ui.js';

const extension = '.lexling';
const mime = 'application/octet-stream';

function filename() {
  const now = new Date();
  const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(n => String(n).padStart(2, '0')).join('-');
  return 'lexling-backup-' + day + extension;
}

function base64(bytes) {
  const chunks = [];
  for (let i = 0; i < bytes.length; i += 8192) chunks.push(String.fromCharCode.apply(null, bytes.subarray(i, i + 8192)));
  return btoa(chunks.join(''));
}

async function saveFile(bytes) {
  const name = filename();
  const desktop = window.pywebview && window.pywebview.api;
  if (desktop && desktop.save_backup) {
    const result = await desktop.save_backup(name, base64(bytes));
    if (result === 'cancel') return false;
    if (result !== 'ok') throw new Error('Backup save failed');
    return true;
  }
  const cap = window.Capacitor;
  if (cap && cap.getPlatform && cap.getPlatform() === 'android') {
    const native = cap.Plugins && cap.Plugins.AppUpdate;
    if (native && native.shareBackup) {
      await native.shareBackup({ name, data: base64(bytes), title: t('backup.title') });
      return true;
    }
  }
  const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

function openFile(file) {
  if (file.size > MAX_BACKUP_FILE) throw new BackupFileError('size');
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result));
    reader.onerror = reader.onabort = reject;
    reader.readAsArrayBuffer(file);
  });
}

const action = (name, style) => `<button type="button" class="btn btn-${style}" data-backup-action="${name}">${t('backup.' + name)}</button>`;
const labels = keys => keys.map(key => t('backup.section.' + key)).join(', ');
const backupDialog = (title, body) => {
  const dialog = openDialog(t(title), body);
  dialog.dlg.setAttribute('aria-label', t(title));
  return dialog;
};

export function backupMarkup() {
  return `<div data-backup>
    <div class="row"><div class="row-text"><strong>${t('backup.title')}</strong></div>
      <div class="row-actions">${action('create', 'primary')}${action('restore', 'outline')}</div>
      <input type="file" data-backup-file hidden>
    </div>
    <p class="help backup-status" role="status"></p>
  </div>`;
}

export function wireBackup(root, refreshSettings) {
  const panel = root.querySelector('[data-backup]');
  if (!panel) return;
  const fileInput = panel.querySelector('[data-backup-file]');
  const setStatus = key => {
    const status = root.querySelector('[data-backup] [role="status"]');
    if (status) status.textContent = key ? t('backup.' + key) : '';
  };
  const create = panel.querySelector('[data-backup-action="create"]');
  create.addEventListener('click', () => {
    setStatus('');
    const { dlg, close } = backupDialog('backup.choose', `
      ${BACKUP_SECTIONS.map(key => `<label class="gs-row backup-check"><strong>${t('backup.section.' + key)}</strong>
        <input type="checkbox" value="${key}"${key === 'settings' ? '' : ' checked'}></label>`).join('')}
      <p class="help backup-status" role="status"></p><div class="gs-acts">${action('save', 'primary')}</div>`);
    const save = dlg.querySelector('[data-backup-action="save"]');
    const chosen = () => Array.from(dlg.querySelectorAll('input:checked'), input => input.value);
    dlg.addEventListener('change', () => { save.disabled = !chosen().length; });
    save.addEventListener('click', async () => {
      const keys = chosen();
      dlg.querySelector('[role="status"]').textContent = '';
      dlg.querySelectorAll('input').forEach(input => { input.disabled = true; });
      save.disabled = true;
      try {
        if (await saveFile(await makeBackupFile(backupData(keys)))) {
          if (dlg.open) close();
          setStatus('saved');
        }
      } catch (error) {
        dlg.querySelector('[role="status"]').textContent = t(error instanceof BackupFileError && error.message === 'size' ? 'backup.size' : 'backup.saveError');
      } finally {
        dlg.querySelectorAll('input').forEach(input => { input.disabled = false; });
        save.disabled = !chosen().length;
      }
    });
  });
  const restore = panel.querySelector('[data-backup-action="restore"]');
  restore.addEventListener('click', () => { setStatus(''); fileInput.click(); });
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files[0];
    fileInput.value = '';
    if (!file) return;
    setStatus('');
    create.disabled = restore.disabled = true;
    let sections, edited;
    try {
      const backup = await readBackupFile(await openFile(file));
      sections = checkedBackup(backup);
      edited = backup.edited;
    } catch (error) {
      setStatus(error instanceof BackupFileError ? error.message : 'invalid');
      return;
    } finally { create.disabled = restore.disabled = false; }
    if (!root.contains(panel)) return;
    const keys = BACKUP_SECTIONS.filter(key => Object.prototype.hasOwnProperty.call(sections, key));
    if (!keys.length) { setStatus('editedNoSettings'); return; }
    const { dlg, close } = backupDialog('backup.confirm', `
      <p class="backup-file">${esc(file.name)}</p><p class="help">${edited ? t('backup.edited') : labels(keys)}</p>
      ${keys.some(key => key !== 'settings') ? `<p class="help">${t('backup.choice')}</p>` : ''}
      ${sections.settings ? `<p class="help">${t('backup.settingsChoice')}</p>` : ''}
      <p class="help backup-status" role="status"></p>
      <div class="gs-acts"><button type="button" class="btn btn-ghost" data-cancel autofocus>${t('tiles.cancel')}</button>
      ${action('replace', 'outline')}${action('merge', 'primary')}</div>`);
    dlg.querySelector('[data-cancel]').addEventListener('click', close);
    dlg.querySelectorAll('[data-backup-action]').forEach(button => button.addEventListener('click', async () => {
      try { restoreBackup(sections, button.dataset.backupAction); }
      catch { dlg.querySelector('[role="status"]').textContent = t('backup.restoreError'); return; }
      close();
      if (sections.settings) await refreshSettings();
      setStatus('restored');
    }));
  });
}
