/**
 * Position providers as the game lays them out, for `PositionsCellNoise`.
 *
 * Ported from HytaleServer.jar (`hytalegenerator.positionproviders`, 0.8.x):
 * each provider lists its positions inside a query box, and wrappers transform
 * the box on the way in and the positions on the way out. Providers that are
 * not ported (clusters, field functions, imports) make the whole chain return
 * null so the caller can fall back to its approximation.
 */

import { JavaRandom } from "./javaRandom";
import { rngFieldGet3D } from "./rngField";

export type EmitPosition = (x: number, y: number, z: number) => void;

/** Lists every position with min <= p < max. */
export type PositionEnumerator = (
  minX: number, minY: number, minZ: number,
  maxX: number, maxY: number, maxZ: number,
  emit: EmitPosition,
) => void;

/** A node's integer seed from its `Seed` text, as the SeedBox chain derives it. */
export type SeedResolver = (seed: string | number | undefined) => number;

/** Raw Hytale position assets by Framework entry name. */
export type FrameworkPositions = Record<string, unknown>;

export interface NearestPositions {
  /** Distance to the closest position; meaningless unless `has1`. */
  d1: number;
  d2: number;
  has1: boolean;
  has2: boolean;
  x1: number; y1: number; z1: number;
  x2: number; y2: number; z2: number;
}

const MAX_DEPTH = 16;
const JITTER_CACHE_LIMIT = 20_000;
/** `TriangularGrid2dPositionProvider.X_HEIGHT` */
const TRI_X_HEIGHT = Math.sqrt(0.75);
/** What the game's distances read when no position was found: sqrt(Double.MAX_VALUE). */
const NO_POSITION_DISTANCE = Math.sqrt(Number.MAX_VALUE);

type Json = Record<string, unknown>;

