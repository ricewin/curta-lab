import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  buildStepCurtaModel,
  type CurtaModelRig,
  type MarkerSystem,
} from '../engine/curtaStepModel';
import type {
  CameraPreset,
  ClearEvent,
  CrankEvent,
  CurtaState,
  HighlightPart,
} from '../types/curta';
import { useLanguage } from '../i18n';

interface CameraSpec {
  pos: [number, number, number];
  target: [number, number, number];
}

// Lesson presets share a similar subject distance (~5.3-6.1 units)
// so switching lessons does not jump in scale; targets sit a little
// above each subject so the crank knob clears the header bar and
// the dials stay above the bottom sheet.
const CAMERA_PRESETS: Record<CameraPreset, CameraSpec> = {
  hero: { pos: [3.6, 4.1, 6.2], target: [0, 2.0, 0] },
  top: { pos: [0.4, 7.6, 2.6], target: [0, 2.9, 0] },
  drum: { pos: [3.6, 3.2, 4.8], target: [0, 2.3, 0] },
  carriage: { pos: [-2.8, 4.6, 5.1], target: [-0.1, 3.15, 0] },
  crank: { pos: [3.0, 5.3, 4.3], target: [-0.15, 3.6, 0] },
  registers: { pos: [-1.05, 4.45, 5.6], target: [-0.05, 3.2, 0.15] },
  side: { pos: [5.4, 2.6, 2.2], target: [0, 2.1, 0] },
};

/**
 * Dolly-out factor for narrow viewports. Continuous in aspect so
 * near-square portrait windows (aspect ~0.85, e.g. a tablet or a
 * half-screen desktop window) also pull back instead of cropping
 * the model at the edges. The factor is continuous and never below 1.
 */
const frameScale = (aspect: number): number =>
  Math.min(1.45, Math.max(1, 0.98 / Math.max(0.4, aspect)));

/** Camera position for a preset, dollied out from its target. */
const framedPos = (spec: CameraSpec, aspect: number): [number, number, number] => {
  const s = frameScale(aspect);
  return [
    spec.target[0] + (spec.pos[0] - spec.target[0]) * s,
    spec.target[1] + (spec.pos[1] - spec.target[1]) * s,
    spec.target[2] + (spec.pos[2] - spec.target[2]) * s,
  ];
};

export interface CurtaViewportProps {
  state: CurtaState;
  cutaway: number;
  exploded: number;
  highlight: HighlightPart;
  cameraPreset: CameraPreset;
  cameraRequestSeq: number;
  crankEvent: CrankEvent | null;
  clearEvent: ClearEvent | null;
  onTapCrank: () => void;
  onTapCarriage: () => void;
  onTapClear: () => void;
  /** Safety interlock: lever grab only from a settled mechanism. */
  clearDragLocked: boolean;
  onClearDragStart: () => void;
  onClearDragCancel: () => void;
  onClearDragEnd: (
    values: { resultValue: number; counterValue: number },
    snapDurationMs: number,
  ) => void;
  onMechanismSettled: () => void;
  onTapReverse: () => void;
  onTapSlider: (index: number) => void;
  /** Safety interlock: setting-lever drag follows the same lock
   * as the dock slider buttons (controlsLocked in App). */
  sliderDragLocked: boolean;
  onSliderDragStart: (index: number, value: number) => void;
  /** Rounded detent crossed while dragging (panel sync). */
  onSliderDrag: (index: number, value: number) => void;
  /** Released: snapped detent value. */
  onSliderDragEnd: (index: number, value: number) => void;
  /** Cancelled: revert to the value the drag started from. */
  onSliderDragCancel: (index: number, value: number) => void;
  /** Decimal-marker drag: markers are not part of the mechanism,
   * so grabbing one is not interlocked; while held, App locks the
   * other controls like a setting-lever drag. */
  onMarkerDragStart: () => void;
  onMarkerDragEnd: () => void;
  onMarkerDragCancel: () => void;
}

