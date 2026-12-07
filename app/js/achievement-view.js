import { TIERS, TIERED, CHALLENGES, progress, gotAt, tilesSizesNeeded, achievementDots, clearAchievementDot } from './achievements.js';
import { achievementIcon, achievementLock, tierShape } from './achievement-icons.js';
import { t, num, decimal, dateTime } from './i18n.js';
import { CLOSE_ICON } from './close-icon.js';

export const achievementInk = level => level < 0 ? 'var(--text-muted)' : level === 5 ? 'var(--accent)' : `var(--tier-${TIERS[level]})`;
export function achievementState(d) {
  return d.th ? progress(d).tiers - 1 : gotAt(d.id) === null ? -1 : 5;
}
export const achievementPips = (def, level) => `<span class="ach-pips">${def.th.map((_, i) => tierShape(i, i <= level)).join('')}</span>`;
const displayValue = (d, value) => d.id === 'general.time'
  ? t('stats.duration.h', { n: num(decimal(Math.floor(value * 100) / 100)) }) : num(value);
export function achievementBar(d) {
  const p = progress(d), max = p.next ?? d.th.at(-1);
  const value = Math.min(p.value, max);
  return `<div class="ach-bar" role="progressbar" aria-label="${t('ach.' + d.id)}" aria-valuemin="0" aria-valuemax="${max}" aria-valuenow="${value}"${d.id === 'general.time' ? ` aria-valuetext="${displayValue(d, value)}"` : ''}><i style="width:${p.pct}%"></i></div>`;
}
export function achievementDetail(id, { fromNotice = false } = {}) {
  const d = [...TIERED, ...CHALLENGES].find(d => d.id === id);
  if (!d) return;
  clearAchievementDot('ids', id, fromNotice);
  document.querySelectorAll(`[data-ach="${id}"] > .new-dot`).forEach(dot => dot.remove());
  if (fromNotice) {
    const { menu, tabs } = achievementDots();
    const tab = d.game ?? 'all';
    if (!menu) document.querySelector('a[href="#/achievements"] > .new-dot')?.remove();
    if (!tabs.includes(tab)) document.querySelector(`[data-ach-tab="${tab}"] > .new-dot`)?.remove();
  }
  document.querySelectorAll('.achievement-detail').forEach(d => { d.close(); d.remove(); });
  const dialog = document.createElement('dialog'), level = achievementState(d);
  const p = d.th ? progress(d) : null;
  dialog.className = 'achievement-detail';
  dialog.setAttribute('aria-labelledby', 'ach-detail-title');
  dialog.style.setProperty('--ink', achievementInk(level));
  dialog.innerHTML = `<form method="dialog"><button class="close-button ach-close" type="submit" aria-label="${t('tiles.close')}">${CLOSE_ICON}</button></form>
    <div class="ach-hero">
      <div class="ach-emblem">${achievementIcon(id)}</div>
      ${p ? achievementPips(d, level) : ''}
      <h2 id="ach-detail-title">${t('ach.' + id)}</h2>
      <p class="help">${t('ach.' + id + '.d', { n: tilesSizesNeeded })}</p>
      ${p ? `<b class="num">${displayValue(d, p.value)}</b>` : ''}
    </div>${p ? d.th.map((threshold, i) => {
    const at = gotAt(`${id}#${i}`), next = i === p.tiers;
    const title = `<strong>${t('tier.' + TIERS[i])} · ${displayValue(d, threshold)}</strong>`;
    return next
      ? `<div class="ach-step ach-step-next" style="--ink:${achievementInk(i)}">
          ${title}${tierShape(i)}${achievementBar(d)}${achievementLock}
          <small class="ach-step-count">${displayValue(d, p.value)} / ${displayValue(d, threshold)}</small>
        </div>`
      : `<div class="ach-step">${tierShape(i)}<div>${title}${at === null ? '' : `<small>${t('ach.got', { d: dateTime(at) })}</small>`}</div>${at === null ? achievementLock : '✓'}</div>`;
  }).join('') : level < 0 ? '' : `<p class="ach-step">${t('ach.got', { d: dateTime(gotAt(id)) })}</p>`}`;
  dialog.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); dialog.close(); } });
  dialog.addEventListener('close', () => dialog.remove());
  dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });
  document.body.append(dialog);
  dialog.showModal();
}
