// Procedural noise used for terrain, generated textures, caustics and
// organic particle drift. Self-contained, no external dependencies.

const hash = (n: number): number => {
  n = (n << 13) ^ n;
  return ((n * (n * n * 15731 + 789221) + 1376312589) & 0x7fffffff) / 0x7fffffff;
};

const smooth3 = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);

export function noise2d(x: number, y: number): number {
  const X = Math.floor(x);
  const Y = Math.floor(y);
  const fx = x - X;
  const fy = y - Y;
  const wx = smooth3(fx);
  const wy = smooth3(fy);

  const a = hash(X + Y * 57);
  const b = hash(X + 1 + Y * 57);
  const c = hash(X + (Y + 1) * 57);
  const d = hash(X + 1 + (Y + 1) * 57);

  const ab = lerp(a, b, wx);
  const cd = lerp(c, d, wx);
  return lerp(ab, cd, wy) * 2 - 1; // -1 .. 1
}

export function noise3d(x: number, y: number, z: number): number {
  const X = Math.floor(x) & 255;
  const Y = Math.floor(y) & 255;
  const Z = Math.floor(z) & 255;
  const fx = x - Math.floor(x);
  const fy = y - Math.floor(y);
  const fz = z - Math.floor(z);
  const u = smooth3(fx);
  const v = smooth3(fy);
  const w = smooth3(fz);

  const a = hash(X + Y * 57 + Z * 1493);
  const b = hash(X + 1 + Y * 57 + Z * 1493);
  const c = hash(X + (Y + 1) * 57 + Z * 1493);
  const d = hash(X + 1 + (Y + 1) * 57 + Z * 1493);
  const e = hash(X + Y * 57 + (Z + 1) * 1493);
  const f = hash(X + 1 + Y * 57 + (Z + 1) * 1493);
  const g = hash(X + (Y + 1) * 57 + (Z + 1) * 1493);
  const h = hash(X + 1 + (Y + 1) * 57 + (Z + 1) * 1493);

  const ab = lerp(a, b, u);
  const cd = lerp(c, d, u);
  const ef = lerp(e, f, u);
  const gh = lerp(g, h, u);
  const abcD = lerp(ab, cd, v);
  const efGh = lerp(ef, gh, v);
  return lerp(abcD, efGh, w) * 2 - 1;
}

export function fbm2d(x: number, y: number, octaves = 5, lacunarity = 2.05, gain = 0.55): number {
  let amp = 0.5;
  let freq = 1.0;
  let sum = 0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += noise2d(x * freq, y * freq) * amp;
    norm += amp;
    amp *= gain;
    freq *= lacunarity;
  }
  return sum / norm; // -1 .. 1
}

export function fbm3d(x: number, y: number, z: number, octaves = 4): number {
  let amp = 0.5;
  let freq = 1.0;
  let sum = 0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += noise3d(x * freq, y * freq, z * freq) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.0;
  }
  return sum / norm;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function seaplaneHeight(x: number, z: number): number {
  return (
    fbm2d(x * 0.06, z * 0.06, 4) * 0.9 +
    fbm2d(x * 0.2, z * 0.2, 3) * 0.4 +
    Math.sin(x * 0.4) * Math.cos(z * 0.35) * 0.35
  );
}
