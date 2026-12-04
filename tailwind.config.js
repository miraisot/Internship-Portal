/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // Mirai School of Technology palette (miraisot.com). Values are CSS
        // variables (src/index.css): dark navy by default, light under .theme-light.
        vs: Object.fromEntries(['bg', 'sidebar', 'panel', 'card', 'border', 'text', 'mute', 'accent']
          .map(k => [k, `rgb(var(--vs-${k}) / <alpha-value>)`])),
        mirai: {
          navy: '#020523',
          blue: '#194CD1',
          teal: '#069BAD',
        },
      },
      fontFamily: {
        sans: ['Outfit', 'ui-sans-serif', 'system-ui', 'Segoe UI', 'Arial', 'sans-serif'],
        mono: ['Menlo', 'Monaco', 'Consolas', 'monospace'],
      },
    },
  },
  plugins: [],
}
