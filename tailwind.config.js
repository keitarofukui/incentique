/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./winter/index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      fontSize: {
        xs: ['0.9375rem', { lineHeight: '1.35rem' }],   /* 15.0px (12px * 1.25) */
        sm: ['1.09375rem', { lineHeight: '1.55rem' }],  /* 17.5px (14px * 1.25) */
        base: ['1.25rem', { lineHeight: '1.75rem' }],  /* 20.0px (16px * 1.25) */
        lg: ['1.40625rem', { lineHeight: '1.95rem' }],  /* 22.5px (18px * 1.25) */
        xl: ['1.5625rem', { lineHeight: '2.15rem' }],   /* 25.0px (20px * 1.25) */
        '2xl': ['1.875rem', { lineHeight: '2.5rem' }],   /* 30.0px (24px * 1.25) */
        '3xl': ['2.34375rem', { lineHeight: '3.0rem' }], /* 37.5px (30px * 1.25) */
        '4xl': ['2.8125rem', { lineHeight: '3.5rem' }],  /* 45.0px (36px * 1.25) */
      },
      colors: {
        cyber: {
          dark: '#F8FAFC',
          card: '#FFFFFF',
          border: '#64748B',
          neonCyan: '#0369A1',
          neonPurple: '#4F46E5',
          neonPink: '#BE123C',
          gold: '#B45309',
          emerald: '#047857',
        }
      },
      boxShadow: {
        'glow-cyan': '0 4px 16px -4px rgba(3, 105, 161, 0.22)',
        'glow-purple': '0 4px 16px -4px rgba(79, 70, 229, 0.22)',
        'glow-gold': '0 4px 18px -4px rgba(180, 83, 9, 0.22)',
        'glow-emerald': '0 4px 16px -4px rgba(4, 120, 87, 0.22)',
      },
      backgroundImage: {
        'hero-gradient': 'radial-gradient(ellipse at top, #e0f2fe 0%, #f8fafc 100%)',
        'card-gradient': 'linear-gradient(135deg, rgba(255, 255, 255, 0.96) 0%, rgba(241, 245, 249, 0.98) 100%)',
      },
      keyframes: {
        shake: {
          '0%, 100%': { transform: 'translateX(0)' },
          '25%': { transform: 'translateX(-5px)' },
          '75%': { transform: 'translateX(5px)' },
        },
      },
      animation: {
        shake: 'shake 0.3s ease-in-out',
      },
    },
  },
  // Provides the `animate-in fade-in / zoom-in / slide-in-from-bottom` classes
  // the components were written against
  plugins: [require('tailwindcss-animate')],
}
