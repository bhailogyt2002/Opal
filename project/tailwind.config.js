/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        // Classic portal stack
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        display: ['Inter', 'system-ui', 'sans-serif'],
      },
      colors: {
        // Classic dark navy surfaces (used by the default theme)
        ink: {
          950: '#05070f',
          900: '#0b0f1d',
          850: '#0f172a',
          800: '#141c33',
          700: '#1c2540',
        },
        // 3D Clay palette — only consumed under [data-ui-theme="clay"]
        clay: {
          50: '#e6edf1',
          100: '#d9e2e8',
          200: '#cdd8df',
          300: '#c5d1d9',
          400: '#b9c7d4',
          500: '#aebbc4',
          600: '#a9b6bf',
          700: '#93c5c0',
          800: '#8fb3ae',
          900: '#a9a6cf',
        },
        mist: {
          50: '#f2f6f8',
          100: '#e8eef2',
          200: '#dbe4ea',
          300: '#cdd8df',
          400: '#b9c7d4',
          500: '#a4b2bd',
          600: '#8f9fab',
          700: '#7b8b97',
        },
        graphite: {
          50: '#5b6a75',
          100: '#4c5c68',
          200: '#3b4a56',
          300: '#2f3d47',
          400: '#26323c',
          500: '#1f2a33',
        },
      },
      boxShadow: {
        // Classic glass surfaces
        glass: '0 10px 34px -14px rgba(2,6,23,0.75), inset 0 1px 0 0 rgba(255,255,255,0.07)',
        'glow-amber': '0 12px 36px -14px rgba(251,191,36,0.42), 0 10px 34px -14px rgba(2,6,23,0.75)',
        'glow-sm': '0 4px 14px -6px rgba(2,6,23,0.6)',
        'inner-glow': 'inset 0 1px 0 0 rgba(255,255,255,0.07)',
        // 3D clay depth: top-left light, bottom-right soft shadow
        clay: '6px 6px 14px rgba(68, 84, 96, 0.22), -4px -4px 10px rgba(255, 255, 255, 0.45)',
        'clay-sm': '3px 3px 8px rgba(68, 84, 96, 0.18), -2px -2px 6px rgba(255, 255, 255, 0.42)',
        'clay-lg': '10px 12px 26px rgba(68, 84, 96, 0.26), -6px -6px 16px rgba(255, 255, 255, 0.5)',
        'clay-inset': 'inset 4px 4px 9px rgba(68, 84, 96, 0.20), inset -4px -4px 9px rgba(255, 255, 255, 0.55)',
        'clay-press': 'inset 3px 3px 7px rgba(68, 84, 96, 0.24), inset -3px -3px 7px rgba(255, 255, 255, 0.5)',
        'clay-nav': '0 -8px 24px -8px rgba(68, 84, 96, 0.28), 8px 8px 20px rgba(68, 84, 96, 0.18), -6px -6px 16px rgba(255, 255, 255, 0.5)',
      },
      backgroundImage: {
        'glass-sheen':
          'linear-gradient(135deg, rgba(255,255,255,0.16) 0%, rgba(255,255,255,0.05) 40%, rgba(255,255,255,0.01) 100%)',
      },
      borderRadius: {
        '4xl': '2rem',
      },
      screens: {
        xs: '360px',
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0', transform: 'translateY(10px) scale(0.99)' },
          '100%': { opacity: '1', transform: 'translateY(0) scale(1)' },
        },
        fadeUp: {
          '0%': { opacity: '0', transform: 'translateY(18px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        slideInEnd: {
          '0%': { opacity: '0', transform: 'translateX(14px)' },
          '100%': { opacity: '1', transform: 'translateX(0)' },
        },
        sheetUp: {
          '0%': { opacity: '0', transform: 'translateY(100%)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        floatOrb: {
          '0%, 100%': { transform: 'translate3d(0,0,0) scale(1)' },
          '33%': { transform: 'translate3d(3%, -4%, 0) scale(1.06)' },
          '66%': { transform: 'translate3d(-3%, 3%, 0) scale(0.96)' },
        },
        auroraShift: {
          '0%, 100%': { backgroundPosition: '0% 50%' },
          '50%': { backgroundPosition: '100% 50%' },
        },
        shimmer: {
          '0%': { transform: 'translateX(-120%)' },
          '100%': { transform: 'translateX(220%)' },
        },
        pulseGlow: {
          '0%, 100%': { opacity: '0.45', transform: 'scale(1)' },
          '50%': { opacity: '0.9', transform: 'scale(1.04)' },
        },
        riseIn: {
          '0%': { opacity: '0', transform: 'translateY(26px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        ringSpin: {
          '0%': { transform: 'rotate(0deg)' },
          '100%': { transform: 'rotate(360deg)' },
        },
      },
      animation: {
        fadeIn: 'fadeIn 0.35s cubic-bezier(0.22, 1, 0.36, 1)',
        fadeUp: 'fadeUp 0.5s cubic-bezier(0.22, 1, 0.36, 1) both',
        slideInEnd: 'slideInEnd 0.4s cubic-bezier(0.22, 1, 0.36, 1) both',
        'float-orb': 'floatOrb 18s ease-in-out infinite',
        aurora: 'auroraShift 22s ease-in-out infinite',
        shimmer: 'shimmer 2.6s ease-in-out infinite',
        'pulse-glow': 'pulseGlow 5s ease-in-out infinite',
        'rise-in': 'riseIn 0.55s cubic-bezier(0.22, 1, 0.36, 1) both',
        'ring-spin': 'ringSpin 1s linear infinite',
      },
      transitionTimingFunction: {
        smooth: 'cubic-bezier(0.22, 1, 0.36, 1)',
      },
    },
  },
  plugins: [],
};
