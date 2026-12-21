// Plot geometry shared by the single plot, the comparison plot and the run cloud.
// All sizes are viewBox units.
export const LIMIT = 10;
export const CENTER = 200;
export const PAD = 28;
export const SIZE = 344;
export const UNIT = SIZE / (2 * LIMIT);
export const HEIGHT = 400;
/** The side bar for the progressive axis, to the right of the square. */
export const STRIP_X = 404;
export const STRIP_W = 44;
export const STRIP_CENTER = STRIP_X + STRIP_W / 2;

const clip = (v: number): number => Math.max(-LIMIT, Math.min(LIMIT, v));
/** Economic score to x. */
export const toX = (v: number): number => CENTER + clip(v) * UNIT;
/** Social or progressive score to y, positive up. */
export const toY = (v: number): number => CENTER - clip(v) * UNIT;
