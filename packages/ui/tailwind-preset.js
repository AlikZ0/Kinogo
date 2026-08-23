/**
 * Shared Tailwind preset — the StreamBox dark cinematic design tokens.
 * Both apps/web and apps/admin extend this so the two surfaces stay in sync.
 */
/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // Near-black cinematic canvas.
        ink: {
          950: '#05070d',
          900: '#0a0d16',
          850: '#0f131f',
          800: '#141926',
          700: '#1c2231',
          600: '#28303f',
          500: '#3a4356',
        },
        brand: {
          50: '#eef4ff',
          100: '#dbe6ff',
          200: '#bdd0ff',
          300: '#90aeff',
          400: '#5c80ff',
          500: '#3355f5',
          600: '#213ce0',
          700: '#1a2fb4',
          800: '#1a2c8f',
          900: '#1b2b72',
        },
        accent: {
          400: '#ffd166',
          500: '#f9b73e',
          600: '#d9931c',
        },
        danger: {
          400: '#ff6b6b',
          500: '#e63946',
          600: '#c1121f',
        },
        success: {
          400: '#4ade80',
          500: '#22c55e',
        },
      },
      fontFamily: {
        sans: [
          'Inter',
          'ui-sans-serif',
          'system-ui',
          '-apple-system',
          'Segoe UI',
          'Roboto',
          'Helvetica Neue',
          'Arial',
          'sans-serif',
        ],
      },
      boxShadow: {
        card: '0 10px 30px -12px rgba(0, 0, 0, 0.75)',
        glow: '0 0 0 1px rgba(92, 128, 255, 0.35), 0 12px 40px -12px rgba(51, 85, 245, 0.55)',
      },
      backgroundImage: {
        'hero-fade':
          'linear-gradient(180deg, rgba(5,7,13,0) 0%, rgba(5,7,13,0.55) 55%, rgba(5,7,13,1) 100%)',
        'card-fade': 'linear-gradient(180deg, rgba(5,7,13,0) 40%, rgba(5,7,13,0.92) 100%)',
      },
      screens: {
        xs: '400px',
        '3xl': '1800px',
      },
      spacing: {
        // iOS safe-area helpers.
        'safe-b': 'env(safe-area-inset-bottom)',
        'safe-t': 'env(safe-area-inset-top)',
      },
      aspectRatio: {
        poster: '2 / 3',
      },
      transitionTimingFunction: {
        'out-expo': 'cubic-bezier(0.16, 1, 0.3, 1)',
      },
      keyframes: {
        'fade-in': { from: { opacity: '0' }, to: { opacity: '1' } },
        'slide-up': {
          from: { opacity: '0', transform: 'translateY(12px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        shimmer: {
          '0%': { backgroundPosition: '-500px 0' },
          '100%': { backgroundPosition: '500px 0' },
        },
      },
      animation: {
        'fade-in': 'fade-in 0.25s ease-out both',
        'slide-up': 'slide-up 0.3s cubic-bezier(0.16,1,0.3,1) both',
        shimmer: 'shimmer 1.4s linear infinite',
      },
    },
  },
}
