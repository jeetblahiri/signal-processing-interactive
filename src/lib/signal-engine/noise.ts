/** Counter-based reproducible samples. A seed and integer index determine each value independently of traversal order. */
function mix(word: number): number {
  let x = Math.imul(word ^ (word >>> 16), 0x21f0aaad);
  x = Math.imul(x ^ (x >>> 15), 0x735a2d97);
  return (x ^ (x >>> 15)) >>> 0;
}
function uniform(seed: number, index: number, stream: number): number {
  const hi = Math.floor(index / 0x100000000);
  const hash = mix((index >>> 0) ^ mix(hi ^ seed) ^ mix(stream + seed));
  return (hash + 0.5) / 0x100000000;
}
export function seededSample(seed: number, index: number, gaussian: boolean): number {
  if (!Number.isSafeInteger(index)) return NaN;
  const u = uniform(seed, index, 1);
  return gaussian
    ? Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * uniform(seed, index, 2))
    : 2 * u - 1;
}
