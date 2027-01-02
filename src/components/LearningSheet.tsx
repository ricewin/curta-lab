import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Play,
  RotateCw,
  BookOpen,
  Cog,
  Compass,
} from 'lucide-react';
import { useMemo } from 'react';
import { getLearningContent } from '../data/lessons';
import { useLanguage } from '../i18n';
import type {
  CameraPreset,
  HighlightPart,
  LearnTab,
  LessonItem,
} from '../types/curta';

interface LearningSheetProps {
  /** Sub-tab and selections live in App so they survive mode switches
   *  (this sheet unmounts while free calculation is shown). */
  tab: LearnTab;
  onTabChange: (tab: LearnTab) => void;
  historyIdx: number;
  onHistoryIdxChange: (idx: number) => void;
  lessonIdx: number;
  onLessonIdxChange: (idx: number) => void;
  resultValue: number;
  isDemoRunning: boolean;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onFocusScene: (params: {
    cameraPreset: CameraPreset;
    cutaway: number;
    exploded: number;
    highlight: HighlightPart;
  }) => void;
  onRunDemo: (demoKind: LessonItem['demoKind']) => void;
  onSelectChallenge: (challengeId: string) => void;
  activeChallengeId: string;
  solvedChallenges: string[];
  onSwitchToCalc: () => void;
  onTurnCrank: () => void;
  onToggleSubtract: () => void;
  isSubtractMode: boolean;
  /** Safety interlock (mechanism moving / demo running). */
  controlsLocked: boolean;
  crankLocked: boolean;
}

