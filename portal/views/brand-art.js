// The drawings on Home and on the front page of Athlete Lab: one sporting
// scene, in the brand gradient. All are decoration, hidden from screen readers.
import { raw } from '../lib.js';

// The runner from the Grow4mation logo, drawn from the brand values document.
const RUNNER = 'M499,0l9 0l10 2l9 5l11 10l8 10l8 15l2 9l-1 5l-5 5l-7 3l-4 5l-2 12l-5 8l-4 17l-8-1l-4 4l-5 0l-2 4l-5 1l-4 5l-4 3l-3-1l-4-4l-10-15l-8 0l-4 2l0 2l15 15l12 15l6 9l3 9l19 21l16 25l2-1l12-21l8-18l6-18l-3-6l-17-18l-11-8l0-3l4-2l5 1l11 6l5-1l3-2l3-7l2-8l1-20l2-8l2-2l2 2l0 26l2 3l3-4l3-22l2-6l2-2l2 0l2 3l-4 26l0 5l3-2l9-22l4-4l2 1l0 3l-9 26l0 5l2 2l3 0l14-14l2-2l2 1l-1 5l-15 19l-8 19l-21 74l-18 45l-3 6l-5 3l-15-2l-6-3l-14-17l-28-28l-21-25l-2-1l-14 11l-18 7l-17 23l-8 6l-12 7l-6 4l-7 11l-8 19l62 26l30 14l34 20l23 16l8 8l5 15l2 14l-2 7l-2 5l-8 9l-10 5l-78 28l-29 7l-24 8l-22 10l-21 12l-2 3l6 9l0 3l-3 3l-14 2l-11 10l-13 20l-7 32l-3 4l-4 1l-6-3l-6-12l-4-12l-2-15l0-19l5-13l0-18l1-20l2-13l6-13l3-3l3 0l31 8l4 4l3 0l31-15l34-19l13-15l24-16l-21 3l-26 0l-28-3l-27-5l-18 25l-12 14l-25 22l-47 35l-15 20l-6 4l-21 5l-11 6l-27 22l-48 33l-24 23l-10 12l0 2l8 1l3 2l-7 9l-2 6l-2 10l0 14l2 7l15 15l4 6l2 5l-6 4l-11 0l-11-3l-10-4l-15-14l-10-24l-12-14l-8-12l-5-13l1-4l6-7l12-6l7-6l3-1l4 3l3-1l22-23l43-53l18-17l17-11l26-9l41-71l22-25l24-22l-4-26l2-15l6-15l6-9l8-9l10-9l12-7l20-23l2-25l11-69l3-36l-2-2l-35-4l-41-12l-8 2l-23 13l-12 4l-17 4l-55 28l-3 6l-1 17l-8 11l-3 7l-2 8l-2 2l-2-2l-2-6l0-4l3-7l1-3l-4-4l-6-2l-7 0l-6 2l-23 16l-7 3l-2-1l0-2l1-2l13-12l14-10l1-2l-3-1l-27 9l-5 1l-1-2l2-2l18-11l-20 3l-2-2l1-2l28-11l0-1l-3 0l-16-1l-2-2l4-2l11-2l13 1l29-6l51-34l67-39l49-3l57 1l22 6l20 2l19 4l34 11l8 0l10-4l6-6l10-18l8-10l12-9l12-4z';
// Speed lines: where each starts behind the runner, how far back it goes, and its height.
const LINES = [[330, 190, 160], [420, 230, 232], [400, 170, 318], [360, 200, 404], [320, 172, 486], [230, 176, 566]];
export const runner = raw(`<svg class="wh-run" viewBox="0 0 900 700" aria-hidden="true"><defs>
  <linearGradient id="wh-g" gradientUnits="userSpaceOnUse" x1="0" y1="560" x2="620" y2="80"><stop offset="0" stop-color="#1fb57a"/><stop offset=".52" stop-color="#7b4df5"/><stop offset="1" stop-color="#f2702e"/></linearGradient>
  <linearGradient id="wh-l" gradientUnits="userSpaceOnUse" x1="165" y1="0" x2="440" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff" stop-opacity=".5"/></linearGradient></defs>
  <g class="wh-lines">${LINES.map(([x, back, y], i) => `<path class="is-${i}" d="M${back} ${y}H${x + 40}"/>`).join('')}</g><path class="wh-body" transform="translate(250 16)" d="${RUNNER}"/></svg>`);

const stops = '<stop offset="0" stop-color="#1fb57a"/><stop offset=".52" stop-color="#7b4df5"/><stop offset="1" stop-color="#f2702e"/>';

// Consortium: partners in their own lanes, going round the same bend.
const lane = (i) => { const r = 222 - i * 36, y = 258 - r; return `M0 ${y}H178A${r} ${r} 0 0 1 ${178 + r} 258V330`; };
export const lanes = raw(`<svg class="app-art is-lanes" viewBox="0 0 420 300" preserveAspectRatio="xMaxYMax meet" aria-hidden="true"><defs>
  <linearGradient id="al-g" gradientUnits="userSpaceOnUse" x1="170" y1="50" x2="350" y2="220">${stops}</linearGradient>
  <linearGradient id="al-f" gradientUnits="userSpaceOnUse" x1="110" y1="0" x2="200" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff"/></linearGradient>
  <mask id="al-m" maskUnits="userSpaceOnUse" x="0" y="0" width="420" height="330"><rect width="420" height="330" fill="url(#al-f)"/></mask></defs>
  <g mask="url(#al-m)">${[0, 1, 2, 3, 4].map((i) => `<path class="art-line" d="${lane(i)}"/>`).join('')}
  ${[0, 1, 2, 3].map((i) => `<path class="art-go is-${i}" pathLength="100" d="${lane(i + 0.5)}"/>`).join('')}</g></svg>`);

// Bids: the run-up, and the jump that clears the bar.
export const jump = raw(`<svg class="app-art is-jump" viewBox="0 0 420 300" preserveAspectRatio="xMaxYMax meet" aria-hidden="true"><defs>
  <linearGradient id="aj-g" gradientUnits="userSpaceOnUse" x1="60" y1="250" x2="390" y2="90">${stops}</linearGradient></defs>
  <path class="art-line" d="M60 262H420M222 262V104M322 262V104"/><path class="art-bar" d="M214 112H330"/><rect class="art-mat" x="338" y="226" width="96" height="36" rx="8"/>
  <path class="art-go" pathLength="100" d="M70 246C176 246 186 50 272 50C334 50 352 140 372 206"/></svg>`);
