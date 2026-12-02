// A small seeded random number generator (a linear congruential generator):
// the same seed gives the same game, which is what makes the screenshot
// scenes repeatable.

export function createSeededRandom(seed) {
  let s = (seed >>> 0) || 0x9e3779b9;
  return function next() {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
