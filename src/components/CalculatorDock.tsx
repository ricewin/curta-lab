import { useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ArrowUpDown,
  RotateCw,
  Trash2,
  Camera,
} from 'lucide-react';
import { MAX_CARRIAGE, SLIDER_COUNT, slidersToValue } from '../engine/curtaMath';
import type { ClearTarget, ViewStyle } from '../types/curta';
import { useLanguage } from '../i18n';

interface CalculatorDockProps {
  sliders: number[];
  carriagePos: number;
  isSubtractMode: boolean;
  counterReversed: boolean;
  isTurning: boolean;
  /** Safety interlock: mechanism moving, controls locked. */
  controlsLocked: boolean;
  crankLocked: boolean;
  clearLocked: boolean;
  carriageLocked: boolean;
  crankQueueCount: number;
  viewStyle: ViewStyle;
  cutaway: number;
  exploded: number;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onChangeSlider: (index: number, value: number) => void;
  onClearSliders: () => void;
  onTurnCrank: () => void;
  onToggleSubtract: () => void;
  onToggleReverse: () => void;
  onShiftCarriage: (delta: number) => void;
  onClear: (target: ClearTarget) => void;
  onSelectViewStyle: (style: ViewStyle) => void;
  onChangeCutaway: (v: number) => void;
  onChangeExploded: (v: number) => void;
  onResetCamera: () => void;
}

