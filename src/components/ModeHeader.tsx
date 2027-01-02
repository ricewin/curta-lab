import { Volume2, VolumeX } from 'lucide-react';
import { COUNTER_DIGITS, RESULT_DIGITS, formatRegister } from '../engine/curtaMath';
import type { AppMode } from '../types/curta';

interface ModeHeaderProps {
  mode: AppMode;
  onModeChange: (mode: AppMode) => void;
  resultValue: number;
  counterValue: number;
  carriagePos: number;
  isSubtractMode: boolean;
  counterReversed: boolean;
  muted: boolean;
  onToggleMute: () => void;
  showRegisters: boolean;
}

export function ModeHeader({
  mode,
  onModeChange,
  resultValue,
  counterValue,
  carriagePos,
  isSubtractMode,
  counterReversed,
  muted,
  onToggleMute,
  showRegisters,
}: ModeHeaderProps) {
  const resultStr = formatRegister(resultValue, RESULT_DIGITS);
  const counterStr = formatRegister(counterValue, COUNTER_DIGITS);
  const multiplier = 10 ** (carriagePos - 1);

  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-20 flex flex-col items-center px-3 pt-safe">
      {/* Top 1-row bar */}
      <header className="pointer-events-auto flex w-full max-w-[920px] items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#1a1c20]/95 px-3 py-1.5 shadow-[0_8px_24px_rgba(0,0,0,0.45)]">
        <span className="font-display whitespace-nowrap shrink-0 text-[15px] font-semibold tracking-wide text-[#edeae3] sm:text-base">
          クルタ計算機
        </span>

        {/* Interactive Mode Switcher */}
        <div
          role="tablist"
          aria-label="モード選択"
          className="flex items-center gap-0.5 rounded-lg bg-[#101114] p-0.5 border border-white/5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'calc'}
            onClick={() => onModeChange('calc')}
            className={`min-h-[36px] whitespace-nowrap shrink-0 rounded-md px-3.5 text-xs font-medium transition-colors sm:px-4 ${
              mode === 'calc'
                ? 'bg-[#d4a24c] text-[#141518]'
                : 'text-[#b6b0a4] hover:text-[#edeae3]'
            }`}
          >
            自由計算
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'learn'}
            onClick={() => onModeChange('learn')}
            className={`min-h-[36px] whitespace-nowrap shrink-0 rounded-md px-3.5 text-xs font-medium transition-colors sm:px-4 ${
              mode === 'learn'
                ? 'bg-[#d4a24c] text-[#141518]'
                : 'text-[#b6b0a4] hover:text-[#edeae3]'
            }`}
          >
            学習
          </button>
        </div>

        <button
          type="button"
          onClick={onToggleMute}
          aria-label={muted ? '操作音をオンにする' : '操作音をミュートにする'}
          title={muted ? '音オン' : '音オフ'}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[#22252b] text-[#edeae3] transition-colors hover:border-[#d4a24c]/50 hover:text-[#d4a24c] active:scale-95"
        >
          {muted ? <VolumeX className="h-4 w-4 text-[#8c877c]" /> : <Volume2 className="h-4 w-4" />}
        </button>
      </header>

      {/* Authentic Curta dual register strip (compact, unobstructed center) */}
      {showRegisters && (
        <div className="pointer-events-auto mt-2 flex max-w-full flex-wrap items-center justify-center gap-x-4 gap-y-1.5 rounded-lg border border-white/10 bg-[#18191d]/95 px-3 py-1.5 shadow-[0_6px_18px_rgba(0,0,0,0.4)]">
          {/* Result Register: white on black */}
          <div className="flex items-center gap-2">
            <span className="whitespace-nowrap text-[11px] font-medium text-[#b6b0a4]">結果</span>
            <div
              className="font-mono-tabular flex items-center rounded border border-white/15 bg-[#0c0d0f] px-2 py-0.5 text-sm font-semibold tracking-[0.12em] text-[#f3f0e8] sm:text-[15px]"
              aria-label={`計算結果 ${resultValue}`}
            >
              {resultStr}
            </div>
          </div>

          <span aria-hidden="true" className="hidden h-4 w-px bg-white/10 sm:inline-block" />

          {/* Revolution Counter: black on warm ivory */}
          <div className="flex items-center gap-2">
            <span className="whitespace-nowrap text-[11px] font-medium text-[#b6b0a4]">回転数</span>
            <div
              className="font-mono-tabular flex items-center rounded border border-[#b8b09e] bg-[#e6e0d2] px-2 py-0.5 text-sm font-semibold tracking-[0.12em] text-[#17181b] sm:text-[15px]"
              aria-label={`回転数 ${counterValue}`}
            >
              {counterStr}
            </div>
          </div>

          <span aria-hidden="true" className="hidden h-4 w-px bg-white/10 sm:inline-block" />

          {/* Quiet unboxed status text (carriage & crank lift state) */}
          <div className="flex items-center gap-2 text-xs text-[#b6b0a4] font-mono-tabular">
            <span>×{multiplier.toLocaleString('ja-JP')}</span>
            <span aria-hidden="true">·</span>
            <span className={isSubtractMode ? 'font-medium text-[#e07065]' : 'text-[#d4a24c]'}>
              {isSubtractMode ? '減算 (−)' : '加算 (+)'}
            </span>
            <span aria-hidden="true">·</span>
            <span className={counterReversed ? 'font-medium text-[#d4a24c]' : undefined}>
              反転{counterReversed ? '・下' : '・上'}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
