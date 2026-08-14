/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx,html}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        'pos-bg': 'var(--pos-bg)',
        'pos-card': 'var(--pos-card)',
        'pos-surface': 'var(--pos-surface)',
        'pos-accent': 'var(--pos-accent)',
        'pos-accent2': 'var(--pos-accent2)',
        'pos-success': 'var(--pos-success)',
        'pos-danger': 'var(--pos-danger)',
        'pos-warning': 'var(--pos-warning)',
        'pos-text': 'var(--pos-text)',
        'pos-muted': 'var(--pos-muted)',
      },
      fontFamily: {
        sans: ['Space Grotesk', 'sans-serif'],
        mono: ['JetBrains Mono', 'monospace'],
      }
    },
  },
  plugins: [],
}
