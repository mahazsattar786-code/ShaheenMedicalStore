/** @type {import('tailwindcss').Config} */
module.exports = {
  // NOTE: `dist/**/*.js` must be included because the compiled server code
  // builds class strings for status pills etc. at render time.
  content: [
    './src/views/**/*.ejs',
    './src/server/views/**/*.ejs',
    './src/client/**/*.ts',
    './dist/**/*.js',
  ],
  theme: {
    extend: {
      colors: {
        ink: { DEFAULT: '#143E39', soft: '#315652' },
        muted: { DEFAULT: '#6B7F79', neutral: '#595758' },
        brand: { DEFAULT: '#FF383C', strong: '#FF0000', dark: '#E31B1F' },
        mint: '#EDF5EF',
        'off-white': '#F6F8F5',
        line: '#E2E7E6',
        footer: { DEFAULT: '#645B5B', muted: '#C5C1C1' },
        'green-label': '#357D68',
        ok: '#1B7F4B',
        warn: '#B26A00',
      },
      fontFamily: {
        sans: ['Poppins', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      maxWidth: { shell: '1280px' },
      borderRadius: { card: '16px', btn: '8px' },
      boxShadow: {
        card: '0 1px 2px rgba(20,62,57,0.04), 0 12px 32px -12px rgba(20,62,57,0.10)',
        lift: '0 2px 4px rgba(20,62,57,0.05), 0 18px 40px -16px rgba(20,62,57,0.16)',
      },
      fontSize: {
        eyebrow: ['12px', { lineHeight: '1.2', letterSpacing: '0.12em', fontWeight: '700' }],
      },
    },
  },
  plugins: [],
};
