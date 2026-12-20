/**
 * Camera controls for the 3D view: the orbit view (OrbitControls) and first-person walk mode (FEAT-016).
 *
 * Every controls object reports camera changes through `onChange`, so the view renders on demand instead of running
 * a continuous animation loop. `update(dt)` is called each frame while `animating` is true: walk mode animates while a
 * movement key is held; orbit has no damping and never animates.
 *
 * Walk mode: W/A/S/D (or the arrow keys) move, Shift runs, the mouse looks around. A click on the canvas requests
 * pointer lock when the browser supports it; without a lock (refused, unsupported, or headless test browsers) dragging
 * on the canvas looks around instead. Escape, or the browser releasing the pointer lock (which Escape does while
 * locked), calls `onExit`. The movement, look and collision math live in the pure walk.ts.
 */

import type { PerspectiveCamera } from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { Rect } from '../model/geometry.ts';
import type { OrbitHome } from './sceneModel.ts';
import { applyLook, EYE_HEIGHT, isMoving, NO_KEYS, stepWalk, type WalkKeys, type WalkPose } from './walk.ts';

/** The camera modes the view supports. */
export type CameraMode = 'orbit' | 'walk';

export interface ViewControls {
  readonly mode: CameraMode;
  /** True while the controls need `update` every frame (e.g. a movement key is held). */
  readonly animating: boolean;
  /** Advances the controls by `dt` seconds. Returns true when the camera moved. */
  update(dt: number): boolean;
  dispose(): void;
}

/** Orbit controls around `home.target`; `onChange` fires whenever the user rotates, zooms or pans. */
export function createOrbitControls(
  camera: PerspectiveCamera,
  dom: HTMLElement,
  home: OrbitHome,
  onChange: () => void,
): ViewControls {
  const controls = new OrbitControls(camera, dom);
  controls.target.set(...home.target);
  controls.enableDamping = false;
  controls.screenSpacePanning = false;
  controls.minDistance = 24;
  controls.maxDistance = 2000;
  // Never look up from under the floor.
  controls.maxPolarAngle = Math.PI / 2 - 0.05;
  controls.update();
  controls.addEventListener('change', onChange);
  return {
    mode: 'orbit',
    animating: false,
    update: () => controls.update(),
    dispose: () => {
      controls.removeEventListener('change', onChange);
      controls.dispose();
    },
  };
}

export interface WalkControls extends ViewControls {
  readonly mode: 'walk';
  /** The walker's current plan position and view direction. */
  readonly pose: WalkPose;
  /** Replaces the collision rects (e.g. after a phase change). */
  setObstacles(rects: readonly Rect[]): void;
}

export interface WalkOptions {
  readonly start: WalkPose;
  readonly obstacles: readonly Rect[];
  /** The camera moved or turned; render a frame (and keep rendering while `animating`). */
  readonly onChange: () => void;
  /** The user asked to leave walk mode (Escape, or the pointer lock was released). */
  readonly onExit: () => void;
}

/** Movement keys by `KeyboardEvent.code`, so they work on any keyboard layout. */
const KEY_CODES: Readonly<Record<string, keyof WalkKeys>> = Object.freeze({
  KeyW: 'forward',
  ArrowUp: 'forward',
  KeyS: 'back',
  ArrowDown: 'back',
  KeyA: 'left',
  ArrowLeft: 'left',
  KeyD: 'right',
  ArrowRight: 'right',
  ShiftLeft: 'run',
  ShiftRight: 'run',
});

/** A press that moves less than this (CSS px) before release is a click (asks for pointer lock), not a drag-look. */
const CLICK_SLOP = 4;

function isTypingTarget(t: EventTarget | null): boolean {
  return t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName));
}

