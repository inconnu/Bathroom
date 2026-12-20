/**
 * The Three.js renderer for the 3D view. This module (and Three.js with it) is loaded lazily, with a dynamic
 * `import()`, the first time the user switches to 3D, so the initial 2D bundle carries no Three.js code.
 *
 * Each `SceneBox` from sceneModel.ts becomes one mesh: a shared unit cube scaled to the box, with one Lambert material
 * per colour. The view renders on demand (when the camera moves, the model changes or the canvas resizes), never in a
 * busy loop. `dispose()` releases every geometry, material, the controls and the WebGL context, so toggling 2D/3D
 * repeatedly leaks nothing.
 *
 * The canvas carries `data-testid="three-canvas"` and, for tests, `data-mesh-count` (meshes in the scene),
 * `data-wall-mesh-count`, `data-object-mesh-count`, `data-phase`, `data-camera-mode` and `data-camera` (camera
 * position as `x,y,height` plan inches, updated on every frame drawn) and `data-camera-yaw` (view heading in degrees,
 * counter-clockwise from north).
 *
 * Camera modes: `orbit` (default) and `walk` (FEAT-016, first person). `setCameraMode` swaps the `ViewControls`;
 * walk mode asks the app for the collision rects and start pose through `MountOptions.walkWorld`, and reports leaving
 * walk mode on its own (Escape, pointer lock released) through `MountOptions.onCameraMode`.
 */

import {
  BoxGeometry,
  Color,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  MeshLambertMaterial,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
} from 'three';
import type { Rect } from '../model/geometry.ts';
import { createOrbitControls, createWalkControls, type CameraMode, type ViewControls, type WalkControls } from './controls.ts';
import { boxTransform, orbitHome, SCENE_COLORS, toScene, type SceneModel } from './sceneModel.ts';
import type { WalkPose } from './walk.ts';

/** What walk mode needs from the app for the scene on show: the walls to collide with and where to start. */
export interface WalkWorld {
  readonly obstacles: readonly Rect[];
  readonly start: WalkPose;
}

export interface MountOptions {
  /** The walk-mode world for the current `(plan, phase, layout)`; asked on entering walk mode and on `setModel`. */
  readonly walkWorld?: () => WalkWorld;
  /** Called when the view changes camera mode by itself (walk mode exited with Escape or a lost pointer lock). */
  readonly onCameraMode?: (mode: CameraMode) => void;
}

export interface ThreeView {
  readonly canvas: HTMLCanvasElement;
  /** Replaces the meshes with a new model (e.g. after a phase change or a config load). */
  setModel(model: SceneModel): void;
  /** The active camera mode. */
  readonly cameraMode: CameraMode;
  /**
   * Switches the camera mode. `walk` starts first person at `walkWorld().start`; `orbit` returns to the default orbit
   * framing. Returns false (and changes nothing) when walk mode is unavailable (no `walkWorld`) or the view is disposed.
   */
  setCameraMode(mode: CameraMode): boolean;
  dispose(): void;
}

export type MountResult = { ok: true; view: ThreeView } | { ok: false; reason: string };

/** True when the browser can create a WebGL 2 context (Three.js needs WebGL 2). The probe context is released. */
export function webgl2Available(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2');
    if (gl === null) return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}

const NO_WEBGL = 'This browser could not start WebGL, so the 3D view is unavailable. The 2D plan still works.';

const ORBIT_LABEL = '3D view of the floor plan (view only). Drag to orbit, scroll to zoom.';
const WALK_LABEL =
  '3D walk mode. W A S D or the arrow keys walk, Shift runs, drag or click and move the mouse to look, Escape returns to orbit.';

/** Vertical field of view, degrees. */
const FOV = 50;

/**
 * Mounts a 3D view of `model` into `container` (which must be positioned; the canvas fills it). Returns
 * `{ok: false}` with a user-facing reason, and leaves nothing behind, when WebGL is unavailable.
 */
