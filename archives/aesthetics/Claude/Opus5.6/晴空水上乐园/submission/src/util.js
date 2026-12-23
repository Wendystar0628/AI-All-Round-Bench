export const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
export const lerp = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const mixW = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
export const fract = x => x - Math.floor(x);
export const TAU = Math.PI * 2;
export function hash(n) { n = Math.imul(n ^ 0x27d4eb2d, 0x85ebca6b); n ^= n >>> 13; n = Math.imul(n, 0xc2b2ae35); n ^= n >>> 16; return (n >>> 0) / 4294967296; }
export const h2 = (a, b) => hash(Math.imul(a + 1, 73856093) ^ Math.imul(b + 1, 19349663));
