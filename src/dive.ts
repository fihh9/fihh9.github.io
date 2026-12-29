export const CHAPTERS = [
  { id: 'surface', label: 'Surface', zone: 'Tropical island', meters: 0 },
  { id: 'reef', label: 'About', zone: 'Colorful reef', meters: 20 },
  { id: 'blue', label: 'Work', zone: 'Deep blue', meters: 44 },
  { id: 'twilight', label: 'Interests', zone: 'Twilight zone', meters: 78 },
  { id: 'abyss', label: 'Hire', zone: 'The abyss', meters: 104 },
] as const

export const MAX_DEPTH = 120
export const CAMERA_START_Y = 10
export const CAMERA_TRAVEL = CAMERA_START_Y + MAX_DEPTH
