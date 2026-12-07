// Silhouettes and highlights from notes/player-icons/icons (32 × 32).
const shapes = {
  diamond: {
    path: 'M13.5 3.8a3.5 3.5 0 0 1 5 0l9.7 9.7a3.5 3.5 0 0 1 0 5l-9.7 9.7a3.5 3.5 0 0 1-5 0l-9.7-9.7a3.5 3.5 0 0 1 0-5Z',
    shine: 'm6 15 8-8',
    face: '16 17',
  },
  sun: {
    path: 'M14 4q2-4 4 0l2.2 3.2 4-.7q3.7-.7 3 3l-.5 4 2.8 2.3q3.2 2.5-.5 4.2l-3.7 1.6-.4 3.9q-.4 3.8-3.9 2.2L17 26l-3.5 2.1Q10 30 9.4 26l-.5-3.9-3.7-1.4q-3.8-1.5-.8-4.3l2.6-2.7-.6-3.8q-.6-3.8 3.2-3.1l3.2.6Z',
    shine: 'M9.5 14a8 8 0 0 1 5-3.7',
    face: '16 17',
  },
  droplet: {
    path: 'M15 3a1.4 1.4 0 0 1 2 0c3.5 4.3 8.5 11 8.5 16.3a9.5 9.5 0 0 1-19 0C6.5 14 11.5 7.3 15 3Z',
    shine: 'M10 17q1-4 4.5-8',
    face: '16 20',
  },
  cloud: {
    path: 'M8 25a6 6 0 0 1-1-12 8.7 8.7 0 0 1 16-2A7.1 7.1 0 0 1 24 25Z',
    shine: 'M7.5 16.5a6.4 6.4 0 0 1 3-.8 5 5 0 0 1 5-4.4',
    face: '16 19',
  },
  flower: {
    path: 'M11.75 8.639C9.8 5.7 11.8 1.6 16 1.6S22.2 5.7 20.25 8.639C21.82 5.481 26.371 5.163 28.471 8.8S28.02 16.219 24.5 16C28.02 15.781 30.571 19.563 28.471 23.2S21.82 26.519 20.25 23.361C22.2 26.3 20.2 30.4 16 30.4S9.8 26.3 11.75 23.361C10.18 26.519 5.629 26.837 3.529 23.2S3.98 15.781 7.5 16C3.98 16.219 1.429 12.437 3.529 8.8S10.18 5.481 11.75 8.639Z',
    shine: 'M13.5 5.2Q16 3.2 18.5 5.2',
    face: '16 17',
  },
  cat: {
    path: 'M4 13 5 4q.2-2.1 2-1L13 8q3-.8 6 0l6-5q1.8-1.1 2 1l1 9a11 11 0 0 1 1.5 5.6q0 10-13.5 10T2.5 18.6A11 11 0 0 1 4 13Z',
    shine: 'M6.4 14q2-3 6-3.6',
    face: '16 19',
  },
  rabbit: {
    path: 'M9.5 12C6 3 8 1.5 10.5 2S15 6.5 15 11h2c0-4.5 2-8.5 4.5-9S26 3 22.5 12c3.7 1.4 6 4.2 6 8.2 0 5.5-4.5 8.8-12.5 8.8S3.5 25.7 3.5 20.2c0-4 2.3-6.8 6-8.2Z',
    shine: 'M9.5 17q2-2 4.5-2.3',
    face: '16 21',
  },
  bear: {
    path: 'M5.5 12a5.4 5.4 0 1 1 7-7.3q3.5-1 7 0a5.4 5.4 0 1 1 7 7.3q2.8 3.2 2.8 7.6 0 9.1-13.3 9.1T2.7 19.6q0-4.4 2.8-7.6Z',
    shine: 'M7 16q2.2-4.8 7-5.8',
    face: '16 20',
  },
  octopus: {
    path: 'M6.4 17.9a9.8 9.8 0 1 1 19.2 0q.6 1.5 2.6 2.3a2.1 2.1 0 0 1-.2 4.1q-1.8.3-3.4-.7a2.5 2.5 0 0 1-4.8 1.1 2.6 2.6 0 0 1-4.3.1 2.6 2.6 0 0 1-4.8-.6q-1.4 1-3 1.1a2.3 2.3 0 0 1-1.2-4.4q1.2-.4-.1-3Z',
    shine: 'M9.5 15q.5-4.3 5.1-5.8',
    face: '16 16.8',
  },
  mug: {
    path: 'M6 6h15q2.2 0 2.2 2v2h2.6a5.3 5.3 0 0 1 0 10.6h-3A8 8 0 0 1 15 27h-4q-7 0-7-8V8q0-2 2-2Zm17.2 7.6v3.5h2.4a1.75 1.75 0 0 0 0-3.5Z',
    shine: 'M7.5 15V9.5H17',
    face: '13.5 18',
  },
  ghost: {
    path: 'M5 14a11 11 0 0 1 22 0v11q0 3.6-2.8 2l-2.4-1.4-2.5 2a2 2 0 0 1-2.6 0l-2.6-2-2.6 2a2 2 0 0 1-2.6 0l-2.2-1.2Q5 26.8 5 24Z',
    shine: 'M8.5 14a7.5 7.5 0 0 1 6.7-7.1',
    face: '16 17.5',
  },
};

