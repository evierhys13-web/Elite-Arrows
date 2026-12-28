/**
 * DartCounter Bot Levels Definition (1 to 20)
 * Used for logging matches played against DartCounter DartBots.
 */

export const DART_BOT_LEVELS = [
  { level: 1, minAvg: 10, maxAvg: 20, name: 'Level 1 (10-20 Avg)', category: 'Beginner' },
  { level: 2, minAvg: 15, maxAvg: 25, name: 'Level 2 (15-25 Avg)', category: 'Beginner' },
  { level: 3, minAvg: 20, maxAvg: 30, name: 'Level 3 (20-30 Avg)', category: 'Beginner' },
  { level: 4, minAvg: 25, maxAvg: 35, name: 'Level 4 (25-35 Avg)', category: 'Amateur' },
  { level: 5, minAvg: 30, maxAvg: 40, name: 'Level 5 (30-40 Avg)', category: 'Amateur' },
  { level: 6, minAvg: 33, maxAvg: 43, name: 'Level 6 (33-43 Avg)', category: 'Amateur' },
  { level: 7, minAvg: 37, maxAvg: 47, name: 'Level 7 (37-47 Avg)', category: 'Club' },
  { level: 8, minAvg: 41, maxAvg: 51, name: 'Level 8 (41-51 Avg)', category: 'Club' },
  { level: 9, minAvg: 45, maxAvg: 55, name: 'Level 9 (45-55 Avg)', category: 'Club' },
  { level: 10, minAvg: 48, maxAvg: 58, name: 'Level 10 (48-58 Avg)', category: 'Intermediate' },
  { level: 11, minAvg: 52, maxAvg: 62, name: 'Level 11 (52-62 Avg)', category: 'Intermediate' },
  { level: 12, minAvg: 56, maxAvg: 66, name: 'Level 12 (56-66 Avg)', category: 'Intermediate' },
  { level: 13, minAvg: 60, maxAvg: 70, name: 'Level 13 (60-70 Avg)', category: 'Advanced' },
  { level: 14, minAvg: 64, maxAvg: 74, name: 'Level 14 (64-74 Avg)', category: 'Advanced' },
  { level: 15, minAvg: 67, maxAvg: 77, name: 'Level 15 (67-77 Avg)', category: 'Advanced' },
  { level: 16, minAvg: 70, maxAvg: 80, name: 'Level 16 (70-80 Avg)', category: 'Semi-Pro' },
  { level: 17, minAvg: 74, maxAvg: 84, name: 'Level 17 (74-84 Avg)', category: 'Semi-Pro' },
  { level: 18, minAvg: 78, maxAvg: 88, name: 'Level 18 (78-88 Avg)', category: 'Pro' },
  { level: 19, minAvg: 80, maxAvg: 90, name: 'Level 19 (80-90 Avg)', category: 'Pro' },
  { level: 20, minAvg: 90, maxAvg: 110, name: 'Level 20 (90+ Avg)', category: 'PDC Pro' },
]

export function getBotLevelInfo(level) {
  const lvl = Number(level) || 1
  return DART_BOT_LEVELS.find(b => b.level === lvl) || DART_BOT_LEVELS[0]
}
