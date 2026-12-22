/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
      colors: {
        pitch: {
          950: '#060a11',
          900: '#0b121e',
          850: '#101a2b',
          800: '#162338',
          700: '#21324f',
        },
      },
      keyframes: {
        ballPop: {
          '0%': { transform: 'scale(0.88) translateY(6px)', opacity: '0' },
          '100%': { transform: 'scale(1) translateY(0)', opacity: '1' },
        },
        wicketFlash: {
          '0%, 100%': { boxShadow: '0 0 0 0 rgba(239, 68, 68, 0)' },
          '50%': { boxShadow: '0 0 0 10px rgba(239, 68, 68, 0.25)' },
        },
        sixGlow: {
          '0%, 100%': { boxShadow: '0 0 0 0 rgba(245, 158, 11, 0)' },
          '50%': { boxShadow: '0 0 0 10px rgba(245, 158, 11, 0.25)' },
        },
      },
      animation: {
        ballPop: 'ballPop 0.28s cubic-bezier(0.22, 1, 0.36, 1) forwards',
        wicketFlash: 'wicketFlash 1s ease-in-out 2',
        sixGlow: 'sixGlow 1s ease-in-out 2',
      },
    },
  },
  plugins: [],
};
