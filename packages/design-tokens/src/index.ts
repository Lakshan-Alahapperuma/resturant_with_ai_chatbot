export const colors = {
  brand: {
    primary: '#D94F2B', // Warm terracotta-saffron accent
    primaryDark: '#B83D1D',
    primaryLight: '#FDECE7',
    secondary: '#1C252C', // Deep charcoal slate
    gold: '#E59F2B',
  },
  surface: {
    background: '#FAF8F5',
    card: '#FFFFFF',
    muted: '#F2EEE8',
    dark: '#11161A',
  },
  text: {
    primary: '#18181B',
    secondary: '#52525B',
    muted: '#71717A',
    inverse: '#FFFFFF',
  },
  status: {
    new: '#2563EB',
    preparing: '#D97706',
    ready: '#16A34A',
    danger: '#DC2626',
  },
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
} as const;

export const radii = {
  sm: 6,
  md: 12,
  lg: 18,
  full: 9999,
} as const;
