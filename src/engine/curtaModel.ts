import * as THREE from 'three';
import {
  COUNTER_DIGITS,
  RESULT_DIGITS,
  SLIDER_COUNT,
  valueToDigits,
} from './curtaMath';
import type { CurtaTexturePack } from './textures';
import type { HighlightPart } from '../types/curta';

/** Build a crisp extruded involute-inspired spur gear geometry */
function createGearGeometry(
  teeth: number,
  outerRadius: number,
  rootRadius: number,
  thickness: number,
  boreRadius = 0.04,
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const step = (Math.PI * 2) / teeth;

  for (let i = 0; i < teeth; i++) {
    const a0 = i * step;
    const a1 = a0 + step * 0.18;
    const a2 = a0 + step * 0.34;
    const a3 = a0 + step * 0.62;
    const a4 = a0 + step * 0.78;

    const p0x = Math.cos(a0) * rootRadius;
    const p0y = Math.sin(a0) * rootRadius;
    if (i === 0) shape.moveTo(p0x, p0y);
    else shape.lineTo(p0x, p0y);

    shape.lineTo(Math.cos(a1) * rootRadius, Math.sin(a1) * rootRadius);
    shape.lineTo(Math.cos(a2) * outerRadius, Math.sin(a2) * outerRadius);
    shape.lineTo(Math.cos(a3) * outerRadius, Math.sin(a3) * outerRadius);
    shape.lineTo(Math.cos(a4) * rootRadius, Math.sin(a4) * rootRadius);
  }
  shape.closePath();

  if (boreRadius > 0.005) {
    const hole = new THREE.Path();
    hole.absarc(0, 0, boreRadius, 0, Math.PI * 2, true);
    shape.holes.push(hole);
  }

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: Math.min(0.012, thickness * 0.15),
    bevelSize: 0.008,
    bevelSegments: 2,
    curveSegments: 12,
  });
  geo.center();
  // Rotate so gear axis is +Y
  geo.rotateX(Math.PI / 2);
  return geo;
}

/** Smoothly wrap a texture strip offset to a target digit 0..9 */
function digitToRotationY(digit: number): number {
  return -(digit / 10) * Math.PI * 2;
}

export interface CurtaModelRig {
  root: THREE.Group;
  interactables: THREE.Object3D[];
  triggerCrank: (isSubtract: boolean, carryDigits: number[], durationSec?: number) => void;
  triggerClear: (target: 'result' | 'counter' | 'both') => void;
  setTargets: (params: {
    sliders: number[];
    resultValue: number;
    counterValue: number;
    carriagePos: number;
    isSubtractMode: boolean;
    cutaway: number;
    exploded: number;
    highlight: HighlightPart;
  }) => void;
  /** Returns true if any mechanical animation or damping is still in motion */
  update: (dt: number) => boolean;
  dispose: () => void;
}

