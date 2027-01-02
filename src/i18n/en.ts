import type { Dictionary } from './types';

/**
 * English dictionary. Typed as Dictionary (derived from ja.ts), so a
 * missing or extra key fails the typecheck.
 *
 * Terminology follows English Curta literature:
 *   setting lever / carriage / revolution counter / result register /
 *   stepped drum / nine's complement / reversing lever /
 *   clearing lever / crank / decimal marker
 */
export const en: Dictionary = {
  meta: {
    title: 'Curta 3D',
    description:
      'A precise 3D recreation of the 1940s Curta Type I mechanical calculator, with satisfying operation sounds. Includes a free calculation mode and a learning mode covering its history and mechanism.',
    ogDescription:
      'A precise 3D recreation of the 1940s Curta Type I mechanical calculator.',
  },
  header: {
    title: 'Curta 3D',
    modeLabel: 'Mode selection',
    modeCalc: 'Calculate',
    modeLearn: 'Learn',
    soundOn: 'Turn operation sounds on',
    soundOff: 'Mute operation sounds',
    soundOnShort: 'Sound on',
    soundOffShort: 'Sound off',
    languageLabel: 'Language',
    result: 'Result',
    resultAria: 'Result {value}',
    counter: 'Counter',
    counterAria: 'Revolution counter {value}',
    add: 'Add (+)',
    subtract: 'Subtract (−)',
    reverseUp: 'Rev. up',
    reverseDown: 'Rev. down',
  },
  dock: {
    showPanel: 'Show panel',
    hidePanel: 'Hide panel',
    clearResult: 'Clear result register',
    clearCounter: 'Clear counter',
    clearAll: 'Clear all',
    viewSolid: 'Solid',
    viewXray: 'X-ray',
    viewExploded: 'Exploded',
    opacity: 'Opacity',
    shellOpacity: 'Shell opacity',
    explodedAmount: 'Spread',
    explodedAmountAria: 'Exploded amount',
    resetView: 'Reset view',
    view: 'View',
    settingInput: 'Setting levers',
    resetInput: 'Reset input',
    digitIncrease: 'Increase the {place} digit',
    digitValue: '{place} digit is {value}',
    digitDecrease: 'Decrease the {place} digit',
    lockTitle: 'Locked by the safety interlock while moving',
    subtractTitle: 'Lift the crank to switch between add and subtract',
    addShort: 'Add',
    subtractShort: 'Sub',
    reverseLever: 'Reversing lever',
    reverseTitle:
      'Reversing lever: push down to reverse the counter direction (for division)',
    reverseUp: 'Rev. up',
    reverseDown: 'Rev. down',
    turnCrank: 'Turn crank',
    shiftUpAria: 'Shift carriage up (×10)',
    shiftUpTitle: 'Shift left (×10)',
    shiftDownAria: 'Shift carriage down (÷10)',
    shiftDownTitle: 'Shift right (÷10)',
    clearMenu: 'Clear menu',
    clearLever: 'Clearing lever',
    clear: 'Clear',
  },
  learning: {
    showGuide: 'Show learning guide',
    hideGuide: 'Hide guide, view 3D',
    sheetLabel: 'Learning mode',
    tabHistory: 'History',
    tabMechanism: 'Mechanism',
    tabChallenge: 'Challenges',
    tryCalc: 'Try Calculate →',
    demoRunning: 'Running…',
    add: 'Add (+)',
    subtract: 'Subtract (−)',
    turnOnce: 'Turn once',
    current: 'Now {value}',
    solved: ' · Solved!',
    challengeFooter: 'Head back to Calculate mode and try turning it yourself',
    toCalc: 'To Calculate',
  },
  app: {
    hint: 'Drag to rotate · drag setting levers & decimal markers · tap the crank to calculate · turn the clearing lever to clear',
    modelCreditPrefix: '3D model:',
  },
  viewport: {
    label: 'Curta calculator 3D view',
    paused: '3D view paused',
    restoring: 'Restoring the graphics context. Reload the page to recover.',
  },
};
