import colors from 'tailwindcss/colors';

/**
 * casadisolare.com 风格暖色调（部署定制）：
 * - gray：奶油纸感的中性色（正文为暖棕，替代原 zinc 冷灰）
 * - blue：琥珀强调色（沿用 blue-* 类名，避免大范围改组件）
 *   600/700 偏深保证文字在奶油底上的可读性；主按钮为 500 琥珀底 + 棕色文字
 *   （各 CTA 处已将 text-white 调整为 text-gray-900）。
 */
const warmGray = {
  50: '#FAF7F2',
  100: '#F1EBE0',
  200: '#E3DAC8',
  300: '#CFC3AC',
  400: '#A2947E',
  500: '#83745F',
  600: '#685A47',
  700: '#564A3A',
  800: '#443A2D',
  900: '#332B21',
  950: '#211C15',
};

const amberAccent = {
  50: '#FFF6E3',
  100: '#FFEBC4',
  200: '#FFDD9C',
  300: '#F5BE62',
  400: '#FFAF37',
  500: '#FFAF37',
  600: '#B36F09',
  700: '#94590A',
  800: '#77480C',
  900: '#5F3A0E',
};

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'media',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}', './node_modules/streamdown/dist/*.js'],
  theme: {
    extend: {
      colors: {
        background: 'hsl(var(--background) / <alpha-value>)',
        border: 'hsl(var(--border) / <alpha-value>)',
        gray: warmGray,
        blue: amberAccent,
        foreground: 'hsl(var(--foreground) / <alpha-value>)',
        input: 'hsl(var(--input) / <alpha-value>)',
        muted: {
          DEFAULT: 'hsl(var(--muted) / <alpha-value>)',
          foreground: 'hsl(var(--muted-foreground) / <alpha-value>)',
        },
        primary: {
          DEFAULT: 'hsl(var(--primary) / <alpha-value>)',
          foreground: 'hsl(var(--primary-foreground) / <alpha-value>)',
        },
        sidebar: {
          DEFAULT: 'hsl(var(--sidebar) / <alpha-value>)',
          foreground: 'hsl(var(--sidebar-foreground) / <alpha-value>)',
        },
      },
      fontFamily: {
        sans: ['var(--font-ui-sans)'],
        mono: ['var(--font-mono)'],
        display: ['Georgia', 'Songti SC', 'STSong', 'SimSun', 'serif'],
      },
    },
  },
  plugins: [],
}
