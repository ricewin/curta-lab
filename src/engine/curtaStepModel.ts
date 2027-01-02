import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import {
  COUNTER_DIGITS,
  RESULT_DIGITS,
  SLIDER_COUNT,
  valueToDigits,
} from './curtaMath';
import type { HighlightPart } from '../types/curta';
import {
  CARRY,
  CLEAR,
  carryDropAmount,
  clearPassDistance,
  clearReleaseSnapAngle,
  carryWindow,
  clearSweep,
  dialAngleDeg,
  digitPhaseWindow,
  smoothstep,
  type CarryWindow,
  type DigitPhaseWindow,
} from './curtaPhase';
export { PHASE, digitPhaseWindow, type DigitPhaseWindow } from './curtaPhase';
// Semantic-rig Curta asset derived from Darren Lee's GrabCAD model
// (permission granted; see README credit): ~537k tris, 2.0MB GLB
// (meshopt + quantization, normals included) + JSON manifest describing
// the node tree, pivots, motions, explode offsets and learning groups.
// Nodes are matched to the manifest by tree shape (DFS order) with a
// mismatch guard; pivots in the GLB match the manifest.
// The detail model lives in public/models/ as base64 text and is fetched
// lazily so it stays out of the initial JS bundle. Until it arrives, an
// exterior-only lite model derived from the same asset (internal
// mechanism omitted, differentiated simplification; see
// build_lite.py in the asset workspace) is shown instead of the old
// procedural model, which looked like a different device. The lite
// model shares the manifest node tree, so the same rig drives it and
// pose/animation carry over when the detail model swaps in. It is
// embedded in the initial bundle as base64 (~259KB text, ~145KB gzip)
// so there is no extra fetch or flash; base64 text is used because the
// repository update path only accepts UTF-8.
import manifestJson from '../assets/curta.manifest.json';
import liteModelB64 from './curta-lite.b64.txt?raw';

export interface CurtaModelRig {
  root: THREE.Group;
  interactables: THREE.Object3D[];
  triggerCrank: (isSubtract: boolean, carryDigits: number[], durationSec?: number) => void;
  triggerClear: (target: 'result' | 'counter' | 'both') => void;
  /** Direct clearing-lever drag. Grabbing during a crank/clear
   * animation fast-forwards it, so begin only fails with no model
   * loaded or a drag already in progress. */
  beginClearDrag: () => boolean;
  dragClearBy: (deltaDeg: number) => void;
  /** Release: advance to the next stop in the drag direction
   * (nearest stop if barely moved), clearing the sector swept;
   * returns the registers' remaining values for App state. */
  endClearDrag: () => {
    resultValue: number;
    counterValue: number;
    snapDurationSec: number;
  } | null;
  cancelClearDrag: () => void;
  /** Carriage-local angle (deg) of a world point around the axis. */
  clearPointerAngle: (worldPoint: THREE.Vector3) => number | null;
  /** Direct setting-lever drag: the lever (plus its setting gear
   * and register drum) follows a continuous 0..9 value while
   * dragged, then snaps to the nearest detent on release. */
  beginSliderDrag: (index: number, startValue: number) => boolean;
  dragSliderTo: (value: number) => void;
  /** Release: returns the snapped detent value. */
  endSliderDrag: () => number | null;
  /** Cancel: returns the value the drag started from. */
  cancelSliderDrag: () => number | null;
  /** Direct decimal-marker drag: each marker (part 10046) slides
   * freely along its groove, pushes its neighbours when it catches
   * up with them, and cannot pass the screw that closes the groove
   * (carriage screw 2118 at 145deg, body screw 2118 at 72deg).
   * Angles are degrees in the parent node's local frame, unwrapped
   * into (barrier, barrier + 360). Markers are not part of the
   * mechanism, so grabbing one is allowed while it runs; only the
   * exploded view (markers offset from their groove) refuses. */
  beginMarkerDrag: (system: MarkerSystem, index: number) => boolean;
  dragMarkerBy: (deltaDeg: number) => void;
  endMarkerDrag: () => void;
  cancelMarkerDrag: () => void;
  /** Parent-local angle (deg) of a world point around the axis. */
  markerPointerAngle: (
    system: MarkerSystem,
    worldPoint: THREE.Vector3,
  ) => number | null;
  getMarkerAngles: () => Record<MarkerSystem, number[]>;
  markerWorldPosition: (
    system: MarkerSystem,
    index: number,
  ) => THREE.Vector3 | null;
  setTargets: (params: {
    sliders: number[];
    resultValue: number;
    counterValue: number;
    carriagePos: number;
    isSubtractMode: boolean;
    counterReversed: boolean;
    cutaway: number;
    exploded: number;
    highlight: HighlightPart;
  }) => void;
  /**
   * Advance the rig one frame. `moving` keeps the render loop alive
   * (it includes the learning-highlight pulse, which never settles);
   * `mechanismMoving` is only the mechanical animation/damping and
   * is what the safety interlock waits on.
   */
  update: (dt: number) => { moving: boolean; mechanismMoving: boolean };
  dispose: () => void;
}

// Finish trial (2026-12-27): user asked to try matte (no gloss).
// ?finish=gloss|semi|matte overrides for comparison screenshots.
type Finish = 'gloss' | 'semi' | 'matte';
const FINISH: Finish = (() => {
  const q = new URLSearchParams(window.location.search).get('finish');
  return q === 'gloss' || q === 'matte' || q === 'semi' ? q : 'semi';
})();

function applyFinish(c: THREE.MeshStandardMaterial): void {
  if (FINISH === 'gloss') return;
  const lum = 0.2126 * c.color.r + 0.7152 * c.color.g + 0.0722 * c.color.b;
  const dark = lum < 0.08; // black enamel / dials / lever knobs
  if (FINISH === 'semi') {
    // Darken diffuse to compensate: matte black otherwise washes to grey
    // under the hemisphere/key lights (gloss black reads via reflections).
    if (dark) { c.roughness = 0.62; c.metalness = 0.12; c.envMapIntensity = 0.55; c.color.multiplyScalar(0.45); }
    else { c.roughness = Math.max(c.roughness, 0.5); c.envMapIntensity = 0.7; }
  } else {
    if (dark) { c.roughness = 0.85; c.metalness = 0.0; c.envMapIntensity = 0.3; c.color.multiplyScalar(0.3); }
    else { c.roughness = Math.max(c.roughness, 0.68); c.metalness = Math.min(c.metalness, 0.45); c.envMapIntensity = 0.45; }
  }
}

// Exploded view: the body shell (shell_body = Sub Assy 10234 exterior:
// upper CURTA band, slotted body and knurled base) stays in place while
// the internals explode around it; sliding it sideways looked odd and
// broke the spatial relationship. ?shell=move|hide|ghost restores the
// comparison variants from the trial.
type ShellExplode = 'move' | 'stay' | 'hide' | 'ghost';
const SHELL_EXPLODE: ShellExplode = (() => {
  const q = new URLSearchParams(window.location.search).get('shell');
  return q === 'move' || q === 'hide' || q === 'ghost' ? q : 'stay';
})();

const CURTA_MODEL_URL = `${import.meta.env.BASE_URL}models/curta.glb.b64.txt`;

