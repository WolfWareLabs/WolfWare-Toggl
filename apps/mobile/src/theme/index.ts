/**
 * Galop Mobile Design Tokens
 * Extracted from Figma designs (node 2202:9520, 2206:4308, 2267:25926)
 */

export const colors = {
  /** Warm cream background — Figma variable "Background" */
  background: '#FFFCF0',
  /** Dark navy — Figma variable "Primary" */
  primary: '#041E4B',
  /** White */
  white: '#FFFFFF',
  /** Error / destructive */
  error: '#DC2626',
  /** Error background */
  errorBg: '#FEE2E2',
  /** Muted text */
  muted: '#8E8E93',
  /** Separator / divider */
  separator: '#E5E5EA',
  /** Input border (matches primary at lower opacity for unfocused state) */
  inputBorder: '#041E4B',
  /** Input border unfocused — lighter navy */
  inputBorderLight: 'rgba(4, 30, 75, 0.35)',
  /** Transparent */
  transparent: 'transparent',
} as const

export const typography = {
  /** App title on login */
  title: {
    fontSize: 32,
    fontWeight: '700' as const,
    letterSpacing: 0.5,
  },
  /** Screen headers (Calendar, Profile) */
  screenTitle: {
    fontSize: 28,
    fontWeight: '700' as const,
  },
  /** Section headers (Change Password) */
  sectionTitle: {
    fontSize: 20,
    fontWeight: '600' as const,
  },
  /** Body / input text */
  body: {
    fontSize: 16,
  },
  /** Small / label text */
  label: {
    fontSize: 14,
  },
  /** Tiny / caption */
  caption: {
    fontSize: 12,
  },
  /** Button text */
  button: {
    fontSize: 16,
    fontWeight: '600' as const,
  },
  /** Tab bar label */
  tabLabel: {
    fontSize: 10,
    fontWeight: '500' as const,
  },
  /** Calendar day letter */
  dayLetter: {
    fontSize: 14,
    fontWeight: '600' as const,
  },
  /** Calendar date number */
  dayNumber: {
    fontSize: 16,
    fontWeight: '600' as const,
  },
  /** Calendar time slot label */
  timeSlot: {
    fontSize: 12,
    fontWeight: '400' as const,
  },
} as const

export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
} as const

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  full: 9999,
} as const
