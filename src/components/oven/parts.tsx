import { useId } from "react";

/**
 * The pieces of the pencil-drawn oven, shared by the home page oven and the order intro.
 * All drawn in the same frame, OVEN_VIEW_BOX.
 */
export const OVEN_VIEW_BOX = "0 -30 400 345";

const LOGS = [
  [165, 288],
  [188, 288],
  [212, 288],
  [235, 288],
  [176, 267],
  [200, 267],
  [224, 267],
] as const;

/** Unique ids for the pencil filter and the glow; useId gives characters that do not survive url(#...). */
export function useOvenIds(): { pencil: string; glow: string } {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  return { pencil: `oven-pencil-${id}`, glow: `oven-glow-${id}` };
}

/** Cream strokes with a slight tremor and graphite grain. Costly: keep it on strokes that never move. */
export function PencilFilter({ id }: { id: string }) {
  return (
    <filter id={id} x="-5%" y="-5%" width="110%" height="110%">
      <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves={2} seed={4} result="wob" />
      <feDisplacementMap in="SourceGraphic" in2="wob" scale={3.2} xChannelSelector="R" yChannelSelector="G" result="w" />
      <feTurbulence type="fractalNoise" baseFrequency="1.15" numOctaves={1} seed={9} result="grain" />
      <feColorMatrix in="grain" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -1.5 0 0 0 1.55" result="mask" />
      <feComposite in="w" in2="mask" operator="in" />
    </filter>
  );
}

/** The warm light inside the mouth of a lit oven. */
export function GlowGradient({ id }: { id: string }) {
  return (
    <radialGradient id={id} cx="50%" cy="85%" r="60%">
      <stop offset="0" stopColor="#ff8a3d" stopOpacity=".75" />
      <stop offset=".55" stopColor="#ff5a1f" stopOpacity=".25" />
      <stop offset="1" stopColor="#ff5a1f" stopOpacity="0" />
    </radialGradient>
  );
}

/**
 * The oven itself: dome, brick arch, chimney, wood store and, unless `peel` is false, the peel
 * leaning on it (the order intro takes it in hand instead).
 */
export function OvenLines({ peel = true }: { peel?: boolean }) {
  return (
    <>
      <path d="M14 302 C 120 299, 280 305, 386 300" strokeWidth="1.3" opacity=".6" />
      <path d="M62 222 L 64 300 M338 222 L 336 300" strokeWidth="1.8" />
      <path d="M54 214 L 346 213 M56 222 L 344 222" strokeWidth="1.7" />
      <path d="M64 246 L 136 246 M264 246 L 336 246 M64 272 L 137 272 M263 272 L 336 272" strokeWidth="1.1" opacity=".55" />
      <path
        d="M100 222 L 100 246 M82 246 L 82 272 M118 246 L 118 272 M100 272 L 100 299 M300 222 L 300 246 M282 246 L 282 272 M318 246 L 318 272 M300 272 L 300 299"
        strokeWidth="1.1"
        opacity=".55"
      />
      <path d="M138 300 L 138 262 C 138 246, 160 238, 200 238 C 240 238, 262 246, 262 262 L 262 300" strokeWidth="1.7" />
      {LOGS.map(([cx, cy]) => (
        <g key={`${cx}-${cy}`}>
          <circle cx={cx} cy={cy} r="11" strokeWidth="1.4" />
          <circle cx={cx} cy={cy} r="4" strokeWidth="1" opacity=".5" />
        </g>
      ))}
      <path d="M72 214 C 70 128, 136 74, 200 72 C 266 74, 330 128, 328 214" strokeWidth="2.1" />
      <path d="M76 211 C 77 132, 139 79, 200 77 C 262 79, 324 132, 324 211" strokeWidth="1" opacity=".35" />
      <path
        d="M96 168 C 112 158, 124 154, 134 155 M266 155 C 276 154, 290 158, 304 168 M112 120 C 126 110, 140 104, 152 102 M248 102 C 262 104, 276 110, 290 121"
        strokeWidth="1"
        opacity=".4"
      />
      <path
        d="M290 112 l 10 -7 M298 126 l 12 -7 M305 141 l 12 -6 M310 156 l 12 -6 M314 172 l 11 -5 M316 188 l 11 -5 M318 203 l 9 -4"
        strokeWidth="1.1"
        opacity=".55"
      />
      <path d="M96 118 l -7 -5 M88 134 l -8 -5 M83 150 l -8 -4" strokeWidth="1" opacity=".35" />
      <path d="M124 214 L 124 174 C 124 132, 158 114, 200 114 C 242 114, 276 132, 276 174 L 276 214" strokeWidth="1.9" />
      <path d="M142 214 L 142 178 C 142 146, 166 132, 200 132 C 234 132, 258 146, 258 178 L 258 214" strokeWidth="1.9" />
      <path
        d="M124 192 L 142 192 M125 171 L 143 173 M130 151 L 147 158 M143 132 L 157 144 M162 120 L 172 136 M184 115 L 188 133 M200 114 L 200 132 M216 115 L 212 133 M238 120 L 228 136 M257 132 L 243 144 M270 151 L 253 158 M275 171 L 257 173 M276 192 L 258 192"
        strokeWidth="1.2"
        opacity=".8"
      />
      <path d="M186 76 L 186 34 M214 76 L 214 34" strokeWidth="1.9" />
      <path d="M179 34 L 221 34 M180 27 L 220 27 M179 27 L 179 34 M221 27 L 221 34" strokeWidth="1.7" />
      <path d="M186 48 L 214 48 M186 62 L 214 62 M200 34 L 200 48 M193 48 L 193 62 M207 48 L 207 62" strokeWidth="1" opacity=".5" />
      {peel ? (
        <>
          <path d="M356 270 L 323 112" strokeWidth="1.6" />
          <path d="M352 270 L 319 113" strokeWidth="1" opacity=".4" />
          <path d="M340 300 C 337 281, 347 268, 358 269 C 370 270, 376 287, 372 300" strokeWidth="1.6" />
        </>
      ) : null}
    </>
  );
}

