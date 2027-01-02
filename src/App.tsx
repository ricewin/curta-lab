import { useCallback, useEffect, useRef, useState } from 'react';
import { CalculatorDock } from './components/CalculatorDock';
import { CurtaViewport } from './components/CurtaViewport';
import { LearningSheet } from './components/LearningSheet';
import { ModeHeader } from './components/ModeHeader';
import { useLanguage } from './i18n';
import { CHALLENGES, HISTORY_TIMELINE, MECHANISM_LESSONS } from './data/lessons';
import { CurtaAudio } from './engine/curtaAudio';
import {
  MAX_CARRIAGE,
  createInitialCurtaState,
  stepCrank,
  valueToSliders,
} from './engine/curtaMath';
import type {
  AppMode,
  CameraPreset,
  ClearEvent,
  ClearTarget,
  CrankEvent,
  CurtaState,
  HighlightPart,
  LearnTab,
  LessonItem,
  ViewStyle,
} from './types/curta';

// ---- Safety interlocks (real-device behaviour) ----
// While the crank is turning, the clearing lever is sweeping, the
// carriage is lifted between steps, or a demo is running, the other
// controls are locked: on the real machine the subtract lift,
// carriage, setting sliders and reversing lever cannot be moved
// mid-turn, the crank cannot start while the carriage is lifted,
// and the clearing lever only sweeps with the carriage raised on a
// stop. Crank and clear requests queue in press order (the rig
// already serialises their plans); everything else is simply
// disabled until the mechanism settles. No modal, no shake.
const CRANK_MS = 520;
const CARRIAGE_MS = 480; // carriage lift/rotate/seat damping settle
const MAX_CRANK_IN_FLIGHT = 6; // rapid presses queue, but bounded
const slowFactor = (key: string) =>
  Number(new URLSearchParams(window.location.search).get(key)) || 1;
const CRANK_SLOW = slowFactor('crankSlow');
const CLEAR_SLOW = slowFactor('clearSlow');
/** Rig sweep duration for a clear target (arc is fixed per target:
 * result sector 230deg, counter sector 130deg, both a full turn). */
const clearDurationMs = (target: ClearTarget) =>
  Math.max(380, ((target === 'both' ? 360 : target === 'result' ? 230 : 130) / 360) * 800) *
  CLEAR_SLOW;

interface MechanismOp {
  kind: 'crank' | 'clear';
  endsAt: number;
}

