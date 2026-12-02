export const BOARD_MATERIALS = ['plain', 'oak', 'walnut', 'ebony', 'marble', 'felt'];

export const BOARD_BONUS_LOOKS = ['auto', 'inlaid', 'outlined', 'engraved', 'tinted', 'grey'];

const oldBonusLooks = new Map([[true, 'auto'], ['text', 'engraved'], [false, 'grey']]);

// Owner 2026-12-01: preserve the old bonus colour choices in the new picker.
export const boardBonusPreference = (look, legacy) => BOARD_BONUS_LOOKS.includes(look)
  ? look : oldBonusLooks.get(legacy);

const oldFrames = new Map([['plain', 'plain'], ['wood', 'oak'], ['carved', 'walnut']]);

// Owner 2026-12-01: carry old frame choices into the corresponding board styles.
export const boardMaterialPreference = (material, frame) => BOARD_MATERIALS.includes(material)
  ? material : oldFrames.get(frame);
