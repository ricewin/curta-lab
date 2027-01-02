import type { CurtaState } from '../types/curta';

export const RESULT_DIGITS = 11;
export const COUNTER_DIGITS = 6;
export const SLIDER_COUNT = 8;
export const MAX_RESULT = 10 ** RESULT_DIGITS; // 100,000,000,000
export const MAX_COUNTER = 10 ** COUNTER_DIGITS; // 1,000,000
export const MAX_CARRIAGE = 6;

export function createInitialCurtaState(): CurtaState {
  return {
    sliders: [0, 0, 0, 0, 0, 0, 0, 0],
    resultValue: 0,
    counterValue: 0,
    carriagePos: 1,
    isSubtractMode: false,
    counterReversed: false,
    history: [],
  };
}

/** Convert sliders (index 0 = ones, index 7 = 10^7) to integer value */
export function slidersToValue(sliders: number[]): number {
  let total = 0;
  for (let i = 0; i < SLIDER_COUNT; i++) {
    total += (sliders[i] ?? 0) * 10 ** i;
  }
  return total;
}

/** Convert integer value into 8-digit slider array (index 0 = ones) */
export function valueToSliders(value: number): number[] {
  const clamped = Math.max(0, Math.min(99_999_999, Math.floor(Math.abs(value))));
  const out = new Array(SLIDER_COUNT).fill(0);
  let rem = clamped;
  for (let i = 0; i < SLIDER_COUNT; i++) {
    out[i] = rem % 10;
    rem = Math.floor(rem / 10);
  }
  return out;
}

/** Extract individual digits (index 0 = ones) */
export function valueToDigits(value: number, count: number): number[] {
  const max = 10 ** count;
  const norm = ((Math.floor(value) % max) + max) % max;
  const out = new Array(count).fill(0);
  let rem = norm;
  for (let i = 0; i < count; i++) {
    out[i] = rem % 10;
    rem = Math.floor(rem / 10);
  }
  return out;
}

/** Perform one authentic Curta crank rotation and compute carry-over digits */
export function stepCrank(prev: CurtaState): {
  next: CurtaState;
  carryDigits: number[];
  operand: number;
  multiplier: number;
  deltaResult: number;
} {
  const operand = slidersToValue(prev.sliders);
  const multiplier = 10 ** (prev.carriagePos - 1);
  const sign = prev.isSubtractMode ? -1 : 1;
  const deltaResult = operand * multiplier * sign;

  const oldDigits = valueToDigits(prev.resultValue, RESULT_DIGITS);
  const rawNext = prev.resultValue + deltaResult;
  const nextResult = ((rawNext % MAX_RESULT) + MAX_RESULT) % MAX_RESULT;

  // Detect carry/borrow propagation across decimal columns
  const carryDigits: number[] = [];
  const operandDigits = valueToDigits(operand, SLIDER_COUNT);
  let carry = 0;
  for (let i = 0; i < RESULT_DIGITS; i++) {
    const srcIdx = i - (prev.carriagePos - 1);
    const addDigit = srcIdx >= 0 && srcIdx < SLIDER_COUNT ? operandDigits[srcIdx] : 0;
    const sum = oldDigits[i] + sign * addDigit + carry;
    if (sum >= 10) {
      carryDigits.push(i);
      carry = 1;
    } else if (sum < 0) {
      carryDigits.push(i);
      carry = -1;
    } else {
      carry = 0;
    }
  }

  const counterSign = prev.counterReversed ? -sign : sign;
  const nextCounterRaw = prev.counterValue + counterSign * multiplier;
  const nextCounter = ((nextCounterRaw % MAX_COUNTER) + MAX_COUNTER) % MAX_COUNTER;

  const entry = {
    id: Date.now() + Math.floor(Math.random() * 1000),
    type: prev.isSubtractMode ? ('sub' as const) : ('add' as const),
    operand,
    multiplier,
    resultAfter: nextResult,
    hadCarry: carryDigits.length > 0,
  };

  return {
    next: {
      ...prev,
      resultValue: nextResult,
      counterValue: nextCounter,
      history: [entry, ...prev.history].slice(0, 12),
    },
    carryDigits,
    operand,
    multiplier,
    deltaResult,
  };
}

export function formatRegister(value: number, digits: number): string {
  const max = 10 ** digits;
  const norm = ((Math.floor(value) % max) + max) % max;
  return String(norm).padStart(digits, '0');
}

export function formatSliderNumber(sliders: number[]): string {
  return [...sliders].reverse().join('');
}

export function formatGrouped(value: number, intlLocale = 'ja-JP'): string {
  return new Intl.NumberFormat(intlLocale).format(value);
}