export default function App() {
  const { t } = useLanguage();
  const [mode, setMode] = useState<AppMode>('calc');
  const [curta, setCurta] = useState<CurtaState>(() => createInitialCurtaState());

  const [viewStyle, setViewStyle] = useState<ViewStyle>('solid');
  const [cutaway, setCutaway] = useState(0);
  const [exploded, setExploded] = useState(0);
  const [highlight, setHighlight] = useState<HighlightPart>('none');

  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('hero');
  const [cameraSeq, setCameraSeq] = useState(0);

  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [muted, setMuted] = useState(false);
  const [isDemoRunning, setIsDemoRunning] = useState(false);
  // Interlock state: queued crank/clear operations (press order),
  // carriage seating deadline, and direct clear-lever drag.
  const [mechanismOps, setMechanismOps] = useState<MechanismOp[]>([]);
  const [carriageUntil, setCarriageUntil] = useState(0);
  const [clearDragging, setClearDragging] = useState(false);
  const [sliderDragging, setSliderDragging] = useState(false);
  const [markerDragging, setMarkerDragging] = useState(false);

  // Learning sub-tab and selections are kept here, not in LearningSheet,
  // so returning from free calculation restores the last open tab
  // (the sheet unmounts while calc mode is shown).
  const [learnTab, setLearnTab] = useState<LearnTab>('mechanism');
  const [learnHistoryIdx, setLearnHistoryIdx] = useState(0);
  const [learnLessonIdx, setLearnLessonIdx] = useState(0);
  const [activeChallengeId, setActiveChallengeId] = useState(CHALLENGES[0].id);
  const [solvedChallenges, setSolvedChallenges] = useState<string[]>([]);

  const [crankEvent, setCrankEvent] = useState<CrankEvent | null>(null);
  const [clearEvent, setClearEvent] = useState<ClearEvent | null>(null);

  const audioRef = useRef<CurtaAudio | null>(null);
  const seqRef = useRef(1);
  const demoTimersRef = useRef<number[]>([]);
  const opsRef = useRef<MechanismOp[]>([]);
  const carriageUntilRef = useRef(0);
  const clearDraggingRef = useRef(false);
  const sliderDraggingRef = useRef(false);
  const markerDraggingRef = useRef(false);
  /** Last detent value reported during a setting-lever drag, so
   * the release/cancel handlers only click when it changes. */
  const sliderDragValueRef = useRef(0);
  const demoRunningRef = useRef(false);
  const interlockTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const audio = new CurtaAudio();
    audioRef.current = audio;
    return () => {
      demoTimersRef.current.forEach((id) => window.clearTimeout(id));
      if (interlockTimerRef.current !== null) {
        window.clearTimeout(interlockTimerRef.current);
      }
      audio.dispose();
      audioRef.current = null;
    };
  }, []);

  // Track challenge completion automatically whenever resultValue updates
  useEffect(() => {
    if (curta.resultValue === 0) return;
    const matched = CHALLENGES.find(
      (c) => c.id === activeChallengeId && c.targetResult === curta.resultValue,
    );
    if (matched && !solvedChallenges.includes(matched.id)) {
      setSolvedChallenges((prev) => [...prev, matched.id]);
      audioRef.current?.playChallengeSuccess();
    }
  }, [curta.resultValue, activeChallengeId, solvedChallenges]);

  const setDemoRunning = useCallback((running: boolean) => {
    demoRunningRef.current = running;
    setIsDemoRunning(running);
  }, []);

  const clearPendingDemos = useCallback(() => {
    demoTimersRef.current.forEach((id) => window.clearTimeout(id));
    demoTimersRef.current = [];
    setDemoRunning(false);
  }, [setDemoRunning]);

  // The rig owns settlement; wall-clock deadlines must not unlock controls.
  const refreshInterlock = useCallback(() => {
    if (interlockTimerRef.current !== null) {
      window.clearTimeout(interlockTimerRef.current);
      interlockTimerRef.current = null;
    }
  }, []);

  const registerOp = useCallback(
    (kind: MechanismOp['kind'], durationMs: number) => {
      const now = Date.now();
      const live = opsRef.current;
      const start = Math.max(now, live[live.length - 1]?.endsAt ?? now);
      opsRef.current = [...live, { kind, endsAt: start + durationMs }];
      setMechanismOps(opsRef.current);
      refreshInterlock();
    },
    [refreshInterlock],
  );

  const markCarriageMoving = useCallback(() => {
    carriageUntilRef.current = Math.max(
      carriageUntilRef.current,
      Date.now() + CARRIAGE_MS,
    );
    setCarriageUntil(carriageUntilRef.current);
    refreshInterlock();
  }, [refreshInterlock]);

  // Fresh interlock checks for handlers (refs, never stale closures).
  const lockState = useCallback(() => {
    const live = opsRef.current;
    const carriageMoving = carriageUntilRef.current !== 0;
    const crankInFlight = live.filter((op) => op.kind === 'crank').length;
    const hasClear = live.some((op) => op.kind === 'clear');
    const demo = demoRunningRef.current;
    const dragging =
      clearDraggingRef.current ||
      sliderDraggingRef.current ||
      markerDraggingRef.current;
    return {
      /** Sliders / subtract / reverse: locked by anything moving. */
      controls: demo || dragging || carriageMoving || live.length > 0,
      /** Crank queues behind crank/clear; blocked only by carriage
       * lift, clear drag, demo, or a full queue. */
      crank:
        demo || dragging || carriageMoving || crankInFlight >= MAX_CRANK_IN_FLIGHT,
      /** Clear queues behind a crank turn; blocked by carriage lift,
       * clear drag, demo, or another clear already in flight. */
      clear: demo || dragging || carriageMoving || hasClear,
      /** Carriage may keep stepping while lifted, but not during a
       * crank turn, clear sweep/drag, or demo. */
      carriage: demo || dragging || live.length > 0,
      /** Direct lever grab: only from a fully settled mechanism. */
      clearDrag: demo || carriageMoving || live.length > 0,
      crankInFlight,
    };
  }, []);

  const triggerCamera = useCallback((preset: CameraPreset) => {
    setCameraPreset(preset);
    setCameraSeq((s) => s + 1);
  }, []);

  const handleToggleMute = useCallback(() => {
    const next = audioRef.current?.toggleMute() ?? !muted;
    setMuted(next);
  }, [muted]);

  const handleSelectViewStyle = useCallback((style: ViewStyle) => {
    setViewStyle(style);
    if (style === 'solid') {
      setCutaway(0);
      setExploded(0);
    } else if (style === 'xray') {
      setCutaway(0.88);
      setExploded(0);
    } else {
      setCutaway(0.75);
      setExploded(0.85);
    }
  }, []);

  // Internal operations (demo sequencer bypasses the user
  // interlock; user handlers below check lockState first).
  const changeSliderInternal = useCallback((index: number, value: number) => {
    const clamped = Math.max(0, Math.min(9, Math.round(value)));
    audioRef.current?.playSliderClick(clamped);
    setCurta((prev) => {
      const nextSliders = [...prev.sliders];
      nextSliders[index] = clamped;
      return { ...prev, sliders: nextSliders };
    });
  }, []);

  const handleChangeSlider = useCallback(
    (index: number, value: number) => {
      if (lockState().controls) return;
      changeSliderInternal(index, value);
    },
    [changeSliderInternal, lockState],
  );

  const handleClearSliders = useCallback(() => {
    if (lockState().controls) return;
    audioRef.current?.playSliderReset();
    setCurta((prev) => ({
      ...prev,
      sliders: [0, 0, 0, 0, 0, 0, 0, 0],
    }));
  }, [lockState]);

  const turnCrankInternal = useCallback(() => {
    const durationMs = CRANK_MS;
    // Mirror the rig's queued-turn speedup so the interlock lifts
    // when the last queued turn actually settles.
    const backlog = lockState().crankInFlight;
    registerOp(
      'crank',
      Math.max(200, durationMs * CRANK_SLOW * (backlog >= 2 ? 0.65 : 1)),
    );
    setCurta((prev) => {
      const { next, carryDigits } = stepCrank(prev);
      audioRef.current?.playCrankTurn(prev.isSubtractMode, carryDigits.length, durationMs);
      seqRef.current += 1;
      setCrankEvent({
        seq: seqRef.current,
        isSubtract: prev.isSubtractMode,
        carryDigits,
        durationMs,
      });
      return next;
    });
  }, [lockState, registerOp]);

  const handleTurnCrank = useCallback(() => {
    if (lockState().crank) return;
    turnCrankInternal();
  }, [lockState, turnCrankInternal]);

  const handleToggleSubtract = useCallback(() => {
    if (lockState().controls) return;
    setCurta((prev) => {
      const nextSub = !prev.isSubtractMode;
      audioRef.current?.playCrankLift(nextSub);
      return { ...prev, isSubtractMode: nextSub };
    });
  }, [lockState]);

  const handleToggleReverse = useCallback(() => {
    if (lockState().controls) return;
    setCurta((prev) => {
      audioRef.current?.playCarriageShift();
      return { ...prev, counterReversed: !prev.counterReversed };
    });
  }, [lockState]);

  const handleShiftCarriage = useCallback(
    (delta: number) => {
      if (lockState().carriage) return;
      setCurta((prev) => {
        const nextPos = Math.max(1, Math.min(MAX_CARRIAGE, prev.carriagePos + delta));
        if (nextPos === prev.carriagePos) return prev;
        audioRef.current?.playCarriageShift();
        markCarriageMoving();
        return { ...prev, carriagePos: nextPos };
      });
    },
    [lockState, markCarriageMoving],
  );

  const clearInternal = useCallback(
    (target: ClearTarget) => {
      audioRef.current?.playClearSweep();
      registerOp('clear', clearDurationMs(target));
      seqRef.current += 1;
      setClearEvent({ seq: seqRef.current, target });
      setCurta((prev) => ({
        ...prev,
        resultValue: target === 'result' || target === 'both' ? 0 : prev.resultValue,
        counterValue: target === 'counter' || target === 'both' ? 0 : prev.counterValue,
        history:
          target === 'both'
            ? [
                {
                  id: Date.now(),
                  type: 'clear' as const,
                  operand: 0,
                  multiplier: 1,
                  resultAfter: 0,
                  hadCarry: false,
                },
                ...prev.history,
              ].slice(0, 12)
            : prev.history,
      }));
    },
    [registerOp],
  );

  const handleClear = useCallback(
    (target: ClearTarget) => {
      if (lockState().clear) return;
      clearInternal(target);
    },
    [clearInternal, lockState],
  );

  const handleClearDragStart = useCallback(() => {
    clearDraggingRef.current = true;
    setClearDragging(true);
  }, []);

  const handleClearDragCancel = useCallback(() => {
    clearDraggingRef.current = false;
    setClearDragging(false);
  }, []);

  const handleMechanismSettled = useCallback(() => {
    opsRef.current = [];
    setMechanismOps([]);
    carriageUntilRef.current = 0;
    setCarriageUntil(0);
  }, []);

  // Lever dragged by hand: rig already swept it and reports the
  // registers' remaining values (full turn = both zero). The
  // release snap to the next stop is a clear operation, so other
  // controls stay locked until the carriage drops back down.
  const handleClearDragEnd = useCallback(
    (
      values: { resultValue: number; counterValue: number },
      snapDurationMs: number,
    ) => {
      clearDraggingRef.current = false;
      setClearDragging(false);
      audioRef.current?.playClearSweep();
      registerOp('clear', snapDurationMs);
      setCurta((prev) => ({
        ...prev,
        resultValue: values.resultValue,
        counterValue: values.counterValue,
        history:
          values.resultValue === 0 && values.counterValue === 0 &&
          (prev.resultValue !== 0 || prev.counterValue !== 0)
            ? [
                {
                  id: Date.now(),
                  type: 'clear' as const,
                  operand: 0,
                  multiplier: 1,
                  resultAfter: 0,
                  hadCarry: false,
                },
                ...prev.history,
              ].slice(0, 12)
            : prev.history,
      }));
    },
    [registerOp],
  );

  // Direct 3D part tap handlers (same interlock as the dock)
  const handleTapCarriage = useCallback(() => {
    if (lockState().carriage) return;
    setCurta((prev) => {
      const nextPos = prev.carriagePos >= MAX_CARRIAGE ? 1 : prev.carriagePos + 1;
      audioRef.current?.playCarriageShift();
      markCarriageMoving();
      return { ...prev, carriagePos: nextPos };
    });
  }, [lockState, markCarriageMoving]);

  const handleTapSlider = useCallback(
    (index: number) => {
      if (lockState().controls) return;
      setCurta((prev) => {
        const nextVal = ((prev.sliders[index] ?? 0) + 1) % 10;
        audioRef.current?.playSliderClick(nextVal);
        const nextSliders = [...prev.sliders];
        nextSliders[index] = nextVal;
        return { ...prev, sliders: nextSliders };
      });
    },
    [lockState],
  );

  // Direct setting-lever drag (3D): the viewport/rig own the
  // fractional position; App state tracks the rounded detent so
  // the dock display stays in sync while dragging. While held,
  // sliderDragging locks every other control (see lockState).
  const handleSliderDragStart = useCallback((_index: number, value: number) => {
    sliderDraggingRef.current = true;
    setSliderDragging(true);
    sliderDragValueRef.current = value;
  }, []);

  const handleSliderDrag = useCallback(
    (index: number, value: number) => {
      sliderDragValueRef.current = value;
      changeSliderInternal(index, value);
    },
    [changeSliderInternal],
  );

  const handleSliderDragEnd = useCallback(
    (index: number, value: number) => {
      sliderDraggingRef.current = false;
      setSliderDragging(false);
      if (value !== sliderDragValueRef.current) {
        sliderDragValueRef.current = value;
        changeSliderInternal(index, value);
      }
    },
    [changeSliderInternal],
  );

  const handleSliderDragCancel = useCallback(
    (index: number, value: number) => {
      sliderDraggingRef.current = false;
      setSliderDragging(false);
      if (value !== sliderDragValueRef.current) {
        sliderDragValueRef.current = value;
        changeSliderInternal(index, value);
      }
    },
    [changeSliderInternal],
  );

  // Decimal-marker drag: markers are not part of the mechanism,
  // so grabbing one is allowed while it runs (even during a demo);
  // while held, markerDragging locks the other controls so a
  // second finger cannot start a crank/clear/slider operation.
  const handleMarkerDragStart = useCallback(() => {
    markerDraggingRef.current = true;
    setMarkerDragging(true);
  }, []);

  const handleMarkerDragEnd = useCallback(() => {
    markerDraggingRef.current = false;
    setMarkerDragging(false);
  }, []);

  const handleModeChange = useCallback(
    (nextMode: AppMode) => {
      clearPendingDemos();
      setMode(nextMode);
      setDockCollapsed(false);
      if (nextMode === 'calc') {
        setHighlight('none');
      } else {
        // Focus the scene for the restored sub-tab/selection, matching
        // what picking that tab in LearningSheet would do.
        const historyHighlight: HighlightPart =
          learnHistoryIdx === 1 ? 'drum' : learnHistoryIdx === 3 ? 'carriage' : 'none';
        const focus =
          learnTab === 'history'
            ? { ...HISTORY_TIMELINE[learnHistoryIdx], highlight: historyHighlight }
            : learnTab === 'mechanism'
              ? MECHANISM_LESSONS[learnLessonIdx]
              : {
                  cameraPreset: 'hero' as CameraPreset,
                  cutaway: 0.25,
                  exploded: 0,
                  highlight: 'none' as HighlightPart,
                };
        setCutaway(focus.cutaway);
        setExploded(focus.exploded);
        setHighlight(focus.highlight);
        setViewStyle(
          focus.exploded > 0.3 ? 'exploded' : focus.cutaway > 0.2 ? 'xray' : 'solid',
        );
        triggerCamera(focus.cameraPreset);
      }
    },
    [clearPendingDemos, triggerCamera, learnTab, learnHistoryIdx, learnLessonIdx],
  );

  const handleFocusScene = useCallback(
    (params: {
      cameraPreset: CameraPreset;
      cutaway: number;
      exploded: number;
      highlight: HighlightPart;
    }) => {
      setCutaway(params.cutaway);
      setExploded(params.exploded);
      setHighlight(params.highlight);
      setViewStyle(params.exploded > 0.3 ? 'exploded' : params.cutaway > 0.2 ? 'xray' : 'solid');
      triggerCamera(params.cameraPreset);
    },
    [triggerCamera],
  );

  // Interactive choreographed 3D demonstrations in Learning Mode
  const handleRunDemo = useCallback(
    (demoKind: LessonItem['demoKind']) => {
      if (lockState().controls) return;
      clearPendingDemos();
      setDemoRunning(true);

      const schedule = (ms: number, fn: () => void) => {
        const id = window.setTimeout(fn, ms);
        demoTimersRef.current.push(id);
      };

      if (demoKind === 'add-step') {
        handleFocusScene({ cameraPreset: 'drum', cutaway: 0.95, exploded: 0.15, highlight: 'drum' });
        clearInternal('both');
        schedule(350, () => {
          audioRef.current?.playSliderClick(3);
          setCurta((p) => ({
            ...p,
            carriagePos: 1,
            isSubtractMode: false,
            counterReversed: false,
            sliders: valueToSliders(123),
          }));
        });
        schedule(950, () => turnCrankInternal());
        schedule(1700, () => turnCrankInternal());
        schedule(2400, () => setDemoRunning(false));
      } else if (demoKind === 'sub-complement') {
        handleFocusScene({
          cameraPreset: 'crank',
          cutaway: 0.78,
          exploded: 0.22,
          highlight: 'crank',
        });
        setCurta({
          ...createInitialCurtaState(),
          resultValue: 500,
          counterValue: 1,
          sliders: valueToSliders(123),
        });
        schedule(450, () => {
          audioRef.current?.playCrankLift(true);
          setCurta((p) => ({ ...p, isSubtractMode: true }));
        });
        schedule(1150, () => turnCrankInternal());
        schedule(1900, () => {
          audioRef.current?.playCrankLift(false);
          setCurta((p) => ({ ...p, isSubtractMode: false }));
          setDemoRunning(false);
        });
      } else if (demoKind === 'mul-shift') {
        // 125 x 24 = 3000 (2 turns at x10, 4 turns at x1)
        handleFocusScene({
          cameraPreset: 'carriage',
          cutaway: 0.65,
          exploded: 0.08,
          highlight: 'carriage',
        });
        setCurta({
          ...createInitialCurtaState(),
          sliders: valueToSliders(125),
          carriagePos: 2,
        });
        schedule(450, () => turnCrankInternal());
        schedule(1150, () => turnCrankInternal());
        schedule(1900, () => {
          audioRef.current?.playCarriageShift();
          setCurta((p) => ({ ...p, carriagePos: 1 }));
        });
        schedule(2450, () => turnCrankInternal());
        schedule(3120, () => turnCrankInternal());
        schedule(3790, () => turnCrankInternal());
        schedule(4460, () => turnCrankInternal());
        schedule(5200, () => setDemoRunning(false));
      } else if (demoKind === 'reverse-div') {
        // Subtractive division 42 / 7: reversing lever down, crank
        // lifted; each subtract turn counts the quotient up.
        handleFocusScene({
          cameraPreset: 'registers',
          cutaway: 0.58,
          exploded: 0.2,
          highlight: 'registers',
        });
        setCurta({
          ...createInitialCurtaState(),
          resultValue: 42,
          sliders: valueToSliders(7),
        });
        schedule(450, () => {
          audioRef.current?.playCarriageShift();
          audioRef.current?.playCrankLift(true);
          setCurta((p) => ({ ...p, counterReversed: true, isSubtractMode: true }));
        });
        // Six subtract turns: 42 -> 0, counter 0 -> 6 (the quotient),
        // matching the lesson text.
        for (let i = 0; i < 6; i++) {
          schedule(1150 + i * 750, () => turnCrankInternal());
        }
        schedule(1150 + 6 * 750, () => {
          audioRef.current?.playCrankLift(false);
          setCurta((p) => ({
            ...p,
            isSubtractMode: false,
            counterReversed: false,
          }));
          setDemoRunning(false);
        });
      } else if (demoKind === 'carry-clear') {
        // 999 + 1 = 1000 ripple carry, then clearing lever sweep
        handleFocusScene({
          cameraPreset: 'registers',
          cutaway: 0.58,
          exploded: 0.42,
          highlight: 'registers',
        });
        setCurta({
          ...createInitialCurtaState(),
          resultValue: 999,
          counterValue: 1,
          sliders: valueToSliders(1),
        });
        schedule(500, () => turnCrankInternal());
        schedule(1650, () => clearInternal('both'));
        schedule(2300, () => setDemoRunning(false));
      }
    },
    [clearInternal, clearPendingDemos, handleFocusScene, lockState, setDemoRunning, turnCrankInternal],
  );

  // Keyboard shortcuts for desktop users (Space / Enter turns crank, H hides dock)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === 'Space') {
        e.preventDefault();
        handleTurnCrank();
      } else if (e.key.toLowerCase() === 'h') {
        setDockCollapsed((c) => !c);
      } else if (e.key.toLowerCase() === 'm') {
        handleToggleMute();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleTurnCrank, handleToggleMute]);

  // Derived interlock for rendering (handlers re-check via refs).
  const liveOps = mechanismOps;
  const crankInFlight = liveOps.filter((op) => op.kind === 'crank').length;
  const carriageMoving = carriageUntil !== 0;
  const controlsLocked =
    isDemoRunning ||
    clearDragging ||
    sliderDragging ||
    markerDragging ||
    carriageMoving ||
    liveOps.length > 0;
  const crankLocked =
    isDemoRunning ||
    clearDragging ||
    sliderDragging ||
    markerDragging ||
    carriageMoving ||
    crankInFlight >= MAX_CRANK_IN_FLIGHT;
  const clearLocked =
    isDemoRunning ||
    clearDragging ||
    sliderDragging ||
    markerDragging ||
    carriageMoving ||
    liveOps.some((op) => op.kind === 'clear');
  const carriageLocked =
    isDemoRunning ||
    clearDragging ||
    sliderDragging ||
    markerDragging ||
    liveOps.length > 0;
  const clearDragLocked = isDemoRunning || carriageMoving || liveOps.length > 0;

  return (
    <main className="relative h-[100dvh] w-full overflow-hidden bg-[#16171a] text-[#edeae3]">
      {/* Full-viewport 3D Curta Type I scene */}
      <CurtaViewport
        state={curta}
        cutaway={cutaway}
        exploded={exploded}
        highlight={highlight}
        cameraPreset={cameraPreset}
        cameraRequestSeq={cameraSeq}
        crankEvent={crankEvent}
        clearEvent={clearEvent}
        onTapCrank={handleTurnCrank}
        onTapCarriage={handleTapCarriage}
        onTapClear={() => handleClear('both')}
        onTapReverse={handleToggleReverse}
        clearDragLocked={clearDragLocked}
        onClearDragStart={handleClearDragStart}
        onClearDragCancel={handleClearDragCancel}
        onClearDragEnd={handleClearDragEnd}
        onMechanismSettled={handleMechanismSettled}
        onTapSlider={handleTapSlider}
        sliderDragLocked={controlsLocked}
        onSliderDragStart={handleSliderDragStart}
        onSliderDrag={handleSliderDrag}
        onSliderDragEnd={handleSliderDragEnd}
        onSliderDragCancel={handleSliderDragCancel}
        onMarkerDragStart={handleMarkerDragStart}
        onMarkerDragEnd={handleMarkerDragEnd}
        onMarkerDragCancel={handleMarkerDragEnd}
      />

      {/* Top compact mode bar & authentic dual register window */}
      <ModeHeader
        mode={mode}
        onModeChange={handleModeChange}
        resultValue={curta.resultValue}
        counterValue={curta.counterValue}
        carriagePos={curta.carriagePos}
        isSubtractMode={curta.isSubtractMode}
        counterReversed={curta.counterReversed}
        muted={muted}
        onToggleMute={handleToggleMute}
        showRegisters={true}
      />

      {/* Subtle hint for direct 3D interaction when dock is collapsed */}
      {dockCollapsed && (
        <div className="pointer-events-none fixed inset-x-0 bottom-14 z-10 flex justify-center">
          <span className="text-[11px] text-[#a8a298]/80">
            {t('app.hint')}
          </span>
        </div>
      )}

      {/* 3D model credit (used with the creator's permission) */}
      <div className="fixed left-3 top-[calc(9.5rem+env(safe-area-inset-top))] z-10 sm:top-28 text-[10px] leading-relaxed text-[#a8a298]/70">
        {t('app.modelCreditPrefix')}{' '}
        <a
          href="https://grabcad.com/library/curta-type-i-1"
          target="_blank"
          rel="noreferrer"
          className="underline decoration-white/20 underline-offset-2 transition-colors hover:text-[#d4a24c]"
        >
          Darren Lee（GrabCAD）
        </a>
      </div>

      {/* Mode-specific collapsible bottom sheet */}
      {mode === 'calc' ? (
        <CalculatorDock
          sliders={curta.sliders}
          carriagePos={curta.carriagePos}
          isSubtractMode={curta.isSubtractMode}
          counterReversed={curta.counterReversed}
          isTurning={crankInFlight > 0}
          controlsLocked={controlsLocked}
          crankLocked={crankLocked}
          clearLocked={clearLocked}
          carriageLocked={carriageLocked}
          crankQueueCount={crankInFlight}
          viewStyle={viewStyle}
          cutaway={cutaway}
          exploded={exploded}
          collapsed={dockCollapsed}
          onToggleCollapse={() => setDockCollapsed((c) => !c)}
          onChangeSlider={handleChangeSlider}
          onClearSliders={handleClearSliders}
          onTurnCrank={handleTurnCrank}
          onToggleSubtract={handleToggleSubtract}
          onToggleReverse={handleToggleReverse}
          onShiftCarriage={handleShiftCarriage}
          onClear={handleClear}
          onSelectViewStyle={handleSelectViewStyle}
          onChangeCutaway={setCutaway}
          onChangeExploded={setExploded}
          onResetCamera={() => triggerCamera('hero')}
        />
      ) : (
        <LearningSheet
          tab={learnTab}
          onTabChange={setLearnTab}
          historyIdx={learnHistoryIdx}
          onHistoryIdxChange={setLearnHistoryIdx}
          lessonIdx={learnLessonIdx}
          onLessonIdxChange={setLearnLessonIdx}
          resultValue={curta.resultValue}
          isDemoRunning={isDemoRunning}
          collapsed={dockCollapsed}
          onToggleCollapse={() => setDockCollapsed((c) => !c)}
          onFocusScene={handleFocusScene}
          onRunDemo={handleRunDemo}
          onSelectChallenge={setActiveChallengeId}
          activeChallengeId={activeChallengeId}
          solvedChallenges={solvedChallenges}
          onSwitchToCalc={() => handleModeChange('calc')}
          onTurnCrank={handleTurnCrank}
          onToggleSubtract={handleToggleSubtract}
          isSubtractMode={curta.isSubtractMode}
          controlsLocked={controlsLocked}
          crankLocked={crankLocked}
        />
      )}
    </main>
  );
}