export function buildCurtaModel(textures: CurtaTexturePack): CurtaModelRig {
  const root = new THREE.Group();
  root.name = 'CurtaTypeI';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const interactables: THREE.Object3D[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // ==================== MATERIALS (varied roughness & metalness) ====================
  const crinkleBlackMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.crinkleColor,
      bumpMap: textures.crinkleBump,
      bumpScale: 0.035,
      roughness: 0.72,
      metalness: 0.18,
      transparent: true,
      opacity: 1,
    }),
  );

  const anodizedDarkMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1e2025,
      roughness: 0.42,
      metalness: 0.62,
      transparent: true,
      opacity: 1,
    }),
  );

  const knurlDarkMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x22252b,
      bumpMap: textures.knurlBump,
      bumpScale: 0.055,
      roughness: 0.56,
      metalness: 0.68,
    }),
  );

  const brushedSteelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xdce0e6,
      map: textures.brushedMetal,
      roughness: 0.24,
      metalness: 0.92,
    }),
  );

  const chromeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xebeff5,
      roughness: 0.12,
      metalness: 0.98,
    }),
  );

  const brassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xdcb056,
      map: textures.brassMetal,
      roughness: 0.26,
      metalness: 0.9,
      emissive: new THREE.Color(0x000000),
      emissiveIntensity: 0,
    }),
  );

  const darkBronzeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x8e6231,
      roughness: 0.34,
      metalness: 0.85,
      emissive: new THREE.Color(0x000000),
      emissiveIntensity: 0,
    }),
  );

  const crimsonRingMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xb9342a,
      roughness: 0.35,
      metalness: 0.3,
      emissive: new THREE.Color(0x4a100c),
      emissiveIntensity: 0.35,
    }),
  );

  const bakeliteKnobMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x16171a,
      bumpMap: textures.knurlBump,
      bumpScale: 0.032,
      roughness: 0.32,
      metalness: 0.15,
    }),
  );

  const topCapMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.topCapLabel,
      roughness: 0.42,
      metalness: 0.52,
    }),
  );

  const sliderScaleMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.sliderScale,
      roughness: 0.48,
      metalness: 0.18,
      transparent: true,
      opacity: 1,
    }),
  );

  const deskMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.deskMat,
      roughness: 0.88,
      metalness: 0.06,
    }),
  );

  const contactShadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    }),
  );

  // Per-wheel materials so UV offset can be rotated cleanly without cloning textures
  const resultWheelMatBase = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.resultWheelStrip,
      roughness: 0.38,
      metalness: 0.12,
    }),
  );
  const counterWheelMatBase = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.counterWheelStrip,
      roughness: 0.4,
      metalness: 0.1,
    }),
  );

  const carriageBandMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.carriageBand,
      roughness: 0.52,
      metalness: 0.45,
      transparent: true,
      opacity: 1,
    }),
  );

  // Highlight emissive helpers
  const highlightTargets: Record<HighlightPart, THREE.MeshStandardMaterial[]> = {
    none: [],
    drum: [brassMat, darkBronzeMat],
    sliders: [],
    crank: [chromeMat],
    carriage: [knurlDarkMat],
    registers: [resultWheelMatBase, counterWheelMatBase],
    clear: [],
  };

  // ==================== GROUNDING: DESK MAT & CONTACT SHADOW ====================
  const deskGroup = new THREE.Group();
  const matGeo = trackGeo(new THREE.CylinderGeometry(4.4, 4.46, 0.08, 64));
  const matMesh = new THREE.Mesh(matGeo, deskMat);
  matMesh.position.y = -0.04;
  matMesh.receiveShadow = true;
  deskGroup.add(matMesh);

  const matRimGeo = trackGeo(new THREE.TorusGeometry(4.43, 0.025, 12, 72));
  matRimGeo.rotateX(Math.PI / 2);
  const matRim = new THREE.Mesh(matRimGeo, darkBronzeMat);
  matRim.position.y = -0.01;
  deskGroup.add(matRim);

  const shadowGeo = trackGeo(new THREE.PlaneGeometry(3.4, 3.4));
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMesh = new THREE.Mesh(shadowGeo, contactShadowMat);
  shadowMesh.position.y = 0.006;
  deskGroup.add(shadowMesh);
  root.add(deskGroup);

  // ==================== BASE ASSEMBLY (y = 0 .. 0.44) ====================
  const baseGroup = new THREE.Group();
  baseGroup.name = 'BaseAssembly';

  const baseProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(1.04, 0.0),
    new THREE.Vector2(1.1, 0.06),
    new THREE.Vector2(1.1, 0.22),
    new THREE.Vector2(1.06, 0.28),
    new THREE.Vector2(1.04, 0.34),
    new THREE.Vector2(0.95, 0.44),
    new THREE.Vector2(0.0, 0.44),
  ];
  const baseGeo = trackGeo(new THREE.LatheGeometry(baseProfile, 64));
  const baseMesh = new THREE.Mesh(baseGeo, knurlDarkMat);
  baseMesh.castShadow = true;
  baseMesh.receiveShadow = true;
  baseGroup.add(baseMesh);

  // Machined chrome lower trim ring
  const lowerTrimGeo = trackGeo(new THREE.TorusGeometry(1.045, 0.024, 14, 64));
  lowerTrimGeo.rotateX(Math.PI / 2);
  const lowerTrim = new THREE.Mesh(lowerTrimGeo, brushedSteelMat);
  lowerTrim.position.y = 0.31;
  baseGroup.add(lowerTrim);

  // Bottom brass bearing hub
  const baseHubGeo = trackGeo(new THREE.CylinderGeometry(0.42, 0.48, 0.14, 32));
  const baseHub = new THREE.Mesh(baseHubGeo, brassMat);
  baseHub.position.y = 0.46;
  baseGroup.add(baseHub);

  // Instanced bottom flange bolts (8x)
  const screwGeo = trackGeo(new THREE.CylinderGeometry(0.032, 0.032, 0.03, 12));
  const baseScrews = new THREE.InstancedMesh(screwGeo, brushedSteelMat, 8);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    dummy.position.set(Math.cos(a) * 0.78, 0.45, Math.sin(a) * 0.78);
    dummy.rotation.set(0, a, 0);
    dummy.updateMatrix();
    baseScrews.setMatrixAt(i, dummy.matrix);
  }
  baseScrews.instanceMatrix.needsUpdate = true;
  baseScrews.computeBoundingSphere();
  baseGroup.add(baseScrews);

  root.add(baseGroup);

  // ==================== INTERNAL MECHANISM: STEPPED DRUM (ライプニッツ車) ====================
  const coreGroup = new THREE.Group();
  coreGroup.name = 'CoreMechanism';
  root.add(coreGroup);

  // Main central chrome drive shaft (connects crank down to stepped drum)
  const mainShaftGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.11, 3.85, 24));
  const mainShaft = new THREE.Mesh(mainShaftGeo, chromeMat);
  mainShaft.position.y = 2.25;
  mainShaft.castShadow = true;
  coreGroup.add(mainShaft);

  // Stepped Drum rotates with the crank (and shifts vertically when lifted for subtraction!)
  const steppedDrumGroup = new THREE.Group();
  steppedDrumGroup.name = 'SteppedDrum';
  steppedDrumGroup.position.y = 1.48;
  coreGroup.add(steppedDrumGroup);

  // Drum inner brass core cylinder
  const drumCoreGeo = trackGeo(new THREE.CylinderGeometry(0.32, 0.32, 1.56, 36));
  const drumCore = new THREE.Mesh(drumCoreGeo, brassMat);
  drumCore.castShadow = true;
  drumCore.receiveShadow = true;
  steppedDrumGroup.add(drumCore);

  // Drum top & bottom machined flanges
  const drumFlangeGeo = trackGeo(new THREE.CylinderGeometry(0.47, 0.47, 0.09, 36));
  const drumFlangeTop = new THREE.Mesh(drumFlangeGeo, brassMat);
  drumFlangeTop.position.y = 0.78;
  drumFlangeTop.castShadow = true;
  steppedDrumGroup.add(drumFlangeTop);

  const drumFlangeBot = new THREE.Mesh(drumFlangeGeo, brassMat);
  drumFlangeBot.position.y = -0.78;
  drumFlangeBot.castShadow = true;
  steppedDrumGroup.add(drumFlangeBot);

  // 9 authentic stepped tooth bars (ADDITION sector, bright machined brass)
  const barThickness = 0.048;
  const barDepth = 0.13;
  const stepUnit = 0.132; // vertical height per digit step (9 * 0.132 = 1.188)
  for (let t = 1; t <= 9; t++) {
    const h = t * stepUnit;
    const barGeo = trackGeo(new THREE.BoxGeometry(barThickness, h, barDepth));
    const bar = new THREE.Mesh(barGeo, brassMat);
    const angle = (t - 1) * 0.165; // ~85° working tooth sector
    const r = 0.38;
    bar.position.set(Math.sin(angle) * r, 0.62 - h / 2, Math.cos(angle) * r);
    bar.rotation.y = angle;
    bar.castShadow = true;
    steppedDrumGroup.add(bar);
  }

  // 9 complement tooth bars (SUBTRACTION / 9's complement sector, darker bronze)
  for (let t = 1; t <= 9; t++) {
    const comp = 10 - t;
    const h = comp * stepUnit;
    const barGeo = trackGeo(new THREE.BoxGeometry(barThickness, h, barDepth));
    const bar = new THREE.Mesh(barGeo, darkBronzeMat);
    const angle = Math.PI + (t - 1) * 0.165;
    const r = 0.38;
    bar.position.set(Math.sin(angle) * r, -0.62 + h / 2, Math.cos(angle) * r);
    bar.rotation.y = angle;
    bar.castShadow = true;
    steppedDrumGroup.add(bar);
  }

  // Upper drive crown gear attached to stepped drum (meshes with the 8 radial topPinions)
  const drumTopGearGeo = trackGeo(createGearGeometry(24, 0.56, 0.49, 0.085, 0.12));
  const drumTopGear = new THREE.Mesh(drumTopGearGeo, brassMat);
  drumTopGear.position.y = 1.1;
  drumTopGear.castShadow = true;
  steppedDrumGroup.add(drumTopGear);

  // Lower ratchet gear attached to stepped drum
  const drumBotGearGeo = trackGeo(createGearGeometry(20, 0.52, 0.46, 0.08, 0.12));
  const drumBotGear = new THREE.Mesh(drumBotGearGeo, darkBronzeMat);
  drumBotGear.position.y = -0.92;
  steppedDrumGroup.add(drumBotGear);

  // Instanced rivets on top flange of stepped drum
  const rivetGeo = trackGeo(new THREE.CylinderGeometry(0.025, 0.025, 0.025, 10));
  const drumRivets = new THREE.InstancedMesh(rivetGeo, chromeMat, 12);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    dummy.position.set(Math.cos(a) * 0.38, 0.835, Math.sin(a) * 0.38);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    drumRivets.setMatrixAt(i, dummy.matrix);
  }
  drumRivets.instanceMatrix.needsUpdate = true;
  drumRivets.computeBoundingSphere();
  steppedDrumGroup.add(drumRivets);

  // ==================== 8 TRANSMISSION SHAFTS + SLIDING GEARS + OUTER SLIDERS ====================
  const slidersGroup = new THREE.Group();
  slidersGroup.name = 'SettingSliders';
  root.add(slidersGroup);

  // Slider angles: index 7 (10^7) on the LEFT -> index 0 (10^0) on the RIGHT facing +Z camera
  const sliderArcStart = -THREE.MathUtils.degToRad(105);
  const sliderArcEnd = THREE.MathUtils.degToRad(105);
  const getSliderAngle = (digitIndex: number): number => {
    // digitIndex 7 => left (-105°), digitIndex 0 => right (+105°)
    const t = (SLIDER_COUNT - 1 - digitIndex) / (SLIDER_COUNT - 1);
    return THREE.MathUtils.lerp(sliderArcStart, sliderArcEnd, t);
  };

  const SLIDER_Y_TOP = 2.18; // digit 0
  const SLIDER_Y_BOT = 0.86; // digit 9
  const digitToSliderY = (d: number) => THREE.MathUtils.lerp(SLIDER_Y_TOP, SLIDER_Y_BOT, d / 9);

  const slidingGears: THREE.Mesh[] = [];
  const sliderKnobs: THREE.Group[] = [];
  const gearShafts: THREE.Group[] = [];
  const sliderKnobMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe6e2d8,
      roughness: 0.32,
      metalness: 0.72,
    }),
  );
  highlightTargets.sliders.push(sliderKnobMat);

  const sharedSlidingGearGeo = trackGeo(createGearGeometry(10, 0.145, 0.11, 0.1, 0.036));
  const sharedPinionGeo = trackGeo(createGearGeometry(10, 0.12, 0.095, 0.08, 0.035));
  const sharedShaftGeo = trackGeo(new THREE.CylinderGeometry(0.032, 0.032, 1.92, 12));
  const sharedBearingGeo = trackGeo(new THREE.CylinderGeometry(0.068, 0.068, 0.07, 14));
  const sharedScaleGeo = trackGeo(new THREE.PlaneGeometry(0.16, 1.54));
  const sharedSlotGeo = trackGeo(new THREE.BoxGeometry(0.065, 1.48, 0.06));
  const sharedKnobBodyGeo = trackGeo(new THREE.BoxGeometry(0.135, 0.16, 0.17));
  const sharedKnobTipGeo = trackGeo(new THREE.BoxGeometry(0.11, 0.036, 0.21));
  const sharedPointerGeo = trackGeo(new THREE.ConeGeometry(0.024, 0.07, 4));
  sharedPointerGeo.rotateZ(-Math.PI / 2);

  for (let i = 0; i < SLIDER_COUNT; i++) {
    const angle = getSliderAngle(i);
    const sinA = Math.sin(angle);
    const cosA = Math.cos(angle);

    // Internal transmission shaft
    const shaftGroup = new THREE.Group();
    const shaftR = 0.62;
    shaftGroup.position.set(sinA * shaftR, 0, cosA * shaftR);
    shaftGroup.rotation.y = angle;

    const rod = new THREE.Mesh(sharedShaftGeo, brushedSteelMat);
    rod.position.y = 1.58;
    shaftGroup.add(rod);

    const botBear = new THREE.Mesh(sharedBearingGeo, brassMat);
    botBear.position.y = 0.64;
    shaftGroup.add(botBear);

    const topBear = new THREE.Mesh(sharedBearingGeo, brassMat);
    topBear.position.y = 2.48;
    shaftGroup.add(topBear);

    const topPinion = new THREE.Mesh(sharedPinionGeo, brassMat);
    topPinion.position.y = 2.58;
    shaftGroup.add(topPinion);

    // Sliding spur gear coupled to stepped drum
    const sGear = new THREE.Mesh(sharedSlidingGearGeo, brassMat);
    sGear.position.y = digitToSliderY(0);
    sGear.castShadow = true;
    shaftGroup.add(sGear);
    slidingGears.push(sGear);

    coreGroup.add(shaftGroup);
    gearShafts.push(shaftGroup);

    // Outer housing slider track & knurled thumb tab
    const trackHolder = new THREE.Group();
    trackHolder.position.set(sinA * 0.935, 0, cosA * 0.935);
    trackHolder.rotation.y = angle;

    // Dark recessed slot groove
    const slotMesh = new THREE.Mesh(sharedSlotGeo, anodizedDarkMat);
    slotMesh.position.set(0, 1.52, 0.01);
    trackHolder.add(slotMesh);

    // Engraved 0..9 scale strip positioned immediately left of each slider slot
    const scaleMesh = new THREE.Mesh(sharedScaleGeo, sliderScaleMat);
    scaleMesh.position.set(-0.115, 1.52, 0.025);
    trackHolder.add(scaleMesh);

    // Slider knob group that translates vertically
    const knob = new THREE.Group();
    knob.position.set(0, digitToSliderY(0), 0.09);
    knob.userData = { interactType: 'slider', sliderIndex: i };

    const kBody = new THREE.Mesh(sharedKnobBodyGeo, sliderKnobMat);
    kBody.castShadow = true;
    kBody.userData = { interactType: 'slider', sliderIndex: i };
    knob.add(kBody);

    // Knurled grip accent fin on knob face
    const kTip = new THREE.Mesh(sharedKnobTipGeo, anodizedDarkMat);
    kTip.position.set(0, 0, 0.02);
    kTip.userData = { interactType: 'slider', sliderIndex: i };
    knob.add(kTip);

    // Little indicator pointer toward the 0..9 scale
    const pointer = new THREE.Mesh(sharedPointerGeo, crimsonRingMat);
    pointer.position.set(-0.075, 0, 0.03);
    knob.add(pointer);

    trackHolder.add(knob);
    slidersGroup.add(trackHolder);
    sliderKnobs.push(knob);
    interactables.push(kBody, kTip);
  }

  // ==================== OUTER CRINKLED CYLINDRICAL BODY HOUSING ====================
  const housingGroup = new THREE.Group();
  housingGroup.name = 'OuterHousing';

  const bodyOuterGeo = trackGeo(new THREE.CylinderGeometry(0.94, 0.94, 2.2, 64, 1, true));
  const bodyOuter = new THREE.Mesh(bodyOuterGeo, crinkleBlackMat);
  bodyOuter.position.y = 1.54;
  bodyOuter.castShadow = true;
  bodyOuter.receiveShadow = true;
  housingGroup.add(bodyOuter);

  // Inner dark liner face (subtle wall thickness)
  const bodyInnerGeo = trackGeo(new THREE.CylinderGeometry(0.89, 0.89, 2.18, 48, 1, true));
  const bodyInnerMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x16171a,
      roughness: 0.7,
      metalness: 0.45,
      side: THREE.BackSide,
      transparent: true,
      opacity: 1,
    }),
  );
  const bodyInner = new THREE.Mesh(bodyInnerGeo, bodyInnerMat);
  bodyInner.position.y = 1.54;
  housingGroup.add(bodyInner);

  // Top & bottom beveled collar rims on body cylinder
  const bodyRimGeo = trackGeo(new THREE.TorusGeometry(0.935, 0.03, 12, 64));
  bodyRimGeo.rotateX(Math.PI / 2);
  const botBodyRim = new THREE.Mesh(bodyRimGeo, brushedSteelMat);
  botBodyRim.position.y = 0.46;
  housingGroup.add(botBodyRim);

  const topBodyRim = new THREE.Mesh(bodyRimGeo, brushedSteelMat);
  topBodyRim.position.y = 2.63;
  housingGroup.add(topBodyRim);

  root.add(housingGroup);

  // ==================== WAIST COLLAR / INTERNAL CROWN PLATE ====================
  const waistGroup = new THREE.Group();
  waistGroup.name = 'WaistCollar';

  // Fixed lower brass bearing plate visible in exploded view
  const crownPlateGeo = trackGeo(new THREE.CylinderGeometry(0.92, 0.92, 0.07, 48));
  const crownPlate = new THREE.Mesh(crownPlateGeo, brassMat);
  crownPlate.position.y = 2.68;
  crownPlate.receiveShadow = true;
  waistGroup.add(crownPlate);

  // Internal meshing master ring gear (spins with crank!)
  const masterRingGearGeo = trackGeo(createGearGeometry(36, 0.82, 0.75, 0.075, 0.56));
  const masterRingGear = new THREE.Mesh(masterRingGearGeo, brassMat);
  masterRingGear.position.y = 2.755;
  masterRingGear.castShadow = true;
  waistGroup.add(masterRingGear);

  // Outer stepped chrome shoulder collar
  const waistProfile = [
    new THREE.Vector2(0.9, 2.63),
    new THREE.Vector2(0.99, 2.66),
    new THREE.Vector2(1.02, 2.73),
    new THREE.Vector2(1.02, 2.81),
    new THREE.Vector2(1.13, 2.88),
    new THREE.Vector2(0.92, 2.88),
  ];
  const waistGeo = trackGeo(new THREE.LatheGeometry(waistProfile, 64));
  const waistMesh = new THREE.Mesh(waistGeo, brushedSteelMat);
  waistMesh.castShadow = true;
  waistMesh.receiveShadow = true;
  waistGroup.add(waistMesh);

  root.add(waistGroup);

  // ==================== UPPER CARRIAGE ASSEMBLY (rotates with carriagePos 1..6) ====================
  const carriageGroup = new THREE.Group();
  carriageGroup.name = 'UpperCarriage';
  root.add(carriageGroup);

  // Lower knurled grip ring of the carriage (interactable to shift carriage!)
  const carSkirtGeo = trackGeo(new THREE.CylinderGeometry(1.14, 1.13, 0.16, 64));
  const carSkirt = new THREE.Mesh(carSkirtGeo, knurlDarkMat);
  carSkirt.position.y = 2.95;
  carSkirt.castShadow = true;
  carSkirt.receiveShadow = true;
  carSkirt.userData = { interactType: 'carriage' };
  carriageGroup.add(carSkirt);
  interactables.push(carSkirt);

  // Thin brass spacer ring between skirt and register drum windows
  const carTrimGeo = trackGeo(new THREE.TorusGeometry(1.13, 0.018, 12, 64));
  carTrimGeo.rotateX(Math.PI / 2);
  const carTrimBot = new THREE.Mesh(carTrimGeo, brushedSteelMat);
  carTrimBot.position.y = 3.04;
  carriageGroup.add(carTrimBot);

  // Main upper carriage cylindrical shroud
  const carDrumGeo = trackGeo(new THREE.CylinderGeometry(1.11, 1.11, 0.52, 64, 1, true));
  const carDrum = new THREE.Mesh(carDrumGeo, carriageBandMat);
  carDrum.position.y = 3.31;
  carDrum.castShadow = true;
  carriageGroup.add(carDrum);

  // Top chrome bevel cap edge
  const carCapLipGeo = trackGeo(new THREE.CylinderGeometry(1.13, 1.11, 0.09, 64));
  const carCapLip = new THREE.Mesh(carCapLipGeo, brushedSteelMat);
  carCapLip.position.y = 3.59;
  carCapLip.castShadow = true;
  carriageGroup.add(carCapLip);

  // Engraved circular top plate
  const topCapGeo = trackGeo(new THREE.CylinderGeometry(1.04, 1.04, 0.04, 64));
  const topCapMesh = new THREE.Mesh(topCapGeo, topCapMat);
  topCapMesh.position.y = 3.635;
  topCapMesh.receiveShadow = true;
  carriageGroup.add(topCapMesh);

  // === 11 Result Register Numeral Wheels (white on black) + brass gears ===
  const resultWheels: THREE.Group[] = [];
  const resultGears: THREE.Mesh[] = [];
  const resultCarryPins: THREE.Mesh[] = [];
  const wheelFaceGeo = trackGeo(new THREE.CylinderGeometry(0.118, 0.118, 0.15, 24, 1, true));
  const wheelCapGeo = trackGeo(new THREE.CylinderGeometry(0.112, 0.112, 0.155, 18));
  wheelCapGeo.rotateZ(Math.PI / 2);
  const wheelGearGeo = trackGeo(createGearGeometry(10, 0.13, 0.1, 0.04, 0.03));
  wheelGearGeo.rotateZ(Math.PI / 2);
  const windowFrameGeo = trackGeo(new THREE.BoxGeometry(0.19, 0.25, 0.06));
  const carryPinGeo = trackGeo(new THREE.BoxGeometry(0.03, 0.09, 0.07));

  // Distribute 11 Result wheels along front-left to front-right arc (-88° .. +44°)
  const resArcStart = -THREE.MathUtils.degToRad(88);
  const resArcEnd = THREE.MathUtils.degToRad(44);
  for (let i = 0; i < RESULT_DIGITS; i++) {
    // i = 10 (leftmost) -> i = 0 (rightmost)
    const t = (RESULT_DIGITS - 1 - i) / (RESULT_DIGITS - 1);
    const angle = THREE.MathUtils.lerp(resArcStart, resArcEnd, t);
    const r = 1.03;

    const slot = new THREE.Group();
    slot.position.set(Math.sin(angle) * r, 3.29, Math.cos(angle) * r);
    slot.rotation.y = angle;

    // Machined chrome window bezel
    const bezel = new THREE.Mesh(windowFrameGeo, chromeMat);
    bezel.position.set(0, 0, 0.065);
    slot.add(bezel);

    // Rotating wheel drum
    const wGroup = new THREE.Group();
    wGroup.position.set(0, 0, 0.005);

    const wCore = new THREE.Mesh(wheelCapGeo, anodizedDarkMat);
    wGroup.add(wCore);

    const wFace = new THREE.Mesh(wheelFaceGeo, resultWheelMatBase);
    wFace.rotation.set(0, -Math.PI / 2, Math.PI / 2);
    wGroup.add(wFace);

    // Internal brass spur gear coupled to wheel
    const wGear = new THREE.Mesh(wheelGearGeo, brassMat);
    wGear.position.set(0.09, 0, 0);
    wGroup.add(wGear);
    resultGears.push(wGear);

    slot.add(wGroup);
    resultWheels.push(wGroup);

    // Carry-over trip lever indicator pin tucked under each result wheel
    const pin = new THREE.Mesh(carryPinGeo, crimsonRingMat);
    pin.position.set(0, -0.15, 0.02);
    slot.add(pin);
    resultCarryPins.push(pin);

    carriageGroup.add(slot);
  }

  // === 6 Revolution Counter Numeral Wheels (black on ivory) ===
  const counterWheels: THREE.Group[] = [];
  const cntArcStart = THREE.MathUtils.degToRad(62);
  const cntArcEnd = THREE.MathUtils.degToRad(132);
  for (let i = 0; i < COUNTER_DIGITS; i++) {
    const t = (COUNTER_DIGITS - 1 - i) / (COUNTER_DIGITS - 1);
    const angle = THREE.MathUtils.lerp(cntArcStart, cntArcEnd, t);
    const r = 1.03;

    const slot = new THREE.Group();
    slot.position.set(Math.sin(angle) * r, 3.29, Math.cos(angle) * r);
    slot.rotation.y = angle;

    const bezel = new THREE.Mesh(windowFrameGeo, brassMat);
    bezel.position.set(0, 0, 0.065);
    slot.add(bezel);

    const wGroup = new THREE.Group();
    wGroup.position.set(0, 0, 0.005);

    const wCore = new THREE.Mesh(wheelCapGeo, brushedSteelMat);
    wGroup.add(wCore);

    const wFace = new THREE.Mesh(wheelFaceGeo, counterWheelMatBase);
    wFace.rotation.set(0, -Math.PI / 2, Math.PI / 2);
    wGroup.add(wFace);

    slot.add(wGroup);
    counterWheels.push(wGroup);
    carriageGroup.add(slot);
  }

  // Brass carriage divider marker pointer on front waist
  const markerGeo = trackGeo(new THREE.ConeGeometry(0.05, 0.12, 4));
  markerGeo.rotateX(Math.PI);
  const carriageMarker = new THREE.Mesh(markerGeo, crimsonRingMat);
  carriageMarker.position.set(0, 2.9, 1.08);
  waistGroup.add(carriageMarker);

  // ==================== CLEARING RING LEVER (クリアレバー) ====================
  const clearLeverGroup = new THREE.Group();
  clearLeverGroup.name = 'ClearingLever';
  clearLeverGroup.position.y = 3.65;
  carriageGroup.add(clearLeverGroup);

  const clearRingGeo = trackGeo(new THREE.TorusGeometry(0.98, 0.028, 12, 64));
  clearRingGeo.rotateX(Math.PI / 2);
  const clearRing = new THREE.Mesh(clearRingGeo, chromeMat);
  clearLeverGroup.add(clearRing);

  const clearArmMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe6eaf0,
      roughness: 0.18,
      metalness: 0.94,
    }),
  );
  highlightTargets.clear.push(clearArmMat);

  const clearArmGeo = trackGeo(new THREE.BoxGeometry(0.32, 0.06, 0.13));
  const clearArm = new THREE.Mesh(clearArmGeo, clearArmMat);
  clearArm.position.set(1.06, 0.03, 0);
  clearArm.castShadow = true;
  clearArm.userData = { interactType: 'clear' };
  clearLeverGroup.add(clearArm);

  const clearTabGeo = trackGeo(new THREE.CylinderGeometry(0.068, 0.058, 0.24, 18));
  const clearTab = new THREE.Mesh(clearTabGeo, clearArmMat);
  clearTab.position.set(1.2, 0.12, 0);
  clearTab.castShadow = true;
  clearTab.userData = { interactType: 'clear' };
  clearLeverGroup.add(clearTab);
  interactables.push(clearArm, clearTab);

  // ==================== TOP CRANK HANDLE ASSEMBLY (クランクハンドル) ====================
  const crankBaseCollarGroup = new THREE.Group();
  crankBaseCollarGroup.name = 'CrankCollar';
  crankBaseCollarGroup.position.y = 3.65;
  carriageGroup.add(crankBaseCollarGroup);

  // Fixed collar housing
  const collarBaseGeo = trackGeo(new THREE.CylinderGeometry(0.32, 0.36, 0.16, 32));
  const collarBase = new THREE.Mesh(collarBaseGeo, brushedSteelMat);
  collarBase.position.y = 0.08;
  collarBase.castShadow = true;
  crankBaseCollarGroup.add(collarBase);

  // Iconic crimson anodized lift-ring (revealed ONLY when crank is lifted for subtraction!)
  const liftRingGeo = trackGeo(new THREE.CylinderGeometry(0.215, 0.215, 0.28, 32));
  const liftRing = new THREE.Mesh(liftRingGeo, crimsonRingMat);
  liftRing.position.y = 0.22;
  crankBaseCollarGroup.add(liftRing);

  // Rotating & Lifting crank assembly
  const crankSpinGroup = new THREE.Group();
  crankSpinGroup.name = 'CrankSpinner';
  crankSpinGroup.position.y = 3.82;
  carriageGroup.add(crankSpinGroup);

  const crankShaftTopGeo = trackGeo(new THREE.CylinderGeometry(0.22, 0.24, 0.34, 32));
  const crankShaftTop = new THREE.Mesh(crankShaftTopGeo, chromeMat);
  crankShaftTop.position.y = 0.1;
  crankShaftTop.castShadow = true;
  crankShaftTop.userData = { interactType: 'crank' };
  crankSpinGroup.add(crankShaftTop);

  // Forged bent crank arm (ExtrudeGeometry with smooth bevels!)
  const armShape = new THREE.Shape();
  armShape.moveTo(-0.14, 0);
  armShape.lineTo(0.88, 0.03);
  armShape.quadraticCurveTo(1.0, 0.03, 1.0, 0.12);
  armShape.quadraticCurveTo(1.0, 0.21, 0.88, 0.21);
  armShape.lineTo(-0.14, 0.24);
  armShape.quadraticCurveTo(-0.24, 0.24, -0.24, 0.12);
  armShape.quadraticCurveTo(-0.24, 0.0, -0.14, 0);
  const armGeo = trackGeo(
    new THREE.ExtrudeGeometry(armShape, {
      depth: 0.16,
      bevelEnabled: true,
      bevelThickness: 0.025,
      bevelSize: 0.02,
      bevelSegments: 3,
    }),
  );
  armGeo.center();
  // Orient arm radially along +X
  armGeo.rotateX(Math.PI / 2);
  const armMesh = new THREE.Mesh(armGeo, chromeMat);
  armMesh.position.set(0.38, 0.28, 0);
  armMesh.castShadow = true;
  armMesh.userData = { interactType: 'crank' };
  crankSpinGroup.add(armMesh);

  // Vertical knurled Bakelite crank grip knob
  const knobGroup = new THREE.Group();
  knobGroup.position.set(0.82, 0.36, 0);

  const knobStemGeo = trackGeo(new THREE.CylinderGeometry(0.06, 0.07, 0.14, 16));
  const knobStem = new THREE.Mesh(knobStemGeo, chromeMat);
  knobStem.position.y = 0.04;
  knobGroup.add(knobStem);

  const knobProfile = [
    new THREE.Vector2(0.0, 0.08),
    new THREE.Vector2(0.11, 0.1),
    new THREE.Vector2(0.155, 0.22),
    new THREE.Vector2(0.175, 0.44),
    new THREE.Vector2(0.165, 0.62),
    new THREE.Vector2(0.125, 0.72),
    new THREE.Vector2(0.0, 0.74),
  ];
  const knobBodyGeo = trackGeo(new THREE.LatheGeometry(knobProfile, 32));
  const knobBody = new THREE.Mesh(knobBodyGeo, bakeliteKnobMat);
  knobBody.castShadow = true;
  knobBody.userData = { interactType: 'crank' };
  knobGroup.add(knobBody);

  // Brass top screw accent on crank knob
  const knobCapGeo = trackGeo(new THREE.CylinderGeometry(0.062, 0.062, 0.03, 18));
  const knobCap = new THREE.Mesh(knobCapGeo, brassMat);
  knobCap.position.y = 0.735;
  knobGroup.add(knobCap);

  // Subtle crimson stripe near knob top
  const knobBandGeo = trackGeo(new THREE.TorusGeometry(0.162, 0.012, 8, 32));
  knobBandGeo.rotateX(Math.PI / 2);
  const knobBand = new THREE.Mesh(knobBandGeo, crimsonRingMat);
  knobBand.position.y = 0.64;
  knobGroup.add(knobBand);

  crankSpinGroup.add(knobGroup);
  interactables.push(crankShaftTop, armMesh, knobBody);

  // ==================== ANIMATION STATE ====================
  let targetSliders = [0, 0, 0, 0, 0, 0, 0, 0];
  const currentSliders = [0, 0, 0, 0, 0, 0, 0, 0];

  let targetResultDigits = valueToDigits(0, RESULT_DIGITS);
  const currentResultAngles = new Array(RESULT_DIGITS).fill(0);
  const carryKick = new Array(RESULT_DIGITS).fill(0);

  let targetCounterDigits = valueToDigits(0, COUNTER_DIGITS);
  const currentCounterAngles = new Array(COUNTER_DIGITS).fill(0);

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

  // Crank animation queue
  let crankProgress = 1; // 1 = idle
  let crankDuration = 0.52;
  let crankStartAngle = 0;
  let crankAngle = 0;
  let crankCarryDigits: number[] = [];
  let crankCarryFired = false;

  // Clearing lever sweep animation
  let clearProgress = 1;
  const clearDuration = 0.42;

  const setTargets: CurtaModelRig['setTargets'] = (params) => {
    targetSliders = params.sliders.slice(0, SLIDER_COUNT);
    targetResultDigits = valueToDigits(params.resultValue, RESULT_DIGITS);
    targetCounterDigits = valueToDigits(params.counterValue, COUNTER_DIGITS);
    targetCarriagePos = params.carriagePos;
    targetSubtract = params.isSubtractMode;
    targetCutaway = THREE.MathUtils.clamp(params.cutaway, 0, 1);
    targetExploded = THREE.MathUtils.clamp(params.exploded, 0, 1);
    activeHighlight = params.highlight;
  };

  const triggerCrank: CurtaModelRig['triggerCrank'] = (_isSub, carryDigits, durationSec = 0.52) => {
    crankProgress = 0;
    crankDuration = durationSec;
    crankStartAngle = crankAngle;
    crankCarryDigits = carryDigits;
    crankCarryFired = false;
  };

  const triggerClear: CurtaModelRig['triggerClear'] = () => {
    clearProgress = 0;
  };

  // Shortest-path angular damping helper for 0..9 digit drums
  const dampDigitAngle = (current: number, targetDigit: number, lambda: number, dt: number): number => {
    const targetA = digitToRotationY(targetDigit);
    const twoPi = Math.PI * 2;
    let diff = ((targetA - current) % twoPi + twoPi) % twoPi;
    if (diff > Math.PI) diff -= twoPi;
    return current + diff * (1 - Math.exp(-lambda * dt));
  };

  // Helper to update highlight emissive subtly without flashing
  const _baseBlack = new THREE.Color(0x000000);
  const _goldGlow = new THREE.Color(0x6e4e18);
  const _redGlow = new THREE.Color(0x4a100c);

  const update: CurtaModelRig['update'] = (dt) => {
    const safeDt = Math.min(dt, 0.05);
    let moving = false;

    // 1. Sliders & internal sliding brass gears
    for (let i = 0; i < SLIDER_COUNT; i++) {
      const prev = currentSliders[i];
      currentSliders[i] = THREE.MathUtils.damp(currentSliders[i], targetSliders[i], 16, safeDt);
      if (Math.abs(currentSliders[i] - targetSliders[i]) > 0.004) moving = true;
      else if (Math.abs(prev - targetSliders[i]) > 0) currentSliders[i] = targetSliders[i];

      const y = digitToSliderY(currentSliders[i]);
      sliderKnobs[i].position.y = y;
      slidingGears[i].position.y = y;
    }

    // 2. Lift/drop for subtraction mode (+0.26 units lifts crank and exposes red ring!)
    const liftTarget = targetSubtract ? 1 : 0;
    currentLift = THREE.MathUtils.damp(currentLift, liftTarget, 14, safeDt);
    if (Math.abs(currentLift - liftTarget) > 0.003) moving = true;

    // 3. Carriage rotation (step position 1..6)
    const targetCarAngle = -(targetCarriagePos - 1) * THREE.MathUtils.degToRad(16);
    currentCarriageAngle = THREE.MathUtils.damp(currentCarriageAngle, targetCarAngle, 11, safeDt);
    if (Math.abs(currentCarriageAngle - targetCarAngle) > 0.002) moving = true;
    carriageGroup.rotation.y = currentCarriageAngle;

    // 4. Cutaway transparency & Exploded view separations
    currentCutaway = THREE.MathUtils.damp(currentCutaway, targetCutaway, 8, safeDt);
    if (Math.abs(currentCutaway - targetCutaway) > 0.003) moving = true;

    currentExploded = THREE.MathUtils.damp(currentExploded, targetExploded, 8, safeDt);
    if (Math.abs(currentExploded - targetExploded) > 0.003) moving = true;

    const housingOpacity = THREE.MathUtils.lerp(1, 0.14, currentCutaway);
    crinkleBlackMat.opacity = housingOpacity;
    crinkleBlackMat.depthWrite = housingOpacity > 0.85;
    bodyInnerMat.opacity = THREE.MathUtils.lerp(1, 0.06, currentCutaway);
    bodyInnerMat.depthWrite = bodyInnerMat.opacity > 0.85;
    sliderScaleMat.opacity = THREE.MathUtils.lerp(1, 0.32, currentCutaway);
    carriageBandMat.opacity = THREE.MathUtils.lerp(1, 0.36, currentCutaway);
    carriageBandMat.depthWrite = carriageBandMat.opacity > 0.85;
    anodizedDarkMat.opacity = THREE.MathUtils.lerp(1, 0.28, currentCutaway);
    anodizedDarkMat.depthWrite = anodizedDarkMat.opacity > 0.85;

    // Exploded vertical spacing so every gear layer reads cleanly
    baseGroup.position.y = -currentExploded * 0.28;
    housingGroup.position.y = -currentExploded * 0.05;
    slidersGroup.position.y = 0;
    waistGroup.position.y = currentExploded * 0.56;
    carriageGroup.position.y = currentExploded * 1.18;
    crankBaseCollarGroup.position.y = 3.65 + currentExploded * 0.36;

    // Pull radial shafts slightly outward in exploded view for mechanical clarity
    for (let i = 0; i < SLIDER_COUNT; i++) {
      const a = getSliderAngle(i);
      const r = 0.62 + currentExploded * 0.18;
      gearShafts[i].position.set(Math.sin(a) * r, 0, Math.cos(a) * r);
    }

    // 5. Crank full 360-degree mechanical turn animation
    let crankTurnVel = 0;
    if (crankProgress < 1) {
      moving = true;
      crankProgress = Math.min(1, crankProgress + safeDt / crankDuration);
      // Smooth mechanical ease-in-out
      const eased =
        crankProgress < 0.5
          ? 4 * crankProgress * crankProgress * crankProgress
          : 1 - Math.pow(-2 * crankProgress + 2, 3) / 2;
      const prevAngle = crankAngle;
      crankAngle = crankStartAngle - eased * Math.PI * 2;
      crankTurnVel = crankAngle - prevAngle;

      // Fire carry-pin visual kicks mid-way through rotation
      if (!crankCarryFired && crankProgress >= 0.58) {
        crankCarryFired = true;
        crankCarryDigits.forEach((dIdx) => {
          if (dIdx >= 0 && dIdx < RESULT_DIGITS) {
            carryKick[dIdx] = 1;
          }
        });
      }
    }

    crankSpinGroup.rotation.y = crankAngle;
    crankSpinGroup.position.y = 3.82 + currentLift * 0.22 + currentExploded * 0.42;
    steppedDrumGroup.rotation.y = crankAngle;
    steppedDrumGroup.position.y = 1.48 + currentLift * 0.14;
    masterRingGear.rotation.y = -crankAngle * 0.5;
    // Slight subtle rotation on transmission shafts when crank spins proportional to slider value
    if (Math.abs(crankTurnVel) > 0.0001) {
      for (let i = 0; i < SLIDER_COUNT; i++) {
        const val = targetSliders[i];
        if (val > 0) {
          slidingGears[i].rotation.y += crankTurnVel * (val / 2.2);
        }
      }
    }

    // 6. Clearing lever 360° sweep
    if (clearProgress < 1) {
      moving = true;
      clearProgress = Math.min(1, clearProgress + safeDt / clearDuration);
      const ease = 1 - Math.pow(1 - clearProgress, 3);
      clearLeverGroup.rotation.y = -ease * Math.PI * 2;
    } else {
      clearLeverGroup.rotation.y = 0;
    }

    // 7. Result register & Revolution counter wheels
    for (let i = 0; i < RESULT_DIGITS; i++) {
      const nextA = dampDigitAngle(currentResultAngles[i], targetResultDigits[i], 10, safeDt);
      if (Math.abs(nextA - currentResultAngles[i]) > 0.002) moving = true;
      currentResultAngles[i] = nextA;
      resultWheels[i].rotation.x = -nextA;
      resultGears[i].rotation.x = nextA * 2;

      // Carry trip pin kick & settle
      if (carryKick[i] > 0.01) {
        moving = true;
        carryKick[i] = THREE.MathUtils.damp(carryKick[i], 0, 9, safeDt);
      } else {
        carryKick[i] = 0;
      }
      resultCarryPins[i].position.y = -0.15 + carryKick[i] * 0.08;
    }

    for (let i = 0; i < COUNTER_DIGITS; i++) {
      const nextA = dampDigitAngle(currentCounterAngles[i], targetCounterDigits[i], 10, safeDt);
      if (Math.abs(nextA - currentCounterAngles[i]) > 0.002) moving = true;
      currentCounterAngles[i] = nextA;
      counterWheels[i].rotation.x = -nextA;
    }

    // 8. Gentle highlight glow in Learning Mode (steady, non-blinking!)
    highlightTime += safeDt;
    const glowFactor = activeHighlight !== 'none' ? 0.65 + Math.sin(highlightTime * 2.2) * 0.15 : 0;
    brassMat.emissive.copy(_baseBlack);
    darkBronzeMat.emissive.copy(_baseBlack);
    chromeMat.emissive.copy(_baseBlack);
    knurlDarkMat.emissive.copy(_baseBlack);
    sliderKnobMat.emissive.copy(_baseBlack);
    clearArmMat.emissive.copy(_baseBlack);
    crimsonRingMat.emissive.copy(_redGlow);
    crimsonRingMat.emissiveIntensity = 0.25 + currentLift * 0.7;

    if (activeHighlight === 'drum') {
      brassMat.emissive.copy(_goldGlow).multiplyScalar(glowFactor);
      darkBronzeMat.emissive.copy(_goldGlow).multiplyScalar(glowFactor * 0.7);
    } else if (activeHighlight === 'crank') {
      chromeMat.emissive.copy(_goldGlow).multiplyScalar(glowFactor * 0.45);
    } else if (activeHighlight === 'carriage') {
      knurlDarkMat.emissive.copy(_goldGlow).multiplyScalar(glowFactor * 0.6);
    } else if (activeHighlight === 'sliders') {
      sliderKnobMat.emissive.copy(_goldGlow).multiplyScalar(glowFactor * 0.55);
    } else if (activeHighlight === 'clear') {
      clearArmMat.emissive.copy(_goldGlow).multiplyScalar(glowFactor * 0.5);
    }

    return moving;
  };

  const dispose = (): void => {
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
  };

  return {
    root,
    interactables,
    triggerCrank,
    triggerClear,
    setTargets,
    update,
    dispose,
  };
}
