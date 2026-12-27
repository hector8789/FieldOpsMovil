export const colors = {
  background: '#F4F6F8',
  surface: '#FFFFFF',
  border: '#DDE3E9',
  text: '#14202B',
  textMuted: '#566573',
  primary: '#0B5C8A',
  primaryPressed: '#084768',
  primarySoft: '#E3EFF6',
  onPrimary: '#FFFFFF',
  danger: '#B3261E',
  dangerSoft: '#FBE9E7',
  warning: '#8A5300',
  warningSoft: '#FFF1DB',
  success: '#1D6B3F',
  successSoft: '#E2F3E9',
  neutralSoft: '#E9EDF1',
} as const;

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

export const radius = { sm: 6, md: 10, pill: 999 } as const;

export const typography = {
  title: { fontSize: 24, fontWeight: '700' },
  heading: { fontSize: 17, fontWeight: '600' },
  body: { fontSize: 15, lineHeight: 21 },
  caption: { fontSize: 13, lineHeight: 18 },
} as const;

/** Altura mínima cómoda para usar con guantes o con una sola mano. */
export const TOUCH_TARGET = 48;
