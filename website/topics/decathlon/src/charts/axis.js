// Axis helpers for the 0-100 score charts. Every 0-100 chart on a page uses
// the same fixed scale (never rescaled to the data), light grid at 20/40/80
// and the cyan pass line at 60 (leaderboard.md 视图).
import * as d3 from './d3.js';

export const SCORE_DOMAIN = [0, 100];
export const GRID = [20, 40, 80];
export const PASS = 60;

/** A fixed 0-100 linear scale onto [x0, x1]. */
export const scale100 = (x0, x1) => d3.scaleLinear().domain(SCORE_DOMAIN).range([x0, x1]).clamp(true);
