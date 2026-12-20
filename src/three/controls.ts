/**
 * Camera controls for the 3D view. Only the orbit view exists today; first-person walk mode (WASD + pointer lock,
 * eye height 64", wall collision) is FEAT-016 and plugs in here as a second `ViewControls` implementation.
 *
 * Every controls object reports camera changes through `onChange`, so the view renders on demand instead of running
 * a continuous animation loop. `update(dt)` is called each frame while `animating` is true (walk mode will need it
 * for key-held movement; orbit has no damping and never animates).
 */

import type { PerspectiveCamera } from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { OrbitHome } from './sceneModel.ts';

/** The camera modes the view supports. `walk` is reserved for FEAT-016. */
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