export function LearningSheet({
  tab,
  onTabChange,
  historyIdx,
  onHistoryIdxChange,
  lessonIdx,
  onLessonIdxChange,
  resultValue,
  isDemoRunning,
  collapsed,
  onToggleCollapse,
  onFocusScene,
  onRunDemo,
  onSelectChallenge,
  activeChallengeId,
  solvedChallenges,
  onSwitchToCalc,
  onTurnCrank,
  onToggleSubtract,
  isSubtractMode,
  controlsLocked,
  crankLocked,
}: LearningSheetProps) {
  const { t, formatNumber, locale } = useLanguage();
  const { history: HISTORY_TIMELINE, lessons: MECHANISM_LESSONS, challenges: CHALLENGES } =
    useMemo(() => getLearningContent(locale), [locale]);
  const currentHistory = HISTORY_TIMELINE[historyIdx];
  const currentLesson = MECHANISM_LESSONS[lessonIdx];
  const currentChallenge =
    CHALLENGES.find((c) => c.id === activeChallengeId) ?? CHALLENGES[0];
  const isCurrentSolved = solvedChallenges.includes(currentChallenge.id);

  const handleHistoryPick = (idx: number) => {
    onHistoryIdxChange(idx);
    const item = HISTORY_TIMELINE[idx];
    onFocusScene({
      cameraPreset: item.cameraPreset,
      cutaway: item.cutaway,
      exploded: item.exploded,
      highlight: item.highlight,
    });
  };

  const handleLessonPick = (idx: number) => {
    onLessonIdxChange(idx);
    const item = MECHANISM_LESSONS[idx];
    onFocusScene({
      cameraPreset: item.cameraPreset,
      cutaway: item.cutaway,
      exploded: item.exploded,
      highlight: item.highlight,
    });
  };

  const handleTabChange = (nextTab: LearnTab) => {
    onTabChange(nextTab);
    if (nextTab === 'history') {
      const h = HISTORY_TIMELINE[historyIdx];
      onFocusScene({
        cameraPreset: h.cameraPreset,
        cutaway: h.cutaway,
        exploded: h.exploded,
        highlight: h.highlight,
      });
    } else if (nextTab === 'mechanism') {
      const l = MECHANISM_LESSONS[lessonIdx];
      onFocusScene({
        cameraPreset: l.cameraPreset,
        cutaway: l.cutaway,
        exploded: l.exploded,
        highlight: l.highlight,
      });
    } else {
      onFocusScene({
        cameraPreset: 'hero',
        cutaway: 0.25,
        exploded: 0,
        highlight: 'none',
      });
    }
  };

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex flex-col items-center px-2.5 pb-safe sm:px-4">
      {/* Collapse/Expand sheet handle */}
      <button
        type="button"
        onClick={onToggleCollapse}
        aria-expanded={!collapsed}
        className="pointer-events-auto mb-1 flex min-h-[34px] items-center gap-1.5 rounded-t-lg rounded-b-sm border border-b-0 border-white/10 bg-[#1c1e22]/95 px-4 py-1 text-[11px] font-medium text-[#c8c2b6] transition-colors hover:text-[#edeae3]"
      >
        {collapsed ? (
          <>
            <ChevronUp className="h-3.5 w-3.5 text-[#d4a24c]" />
            <span>{t('learning.showGuide')}</span>
          </>
        ) : (
          <>
            <ChevronDown className="h-3.5 w-3.5 text-[#d4a24c]" />
            <span>{t('learning.hideGuide')}</span>
          </>
        )}
      </button>

      {!collapsed && (
        <section
          aria-label={t('learning.sheetLabel')}
          className="pointer-events-auto flex max-h-[48vh] w-full max-w-[660px] flex-col rounded-2xl border border-white/12 bg-[#1a1c20]/96 shadow-[0_14px_38px_rgba(0,0,0,0.65)]"
        >
          {/* Sub-navigation Tabs */}
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/10 px-3 py-2">
            <div className="flex items-center gap-1 rounded-lg bg-[#101114] p-0.5 border border-white/5">
              <button
                type="button"
                onClick={() => handleTabChange('history')}
                className={`flex min-h-[34px] items-center gap-1.5 rounded-md px-2.5 text-xs sm:px-3 font-medium whitespace-nowrap transition-colors ${
                  tab === 'history'
                    ? 'bg-[#2f323a] text-[#edeae3]'
                    : 'text-[#9e988c] hover:text-[#edeae3]'
                }`}
              >
                <BookOpen className="h-3.5 w-3.5 text-[#d4a24c]" />
                <span>{t('learning.tabHistory')}</span>
              </button>
              <button
                type="button"
                onClick={() => handleTabChange('mechanism')}
                className={`flex min-h-[34px] items-center gap-1.5 rounded-md px-2.5 text-xs sm:px-3 font-medium whitespace-nowrap transition-colors ${
                  tab === 'mechanism'
                    ? 'bg-[#2f323a] text-[#edeae3]'
                    : 'text-[#9e988c] hover:text-[#edeae3]'
                }`}
              >
                <Cog className="h-3.5 w-3.5 text-[#d4a24c]" />
                <span>{t('learning.tabMechanism')}</span>
              </button>
              <button
                type="button"
                onClick={() => handleTabChange('challenge')}
                className={`flex min-h-[34px] items-center gap-1.5 rounded-md px-2.5 text-xs sm:px-3 font-medium whitespace-nowrap transition-colors ${
                  tab === 'challenge'
                    ? 'bg-[#2f323a] text-[#edeae3]'
                    : 'text-[#9e988c] hover:text-[#edeae3]'
                }`}
              >
                <Compass className="h-3.5 w-3.5 text-[#d4a24c]" />
                <span>{t('learning.tabChallenge')}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onSwitchToCalc}
              className="hidden text-[11px] font-medium text-[#d4a24c] hover:underline whitespace-nowrap sm:inline"
            >
              {t('learning.tryCalc')}
            </button>
          </div>

          {/* Scrollable Content Body */}
          <div className="curta-scroll overflow-y-auto p-3.5 sm:p-4">
            {/* HISTORY TAB */}
            {tab === 'history' && (
              <div className="space-y-3">
                <div className="flex gap-1.5 overflow-x-auto pb-1">
                  {HISTORY_TIMELINE.map((item, idx) => (
                    <button
                      key={item.year}
                      type="button"
                      onClick={() => handleHistoryPick(idx)}
                      className={`font-mono-tabular min-h-[34px] shrink-0 whitespace-nowrap rounded-lg border px-3 text-xs font-medium transition-colors ${
                        historyIdx === idx
                          ? 'border-[#d4a24c] bg-[#2a2720] text-[#f0d192]'
                          : 'border-white/10 bg-[#141519] text-[#a8a298] hover:text-[#edeae3]'
                      }`}
                    >
                      {item.year}
                    </button>
                  ))}
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-baseline gap-2.5">
                    <span className="font-mono-tabular text-xs font-medium text-[#d4a24c]">
                      {currentHistory.year}
                    </span>
                    <span aria-hidden="true" className="text-xs text-[#6a665f]">
                      ·
                    </span>
                    <h2 className="font-display text-base font-semibold text-[#edeae3]">
                      {currentHistory.title}
                    </h2>
                  </div>
                  <p className="text-[13px] leading-relaxed text-[#ded9cf]">
                    {currentHistory.summary}
                  </p>
                  <p className="text-xs leading-relaxed text-[#aba59a]">
                    {currentHistory.detail}
                  </p>
                </div>
              </div>
            )}

            {/* MECHANISM TAB */}
            {tab === 'mechanism' && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                  {MECHANISM_LESSONS.map((l, idx) => (
                    <button
                      key={l.id}
                      type="button"
                      onClick={() => handleLessonPick(idx)}
                      className={`min-h-[40px] rounded-lg border px-2.5 py-1.5 text-left transition-colors ${
                        lessonIdx === idx
                          ? 'border-[#d4a24c] bg-[#2a2720] text-[#edeae3]'
                          : 'border-white/10 bg-[#141519] text-[#a8a298] hover:text-[#edeae3]'
                      }`}
                    >
                      <span className="font-mono-tabular block text-[10px] text-[#d4a24c]">
                        {l.number}
                      </span>
                      <span className="block truncate text-[11px] font-medium">
                        {l.title.replace(/\s*[（(].*?[）)]/g, '')}
                      </span>
                    </button>
                  ))}
                </div>

                <div className="space-y-2">
                  <div>
                    <h2 className="font-display text-base font-semibold text-[#edeae3]">
                      {currentLesson.number}. {currentLesson.title}
                    </h2>
                    <p className="text-[11px] text-[#b6b0a4]">{currentLesson.subtitle}</p>
                  </div>
                  <p className="text-[13px] leading-relaxed text-[#ded9cf]">
                    {currentLesson.body}
                  </p>
                  <p className="rounded-lg border border-white/8 bg-[#141518] px-3 py-2 text-xs leading-relaxed text-[#c9c3b8]">
                    {currentLesson.keyPoint}
                  </p>

                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    <button
                      type="button"
                      disabled={isDemoRunning || controlsLocked}
                      onClick={() => onRunDemo(currentLesson.demoKind)}
                      className="flex min-h-[44px] items-center gap-2 rounded-xl bg-[#d4a24c] px-4 text-xs font-bold text-[#141518] transition-colors hover:bg-[#e0af5a] disabled:opacity-50"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" />
                      <span className="whitespace-nowrap">
                        {isDemoRunning ? t('learning.demoRunning') : currentLesson.demoActionLabel}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={controlsLocked}
                      onClick={onToggleSubtract}
                      className={`flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors disabled:opacity-55 ${
                        isSubtractMode
                          ? 'border-[#d65b4f] bg-[#6e241e] text-[#fcebe9]'
                          : 'border-white/12 bg-[#23262d] text-[#edeae3]'
                      }`}
                    >
                      <span className="whitespace-nowrap">
                        {isSubtractMode ? t('learning.subtract') : t('learning.add')}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={crankLocked}
                      onClick={onTurnCrank}
                      className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-white/12 bg-[#23262d] px-3 text-xs font-medium text-[#edeae3] hover:border-[#d4a24c]/50 disabled:opacity-55"
                    >
                      <RotateCw className="h-3.5 w-3.5" />
                      <span className="whitespace-nowrap">{t('learning.turnOnce')}</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* CHALLENGE TAB */}
            {tab === 'challenge' && (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-1.5">
                  {CHALLENGES.map((c) => {
                    const done = solvedChallenges.includes(c.id);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => onSelectChallenge(c.id)}
                        className={`flex min-h-[36px] items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors ${
                          c.id === currentChallenge.id
                            ? 'border-[#d4a24c] bg-[#2a2720] text-[#edeae3]'
                            : 'border-white/10 bg-[#141519] text-[#a8a298] hover:text-[#edeae3]'
                        }`}
                      >
                        {done && <CheckCircle2 className="h-3.5 w-3.5 text-[#7cb87a]" />}
                        <span className="whitespace-nowrap">{c.title}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="space-y-2 rounded-xl border border-white/10 bg-[#141519] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-tabular text-base font-semibold text-[#d4a24c]">
                      {currentChallenge.expression}
                    </span>
                    <span
                      className={`font-mono-tabular text-xs ${
                        isCurrentSolved ? 'text-[#7cb87a] font-semibold' : 'text-[#b6b0a4]'
                      }`}
                    >
                      {t('learning.current', { value: formatNumber(resultValue) })}
                      {isCurrentSolved ? t('learning.solved') : ''}
                    </span>
                  </div>

                  <p className="text-xs leading-relaxed text-[#c9c3b8]">
                    {currentChallenge.hint}
                  </p>

                  <ol className="space-y-1 pt-1 text-xs text-[#aba59a]">
                    {currentChallenge.steps.map((s, i) => (
                      <li key={i} className="flex gap-2">
                        <span className="font-mono-tabular text-[#d4a24c]">{i + 1}.</span>
                        <span>{s}</span>
                      </li>
                    ))}
                  </ol>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-[#9e988c]">
                    {t('learning.challengeFooter')}
                  </span>
                  <button
                    type="button"
                    onClick={onSwitchToCalc}
                    className="min-h-[40px] whitespace-nowrap rounded-xl bg-[#d4a24c] px-4 text-xs font-bold text-[#141518] hover:bg-[#dfae5a]"
                  >
                    {t('learning.toCalc')}
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
