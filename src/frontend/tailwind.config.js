/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    fontFamily: {
      sans: [
        'ui-sans-serif',
        '-apple-system',
        'system-ui',
        '"Segoe UI"',
        'Helvetica',
        '"Apple Color Emoji"',
        'Arial',
        'sans-serif',
        '"Segoe UI Emoji"',
        '"Segoe UI Symbol"',
      ],
      mono: [
        '"Söhne Mono"',
        'ui-monospace',
        'SFMono-Regular',
        'Menlo',
        'Monaco',
        'Consolas',
        '"Liberation Mono"',
        '"Courier New"',
        'monospace',
      ],
    },
    fontSize: {
      xs: ['0.875rem', { lineHeight: '1.375rem', letterSpacing: '-0.006em' }],     // 14px — ChatGPT primary UI controls, buttons & card text
      sm: ['0.9375rem', { lineHeight: '1.45rem', letterSpacing: '-0.009em' }],     // 15px — ChatGPT secondary descriptions & inputs
      base: ['1rem', { lineHeight: '1.6rem', letterSpacing: '-0.011em' }],         // 16px — ChatGPT core reading / prose size
      lg: ['1.125rem', { lineHeight: '1.6rem', letterSpacing: '-0.014em' }],       // 18px — ChatGPT section & card headings
      xl: ['1.25rem', { lineHeight: '1.75rem', letterSpacing: '-0.017em' }],       // 20px — ChatGPT modal & banner titles
      '2xl': ['1.5rem', { lineHeight: '2rem', letterSpacing: '-0.02em' }],         // 24px — ChatGPT page headers
      '3xl': ['1.75rem', { lineHeight: '2.2rem', letterSpacing: '-0.022em' }],     // 28px — Document H1
      '4xl': ['2rem', { lineHeight: '2.45rem', letterSpacing: '-0.024em' }],       // 32px
      '5xl': ['2.5rem', { lineHeight: '1.15', letterSpacing: '-0.025em' }],        // 40px
      '6xl': ['3rem', { lineHeight: '1.1', letterSpacing: '-0.025em' }],           // 48px
    },
    fontWeight: {
      thin: '100',
      extralight: '200',
      light: '300',
      normal: '400',
      medium: '500',
      semibold: '550',   // Crisp ChatGPT UI emphasis (less heavy than 600/700)
      bold: '600',       // ChatGPT semibold (600) for bold text & titles instead of heavy 700
      extrabold: '600',  // Cap heavy display weights at refined 600 semibold
      black: '600',
    },
    extend: {
      colors: {
        brand: {
          50: '#f0fdf4',
          100: '#dcfce7',
          500: '#22c55e',
          600: '#16a34a',
          700: '#15803d',
        },
      },
    },
  },
  plugins: [],
}
