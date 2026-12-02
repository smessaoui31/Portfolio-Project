/** Where a drawn piece sits and how it leans, in the units of its SVG. */
export interface Pose {
  x: number;
  y: number;
  rotate?: number;
  skewX?: number;
  scaleX?: number;
  scaleY?: number;
}

// Two decimals are finer than a pixel; `|| 0` turns -0 into 0.
const n = (value: number) => String(Math.round(value * 100) / 100 || 0);

/**
 * The SVG `transform` attribute for a pose: move, then turn, lean and scale around the piece's
 * own origin (0, 0), which every moving piece is drawn around.
 */
export function svgTransform({ x, y, rotate = 0, skewX = 0, scaleX = 1, scaleY = 1 }: Pose): string {
  const parts = [`translate(${n(x)} ${n(y)})`];
  if (n(rotate) !== "0") parts.push(`rotate(${n(rotate)})`);
  if (n(skewX) !== "0") parts.push(`skewX(${n(skewX)})`);
  if (n(scaleX) !== "1" || n(scaleY) !== "1") parts.push(`scale(${n(scaleX)} ${n(scaleY)})`);
  return parts.join(" ");
}
