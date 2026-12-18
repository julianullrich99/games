/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}', '../../games/*/client/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        night: { 950: '#0f0b1e', 900: '#18122b', 800: '#231b3d', 700: '#30264f', 600: '#43376b' },
        accent: { DEFAULT: '#ffb547', dark: '#e8962a' },
        mint: '#5fe3b3',
        coral: '#ff6b6b',
      },
      fontFamily: { sans: ['system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'] },
    },
  },
  plugins: [],
};