function isObject(value: unknown): value is Json {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function readVector(value: unknown, fallback: number): [number, number, number] {
  if (!isObject(value)) return [fallback, fallback, fallback];
  const pick = (upper: string, lower: string) => {
    const raw = value[upper] ?? value[lower];
    return typeof raw === "number" && Number.isFinite(raw) ? raw : fallback;
  };
  return [pick("X", "x"), pick("Y", "y"), pick("Z", "z")];
}

const emptyEnumerator: PositionEnumerator = () => {};

/** Both grids sit on the Y = 0 plane and skip boxes that miss it. */
function missesGroundPlane(minY: number, maxY: number): boolean {
  return minY > 0 || maxY <= 0;
}

const triangularGrid2d: PositionEnumerator = (minX, minY, minZ, maxX, maxY, maxZ, emit) => {
  if (missesGroundPlane(minY, maxY)) return;
  let first = Math.floor(minX / TRI_X_HEIGHT);
  while (first * TRI_X_HEIGHT < minX) first++;
  let last = Math.ceil(maxX / TRI_X_HEIGHT) - 1;
  while (last * TRI_X_HEIGHT >= maxX) last--;
  for (let column = first; column <= last; column++) {
    // Even columns are shifted half a step along Z.
    const shift = column % 2 === 0 ? 0.5 : 0;
    let z = Math.floor(minZ - shift) + shift;
    if (z < minZ) z += 1;
    for (; z < maxZ; z += 1) emit(column * TRI_X_HEIGHT, 0, z);
  }
};

const squareGrid2d: PositionEnumerator = (minX, minY, minZ, maxX, maxY, maxZ, emit) => {
  if (missesGroundPlane(minY, maxY)) return;
  const endX = Math.ceil(maxX);
  const endZ = Math.ceil(maxZ);
  for (let x = Math.ceil(minX); x < endX; x++) {
    for (let z = Math.ceil(minZ); z < endZ; z++) emit(x, 0, z);
  }
};

/**
 * `Jitter2dPositionProvider`: each position moves by a random offset inside a
 * disc of radius `magnitude`, drawn from a hash of where it started.
 */
function jitter2d(inner: PositionEnumerator, magnitude: number, seed: number): PositionEnumerator {
  // The same few positions come back for every sample of a map, so keep their offsets.
  const offsets = new Map<string, [number, number]>();
  const offsetOf = (x: number, y: number, z: number): [number, number] => {
    const key = `${x},${y},${z}`;
    let offset = offsets.get(key);
    if (!offset) {
      const random = new JavaRandom(rngFieldGet3D(seed, x, y, z));
      const radius = magnitude * Math.sqrt(random.nextDouble());
      const angle = random.nextDouble() * 2 * Math.PI;
      offset = [radius * Math.cos(angle), radius * Math.sin(angle)];
      if (offsets.size >= JITTER_CACHE_LIMIT) offsets.clear();
      offsets.set(key, offset);
    }
    return offset;
  };
  return (minX, minY, minZ, maxX, maxY, maxZ, emit) =>
    inner(minX - magnitude, minY, minZ - magnitude, maxX + magnitude, maxY, maxZ + magnitude, (x, y, z) => {
      const [dx, dz] = offsetOf(x, y, z);
      const jx = x + dx;
      const jz = z + dz;
      if (jx >= minX && jx < maxX && y >= minY && y < maxY && jz >= minZ && jz < maxZ) emit(jx, y, jz);
    });
}

/**
 * Compiles a raw Hytale position asset. Returns null when any provider in the
 * chain is one this port does not reproduce (clusters, field functions,
 * imports, 3D jitter), or when it jitters and no `seedOf` was given.
 */
export function compilePositions(
  spec: unknown,
  framework?: FrameworkPositions,
  seedOf?: SeedResolver,
  depth = 0,
): PositionEnumerator | null {
  if (!isObject(spec) || depth > MAX_DEPTH) return null;
  if (spec.Skip === true) return emptyEnumerator;
  const child = () => compilePositions(spec.Positions, framework, seedOf, depth + 1);

  switch (spec.Type) {
    case "TriangularGrid2d":
      return triangularGrid2d;
    case "SquareGrid2d":
      return squareGrid2d;
    case "Empty":
      return emptyEnumerator;
    case "List": {
      if (!Array.isArray(spec.Positions)) return emptyEnumerator;
      const points = spec.Positions.map((p) => readVector(p, 0));
      return (minX, minY, minZ, maxX, maxY, maxZ, emit) => {
        for (const [x, y, z] of points) {
          if (x >= minX && x < maxX && y >= minY && y < maxY && z >= minZ && z < maxZ) emit(x, y, z);
        }
      };
    }
    case "Framework": {
      const name = typeof spec.Name === "string" ? spec.Name : "";
      return framework && name in framework
        ? compilePositions(framework[name], framework, seedOf, depth + 1)
        : null;
    }
    case "Jitter2d": {
      const inner = child();
      const magnitude = Math.abs(Number(spec.Magnitude ?? 0));
      if (!inner || magnitude === 0) return inner;
      const seed = spec.Seed as string | number | undefined;
      return seedOf ? jitter2d(inner, magnitude, seedOf(seed)) : null;
    }
    case "Jitter3d":
      return Number(spec.Magnitude ?? 0) === 0 ? child() : null;
    case "Offset": {
      const inner = child();
      if (!inner) return null;
      const [ox, oy, oz] = readVector(spec.Offset, 0);
      return (minX, minY, minZ, maxX, maxY, maxZ, emit) =>
        inner(minX - ox, minY - oy, minZ - oz, maxX - ox, maxY - oy, maxZ - oz, (x, y, z) =>
          emit(x + ox, y + oy, z + oz));
    }
    case "Scaler": {
      const inner = child();
      if (!inner) return null;
      const [sx, sy, sz] = readVector(spec.Scale, 1);
      if (sx === 0 || sy === 0 || sz === 0) return null;
      return (minX, minY, minZ, maxX, maxY, maxZ, emit) => {
        const ax = minX / sx, bx = maxX / sx;
        const ay = minY / sy, by = maxY / sy;
        const az = minZ / sz, bz = maxZ / sz;
        inner(
          Math.min(ax, bx), Math.min(ay, by), Math.min(az, bz),
          Math.max(ax, bx), Math.max(ay, by), Math.max(az, bz),
          (x, y, z) => emit(x * sx, y * sy, z * sz),
        );
      };
    }
    default:
      return null;
  }
}

/** Position entries of a world structure's `Framework` list, by name. */
export function frameworkPositionsOf(worldStructure: unknown): FrameworkPositions {
  const out: FrameworkPositions = {};
  if (!isObject(worldStructure) || !Array.isArray(worldStructure.Framework)) return out;
  for (const group of worldStructure.Framework) {
    if (!isObject(group) || group.Type !== "Positions" || !Array.isArray(group.Entries)) continue;
    for (const entry of group.Entries) {
      if (isObject(entry) && typeof entry.Name === "string" && isObject(entry.Positions)) {
        out[entry.Name] = entry.Positions;
      }
    }
  }
  return out;
}

export function createNearestPositions(): NearestPositions {
  return {
    d1: NO_POSITION_DISTANCE, d2: NO_POSITION_DISTANCE, has1: false, has2: false,
    x1: 0, y1: 0, z1: 0, x2: 0, y2: 0, z2: 0,
  };
}

/**
 * `PositionsDensity.evaluate`: the two closest positions within `maxDistance`
 * of the sample, measured with the node's distance function.
 */
export function findNearestPositions(
  enumerate: PositionEnumerator,
  x: number, y: number, z: number,
  maxDistance: number,
  manhattan: boolean,
  out: NearestPositions,
): NearestPositions {
  const maxSquared = maxDistance * maxDistance;
  let best = Number.MAX_VALUE;
  let second = Number.MAX_VALUE;
  out.has1 = false;
  out.has2 = false;
  enumerate(
    x - maxDistance, y - maxDistance, z - maxDistance,
    x + maxDistance, y + maxDistance, z + maxDistance,
    (px, py, pz) => {
      const dx = px - x, dy = py - y, dz = pz - z;
      let squared: number;
      if (manhattan) {
        const sum = Math.abs(dx) + Math.abs(dy) + Math.abs(dz);
        squared = sum * sum;
      } else {
        squared = dx * dx + dy * dy + dz * dz;
      }
      if (squared > maxSquared) return;
      if (squared < best) {
        second = best;
        out.x2 = out.x1; out.y2 = out.y1; out.z2 = out.z1;
        out.has2 = out.has1;
        best = squared;
        out.x1 = px; out.y1 = py; out.z1 = pz;
        out.has1 = true;
      } else if (squared < second) {
        second = squared;
        out.x2 = px; out.y2 = py; out.z2 = pz;
        out.has2 = true;
      }
    },
  );
  out.d1 = Math.sqrt(best);
  out.d2 = Math.sqrt(second);
  return out;
}