export function CalculatorDock({
  sliders,
  carriagePos,
  isSubtractMode,
  counterReversed,
  isTurning,
  controlsLocked,
  crankLocked,
  clearLocked,
  carriageLocked,
  crankQueueCount,
  viewStyle,
  cutaway,
  exploded,
  collapsed,
  onToggleCollapse,
  onChangeSlider,
  onClearSliders,
  onTurnCrank,
  onToggleSubtract,
  onToggleReverse,
  onShiftCarriage,
  onClear,
  onSelectViewStyle,
  onChangeCutaway,
  onChangeExploded,
  onResetCamera,
}: CalculatorDockProps) {
  const { t, formatNumber } = useLanguage();
  const [clearMenuOpen, setClearMenuOpen] = useState(false);
  // If a clear becomes locked while the menu is open (e.g. lever
  // grabbed in 3D), close it rather than offering a dead action.
  useEffect(() => {
    if (clearLocked) setClearMenuOpen(false);
  }, [clearLocked]);
  const lockTitle = t('dock.lockTitle');

  const inputValue = slidersToValue(sliders);
  const multiplier = 10 ** (carriagePos - 1);

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex flex-col items-center px-2 pb-safe sm:px-4">
      {/* Collapse / Expand tab handle attached directly above the dock */}
      <button
        type="button"
        onClick={onToggleCollapse}
        aria-expanded={!collapsed}
        className="pointer-events-auto mb-1 flex min-h-[34px] items-center gap-1.5 rounded-t-lg rounded-b-sm border border-b-0 border-white/10 bg-[#1c1e22]/95 px-4 py-1 text-[11px] font-medium text-[#c8c2b6] transition-colors hover:text-[#edeae3]"
      >
        {collapsed ? (
          <>
            <ChevronUp className="h-3.5 w-3.5 text-[#d4a24c]" />
            <span>{t('dock.showPanel')}</span>
          </>
        ) : (
          <>
            <ChevronDown className="h-3.5 w-3.5 text-[#d4a24c]" />
            <span>{t('dock.hidePanel')}</span>
          </>
        )}
      </button>

      {!collapsed && (
        <div className="pointer-events-auto relative w-full max-w-[600px] rounded-2xl border border-white/12 bg-[#1a1c20]/96 p-2.5 shadow-[0_14px_36px_rgba(0,0,0,0.62)] sm:p-3">
          {/* Clear submenu popup anchored inside dock */}
          {clearMenuOpen && (
            <div className="absolute right-3 bottom-[68px] z-30 flex flex-col gap-1 rounded-xl border border-white/15 bg-[#22252b] p-1.5 shadow-[0_12px_28px_rgba(0,0,0,0.65)]">
              <button
                type="button"
                disabled={clearLocked}
                onClick={() => {
                  onClear('result');
                  setClearMenuOpen(false);
                }}
                className="min-h-[40px] whitespace-nowrap rounded-lg px-3.5 text-left text-xs font-medium text-[#edeae3] hover:bg-white/10 disabled:opacity-40"
              >
                {t('dock.clearResult')}
              </button>
              <button
                type="button"
                disabled={clearLocked}
                onClick={() => {
                  onClear('counter');
                  setClearMenuOpen(false);
                }}
                className="min-h-[40px] whitespace-nowrap rounded-lg px-3.5 text-left text-xs font-medium text-[#edeae3] hover:bg-white/10 disabled:opacity-40"
              >
                {t('dock.clearCounter')}
              </button>
              <button
                type="button"
                disabled={clearLocked}
                onClick={() => {
                  onClear('both');
                  setClearMenuOpen(false);
                }}
                className="min-h-[40px] whitespace-nowrap rounded-lg px-3.5 text-left text-xs font-medium text-[#e07065] hover:bg-[#c24136]/20 disabled:opacity-40"
              >
                {t('dock.clearAll')}
              </button>
            </div>
          )}

          {/* Row 1: View Mode (外観 / 透視 / 分解) + compact slider + Camera reset */}
          <div className="mb-2.5 flex items-center justify-between gap-2 border-b border-white/8 pb-2.5">
            <div className="flex items-center gap-0.5 rounded-lg bg-[#101114] p-0.5 border border-white/5">
              {(
                [
                  { id: 'solid', label: t('dock.viewSolid') },
                  { id: 'xray', label: t('dock.viewXray') },
                  { id: 'exploded', label: t('dock.viewExploded') },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onSelectViewStyle(tab.id)}
                  className={`min-h-[32px] whitespace-nowrap shrink-0 rounded-md px-2.5 text-[11px] font-medium transition-colors ${
                    viewStyle === tab.id
                      ? 'bg-[#2e3138] text-[#edeae3]'
                      : 'text-[#9e988c] hover:text-[#edeae3]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {viewStyle === 'xray' && (
              <div className="flex flex-1 items-center gap-2 px-1">
                <span className="hidden text-[10px] text-[#a8a298] sm:inline whitespace-nowrap">
                  {t('dock.opacity')}
                </span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={cutaway}
                  onChange={(e) => onChangeCutaway(Number(e.target.value))}
                  aria-label={t('dock.shellOpacity')}
                  className="curta-range w-full"
                />
              </div>
            )}

            {viewStyle === 'exploded' && (
              <div className="flex flex-1 items-center gap-2 px-1">
                <span className="hidden text-[10px] text-[#a8a298] sm:inline whitespace-nowrap">
                  {t('dock.explodedAmount')}
                </span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={exploded}
                  onChange={(e) => onChangeExploded(Number(e.target.value))}
                  aria-label={t('dock.explodedAmountAria')}
                  className="curta-range w-full"
                />
              </div>
            )}

            <button
              type="button"
              onClick={onResetCamera}
              title={t('dock.resetView')}
              aria-label={t('dock.resetView')}
              className="flex h-8 shrink-0 items-center gap-1 rounded-lg border border-white/10 bg-[#22252b] px-2.5 text-[11px] text-[#c8c2b6] transition-colors hover:border-[#d4a24c]/50 hover:text-[#edeae3]"
            >
              <Camera className="h-3.5 w-3.5" />
              <span className="whitespace-nowrap">{t('dock.view')}</span>
            </button>
          </div>

          {/* Row 2: 8-digit Setting Sliders (セットレバー) */}
          <div className="mb-2.5">
            <div className="mb-1.5 flex items-center justify-between px-0.5 text-[11px]">
              <span className="text-[#a8a298]">
                {t('dock.settingInput')}
                <span className="ml-2 font-mono-tabular text-[#edeae3]">
                  {formatNumber(inputValue)}
                </span>
              </span>
              <button
                type="button"
                disabled={controlsLocked}
                title={controlsLocked ? lockTitle : undefined}
                onClick={onClearSliders}
                className="text-[11px] text-[#a8a298] hover:text-[#d4a24c] transition-colors whitespace-nowrap disabled:opacity-40 disabled:hover:text-[#a8a298]"
              >
                {t('dock.resetInput')}
              </button>
            </div>

            <div className={`grid grid-cols-8 gap-1 transition-opacity ${controlsLocked ? 'opacity-55' : ''}`}>
              {Array.from({ length: SLIDER_COUNT }).map((_, colIdx) => {
                // Visual left-to-right: digit 7 (10^7) -> digit 0 (ones)
                const sliderIdx = SLIDER_COUNT - 1 - colIdx;
                const val = sliders[sliderIdx] ?? 0;
                const isActivePlace = sliderIdx === carriagePos - 1;
                return (
                  <div
                    key={sliderIdx}
                    className={`flex flex-col items-center rounded-lg border py-0.5 transition-colors ${
                      isActivePlace
                        ? 'border-[#d4a24c]/45 bg-[#24231d]'
                        : 'border-white/8 bg-[#121316]'
                    }`}
                  >
                    <button
                      type="button"
                      disabled={controlsLocked}
                      onClick={() => onChangeSlider(sliderIdx, (val + 1) % 10)}
                      aria-label={t('dock.digitIncrease', { place: formatNumber(10 ** sliderIdx) })}
                      className="flex h-6 w-full items-center justify-center text-[#9e988c] active:text-[#d4a24c] hover:text-[#edeae3]"
                    >
                      <ChevronUp className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      disabled={controlsLocked}
                      onClick={() => onChangeSlider(sliderIdx, (val + 1) % 10)}
                      className="font-mono-tabular flex h-7 w-full items-center justify-center text-sm font-semibold text-[#edeae3]"
                      aria-label={t('dock.digitValue', { place: formatNumber(10 ** sliderIdx), value: val })}
                    >
                      {val}
                    </button>
                    <button
                      type="button"
                      disabled={controlsLocked}
                      onClick={() => onChangeSlider(sliderIdx, (val + 9) % 10)}
                      aria-label={t('dock.digitDecrease', { place: formatNumber(10 ** sliderIdx) })}
                      className="flex h-6 w-full items-center justify-center text-[#9e988c] active:text-[#d4a24c] hover:text-[#edeae3]"
                    >
                      <ChevronDown className="h-3 w-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Row 3: Primary Tactile Action Controls (thumb-zone >= 48px) */}
          <div className="grid grid-cols-[auto_auto_minmax(0,1fr)_auto_auto] items-center gap-1 min-[400px]:gap-1.5 sm:gap-2">
            {/* + / - Lift Lever Toggle */}
            <button
              type="button"
              disabled={controlsLocked}
              title={controlsLocked ? lockTitle : t('dock.subtractTitle')}
              onClick={onToggleSubtract}
              aria-pressed={isSubtractMode}
              className={`flex min-h-[48px] w-11 shrink-0 flex-col items-center justify-center rounded-xl border px-0.5 transition-all active:scale-[0.97] disabled:opacity-55 disabled:active:scale-100 ${
                isSubtractMode
                  ? 'border-[#d65b4f] bg-[#6e241e] text-[#fcebe9]'
                  : 'border-white/12 bg-[#23262d] text-[#edeae3] hover:border-[#d4a24c]/50'
              }`}
            >
              <span className="font-mono-tabular text-sm font-bold leading-none">
                {isSubtractMode ? '−' : '+'}
              </span>
              <span className="mt-0.5 whitespace-nowrap text-[10px] leading-none opacity-85">
                {isSubtractMode ? t('dock.subtractShort') : t('dock.addShort')}
              </span>
            </button>

            {/* Reversing Lever Toggle (up = normal, down = counter reversed) */}
            <button
              type="button"
              disabled={controlsLocked}
              onClick={onToggleReverse}
              aria-pressed={counterReversed}
              aria-label={t('dock.reverseLever')}
              title={controlsLocked ? lockTitle : t('dock.reverseTitle')}
              className={`flex min-h-[48px] shrink-0 flex-col items-center justify-center rounded-xl border px-2 transition-all active:scale-[0.97] disabled:opacity-55 disabled:active:scale-100 ${
                counterReversed
                  ? 'border-[#d4a24c] bg-[#3a2f16] text-[#f3dfae]'
                  : 'border-white/12 bg-[#23262d] text-[#edeae3] hover:border-[#d4a24c]/50'
              }`}
            >
              <ArrowUpDown className="h-3.5 w-3.5" />
              <span className="mt-0.5 whitespace-nowrap text-[10px] leading-none opacity-85">
                {counterReversed ? t('dock.reverseDown') : t('dock.reverseUp')}
              </span>
            </button>

            {/* Primary Crank Turn CTA */}
            <button
              type="button"
              disabled={crankLocked}
              title={crankLocked ? lockTitle : undefined}
              onClick={onTurnCrank}
              className={`flex min-h-[48px] min-w-0 items-center justify-center gap-1.5 rounded-xl px-1.5 text-xs font-bold min-[390px]:px-2 min-[390px]:text-[13px] min-[430px]:gap-2 min-[430px]:px-3 min-[430px]:text-sm sm:px-4 transition-all active:scale-[0.98] shadow-[0_4px_14px_rgba(0,0,0,0.4)] disabled:opacity-55 disabled:active:scale-100 ${
                isSubtractMode
                  ? 'bg-[#b9342a] text-[#fff6f4] hover:bg-[#c83c32]'
                  : 'bg-[#d4a24c] text-[#141518] hover:bg-[#dfae5a]'
              }`}
            >
              <RotateCw
                className={`hidden h-4 w-4 shrink-0 transition-transform duration-500 min-[390px]:block ${
                  isTurning ? 'rotate-[360deg]' : ''
                }`}
              />
              <span className="min-w-0 truncate whitespace-nowrap">
                {t('dock.turnCrank')}{crankQueueCount > 1 ? ` ×${crankQueueCount}` : ''}
              </span>
            </button>

            {/* Carriage Shift (<< / >>) */}
            <div className="flex shrink-0 items-center rounded-xl border border-white/12 bg-[#23262d] p-0.5">
              <button
                type="button"
                onClick={() => onShiftCarriage(1)}
                disabled={carriageLocked || carriagePos >= MAX_CARRIAGE}
                aria-label={t('dock.shiftUpAria')}
                title={t('dock.shiftUpTitle')}
                className="flex h-[42px] w-7 items-center justify-center rounded-lg text-[#edeae3] hover:bg-white/10 disabled:opacity-30 min-[400px]:w-8"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="font-mono-tabular hidden px-1 text-[10px] text-[#c8c2b6] sm:inline whitespace-nowrap">
                ×{multiplier >= 1000 ? `${multiplier / 1000}k` : multiplier}
              </span>
              <button
                type="button"
                onClick={() => onShiftCarriage(-1)}
                disabled={carriageLocked || carriagePos <= 1}
                aria-label={t('dock.shiftDownAria')}
                title={t('dock.shiftDownTitle')}
                className="flex h-[42px] w-7 items-center justify-center rounded-lg text-[#edeae3] hover:bg-white/10 disabled:opacity-30 min-[400px]:w-8"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            {/* Clear Ring Lever trigger */}
            <button
              type="button"
              disabled={clearLocked}
              onClick={() => setClearMenuOpen((o) => !o)}
              aria-expanded={clearMenuOpen}
              aria-label={t('dock.clearMenu')}
              title={clearLocked ? lockTitle : t('dock.clearLever')}
              className="flex min-h-[48px] w-10 shrink-0 flex-col min-[400px]:w-11 items-center justify-center rounded-xl border border-white/12 bg-[#23262d] text-[#c8c2b6] transition-colors hover:border-[#d4a24c]/50 hover:text-[#edeae3] active:scale-[0.97] disabled:opacity-55 disabled:active:scale-100"
            >
              <Trash2 className={`h-4 w-4 ${clearMenuOpen ? 'text-[#d4a24c]' : ''}`} />
              <span className="mt-0.5 text-[9px] leading-none">{t('dock.clear')}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
