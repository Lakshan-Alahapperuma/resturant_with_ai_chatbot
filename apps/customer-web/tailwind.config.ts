import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          primary: '#D94F2B',
          dark: '#B83D1D',
          light: '#FDECE7',
          slate: '#1C252C',
        },
      },
    },
  },
  plugins: [],
};

export default config;
