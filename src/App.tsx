import { useCallback, useEffect, useRef, useState } from 'react';
import { CalculatorDock } from './components/CalculatorDock';
import { CurtaViewport } from './components/CurtaViewport';
import { LearningSheet } from './components/LearningSheet';
import { ModeHeader } from './components/ModeHeader';
import { CHALLENGES } from './data/lessons';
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
  LessonItem,
  ViewStyle,
} from './types/curta';

export default function App() {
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
  const [isTurning, setIsTurning] = useState(false);
  const [isDemoRunning, setIsDemoRunning] = useState(false);

  const [activeChallengeId, setActiveChallengeId] = useState(CHALLENGES[0].id);
  const [solvedChallenges, setSolvedChallenges] = useState<string[]>([]);

  const [crankEvent, setCrankEvent] = useState<CrankEvent | null>(null);
  const [clearEvent, setClearEvent] = useState<ClearEvent | null>(null);

  const audioRef = useRef<CurtaAudio | null>(null);
  const seqRef = useRef(1);
  const demoTimersRef = useRef<number[]>([]);
  const turningTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const audio = new CurtaAudio();
    audioRef.current = audio;
    return () => {
      demoTimersRef.current.forEach((id) => window.clearTimeout(id));
      if (turningTimerRef.current !== null) window.clearTimeout(turningTimerRef.current);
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

  const clearPendingDemos = useCallback(() => {
    demoTimersRef.current.forEach((id) => window.clearTimeout(id));
    demoTimersRef.current = [];
    setIsDemoRunning(false);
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

  const handleChangeSlider = useCallback((index: number, value: number) => {
    const clamped = Math.max(0, Math.min(9, Math.round(value)));
    audioRef.current?.playSliderClick(clamped);
    setCurta((prev) => {
      const nextSliders = [...prev.sliders];
      nextSliders[index] = clamped;
      return { ...prev, sliders: nextSliders };
    });
  }, []);

  const handleClearSliders = useCallback(() => {
    audioRef.current?.playClearSweep();
    setCurta((prev) => ({
      ...prev,
      sliders: [0, 0, 0, 0, 0, 0, 0, 0],
    }));
  }, []);

  const handleTurnCrank = useCallback(() => {
    const durationMs = 520;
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
    setIsTurning(true);
    if (turningTimerRef.current !== null) window.clearTimeout(turningTimerRef.current);
    turningTimerRef.current = window.setTimeout(() => setIsTurning(false), durationMs);
  }, []);

  const handleToggleSubtract = useCallback(() => {
    setCurta((prev) => {
      const nextSub = !prev.isSubtractMode;
      audioRef.current?.playCrankLift(nextSub);
      return { ...prev, isSubtractMode: nextSub };
    });
  }, []);

  const handleToggleReverse = useCallback(() => {
    setCurta((prev) => {
      audioRef.current?.playCarriageShift();
      return { ...prev, counterReversed: !prev.counterReversed };
    });
  }, []);

  const handleShiftCarriage = useCallback((delta: number) => {
    setCurta((prev) => {
      const nextPos = Math.max(1, Math.min(MAX_CARRIAGE, prev.carriagePos + delta));
      if (nextPos === prev.carriagePos) return prev;
      audioRef.current?.playCarriageShift();
      return { ...prev, carriagePos: nextPos };
    });
  }, []);

  const handleClear = useCallback((target: ClearTarget) => {
    audioRef.current?.playClearSweep();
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
  }, []);

  // Lever dragged by hand: rig already swept it and reports the
  // registers' remaining values (full turn = both zero).
  const handleClearDragEnd = useCallback(
    (values: { resultValue: number; counterValue: number }) => {
      audioRef.current?.playClearSweep();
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
    [],
  );

  // Direct 3D part tap handlers
  const handleTapCarriage = useCallback(() => {
    setCurta((prev) => {
      const nextPos = prev.carriagePos >= MAX_CARRIAGE ? 1 : prev.carriagePos + 1;
      audioRef.current?.playCarriageShift();
      return { ...prev, carriagePos: nextPos };
    });
  }, []);

  const handleTapSlider = useCallback((index: number) => {
    setCurta((prev) => {
      const nextVal = ((prev.sliders[index] ?? 0) + 1) % 10;
      audioRef.current?.playSliderClick(nextVal);
      const nextSliders = [...prev.sliders];
      nextSliders[index] = nextVal;
      return { ...prev, sliders: nextSliders };
    });
  }, []);

  const handleModeChange = useCallback(
    (nextMode: AppMode) => {
      clearPendingDemos();
      setMode(nextMode);
      setDockCollapsed(false);
      if (nextMode === 'calc') {
        setHighlight('none');
      } else {
        setViewStyle('xray');
        setCutaway(0.88);
        setExploded(0.12);
        setHighlight('drum');
        triggerCamera('drum');
      }
    },
    [clearPendingDemos, triggerCamera],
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
      clearPendingDemos();
      setIsDemoRunning(true);

      const schedule = (ms: number, fn: () => void) => {
        const id = window.setTimeout(fn, ms);
        demoTimersRef.current.push(id);
      };

      if (demoKind === 'add-step') {
        handleFocusScene({ cameraPreset: 'drum', cutaway: 0.95, exploded: 0.15, highlight: 'drum' });
        handleClear('both');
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
        schedule(950, () => handleTurnCrank());
        schedule(1700, () => handleTurnCrank());
        schedule(2400, () => setIsDemoRunning(false));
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
        schedule(1150, () => handleTurnCrank());
        schedule(1900, () => {
          audioRef.current?.playCrankLift(false);
          setCurta((p) => ({ ...p, isSubtractMode: false }));
          setIsDemoRunning(false);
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
        schedule(450, () => handleTurnCrank());
        schedule(1150, () => handleTurnCrank());
        schedule(1900, () => {
          audioRef.current?.playCarriageShift();
          setCurta((p) => ({ ...p, carriagePos: 1 }));
        });
        schedule(2450, () => handleTurnCrank());
        schedule(3120, () => handleTurnCrank());
        schedule(3790, () => handleTurnCrank());
        schedule(4460, () => handleTurnCrank());
        schedule(5200, () => setIsDemoRunning(false));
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
          schedule(1150 + i * 750, () => handleTurnCrank());
        }
        schedule(1150 + 6 * 750, () => {
          audioRef.current?.playCrankLift(false);
          setCurta((p) => ({ ...p, isSubtractMode: false }));
          setIsDemoRunning(false);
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
        schedule(500, () => handleTurnCrank());
        schedule(1650, () => handleClear('both'));
        schedule(2300, () => setIsDemoRunning(false));
      }
    },
    [clearPendingDemos, handleClear, handleFocusScene, handleTurnCrank],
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
        onClearDragEnd={handleClearDragEnd}
        onTapSlider={handleTapSlider}
      />

      {/* Top compact mode bar & authentic dual register window */}
      <ModeHeader
        mode={mode}
        onModeChange={handleModeChange}
        resultValue={curta.resultValue}
        counterValue={curta.counterValue}
        carriagePos={curta.carriagePos}
        isSubtractMode={curta.isSubtractMode}
        muted={muted}
        onToggleMute={handleToggleMute}
        showRegisters={true}
      />

      {/* Subtle hint for direct 3D interaction when dock is collapsed */}
      {dockCollapsed && (
        <div className="pointer-events-none fixed inset-x-0 bottom-14 z-10 flex justify-center">
          <span className="text-[11px] text-[#a8a298]/80">
            ドラッグで回転 · ハンドルをタップで計算 · クリアレバーを回すと消去
          </span>
        </div>
      )}

      {/* 3D model credit (used with the creator's permission) */}
      <div className="fixed left-3 top-28 z-10 text-[10px] leading-relaxed text-[#a8a298]/70">
        3Dモデル:{' '}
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
          isTurning={isTurning}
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
        />
      )}
    </main>
  );
}
