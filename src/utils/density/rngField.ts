/**
 * V2's positional hash (`rng.RngField` / `rng.Rng`), and the `WhiteNoise`
 * density node built on it. The release 0.8.1 implementation is pinned by
 * tools/parity/WhiteNoiseParity.java.
 */

import { JavaRandom } from "./javaRandom";

const MIX_Y = 198491317;
const MIX_Z = 6542989;
const HASH_MUL_1 = 1759714724;
const HASH_SUB = 1255572915;
const HASH_MUL_2 = 458671337;

const F32 = new DataView(new ArrayBuffer(4));

/** `Float.floatToRawIntBits((float) value)`. */
export function floatToRawIntBits(value: number): number {
  F32.setFloat32(0, Math.fround(value));
  return F32.getInt32(0);
}

/** Mix the float32 coordinate bits with the MurmurHash3 32-bit finalizer. */
function mixCoordinate(value: number): number {
  const bits = floatToRawIntBits(value);
  const first = Math.imul(bits ^ (bits >>> 16), 0x85ebca6b);
  const second = Math.imul(first ^ (first >>> 13), 0xc2b2ae35);
  return second ^ (second >>> 16);
}

/** `Rng.getRandomInt(seed, value)`. */
export function rngGetRandomInt(seed: number, value: number): number {
  let v = value | 0;
  v = Math.imul(v, HASH_MUL_1);
  v = (v + seed) | 0;
  v ^= v >>> 8;
  v = (v - HASH_SUB) | 0;
  v ^= v << 8;
  v = Math.imul(v, HASH_MUL_2);
  v ^= v >>> 8;
  return v | 0;
}

/** `Rng.mix(seed, x, y, z)`. */
export function rngMix(seed: number, x: number, y: number, z: number): number {
  const combined = (x + Math.imul(MIX_Y, y) + Math.imul(MIX_Z, z)) | 0;
  return rngGetRandomInt(seed, combined);
}

/**
 * `RngField.get(x, y, z)`.
 *
 * Coordinates are narrowed to float32 before hashing, so positions closer
 * together than float precision collide — that is the engine's behaviour, not
 * an approximation on our side.
 */
export function rngFieldGet3D(seed: number, x: number, y: number, z: number): number {
  return rngMix(seed, mixCoordinate(x), mixCoordinate(y), mixCoordinate(z));
}

/**
 * `WhiteNoiseDensity.evaluate()` — uniform in [-1, 1], deterministic per
 * position.
 *
 * The engine seeds a fresh random from the positional hash and takes a single
 * draw, so this is a hash rather than a stream: evaluation order never affects
 * the result.
 */
export function whiteNoise3D(seed: number, x: number, y: number, z: number): number {
  return new JavaRandom(rngFieldGet3D(seed, x, y, z)).nextDouble() * 2 - 1;
}
