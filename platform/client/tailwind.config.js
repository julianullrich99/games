/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}', '../ui/src/**/*.{ts,tsx}', '../../games/*/client/**/*.{ts,tsx}'],
  theme: {
    extend: {
      // Look „Papier“ (docs/design/d-papier-lobby.html): paper and pastel card, soft shadows, no
      // outlines. `night-*` kept its name from the first look: page → cards → insets → kraft.
      colors: {
        night: { 950: '#f6efe2', 900: '#efe5d3', 800: '#fffaf0', 700: '#f4ead9', 600: '#ebddc4', 500: '#dfcca9' },
        accent: { DEFAULT: '#ffc94d', dark: '#f5b520' },
        mint: '#7fd6c2',
        coral: '#ff8a7a',
        pink: '#ff9fd0',
        violet: '#a98bf5',
        sky: '#8fb8ff',
        // accent as text on paper (the fill is too light to read)
        gold: '#b06a00',
        leaf: '#158a76',
        ink: '#3b2b4f',
        cream: '#fffaf0',
      },
      // Outlines are gone: `border-ink` is a faint paper edge now
      borderColor: { ink: 'rgba(59, 43, 79, 0.13)' },
      boxShadow: {
        hard: '0 2px 2px rgba(80, 60, 40, 0.2), 0 6px 16px rgba(80, 60, 40, 0.12)',
        'hard-sm': '0 1px 1px rgba(80, 60, 40, 0.22), 0 3px 8px rgba(80, 60, 40, 0.12)',
        'hard-lg': '0 3px 3px rgba(80, 60, 40, 0.2), 0 12px 28px rgba(80, 60, 40, 0.16)',
      },
      keyframes: {
        pop: {
          '0%': { opacity: '0', transform: 'scale(.3) translateY(12px)' },
          '100%': { opacity: '1', transform: 'none' },
        },
        bob: {
          '0%, 100%': { transform: 'translateY(0) rotate(0)' },
          '50%': { transform: 'translateY(-5%) rotate(-2deg)' },
        },
        wiggle: {
          '0%, 100%': { transform: 'rotate(-2deg)' },
          '50%': { transform: 'rotate(2deg) scale(1.04)' },
        },
        splash: {
          '0%': { opacity: '0', transform: 'scale(0.7)' },
          '15%': { opacity: '1', transform: 'scale(1.05)' },
          '25%': { transform: 'scale(1)' },
          '80%': { opacity: '1' },
          '100%': { opacity: '0', transform: 'scale(0.95)' },
        },
      },
      animation: {
        splash: 'splash 1.4s ease-out forwards',
        pop: 'pop .6s cubic-bezier(.3,1.6,.5,1) both',
        bob: 'bob 2.6s ease-in-out infinite',
        wiggle: 'wiggle 1.6s ease-in-out infinite',
      },
      fontFamily: {
        sans: ['"Nunito Variable"', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
        display: ['"Lilita One"', '"Nunito Variable"', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
