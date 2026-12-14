import { javaStringHashCode } from "./javaRandom";

/**
 * Approximate evaluation of a graph generator (the asset behind a `Graph`
 * density node, which is how Hytale 0.8.1 builds its cave networks).
 *
 * What is real: the generator's own point layers (grid spacing, jitter, height
 * offsets), its connection ranges, its content tags, and its content densities,
 * which are evaluated by the normal density evaluator. So tunnel width, wall
 * noise and depth come from the asset.
 *
 * What is not: the game's random numbers, tie breaking and several pass types
 * live in server code. The layout here is a network of the same kind and scale,
 * never the game's own tunnels. `unsupported` lists what was skipped.
 */

type Json = Record<string, unknown>;

/** Per sample state read by `DistanceToGraphEdge` and `Anchor` in a content density. */
export interface GraphSample {
  edgeDistance: number;
  anchorX: number;
  anchorY: number;
  anchorZ: number;
}

export type DensityFn = (x: number, y: number, z: number) => number;

export interface CaveGraphEngineOptions {
  /** Graph generator assets by name (`ImportName` on the Graph node). */
  generators: Record<string, unknown>;
  contentFields: Record<string, number>;
  worldSeed?: string;
  /** Compiles a density asset; `sample` is given for content densities. */
  compile: (json: Json, sample?: GraphSample) => DensityFn;
}

export interface CaveGraphEngine {
  /** Carved density at a point, or null where no graph content reaches. */
  sample: (graphFields: Json, x: number, y: number, z: number) => number | null;
  /** Pass, action, selector and position types that were skipped. */
  unsupported: Set<string>;
}

interface DensityContent {
  range: number;
  layer: string;
  fn: DensityFn;
}

interface GraphNode {
  x: number;
  y: number;
  z: number;
  tags: string[];
  density: DensityContent[];
  edges: Set<GraphNode>;
}

interface Point {
  x: number;
  y: number;
  z: number;
}

interface Bounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

interface Network {
  cells: Map<number, GraphNode[]>;
  maxRange: number;
}

/** Networks are built per tile; the margin keeps links near a tile edge stable. */
const TILE = 384;
const MARGIN = 96;
const CELL = 32;
const MAX_POINTS = 60_000;

const isObj = (value: unknown): value is Json => !!value && typeof value === "object" && !Array.isArray(value);
const num = (value: unknown, fallback = 0): number =>
  typeof value === "number" && Number.isFinite(value) ? value : fallback;
const list = (value: unknown): Json[] => (Array.isArray(value) ? value.filter(isObj) : []);

