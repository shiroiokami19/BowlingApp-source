/** @type {import('tailwindcss').Config} */
const rgbVar = (name) => `rgb(var(--${name}) / <alpha-value>)`;
const scale = (prefix, steps) => Object.fromEntries(steps.map((s) => [s, rgbVar(`${prefix}-${s}`)]));

export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        // Gris et couleur d'accent pilotés par les paramètres (variables CSS)
        slate: scale('slate', [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950]),
        amber: scale('accent', [50, 100, 200, 300, 400, 500, 600, 700, 800, 900]),
        orange: { 500: rgbVar('accent-600'), 600: rgbVar('accent-700') },
      },
      fontFamily: { sans: 'var(--font-sans)' },
    },
  },
  plugins: [],
}
