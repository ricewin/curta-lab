import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { buildCurtaModel, type CurtaModelRig } from './curtaModel';
import {
  COUNTER_DIGITS,
  RESULT_DIGITS,
  SLIDER_COUNT,
  valueToDigits,
} from './curtaMath';
import type { CurtaTexturePack } from './textures';
import type { HighlightPart } from '../types/curta';
// Semantic-rig Curta asset derived from Darren Lee's GrabCAD model
// (permission granted; see README credit): ~537k tris, 2.0MB GLB
// (meshopt + quantization, normals included) + JSON manifest describing
// the node tree, pivots, motions, explode offsets and learning groups.
// Nodes are matched to the manifest by tree shape (DFS order) with a
// mismatch guard; pivots in the GLB match the manifest.
// The model lives in public/models/ as base64 text and is fetched lazily
// so it stays out of the initial JS bundle; the procedural model is shown
// until it arrives (and remains as fallback if the fetch fails). Base64
// text is used because the repository update path only accepts UTF-8.
import manifestJson from '../assets/curta.manifest.json';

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

const HIGHLIGHT_NODES: Record<string, string[]> = {
  drum: ['drum', 'drum_upper', 'carry_mech'],
  sliders: [
    ...Array.from({ length: SLIDER_COUNT }, (_, i) => `lever_${i}`),
    ...Array.from({ length: SLIDER_COUNT }, (_, i) => `regdrum_${i}`),
  ],
  crank: ['crank_handle', 'main_shaft'],
  carriage: ['carriage_core', 'shell_carriage'],
  registers: [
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
}

export function buildStepCurtaModel(
  textures: CurtaTexturePack,
  onReady?: () => void,
): CurtaModelRig {
  const root = new THREE.Group();
  root.name = 'CurtaTypeI-Manifest';

  const fallback = buildCurtaModel(textures);
  root.add(fallback.root);
  const interactables: THREE.Object3D[] = [...fallback.interactables];

  let nodes: Map<string, RigNode> | null = null;
  let disposed = false;
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const setup = (scene: THREE.Group): Map<string, RigNode> => {
    const model = new THREE.Group();
    model.scale.setScalar(MODEL_SCALE);
    // Centre the slider arc (model angles 0..-140deg) toward the camera.
    model.rotation.y = THREE.MathUtils.degToRad(-20);
    model.add(scene);
    root.add(model);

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
      });
      semanticChildren.forEach((child, i) => assign(child, expected[i]));
    };

    if (scene.children.length !== 1) throw new Error('expected single GLB root');
    assign(scene.children[0], 'curta');

    // Tap proxies (same layout as the previous rig; model units, not mm)
    const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
    materials.push(proxyMat);
    const proxyRoot = new THREE.Group();
    proxyRoot.rotation.y = model.rotation.y;
    root.add(proxyRoot);
    const proxies: THREE.Object3D[] = [];
    const addProxy = (
      geo: THREE.BufferGeometry,
      pos: [number, number, number],
      data: Record<string, unknown>,
    ) => {
      geometries.push(geo);
      const mesh = new THREE.Mesh(geo, proxyMat);
      mesh.position.set(...pos);
      mesh.userData = data;
      proxyRoot.add(mesh);
      proxies.push(mesh);
      return mesh;
    };
    addProxy(new THREE.CylinderGeometry(0.82, 0.82, 1.0, 20), [0, 3.78, 0], {
      interactType: 'crank',
    });
    addProxy(new THREE.CylinderGeometry(1.14, 1.14, 0.8, 28), [0, 2.92, 0], {
      interactType: 'carriage',
    });
    // Clearing lever ring centre ~ model (-16.7, 15.5, 82.6)mm -> (x, z, -y)
    addProxy(
      new THREE.BoxGeometry(1.1, 0.3, 0.7),
      [-16.7 * MM, 82.6 * MM, -15.5 * MM],
      { interactType: 'clear' },
    );
    for (let i = 0; i < SLIDER_COUNT; i++) {
      const pivot = MANIFEST.nodes[`lever_${i}`].pivot;
      addProxy(
        new THREE.BoxGeometry(0.3, 0.9, 0.3),
        [pivot[0] * MM, 40.6 * MM, -pivot[1] * MM],
        { interactType: 'slider', sliderIndex: i },
      );
    }
    interactables.length = 0;
    interactables.push(...proxies);

    return result;
  };

  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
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
        nodes = setup(gltf.scene);
        root.remove(fallback.root);
        onReady?.();
      } catch (err) {
        console.warn('[curta] manifest model setup failed, keeping procedural', err);
        nodes = null;
      }
    })
    .catch((err) => {
      console.warn('[curta] manifest model load failed, keeping procedural', err);
    });

  // ---- Animation state ----
  let targetSliders = new Array(SLIDER_COUNT).fill(0);
  const currentSliders = new Array(SLIDER_COUNT).fill(0);
  let targetResultDigits = valueToDigits(0, RESULT_DIGITS);
  let targetCounterDigits = valueToDigits(0, COUNTER_DIGITS);
  const currentResultDigits = new Array(RESULT_DIGITS).fill(0);
  const currentCounterDigits = new Array(COUNTER_DIGITS).fill(0);
  let targetCarriagePos = 1;
  let currentCarriageStep = 0;
  let targetSubtract = false;
  let currentLift = 0;
  let targetCutaway = 0;
  let currentCutaway = 0;
  let targetExploded = 0;
  let currentExploded = 0;
  let activeHighlight: HighlightPart = 'none';
  let highlightTime = 0;
  let crankProgress = 1;
  let crankDuration = 0.52;
  let crankStartAngle = 0;
  let crankAngle = 0;
  let clearProgress = 1;
  const clearDuration = 0.42;

  const setTargets: CurtaModelRig['setTargets'] = (params) => {
    fallback.setTargets(params);
    targetSliders = params.sliders.slice(0, SLIDER_COUNT);
    targetResultDigits = valueToDigits(params.resultValue, RESULT_DIGITS);
    targetCounterDigits = valueToDigits(params.counterValue, COUNTER_DIGITS);
    targetCarriagePos = params.carriagePos;
    targetSubtract = params.isSubtractMode;
    targetCutaway = THREE.MathUtils.clamp(params.cutaway, 0, 1);
    targetExploded = THREE.MathUtils.clamp(params.exploded, 0, 1);
    activeHighlight = params.highlight;
  };

  const triggerCrank: CurtaModelRig['triggerCrank'] = (isSub, carryDigits, durationSec = 0.52) => {
    fallback.triggerCrank(isSub, carryDigits, durationSec);
    crankProgress = 0;
    crankDuration = durationSec;
    crankStartAngle = crankAngle;
  };

  const triggerClear: CurtaModelRig['triggerClear'] = (target) => {
    fallback.triggerClear(target);
    clearProgress = 0;
  };

  // Damp a digit value along the shortest rotational path (mod 10)
  const dampDigit = (current: number, target: number, lambda: number, dt: number) => {
    let diff = (((target - current) % 10) + 10) % 10;
    if (diff > 5) diff -= 10;
    return current + diff * (1 - Math.exp(-lambda * dt));
  };

  const _black = new THREE.Color(0x000000);
  const _gold = new THREE.Color(0x6e4e18);
  const _axis = new THREE.Vector3();
  const _quat = new THREE.Quaternion();
  const DEG = Math.PI / 180;

  const update: CurtaModelRig['update'] = (dt) => {
    const safeDt = Math.min(dt, 0.05);
    let moving = fallback.update(dt);
    if (!nodes) return moving;
    moving = false;
    const n = (name: string) => nodes!.get(name)!;

    for (let i = 0; i < SLIDER_COUNT; i++) {
      currentSliders[i] = THREE.MathUtils.damp(currentSliders[i], targetSliders[i], 16, safeDt);
      if (Math.abs(currentSliders[i] - targetSliders[i]) > 0.004) moving = true;
    }
    for (let i = 0; i < RESULT_DIGITS; i++) {
      const next = dampDigit(currentResultDigits[i], targetResultDigits[i], 10, safeDt);
      if (Math.abs(next - currentResultDigits[i]) > 0.002) moving = true;
      currentResultDigits[i] = next;
    }
    for (let i = 0; i < COUNTER_DIGITS; i++) {
      const next = dampDigit(currentCounterDigits[i], targetCounterDigits[i], 10, safeDt);
      if (Math.abs(next - currentCounterDigits[i]) > 0.002) moving = true;
      currentCounterDigits[i] = next;
    }

    const liftTarget = targetSubtract ? 1 : 0;
    currentLift = THREE.MathUtils.damp(currentLift, liftTarget, 14, safeDt);
    if (Math.abs(currentLift - liftTarget) > 0.003) moving = true;

    const targetStep = targetCarriagePos - 1;
    currentCarriageStep = THREE.MathUtils.damp(currentCarriageStep, targetStep, 11, safeDt);
    if (Math.abs(currentCarriageStep - targetStep) > 0.002) moving = true;
    // Carriage lifts while it is between steps
    const carriageLift = Math.min(1, Math.abs(targetStep - currentCarriageStep) * 2);

    currentCutaway = THREE.MathUtils.damp(currentCutaway, targetCutaway, 8, safeDt);
    if (Math.abs(currentCutaway - targetCutaway) > 0.003) moving = true;
    currentExploded = THREE.MathUtils.damp(currentExploded, targetExploded, 8, safeDt);
    if (Math.abs(currentExploded - targetExploded) > 0.003) moving = true;

    if (crankProgress < 1) {
      moving = true;
      crankProgress = Math.min(1, crankProgress + safeDt / crankDuration);
      const eased =
        crankProgress < 0.5
          ? 4 * crankProgress ** 3
          : 1 - Math.pow(-2 * crankProgress + 2, 3) / 2;
      crankAngle = crankStartAngle - eased * Math.PI * 2; // degPerTurn -360
    }
    let clearAngle = 0;
    if (clearProgress < 1) {
      moving = true;
      clearProgress = Math.min(1, clearProgress + safeDt / clearDuration);
      const ease = 1 - Math.pow(1 - clearProgress, 3);
      clearAngle = -ease * Math.PI * 2; // manifest range [0, -360]
    }

    // Reset every node to pivot + explode offset, then apply motions
    const ef = currentExploded * EXPLODE_FACTOR;
    nodes.forEach((node) => {
      node.obj.position.copy(node.basePos).addScaledVector(node.explode, ef);
      node.obj.quaternion.copy(node.baseQuat);
    });

    // Crank: lift (subtract) + rotation; drum/shaft/handle are children
    n('crank_lift').obj.position.z += currentLift * 3.0;
    n('crank_rot').obj.rotation.z = crankAngle;

    // Carriage: lift while shifting + 20deg per step
    n('carriage_lift').obj.position.z += carriageLift * 4.0;
    n('carriage_rot').obj.rotation.z = currentCarriageStep * 20 * DEG;
    n('clear_lever').obj.rotation.z = clearAngle;

    // Sliders: lever + setting gear translate, register drum rotates
    for (let i = 0; i < SLIDER_COUNT; i++) {
      const d = currentSliders[i];
      n(`lever_${i}`).obj.position.z += -2.55 * d;
      n(`setgear_${i}`).obj.position.z += -2.55 * d;
      n(`regdrum_${i}`).obj.rotation.z = 36 * DEG * d;
    }

    // Transmission shafts + numeral dials
    const applyRegister = (
      kind: 'result' | 'counter',
      digits: number[],
      count: number,
    ) => {
      for (let i = 0; i < count; i++) {
        n(`shaft_${kind}_${i}`).obj.rotation.z = -36 * DEG * digits[i];
        const dial = n(`dial_${kind}_${i}`);
        const axis = MANIFEST.nodes[`dial_${kind}_${i}`].motion!.axis;
        _axis.set(axis[0], axis[1], axis[2]).normalize();
        _quat.setFromAxisAngle(_axis, 36 * DEG * digits[i]);
        dial.obj.quaternion.copy(_quat);
      }
    };
    applyRegister('result', currentResultDigits, RESULT_DIGITS);
    applyRegister('counter', currentCounterDigits, COUNTER_DIGITS);

    // Xray: fade shells
    const shellOpacity = THREE.MathUtils.lerp(1, 0.13, currentCutaway);
    for (const name of ['shell_body', 'shell_carriage']) {
      n(name).mats.forEach((m) => {
        m.opacity = shellOpacity;
        m.depthWrite = shellOpacity > 0.85;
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
    if (activeHighlight !== 'none') moving = true;

    return moving;
  };

  const dispose = (): void => {
    disposed = true;
    fallback.dispose();
    geometries.forEach((geo) => geo.dispose());
    materials.forEach((m) => m.dispose());
  };

  return { root, interactables, triggerCrank, triggerClear, setTargets, update, dispose };
}