function hash01(seed: number, a: number, b: number, c = 0): number {
  let h = seed ^ Math.imul(a | 0, 0x9e3779b1) ^ Math.imul(b | 0, 0x85ebca6b) ^ Math.imul(c | 0, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const cellKey = (cx: number, cz: number) => (cx + 32768) * 65536 + (cz + 32768);

function segmentDistance(px: number, py: number, pz: number, a: Point, b: Point): number {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const abz = b.z - a.z;
  const lengthSq = abx * abx + aby * aby + abz * abz;
  const t = lengthSq > 0 ? Math.max(0, Math.min(1, ((px - a.x) * abx + (py - a.y) * aby + (pz - a.z) * abz) / lengthSq)) : 0;
  return Math.hypot(px - (a.x + abx * t), py - (a.y + aby * t), pz - (a.z + abz * t));
}

function inDelimiters(value: number, delimiters: unknown): boolean {
  return list(delimiters).some((d) => {
    const min = num(d.MinInclusive ?? d.Min, -Infinity);
    const max = num(d.MaxExclusive ?? d.Max, Infinity);
    return value >= min && value < max;
  });
}

export function createCaveGraphEngine(options: CaveGraphEngineOptions): CaveGraphEngine {
  const { generators, contentFields, compile } = options;
  const unsupported = new Set<string>();
  const rootSeed = javaStringHashCode(options.worldSeed ?? "");
  const seedOf = (spec: Json) => rootSeed ^ javaStringHashCode(String(spec.Seed ?? ""));

  const compiled = new WeakMap<object, DensityFn>();
  const densityOf = (json: unknown): DensityFn => {
    if (!isObj(json)) return () => 0;
    let fn = compiled.get(json);
    if (!fn) {
      fn = compile(json);
      compiled.set(json, fn);
    }
    return fn;
  };

  // --- Positions -----------------------------------------------------------

  function vectorAt(spec: unknown, p: Point): Point {
    if (isObj(spec) && spec.Type === "Constant" && isObj(spec.Vector)) {
      return { x: num(spec.Vector.X), y: num(spec.Vector.Y), z: num(spec.Vector.Z) };
    }
    if (isObj(spec) && spec.Type === "ScalarMultiplier") {
      const v = vectorAt(spec.Vector, p);
      const s = densityOf(spec.Scalar)(p.x, p.y, p.z);
      return { x: v.x * s, y: v.y * s, z: v.z * s };
    }
    unsupported.add(`VectorProvider:${isObj(spec) ? String(spec.Type) : "none"}`);
    return { x: 0, y: 0, z: 0 };
  }

  function positions(spec: unknown, b: Bounds): Point[] {
    if (!isObj(spec)) return [];
    const child = spec.Positions;
    switch (spec.Type) {
      case "SquareGrid2d": {
        const out: Point[] = [];
        const x0 = Math.ceil(b.minX);
        const x1 = Math.floor(b.maxX);
        const z0 = Math.ceil(b.minZ);
        const z1 = Math.floor(b.maxZ);
        if ((x1 - x0 + 1) * (z1 - z0 + 1) > MAX_POINTS) {
          unsupported.add("Positions:grid too dense");
          return out;
        }
        for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) out.push({ x, y: 0, z });
        return out;
      }
      case "Scaler": {
        const scale = isObj(spec.Scale) ? spec.Scale : {};
        const sx = num(scale.X, 1) || 1;
        const sy = num(scale.Y, 1);
        const sz = num(scale.Z, 1) || 1;
        const inner = { minX: b.minX / sx, maxX: b.maxX / sx, minZ: b.minZ / sz, maxZ: b.maxZ / sz };
        return positions(child, inner).map((p) => ({ x: p.x * sx, y: p.y * sy, z: p.z * sz }));
      }
      case "Jitter2d":
      case "Jitter3d": {
        const m = num(spec.Magnitude);
        const seed = seedOf(spec);
        const inner = { minX: b.minX - m, maxX: b.maxX + m, minZ: b.minZ - m, maxZ: b.maxZ + m };
        return positions(child, inner).map((p) => ({
          x: p.x + (hash01(seed, p.x, p.z, 1) * 2 - 1) * m,
          y: spec.Type === "Jitter3d" ? p.y + (hash01(seed, p.x, p.z, 3) * 2 - 1) * m : p.y,
          z: p.z + (hash01(seed, p.x, p.z, 2) * 2 - 1) * m,
        }));
      }
      case "VectorOffset": {
        const bounds = isObj(spec.MovementBounds) ? spec.MovementBounds : null;
        const a = bounds && isObj(bounds.PointA) ? bounds.PointA : null;
        const c = bounds && isObj(bounds.PointB) ? bounds.PointB : null;
        const clamp = (value: number, axis: "X" | "Y" | "Z") =>
          a && c ? Math.max(Math.min(num(a[axis]), num(c[axis])), Math.min(Math.max(num(a[axis]), num(c[axis])), value)) : value;
        return positions(child, b).map((p) => {
          const v = vectorAt(spec.VectorProvider, p);
          return { x: p.x + clamp(v.x, "X"), y: p.y + clamp(v.y, "Y"), z: p.z + clamp(v.z, "Z") };
        });
      }
      case "FieldFunction": {
        const fn = densityOf(spec.FieldFunction);
        return positions(child, b).filter((p) => inDelimiters(fn(p.x, p.y, p.z), spec.Delimiters));
      }
      case "Union":
        return list(child).flatMap((entry) => positions(entry, b));
      case "BaseHeight": {
        const base = contentFields[String(spec.BedName ?? "Base")] ?? 0;
        return positions(child, b).map((p) => ({ x: p.x, y: p.y + base, z: p.z }));
      }
      default:
        unsupported.add(`Positions:${String(spec.Type)}`);
        return positions(child, b);
    }
  }

  // --- Selectors and actions -----------------------------------------------

  type Selector = (node: GraphNode) => boolean;
  const exportedSelectors = new Map<string, Selector>();

  function selector(spec: unknown): Selector {
    if (!isObj(spec)) return () => false;
    const fn = buildSelector(spec);
    if (typeof spec.ExportAs === "string" && spec.ExportAs) exportedSelectors.set(spec.ExportAs, fn);
    return fn;
  }

  function buildSelector(spec: Json): Selector {
    switch (spec.Type) {
      case "All":
        return () => true;
      case "Not": {
        const inner = selector(spec.NodeSelector);
        return (node) => !inner(node);
      }
      case "And": {
        const inner = list(spec.NodeSelectors).map(selector);
        return (node) => inner.every((fn) => fn(node));
      }
      case "Or": {
        const inner = list(spec.NodeSelectors).map(selector);
        return (node) => inner.some((fn) => fn(node));
      }
      case "ConnectionCount": {
        const counts = new Set(Array.isArray(spec.Counts) ? spec.Counts : []);
        return (node) => counts.has(node.edges.size);
      }
      case "Content": {
        const predicate = isObj(spec.ContentPredicate) ? spec.ContentPredicate : {};
        const tags = Array.isArray(predicate.ContentTags) ? predicate.ContentTags.map(String) : [];
        return (node) => tags.every((tag) => node.tags.includes(tag));
      }
      case "DensityDelimited": {
        const fn = densityOf(spec.Density);
        return (node) => inDelimiters(fn(node.x, node.y, node.z), spec.Delimiters);
      }
      case "Random": {
        const seed = seedOf(spec);
        const chance = num(spec.Chance, 1);
        return (node) => hash01(seed, Math.round(node.x), Math.round(node.z), Math.round(node.y)) < chance;
      }
      case "Imported": {
        const name = String(spec.Name ?? "");
        return (node) => exportedSelectors.get(name)?.(node) ?? false;
      }
      default:
        unsupported.add(`NodeSelector:${String(spec.Type)}`);
        return () => false;
    }
  }

  function contentOf(spec: unknown, sample: GraphSample): { tags: string[]; density: DensityContent[] } | null {
    if (!isObj(spec) || spec.Type !== "Constant" || !isObj(spec.Content)) {
      unsupported.add(`Content:${isObj(spec) ? String(spec.Type) : "none"}`);
      return null;
    }
    const content = spec.Content;
    return {
      tags: Array.isArray(content.ContentTags) ? content.ContentTags.map(String) : [],
      density: list(content.DensityContent).map((entry) => ({
        range: num(entry.Range),
        layer: String(entry.ContentLayer ?? ""),
        fn: isObj(entry.Density) ? compile(entry.Density, sample) : () => 0,
      })),
    };
  }

  function nodeAction(spec: unknown, selected: GraphNode[], near: NearFn, sample: GraphSample): void {
    if (!isObj(spec)) return;
    switch (spec.Type) {
      case "Selector":
        nodeAction(spec.NodeAction, selected.filter(selector(spec.NodeSelector)), near, sample);
        return;
      case "Content": {
        const content = contentOf(spec.Content, sample);
        if (!content) return;
        for (const node of selected) {
          node.tags = content.tags;
          node.density = content.density;
        }
        return;
      }
      case "ProximityConnector": {
        const range = num(spec.Range);
        const cap = Math.max(1, num(spec.Cap, 1));
        const isTarget = selector(spec.NodeSelector);
        for (const node of selected) {
          const found: Array<{ other: GraphNode; d: number }> = [];
          near(node.x, node.z, range, (other) => {
            if (other === node || node.edges.has(other) || !isTarget(other)) return;
            const d = Math.hypot(other.x - node.x, other.y - node.y, other.z - node.z);
            if (d <= range) found.push({ other, d });
          });
          found.sort((p, q) => p.d - q.d);
          for (const { other } of found.slice(0, cap)) {
            node.edges.add(other);
            other.edges.add(node);
          }
        }
        return;
      }
      case "ConnectedEdges": {
        if (!isObj(spec.EdgeAction) || spec.EdgeAction.Type !== "Delete") {
          unsupported.add(`EdgeAction:${isObj(spec.EdgeAction) ? String(spec.EdgeAction.Type) : "none"}`);
          return;
        }
        const seed = seedOf(spec);
        const ratio = num(spec.Ratio);
        for (const node of selected) {
          for (const other of [...node.edges]) {
            const roll = hash01(seed, Math.round(node.x + other.x), Math.round(node.z + other.z), Math.round(node.y + other.y));
            if (roll < ratio) {
              node.edges.delete(other);
              other.edges.delete(node);
            }
          }
        }
        return;
      }
      default:
        unsupported.add(`NodeAction:${String(spec.Type)}`);
    }
  }

  // --- Networks ------------------------------------------------------------

  type NearFn = (x: number, z: number, range: number, visit: (node: GraphNode) => void) => void;

  function buildNetwork(generator: Json, tileX: number, tileZ: number, sample: GraphSample): Network {
    const bounds = {
      minX: tileX * TILE - TILE / 2 - MARGIN,
      maxX: tileX * TILE + TILE / 2 + MARGIN,
      minZ: tileZ * TILE - TILE / 2 - MARGIN,
      maxZ: tileZ * TILE + TILE / 2 + MARGIN,
    };
    const nodes: GraphNode[] = [];
    const cells = new Map<number, GraphNode[]>();
    const near: NearFn = (x, z, range, visit) => {
      const cx0 = Math.floor((x - range) / CELL);
      const cx1 = Math.floor((x + range) / CELL);
      const cz0 = Math.floor((z - range) / CELL);
      const cz1 = Math.floor((z + range) / CELL);
      for (let cx = cx0; cx <= cx1; cx++) {
        for (let cz = cz0; cz <= cz1; cz++) {
          const bucket = cells.get(cellKey(cx, cz));
          if (bucket) for (const node of bucket) visit(node);
        }
      }
    };

    for (const pass of list(generator.Passes)) {
      if (pass.Skip === true) continue;
      if (pass.Type === "Positions") {
        const added = positions(pass.Positions, bounds)
          .filter((p) => p.x >= bounds.minX && p.x <= bounds.maxX && p.z >= bounds.minZ && p.z <= bounds.maxZ)
          .sort((p, q) => p.x - q.x || p.z - q.z);
        for (const p of added) {
          const node: GraphNode = { x: p.x, y: p.y, z: p.z, tags: [], density: [], edges: new Set() };
          nodes.push(node);
          const key = cellKey(Math.floor(p.x / CELL), Math.floor(p.z / CELL));
          const bucket = cells.get(key);
          if (bucket) bucket.push(node);
          else cells.set(key, [node]);
        }
      } else if (pass.Type === "NodeAction") {
        nodeAction(pass.NodeAction, nodes, near, sample);
      } else {
        unsupported.add(`Pass:${String(pass.Type)}`);
      }
    }

    let maxRange = 0;
    for (const node of nodes) for (const content of node.density) maxRange = Math.max(maxRange, content.range);
    return { cells, maxRange };
  }

  const sample: GraphSample = { edgeDistance: 0, anchorX: 0, anchorY: 0, anchorZ: 0 };
  const networks = new Map<string, Network>();
  const generatorIds = new WeakMap<object, number>();
  let nextGeneratorId = 1;

  function generatorFor(graphFields: Json): Json | null {
    const ref = graphFields.GraphGenerator;
    if (!isObj(ref)) return null;
    const named = generators[String(ref.ImportName ?? "")];
    return isObj(named) ? named : null;
  }

  return {
    unsupported,
    sample(graphFields, x, y, z) {
      const generator = generatorFor(graphFields);
      if (!generator) return null;
      let id = generatorIds.get(generator);
      if (!id) {
        id = nextGeneratorId++;
        generatorIds.set(generator, id);
      }
      const tileX = Math.floor((x + TILE / 2) / TILE);
      const tileZ = Math.floor((z + TILE / 2) / TILE);
      const key = `${id}:${tileX}:${tileZ}`;
      let network = networks.get(key);
      if (!network) {
        network = buildNetwork(generator, tileX, tileZ, sample);
        networks.set(key, network);
      }
      if (network.maxRange <= 0) return null;

      const layer = String(graphFields.ContentLayer ?? "");
      const range = network.maxRange;
      const cx0 = Math.floor((x - range) / CELL);
      const cx1 = Math.floor((x + range) / CELL);
      const cz0 = Math.floor((z - range) / CELL);
      const cz1 = Math.floor((z + range) / CELL);
      let best: number | null = null;
      for (let cx = cx0; cx <= cx1; cx++) {
        for (let cz = cz0; cz <= cz1; cz++) {
          const bucket = network.cells.get(cellKey(cx, cz));
          if (!bucket) continue;
          for (const node of bucket) {
            if (node.density.length === 0) continue;
            const toNode = Math.hypot(x - node.x, y - node.y, z - node.z);
            for (const content of node.density) {
              if (content.layer !== layer || toNode > content.range) continue;
              let edgeDistance = node.edges.size > 0 ? Infinity : toNode;
              for (const other of node.edges) edgeDistance = Math.min(edgeDistance, segmentDistance(x, y, z, node, other));
              sample.edgeDistance = edgeDistance;
              sample.anchorX = node.x;
              sample.anchorY = node.y;
              sample.anchorZ = node.z;
              const value = content.fn(x, y, z);
              if (best === null || value < best) best = value;
            }
          }
        }
      }
      return best;
    },
  };
}