export function CurtaViewport({
  state,
  cutaway,
  exploded,
  highlight,
  cameraPreset,
  cameraRequestSeq,
  crankEvent,
  clearEvent,
  onTapCrank,
  onTapCarriage,
  onTapClear,
  clearDragLocked,
  onClearDragStart,
  onClearDragCancel,
  onClearDragEnd,
  onMechanismSettled,
  onTapReverse,
  onTapSlider,
  sliderDragLocked,
  onSliderDragStart,
  onSliderDrag,
  onSliderDragEnd,
  onSliderDragCancel,
  onMarkerDragStart,
  onMarkerDragEnd,
  onMarkerDragCancel,
}: CurtaViewportProps) {
  const { t } = useLanguage();
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [contextLost, setContextLost] = useState(false);

  // Store latest callbacks & state in refs so React updates never tear down the canvas
  const callbacksRef = useRef({
    onTapCrank,
    onTapCarriage,
    onTapClear,
    onClearDragStart,
    onClearDragCancel,
    onClearDragEnd,
    onMechanismSettled,
    onTapReverse,
    onTapSlider,
    onSliderDragStart,
    onSliderDrag,
    onSliderDragEnd,
    onSliderDragCancel,
    onMarkerDragStart,
    onMarkerDragEnd,
    onMarkerDragCancel,
  });
  callbacksRef.current = {
    onTapCrank,
    onTapCarriage,
    onTapClear,
    onClearDragStart,
    onClearDragCancel,
    onClearDragEnd,
    onMechanismSettled,
    onTapReverse,
    onTapSlider,
    onSliderDragStart,
    onSliderDrag,
    onSliderDragEnd,
    onSliderDragCancel,
    onMarkerDragStart,
    onMarkerDragEnd,
    onMarkerDragCancel,
  };
  const clearDragLockedRef = useRef(clearDragLocked);
  clearDragLockedRef.current = clearDragLocked;
  const sliderDragLockedRef = useRef(sliderDragLocked);
  sliderDragLockedRef.current = sliderDragLocked;
  const slidersRef = useRef(state.sliders);
  slidersRef.current = state.sliders;
  const cutawayRef = useRef(cutaway);
  cutawayRef.current = cutaway;

  const rigRef = useRef<CurtaModelRig | null>(null);
  const requestRenderRef = useRef<(() => void) | null>(null);
  const camTransitionRef = useRef<{
    active: boolean;
    pos: THREE.Vector3;
    target: THREE.Vector3;
  }>({
    active: false,
    pos: new THREE.Vector3(...CAMERA_PRESETS.hero.pos),
    target: new THREE.Vector3(...CAMERA_PRESETS.hero.target),
  });

  const lastCrankSeqRef = useRef(0);
  const lastClearSeqRef = useRef(0);

  // Initialize WebGL renderer, lighting, environment, model, and controls once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x16171a);
    scene.fog = new THREE.FogExp2(0x16171a, 0.042);

    const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 60);
    // Responsive framing: pull back on narrow/portrait screens
    camera.position.set(...framedPos(CAMERA_PRESETS.hero, width / height));

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'none';
    container.appendChild(renderer.domElement);

    // Zero-dependency procedural studio reflection map (RoomEnvironment)
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmremGenerator.dispose();

    // Balanced warm/cool 3-point studio lighting rig
    const hemiLight = new THREE.HemisphereLight(0xcdd7e8, 0x3a3228, 0.72);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff1d6, 2.35);
    keyLight.position.set(6, 9, 7);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.width = 1024;
      keyLight.shadow.mapSize.height = 1024;
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = 24;
      const d = 5.5;
      keyLight.shadow.camera.left = -d;
      keyLight.shadow.camera.right = d;
      keyLight.shadow.camera.top = d;
      keyLight.shadow.camera.bottom = -d;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xaec6f0, 1.15);
    rimLight.position.set(-6, 5, -5);
    scene.add(rimLight);

    const underFill = new THREE.DirectionalLight(0xd4a24c, 0.45);
    underFill.position.set(-3, 1.2, 4);
    scene.add(underFill);

    // Curta Type I model (lite placeholder, then detail model)
    const rig = buildStepCurtaModel(() => requestRenderRef.current?.());
    rigRef.current = rig;
    scene.add(rig.root);
    // ?debug=1 exposes marker angles/screen positions and the
    // camera position for headless drag verification.
    if (new URLSearchParams(window.location.search).get('debug') === '1') {
      (window as unknown as Record<string, unknown>).__curtaDebug = {
        markerAngles: () => rig.getMarkerAngles(),
        markerScreenPos: (system: MarkerSystem, index: number) => {
          const world = rig.markerWorldPosition(system, index);
          if (!world) return null;
          const rect = renderer.domElement.getBoundingClientRect();
          const p = world.project(camera);
          return {
            x: rect.left + ((p.x + 1) / 2) * rect.width,
            y: rect.top + ((1 - p.y) / 2) * rect.height,
          };
        },
        axisScreenPos: (system: MarkerSystem, index: number) => {
          const world = rig.markerWorldPosition(system, index);
          if (!world) return null;
          const rect = renderer.domElement.getBoundingClientRect();
          const p = new THREE.Vector3(0, world.y, 0).project(camera);
          return {
            x: rect.left + ((p.x + 1) / 2) * rect.width,
            y: rect.top + ((1 - p.y) / 2) * rect.height,
          };
        },
        cameraPos: () => camera.position.toArray(),
      };
    }

    // Initial target sync
    rig.setTargets({
      sliders: state.sliders,
      resultValue: state.resultValue,
      counterValue: state.counterValue,
      carriagePos: state.carriagePos,
      isSubtractMode: state.isSubtractMode,
      counterReversed: state.counterReversed,
      cutaway,
      exploded,
      highlight,
    });
    rig.update(0.016);

    // OrbitControls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(
      CAMERA_PRESETS.hero.target[0],
      CAMERA_PRESETS.hero.target[1],
      CAMERA_PRESETS.hero.target[2],
    );
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.enablePan = false;
    controls.minDistance = 2.9;
    controls.maxDistance = 12.5;
    controls.minPolarAngle = 0.14;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.update();

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Coalesced on-demand render loop (paced via afterDraw on software WebGL)
    let disposed = false;
    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let lastTime = performance.now();
    let rigMechanismWasMoving = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (gl && typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
          if (status === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 6);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 6);
      } else {
        frameId = window.setTimeout(cb, 80);
      }
    };

    const requestRender = () => {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = window.requestAnimationFrame(() => {
        if (disposed) return;
        renderDirty = false;
        const now = performance.now();
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
        lastTime = now;

        // Smooth camera preset transitions
        let camMoving = false;
        if (camTransitionRef.current.active) {
          const { pos, target } = camTransitionRef.current;
          camera.position.x = THREE.MathUtils.damp(camera.position.x, pos.x, 7.5, dt);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, pos.y, 7.5, dt);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, pos.z, 7.5, dt);
          controls.target.x = THREE.MathUtils.damp(controls.target.x, target.x, 7.5, dt);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, target.y, 7.5, dt);
          controls.target.z = THREE.MathUtils.damp(controls.target.z, target.z, 7.5, dt);
          if (
            camera.position.distanceToSquared(pos) < 0.002 &&
            controls.target.distanceToSquared(target) < 0.002
          ) {
            camera.position.copy(pos);
            controls.target.copy(target);
            camTransitionRef.current.active = false;
          } else {
            camMoving = true;
          }
        }

        const ctrlMoving = controls.update();
        // rigMoving includes the learning-highlight pulse (render
        // loop only); settlement is the mechanism coming to rest.
        const { moving: rigMoving, mechanismMoving } = rig.update(dt);
        if (rigMechanismWasMoving && !mechanismMoving) {
          callbacksRef.current.onMechanismSettled();
        }
        rigMechanismWasMoving = mechanismMoving;

        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          if (disposed) return;
          if (renderDirty || camMoving || rigMoving || (!isSoftwareGl && ctrlMoving)) {
            requestRender();
          }
        };

        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    };

    requestRenderRef.current = requestRender;

    controls.addEventListener('change', requestRender);
    controls.addEventListener('start', () => {
      camTransitionRef.current.active = false;
    });

    // Raycasting for direct 3D touch/click interaction (crank,
    // carriage, clear lever, sliders). The clearing lever can also be
    // dragged around by hand: grab it and sweep; dials it passes
    // clear, a full turn clears both registers. A plain tap on it
    // clears both (animated full sweep via App).
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;
    let downTime = 0;

    const pickPart = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(rig.interactables, false);
      // In xray view the shells are transparent, so a marker behind
      // them should still be grabbable: prefer a marker hit over
      // the shell/carriage hit in front of it.
      if (cutawayRef.current > 0.5) {
        const markerHit = hits.find(
          (h) => h.object.userData.interactType === 'marker',
        );
        if (markerHit) return markerHit;
      }
      return hits[0] ?? null;
    };

    interface ClearDragState {
      pointerId: number;
      startX: number;
      startY: number;
      planeY: number;
      lastAngle: number;
      totalDelta: number;
      moved: boolean;
    }
    let clearDragState: ClearDragState | null = null;
    interface SliderDragState {
      pointerId: number;
      index: number;
      startX: number;
      startY: number;
      startValue: number;
      /** Screen pixels per digit at the grab point (signed: dragging
       * down-screen increases the value in normal views). */
      pxPerDigit: number;
      lastRounded: number;
      moved: boolean;
    }
    let sliderDragState: SliderDragState | null = null;
    interface MarkerDragState {
      pointerId: number;
      system: MarkerSystem;
      index: number;
      planeY: number;
      lastAngle: number;
      totalDelta: number;
    }
    let markerDragState: MarkerDragState | null = null;
    // Pointer whose lever grab was refused by the interlock: swallow
    // the whole gesture so it neither drags the lever nor orbits
    // the camera nor registers as a tap on release.
    let swallowedPointerId: number | null = null;
    const dragPlane = new THREE.Plane();
    const dragPoint = new THREE.Vector3();

    const pointerAngle = (e: PointerEvent, planeY: number): number | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      dragPlane.set(new THREE.Vector3(0, 1, 0), -planeY);
      if (!raycaster.ray.intersectPlane(dragPlane, dragPoint)) return null;
      return rig.clearPointerAngle(dragPoint);
    };

    // Screen pixels one digit of lever travel (2.0mm) spans at the
    // grab point, so the knob tracks the pointer 1:1. Floored at
    // 10px/digit: on a phone the projected travel is ~8px/digit,
    // too twitchy to land on a detent with a fingertip.
    const sliderPxPerDigit = (hitPoint: THREE.Vector3): number => {
      const rect = renderer.domElement.getBoundingClientRect();
      const a = hitPoint.clone().project(camera);
      // Lever travel is along world -Y (model -Z) as the value grows.
      const b = hitPoint
        .clone()
        .add(new THREE.Vector3(0, -2.0 * (2.1 / 53), 0))
        .project(camera);
      const dy = (-(b.y - a.y) / 2) * rect.height;
      if (!Number.isFinite(dy) || Math.abs(dy) < 10) {
        return dy < 0 ? -10 : 10;
      }
      return dy;
    };

    const markerPointerAngle = (
      e: PointerEvent,
      system: MarkerSystem,
      planeY: number,
    ): number | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      dragPlane.set(new THREE.Vector3(0, 1, 0), -planeY);
      if (!raycaster.ray.intersectPlane(dragPlane, dragPoint)) return null;
      return rig.markerPointerAngle(system, dragPoint);
    };

    // Capture phase: grabbing a lever must win over OrbitControls.
    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
      downTime = performance.now();
      if (clearDragState || sliderDragState || markerDragState) return;
      const hit = pickPart(e);
      const data = hit?.object.userData as
        | {
            interactType?: string;
            sliderIndex?: number;
            markerSystem?: MarkerSystem;
            markerIndex?: number;
          }
        | undefined;
      if (
        !hit ||
        (data?.interactType !== 'clear' &&
          data?.interactType !== 'slider' &&
          data?.interactType !== 'marker')
      ) {
        return;
      }
      if (data.interactType === 'marker') {
        const system = data.markerSystem;
        const index = data.markerIndex;
        const angle =
          system !== undefined
            ? markerPointerAngle(e, system, hit.point.y)
            : null;
        if (
          system === undefined ||
          typeof index !== 'number' ||
          angle === null ||
          !rig.beginMarkerDrag(system, index)
        ) {
          // Refused (exploded view): swallow like a locked lever.
          swallowedPointerId = e.pointerId;
          e.stopPropagation();
          e.preventDefault();
          return;
        }
        callbacksRef.current.onMarkerDragStart();
        markerDragState = {
          pointerId: e.pointerId,
          system,
          index,
          planeY: hit.point.y,
          lastAngle: angle,
          totalDelta: 0,
        };
        controls.enabled = false;
        renderer.domElement.setPointerCapture(e.pointerId);
        renderer.domElement.style.cursor = 'grabbing';
        e.stopPropagation();
        e.preventDefault();
        requestRender();
        return;
      }
      if (data.interactType === 'slider') {
        const index = data.sliderIndex;
        const startValue =
          typeof index === 'number' ? (slidersRef.current[index] ?? 0) : 0;
        if (
          typeof index !== 'number' ||
          sliderDragLockedRef.current ||
          !rig.beginSliderDrag(index, startValue)
        ) {
          // Interlock refused the grab: swallow the gesture like a
          // refused clear-lever grab (no drag, no orbit, no tap).
          swallowedPointerId = e.pointerId;
          e.stopPropagation();
          e.preventDefault();
          return;
        }
        callbacksRef.current.onSliderDragStart(index, startValue);
        sliderDragState = {
          pointerId: e.pointerId,
          index,
          startX: e.clientX,
          startY: e.clientY,
          startValue,
          pxPerDigit: sliderPxPerDigit(hit.point),
          lastRounded: startValue,
          moved: false,
        };
        controls.enabled = false;
        renderer.domElement.setPointerCapture(e.pointerId);
        renderer.domElement.style.cursor = 'grabbing';
        e.stopPropagation();
        e.preventDefault();
        requestRender();
        return;
      }
      const angle = pointerAngle(e, hit.point.y);
      if (angle === null || clearDragLockedRef.current || !rig.beginClearDrag()) {
        swallowedPointerId = e.pointerId;
        e.stopPropagation();
        e.preventDefault();
        return;
      }
      callbacksRef.current.onClearDragStart();
      clearDragState = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        planeY: hit.point.y,
        lastAngle: angle,
        totalDelta: 0,
        moved: false,
      };
      controls.enabled = false;
      renderer.domElement.setPointerCapture(e.pointerId);
      renderer.domElement.style.cursor = 'grabbing';
      e.stopPropagation();
      e.preventDefault();
      requestRender();
    };

    const updateSliderDrag = (e: PointerEvent) => {
      const drag = sliderDragState;
      if (!drag || e.pointerId !== drag.pointerId) return;
      if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > 6) {
        drag.moved = true;
      }
      if (!drag.moved) return;
      const value = THREE.MathUtils.clamp(
        drag.startValue + (e.clientY - drag.startY) / drag.pxPerDigit,
        0,
        9,
      );
      rig.dragSliderTo(value);
      const rounded = Math.round(value);
      if (rounded !== drag.lastRounded) {
        drag.lastRounded = rounded;
        callbacksRef.current.onSliderDrag(drag.index, rounded);
      }
    };

    const finishSliderDrag = (e: PointerEvent) => {
      const drag = sliderDragState;
      if (!drag || e.pointerId !== drag.pointerId) return;
      if (e.type === 'pointerup') updateSliderDrag(e);
      sliderDragState = null;
      controls.enabled = true;
      renderer.domElement.style.cursor = '';
      if (!drag.moved) {
        // Short tap without travel: keep the old behaviour, one
        // step down (+1, wrapping 9 -> 0). A long stationary press
        // is not a tap.
        rig.cancelSliderDrag();
        callbacksRef.current.onSliderDragCancel(drag.index, drag.startValue);
        if (performance.now() - downTime <= 360) {
          callbacksRef.current.onTapSlider(drag.index);
        }
      } else {
        const snapped = rig.endSliderDrag();
        if (snapped !== null) {
          callbacksRef.current.onSliderDragEnd(drag.index, snapped);
        } else {
          callbacksRef.current.onSliderDragCancel(drag.index, drag.startValue);
        }
      }
      requestRender();
    };

    const cancelSliderDrag = (e: PointerEvent) => {
      const drag = sliderDragState;
      if (!drag || e.pointerId !== drag.pointerId) return;
      sliderDragState = null;
      const start = rig.cancelSliderDrag() ?? drag.startValue;
      controls.enabled = true;
      renderer.domElement.style.cursor = '';
      callbacksRef.current.onSliderDragCancel(drag.index, start);
      requestRender();
    };

    const updateClearDrag = (e: PointerEvent) => {
      const drag = clearDragState;
      if (!drag || e.pointerId !== drag.pointerId) return;
      if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > 6) {
        drag.moved = true;
      }
      const angle = pointerAngle(e, drag.planeY);
      if (angle === null) return;
      let delta = angle - drag.lastAngle;
      delta = ((delta + 540) % 360) - 180;
      drag.lastAngle = angle;
      drag.totalDelta += delta;
      // A grab near the axis can sweep many degrees within a few
      // screen pixels; that is a drag, not a tap.
      if (Math.abs(drag.totalDelta) >= 2) drag.moved = true;
      rig.dragClearBy(drag.totalDelta);
    };

    const updateMarkerDrag = (e: PointerEvent) => {
      const drag = markerDragState;
      if (!drag || e.pointerId !== drag.pointerId) return;
      const angle = markerPointerAngle(e, drag.system, drag.planeY);
      if (angle === null) return;
      let delta = angle - drag.lastAngle;
      delta = ((delta + 540) % 360) - 180;
      drag.lastAngle = angle;
      drag.totalDelta += delta;
      rig.dragMarkerBy(drag.totalDelta);
    };

    const finishMarkerDrag = (e: PointerEvent) => {
      const drag = markerDragState;
      if (!drag || e.pointerId !== drag.pointerId) return;
      if (e.type === 'pointerup') updateMarkerDrag(e);
      markerDragState = null;
      rig.endMarkerDrag();
      controls.enabled = true;
      renderer.domElement.style.cursor = '';
      callbacksRef.current.onMarkerDragEnd();
      requestRender();
    };

    const cancelMarkerDrag = (e: PointerEvent) => {
      const drag = markerDragState;
      if (!drag || e.pointerId !== drag.pointerId) return;
      markerDragState = null;
      rig.cancelMarkerDrag();
      controls.enabled = true;
      renderer.domElement.style.cursor = '';
      callbacksRef.current.onMarkerDragCancel();
      requestRender();
    };

    const onPointerMove = (e: PointerEvent) => {
      if (markerDragState && e.pointerId === markerDragState.pointerId) {
        const events = e.getCoalescedEvents?.() ?? [];
        if (events.length > 0) events.forEach(updateMarkerDrag);
        else updateMarkerDrag(e);
        requestRender();
        return;
      }
      if (sliderDragState && e.pointerId === sliderDragState.pointerId) {
        const events = e.getCoalescedEvents?.() ?? [];
        if (events.length > 0) events.forEach(updateSliderDrag);
        else updateSliderDrag(e);
        requestRender();
        return;
      }
      if (!clearDragState || e.pointerId !== clearDragState.pointerId) return;
      // Fast flicks coalesce moves; replay every sub-event so the
      // angle delta never jumps far enough to wrap the wrong way.
      const events = e.getCoalescedEvents?.() ?? [];
      if (events.length > 0) events.forEach(updateClearDrag);
      else updateClearDrag(e);
      requestRender();
    };

    const finishClearDrag = (e: PointerEvent) => {
      const drag = clearDragState;
      if (!drag || e.pointerId !== drag.pointerId) return;
      // The release point itself may carry the final motion (no
      // pointermove is guaranteed before pointerup on a fast
      // flick); without this the snap is computed from a stale
      // angle. Pointercancel coordinates are unreliable, skip it.
      if (e.type === 'pointerup') updateClearDrag(e);
      clearDragState = null;
      controls.enabled = true;
      renderer.domElement.style.cursor = '';
      if (!drag.moved) {
        // Plain tap: animated full sweep clearing both registers.
        rig.cancelClearDrag();
        callbacksRef.current.onClearDragCancel();
        callbacksRef.current.onTapClear();
      } else {
        const values = rig.endClearDrag();
        if (values) {
          callbacksRef.current.onClearDragEnd(
            values,
            values.snapDurationSec * 1000,
          );
        } else {
          callbacksRef.current.onClearDragCancel();
        }
      }
      requestRender();
    };

    const cancelClearDrag = (e: PointerEvent) => {
      if (markerDragState && e.pointerId === markerDragState.pointerId) {
        cancelMarkerDrag(e);
        return;
      }
      if (sliderDragState && e.pointerId === sliderDragState.pointerId) {
        cancelSliderDrag(e);
        return;
      }
      const drag = clearDragState;
      if (!drag || e.pointerId !== drag.pointerId) return;
      clearDragState = null;
      rig.cancelClearDrag();
      controls.enabled = true;
      renderer.domElement.style.cursor = '';
      callbacksRef.current.onClearDragCancel();
      requestRender();
    };

    const onPointerUp = (e: PointerEvent) => {
      if (swallowedPointerId === e.pointerId) {
        swallowedPointerId = null;
        return;
      }
      if (markerDragState) {
        finishMarkerDrag(e);
        return;
      }
      if (sliderDragState) {
        finishSliderDrag(e);
        return;
      }
      if (clearDragState) {
        finishClearDrag(e);
        return;
      }
      const dist = Math.hypot(e.clientX - downX, e.clientY - downY);
      const elapsed = performance.now() - downTime;
      // Only treat short non-drag gestures as 3D part taps
      if (dist > 9 || elapsed > 360) return;

      const hit = pickPart(e);
      if (!hit) return;

      const data = hit.object.userData as {
        interactType?: string;
        sliderIndex?: number;
      };
      if (data.interactType === 'crank') {
        callbacksRef.current.onTapCrank();
      } else if (data.interactType === 'carriage') {
        callbacksRef.current.onTapCarriage();
      } else if (data.interactType === 'clear') {
        callbacksRef.current.onTapClear();
      } else if (data.interactType === 'reverse') {
        callbacksRef.current.onTapReverse();
      } else if (data.interactType === 'slider' && typeof data.sliderIndex === 'number') {
        callbacksRef.current.onTapSlider(data.sliderIndex);
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown, true);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointercancel', cancelClearDrag);

    // WebGL context loss/restore safety
    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => {
      setContextLost(false);
      requestRender();
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    // Responsive resize observer
    const handleResize = () => {
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    };
    const ro = new ResizeObserver(handleResize);
    ro.observe(container);

    // Initial render
    requestRender();

    return () => {
      disposed = true;
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      ro.disconnect();
      controls.removeEventListener('change', requestRender);
      controls.dispose();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown, true);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointercancel', cancelClearDrag);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      rig.dispose();
      envTarget.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      rigRef.current = null;
      requestRenderRef.current = null;
    };
  }, []);

  // Push React state updates to the Three.js rig without recreating WebGL
  useEffect(() => {
    const rig = rigRef.current;
    if (!rig) return;
    rig.setTargets({
      sliders: state.sliders,
      resultValue: state.resultValue,
      counterValue: state.counterValue,
      carriagePos: state.carriagePos,
      isSubtractMode: state.isSubtractMode,
      counterReversed: state.counterReversed,
      cutaway,
      exploded,
      highlight,
    });
    requestRenderRef.current?.();
  }, [state, cutaway, exploded, highlight]);

  // Trigger crank rotation animation
  useEffect(() => {
    if (!crankEvent || crankEvent.seq === lastCrankSeqRef.current) return;
    lastCrankSeqRef.current = crankEvent.seq;
    rigRef.current?.triggerCrank(
      crankEvent.isSubtract,
      crankEvent.carryDigits,
      crankEvent.durationMs / 1000,
    );
    requestRenderRef.current?.();
  }, [crankEvent]);

  // Trigger clearing lever sweep animation
  useEffect(() => {
    if (!clearEvent || clearEvent.seq === lastClearSeqRef.current) return;
    lastClearSeqRef.current = clearEvent.seq;
    rigRef.current?.triggerClear(clearEvent.target);
    requestRenderRef.current?.();
  }, [clearEvent]);

  // Trigger smooth camera preset transitions
  useEffect(() => {
    if (cameraRequestSeq === 0) return;
    const spec = CAMERA_PRESETS[cameraPreset];
    const container = mountRef.current;
    const aspect = container ? container.clientWidth / Math.max(1, container.clientHeight) : 1;

    camTransitionRef.current.pos.set(...framedPos(spec, aspect));
    camTransitionRef.current.target.set(spec.target[0], spec.target[1], spec.target[2]);
    camTransitionRef.current.active = true;
    requestRenderRef.current?.();
  }, [cameraPreset, cameraRequestSeq]);

  return (
    <div className="relative h-full w-full bg-[#16171a]">
      {/* Dedicated isolated WebGL mount container */}
      <div ref={mountRef} className="h-full w-full" aria-label={t('viewport.label')} />

      {contextLost && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#16171a] text-center p-6">
          <div className="max-w-xs space-y-2">
            <p className="font-display text-lg text-[#edeae3]">{t('viewport.paused')}</p>
            <p className="text-xs text-[#a8a298]">
              {t('viewport.restoring')}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
