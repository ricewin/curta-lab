// ---- Crank-angle phase synchronisation (local trial 2026-12-29) ----
// Digit motion during a crank turn is driven by crank angle, not free
// damping: the stepped drum's teeth reach each transmission shaft in
// angular order, so digits start moving one after another and a carry
// lands in the latter part of the turn (cf. "How the CURTA Works").
// Shafts sit on a 20deg pitch (manifest pivots: result digit i at -20i
// deg, counter digits at 130-20i deg). The drum turns clockwise viewed
// from above, so a tooth feature passes shafts in decreasing-angle
// order: result units first. Exact tooth phase is not in the manifest,
// so the offsets below are tunable assumptions anchored to that pitch.
export const PHASE = {
  /** Result units start (fraction of one crank turn). */
  resultStart: 0.06,
  /** Stagger per result digit: the full 20deg shaft pitch. */
  resultStagger: 20 / 360,
  /** Extra delay for a digit that only moves because of a carry. */
  carryStart: 0.58,
  carryStagger: 0.035,
  /** Counter digit start: driven late in the turn. */
  counterStart: 0.68,
  counterStagger: 20 / 360,
  /** Complement teeth engage slightly later when subtracting. */
  subtractOffset: 0.03,
  /** Drive window grows with the digit delta (more teeth pass). */
  windowBase: 0.1,
  windowPerStep: 0.022,
  windowMax: 0.34,
  /** Every digit must settle before the crank reaches home. */
  settleBy: 0.97,
} as const;

export interface DigitPhaseWindow {
  start: number;
  end: number;
}

/** Phase window (crank-turn fractions) in which one digit is driven. */
export function digitPhaseWindow(
  kind: 'result' | 'counter',
  index: number,
  delta: number,
  opts: { isSubtract?: boolean; carryOnly?: boolean } = {},
): DigitPhaseWindow {
  let start =
    kind === 'result'
      ? PHASE.resultStart + index * PHASE.resultStagger
      : PHASE.counterStart + index * PHASE.counterStagger;
  if (opts.carryOnly) {
    start = Math.max(start, PHASE.carryStart + index * PHASE.carryStagger);
  }
  if (opts.isSubtract) start += PHASE.subtractOffset;
  const window = Math.min(
    PHASE.windowMax,
    PHASE.windowBase + PHASE.windowPerStep * Math.max(0, delta),
  );
  start = Math.min(start, PHASE.settleBy - window);
  return { start, end: start + window };
}

/** Tens-carry lever / count-gear motion within one crank turn.
 * Real mechanism (video 4:16): when a dial passes 9->0 its carry pin
 * pushes the carry lever (10005/100036) down; the lever drops the
 * count/lock gear (10053/10049) on the next shaft into the path of
 * the tens-bell tooth, which advances that digit; a cam returns the
 * lever late in the turn. The carry pin is 10019/10021 (user,
 * 2026-12-30), a radial stub on each dial: measured in dial-local
 * coords its centre sits tangential -1.6mm / 2.0mm below the dial
 * axis at rest (digit 0), just beside the lever top (tangential
 * -2.63..-2.14, top z71.65). Orbiting with the dial it reaches the
 * lever top about 18deg into the 9->0 step -- halfway through that
 * digit step -- so the lever starts dropping then and holds until
 * the cam return. Anchoring the drop to the receiver window instead
 * (the original model) left the pin long past the lever before it
 * moved. Chained carries (999+1), where the source digit is itself
 * carry-driven late in the turn, fall back to dropping just before
 * the receiver window so the cascade stays in column order. Drop
 * depths are visual estimates (gear tooth ~0.6mm thick). */
export const CARRY = {
  /** Lever starts dropping this fraction before the receiver window. */
  dropLead: 0.07,
  /** Drop takes this fraction of the turn. */
  dropSpan: 0.05,
  /** Cam return window (fraction of turn), after the receiver settles. */
  returnStart: 0.84,
  returnEnd: 0.96,
  /** Lever travel (mm, model space). */
  leverDropMm: 1.2,
  /** Count/lock gear travel (mm). */
  gearDropMm: 0.9,
} as const;

export interface CarryWindow {
  dropStart: number;
  dropEnd: number;
  returnStart: number;
  returnEnd: number;
}

/** Lever/gear timing for a carry from the source digit's window
 * into the receiver digit's window. crossFraction is where in the
 * source window the pin meets the lever: the 9->0 crossing step's
 * midpoint as a fraction of the source digit's total advance. */
export function carryWindow(
  source: DigitPhaseWindow,
  receiver: DigitPhaseWindow,
  crossFraction = 0.5,
): CarryWindow {
  const pinContact =
    source.start + crossFraction * (source.end - source.start);
  const dropStart = Math.max(
    0.02,
    Math.min(pinContact, receiver.start - CARRY.dropLead),
  );
  const returnStart = Math.min(
    1,
    Math.max(CARRY.returnStart, receiver.end + 0.02),
  );
  return {
    dropStart,
    dropEnd: dropStart + CARRY.dropSpan,
    returnStart,
    returnEnd: Math.min(1, Math.max(CARRY.returnEnd, returnStart + 0.01)),
  };
}