export const PLAYER_SHAPES = ['star', ...Object.keys(shapes)];
export const PLAYER_COLOURS = { orange: '#DB5126', red: '#E03131', amber: '#E8A317', green: '#2BA84A',
  teal: '#12A5A5', blue: '#3B7DD8', violet: '#7C5CD6', pink: '#D6459B',
  slate: '#49566A', copper: '#943E29', olive: '#4C641F', plum: '#743664' };

export function playerAppearance({ iconShape, iconColor }) {
  return {
    ...(PLAYER_SHAPES.includes(iconShape) ? { iconShape } : {}),
    ...(typeof iconColor === 'string' && Object.hasOwn(PLAYER_COLOURS, iconColor) ? { iconColor } : {}),
  };
}

// A saved or received icon can be missing either property. The seat still supplies a legacy colour.
const seatColours = ['green', 'violet', 'pink', 'slate', 'amber', 'teal', 'copper', 'blue', 'olive', 'red'];
let nextGloss = 0;
export function humanIcon(player, seat) {
  const { iconShape = 'star', iconColor } = playerAppearance(player);
  const seatClass = seat === undefined ? '' : ' pc' + seat;
  const colourAttr = iconColor ? ` data-player-color="${iconColor}"` : '';
  if (iconShape === 'star') {
    const image = iconColor ? ` style="--player-star:url('../img/player/star-${iconColor}.webp')"` : '';
    return `<span class="player-star${seatClass} player-icon" data-player-shape="star"${colourAttr}${image} aria-hidden="true"></span>`;
  }
  const { path, shine, face } = shapes[iconShape];
  const fill = PLAYER_COLOURS[iconColor ?? seatColours[seat] ?? 'green'];
  const gloss = 'player-gloss-' + nextGloss++;
  return `<span class="player-icon${seatClass}" data-player-shape="${iconShape}"${colourAttr} aria-hidden="true">
    <svg viewBox="0 0 32 32" focusable="false">
      <defs><linearGradient id="${gloss}" gradientUnits="userSpaceOnUse" x1="5" y1="2" x2="22" y2="30">
        <stop stop-color="#fff" stop-opacity=".35"/>
        <stop offset=".48" stop-color="#fff" stop-opacity=".05"/>
        <stop offset="1" stop-color="#18110f" stop-opacity=".17"/>
      </linearGradient></defs>
      <path d="${path}" fill="${fill}" fill-rule="evenodd" stroke="#18110f" stroke-opacity=".83" stroke-width="2.15" stroke-linejoin="round" paint-order="stroke"/>
      <path d="${path}" fill="url(#${gloss})" fill-rule="evenodd"/>
      <path d="${shine}" fill="none" stroke="#fff" stroke-opacity=".46" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
      <g transform="translate(${face})" fill="#18110f" opacity=".85">
        <circle cx="-4.2" cy="-.7" r="1.27"/>
        <circle cx="4.2" cy="-.7" r="1.27"/>
        <path d="M-1.6 1.5q1.6 2 3.2 0" fill="none" stroke="#18110f" stroke-width="1.45" stroke-linecap="round"/>
      </g>
    </svg>
  </span>`;
}