function decodeBase64(text: string): ArrayBuffer {
  const binary = atob(text.replace(/\s/g, ''));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

interface ManifestNode {
  parent: string | null;
  label: string;
  pivot: [number, number, number];
  motion: {
    type: 'rotate' | 'translate';
    axis: [number, number, number];
    degPerTurn?: number;
    degPerStep?: number;
    degPerDigit?: number;
    perDigit?: number;
    range?: [number, number];
  } | null;
  explode: [number, number, number];
  tap: boolean;
  parts: [string, number][];
}

const MANIFEST = manifestJson as unknown as {
  units: string;
  upAxis: string;
  nodes: Record<string, ManifestNode>;
  learning: Record<string, string[]>;
};

// App units: body diameter 53mm -> 2.1 units. GLB root converts mm -> m,
// so the wrapper scale is (2.1 / 53) * 1000.
const MODEL_SCALE = (2.1 / 53) * 1000;
const MM = 2.1 / 53;
// Manifest explode offsets are large (up to 130mm); damp them so the
// exploded view stays in frame.
const EXPLODE_FACTOR = 0.20; // trial4: keep crank knob in frame when exploded

const CARRY_LEVERS = [
  ...Array.from({ length: RESULT_DIGITS - 1 }, (_, i) => `carry_lever_result_${i}`),
  ...Array.from({ length: COUNTER_DIGITS - 1 }, (_, i) => `carry_lever_counter_${i}`),
];
const CARRY_GEARS = [
  ...Array.from({ length: RESULT_DIGITS - 1 }, (_, i) => `carry_gear_result_${i}`),
  ...Array.from({ length: COUNTER_DIGITS - 1 }, (_, i) => `carry_gear_counter_${i}`),
];
// Lower count-gear-I assemblies on the counter shafts, pushed down
// by the reversing plate (see the reverse-lever motion below).
const REVERSE_GEARS = Array.from(
  { length: COUNTER_DIGITS }, (_, i) => `reverse_gear_counter_${i}`);
// Reversing-lever travel (mm); the plate and the count gears it
// contacts move by the same amount.
const REVERSE_DROP_MM = 3.5;

const HIGHLIGHT_NODES: Record<string, string[]> = {
  drum: ['drum', 'drum_upper', 'carry_mech', ...CARRY_LEVERS, ...CARRY_GEARS],
  sliders: [
    ...Array.from({ length: SLIDER_COUNT }, (_, i) => `lever_${i}`),
    ...Array.from({ length: SLIDER_COUNT }, (_, i) => `regdrum_${i}`),
  ],
  crank: ['crank_handle', 'main_shaft', 'bottom_rot', 'bottom_pawl', 'bottom_roller'],
  carriage: ['carriage_core', 'shell_carriage'],
  registers: [
    'reverse_lever',
    'reverse_fixed',
    ...REVERSE_GEARS,
    'carry_mech',
    ...CARRY_LEVERS,
    ...CARRY_GEARS,
    'drum_upper',
    'clear_lever',
    ...Array.from({ length: RESULT_DIGITS }, (_, i) => `dial_result_${i}`),
    ...Array.from({ length: COUNTER_DIGITS }, (_, i) => `dial_counter_${i}`),
  ],
  clear: ['clear_lever'],
};

interface RigNode {
  obj: THREE.Object3D;
  basePos: THREE.Vector3; // pivot (mm, model space)
  baseQuat: THREE.Quaternion;
  explode: THREE.Vector3;
  mats: THREE.MeshStandardMaterial[];
  meshes: THREE.Mesh[];
}

// Decimal markers (part 10046): five on the carriage (merged into
// carriage_core in the asset) sliding in the groove inside the dial
// ring (r17.4-20.4, z78.1-81.1, initial angles -57.5..-12.5deg in
// 11.25deg steps), three on the body (decimal_markers node) in the
// lower ring groove (r23.2-26.2, z13.4-16.4, initial angles
// -180/-135/-90deg). Each marker is four (carriage) or three (body)
// disjoint solids in the tessellation; all markers in a system are
// identical, so the one that looks chipped in screenshots is just
// occluded by the groove wall. The groove is closed by a screw the
// markers cannot pass: carriage screw 2118 at 145deg (r16.1-18.5,
// z78.9-81.3, overlapping the marker base), body screw 2118 at
// 72deg (r23.7-26.4, z12.3-14.9). gap/margin are centre-to-centre
// angular distances from the measured base widths (carriage base
// spans +-4.1deg, screw +-4.2deg; body base +-3.1deg, screw
// +-3.0deg), so markers touch base-to-base and stop against the
// screw without overlapping it. No digit snap: the user asked for
// free movement along the groove.
export type MarkerSystem = 'carriage' | 'body';
interface MarkerSystemDef {
  node: string;
  expected: number;
  barrierDeg: number;
  gapDeg: number;
  marginDeg: number;
  proxyRadiusMm: number;
  /** Component centroid (node-local mm) belonging to a marker. */
  isMarkerComponent: (r: number, z: number) => boolean;
}
const MARKER_SYSTEMS: Record<MarkerSystem, MarkerSystemDef> = {
  carriage: {
    node: 'carriage_core',
    expected: 5,
    barrierDeg: 145,
    gapDeg: 8.2,
    marginDeg: 8.3,
    proxyRadiusMm: 1.9,
    // Marker solids sit above the dial ring; the detent balls
    // (r14.5, z76.6), spider spring (r<=15) and dial shafts
    // (z73.5) sharing the node all fall outside this band.
    isMarkerComponent: (r, z) => r > 17 && z > 77,
  },
  body: {
    node: 'decimal_markers',
    expected: 3,
    barrierDeg: 72,
    gapDeg: 6.3,
    marginDeg: 6.2,
    proxyRadiusMm: 2.3,
    isMarkerComponent: () => true,
  },
};

interface ExtractedMarker {
  group: THREE.Group;
  /** Initial angle, unwrapped into (barrier, barrier + 360). */
  initialAngle: number;
  proxy: THREE.Mesh;
  meshes: THREE.Mesh[];
}

/**
 * Split the decimal markers out of a node's merged meshes into one
 * group per marker (rotating about the model axis), so they can
 * slide along their groove without regenerating the asset. Works
 * for the detail and lite models, which share the node tree and
 * marker placement. Returns null (leaving the node untouched) if
 * the expected number of markers is not found.
 */
function extractMarkers(
  system: MarkerSystem,
  node: RigNode,
  geometries: THREE.BufferGeometry[],
  materials: THREE.Material[],
): ExtractedMarker[] | null {
  const def = MARKER_SYSTEMS[system];
  node.obj.updateWorldMatrix(true, true);
  const nodeWorldInv = new THREE.Matrix4().copy(node.obj.matrixWorld).invert();

  interface Component {
    mesh: THREE.Mesh;
    /** Triangle vertex indices into the source geometry. */
    tris: number[];
    /** Triangle ordinals into the source index (for removal). */
    triOrdinals: number[];
    angle: number;
    verts: number;
    knob: THREE.Vector3;
  }
  const components: Component[] = [];
  const rel = new THREE.Matrix4();
  const normalMat = new THREE.Matrix3();
  const v = new THREE.Vector3();

  for (const mesh of node.meshes) {
    const pos = mesh.geometry.getAttribute('position');
    const index = mesh.geometry.getIndex();
    if (!pos || !index) continue;
    rel.multiplyMatrices(nodeWorldInv, mesh.matrixWorld);
    // Connected components by shared vertices.
    const parent = new Int32Array(pos.count);
    for (let i = 0; i < pos.count; i++) parent[i] = i;
    const find = (x: number): number => {
      while (parent[x] !== x) {
        parent[x] = parent[parent[x]];
        x = parent[x];
      }
      return x;
    };
    for (let i = 0; i < index.count; i += 3) {
      const a = find(index.getX(i));
      const b = find(index.getX(i + 1));
      const c = find(index.getX(i + 2));
      if (a !== b) parent[a] = b;
      if (b !== c) parent[b] = c;
    }
    const byRoot = new Map<number, { tris: number[]; ordinals: number[] }>();
    for (let i = 0; i < index.count; i += 3) {
      const root = find(index.getX(i));
      if (!byRoot.has(root)) byRoot.set(root, { tris: [], ordinals: [] });
      const entry = byRoot.get(root)!;
      entry.tris.push(index.getX(i), index.getX(i + 1), index.getX(i + 2));
      entry.ordinals.push(i / 3);
    }
    for (const { tris, ordinals } of byRoot.values()) {
      const seen = new Set(tris);
      const centroid = new THREE.Vector3();
      seen.forEach((i) => {
        v.fromBufferAttribute(pos, i).applyMatrix4(rel);
        centroid.add(v);
      });
      centroid.divideScalar(seen.size);
      const r = Math.hypot(centroid.x, centroid.y);
      if (!def.isMarkerComponent(r, centroid.z)) continue;
      components.push({
        mesh,
        tris,
        triOrdinals: ordinals,
        angle: Math.atan2(centroid.y, centroid.x) * 180 / Math.PI,
        verts: seen.size,
        knob: centroid,
      });
    }
  }

  // Cluster sub-solids by angle (they share the marker's angle to
  // within a fraction of a degree; neighbours are >=11deg away).
  components.sort((a, b) => a.angle - b.angle);
  const clusters: Component[][] = [];
  for (const comp of components) {
    const last = clusters[clusters.length - 1];
    if (last && comp.angle - last[0].angle < 2) last.push(comp);
    else clusters.push([comp]);
  }
  // A marker sitting on the +-180deg seam has sub-solids on both
  // sides of it; merge the first and last clusters in that case.
  if (clusters.length > 1) {
    const first = clusters[0][0].angle;
    const lastAngle = clusters[clusters.length - 1][0].angle;
    if (first + 360 - lastAngle < 2) {
      clusters[clusters.length - 1].push(...clusters.shift()!);
    }
  }
  if (clusters.length !== def.expected) {
    console.warn(
      `[curta] ${system} decimal markers: expected ${def.expected}, ` +
      `found ${clusters.length}; leaving them fixed`,
    );
    return null;
  }

  // Remove the extracted triangles from their source meshes.
  const removedByMesh = new Map<THREE.Mesh, Set<number>>();
  for (const comp of components) {
    if (!removedByMesh.has(comp.mesh)) removedByMesh.set(comp.mesh, new Set());
    const removed = removedByMesh.get(comp.mesh)!;
    comp.triOrdinals.forEach((o) => removed.add(o));
  }
  for (const [mesh, removed] of removedByMesh) {
    const index = mesh.geometry.getIndex()!;
    const kept: number[] = [];
    for (let i = 0; i < index.count; i += 3) {
      if (removed.has(i / 3)) continue;
      kept.push(index.getX(i), index.getX(i + 1), index.getX(i + 2));
    }
    if (kept.length === 0) {
      mesh.removeFromParent();
      node.meshes = node.meshes.filter((m) => m !== mesh);
    } else {
      mesh.geometry.setIndex(kept);
    }
  }

  const markers: ExtractedMarker[] = clusters.map((cluster) => {
    const group = new THREE.Group();
    const meshes: THREE.Mesh[] = [];
    // One geometry per source mesh (markers share one material, but
    // keep the split general).
    const byMesh = new Map<THREE.Mesh, Component[]>();
    cluster.forEach((comp) => {
      if (!byMesh.has(comp.mesh)) byMesh.set(comp.mesh, []);
      byMesh.get(comp.mesh)!.push(comp);
    });
    byMesh.forEach((comps, srcMesh) => {
      rel.multiplyMatrices(nodeWorldInv, srcMesh.matrixWorld);
      normalMat.getNormalMatrix(rel);
      const srcPos = srcMesh.geometry.getAttribute('position');
      const srcNormal = srcMesh.geometry.getAttribute('normal');
      const positions: number[] = [];
      const normals: number[] = [];
      const remap = new Map<number, number>();
      const pushVertex = (i: number): number => {
        let mapped = remap.get(i);
        if (mapped === undefined) {
          v.fromBufferAttribute(srcPos, i).applyMatrix4(rel);
          positions.push(v.x, v.y, v.z);
          if (srcNormal) {
            v.fromBufferAttribute(srcNormal, i).applyMatrix3(normalMat).normalize();
            normals.push(v.x, v.y, v.z);
          }
          mapped = remap.size;
          remap.set(i, mapped);
        }
        return mapped;
      };
      const indices: number[] = [];
      comps.forEach((comp) => comp.tris.forEach((i) => indices.push(pushVertex(i))));
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      if (srcNormal) {
        geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
      }
      geo.setIndex(indices);
      geometries.push(geo);
      const mesh = new THREE.Mesh(geo, srcMesh.material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
      meshes.push(mesh);
    });
    // Invisible grab proxy around the knob (largest sub-solid):
    // the knob itself is ~1.8mm wide, a small touch target, and
    // neighbouring carriage markers are only ~3.9mm apart, so the
    // proxy stays narrower than that spacing.
    const knob = cluster.reduce((a, b) => (b.verts > a.verts ? b : a)).knob;
    const proxyGeo = new THREE.SphereGeometry(def.proxyRadiusMm, 12, 8);
    geometries.push(proxyGeo);
    const proxyMat = new THREE.MeshBasicMaterial({
      transparent: true, opacity: 0, depthWrite: false, colorWrite: false,
    });
    materials.push(proxyMat as unknown as THREE.MeshStandardMaterial);
    const proxy = new THREE.Mesh(proxyGeo, proxyMat);
    proxy.position.copy(knob);
    group.add(proxy);
    node.obj.add(group);
    const rawAngle = cluster.reduce((a, b) => (b.verts > a.verts ? b : a)).angle;
    const initialAngle =
      def.barrierDeg +
      (((rawAngle - def.barrierDeg) % 360) + 360) % 360;
    return { group, initialAngle, proxy, meshes };
  });
  markers.sort((a, b) => a.initialAngle - b.initialAngle);
  return markers;
}


// Printed-only markings (no relief geometry in the STEP): carriage
// position numbers on the chamfer below the knurled ring. Drawn on canvas textures applied to curved
// patches that hug the surface and move with their parent nodes.
// Relief digit centers in part 10088 measured at 0,340,320,...,160
// (20deg steps, digit 1 at 0deg aligned with the body indicator
// arrow); the decal sits over the relief grooves.
function makeDecalTexture(
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  width = 4096,
  height = 64,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  // Match the patch aspect (~100mm arc x 1.6mm tall = 62:1); the old
  // 2048x256 (8:1) canvas squashed digits to ~1/8 height.
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  draw(ctx, canvas.width, canvas.height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function curvedPatch(
  theta0: number, theta1: number,
  z0: number, z1: number,
  radiusAt: (z: number) => number,
  texture: THREE.Texture,
  geometries?: THREE.BufferGeometry[],
  materials?: THREE.Material[],
): THREE.Mesh {
  const seg = 160;
  const positions: number[] = []; const uvs: number[] = []; const indices: number[] = [];
  for (let i = 0; i <= seg; i++) {
    const theta = THREE.MathUtils.degToRad(theta0 + (theta1 - theta0) * i / seg);
    for (const z of [z0, z1]) {
      const r = radiusAt(z);
      positions.push(r * Math.cos(theta), r * Math.sin(theta), z);
      uvs.push(i / seg, z === z0 ? 0 : 1);
    }
  }
  for (let i = 0; i < seg; i++) {
    const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
    indices.push(a, c, b, b, c, d);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({
    map: texture, transparent: true, alphaTest: 0.04,
    roughness: 0.6, metalness: 0.0, envMapIntensity: 0.55,
    polygonOffset: true, polygonOffsetFactor: -2,
  });
  geometries?.push(geo);
  materials?.push(mat);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = false; mesh.receiveShadow = false;
  return mesh;
}

function addPrintedMarkings(
  nodes: Map<string, RigNode>,
  geometries: THREE.BufferGeometry[],
  materials: THREE.Material[],
  textures: THREE.Texture[],
  smoothLite = false,
): void {
  // Carriage numbers 1..11 on the chamfer (cone r grows with z)
  const theta0 = 150, theta1 = 370; // covers 360 down to 160 (wrap-free)
  const numTex = makeDecalTexture((ctx, w, h) => {
    ctx.fillStyle = '#f2f2ee';
    ctx.font = '600 54px "Zen Kaku Gothic New", sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let n = 1; n <= 11; n++) {
      const theta = 360 - 20 * (n - 1); // relief centers 0,340,...,160
      const u = (theta - theta0) / (theta1 - theta0);
      ctx.fillText(String(n), u * w, h / 2);
    }
  });
  textures.push(numTex);
  // Relief glyphs span z~60.8-62.3 (center 61.55); chamfer cone
  // surface r ~= 24.15 + 1.015*(z-60.5). Hug it (+0.03) so closeups
  // show no parallax offset from the grooves.
  const numbers = curvedPatch(theta0, theta1, 60.75, 62.35,
    smoothLite
      ? (z) => (z <= 62.2 ? 24.2 + 1.15 * (z - 60.2) : 26.5) + 0.03
      : (z) => 24.18 + 1.015 * (z - 60.5),
    numTex,
    geometries,
    materials,
  );
  const carriage = nodes.get('shell_carriage')!;
  carriage.obj.add(numbers);
  carriage.mats.push(numbers.material as THREE.MeshStandardMaterial);

  // White triangle mark on the crank arm. The STEP relief bottom
  // (single face at z=93.47, vertices below) is covered by the arm's
  // top plate in the tessellation, so overlay the same triangle,
  // slightly enlarged, just above the arm top (z=93.77). Attached to
  // crank_handle so it rotates/lifts with the crank.
  const triVerts: [number, number][] = [
    [-1.24, 1.48], [0.39, -2.02], [1.92, -0.74],
  ];
  const cx = triVerts.reduce((s, p) => s + p[0], 0) / 3;
  const cy = triVerts.reduce((s, p) => s + p[1], 0) / 3;
  const triGeo = new THREE.BufferGeometry();
  triGeo.setAttribute('position', new THREE.Float32BufferAttribute(
    triVerts.flatMap(([x, y]) => [
      cx + (x - cx) * 1.7, cy + (y - cy) * 1.7, 93.85,
    ]), 3));
  triGeo.setAttribute('normal', new THREE.Float32BufferAttribute(
    [0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
  triGeo.setIndex([0, 1, 2]);
  geometries.push(triGeo);
  const triMat = new THREE.MeshStandardMaterial({
    color: 0xf2f2ee, roughness: 0.6, metalness: 0.0,
    envMapIntensity: 0.55, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -2,
  });
  materials.push(triMat);
  const triangle = new THREE.Mesh(triGeo, triMat);
  const crank = nodes.get('crank_handle')!;
  crank.obj.add(triangle);
  crank.mats.push(triMat);
}


// Lite placeholder shells: shell_body/shell_carriage are omitted from
// the lite GLB (knurling/relief lettering either crumples under
// aggressive simplification or is incompressible under error-limited
// simplification), so rebuild them as smooth lathe shells from the
// measured profile of the detail model, with canvas decals for the
// CURTA lettering / indicator arrow and a bump texture for knurling.
function addLiteShells(
  nodes: Map<string, RigNode>,
  geometries: THREE.BufferGeometry[],
  materials: THREE.Material[],
  textures: THREE.Texture[],
): void {
  const createEnamel = (): THREE.MeshStandardMaterial => {
    const mat = new THREE.MeshStandardMaterial({
      color: 0x2a2b2f, roughness: 0.34, metalness: 0.4,
      envMapIntensity: 1.0, side: THREE.DoubleSide, transparent: true,
    });
    applyFinish(mat);
    return mat;
  };
  const createWhiteSector = (): THREE.MeshStandardMaterial => {
    const mat = new THREE.MeshStandardMaterial({
      color: 0xb8b8b2, roughness: 0.5, metalness: 0.15,
      envMapIntensity: 0.7, side: THREE.DoubleSide, transparent: true,
    });
    applyFinish(mat);
    return mat;
  };

  const knurlCanvas = document.createElement('canvas');
  knurlCanvas.width = knurlCanvas.height = 128;
  const kctx = knurlCanvas.getContext('2d')!;
  kctx.fillStyle = '#808080';
  kctx.fillRect(0, 0, 128, 128);
  kctx.strokeStyle = '#2a2a2a';
  kctx.lineWidth = 7;
  for (let i = -128; i < 256; i += 32) {
    kctx.beginPath(); kctx.moveTo(i, 0); kctx.lineTo(i + 128, 128); kctx.stroke();
    kctx.beginPath(); kctx.moveTo(i + 128, 0); kctx.lineTo(i, 128); kctx.stroke();
  }
  const knurlTex = new THREE.CanvasTexture(knurlCanvas);
  textures.push(knurlTex);
  knurlTex.wrapS = knurlTex.wrapT = THREE.RepeatWrapping;
  knurlTex.repeat.set(72, 4);
  const bodyEnamel = createEnamel();
  const bodyKnurl = bodyEnamel.clone();
  bodyKnurl.bumpMap = knurlTex;
  bodyKnurl.bumpScale = 1.2;
  const carriageEnamel = createEnamel();
  const carriageKnurl = carriageEnamel.clone();
  carriageKnurl.bumpMap = knurlTex;
  carriageKnurl.bumpScale = 1.2;
  const carriageWhiteSector = createWhiteSector();

  const lathe = (
    profile: [number, number][],
    mat: THREE.MeshStandardMaterial,
  ): THREE.Mesh => {
    const geo = new THREE.LatheGeometry(
      profile.map(([r, z]) => new THREE.Vector2(r, z)), 128,
    );
    geo.rotateX(Math.PI / 2); // lathe Y axis -> model Z (up)
    geometries.push(geo);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  };
  const attach = (name: string, mesh: THREE.Mesh) => {
    const node = nodes.get(name)!;
    node.obj.add(mesh);
    node.meshes.push(mesh);
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    mats.forEach((m) => {
      if (!node.mats.includes(m as THREE.MeshStandardMaterial)) {
        node.mats.push(m as THREE.MeshStandardMaterial);
        materials.push(m);
      }
    });
  };

  // Body: knurled base r26.5, slotted body (r21.8 so setting drums
  // stay visible), CURTA band r23.8. The band ledge starts above
  // the drum glyphs (z45.4..47.8); an earlier flare from z46 hid
  // the top of the selected digit.
  attach('shell_body', lathe(
    [[0, 0], [24.4, 0], [26.5, 1.6], [26.5, 13], [24.2, 15.4], [21.8, 16.8]],
    bodyKnurl,
  ));
  attach('shell_body', lathe(
    [[21.8, 16.8], [21.8, 48.4], [23.8, 49.6], [23.8, 69.2], [23.1, 70.2], [0, 70.2]],
    bodyEnamel,
  ));
  // Carriage: chamfer (carriage-number decal sits on it), knurled
  // ring r26.5, top annulus with white counter sector (15..145deg).
  attach('shell_carriage', lathe(
    [[24.2, 60.2], [26.5, 62.2], [26.5, 74.6], [25.0, 76.8], [20.0, 76.8], [20.0, 72.0]],
    carriageKnurl,
  ));
  const ring = (startDeg: number, lengthDeg: number, mat: THREE.MeshStandardMaterial) => {
    const geo = new THREE.RingGeometry(
      19.9, 25.05, 96, 1,
      THREE.MathUtils.degToRad(startDeg),
      THREE.MathUtils.degToRad(lengthDeg),
    );
    geo.translate(0, 0, 76.85);
    geometries.push(geo);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    return mesh;
  };
  attach('shell_carriage', ring(15, 130, carriageWhiteSector));
  attach('shell_carriage', ring(145, 230, carriageEnamel));
  // Cover disc so carriage internals do not show through the top
  // opening; sector rings continue the white/black display split
  // over the dial area (dial digits themselves are omitted in lite).
  const discGeo = new THREE.CircleGeometry(20.0, 96);
  discGeo.translate(0, 0, 78.4);
  geometries.push(discGeo);
  const disc = new THREE.Mesh(discGeo, carriageEnamel);
  disc.receiveShadow = true;
  attach('shell_carriage', disc);
  const innerRing = (startDeg: number, lengthDeg: number, mat: THREE.MeshStandardMaterial) => {
    const geo = new THREE.RingGeometry(
      13.5, 20.0, 96, 1,
      THREE.MathUtils.degToRad(startDeg),
      THREE.MathUtils.degToRad(lengthDeg),
    );
    geo.translate(0, 0, 78.48);
    geometries.push(geo);
    return new THREE.Mesh(geo, mat);
  };
  attach('shell_carriage', innerRing(15, 130, carriageWhiteSector));
  attach('shell_carriage', innerRing(145, 230, carriageEnamel));
  // Dial window marks (digit discs are under the cover disc in lite)
  const windowTex = makeDecalTexture((ctx, w, h) => {
    ctx.fillStyle = '#17181a';
    ctx.fillRect(6, 6, w - 12, h - 12);
    ctx.fillStyle = '#f2f2ee';
    ctx.font = '600 72px "Zen Kaku Gothic New", sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('0', w / 2, h / 2 + 2);
  }, 128, 96);
  textures.push(windowTex);
  const windowMat = new THREE.MeshStandardMaterial({
    map: windowTex, transparent: true, alphaTest: 0.04,
    roughness: 0.6, metalness: 0.0, envMapIntensity: 0.55,
    polygonOffset: true, polygonOffsetFactor: -2,
  });
  const windowGeo = new THREE.PlaneGeometry(4.6, 3.4);
  geometries.push(windowGeo);
  for (let i = 0; i < 17; i++) {
    const theta = THREE.MathUtils.degToRad(i * 20);
    const win = new THREE.Mesh(windowGeo, windowMat);
    win.position.set(15.5 * Math.cos(theta), 15.5 * Math.sin(theta), 78.56);
    win.rotation.z = theta - Math.PI / 2;
    attach('shell_carriage', win);
  }

  // CURTA lettering: relief letters measured at model angles
  // -104..-33deg, z 53..60 on the band.
  const curtaTex = makeDecalTexture((ctx, w, h) => {
    ctx.fillStyle = '#f2f2ee';
    ctx.font = '600 112px "Zen Kaku Gothic New", sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    'CURTA'.split('').forEach((ch, i) => {
      ctx.fillText(ch, (i + 0.5) * w / 5, h / 2 + 4);
    });
  }, 1024, 208);
  textures.push(curtaTex);
  const curta = curvedPatch(-106, -31, 53.8, 59.4, () => 23.95, curtaTex, geometries, materials);
  attach('shell_body', curta);
  // Carriage-position indicator arrow at angle ~0 on the band.
  const arrowTex = makeDecalTexture((ctx, w, h) => {
    ctx.fillStyle = '#f2f2ee';
    ctx.beginPath();
    ctx.moveTo(w / 2, 18); ctx.lineTo(w / 2 + 34, 96);
    ctx.lineTo(w / 2 + 11, 96); ctx.lineTo(w / 2 + 11, h - 14);
    ctx.lineTo(w / 2 - 11, h - 14); ctx.lineTo(w / 2 - 11, 96);
    ctx.lineTo(w / 2 - 34, 96); ctx.closePath(); ctx.fill();
  }, 128, 192);
  textures.push(arrowTex);
  const arrow = curvedPatch(-7, 7, 55.4, 61.2, () => 23.95, arrowTex, geometries, materials);
  attach('shell_body', arrow);
}

// Setting-drum slot occluders (lite only). The lite lathe shell has
// no slot columns, and the simplified drum glyphs read wider, so the
// neighbouring digit (the white "1" next to "0") shows beside the
// selected one. Radial side walls alone did not hide it at oblique
// angles, so rebuild the slotted-body columns as an enamel
// cylindrical patch at the detail column radius (r22.75) with a
// narrow window (half-angle 2.7deg) at each drum, plus radial side
// walls at the window edges for depth. The selected digit and lever
// arm still fit the window; the patch top tucks inside the shell
// flare toward the CURTA band.
function addSlotOccluders(
  nodes: Map<string, RigNode>,
  geometries: THREE.BufferGeometry[],
  materials: THREE.Material[],
): void {
  const node = nodes.get('shell_body')!;
  const mat = new THREE.MeshStandardMaterial({
    color: 0x2a2b2f, roughness: 0.34, metalness: 0.4,
    envMapIntensity: 1.0, side: THREE.DoubleSide, transparent: true,
  });
  applyFinish(mat);
  materials.push(mat);
  node.mats.push(mat);
  const DEG = Math.PI / 180;
  const HALF_OPEN = 2.7;
  const R = 22.75;
  const Z0 = 43.2;
  const Z1 = 49.0;
  const addMesh = (geo: THREE.BufferGeometry) => {
    geometries.push(geo);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    node.obj.add(mesh);
    node.meshes.push(mesh);
  };
  // Column patch between consecutive windows, extended past the
  // end drums. Drum centres at model angles 0,-20,...,-140deg.
  // CylinderGeometry theta maps to model angle phi as theta=phi+90
  // after rotateX(pi/2) puts the cylinder axis on model Z.
  const spans: [number, number][] = [];
  spans.push([HALF_OPEN, 12]);
  for (let i = 0; i < SLIDER_COUNT - 1; i++) {
    spans.push([-20 * (i + 1) + HALF_OPEN, -20 * i - HALF_OPEN]);
  }
  spans.push([-152, -140 - HALF_OPEN]);
  for (const [from, to] of spans) {
    const geo = new THREE.CylinderGeometry(
      R, R, Z1 - Z0, 24, 1, true,
      (from + 90) * DEG, (to - from) * DEG,
    );
    geo.rotateX(Math.PI / 2);
    geo.translate(0, 0, (Z0 + Z1) / 2);
    addMesh(geo);
  }
  // Radial side walls at each window edge (r20.8..22.75).
  for (let i = 0; i < SLIDER_COUNT; i++) {
    for (const side of [-1, 1]) {
      const phi = (-20 * i + side * HALF_OPEN) * DEG;
      const cos = Math.cos(phi);
      const sin = Math.sin(phi);
      const corners: [number, number][] = [
        [20.8, Z0], [R, Z0], [R, Z1], [20.8, Z1],
      ];
      const positions = new Float32Array(
        corners.flatMap(([r, z]) => [r * cos, r * sin, z]),
      );
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geo.setIndex([0, 1, 2, 0, 2, 3]);
      geo.computeVertexNormals();
      addMesh(geo);
    }
  }
}

// Numeral-dial detent (video "How the CURTA Works", positioning
// chapter ~10:52; CurtaWiki parts list): the 17 Ø2 balls under the
// spider spring 10004 give the positive numeral-dial positioning.
// Each ball (centre r14.52, z76.58, one per dial) is pressed down
// by a spider-spring arm (plate z77.19-77.75, centre disc r8, arms
// to r15 at the dial angles) into the dial's 10-lobe detent cam;
// as the dial turns between digits the cam lifts the ball and the
// arm flexes up, then both click back down at the next digit.
// Balls and spider spring are merged into carriage_core, so the
// motion is a vertex deformation of just those vertices, identified
// by position in carriage_core local (model mm) coordinates. This
// works for both the detail model and the lite placeholder, whose
// carriage_core keeps the same region, and needs no asset regen.
// Actual lift derived from the rev2b geometry (2026-12-30): the
// dial hub cam (10043) is a 10-lobe star, lobe-tip radius 2.406mm
// from the dial axis, notch root ~1.3mm, notch centred at the top
// at rest. The Ø2 ball centre rests 3.08mm from the dial axis
// (z76.58 vs axis z73.5); half a digit later a lobe tip passes
// under the ball, so the centre must rise to 2.406 + 1.0 (ball
// radius) = 3.406mm -- a lift of ~0.32mm. No exaggeration: at app
// zoom this is barely visible, as on the real machine.
// ?detentLift=N overrides for visual verification (like ?crankSlow=N).
const DETENT_LIFT_MM =
  Number(new URLSearchParams(window.location.search).get('detentLift')) || 0.32;
interface DetentDeform {
  attr: THREE.BufferAttribute;
  baseZ: Float32Array;
  entries: { index: number; dial: number; weight: number }[];
}
const DETENT_DIAL_ANGLES = [
  ...Array.from({ length: RESULT_DIGITS }, (_, i) => -20 * i),
  ...Array.from({ length: COUNTER_DIGITS }, (_, i) => 130 - 20 * i),
];
function collectDetentDeforms(nodes: Map<string, RigNode>): DetentDeform[] {
  const core = nodes.get('carriage_core');
  if (!core) return [];
  const ballCentres = DETENT_DIAL_ANGLES.map((deg) => {
    const t = deg * Math.PI / 180;
    return [14.52 * Math.cos(t), 14.52 * Math.sin(t), 76.58] as const;
  });
  const deforms: DetentDeform[] = [];
  for (const mesh of core.meshes) {
    const attr = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const entries: DetentDeform['entries'] = [];
    const baseZ = new Float32Array(attr.count);
    for (let i = 0; i < attr.count; i++) {
      const x = attr.getX(i); const y = attr.getY(i); const z = attr.getZ(i);
      baseZ[i] = z;
      // Ball vertices: within the Ø2 sphere of a ball centre.
      let dial = -1; let weight = 0;
      for (let d = 0; d < ballCentres.length; d++) {
        const [bx, by, bz] = ballCentres[d];
        const dist = Math.hypot(x - bx, y - by, z - bz);
        if (dist < 1.02) { dial = d; weight = 1; break; }
      }
      if (dial < 0 && z > 77.05 && z < 77.9) {
        // Spider-spring arm vertices: plate band, outside centre disc.
        const r = Math.hypot(x, y);
        if (r > 7.8 && r < 15.2) {
          const ang = Math.atan2(y, x) * 180 / Math.PI;
          let best = 1e9;
          for (let d = 0; d < DETENT_DIAL_ANGLES.length; d++) {
            let diff = Math.abs(ang - DETENT_DIAL_ANGLES[d]) % 360;
            if (diff > 180) diff = 360 - diff;
            if (diff < best) { best = diff; dial = d; }
          }
          if (best < 9) {
            const radial = Math.pow((r - 8) / 7, 1.2);
            const angular = Math.cos(best / 10 * Math.PI / 2);
            weight = radial * angular * angular;
          } else {
            dial = -1;
          }
        }
      }
      if (dial >= 0 && weight > 0.01) entries.push({ index: i, dial, weight });
    }
    if (entries.length > 0) deforms.push({ attr, baseZ, entries });
  }
  return deforms;
}

export function buildStepCurtaModel(
  onReady?: () => void,
): CurtaModelRig {
  const root = new THREE.Group();
  root.name = 'CurtaTypeI-Manifest';

  const interactables: THREE.Object3D[] = [];

  let nodes: Map<string, RigNode> | null = null;
  let disposed = false;
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];
  let liteResourceCount: { geometries: number; materials: number; textures: number } | null = null;
  let detentDeforms: DetentDeform[] = [];
  // Decimal-marker angles (deg, unwrapped past the groove screw).
  // Kept at rig level so positions survive the lite -> detail swap;
  // the extracted groups are rebuilt per model.
  const markerAngles: Record<MarkerSystem, number[]> = {
    carriage: [],
    body: [],
  };
  let markerGroups: Record<MarkerSystem, ExtractedMarker[]> = {
    carriage: [],
    body: [],
  };
  let markerDrag: {
    system: MarkerSystem;
    index: number;
    startAngles: number[];
  } | null = null;

  const setup = (
    scene: THREE.Group,
    smoothLite = false,
  ): { nodes: Map<string, RigNode>; model: THREE.Group } => {
    const model = new THREE.Group();
    model.scale.setScalar(MODEL_SCALE);
    // Centre the slider arc (model angles 0..-140deg) toward the camera.
    model.rotation.y = THREE.MathUtils.degToRad(-20);
    model.add(scene);

    // Manifest children in declaration order
    const childrenOf = new Map<string, string[]>();
    for (const [name, def] of Object.entries(MANIFEST.nodes)) {
      if (def.parent) {
        if (!childrenOf.has(def.parent)) childrenOf.set(def.parent, []);
        childrenOf.get(def.parent)!.push(name);
      }
    }

    const result = new Map<string, RigNode>();

    const assign = (obj: THREE.Object3D, name: string) => {
      const def = MANIFEST.nodes[name];
      if (!def) throw new Error(`manifest node missing: ${name}`);
      obj.name = name;
      // GLTFLoader turns multi-primitive meshes into a Group of Meshes, so
      // the mesh container is not always a Mesh. In the GLB, semantic
      // children come first and the (single) mesh container last.
      const expected = childrenOf.get(name) ?? [];
      const semanticChildren = obj.children.slice(0, expected.length);
      const meshContainers = obj.children.slice(expected.length);
      if (meshContainers.length > 1) {
        throw new Error(`tree mismatch at ${name}: ${meshContainers.length} mesh containers`);
      }
      const meshChildren: THREE.Mesh[] = [];
      meshContainers.forEach((c) =>
        c.traverse((o) => {
          if ((o as THREE.Mesh).isMesh) meshChildren.push(o as THREE.Mesh);
        }),
      );
      const mats: THREE.MeshStandardMaterial[] = [];
      meshChildren.forEach((mesh) => {
        mesh.name = `${name}__mesh`;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        geometries.push(mesh.geometry);
        const src = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        const cloned = src.map((m) => {
          const c = (m as THREE.MeshStandardMaterial).clone();
          applyFinish(c);
          c.transparent = true;
          c.opacity = 1;
          materials.push(c);
          mats.push(c);
          return c;
        });
        mesh.material = Array.isArray(mesh.material) ? cloned : cloned[0];
      });
      result.set(name, {
        obj,
        basePos: obj.position.clone(),
        baseQuat: obj.quaternion.clone(),
        explode: new THREE.Vector3(...def.explode),
        mats,
        meshes: meshChildren,
      });
      semanticChildren.forEach((child, i) => assign(child, expected[i]));
    };

    try {
      if (scene.children.length !== 1) throw new Error('expected single GLB root');
      assign(scene.children[0], 'curta');

      const semanticInteractables: THREE.Object3D[] = [];
      const addSemanticMeshes = (
        names: string[],
        data: Record<string, unknown>,
      ) => {
        names.forEach((name) => {
          const node = result.get(name);
          if (!node) throw new Error(`missing interaction node: ${name}`);
          node.meshes.forEach((mesh) => {
            mesh.userData = data;
            semanticInteractables.push(mesh);
          });
        });
      };

      addSemanticMeshes(['crank_handle', 'main_shaft'], { interactType: 'crank' });
      addSemanticMeshes(['carriage_core', 'shell_carriage'], { interactType: 'carriage' });
      addSemanticMeshes(['clear_lever'], { interactType: 'clear' });
      // Invisible annulus proxy so the clearing lever can be grabbed
      // anywhere on its ring (the ball/arm alone is a tiny target,
      // often behind the crank). It sits above the carriage top
      // (z76.8) and below the crank arm, so crank taps still win by
      // ray distance; the hub (r<9) is excluded.
      const clearProxyGeo = new THREE.RingGeometry(9, 18, 64);
      geometries.push(clearProxyGeo);
      const clearProxyMat = new THREE.MeshBasicMaterial({
        transparent: true, opacity: 0, depthWrite: false, colorWrite: false,
      });
      materials.push(clearProxyMat as unknown as THREE.MeshStandardMaterial);
      const clearProxy = new THREE.Mesh(clearProxyGeo, clearProxyMat);
      clearProxy.position.z = 82;
      clearProxy.userData = { interactType: 'clear' };
      result.get('clear_lever')!.obj.add(clearProxy);
      semanticInteractables.push(clearProxy);
      addSemanticMeshes(['reverse_lever'], { interactType: 'reverse' });
      for (let i = 0; i < SLIDER_COUNT; i++) {
        addSemanticMeshes([`lever_${i}`], { interactType: 'slider', sliderIndex: i });
        // Invisible grab proxy around the knob: the knob itself is
        // only ~4.4mm wide tangentially, a small touch target.
        // Adjacent levers sit 20deg apart (arc ~8mm at the knob
        // radius), so a 6.4mm-diameter cylinder centred on the knob
        // (radial offset +3.5mm from the pivot, z36-46 at digit 0)
        // widens the target without reaching the neighbouring
        // lever. It is a lever-node child, so it follows the
        // lever's travel and explode offset.
        const pivot = MANIFEST.nodes[`lever_${i}`].pivot;
        const radial = Math.hypot(pivot[0], pivot[1]) || 1;
        const proxyGeo = new THREE.CylinderGeometry(3.2, 3.2, 12, 12);
        proxyGeo.rotateX(Math.PI / 2); // cylinder axis Y -> model Z
        geometries.push(proxyGeo);
        const proxyMat = new THREE.MeshBasicMaterial({
          transparent: true, opacity: 0, depthWrite: false, colorWrite: false,
        });
        materials.push(proxyMat as unknown as THREE.MeshStandardMaterial);
        const proxy = new THREE.Mesh(proxyGeo, proxyMat);
        proxy.position.set(
          (pivot[0] / radial) * 3.5,
          (pivot[1] / radial) * 3.5,
          41,
        );
        proxy.userData = { interactType: 'slider', sliderIndex: i };
        result.get(`lever_${i}`)!.obj.add(proxy);
        semanticInteractables.push(proxy);
      }

      // Decimal markers: split out of their merged nodes so each
      // one can slide along its groove (see MARKER_SYSTEMS). The
      // carriage markers ride carriage_core, so carriage rotation
      // and lift carry them; the body markers ride decimal_markers
      // (whose explode offset moves them with the shell band).
      const nextMarkerGroups: Record<MarkerSystem, ExtractedMarker[]> = {
        carriage: [],
        body: [],
      };
      (Object.keys(MARKER_SYSTEMS) as MarkerSystem[]).forEach((system) => {
        const def = MARKER_SYSTEMS[system];
        const extracted = extractMarkers(
          system, result.get(def.node)!, geometries, materials,
        );
        nextMarkerGroups[system] = extracted ?? [];
        if (!extracted) return;
        if (markerAngles[system].length !== extracted.length) {
          markerAngles[system] = extracted.map((m) => m.initialAngle);
        }
        extracted.forEach((marker, index) => {
          const data = { interactType: 'marker', markerSystem: system, markerIndex: index };
          marker.proxy.userData = data;
          semanticInteractables.push(marker.proxy);
          marker.meshes.forEach((mesh) => {
            mesh.userData = data;
            semanticInteractables.push(mesh);
          });
        });
      });

      if (smoothLite) addLiteShells(result, geometries, materials, textures);
      // rev2b STEP slot walls hide the neighbouring digit on their own
      // (verified: occluders changed 37px), so only the lite lathe
      // shell, which has no slot walls, still needs the occluders.
      if (smoothLite) addSlotOccluders(result, geometries, materials);
      addPrintedMarkings(result, geometries, materials, textures, smoothLite);
      detentDeforms = collectDetentDeforms(result);
      root.add(model);
      markerGroups = nextMarkerGroups;
      interactables.length = 0;
      interactables.push(...semanticInteractables);
      return { nodes: result, model };
    } catch (err) {
      root.remove(model);
      throw err;
    }
  };

  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);

  // Lite placeholder first (embedded, no fetch), then swap in the
  // detail model when it arrives. ?placeholder=1 skips the detail
  // fetch for comparison screenshots.
  const params = new URLSearchParams(window.location.search);
  let liteModel: THREE.Group | null = null;
  Promise.resolve(decodeBase64(liteModelB64))
    .then((buffer) => loader.parseAsync(buffer, ''))
    .then((gltf) => {
      if (disposed || nodes) return; // detail already swapped in
      const lite = setup(gltf.scene, true);
      nodes = lite.nodes;
      liteModel = lite.model;
      liteResourceCount = {
        geometries: geometries.length,
        materials: materials.length,
        textures: textures.length,
      };
      onReady?.();
    })
    .catch((err) => {
      console.warn('[curta] lite model setup failed', err);
    });

  if (params.get('placeholder') !== '1') {
    fetch(CURTA_MODEL_URL)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status} for ${CURTA_MODEL_URL}`);
        return res.text();
      })
      .then((text) => decodeBase64(text))
      .then((buffer) => loader.parseAsync(buffer, ''))
      .then((gltf) => {
        if (disposed) return;
        try {
          const detail = setup(gltf.scene);
          if (liteModel) {
            root.remove(liteModel);
            if (liteResourceCount) {
              const liteGeometries = geometries.splice(0, liteResourceCount.geometries);
              const liteMaterials = materials.splice(0, liteResourceCount.materials);
              const liteTextures = textures.splice(0, liteResourceCount.textures);
              liteTextures.forEach((tex) => tex.dispose());
              liteMaterials.forEach((mat) => mat.dispose());
              liteGeometries.forEach((geo) => geo.dispose());
              liteResourceCount = null;
            }
          }
          liteModel = null;
          nodes = detail.nodes;
          onReady?.();
        } catch (err) {
          console.warn('[curta] detail model setup failed, keeping lite', err);
        }
      })
      .catch((err) => {
        console.warn('[curta] detail model load failed, keeping lite', err);
      });
  }

  // ---- Animation state ----
  let targetSliders = new Array(SLIDER_COUNT).fill(0);
  const currentSliders = new Array(SLIDER_COUNT).fill(0);
  let targetResultDigits = valueToDigits(0, RESULT_DIGITS);
  let targetCounterDigits = valueToDigits(0, COUNTER_DIGITS);
  // Unwrapped (cumulative) digit targets: dials/shafts only ever advance
  // forward, like the real machine (subtraction adds the nines' complement,
  // clearing sweeps forward to zero). Each new target digit adds the
  // forward delta (mod 10) to the cumulative value.
  const targetResultUnwrapped = new Array(RESULT_DIGITS).fill(0);
  const targetCounterUnwrapped = new Array(COUNTER_DIGITS).fill(0);
  const currentResultDigits = new Array(RESULT_DIGITS).fill(0);
  const currentCounterDigits = new Array(COUNTER_DIGITS).fill(0);
  let targetCarriagePos = 1;
  let currentCarriageStep = 0;
  let targetSubtract = false;
  let currentLift = 0;
  // Reversing lever: geometry rests in the upper (normal) position;
  // pushed down it reverses the revolution counter gearing.
  let targetReverse = false;
  let currentReverse = 0;
  let targetCutaway = 0;
  let currentCutaway = 0;
  let targetExploded = 0;
  let currentExploded = 0;
  let activeHighlight: HighlightPart = 'none';
  let highlightTime = 0;
  let crankProgress = 1;
  let crankStartAngle = 0;
  let crankAngle = 0;
  // One plan per crank turn. Digits are interpolated inside their phase
  // window as a function of crank angle; rapid presses queue turns so
  // each turn's digits stay synchronised with its own rotation.
  interface PlannedDigit extends DigitPhaseWindow {
    from: number;
    to: number;
  }
  interface PlannedCarry {
    kind: 'result' | 'counter';
    /** Column that rolled over; lever/gear sit between it and index+1. */
    index: number;
    window: CarryWindow;
  }
  interface CrankPlan {
    duration: number;
    result: PlannedDigit[];
    counter: PlannedDigit[];
    carries: PlannedCarry[];
  }
  let activePlan: CrankPlan | null = null;
  const pendingPlans: CrankPlan[] = [];
  // Clearing lever: rests on one of the two sector-boundary stops
  // (15deg / 145deg carriage-local; geometry rests at 145deg).
  // A clear is a plan like a crank turn: carriage lifted, lever
  // swept across the target sector only (full turn for both), each
  // dial driven forward as the lever passes its angular position.
  interface ClearPlan {
    seq: number;
    target: 'result' | 'counter' | 'both';
    fromAngle: number;
    arcDeg: number;
    duration: number;
    /** Per-digit from/to plus lever travel (deg) where it is driven. */
    result: { from: number; to: number; pass: number | null }[];
    counter: { from: number; to: number; pass: number | null }[];
    /** Lift amount at plan start (1 when snapping after a drag). */
    liftFrom?: number;
  }
  interface ClearDragDigit {
    from: number;
    to: number;
    /** Dial angle (deg); reps at +/-360 are checked against the
     * swept interval so a full turn in either direction passes it. */
    dial: number;
    progress: number;
  }
  interface ClearDrag {
    startAngle: number;
    angle: number;
    min: number;
    max: number;
    result: ClearDragDigit[];
    counter: ClearDragDigit[];
  }
  let clearDrag: ClearDrag | null = null;
  // Direct setting-lever drag: continuous value while held; the
  // App state only ever holds the rounded detent, so the rig owns
  // the fractional position until the release snap.
  let sliderDrag: { index: number; start: number; value: number } | null = null;
  let planSeq = 0;
  const crankSeqs: number[] = [];
  let activeClear: ClearPlan | null = null;
  const pendingClears: ClearPlan[] = [];
  let clearProgress = 1;
  let clearLeverAngle: number = CLEAR.geometryRest;
  let clearLiftAmt = 0;

  const setTargets: CurtaModelRig['setTargets'] = (params) => {
    targetSliders = params.sliders.slice(0, SLIDER_COUNT);
    const nextResultDigits = valueToDigits(params.resultValue, RESULT_DIGITS);
    const nextCounterDigits = valueToDigits(params.counterValue, COUNTER_DIGITS);
    for (let i = 0; i < RESULT_DIGITS; i++) {
      targetResultUnwrapped[i] +=
        (((nextResultDigits[i] - targetResultDigits[i]) % 10) + 10) % 10;
    }
    for (let i = 0; i < COUNTER_DIGITS; i++) {
      targetCounterUnwrapped[i] +=
        (((nextCounterDigits[i] - targetCounterDigits[i]) % 10) + 10) % 10;
    }
    targetResultDigits = nextResultDigits;
    targetCounterDigits = nextCounterDigits;
    targetCarriagePos = params.carriagePos;
    targetSubtract = params.isSubtractMode;
    targetReverse = params.counterReversed;
    targetCutaway = THREE.MathUtils.clamp(params.cutaway, 0, 1);
    targetExploded = THREE.MathUtils.clamp(params.exploded, 0, 1);
    activeHighlight = params.highlight;
  };

  const triggerCrank: CurtaModelRig['triggerCrank'] = (isSub, carryDigits, durationSec = 0.52) => {
    // setTargets for this turn has already run (effect order in
    // CurtaViewport), so the unwrapped targets include this turn.
    // Chain from the last queued plan's end so queued turns compose.
    const last = pendingPlans[pendingPlans.length - 1] ?? activePlan;
    const lastClear =
      pendingClears[pendingClears.length - 1] ?? activeClear;
    const clearIsLater =
      lastClear !== null &&
      (last === null ||
        lastClear.seq > (crankSeqs[crankSeqs.length - 1] ?? -1));
    const baseResult = clearIsLater
      ? lastClear!.result.map((d) => d.to)
      : last
        ? last.result.map((d) => d.to)
        : currentResultDigits;
    const baseCounter = clearIsLater
      ? lastClear!.counter.map((d) => d.to)
      : last
        ? last.counter.map((d) => d.to)
        : currentCounterDigits;
    // carryDigits lists columns that rolled over; the digit receiving
    // the carry is the next column. It counts as carry-only when its
    // own delta is exactly the +1 from the carry.
    const carryReceivers = new Set(carryDigits.map((i) => i + 1));
    const planDigit = (
      kind: 'result' | 'counter',
      i: number,
      from: number,
      to: number,
    ): PlannedDigit => ({
      from,
      to,
      ...digitPhaseWindow(kind, i, to - from, {
        isSubtract: isSub,
        carryOnly: kind === 'result' && carryReceivers.has(i) && to - from === 1,
      }),
    });
    // Speed up a little when turns are queued so rapid pressing does
    // not build an ever-growing backlog. ?crankSlow=N stretches the
    // turn for screenshot verification of phase/carry timing.
    const backlog = pendingPlans.length + (activePlan ? 1 : 0);
    const slow = Number(params.get('crankSlow')) || 1;
    const result = targetResultUnwrapped.map((to, i) =>
      planDigit('result', i, baseResult[i], to));
    const counter = targetCounterUnwrapped.map((to, i) =>
      planDigit('counter', i, baseCounter[i], to));
    // Carry levers: result columns come from stepCrank (borrow in
    // subtraction is complement carry, so the lever drops the same
    // way); counter carries are derived from the unwrapped counter
    // digits crossing a multiple of ten. Column 10/5 overflow has no
    // lever. Timing follows the carry pin (10019/10021): it meets
    // the lever halfway through the source digit's 9->0 step (see
    // carryWindow), with chained carries (999+1) still dropping
    // sequentially by column.
    const crossFraction = (d: PlannedDigit) => {
      const delta = d.to - d.from;
      if (delta <= 0) return 0.5;
      // Steps from `from` to reach the next multiple of ten; the pin
      // contacts halfway through that crossing step.
      const toCross = 10 - (((d.from % 10) + 10) % 10);
      return Math.min(1, (toCross - 0.5) / delta);
    };
    const carries: PlannedCarry[] = [];
    for (const i of carryDigits) {
      if (i < RESULT_DIGITS - 1) {
        carries.push({
          kind: 'result',
          index: i,
          window: carryWindow(result[i], result[i + 1], crossFraction(result[i])),
        });
      }
    }
    for (let i = 0; i < COUNTER_DIGITS - 1; i++) {
      if (Math.floor(counter[i].to / 10) > Math.floor(counter[i].from / 10)) {
        carries.push({
          kind: 'counter',
          index: i,
          window: carryWindow(counter[i], counter[i + 1], crossFraction(counter[i])),
        });
      }
    }
    const plan: CrankPlan = {
      duration: Math.max(0.2, durationSec * slow * (backlog >= 2 ? 0.65 : 1)),
      result,
      counter,
      carries,
    };
    crankSeqs.push(planSeq++);
    pendingPlans.push(plan);
  };

  const triggerClear: CurtaModelRig['triggerClear'] = (target) => {
    // setTargets has already zeroed the target register, so the
    // unwrapped targets are the plan end. Chain from the last queued
    // crank/clear plan so operations compose in press order; the
    // sweep itself waits for any active crank turn (interlock).
    const lastCrank = pendingPlans[pendingPlans.length - 1] ?? activePlan;
    const lastClear = pendingClears[pendingClears.length - 1] ?? activeClear;
    const crankIsLater =
      lastCrank !== null &&
      (lastClear === null ||
        (crankSeqs[crankSeqs.length - 1] ?? -1) > lastClear.seq);
    const baseResult = crankIsLater
      ? lastCrank!.result.map((d) => d.to)
      : lastClear
        ? lastClear.result.map((d) => d.to)
        : currentResultDigits;
    const baseCounter = crankIsLater
      ? lastCrank!.counter.map((d) => d.to)
      : lastClear
        ? lastClear.counter.map((d) => d.to)
        : currentCounterDigits;
    const fromAngle = lastClear
      ? lastClear.fromAngle + lastClear.arcDeg
      : clearLeverAngle;
    const { arcDeg } = clearSweep(target, fromAngle);
    const planDigits = (
      kind: 'result' | 'counter',
      base: number[],
      targets: number[],
      active: boolean,
    ) =>
      base.map((from, i) => ({
        from,
        to: active ? targets[i] : from,
        pass: active
          ? clearPassDistance(fromAngle, arcDeg, dialAngleDeg(kind, i))
          : null,
      }));
    const slow = Number(params.get('clearSlow')) || 1;
    pendingClears.push({
      seq: planSeq++,
      target,
      fromAngle,
      arcDeg,
      duration:
        Math.max(
          CLEAR.minDuration,
          (Math.abs(arcDeg) / 360) * CLEAR.secPerTurn,
        ) * slow,
      result: planDigits(
        'result', baseResult, targetResultUnwrapped,
        target === 'result' || target === 'both'),
      counter: planDigits(
        'counter', baseCounter, targetCounterUnwrapped,
        target === 'counter' || target === 'both'),
    });
  };


  // Direct lever drag: the user sweeps the lever by hand. Dials the
  // lever passes are driven forward to zero (ratcheted: dragging back
  // over a dial does not un-clear it); a full 360deg sweep passes
  // every dial and clears both registers. On release the lever does
  // not fall back to the stop it came from: once the drag is
  // intentional (a few degrees), it advances in the drag direction
  // to the next sector-boundary stop (the carriage only drops
  // there), clearing every dial in that sector. The stops are
  // 130deg/230deg apart, so this "complete the sweep" advance is
  // the half-turn-ish motion the user asked for, landed exactly on
  // a stop. A barely-moved release (< threshold, tap-like jitter
  // that still counted as moved) snaps to the nearest stop.
  // Dial-angle representatives near an unwrapped lever angle. The
  // lever angle accumulates a turn per clear, so fixed reps at
  // dial-360/dial/dial+360 fall outside the swept interval after a
  // few clears and passed dials stop counting as cleared.
  const dialRepsNear = (dial: number, nearAngle: number): number[] => {
    const k0 = Math.round((nearAngle - dial) / 360);
    return [dial + 360 * (k0 - 1), dial + 360 * k0, dial + 360 * (k0 + 1)];
  };
  // Wrap a settled lever angle back to [0, 360) so it does not
  // accumulate turns indefinitely (visual pose is unchanged: the
  // stops are 15/145deg modulo 360).
  const normalizeClearAngle = (angle: number): number =>
    ((angle % 360) + 360) % 360;

  const dragDigits = (
    kind: 'result' | 'counter',
    targets: number[],
  ): ClearDragDigit[] =>
    targets.map((from, i) => {
      const dial = dialAngleDeg(kind, i);
      const delta = ((10 - (((Math.round(from) % 10) + 10) % 10)) % 10);
      return { from, to: from + delta, dial, progress: 0 };
    });

  const beginClearDrag: CurtaModelRig['beginClearDrag'] = () => {
    if (!nodes || clearDrag) return false;
    // Grabbing the lever while a crank/clear animation is still
    // running fast-forwards that animation to its end instead of
    // refusing the grab (which let OrbitControls steal the gesture
    // and rotate the camera, so the counter never cleared).
    if (activePlan || activeClear ||
        pendingPlans.length > 0 || pendingClears.length > 0) {
      const turns = pendingPlans.length + (activePlan ? 1 : 0);
      if (turns > 0) crankAngle -= turns * Math.PI * 2;
      const lastClear =
        pendingClears[pendingClears.length - 1] ?? activeClear;
      if (lastClear) {
        clearLeverAngle = lastClear.fromAngle + lastClear.arcDeg;
      }
      activePlan = null;
      activeClear = null;
      pendingPlans.length = 0;
      pendingClears.length = 0;
      crankSeqs.length = 0;
      clearLiftAmt = 0;
    }
    clearLeverAngle = normalizeClearAngle(clearLeverAngle);
    // Settle any residual damping so drag starts from exact digits.
    targetResultUnwrapped.forEach((v, i) => (currentResultDigits[i] = v));
    targetCounterUnwrapped.forEach((v, i) => (currentCounterDigits[i] = v));
    clearDrag = {
      startAngle: clearLeverAngle,
      angle: clearLeverAngle,
      min: clearLeverAngle,
      max: clearLeverAngle,
      result: dragDigits('result', targetResultUnwrapped),
      counter: dragDigits('counter', targetCounterUnwrapped),
    };
    return true;
  };

  const dragClearBy: CurtaModelRig['dragClearBy'] = (deltaDeg) => {
    if (!clearDrag) return;
    const angle = THREE.MathUtils.clamp(
      clearDrag.startAngle + deltaDeg,
      clearDrag.startAngle - 360,
      clearDrag.startAngle + 360,
    );
    clearDrag.angle = angle;
    clearDrag.min = Math.min(clearDrag.min, angle);
    clearDrag.max = Math.max(clearDrag.max, angle);
    for (const d of [...clearDrag.result, ...clearDrag.counter]) {
      for (const rep of dialRepsNear(d.dial, angle)) {
        if (rep < clearDrag.min || rep > clearDrag.max) continue;
        const overshoot = Math.max(clearDrag.max - rep, rep - clearDrag.min);
        d.progress = Math.max(
          d.progress, smoothstep(overshoot / CLEAR.digitSpanDeg));
      }
    }
  };

  const endClearDrag: CurtaModelRig['endClearDrag'] = () => {
    if (!clearDrag) return null;
    const drag = clearDrag;
    clearDrag = null;
    // Release target: advance to the next stop in the drag
    // direction (first stop at or beyond the release angle), so a
    // short sweep still completes its sector instead of falling
    // back to the start stop with nothing cleared (the first
    // counter dial sits 15deg from the 145deg stop). Dragging past
    // a stop continues to the following one, so a near-full turn
    // completes the full turn and clears both registers.
    const snapAngle = clearReleaseSnapAngle(drag.startAngle, drag.angle);
    const arcDeg = snapAngle - drag.angle;
    const lo = Math.min(drag.min, snapAngle);
    const hi = Math.max(drag.max, snapAngle);
    const planDigits = (
      digits: ClearDragDigit[],
      current: number[],
      targets: number[],
    ) =>
      digits.map((d, i) => {
        const reps = dialRepsNear(d.dial, drag.angle);
        const cleared = reps.some((rep) => rep >= lo && rep <= hi);
        if (!cleared) return { from: current[i], to: targets[i], pass: null };
        const snapRep = reps.find(
          (rep) =>
            rep >= Math.min(drag.angle, snapAngle) &&
            rep <= Math.max(drag.angle, snapAngle),
        );
        const pass =
          arcDeg !== 0 && snapRep !== undefined
            ? Math.abs(snapRep - drag.angle)
            : 0;
        return { from: current[i], to: d.to, pass };
      });
    const result = planDigits(drag.result, currentResultDigits, targetResultUnwrapped);
    const counter = planDigits(drag.counter, currentCounterDigits, targetCounterUnwrapped);
    const slow = Number(params.get('clearSlow')) || 1;
    const snapDurationSec =
      Math.max(0.3, (Math.abs(arcDeg) / 360) * CLEAR.secPerTurn) * slow;
    pendingClears.push({
      seq: planSeq++,
      target: 'both',
      fromAngle: drag.angle,
      arcDeg,
      duration: snapDurationSec,
      result,
      counter,
      liftFrom: 1,
    });
    const remaining = (
      digits: ClearDragDigit[],
      targetDigits: number[],
    ) =>
      digits.reduce(
        (sum, d, i) =>
          sum +
            (dialRepsNear(d.dial, drag.angle).some(
              (rep) => rep >= lo && rep <= hi,
            )
              ? 0
              : targetDigits[i]) *
              10 ** i,
        0,
      );
    return {
      resultValue: remaining(drag.result, targetResultDigits),
      counterValue: remaining(drag.counter, targetCounterDigits),
      snapDurationSec,
    };
  };

  const cancelClearDrag: CurtaModelRig['cancelClearDrag'] = () => {
    if (!clearDrag) return;
    clearLeverAngle = clearDrag.startAngle;
    clearDrag.result.forEach((d, i) => (currentResultDigits[i] = d.from));
    clearDrag.counter.forEach((d, i) => (currentCounterDigits[i] = d.from));
    clearDrag = null;
  };

  const beginSliderDrag: CurtaModelRig['beginSliderDrag'] = (index, startValue) => {
    if (!nodes || sliderDrag || clearDrag || markerDrag) return false;
    if (index < 0 || index >= SLIDER_COUNT) return false;
    const start = THREE.MathUtils.clamp(Math.round(startValue), 0, 9);
    sliderDrag = { index, start, value: start };
    return true;
  };

  const dragSliderTo: CurtaModelRig['dragSliderTo'] = (value) => {
    if (!sliderDrag) return;
    sliderDrag.value = THREE.MathUtils.clamp(value, 0, 9);
  };

  const endSliderDrag: CurtaModelRig['endSliderDrag'] = () => {
    if (!sliderDrag) return null;
    const snapped = THREE.MathUtils.clamp(Math.round(sliderDrag.value), 0, 9);
    // Aim the damping at the detent right away so the lever snaps
    // there even before the App state round-trips through
    // setTargets.
    targetSliders[sliderDrag.index] = snapped;
    sliderDrag = null;
    return snapped;
  };

  const cancelSliderDrag: CurtaModelRig['cancelSliderDrag'] = () => {
    if (!sliderDrag) return null;
    const { index, start } = sliderDrag;
    targetSliders[index] = start;
    sliderDrag = null;
    return start;
  };

  const beginMarkerDrag: CurtaModelRig['beginMarkerDrag'] = (system, index) => {
    if (!nodes || markerDrag || sliderDrag || clearDrag) return false;
    // Exploded, the body markers sit offset from their groove (and
    // the carriage shell lifts away), so sliding makes no sense.
    if (currentExploded > 0.05 || targetExploded > 0.05) return false;
    if (index < 0 || index >= markerAngles[system].length) return false;
    markerDrag = { system, index, startAngles: markerAngles[system].slice() };
    return true;
  };

  const dragMarkerBy: CurtaModelRig['dragMarkerBy'] = (deltaDeg) => {
    if (!markerDrag) return;
    const { system, index, startAngles } = markerDrag;
    const def = MARKER_SYSTEMS[system];
    const lo = def.barrierDeg + def.marginDeg;
    const hi = def.barrierDeg + 360 - def.marginDeg;
    const pos = markerAngles[system].slice();
    pos[index] = startAngles[index] + deltaDeg;
    // Push neighbours ahead of the dragged marker, then compress
    // the pushed cluster against the screw at either end. Order
    // never changes and markers never overlap.
    for (let j = index + 1; j < pos.length; j++) {
      pos[j] = Math.max(pos[j], pos[j - 1] + def.gapDeg);
    }
    for (let j = index - 1; j >= 0; j--) {
      pos[j] = Math.min(pos[j], pos[j + 1] - def.gapDeg);
    }
    if (pos[pos.length - 1] > hi) {
      pos[pos.length - 1] = hi;
      for (let j = pos.length - 2; j >= 0; j--) {
        pos[j] = Math.min(pos[j], pos[j + 1] - def.gapDeg);
      }
    }
    if (pos[0] < lo) {
      pos[0] = lo;
      for (let j = 1; j < pos.length; j++) {
        pos[j] = Math.max(pos[j], pos[j - 1] + def.gapDeg);
      }
    }
    markerAngles[system] = pos;
  };

  const endMarkerDrag: CurtaModelRig['endMarkerDrag'] = () => {
    markerDrag = null;
  };

  const cancelMarkerDrag: CurtaModelRig['cancelMarkerDrag'] = () => {
    if (!markerDrag) return;
    markerAngles[markerDrag.system] = markerDrag.startAngles;
    markerDrag = null;
  };

  const markerPointerAngle: CurtaModelRig['markerPointerAngle'] = (
    system,
    worldPoint,
  ) => {
    const node = nodes?.get(MARKER_SYSTEMS[system].node);
    if (!node) return null;
    node.obj.updateWorldMatrix(true, false);
    const local = node.obj.worldToLocal(worldPoint.clone());
    return Math.atan2(local.y, local.x) / DEG;
  };

  const getMarkerAngles: CurtaModelRig['getMarkerAngles'] = () => ({
    carriage: markerAngles.carriage.slice(),
    body: markerAngles.body.slice(),
  });

  const markerWorldPosition: CurtaModelRig['markerWorldPosition'] = (
    system,
    index,
  ) => {
    const marker = markerGroups[system][index];
    if (!marker) return null;
    marker.proxy.updateWorldMatrix(true, false);
    return marker.proxy.getWorldPosition(new THREE.Vector3());
  };

  const clearPointerAngle: CurtaModelRig['clearPointerAngle'] = (worldPoint) => {
    const lever = nodes?.get('clear_lever');
    if (!lever?.obj.parent) return null;
    lever.obj.parent.updateWorldMatrix(true, false);
    const local = lever.obj.parent.worldToLocal(worldPoint.clone());
    return Math.atan2(local.y, local.x) / DEG;
  };

  // Damp toward the unwrapped target. The target only ever increases, so
  // the dial/shaft rotation is always forward (never the shortest path back).
  const dampDigit = (current: number, target: number, lambda: number, dt: number) =>
    current + (target - current) * (1 - Math.exp(-lambda * dt));

  const _black = new THREE.Color(0x000000);
  const _gold = new THREE.Color(0x6e4e18);
  const _axis = new THREE.Vector3();
  const _quat = new THREE.Quaternion();
  const DEG = Math.PI / 180;

  const update: CurtaModelRig['update'] = (dt) => {
    const safeDt = Math.min(dt, 0.05);
    if (!nodes) return { moving: false, mechanismMoving: false };
    let moving = false;
    const n = (name: string) => nodes!.get(name)!;

    for (let i = 0; i < SLIDER_COUNT; i++) {
      if (sliderDrag && sliderDrag.index === i) {
        // Held by hand: follow the pointer exactly (fractional
        // detent positions included) instead of damping.
        currentSliders[i] = sliderDrag.value;
        moving = true;
        continue;
      }
      currentSliders[i] = THREE.MathUtils.damp(currentSliders[i], targetSliders[i], 16, safeDt);
      if (Math.abs(currentSliders[i] - targetSliders[i]) > 0.004) moving = true;
    }
    if (!activePlan && !activeClear) {
      const nextCrankSeq = crankSeqs[0];
      const nextClear = pendingClears[0];
      if (
        nextClear &&
        (nextCrankSeq === undefined || nextClear.seq < nextCrankSeq)
      ) {
        activeClear = pendingClears.shift()!;
        clearProgress = 0;
      } else if (pendingPlans.length > 0) {
        activePlan = pendingPlans.shift()!;
        crankSeqs.shift();
        crankProgress = 0;
        crankStartAngle = crankAngle;
      }
    }
    // Advance the crank first: digit positions are a function of the
    // crank angle fraction (eased), so they inherit its easing.
    let crankFraction: number | null = null;
    if (activePlan) {
      moving = true;
      crankProgress = Math.min(1, crankProgress + safeDt / activePlan.duration);
      crankFraction =
        crankProgress < 0.5
          ? 4 * crankProgress ** 3
          : 1 - Math.pow(-2 * crankProgress + 2, 3) / 2;
      crankAngle = crankStartAngle - crankFraction * Math.PI * 2; // degPerTurn -360
    }

    if (clearDrag) {
      moving = true;
      clearLeverAngle = clearDrag.angle;
      clearLiftAmt = THREE.MathUtils.damp(clearLiftAmt, 1, 10, safeDt);
      const applyDrag = (digits: number[], planned: ClearDragDigit[]) => {
        planned.forEach((d, i) => {
          digits[i] = d.from + (d.to - d.from) * d.progress;
        });
      };
      applyDrag(currentResultDigits, clearDrag.result);
      applyDrag(currentCounterDigits, clearDrag.counter);
    } else if (activePlan && crankFraction !== null) {
      const applyPlan = (digits: number[], planned: PlannedDigit[]) => {
        for (let i = 0; i < planned.length; i++) {
          const p = planned[i];
          const t = smoothstep((crankFraction! - p.start) / (p.end - p.start));
          // from <= to always (forward-only targets): never reverses.
          digits[i] = p.from + (p.to - p.from) * t;
        }
      };
      applyPlan(currentResultDigits, activePlan.result);
      applyPlan(currentCounterDigits, activePlan.counter);
      if (crankProgress >= 1) {
        // Snap exactly to the plan end; the next queued plan (crank
        // or clear) starts on the following frame.
        activePlan.result.forEach((p, i) => (currentResultDigits[i] = p.to));
        activePlan.counter.forEach((p, i) => (currentCounterDigits[i] = p.to));
        activePlan = null;
      }
    } else if (activeClear) {
      // Clearing sweep: carriage raised, lever travels its arc and
      // each dial is driven forward to zero as the lever passes its
      // angular position. The other register is untouched.
      moving = true;
      clearProgress = Math.min(
        1, clearProgress + safeDt / activeClear.duration);
      const ease =
        clearProgress < 0.5
          ? 4 * clearProgress ** 3
          : 1 - Math.pow(-2 * clearProgress + 2, 3) / 2;
      const travel = ease * Math.abs(activeClear.arcDeg);
      clearLeverAngle =
        activeClear.fromAngle + Math.sign(activeClear.arcDeg) * travel;
      clearLiftAmt = Math.max(
        Math.min(
          smoothstep(clearProgress / CLEAR.liftSpan),
          smoothstep((1 - clearProgress) / CLEAR.liftSpan),
        ),
        (activeClear.liftFrom ?? 0) *
          smoothstep((1 - clearProgress) / CLEAR.liftSpan),
      );
      const applyClear = (
        digits: number[],
        planned: ClearPlan['result'],
      ) => {
        for (let i = 0; i < planned.length; i++) {
          const d = planned[i];
          if (d.pass === null) continue;
          const t = smoothstep(
            (travel - d.pass) / CLEAR.digitSpanDeg);
          digits[i] = d.from + (d.to - d.from) * t;
        }
      };
      applyClear(currentResultDigits, activeClear.result);
      applyClear(currentCounterDigits, activeClear.counter);
      if (clearProgress >= 1) {
        activeClear.result.forEach((d, i) => (currentResultDigits[i] = d.to));
        activeClear.counter.forEach((d, i) => (currentCounterDigits[i] = d.to));
        // Settled on a stop: wrap to [0, 360) so repeated clears
        // do not accumulate turns (see clearReleaseSnapAngle).
        clearLeverAngle = normalizeClearAngle(
          activeClear.fromAngle + activeClear.arcDeg);
        clearLiftAmt = 0;
        activeClear = null;
      }
    } else {
      // Non-crank changes (learning presets, initial state): smooth
      // forward damp toward the unwrapped target. Registers with a
      // queued clear are held so dials wait for the lever.
      const holdResult = pendingClears.some(
        (c) => c.target === 'result' || c.target === 'both');
      const holdCounter = pendingClears.some(
        (c) => c.target === 'counter' || c.target === 'both');
      if (!holdResult) {
        for (let i = 0; i < RESULT_DIGITS; i++) {
          const next = dampDigit(currentResultDigits[i], targetResultUnwrapped[i], 10, safeDt);
          if (Math.abs(next - currentResultDigits[i]) > 0.002) moving = true;
          currentResultDigits[i] = next;
        }
      }
      if (!holdCounter) {
        for (let i = 0; i < COUNTER_DIGITS; i++) {
          const next = dampDigit(currentCounterDigits[i], targetCounterUnwrapped[i], 10, safeDt);
          if (Math.abs(next - currentCounterDigits[i]) > 0.002) moving = true;
          currentCounterDigits[i] = next;
        }
      }
      if (pendingClears.length > 0 || pendingPlans.length > 0) moving = true;
      if (clearLiftAmt > 0.001) {
        clearLiftAmt = THREE.MathUtils.damp(clearLiftAmt, 0, 10, safeDt);
        moving = true;
      } else {
        clearLiftAmt = 0;
      }
    }

    const liftTarget = targetSubtract ? 1 : 0;
    currentLift = THREE.MathUtils.damp(currentLift, liftTarget, 14, safeDt);
    if (Math.abs(currentLift - liftTarget) > 0.003) moving = true;

    const reverseTarget = targetReverse ? 1 : 0;
    currentReverse = THREE.MathUtils.damp(currentReverse, reverseTarget, 14, safeDt);
    if (Math.abs(currentReverse - reverseTarget) > 0.003) moving = true;

    const targetStep = targetCarriagePos - 1;
    currentCarriageStep = THREE.MathUtils.damp(currentCarriageStep, targetStep, 11, safeDt);
    if (Math.abs(currentCarriageStep - targetStep) > 0.002) moving = true;
    // Carriage lifts while it is between steps
    const carriageLift = Math.min(1, Math.abs(targetStep - currentCarriageStep) * 2);

    currentCutaway = THREE.MathUtils.damp(currentCutaway, targetCutaway, 8, safeDt);
    if (Math.abs(currentCutaway - targetCutaway) > 0.003) moving = true;
    currentExploded = THREE.MathUtils.damp(currentExploded, targetExploded, 8, safeDt);
    if (Math.abs(currentExploded - targetExploded) > 0.003) moving = true;

    // Reset every node to pivot + explode offset, then apply motions
    const ef = currentExploded * EXPLODE_FACTOR;
    nodes.forEach((node, name) => {
      const keepShell = name === 'shell_body' && SHELL_EXPLODE !== 'move';
      node.obj.position.copy(node.basePos)
        .addScaledVector(node.explode, keepShell ? 0 : ef);
      node.obj.quaternion.copy(node.baseQuat);
    });

    // Crank: lift (subtract) + rotation; drum/shaft/handle are children
    n('crank_lift').obj.position.z += currentLift * 3.0;
    n('crank_rot').obj.rotation.z = crankAngle;

    // Bottom zero-positioning / anti-reverse mechanism (user CAD,
    // 2026-12-30). Part 10111 is one piece: hub (r5, z6-11), lower
    // smooth disc (r11.5, z11.3-12.8, groove at 0deg, bottom r~10.6)
    // and upper serrated disc (r11, z13.3-14.3, ~170 teeth, depth
    // 0.2mm, wide recess at 144-157deg). Cross pin 10148 through the
    // hub drives it 1:1 with the crank (groove back at the roller
    // after exactly one turn), but it must NOT follow the subtract
    // lift: lifting 3mm would drive the serrated disc into the fixed
    // plate 10077 (plate z15-18). The main shaft and pin slide in
    // the hub slot instead, so bottom_rot is a curta child driven
    // by crankAngle only, with no lift.
    const bottomRot = nodes.get('bottom_rot');
    if (bottomRot) bottomRot.obj.rotation.z = crankAngle;
    // Angular distance from the rest (zero) position, 0..180deg.
    const turnDeg = ((-crankAngle / DEG) % 360 + 360) % 360;
    const fromRest = Math.min(turnDeg, 360 - turnDeg);
    const ramp = (x: number) => {
      const t = THREE.MathUtils.clamp(x, 0, 1);
      return t * t * (3 - 2 * t);
    };
    // Zero-position roller lever (arm 10114, roller 10112, screw
    // 2037, washer 2074, boss 10125) pivots on the fixed post
    // 10116/knob 10115 at (13.5, 11.2). At rest the roller (centre
    // (14.09, 0), r3.5, inner edge x10.59) sits in the groove
    // (bottom r~10.6); riding the disc edge (r11.5) pushes it out
    // 0.9mm, i.e. 4.6deg of lever swing (11.18mm radial per radian
    // about the pivot). It climbs out over the first ~12deg of the
    // turn and drops back in ("pitatto") over the last ~12deg.
    const roller = nodes.get('bottom_roller');
    if (roller) {
      roller.obj.rotation.z = 4.6 * DEG * ramp((fromRest - 2) / 10);
    }
    // Anti-reverse pawl (arm 10113 + boss 10121) pivots on the fixed
    // post 10059 at (-17.23, 3.04); its tip (-9.58, 5.68, r11.14)
    // rests in the serrated disc's wide recess (144-157deg) and is
    // pushed out by the teeth (depth 0.2mm, pitch ~2.12deg) during
    // the turn: ~1.4deg mean swing plus a small tooth ripple.
    const pawl = nodes.get('bottom_pawl');
    if (pawl) {
      const toothPhase = turnDeg / 2.12;
      const ripple = toothPhase - Math.floor(toothPhase);
      pawl.obj.rotation.z =
        (1.4 + 0.6 * ripple) * DEG * ramp((fromRest - 4) / 9);
    }

    // Reversing lever slides down ~3.5mm into the reverse position
    // (travel estimated; the STEP geometry is the upper position).
    // The black block/knob (10066), reversing plate (10067) and
    // black collar (10138, on top of the plate) move together
    // (user, 2026-12-31); the shaft (10065), sleeve (10137) and
    // brass hex nut (90690A113, on the shaft above the frame plate)
    // are the separate fixed reverse_fixed node and must not follow.
    // The other six brass nuts cap the frame pillars 10064 (body).
    // The plate (z48.4-49.9, spanning the counter sector) contacts
    // the lower count-gear-I assemblies on all six counter shafts
    // (10038 ring z48.9-49.4, centred in the plate thickness), so
    // they lower by the same travel: counter 10^1-10^5 carry
    // 10140/10141/10038, counter 10^0 carries
    // 10020/10041/10038x3/10042x2. The upper count-gear-II/lock
    // assemblies (carry_gear_*, 10053/10049) do not follow; their
    // only drop is the 0.9mm tens-carry drop below, on different
    // parts, so the two never stack. Gear nodes are children of
    // the counter shafts, so they keep rotating with them; in the
    // lite placeholder they are empty.
    n('reverse_lever').obj.position.z -= currentReverse * REVERSE_DROP_MM;
    for (const name of REVERSE_GEARS) {
      const gear = nodes.get(name);
      if (gear) gear.obj.position.z -= currentReverse * REVERSE_DROP_MM;
    }

    // Carriage: lift while shifting or while the clearing lever
    // sweeps (it only snaps down with the lever on a stop), plus
    // 20deg per carriage step. Lever angle is carriage-local, so
    // clearing works the same at any carriage position.
    n('carriage_lift').obj.position.z += Math.max(
      carriageLift * 4.0, clearLiftAmt * CLEAR.liftMm);
    n('carriage_rot').obj.rotation.z = currentCarriageStep * 20 * DEG;
    n('clear_lever').obj.rotation.z =
      (clearLeverAngle - CLEAR.geometryRest) * DEG;

    // Decimal markers slide along their groove: rotate each
    // extracted group about the axis by its offset from the
    // modelled position. The groups ride carriage_core /
    // decimal_markers, so carriage rotation, lift and explode
    // offsets carry them along.
    (Object.keys(MARKER_SYSTEMS) as MarkerSystem[]).forEach((system) => {
      markerGroups[system].forEach((marker, i) => {
        marker.group.rotation.z =
          (markerAngles[system][i] - marker.initialAngle) * DEG;
      });
    });
    if (markerDrag) moving = true;

    // Sliders: lever + setting gear translate, register drum rotates.
    // Travel 2.0mm/digit (was 2.55, user report 2026-12-30: at 8/9
    // the knob fell below the slot). Measured on the model: knob
    // (10057 outer part) z38.5-44.9 at digit 0, top just under the
    // setting drum (z44.8-49.8); slot bottom edge in shell 10002 at
    // z20.34. Fitting the knob bottom to the slot bottom at digit 9
    // gives (38.5-20.34)/9 = 2.02mm/digit, matching the stepped
    // drum's 2.0mm tooth-layer period; the setting gear then stays
    // on the drum (centre z41.8 at 0, z23.8 at 9, drum z21-47)
    // instead of dropping below it. No base offset: digit 0 is the
    // STEP position.
    for (let i = 0; i < SLIDER_COUNT; i++) {
      const d = currentSliders[i];
      n(`lever_${i}`).obj.position.z += -2.0 * d;
      n(`setgear_${i}`).obj.position.z += -2.0 * d;
      n(`regdrum_${i}`).obj.rotation.z = 36 * DEG * d;
    }

    // Transmission shafts + numeral dials
    const applyRegister = (
      kind: 'result' | 'counter',
      digits: number[],
      count: number,
    ) => {
      for (let i = 0; i < count; i++) {
        // +36: external meshing with the stepped drum reverses direction,
        // so the shaft turns counter-clockwise (top view) as digits advance.
        n(`shaft_${kind}_${i}`).obj.rotation.z = 36 * DEG * digits[i];
        const dial = n(`dial_${kind}_${i}`);
        const axis = MANIFEST.nodes[`dial_${kind}_${i}`].motion!.axis;
        _axis.set(axis[0], axis[1], axis[2]).normalize();
        _quat.setFromAxisAngle(_axis, 36 * DEG * digits[i]);
        dial.obj.quaternion.copy(_quat);
      }
    };
    applyRegister('result', currentResultDigits, RESULT_DIGITS);
    applyRegister('counter', currentCounterDigits, COUNTER_DIGITS);

    // Detent balls + spider spring: lift peaks halfway between
    // digits (ball riding the cam lobe, arm flexed) and clicks back
    // to zero at each digit. Driven by the same unwrapped digit
    // values as the dials, so crank, carry, clear sweep/drag and
    // learning presets all move the balls in sync.
    if (detentDeforms.length > 0) {
      const lifts = [...currentResultDigits, ...currentCounterDigits].map((d) => {
        const frac = d - Math.floor(d);
        const s = Math.sin(Math.PI * frac);
        return DETENT_LIFT_MM * s * s;
      });
      for (const deform of detentDeforms) {
        for (const e of deform.entries) {
          deform.attr.setZ(e.index, deform.baseZ[e.index] + lifts[e.dial] * e.weight);
        }
        deform.attr.needsUpdate = true;
      }
    }

    // Tens-carry levers + count/lock gears: drop while the receiving
    // digit is driven, cam-returned late in the turn. Lever nodes are
    // children of carry_mech (springs/bearing blocks stay static);
    // gear nodes are children of the receiving shaft, so they rotate
    // with it. In the lite placeholder these nodes are empty.
    if (activePlan && crankFraction !== null) {
      for (const c of activePlan.carries) {
        const amt = carryDropAmount(c.window, crankFraction);
        if (amt <= 0) continue;
        const lever = nodes.get(`carry_lever_${c.kind}_${c.index}`);
        if (lever) lever.obj.position.z -= CARRY.leverDropMm * amt;
        const gear = nodes.get(`carry_gear_${c.kind}_${c.index}`);
        if (gear) gear.obj.position.z -= CARRY.gearDropMm * amt;
      }
    }

    // Xray: fade shells
    const shellOpacity = THREE.MathUtils.lerp(1, 0.13, currentCutaway);
    for (const name of ['shell_body', 'shell_carriage']) {
      let opacity = shellOpacity;
      if (name === 'shell_body' && SHELL_EXPLODE === 'hide') {
        opacity *= 1 - THREE.MathUtils.clamp(currentExploded * 2, 0, 1);
      } else if (name === 'shell_body' && SHELL_EXPLODE === 'ghost') {
        opacity *= THREE.MathUtils.lerp(1, 0.15, currentExploded);
      }
      n(name).obj.visible = opacity > 0.01;
      n(name).mats.forEach((m) => {
        m.opacity = opacity;
        m.depthWrite = opacity > 0.85;
      });
    }

    // Learning highlight
    highlightTime += safeDt;
    const glow = activeHighlight !== 'none' ? 0.65 + Math.sin(highlightTime * 2.2) * 0.15 : 0;
    const lit = new Set(HIGHLIGHT_NODES[activeHighlight] ?? []);
    nodes.forEach((node, name) => {
      node.mats.forEach((m) => {
        if (lit.has(name)) m.emissive.copy(_gold).multiplyScalar(glow * 0.55);
        else m.emissive.copy(_black);
      });
    });
    // The highlight pulse animates forever in learning mode; it must
    // keep frames coming without counting as mechanism motion, or
    // the interlock's settled signal never fires after a demo.
    const mechanismMoving = moving;
    if (activeHighlight !== 'none') moving = true;

    return { moving, mechanismMoving };
  };

  const dispose = (): void => {
    disposed = true;
    textures.forEach((tex) => tex.dispose());
    geometries.forEach((geo) => geo.dispose());
    materials.forEach((m) => m.dispose());
  };

  return { root, interactables, triggerCrank, triggerClear, beginClearDrag, dragClearBy, endClearDrag, cancelClearDrag, clearPointerAngle, beginSliderDrag, dragSliderTo, endSliderDrag, cancelSliderDrag, beginMarkerDrag, dragMarkerBy, endMarkerDrag, cancelMarkerDrag, markerPointerAngle, getMarkerAngles, markerWorldPosition, setTargets, update, dispose };
}
