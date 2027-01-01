export const DIVISIONS = [
  "Premier",
  "Elite",
  "Emerald 1",
  "Emerald 2",
  "Diamond",
];

export const DIVISION_CAPTAINS = {
  Premier: 'David Duncan',
  'Premier Division': 'David Duncan',
  'Pro League': 'David Duncan',
  Elite: 'David Duncan',
  'Emerald 1': 'Rhys Howe',
  'Emerald 2': 'Jay Chadwick',
  Diamond: 'Simon Diplexcito',
};

export const DIVISION_FORMATS = {
  Premier: { bestOf: 12, firstTo: 7, noDraw: false },
  "Premier Division": { bestOf: 12, firstTo: 7, noDraw: false },
  "Pro League": { bestOf: 12, firstTo: 7, noDraw: false },
  Elite: { bestOf: 12, firstTo: 7, noDraw: false },
  "Emerald 1": { bestOf: 10, firstTo: 6, noDraw: false },
  "Emerald 2": { bestOf: 10, firstTo: 6, noDraw: false },
  Emerald: { bestOf: 10, firstTo: 6, noDraw: false },
  Diamond: { bestOf: 8, firstTo: 5, noDraw: false },
  Platinum: { bestOf: 8, firstTo: 5, noDraw: false },
};

export const formatFromBestOf = (bestOf) => {
  const legs = Number(bestOf) || 8
  const noDraw = legs % 2 === 1
  const firstTo = noDraw ? Math.ceil(legs / 2) : Math.ceil(legs / 2) + 1
  return { bestOf: legs, firstTo, noDraw }
}

export const getDivisionFormat = (division, adminData) => {
  const custom = adminData?.divisionFormats?.[division]
  if (custom?.bestOf) return formatFromBestOf(custom.bestOf)
  return DIVISION_FORMATS[division] || { bestOf: 8, firstTo: 5, noDraw: false };
};

export const getDivisionFormatLabel = (fmt, division) => {
  if (!fmt) return null
  if (division === 'Overall') {
    return `Premier (BO${DIVISION_FORMATS.Premier.bestOf}) • Elite (BO${DIVISION_FORMATS.Elite.bestOf}) • Emerald (BO${DIVISION_FORMATS['Emerald 1'].bestOf}) • Diamond (BO${DIVISION_FORMATS.Diamond.bestOf})`
  }
  return fmt.noDraw
    ? `Best of ${fmt.bestOf} Legs (First to ${fmt.firstTo} / No Draws)`
    : `Best of ${fmt.bestOf} Legs (First to ${fmt.firstTo} / ${fmt.firstTo - 1}–${fmt.firstTo - 1} Draw)`
}

export const EMPTY_ARRAY = [];
