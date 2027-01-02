import type { Locale } from '../i18n/types';
import type {
  CameraPreset,
  ChallengeItem,
  HighlightPart,
  HistoryItem,
  LessonItem,
} from '../types/curta';
import { enLearningText } from './lessons.en';
import { jaLearningText } from './lessons.ja';

/**
 * Learning content is split into language-independent structure
 * (ids, camera presets, demo kinds, targets) defined here and
 * per-language text in lessons.<locale>.ts. To add a language,
 * create a text file typed as LearningText (missing or extra
 * entries are type errors) and register it in LEARNING_TEXT below.
 */

export type HistoryId = 'concept-1938' | 'design-1943' | 'production-1948' | 'rally-1950s';
export type LessonId =
  | 'stepped-drum'
  | 'complement-sub'
  | 'carriage-mul'
  | 'carry-clear'
  | 'reverse-division';
export type ChallengeId = 'add-basic' | 'mul-shift' | 'sub-lift';

export interface HistoryText {
  title: string;
  summary: string;
  detail: string;
}

export interface LessonText {
  title: string;
  subtitle: string;
  body: string;
  keyPoint: string;
  demoActionLabel: string;
}

export interface ChallengeText {
  title: string;
  hint: string;
  steps: string[];
}

export interface LearningText {
  history: Record<HistoryId, HistoryText>;
  lessons: Record<LessonId, LessonText>;
  challenges: Record<ChallengeId, ChallengeText>;
}

interface HistoryStructure {
  id: HistoryId;
  year: string;
  cameraPreset: CameraPreset;
  cutaway: number;
  exploded: number;
  highlight: HighlightPart;
}

interface LessonStructure {
  id: LessonId;
  number: string;
  cameraPreset: CameraPreset;
  cutaway: number;
  exploded: number;
  highlight: HighlightPart;
  demoKind: LessonItem['demoKind'];
}

interface ChallengeStructure {
  id: ChallengeId;
  expression: string;
  targetResult: number;
}

const HISTORY_STRUCTURE: HistoryStructure[] = [
  { id: 'concept-1938', year: '1938', cameraPreset: 'hero', cutaway: 0, exploded: 0, highlight: 'none' },
  { id: 'design-1943', year: '1943', cameraPreset: 'drum', cutaway: 0.9, exploded: 0.2, highlight: 'drum' },
  { id: 'production-1948', year: '1948', cameraPreset: 'side', cutaway: 0, exploded: 0, highlight: 'none' },
  { id: 'rally-1950s', year: '1950s–60s', cameraPreset: 'carriage', cutaway: 0.35, exploded: 0, highlight: 'carriage' },
];

const LESSON_STRUCTURE: LessonStructure[] = [
  { id: 'stepped-drum', number: '01', cameraPreset: 'drum', cutaway: 0.95, exploded: 0.15, highlight: 'drum', demoKind: 'add-step' },
  { id: 'complement-sub', number: '02', cameraPreset: 'crank', cutaway: 0.75, exploded: 0.25, highlight: 'crank', demoKind: 'sub-complement' },
  { id: 'carriage-mul', number: '03', cameraPreset: 'carriage', cutaway: 0.65, exploded: 0.1, highlight: 'carriage', demoKind: 'mul-shift' },
  { id: 'carry-clear', number: '04', cameraPreset: 'registers', cutaway: 0.6, exploded: 0.45, highlight: 'registers', demoKind: 'carry-clear' },
  { id: 'reverse-division', number: '05', cameraPreset: 'registers', cutaway: 0.58, exploded: 0.2, highlight: 'registers', demoKind: 'reverse-div' },
];

const CHALLENGE_STRUCTURE: ChallengeStructure[] = [
  { id: 'add-basic', expression: '123 + 456 = 579', targetResult: 579 },
  { id: 'mul-shift', expression: '125 × 24 = 3,000', targetResult: 3000 },
  { id: 'sub-lift', expression: '1,000 − 350 = 650', targetResult: 650 },
];

/** First challenge, selected before any user interaction. */
export const DEFAULT_CHALLENGE_ID: ChallengeId = CHALLENGE_STRUCTURE[0].id;

const LEARNING_TEXT: Record<Locale, LearningText> = {
  ja: jaLearningText,
  en: enLearningText,
};

export interface LearningContent {
  history: HistoryItem[];
  lessons: LessonItem[];
  challenges: ChallengeItem[];
}

/** Merge the shared structure with the text for one language. */
export function getLearningContent(locale: Locale): LearningContent {
  const text = LEARNING_TEXT[locale];
  return {
    history: HISTORY_STRUCTURE.map((item) => ({ ...item, ...text.history[item.id] })),
    lessons: LESSON_STRUCTURE.map((item) => ({ ...item, ...text.lessons[item.id] })),
    challenges: CHALLENGE_STRUCTURE.map((item) => ({ ...item, ...text.challenges[item.id] })),
  };
}
