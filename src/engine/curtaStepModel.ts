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
// Real Curta Type I CAD (STEP, 503 parts) tessellated, grouped by function,
// simplified + meshopt-compressed with gltfpack (283k tris, 867KB GLB).
// Embedded as base64 text so it can live in the repo without binary assets.
import curtaModelB64 from '../assets/curtaModel.b64.txt?raw';

/**
 * CurtaModelRig backed by the real STEP CAD model.
 *
 * Node groups baked into the asset (see build script notes in PR):
 *  - housing / carriageShell: exterior shell (faded in xray view)
 *  - crank: crank arm + knob + main shaft (rotates, lifts for subtract)
 *  - drum: stepped drum body (rotates with crank)
 *  - carriageMech + carriageShell + dial0..16: upper carriage (step rotation)
 *  - slider0..7: setting slider levers (slider0 = ones place, vertical travel)
 *  - dial0..16: numeral wheels (pivot at wheel centre, radial axis)
 *  - clear: clearing lever plate (sweep animation)
 *  - static: everything else
 *
 * The procedural model is shown until the CAD model finishes decoding,
 * and remains as a fallback if loading fails.
 */

// Slider lever centres in STEP coordinates (mm), slider0 = ones place.
// Angles measured atan2(y, x); converted below to three.js space.
const SLIDER_ANGLES_DEG = [0, -18.8, -39.7, -60.8, -81.5, -98.5, -119.2, -140.3];
const MM = 2.1 / 53; // asset scale: body diameter 53mm -> 2.1 units
const SLIDER_TRAVEL_PER_DIGIT = 2.55 * MM; // ~2.55mm per digit step
const CARRIAGE_STEP_RAD = THREE.MathUtils.degToRad(20);

// Dial node indices (sorted by STEP angle descending in the asset) mapped to
// register digits. Result ones wheel sits at STEP angle 0deg; higher result
// digits proceed toward negative angles, counter digits toward positive.
const RESULT_DIAL_NODES = [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 0];
const COUNTER_DIAL_NODES = [6, 5, 4, 3, 2, 1];

interface StepGroups {
  model: THREE.Group;
  housingMats: THREE.MeshStandardMaterial[];
  crank: THREE.Group;
  drum: THREE.Group;
  carriage: THREE.Group;
  clear: THREE.Group;
  sliders: THREE.Group[];
  sliderProxies: THREE.Mesh[];
  dials: { mesh: THREE.Mesh; axis: THREE.Vector3 }[];
  highlightMats: Record<string, THREE.MeshStandardMaterial[]>;
}

