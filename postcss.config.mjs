/**
 * Tailwind CSS v4 is loaded through PostCSS. Design tokens themselves live in
 * `app/globals.css` so later UI work restyles the product in one place.
 */
const config = {
  plugins: {
    "@tailwindcss/postcss": {},
  },
};

export default config;
