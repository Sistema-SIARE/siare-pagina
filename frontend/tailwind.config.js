const token = (name) => `rgb(var(--color-${name}) / <alpha-value>)`;

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: ['selector', '[data-theme="dark"]'],
  theme: {
    extend: {
      colors: {
        primary: {
          DEFAULT: token('primary'), dark: token('primary-dark'),
          darker: token('primary-darker'), soft: token('primary-soft'),
          mid: token('primary-mid'), ink: token('primary-ink'),
        },
        accent: { DEFAULT: token('accent'), soft: token('accent-soft') },
        canvas: token('canvas'), surface: token('surface'), raised: token('raised'),
        ink: { DEFAULT: token('ink'), muted: token('ink-muted') },
        line: token('line'), success: token('success'), warning: token('warning'),
        danger: token('danger'), info: token('info'),
      },
      fontFamily: { sans: ['Inter', 'Segoe UI', 'Arial', 'sans-serif'] },
      borderRadius: {
        control: 'var(--radius-control)', card: 'var(--radius-card)',
        panel: 'var(--radius-panel)', pill: 'var(--radius-pill)',
      },
      maxWidth: { '7xl': '80rem' },
    },
  },
  plugins: [],
};
