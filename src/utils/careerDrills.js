/**
 * Training Drills Logic & Definitions (DartCounter Style)
 */

export const DRILL_TYPES = {
  CHECKOUT_121: '121_checkout',
  BOBS_27: 'bobs_27',
  HALVE_IT: 'halve_it',
  SCORE_TRAINING: 'score_training',
  SINGLES_TRAINING: 'singles_training',
  AROUND_THE_CLOCK: 'around_the_clock',
  DOUBLES_TRAINING: 'doubles_training',
  RANDOM_CHECKOUT: 'random_checkout',
  SHANGHAI: 'shanghai'
}

export const DRILLS_INFO = [
  {
    id: DRILL_TYPES.CHECKOUT_121,
    name: '121 Checkout',
    category: 'Finishing',
    icon: '🎯',
    description: 'Start at 121 with 9 darts in hand. Checking out increases target by +1 (122, 123...); failing resets or drops target.'
  },
  {
    id: DRILL_TYPES.BOBS_27,
    name: "Bob's 27",
    category: 'Doubles',
    icon: '🔥',
    description: 'Start with 27 points. Throw 3 darts at D1 through D20 + Bull. Hitting adds points; missing all 3 darts subtracts the double value.'
  },
  {
    id: DRILL_TYPES.HALVE_IT,
    name: 'Halve It',
    category: 'Precision',
    icon: '⚔️',
    description: '7 target rounds (20, 19, Any Double, 18, 17, Any Triple, Bull). Hitting adds score; missing all 3 darts halves your total score!'
  },
  {
    id: DRILL_TYPES.SCORE_TRAINING,
    name: 'Score Training',
    category: 'Scoring',
    icon: '📊',
    description: '10 legs/rounds of maximum scoring practice. Tracks 3-dart average, 60+, 100+, 140+, and 180s.'
  },
  {
    id: DRILL_TYPES.SINGLES_TRAINING,
    name: 'Singles Training',
    category: 'Accuracy',
    icon: '🎯',
    description: 'Hit numbers 1 through 20 in single segments. Tracks overall single-dart accuracy.'
  },
  {
    id: DRILL_TYPES.AROUND_THE_CLOCK,
    name: 'Around the Clock',
    category: 'Accuracy',
    icon: '⏰',
    description: 'Hit numbers 1 to 20 + Bull in order. Tracks how many total darts are required to complete the clock.'
  },
  {
    id: DRILL_TYPES.DOUBLES_TRAINING,
    name: 'Doubles Training',
    category: 'Doubles',
    icon: '🛡️',
    description: 'Target D1 through D20 + Bull. Tracks hit % and double consistency.'
  },
  {
    id: DRILL_TYPES.RANDOM_CHECKOUT,
    name: 'Random Checkout',
    category: 'Finishing',
    icon: '🎲',
    description: 'Generates random checkout targets (41–170) to test checkout paths and finishing under pressure.'
  },
  {
    id: DRILL_TYPES.SHANGHAI,
    name: 'Shanghai',
    category: 'Precision',
    icon: '🌟',
    description: '7 rounds targeting 1 to 7. Hitting Single, Double, and Triple in a single turn triggers a Shanghai bonus!'
  }
]

export const HALVE_IT_ROUNDS = [
  { round: 1, target: '20', label: '20s (Single/Double/Triple)' },
  { round: 2, target: '19', label: '19s (Single/Double/Triple)' },
  { round: 3, target: 'ANY_DOUBLE', label: 'Any Double' },
  { round: 4, target: '18', label: '18s (Single/Double/Triple)' },
  { round: 5, target: '17', label: '17s (Single/Double/Triple)' },
  { round: 6, target: 'ANY_TRIPLE', label: 'Any Triple' },
  { round: 7, target: 'BULL', label: 'Bullseye (Outer 25 / Inner 50)' },
]

export const BOBS_27_TARGETS = [
  { num: 1, label: 'D1', val: 2 },
  { num: 2, label: 'D2', val: 4 },
  { num: 3, label: 'D3', val: 6 },
  { num: 4, label: 'D4', val: 8 },
  { num: 5, label: 'D5', val: 10 },
  { num: 6, label: 'D6', val: 12 },
  { num: 7, label: 'D7', val: 14 },
  { num: 8, label: 'D8', val: 16 },
  { num: 9, label: 'D9', val: 18 },
  { num: 10, label: 'D10', val: 20 },
  { num: 11, label: 'D11', val: 22 },
  { num: 12, label: 'D12', val: 24 },
  { num: 13, label: 'D13', val: 26 },
  { num: 14, label: 'D14', val: 28 },
  { num: 15, label: 'D15', val: 30 },
  { num: 16, label: 'D16', val: 32 },
  { num: 17, label: 'D17', val: 34 },
  { num: 18, label: 'D18', val: 36 },
  { num: 19, label: 'D19', val: 38 },
  { num: 20, label: 'D20', val: 40 },
  { num: 25, label: 'Bull', val: 50 },
]
