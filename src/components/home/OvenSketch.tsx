import { Embers, Fire, GlowGradient, OVEN_VIEW_BOX, OvenLines, PencilFilter, useOvenIds } from "@/components/oven/parts";

/**
 * A wood-fired oven drawn in pencil: cream strokes with a slight tremor and graphite grain.
 * Lit, the flames sway and smoke rises; out, a few embers glow. Decorative: the state is
 * told in words next to it.
 *
 * Three stacked layers: the glow, the pencil strokes, then the fire. The pencil filter lives
 * alone in the middle layer, so the animations above and below never repaint it.
 */
export function OvenSketch({ lit, className }: { lit: boolean; className?: string }) {
  const { pencil, glow } = useOvenIds();
  const strokes = { fill: "none", className: "stroke-fg", strokeLinecap: "round", strokeLinejoin: "round", filter: `url(#${pencil})` } as const;

  return (
    <div aria-hidden="true" data-oven={lit ? "lit" : "out"} className={className}>
      <div className="relative">
        {lit ? (
          <svg viewBox={OVEN_VIEW_BOX} focusable="false" className="absolute inset-0 size-full">
            <defs>
              <GlowGradient id={glow} />
            </defs>
            <ellipse className="oven-glow" cx="200" cy="196" rx="70" ry="44" fill={`url(#${glow})`} />
          </svg>
        ) : null}

        <svg viewBox={OVEN_VIEW_BOX} focusable="false" className="relative block h-auto w-full">
          <defs>
            <PencilFilter id={pencil} />
          </defs>
          <g {...strokes} opacity={lit ? 1 : 0.8}>
            <OvenLines />
          </g>
          {/* The same strokes once more, shifted and paler, like a sketch gone over twice. */}
          <g {...strokes} transform="translate(1.4 1)" opacity={lit ? 0.3 : 0.25}>
            <OvenLines />
          </g>
        </svg>

        <svg viewBox={OVEN_VIEW_BOX} focusable="false" className="absolute inset-0 size-full">
          {lit ? <Fire /> : <Embers />}
        </svg>
      </div>
    </div>
  );
}
