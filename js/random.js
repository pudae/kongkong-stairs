// Seeded random numbers, so every device builds the same stairs for the same seed text.

export function fnv1a(text) {
  // FNV-1a, 32-bit.
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

// mulberry32: small, fast, and good enough for game content.
export function createSeededRandom(seedText) {
  return mulberry32(fnv1a(seedText));
}

export function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Per-floor hash RNG for new content: independent of the stair random() call order.
export function xr(seed, floor) {
  return mulberry32(fnv1a(`${seed}|x|${floor}`));
}

// First value of xr(floor) (M2 items roll on this value).
export function floorRandom(seed, floor) {
  return xr(seed, floor)();
}
