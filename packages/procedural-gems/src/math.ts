// Small allocation-light vector helpers used by the generator. Nothing here touches three.js,
// so the generator can run in a worker or in Node.

export type V3 = [number, number, number];
/** Half-space `n · p <= d`, stored as `[nx, ny, nz, d]`. */
export type Plane = [number, number, number, number];

export const TAU = Math.PI * 2;
export const clamp = (x: number, a: number, b: number): number => (x < a ? a : x > b ? b : x);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smoothstep = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const rad = (deg: number): number => (deg * Math.PI) / 180;

export const v3 = {
  add: (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul: (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s],
  dot: (a: ArrayLike<number>, b: ArrayLike<number>): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: (a: V3): number => Math.hypot(a[0], a[1], a[2]),
  norm: (a: ArrayLike<number>): V3 => {
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  },
  mix: (a: V3, b: V3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)],
  madd: (a: V3, b: V3, s: number): V3 => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s],
};

/** Tangent basis for a unit vector `n`: returns `[t1, t2]` with `t1 × t2 = n`. */
export function basisOf(n: ArrayLike<number>): [V3, V3] {
  const a: V3 = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const nn: V3 = [n[0], n[1], n[2]];
  const t1 = v3.norm(v3.cross(a, nn));
  const t2 = v3.cross(nn, t1);
  return [t1, t2];
}

export type Rng = () => number;

/** Deterministic 32-bit generator (mulberry32). The same seed always grows the same gem. */
export function makeRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Uniformly random rotation, returned as three column vectors. */
export function randomRotation(rf: Rng): [V3, V3, V3] {
  const u1 = rf(), u2 = rf() * TAU, u3 = rf() * TAU;
  const a = Math.sqrt(1 - u1), b = Math.sqrt(u1);
  const x = a * Math.sin(u2), y = a * Math.cos(u2), z = b * Math.sin(u3), w = b * Math.cos(u3);
  return [
    [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w)],
    [2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w)],
    [2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)],
  ];
}

export const rotate = (q: [V3, V3, V3], p: ArrayLike<number>): V3 => [
  q[0][0] * p[0] + q[1][0] * p[1] + q[2][0] * p[2],
  q[0][1] * p[0] + q[1][1] * p[1] + q[2][1] * p[2],
  q[0][2] * p[0] + q[1][2] * p[1] + q[2][2] * p[2],
];

/** Tilt `n` toward `toward` by `ang` radians. */
export function leanAxis(n: V3, toward: V3, ang: number): V3 {
  const t = v3.sub(toward, v3.mul(n, v3.dot(toward, n)));
  const l = v3.len(t);
  if (l < 1e-5) return n;
  return v3.norm(v3.add(v3.mul(n, Math.cos(ang)), v3.mul(t, Math.sin(ang) / l)));
}

export function tiltAxis(n: V3, ang: number, phi: number): V3 {
  const [t1, t2] = basisOf(n);
  return leanAxis(n, v3.add(v3.mul(t1, Math.cos(phi)), v3.mul(t2, Math.sin(phi))), ang);
}

/** Black-body colour for a temperature in kelvin, normalised so the brightest channel is 1. */
export function kelvin(k: number): V3 {
  const t = k / 100;
  let r: number, g: number, b: number;
  if (t <= 66) {
    r = 255;
    g = 99.47 * Math.log(t) - 161.12;
    b = t <= 19 ? 0 : 138.52 * Math.log(t - 10) - 305.04;
  } else {
    r = 329.7 * Math.pow(t - 60, -0.1332);
    g = 288.12 * Math.pow(t - 60, -0.0755);
    b = 255;
  }
  const c = [r, g, b].map((x) => Math.pow(clamp(x, 0, 255) / 255, 2.2));
  const m = Math.max(c[0], c[1], c[2]);
  return [c[0] / m, c[1] / m, c[2] / m];
}
