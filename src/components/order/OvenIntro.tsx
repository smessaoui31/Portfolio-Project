"use client";

import { motionValue, useAnimate, useMotionValueEvent, useReducedMotion, useTransform, type AnimationSequence, type MotionValue } from "motion/react";
import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { POP } from "@/components/motion/springs";
import { Flames, GlowGradient, Logs, OVEN_VIEW_BOX, OvenLines, PencilFilter, Smoke, useOvenIds } from "@/components/oven/parts";
import { OVEN_INTRO_COOKIE, OVEN_INTRO_MAX_AGE, addSeenToken } from "@/lib/oven-intro-cookie";
import { svgTransform, type Pose } from "@/lib/svg-transform";
import { Peel, Pizza } from "./PizzaPeel";

/** Where the pizza (and the peel under it) comes from: bottom right, close to the viewer, tilted. */
export const PIZZA_START: Pose = {
  x: 440,
  y: 320,
  rotate: -14,
  scaleX: 1.55,
  scaleY: 1.55,
};
/** On the hearth, in the mouth of the oven, flattened by the distance. */
export const PIZZA_END: Pose = { x: 204, y: 204, scaleX: 0.94, scaleY: 0.82 };
/** How far the pizza slides on once the peel is pulled from under it. */
export const SETTLE_END: Pose = { x: -5, y: -2.5 };

/** Embers that fly up when the pizza lands: where they start and how far they drift. */
const SPARKS = [
  { cx: 178, cy: 188, r: 2, fill: "#ff5a1f", dx: -16, dy: -52 },
  { cx: 194, cy: 184, r: 1.6, fill: "#ffc46b", dx: -4, dy: -70 },
  { cx: 208, cy: 188, r: 2.3, fill: "#ff8a3d", dx: 9, dy: -60 },
  { cx: 222, cy: 190, r: 1.5, fill: "#ff5a1f", dx: 20, dy: -44 },
  { cx: 200, cy: 192, r: 1.2, fill: "#ffd27a", dx: 2, dy: -40 },
] as const;

// The welcome, in seconds (spec, table 7.4).
/** The peel brings the pizza from the corner to the mouth of the oven. */
const APPROACH = { at: 0.15, duration: 1.1 };
/** The flick: the peel is pulled from under the pizza. */
const LAND_AT = 1.18;
/** The oven and the words step aside for the tracking page. */
const REVEAL_AT = 2.65;
const REVEAL = 0.7;
/** Passing the intro plays the reveal in this time instead. */
const REVEAL_SKIPPED = 0.3;
/** When the order shows up while the tracking page is open, the curtain fades in first. */
const COVER = 0.25;

const GLIDE = [0.2, 0.8, 0.25, 1] as const;
const DIP = [0.5, 0, 0.3, 1] as const;
const FLICK = [0.6, 0, 0.4, 1] as const;
const SOFT_OUT = [0.22, 1, 0.36, 1] as const;
const DISSOLVE = [0.65, 0, 0.35, 1] as const;

/** Reduced motion, or scripts too late to play it: the still picture, held, then gone. */
const HOLD_MS = 1500;
/**
 * Scripts that start later than this after the server's curtain was first drawn find the still
 * picture already shown by the CSS fallback (globals.css): it is held rather than replayed.
 */
const LATE_MS = 1200;

const subscribeNoop = () => () => {};

/**
 * How long the server's curtain has been on screen, read from the CSS fallback that runs until the
 * page is hydrated; 0 when there is none (curtain drawn on the client, reduced motion). Counted
 * from the first paint of the curtain, not from the request, so a slow server answer costs nothing.
 */
function fallbackElapsed(root: HTMLElement): number {
  const say = root.querySelector('[data-part="say"]');
  const fallback = say?.getAnimations().find((a) => a instanceof CSSAnimation && a.animationName === "oven-intro-in");
  return Number(fallback?.currentTime ?? 0);
}

type PoseValues = Partial<Record<keyof Pose, MotionValue<number>>>;

function readPose(values: PoseValues): Pose {
  const pose: Pose = { x: 0, y: 0 };
  for (const [key, value] of Object.entries(values) as [keyof Pose, MotionValue<number>][]) pose[key] = value.get();
  return pose;
}

/**
 * Writes a pose kept in motion values to the `transform` attribute of SVG groups, once per frame.
 * An attribute rather than CSS, so each group turns and scales around its own drawn origin.
 */
