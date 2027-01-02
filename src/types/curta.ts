export type AppMode = 'calc' | 'learn';

/** Learning-mode sub-tab (歴史 / 仕組み・実演 / 実践課題). */
export type LearnTab = 'history' | 'mechanism' | 'challenge';

export type ViewStyle = 'solid' | 'xray' | 'exploded';

export type CameraPreset =
  | 'hero'
  | 'top'
  | 'drum'
  | 'carriage'
  | 'crank'
  | 'registers'
  | 'side';

export type HighlightPart =
  | 'none'
  | 'drum'
  | 'sliders'
  | 'crank'
  | 'carriage'
  | 'registers'
  | 'clear';

export type ClearTarget = 'result' | 'counter' | 'both';

export interface CurtaState {
  /** 8 setting sliders, index 0 = 10^0 (ones place), index 7 = 10^7 */
  sliders: number[];
  /** 11-digit result register as integer 0..99_999_999_999 */
  resultValue: number;
  /** 6-digit revolution counter as integer 0..999_999 */
  counterValue: number;
  /** Carriage multiplier position: 1..6 (represents 10^(pos - 1)) */
  carriagePos: number;
  /** Crank vertical state: false = down (+1 add), true = lifted (-1 subtract) */
  isSubtractMode: boolean;
  /** Reversing lever down: counter counts opposite (add -1, subtract +1) */
  counterReversed: boolean;
  /** History log of last operations for quick display */
  history: OperationEntry[];
}

export interface OperationEntry {
  id: number;
  type: 'add' | 'sub' | 'clear';
  operand: number;
  multiplier: number;
  resultAfter: number;
  hadCarry: boolean;
}

export interface CrankEvent {
  seq: number;
  isSubtract: boolean;
  carryDigits: number[]; // indices 0..10 that rolled over
  durationMs: number;
}

export interface ClearEvent {
  seq: number;
  target: ClearTarget;
}

export interface HistoryItem {
  id: string;
  year: string;
  title: string;
  summary: string;
  detail: string;
  cameraPreset: CameraPreset;
  exploded: number;
  cutaway: number;
  highlight: HighlightPart;
}

export interface LessonItem {
  id: string;
  number: string;
  title: string;
  subtitle: string;
  body: string;
  keyPoint: string;
  cameraPreset: CameraPreset;
  cutaway: number;
  exploded: number;
  highlight: HighlightPart;
  demoActionLabel: string;
  demoKind: 'add-step' | 'sub-complement' | 'mul-shift' | 'carry-clear' | 'reverse-div';
}

export interface ChallengeItem {
  id: string;
  title: string;
  expression: string;
  targetResult: number;
  hint: string;
  steps: string[];
}