/** 0 = lever up, 1 = fully dropped, at crank fraction f. */
export function carryDropAmount(w: CarryWindow, f: number): number {
  if (f <= w.dropStart) return 0;
  if (f < w.dropEnd) return smoothstep((f - w.dropStart) / (w.dropEnd - w.dropStart));
  if (f < w.returnStart) return 1;
  if (f < w.returnEnd) {
    return 1 - smoothstep((f - w.returnStart) / (w.returnEnd - w.returnStart));
  }
  return 0;
}

export const smoothstep = (t: number) => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
};


/** Clearing lever (video 8:34; Contina manual §7). The lever has two
 * stop positions at the boundaries between the white counter sector
 * and the black result sector. Dial angles (carriage-local, deg):
 * result digit i at -20i, counter digit i at 130-20i, so the sector
 * boundaries (midpoints) are 15deg and 145deg. The model geometry
 * rests with the lever ring/ball at ~145deg (part 10093 centre
 * 145deg, r13.5mm), i.e. on the 145deg stop.
 * To clear one register the carriage is raised and the lever swept
 * across that register only, ending on the other stop; a full turn
 * clears both and returns to the initial stop. The carriage only
 * snaps down with the lever on a stop. */
export const CLEAR = {
  /** Stop angles (deg, carriage-local). */
  stopA: 15,
  stopB: 145,
  /** Lever geometry rest angle in the model (deg). */
  geometryRest: 145,
  /** Carriage lift while sweeping (mm). Shift lift is 4mm; clearing
   * lift is a similar small raise, estimated. */
  liftMm: 3.0,
  /** Lift rise/fall as a fraction of the sweep at each end. */
  liftSpan: 0.12,
  /** A dial is driven while the lever travels this many degrees
   * past its angular position (heart-cam engagement, estimated). */
  digitSpanDeg: 24,
  /** Sweep duration: seconds per 360deg, with a floor. */
  secPerTurn: 0.8,
  minDuration: 0.38,
  /** Direct drag: net movement (deg) at which a release counts as
   * an intentional sweep and advances to the next stop in the drag
   * direction instead of falling back to the start stop. */
  dragAdvanceThresholdDeg: 4,
} as const;

export type ClearTargetKind = 'result' | 'counter' | 'both';

/** Dial angular position (deg, carriage-local). */
export const dialAngleDeg = (kind: 'result' | 'counter', index: number) =>
  kind === 'result' ? -20 * index : 130 - 20 * index;

/** Sweep for one clear operation starting from a stop angle.
 * Returns the signed arc (deg) and the end stop angle. Partial
 * sweeps cross only their own sector, so direction alternates with
 * whichever stop the lever currently rests on; a full turn keeps
 * the previous clockwise direction and returns to the same stop. */
export function clearSweep(
  target: ClearTargetKind,
  fromStopDeg: number,
): { arcDeg: number; toStopDeg: number } {
  const atB = ((fromStopDeg - CLEAR.stopB) % 360 + 360) % 360 === 0;
  if (target === 'both') return { arcDeg: -360, toStopDeg: fromStopDeg - 360 };
  // Result sector spans stopB -> stopA counter-clockwise (+230deg);
  // counter sector spans stopB -> stopA clockwise (-130deg).
  const arcDeg =
    target === 'result' ? (atB ? 230 : -230) : atB ? -130 : 130;
  return { arcDeg, toStopDeg: fromStopDeg + arcDeg };
}

/** Stop angle a direct drag settles on when released.
 * `startAngle` / `releaseAngle` are unwrapped: the lever angle
 * accumulates a full turn per clear, so after a few clears it sits
 * far outside [0, 360). Candidates must therefore be generated
 * around the release angle, not around zero -- a fixed k range
 * around zero misses the next stop once |angle| exceeds ~720deg,
 * leaving the lever mid-sector (or spinning extra turns to a far
 * representative of a stop, clearing the wrong sector on the way).
 * An intentional drag (>= threshold) advances to the first stop at
 * or beyond the release angle in the drag direction, completing
 * that sector; a barely-moved release snaps to the nearest stop. */
export function clearReleaseSnapAngle(
  startAngle: number,
  releaseAngle: number,
): number {
  const net = releaseAngle - startAngle;
  let snapAngle = releaseAngle;
  let best = Infinity;
  if (Math.abs(net) >= CLEAR.dragAdvanceThresholdDeg) {
    const dir = Math.sign(net);
    for (const stop of [CLEAR.stopA, CLEAR.stopB]) {
      const k0 = Math.round((releaseAngle - stop) / 360);
      for (let k = k0 - 2; k <= k0 + 2; k++) {
        const cand = stop + 360 * k;
        const ahead = dir * (cand - releaseAngle);
        if (ahead >= -0.5 && ahead < best) {
          best = ahead;
          snapAngle = cand;
        }
      }
    }
  } else {
    for (const stop of [CLEAR.stopA, CLEAR.stopB]) {
      const cand = stop + 360 * Math.round((releaseAngle - stop) / 360);
      if (Math.abs(cand - releaseAngle) < best) {
        best = Math.abs(cand - releaseAngle);
        snapAngle = cand;
      }
    }
  }
  return snapAngle;
}

/** Travel distance (deg along the sweep) at which the lever passes
 * a dial at the given angle, or null if the sweep never reaches it. */
export function clearPassDistance(
  fromStopDeg: number,
  arcDeg: number,
  dialDeg: number,
): number | null {
  const dir = Math.sign(arcDeg);
  const rel = ((dir * (dialDeg - fromStopDeg)) % 360 + 360) % 360;
  return rel <= Math.abs(arcDeg) ? rel : null;
}