function usePose(values: PoseValues, ...targets: RefObject<SVGGElement | null>[]) {
  const transform = useTransform(() => svgTransform(readPose(values)));
  useMotionValueEvent(transform, "change", (value) => {
    for (const target of targets) target.current?.setAttribute("transform", value);
  });
}

/** Everything that moves in the oven, starting from the still picture the server renders. */
function createPoses() {
  const value = (init: number) => motionValue(init);
  return {
    /** Shared by the pizza and the peel under it. */
    approach: {
      x: value(PIZZA_END.x),
      y: value(PIZZA_END.y),
      rotate: value(0),
      scaleX: value(PIZZA_END.scaleX ?? 1),
      scaleY: value(PIZZA_END.scaleY ?? 1),
    },
    wobble: { skewX: value(0) },
    settle: {
      x: value(SETTLE_END.x),
      y: value(SETTLE_END.y),
      scaleX: value(1),
      scaleY: value(1),
    },
    pull: { x: value(0), y: value(0), rotate: value(0) },
    flare: { scaleX: value(1), scaleY: value(1) },
  };
}

type Poses = ReturnType<typeof createPoses>;

/**
 * G1, the peel flick: the peel sways in along a curve and straightens up, the dough waving; it is
 * pulled back sharply, the pizza slides on and settles with a squash, the fire answers. Then the
 * oven and its words dissolve while the tracking page rises underneath.
 */
function welcome(root: HTMLElement, page: HTMLElement | null, poses: Poses, fadeIn: boolean): AnimationSequence {
  const part = (name: string) => root.querySelector<HTMLElement | SVGElement>(`[data-part="${name}"]`);
  const { approach, wobble, settle, pull, flare } = poses;
  const landed = { at: LAND_AT, duration: 0.5, ease: FLICK };
  const squash = { at: LAND_AT, duration: 0.12, ease: "easeOut" } as const;
  const rebound = { ...POP, at: LAND_AT + 0.12 };
  const fire = { at: 1.25, duration: 0.9, times: [0, 0.3, 1], ease: SOFT_OUT };
  const dissolve = { at: "reveal", duration: REVEAL, ease: DISSOLVE };

  const sequence: AnimationSequence = [
    [part("oven")!, { opacity: [0, 1], scale: [0.97, 1] }, { at: 0, duration: 0.5, ease: SOFT_OUT }],

    [approach.x, [PIZZA_START.x, PIZZA_END.x], { ...APPROACH, ease: GLIDE }],
    [approach.y, [PIZZA_START.y, PIZZA_END.y], { ...APPROACH, ease: DIP }],
    [approach.scaleX, [PIZZA_START.scaleX ?? 1, PIZZA_END.scaleX ?? 1], { ...APPROACH, ease: GLIDE }],
    [approach.scaleY, [PIZZA_START.scaleY ?? 1, PIZZA_END.scaleY ?? 1], { ...APPROACH, ease: GLIDE }],
    [approach.rotate, [PIZZA_START.rotate ?? 0, 3, 0], { ...APPROACH, times: [0, 0.6, 1], ease: "easeInOut" }],
    [wobble.skewX, [0, 5, -3.5, 2, -1, 0], { ...APPROACH, ease: "linear" }],

    [pull.x, [0, 270], landed],
    [pull.y, [0, 125], landed],
    [pull.rotate, [0, 9], landed],
    [part("pull")!, { opacity: [1, 1, 0] }, { ...landed, times: [0, 0.7, 1] }],
    [settle.x, [0, -6, SETTLE_END.x], { at: LAND_AT, duration: 0.3, ease: "easeOut" }],
    [settle.y, [0, -3, SETTLE_END.y], { at: LAND_AT, duration: 0.3, ease: "easeOut" }],
    [settle.scaleX, [1, 1.08], squash],
    [settle.scaleY, [1, 0.86], squash],
    [settle.scaleX, [1.08, 1], rebound],
    [settle.scaleY, [0.86, 1], rebound],
    [part("tint")!, { opacity: [0, 0.4] }, { at: 1.2, duration: 0.9, ease: "easeOut" }],

    [flare.scaleX, [1, 1.1, 1], fire],
    [flare.scaleY, [1, 1.38, 1], fire],
    [part("boost")!, { opacity: [0, 0.9, 0.35] }, { at: 1.25, duration: 1.3, times: [0, 0.25, 1], ease: "easeOut" }],
    ...Array.from(root.querySelectorAll<SVGCircleElement>('[data-part="spark"]')).flatMap((spark, i): AnimationSequence => {
      const { cx, cy, dx, dy } = SPARKS[i];
      const drift = { at: 1.28, duration: 1.1, ease: SOFT_OUT };
      return [
        [spark, { cx: [cx, cx + dx], cy: [cy, cy + dy] }, drift],
        [spark, { opacity: [0, 1, 0] }, { ...drift, times: [0, 0.15, 1] }],
      ];
    }),

    [part("say")!, { opacity: [0, 1], y: [10, 0] }, { at: 1.45, duration: 0.6, ease: SOFT_OUT }],
    [part("hint")!, { opacity: [1, 0] }, { at: 2.6, duration: 0.3, ease: "easeIn" }],

    { name: "reveal", at: REVEAL_AT },
    [part("backdrop")!, { opacity: [1, 0] }, dissolve],
    [part("center")!, { opacity: [1, 0], scale: [1, 1.06] }, dissolve],
  ];

  if (fadeIn) sequence.unshift([root, { opacity: [0, 1] }, { at: 0, duration: COVER }]);
  if (page)
    sequence.push(
      // Hidden once the curtain is opaque, so that it can rise into view.
      [page, { opacity: [1, 0], y: [0, 18] }, { at: 1, duration: 0.01 }],
      [page, { opacity: [0, 1], y: [18, 0] }, { at: REVEAL_AT + 0.1, duration: 0.8, ease: SOFT_OUT }],
    );
  return sequence;
}

