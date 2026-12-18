/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}', '../ui/src/**/*.{ts,tsx}', '../../games/*/client/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        night: { 950: '#0f0b1e', 900: '#18122b', 800: '#231b3d', 700: '#30264f', 600: '#43376b' },
        accent: { DEFAULT: '#ffb547', dark: '#e8962a' },
        mint: '#5fe3b3',
        coral: '#ff6b6b',
      },
      keyframes: {
        splash: {
          '0%': { opacity: '0', transform: 'scale(0.7)' },
          '15%': { opacity: '1', transform: 'scale(1.05)' },
          '25%': { transform: 'scale(1)' },
          '80%': { opacity: '1' },
          '100%': { opacity: '0', transform: 'scale(0.95)' },
        },
      },
      animation: { splash: 'splash 1.4s ease-out forwards' },
      fontFamily: { sans: ['system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'] },
    },
  },
  plugins: [],
};
