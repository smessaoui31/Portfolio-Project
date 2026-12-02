/**
 * The pizza and the peel of the order intro, drawn around their own centre (0, 0) so they can be
 * moved, turned and squashed from there. No pencil filter: they move, and the filter would be
 * recomputed every frame. The second, paler stroke keeps the sketched look.
 */

/** The peel: an oval blade and a long handle running towards the viewer, bottom right. */
export function Peel() {
  return (
    <g fill="none" className="stroke-fg" strokeLinecap="round">
      <ellipse cx="0" cy="4" rx="50" ry="15" strokeWidth="1.6" />
      <ellipse cx="1.2" cy="5" rx="49" ry="14.5" strokeWidth="1" opacity=".3" />
      <path d="M36 13 L 190 128 M42 9 L 196 124" strokeWidth="1.6" />
    </g>
  );
}

/** A Margarita seen from the front, flattened by perspective. `tint` is the light of the fire on it. */
export function Pizza({ tint = 0 }: { tint?: number }) {
  return (
    <g strokeLinecap="round">
      <ellipse cx="0" cy="0" rx="42" ry="12.5" fill="#2a1d14" className="stroke-fg" strokeWidth="1.8" />
      <ellipse cx=".8" cy=".8" rx="41.5" ry="12" fill="none" className="stroke-fg" strokeWidth="1" opacity=".3" />
      <ellipse cx="0" cy="-.5" rx="34" ry="9" fill="#ff5a1f" fillOpacity=".45" stroke="#ff5a1f" strokeWidth="1.1" />
      <ellipse cx="-15" cy="-2" rx="5.5" ry="2.2" className="fill-fg" fillOpacity=".85" />
      <ellipse cx="6" cy="2.5" rx="6.5" ry="2.4" className="fill-fg" fillOpacity=".85" />
      <ellipse cx="19" cy="-3" rx="4.5" ry="1.8" className="fill-fg" fillOpacity=".85" />
      <path
        d="M-4 -4.5 q 3 -2 6 0 q -3 2 -6 0 Z M-25 2 q 3 -2 6 0 q -3 2 -6 0 Z M22 3 q 3 -2 6 0 q -3 2 -6 0 Z"
        className="fill-ok"
        fillOpacity=".8"
      />
      <ellipse data-part="tint" cx="0" cy="0" rx="42" ry="12.5" fill="#ff8a3d" opacity={tint} />
    </g>
  );
}
