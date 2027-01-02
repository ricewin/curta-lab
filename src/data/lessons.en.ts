import type { LearningText } from './lessons';

/**
 * English learning content text (history / lessons / challenges).
 * Terminology follows the glossary in src/i18n/en.ts: setting lever,
 * carriage, revolution counter, result register, stepped drum,
 * nine's complement, reversing lever, clearing lever, crank.
 */
export const enLearningText: LearningText = {
  history: {
    'concept-1938': {
      title: 'A pocket calculator takes shape',
      summary:
        'Curt Herzstark, working for a Viennese calculator maker, conceives a cylindrical mechanical calculator that fits in the palm of the hand.',
      detail:
        'Calculators of the day filled a whole desk and weighed several kilograms. His breakthrough was to place a single stepped drum at the center and arrange the transmission shafts for each digit radially around it.',
    },
    'design-1943': {
      title: 'Designed under extreme conditions',
      summary:
        'During the Second World War, imprisoned in Buchenwald concentration camp, he keeps drawing detailed mechanical plans on scraps of paper in his spare time.',
      detail:
        'He overcame the structural barrier to subtraction — the mechanism cannot turn in reverse — by cutting a second set of teeth, for the nine’s complement, into the same drum, engaged simply by lifting the crank.',
    },
    'production-1948': {
      title: 'Production begins in Liechtenstein',
      summary:
        'After the war, mass production begins at Contina AG in the Principality of Liechtenstein, and the Curta Type I is born.',
      detail:
        'Nicknamed the “pepper mill”, the Type I was built from about 600 precision parts and weighed just 230 g. Without electricity, it handled 11-digit addition, subtraction, multiplication, division and even square roots in an instant.',
    },
    'rally-1950s': {
      title: 'A staple for rally crews and engineers',
      summary:
        'Navigators (co-drivers) in events such as the Monte Carlo Rally rely on it for timing calculations inside a moving car.',
      detail:
        'Its rugged design — held in one hand, the crank turned with the thumb — suited rally cars on gravel roads, surveying sites and aviation calculations alike. About 140,000 were made before electronic calculators spread in the 1970s.',
    },
  },
  lessons: {
    'stepped-drum': {
      title: 'The stepped drum (Leibniz wheel)',
      subtitle: 'The brass drum at the center is the heart of the calculation',
      body: 'At the center of the Curta sits a stepped drum, cut with nine rows of teeth of different lengths (1 to 9). Moving the setting levers around the outside slides the internal gears up or down, deciding how many teeth engage in one turn of the crank.',
      keyPoint: 'At 0, no teeth engage at all; at 5, exactly five teeth transmit.',
      demoActionLabel: 'Set 123 and demonstrate addition',
    },
    'complement-sub': {
      title: 'Lift to subtract: the nine’s complement',
      subtitle: 'An invention that subtracts without turning in reverse',
      body: 'Precision gears develop play and snag if they are turned backwards. So the Curta lifts instead: pull the crank up with a click, a red ring appears, and the mechanism engages the nine’s-complement drum while still turning in the same clockwise direction.',
      keyPoint:
        'For example, “−123” is treated as adding “+999...9877”, giving an exact subtraction in the same direction of rotation.',
      demoActionLabel: 'Lift the crank and demonstrate subtraction',
    },
    'carriage-mul': {
      title: 'Carriage shift and fast multiplication',
      subtitle: 'Turn the upper ring to shift digits by powers of ten',
      body: 'Turning the upper ring (the carriage) from the first digit position to the second (×10) adds the input at the tens place. To work out 125 × 24, turn the crank twice at the second position and four times at the first.',
      keyPoint: 'There is no need for 24 turns — just “2 + 4 = 6 turns” does it.',
      demoActionLabel: 'Demonstrate 125 × 24 automatically',
    },
    'carry-clear': {
      title: 'Carry and the clearing lever',
      subtitle: 'Linked 9→0 advance, and an instant reset to zero',
      body: 'The moment a result dial turns from 9 to 0, an internal carry pin pushes the next digit up by one. When the calculation is done, sweep the clearing lever at the top through a full turn and rack gears return every dial to 0 at once.',
      keyPoint:
        'Even a chained carry such as “999 + 1 → 1000” is handled in a single turn by staggering the gear phases.',
      demoActionLabel: 'Demonstrate the carry in 999 + 1',
    },
    'reverse-division': {
      title: 'The reversing lever and division',
      subtitle: 'A lever on the back reverses the counter’s direction',
      body: 'The reversing lever on the back of the body is normally up; lowering it reverses how the revolution counter (the white display) counts up and down. In division by repeated subtraction, each lifted-crank subtraction increments the counter by one, so the quotient accumulates directly.',
      keyPoint:
        'For 42 ÷ 7, lower the reversing lever and repeat “−7”. When the result reaches 0, the counter reads 6 — the quotient.',
      demoActionLabel: 'Demonstrate 42 ÷ 7 by subtraction',
    },
  },
  challenges: {
    'add-basic': {
      title: 'Get used to addition',
      hint: '① Enter “123” and turn the crank once → ② enter “456” and turn it once more.',
      steps: [
        'Clear the result and counter to 0',
        'Set 123 with the setting levers and turn once in the + state',
        'Set 456 with the setting levers and turn once in the + state',
      ],
    },
    'mul-shift': {
      title: 'Multiply with the carriage',
      hint: 'Keep the input at “125”, shift to ×10 and turn twice, then back to ×1 and turn four times!',
      steps: [
        'Set 125 with the setting levers',
        'Set the digit multiplier to ×10 (position 2) and turn the crank twice',
        'Return the multiplier to ×1 (position 1) and turn the crank four times',
      ],
    },
    'sub-lift': {
      title: 'Subtraction (complement mode)',
      hint: 'Enter 1,000, lift the crank (−), set 350, and turn once.',
      steps: [
        'Set 1000 with the setting levers and turn once in the + state',
        'Switch to subtraction (lifted) mode',
        'Set 350 with the setting levers and turn once in the − state',
      ],
    },
  },
};
