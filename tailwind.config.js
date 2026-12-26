/** Builds tailwind.css (replaces the Tailwind CDN script). Run: npm run build:css */
module.exports = {
  content: ['./*.html', './blog/*.html', './*.js'],
  theme: { extend: {} },
  plugins: [],
};