/** Remembers on this device that the order was welcomed, so a reload does not replay it. */
function rememberIntro(token: string) {
  const prefix = `${OVEN_INTRO_COOKIE}=`;
  const current = document.cookie
    .split("; ")
    .find((c) => c.startsWith(prefix))
    ?.slice(prefix.length);
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${prefix}${addSeenToken(current, token)}; Path=/suivi; Max-Age=${OVEN_INTRO_MAX_AGE}; SameSite=Lax${secure}`;
}

/**
 * Full-screen welcome of a new order: the pencil oven, the pizza put in, « Bien reçue », then it
 * steps aside for the tracking page rendered underneath. Decorative: the same words are in the page.
 *
 * Rendered by the server when it already knows the intro is due, so it covers the page from the
 * first paint. The server renders the still picture; CSS hides the oven and the words until the
 * animation brings them in (globals.css), and if JavaScript never runs a fallback shows the still
 * picture, then makes the curtain step aside after 5 s.
 */
export function OvenIntro({
  token,
  firstName,
  content,
  fadeIn,
  onDone,
}: {
  token: string;
  firstName: string;
  content: RefObject<HTMLElement | null>;
  fadeIn: boolean;
  onDone: () => void;
}) {
  const { pencil, glow } = useOvenIds();
  const [scope, animate] = useAnimate<HTMLDivElement>();
  const reduced = useReducedMotion();
  const hydrated = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false,
  );
  const [poses] = useState(createPoses);
  const skip = useRef<() => void>(() => {});
  const finish = useEffectEvent(onDone);
  const pizza = useRef<SVGGElement>(null);
  const peel = useRef<SVGGElement>(null);
  const settle = useRef<SVGGElement>(null);
  const wobble = useRef<SVGGElement>(null);
  const pull = useRef<SVGGElement>(null);
  const flare = useRef<SVGGElement>(null);
  usePose(poses.approach, pizza, peel);
  usePose(poses.wobble, wobble);
  usePose(poses.settle, settle);
  usePose(poses.pull, pull);
  usePose(poses.flare, flare);

  const strokes = { fill: "none", className: "stroke-fg", strokeLinecap: "round", strokeLinejoin: "round", filter: `url(#${pencil})` } as const;

  useEffect(() => {
    rememberIntro(token);
  }, [token]);

  useEffect(() => {
    const root = scope.current;
    const late = fallbackElapsed(root) >= LATE_MS;
    let leaving = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopTimeline = () => {};
    const page = content.current;

    if (reduced || late) {
      const leave = () => {
        if (leaving) return;
        leaving = true;
        clearTimeout(timer);
        animate(root, { opacity: 0 }, { duration: 0.2 }).then(() => finish());
      };
      if (fadeIn) animate(root, { opacity: [0, 1] }, { duration: COVER });
      // The CSS fallback is showing the still picture: keep it, as it is, once the fallback is gone.
      if (late) for (const part of root.querySelectorAll<HTMLElement>('[data-part="oven"], [data-part="say"]')) part.style.opacity = "1";
      timer = setTimeout(leave, HOLD_MS + (fadeIn ? COVER * 1000 : 0));
      skip.current = leave;
    } else {
      const timeline = animate(welcome(root, page, poses, fadeIn));
      timeline.then(() => {
        if (!leaving) finish();
      });
      skip.current = () => {
        if (timeline.time < REVEAL_AT) timeline.seek("reveal");
        timeline.speed = REVEAL / REVEAL_SKIPPED;
      };
      stopTimeline = () => timeline.stop();
    }

    const onKey = (event: KeyboardEvent) => {
      if (["Tab", "Enter", " ", "Escape"].includes(event.key)) event.preventDefault();
      skip.current();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      leaving = true;
      clearTimeout(timer);
      window.removeEventListener("keydown", onKey);
      stopTimeline();
      // Whatever happened, the tracking page is left as it is drawn, nothing held in mid-air.
      page?.style.removeProperty("opacity");
      page?.style.removeProperty("transform");
    };
  }, [animate, scope, fadeIn, content, reduced, poses]);

  return (
    <div
      ref={scope}
      data-oven-intro
      aria-hidden="true"
      onPointerDown={() => skip.current()}
      style={fadeIn ? { opacity: 0 } : undefined}
      className={`fixed inset-0 z-[60] flex flex-col items-center justify-center px-6 ${hydrated ? "" : "oven-intro-fallback"}`}
    >
      <div data-part="backdrop" className="absolute inset-0 bg-bg" />

      <div data-part="center" className="relative flex flex-col items-center">
        <div data-part="oven" className="relative w-[min(26rem,80vw)]">
          <svg viewBox={OVEN_VIEW_BOX} focusable="false" className="absolute inset-0 size-full">
            <defs>
              <GlowGradient id={glow} />
            </defs>
            <ellipse className="oven-glow" cx="200" cy="196" rx="70" ry="44" fill={`url(#${glow})`} />
            <ellipse data-part="boost" cx="200" cy="190" rx="96" ry="62" fill={`url(#${glow})`} opacity="0" />
          </svg>

          <svg viewBox={OVEN_VIEW_BOX} focusable="false" className="relative block h-auto w-full">
            <defs>
              <PencilFilter id={pencil} />
            </defs>
            <g {...strokes}>
              <OvenLines peel={false} />
            </g>
            <g {...strokes} transform="translate(1.4 1)" opacity="0.3">
              <OvenLines peel={false} />
            </g>
          </svg>

          <svg viewBox={OVEN_VIEW_BOX} focusable="false" className="absolute inset-0 size-full">
            <Logs />
            {/* Flames scale from their base, the middle of the hearth. */}
            <g transform="translate(200 210)">
              <g ref={flare} data-part="flare">
                <g transform="translate(-200 -210)">
                  <Flames />
                </g>
              </g>
            </g>
            <Smoke />
            {SPARKS.map((s) => (
              <circle key={`${s.cx}-${s.cy}`} data-part="spark" cx={s.cx} cy={s.cy} r={s.r} fill={s.fill} opacity="0" />
            ))}
            <g ref={pull} data-part="pull" opacity="0">
              <g ref={peel} data-part="peel" transform={svgTransform(PIZZA_END)}>
                <Peel />
              </g>
            </g>
            <g ref={pizza} data-part="pizza" transform={svgTransform(PIZZA_END)}>
              <g ref={settle} data-part="settle" transform={svgTransform(SETTLE_END)}>
                <g ref={wobble} data-part="wobble">
                  <Pizza tint={0.4} />
                </g>
              </g>
            </g>
          </svg>
        </div>

        <div data-part="say" className="mt-4 text-center">
          <p className="font-display text-5xl md:text-6xl">Bien reçue, {firstName}</p>
          <p className="mt-3 text-muted-2">Ta commande est validée, on s&apos;en occupe.</p>
        </div>
      </div>

      <p data-part="hint" className="absolute inset-x-0 bottom-[max(1.25rem,env(safe-area-inset-bottom))] text-center text-xs text-muted">
        Touche pour passer
      </p>
    </div>
  );
}
