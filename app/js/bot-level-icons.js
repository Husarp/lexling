import { LEVEL_ORDER } from './tiles.js';

export function botLevelIcon(level, className = '') {
  const owl = LEVEL_ORDER.includes(level) ? level : 'normal';
  return `<img class="bot-level-icon ${className}" src="img/bots/owl-${owl}.webp" alt="" aria-hidden="true">`;
}