/** The logs on the hearth, under the flames. */
export function Logs() {
  return <path d="M158 212 L 240 205 M164 205 L 236 213" stroke="#cbbfae" strokeWidth="2" strokeLinecap="round" />;
}

/** Swaying flames, without the logs and the smoke. */
export function Flames() {
  return (
    <>
      <path
        className="oven-flame"
        d="M168 210 C 160 194, 170 182, 175 168 C 180 182, 191 187, 186 210 Z"
        fill="#ff5a1f"
        fillOpacity=".35"
        stroke="#ff5a1f"
        strokeWidth="1.6"
      />
      <path
        className="oven-flame oven-flame-b"
        d="M184 210 C 176 188, 191 170, 198 148 C 204 170, 222 186, 214 210 Z"
        fill="#ff7a2f"
        fillOpacity=".35"
        stroke="#ff7a2f"
        strokeWidth="1.6"
      />
      <path
        className="oven-flame oven-flame-c"
        d="M209 210 C 205 193, 219 182, 226 168 C 232 185, 240 197, 232 210 Z"
        fill="#ff5a1f"
        fillOpacity=".35"
        stroke="#ff5a1f"
        strokeWidth="1.6"
      />
      <path
        className="oven-flame oven-flame-b"
        d="M192 210 C 189 198, 196 189, 199 178 C 203 190, 210 198, 206 210 Z"
        fill="#ffc46b"
        fillOpacity=".5"
        stroke="#ffc46b"
        strokeWidth="1.2"
      />
    </>
  );
}

/** Smoke rising from the chimney. */
export function Smoke() {
  return (
    <>
      <path className="oven-smoke" d="M200 22 C 190 10, 212 2, 202 -12 C 194 -22, 210 -28, 204 -30" fill="none" stroke="#a8998a" strokeWidth="1.4" />
      <path className="oven-smoke oven-smoke-b" d="M206 22 C 216 10, 196 0, 208 -14" fill="none" stroke="#a8998a" strokeWidth="1.2" />
    </>
  );
}

/** Lit: logs, swaying flames and smoke. */
export function Fire() {
  return (
    <>
      <Logs />
      <Flames />
      <Smoke />
    </>
  );
}

/** Out: cold logs and a few embers. */
export function Embers() {
  return (
    <>
      <path d="M150 211 L 250 211" stroke="#a8998a" strokeWidth="1.2" opacity=".6" />
      <path d="M160 209 L 238 203 M166 203 L 234 210" stroke="#a8998a" strokeWidth="2" strokeLinecap="round" />
      <circle cx="178" cy="206" r="1.8" fill="#ff5a1f" />
      <circle cx="196" cy="203" r="1.4" fill="#ff7a2f" />
      <circle cx="214" cy="207" r="2" fill="#ff5a1f" />
      <circle cx="226" cy="204" r="1.3" fill="#ffc46b" />
      <path d="M150 196 l 8 -6 M160 190 l 8 -6 M232 190 l 8 -6 M242 196 l 8 -6" stroke="#a8998a" strokeWidth="1" opacity=".5" />
    </>
  );
}
