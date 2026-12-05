/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // 与 spec §2.1 双模式色彩 Token 对齐（默认圣诞模式）
        skyTop: '#090E23',
        skyHorizon: '#161D42',
        auroraPrimary: '#4FFFB0',
        auroraSecondary: '#B388FF',
        jellyDeep: '#0E3B5E',
        jellyShallow: '#39E5C9',
        jellySss: '#9EFFEB',
        warmAccent: '#FFB347',
        foam: '#E6FFFA',
      },
      fontFamily: {
        sans: [
          '"PingFang SC"',
          '"Hiragino Sans GB"',
          '"Microsoft YaHei"',
          '"Noto Sans SC"',
          'system-ui',
          'sans-serif',
        ],
      },
      boxShadow: {
        'glow-warm': '0 0 24px rgba(255, 179, 71, 0.35)',
        'glow-jelly': '0 0 32px rgba(57, 229, 201, 0.28)',
      },
    },
  },
  plugins: [],
};