export function mountThreeView(container: HTMLElement, model: SceneModel, options: MountOptions = {}): MountResult {
  if (!webgl2Available()) return { ok: false, reason: NO_WEBGL };
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ antialias: true });
  } catch {
    return { ok: false, reason: NO_WEBGL };
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const canvas = renderer.domElement;
  canvas.className = 'three-canvas';
  canvas.dataset.testid = 'three-canvas';
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', ORBIT_LABEL);
  container.append(canvas);

  const scene = new Scene();
  scene.background = new Color(SCENE_COLORS.background);
  scene.add(new HemisphereLight(0xffffff, 0x8a8f96, 2.2));
  const sun = new DirectionalLight(0xffffff, 1.6);
  sun.position.set(...toScene(-200, -300, 600));
  scene.add(sun);

  const camera = new PerspectiveCamera(FOV, 1, 1, 10_000);
  const home = orbitHome(model.bounds, model.height);
  camera.position.set(...home.position);

  // One unit cube shared by every mesh; one material per colour, kept across model changes.
  const unitBox = new BoxGeometry(1, 1, 1);
  const materials = new Map<number, MeshLambertMaterial>();
  const material = (color: number): MeshLambertMaterial => {
    let m = materials.get(color);
    if (m === undefined) {
      m = new MeshLambertMaterial({ color });
      materials.set(color, m);
    }
    return m;
  };
  let meshes: Mesh[] = [];

  let frame = 0;
  let disposed = false;
  let lastTime = 0;
  const draw = (): void => {
    frame = 0;
    if (disposed) return;
    renderer.render(scene, camera);
    // Test/validator hook: the camera position in plan terms (x east, y south, height), inches.
    const p = camera.position;
    canvas.dataset.camera = [p.x, p.z, p.y].map((v) => Math.round(v)).join(',');
    const yaw = controls.mode === 'walk' ? (controls as WalkControls).pose.yaw : camera.rotation.y;
    canvas.dataset.cameraYaw = String(Math.round((yaw * 180) / Math.PI));
  };
  const requestRender = (): void => {
    if (frame === 0 && !disposed) frame = requestAnimationFrame(tick);
  };
  // Runs one frame; keeps going only while the controls animate (walk mode, FEAT-016).
  function tick(time: number): void {
    const dt = lastTime === 0 ? 0 : Math.min(0.1, (time - lastTime) / 1000);
    lastTime = time;
    controls.update(dt);
    draw();
    if (controls.animating) requestRender();
    else lastTime = 0;
  }

  let controls: ViewControls = createOrbitControls(camera, canvas, home, requestRender);

  const switchTo = (mode: CameraMode): boolean => {
    if (disposed) return false;
    if (mode === controls.mode) return true;
    let next: ViewControls;
    if (mode === 'walk') {
      if (options.walkWorld === undefined) return false;
      const world = options.walkWorld();
      next = createWalkControls(camera, canvas, {
        start: world.start,
        obstacles: world.obstacles,
        onChange: requestRender,
        onExit: () => {
          // Leave walk mode after the current event has been handled (the exit comes from a controls listener).
          queueMicrotask(() => {
            if (!disposed && controls.mode === 'walk' && switchTo('orbit')) options.onCameraMode?.('orbit');
          });
        },
      });
    } else {
      camera.position.set(...home.position);
      next = createOrbitControls(camera, canvas, home, requestRender);
    }
    controls.dispose();
    controls = next;
    canvas.dataset.cameraMode = mode;
    canvas.setAttribute('aria-label', mode === 'walk' ? WALK_LABEL : ORBIT_LABEL);
    requestRender();
    return true;
  };

  const resize = (): void => {
    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    requestRender();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(container);

  const setModel = (next: SceneModel): void => {
    for (const m of meshes) scene.remove(m);
    meshes = next.boxes.map((b) => {
      const mesh = new Mesh(unitBox, material(b.color));
      const t = boxTransform(b);
      mesh.position.set(...t.center);
      mesh.scale.set(...t.size);
      mesh.name = b.id;
      mesh.userData = { role: b.role, wallId: b.wallId, openingId: b.openingId, objectId: b.objectId, kind: b.kind };
      return mesh;
    });
    if (meshes.length > 0) scene.add(...meshes);
    let count = 0;
    scene.traverse((o) => {
      if (o instanceof Mesh) count++;
    });
    canvas.dataset.meshCount = String(count);
    canvas.dataset.wallMeshCount = String(next.wallMeshCount);
    canvas.dataset.objectMeshCount = String(next.objectMeshCount);
    canvas.dataset.phase = next.phase;
    if (controls.mode === 'walk' && options.walkWorld !== undefined) {
      (controls as WalkControls).setObstacles(options.walkWorld().obstacles);
    }
    requestRender();
  };

  setModel(model);
  canvas.dataset.cameraMode = controls.mode;
  resize();

  return {
    ok: true,
    view: {
      canvas,
      setModel,
      get cameraMode() {
        return controls.mode;
      },
      setCameraMode: switchTo,
      dispose() {
        if (disposed) return;
        disposed = true;
        if (frame !== 0) cancelAnimationFrame(frame);
        observer.disconnect();
        controls.dispose();
        controls = { mode: controls.mode, animating: false, update: () => false, dispose: () => undefined };
        for (const m of meshes) scene.remove(m);
        meshes = [];
        unitBox.dispose();
        for (const m of materials.values()) m.dispose();
        materials.clear();
        renderer.dispose();
        renderer.forceContextLoss();
        canvas.remove();
      },
    },
  };
}