function decodeBase64(b64: string): ArrayBuffer {
  const bin = atob(b64.replace(/\s/g, ''));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

export function buildStepCurtaModel(
  textures: CurtaTexturePack,
  onReady?: () => void,
): CurtaModelRig {
  const root = new THREE.Group();
  root.name = 'CurtaTypeI-Step';

  // Procedural placeholder / fallback
  const fallback = buildCurtaModel(textures);
  root.add(fallback.root);
  const interactables: THREE.Object3D[] = [...fallback.interactables];

  let groups: StepGroups | null = null;
  let disposed = false;
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const makeMat = (roughness: number, metalness: number) => {
    const m = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness,
      metalness,
      transparent: true,
      opacity: 1,
    });
    materials.push(m);
    return m;
  };

  const setupGroups = (scene: THREE.Group): StepGroups => {
    const model = new THREE.Group();
    // Centre the slider arc (STEP angles 0..-140deg) toward the camera (+Z).
    model.rotation.y = THREE.MathUtils.degToRad(-20);

    // gltfpack stores dequantization transforms on ancestor nodes; bake each
    // mesh's world transform into its geometry before reparenting by group.
    scene.updateMatrixWorld(true);
    const byPrefix = new Map<string, THREE.Mesh[]>();
    scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry = mesh.geometry.clone();
        // Quantized attributes (uint16 positions / int8 normals) must be
        // converted to float first, otherwise applyMatrix4 writes floats
        // back into integer arrays and destroys the geometry.
        const posAttr = mesh.geometry.getAttribute('position');
        // Meshopt-decoded positions may be padded to vec4 stride
        const stride = Math.round(posAttr.array.length / posAttr.count);
        const posArr = new Float32Array(posAttr.count * 3);
        for (let i = 0; i < posAttr.count; i++) {
          posArr[i * 3] = posAttr.array[i * stride];
          posArr[i * 3 + 1] = posAttr.array[i * stride + 1];
          posArr[i * 3 + 2] = posAttr.array[i * stride + 2];
        }
        mesh.geometry.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
        const normAttr = mesh.geometry.getAttribute('normal');
        if (normAttr) {
          const scale = normAttr.normalized ? 1 / 127 : 1;
          const arr = new Float32Array(normAttr.array.length);
          for (let i = 0; i < arr.length; i++) arr[i] = normAttr.array[i] * scale;
          mesh.geometry.setAttribute('normal', new THREE.BufferAttribute(arr, 3));
        }
        mesh.geometry.applyMatrix4(mesh.matrixWorld);
        mesh.geometry.computeVertexNormals();
        mesh.position.set(0, 0, 0);
        mesh.quaternion.identity();
        mesh.scale.set(1, 1, 1);
        // gltfpack puts the name on a parent node; the mesh child is unnamed
        const rawName = mesh.parent?.name && mesh.parent.name !== 'Scene' ? mesh.parent.name : mesh.name;
        const key = rawName.replace(/_\d+$/, '');
        if (!byPrefix.has(key)) byPrefix.set(key, []);
        byPrefix.get(key)!.push(mesh);
        geometries.push(mesh.geometry);
      }
    });

    const highlightMats: Record<string, THREE.MeshStandardMaterial[]> = {
      drum: [], sliders: [], crank: [], carriage: [], registers: [], clear: [],
    };
    const housingMats: THREE.MeshStandardMaterial[] = [];

    const collect = (
      parent: THREE.Group,
      keys: string[],
      mat: THREE.MeshStandardMaterial,
      highlightKey?: string,
    ) => {
      keys.forEach((key) => {
        (byPrefix.get(key) ?? []).forEach((mesh) => {
          mesh.material = mat;
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          parent.add(mesh);
        });
      });
      if (highlightKey) highlightMats[highlightKey].push(mat);
    };

    const staticGroup = new THREE.Group();
    const housingGroup = new THREE.Group();
    const carriage = new THREE.Group();
    const crank = new THREE.Group();
    const drum = new THREE.Group();
    const clear = new THREE.Group();

    const housingMat = makeMat(0.62, 0.25);
    const shellMat = makeMat(0.55, 0.3);
    housingMats.push(housingMat, shellMat);
    collect(housingGroup, ['housing'], housingMat);
    collect(carriage, ['carriageShell'], shellMat, 'carriage');
    collect(carriage, ['carriageMech'], makeMat(0.42, 0.6), 'carriage');
    collect(crank, ['crank'], makeMat(0.35, 0.7), 'crank');
    collect(drum, ['drum'], makeMat(0.4, 0.65), 'drum');
    collect(clear, ['clear'], makeMat(0.45, 0.55), 'clear');
    collect(staticGroup, ['static'], makeMat(0.48, 0.55));

    const sliders: THREE.Group[] = [];
    const sliderMat = makeMat(0.45, 0.5);
    highlightMats.sliders.push(sliderMat);
    for (let i = 0; i < SLIDER_COUNT; i++) {
      const g = new THREE.Group();
      collect(g, [`slider${i}`], sliderMat);
      sliders.push(g);
      model.add(g);
    }

    const dialMat = makeMat(0.5, 0.35);
    highlightMats.registers.push(dialMat);
    const dials: StepGroups['dials'] = [];
    for (let j = 0; j < RESULT_DIGITS + COUNTER_DIGITS; j++) {
      const meshes = byPrefix.get(`dial${j}`) ?? [];
      meshes.forEach((mesh) => {
        mesh.material = dialMat;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        // Re-pivot at the wheel centre so it can rotate about its radial axis
        mesh.geometry.computeBoundingBox();
        const centre = mesh.geometry.boundingBox!.getCenter(new THREE.Vector3());
        mesh.geometry.translate(-centre.x, -centre.y, -centre.z);
        mesh.position.copy(centre);
        carriage.add(mesh);
        const axis = new THREE.Vector3(centre.x, 0, centre.z).normalize();
        dials[j] = { mesh, axis };
      });
    }

    model.add(staticGroup, housingGroup, carriage, crank, drum, clear);

    // Invisible tap proxies (raycast targets matching the procedural rig API)
    const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
    materials.push(proxyMat);
    const proxies: THREE.Object3D[] = [];
    const addProxy = (
      geo: THREE.BufferGeometry,
      pos: [number, number, number],
      data: Record<string, unknown>,
      parent: THREE.Object3D = model,
    ) => {
      geometries.push(geo);
      const mesh = new THREE.Mesh(geo, proxyMat);
      mesh.position.set(...pos);
      mesh.userData = data;
      parent.add(mesh);
      proxies.push(mesh);
      return mesh;
    };
    // Crank: STEP z 82..107mm -> y 3.25..4.24
    addProxy(
      new THREE.CylinderGeometry(0.82, 0.82, 1.0, 20),
      [0, 3.78, 0],
      { interactType: 'crank' },
      crank,
    );
    // Carriage ring: STEP z 60..82mm -> y 2.38..3.25
    addProxy(
      new THREE.CylinderGeometry(1.14, 1.14, 0.8, 28),
      [0, 2.92, 0],
      { interactType: 'carriage' },
      carriage,
    );
    // Clearing lever plate centre: STEP (-16.7, 15.5, 82.6)mm -> three (x, z, -y)
    addProxy(
      new THREE.BoxGeometry(1.1, 0.3, 0.7),
      [-16.7 * MM, 82.6 * MM, -15.5 * MM],
      { interactType: 'clear' },
      clear,
    );
    const sliderProxies: THREE.Mesh[] = [];
    SLIDER_ANGLES_DEG.forEach((deg, i) => {
      const a = THREE.MathUtils.degToRad(deg);
      const r = 24 * MM;
      // STEP (cos a, sin a) -> three (x, -y) in XZ plane
      const proxy = addProxy(
        new THREE.BoxGeometry(0.3, 0.62, 0.3),
        [Math.cos(a) * r, 40.6 * MM, -Math.sin(a) * r],
        { interactType: 'slider', sliderIndex: i },
        sliders[i],
      );
      sliderProxies.push(proxy);
    });

    interactables.length = 0;
    interactables.push(...proxies);

    return {
      model, housingMats, crank, drum, carriage, clear,
      sliders, sliderProxies, dials, highlightMats,
    };
  };

  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  loader.parse(
    decodeBase64(curtaModelB64),
    '',
    (gltf) => {
      if (disposed) return;
      try {
        groups = setupGroups(gltf.scene);
        root.remove(fallback.root);
        root.add(groups.model);
        onReady?.();
      } catch (err) {
        console.warn('[curta] STEP model setup failed, keeping procedural model', err);
        groups = null;
      }
    },
    (err) => {
      console.warn('[curta] STEP model load failed, keeping procedural model', err);
    },
  );

  // ---- Animation state (mirrors the procedural rig) ----
  let targetSliders = new Array(SLIDER_COUNT).fill(0);
  const currentSliders = new Array(SLIDER_COUNT).fill(0);
  let targetResultDigits = valueToDigits(0, RESULT_DIGITS);
  let targetCounterDigits = valueToDigits(0, COUNTER_DIGITS);
  const currentDialAngles = new Array(RESULT_DIGITS + COUNTER_DIGITS).fill(0);
  let targetCarriagePos = 1;
  let currentCarriageAngle = 0;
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

  const dampDigitAngle = (current: number, targetDigit: number, lambda: number, dt: number) => {
    const targetA = (targetDigit / 10) * Math.PI * 2;
    const twoPi = Math.PI * 2;
    let diff = ((targetA - current) % twoPi + twoPi) % twoPi;
    if (diff > Math.PI) diff -= twoPi;
    return current + diff * (1 - Math.exp(-lambda * dt));
  };

  const _black = new THREE.Color(0x000000);
  const _gold = new THREE.Color(0x6e4e18);
  const _quat = new THREE.Quaternion();

  const update: CurtaModelRig['update'] = (dt) => {
    const safeDt = Math.min(dt, 0.05);
    let moving = fallback.update(dt);
    if (!groups) return moving;
    moving = false;
    const g = groups;

    // Sliders travel downward as the digit increases
    for (let i = 0; i < SLIDER_COUNT; i++) {
      currentSliders[i] = THREE.MathUtils.damp(currentSliders[i], targetSliders[i], 16, safeDt);
      if (Math.abs(currentSliders[i] - targetSliders[i]) > 0.004) moving = true;
      const dy = -currentSliders[i] * SLIDER_TRAVEL_PER_DIGIT;
      const a = THREE.MathUtils.degToRad(SLIDER_ANGLES_DEG[i]);
      const radial = currentExploded * 0.16;
      g.sliders[i].position.set(Math.cos(a) * radial, dy, -Math.sin(a) * radial);
    }

    // Subtract lift
    const liftTarget = targetSubtract ? 1 : 0;
    currentLift = THREE.MathUtils.damp(currentLift, liftTarget, 14, safeDt);
    if (Math.abs(currentLift - liftTarget) > 0.003) moving = true;

    // Carriage step rotation
    const targetCarAngle = -(targetCarriagePos - 1) * CARRIAGE_STEP_RAD;
    currentCarriageAngle = THREE.MathUtils.damp(currentCarriageAngle, targetCarAngle, 11, safeDt);
    if (Math.abs(currentCarriageAngle - targetCarAngle) > 0.002) moving = true;

    // Cutaway / exploded damping
    currentCutaway = THREE.MathUtils.damp(currentCutaway, targetCutaway, 8, safeDt);
    if (Math.abs(currentCutaway - targetCutaway) > 0.003) moving = true;
    currentExploded = THREE.MathUtils.damp(currentExploded, targetExploded, 8, safeDt);
    if (Math.abs(currentExploded - targetExploded) > 0.003) moving = true;

    const housingOpacity = THREE.MathUtils.lerp(1, 0.13, currentCutaway);
    g.housingMats.forEach((m) => {
      m.opacity = housingOpacity;
      m.depthWrite = housingOpacity > 0.85;
    });

    // Crank turn
    if (crankProgress < 1) {
      moving = true;
      crankProgress = Math.min(1, crankProgress + safeDt / crankDuration);
      const eased =
        crankProgress < 0.5
          ? 4 * crankProgress ** 3
          : 1 - Math.pow(-2 * crankProgress + 2, 3) / 2;
      crankAngle = crankStartAngle - eased * Math.PI * 2;
    }

    g.crank.rotation.y = crankAngle;
    g.crank.position.y = currentLift * 0.14 + currentExploded * 0.38;
    g.drum.rotation.y = crankAngle;
    g.drum.position.y = currentLift * 0.07 + currentExploded * 0.18;
    g.carriage.rotation.y = currentCarriageAngle;
    g.carriage.position.y = currentExploded * 0.62;

    // Clearing lever sweep
    if (clearProgress < 1) {
      moving = true;
      clearProgress = Math.min(1, clearProgress + safeDt / clearDuration);
      const ease = 1 - Math.pow(1 - clearProgress, 3);
      g.clear.rotation.y = -ease * Math.PI * 2;
    } else {
      g.clear.rotation.y = 0;
    }
    g.clear.position.y = currentExploded * 0.82;

    // Numeral wheels rotate about their radial axes
    const applyDial = (nodeIndex: number, digit: number) => {
      const dial = g.dials[nodeIndex];
      if (!dial) return;
      const next = dampDigitAngle(currentDialAngles[nodeIndex], digit, 10, safeDt);
      if (Math.abs(next - currentDialAngles[nodeIndex]) > 0.002) moving = true;
      currentDialAngles[nodeIndex] = next;
      _quat.setFromAxisAngle(dial.axis, next);
      dial.mesh.quaternion.copy(_quat);
    };
    RESULT_DIAL_NODES.forEach((node, i) => applyDial(node, targetResultDigits[i]));
    COUNTER_DIAL_NODES.forEach((node, i) => applyDial(node, targetCounterDigits[i]));

    // Learning-mode highlight glow
    highlightTime += safeDt;
    const glow = activeHighlight !== 'none' ? 0.65 + Math.sin(highlightTime * 2.2) * 0.15 : 0;
    Object.entries(g.highlightMats).forEach(([key, mats]) => {
      mats.forEach((m) => {
        if (key === activeHighlight) m.emissive.copy(_gold).multiplyScalar(glow * 0.55);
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