/** First-person controls for `camera`, listening on `dom` (the canvas) and the window's keyboard. */
export function createWalkControls(camera: PerspectiveCamera, dom: HTMLElement, opts: WalkOptions): WalkControls {
  let pose = opts.start;
  let obstacles = opts.obstacles;
  let keys: WalkKeys = NO_KEYS;
  let wasLocked = false;
  let drag: { id: number; x: number; y: number; moved: number } | null = null;

  const apply = (): void => {
    camera.rotation.set(pose.pitch, pose.yaw, 0, 'YXZ');
    camera.position.set(pose.x, EYE_HEIGHT, pose.y);
    camera.updateMatrixWorld();
  };
  apply();

  const locked = (): boolean => document.pointerLockElement === dom;

  const look = (mx: number, my: number): void => {
    if (mx === 0 && my === 0) return;
    pose = applyLook(pose, mx, my);
    apply();
    opts.onChange();
  };

  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.defaultPrevented || isTypingTarget(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      opts.onExit();
      return;
    }
    const k = KEY_CODES[e.code];
    if (k === undefined) return;
    e.preventDefault();
    if (keys[k]) return;
    keys = { ...keys, [k]: true };
    opts.onChange();
  };
  const onKeyUp = (e: KeyboardEvent): void => {
    const k = KEY_CODES[e.code];
    if (k === undefined || !keys[k]) return;
    keys = { ...keys, [k]: false };
  };
  // Releasing every key when the window loses focus avoids walking on forever after an alt-tab.
  const onBlur = (): void => {
    keys = NO_KEYS;
  };

  const onPointerDown = (e: PointerEvent): void => {
    if (e.button !== 0 || locked()) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0 };
    dom.setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e: PointerEvent): void => {
    if (locked()) {
      look(e.movementX, e.movementY);
      return;
    }
    if (drag === null || e.pointerId !== drag.id) return;
    const mx = e.clientX - drag.x;
    const my = e.clientY - drag.y;
    drag = { ...drag, x: e.clientX, y: e.clientY, moved: drag.moved + Math.abs(mx) + Math.abs(my) };
    look(mx, my);
  };
  const onPointerUp = (e: PointerEvent): void => {
    if (drag === null || e.pointerId !== drag.id) return;
    const click = drag.moved < CLICK_SLOP;
    drag = null;
    if (dom.hasPointerCapture?.(e.pointerId)) dom.releasePointerCapture(e.pointerId);
    if (click) requestLock();
  };
  const onPointerCancel = (): void => {
    drag = null;
  };

  const requestLock = (): void => {
    if (typeof dom.requestPointerLock !== 'function') return;
    try {
      // Chrome returns a promise that rejects when the lock is refused; Safari returns undefined. Drag-look remains.
      const r = dom.requestPointerLock() as unknown;
      if (r instanceof Promise) r.catch(() => undefined);
    } catch {
      // Unsupported or refused: drag-to-look still works.
    }
  };
  const onLockChange = (): void => {
    if (locked()) {
      wasLocked = true;
    } else if (wasLocked) {
      // Escape while locked is consumed by the browser and only releases the lock: treat that as leaving walk mode.
      wasLocked = false;
      opts.onExit();
    }
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  dom.addEventListener('pointerdown', onPointerDown);
  dom.addEventListener('pointermove', onPointerMove);
  dom.addEventListener('pointerup', onPointerUp);
  dom.addEventListener('pointercancel', onPointerCancel);
  document.addEventListener('pointerlockchange', onLockChange);

  return {
    mode: 'walk',
    get animating() {
      return isMoving(keys);
    },
    get pose() {
      return pose;
    },
    setObstacles(rects) {
      obstacles = rects;
    },
    update(dt) {
      const next = stepWalk(pose, keys, dt, obstacles);
      if (next === pose || (next.x === pose.x && next.y === pose.y)) return false;
      pose = next;
      apply();
      return true;
    },
    dispose() {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      dom.removeEventListener('pointerdown', onPointerDown);
      dom.removeEventListener('pointermove', onPointerMove);
      dom.removeEventListener('pointerup', onPointerUp);
      dom.removeEventListener('pointercancel', onPointerCancel);
      document.removeEventListener('pointerlockchange', onLockChange);
      wasLocked = false;
      if (locked()) document.exitPointerLock();
    },
  };
}
