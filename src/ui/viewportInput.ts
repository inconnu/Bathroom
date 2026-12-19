/**
 * Pointer and keyboard input for the plan viewport: wheel zoom about the pointer, drag-to-pan on empty space (or
 * anywhere while Space is held) and the cursor readout. Turns screen positions into inches only via viewport.ts.
 */

import type { Point } from '../model/geometry.ts';
import { pan, toModel, wheelFactor, zoomAt, type ViewState } from '../render/viewport.ts';

export interface ViewportInputHost {
  getView(): ViewState;
  setView(view: ViewState): void;
  /** Called with the model position under the pointer, or null when the pointer leaves the plan. */
  onCursor(model: Point | null): void;
}

/** Elements (and their descendants) marked with this attribute do not start a pan; later features use it for objects. */
export const NO_PAN_ATTR = 'data-no-pan';

function isTypingTarget(t: EventTarget | null): boolean {
  return t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName));
}

export function attachViewportInput(svg: SVGSVGElement, host: ViewportInputHost): () => void {
  let spaceDown = false;
  let drag: { id: number; last: Point } | null = null;

  const local = (e: { clientX: number; clientY: number }): Point => {
    const r = svg.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    host.setView(zoomAt(host.getView(), wheelFactor(e.deltaY), local(e)));
  };

  const onPointerDown = (e: PointerEvent): void => {
    if (e.button !== 0 && e.button !== 1) return;
    const target = e.target instanceof Element ? e.target : null;
    if (!spaceDown && e.button === 0 && target?.closest(`[${NO_PAN_ATTR}]`)) return;
    drag = { id: e.pointerId, last: local(e) };
    svg.setPointerCapture(e.pointerId);
    svg.classList.add('is-panning');
    e.preventDefault();
  };

  const onPointerMove = (e: PointerEvent): void => {
    const p = local(e);
    if (drag !== null && drag.id === e.pointerId) {
      const dx = p.x - drag.last.x;
      const dy = p.y - drag.last.y;
      drag.last = p;
      if (dx !== 0 || dy !== 0) host.setView(pan(host.getView(), dx, dy));
    }
    host.onCursor(toModel(host.getView(), p));
  };

  const endDrag = (e: PointerEvent): void => {
    if (drag === null || drag.id !== e.pointerId) return;
    drag = null;
    if (svg.hasPointerCapture(e.pointerId)) svg.releasePointerCapture(e.pointerId);
    svg.classList.remove('is-panning');
  };

  const onLeave = (): void => {
    if (drag === null) host.onCursor(null);
  };

  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.code === 'Space' && !isTypingTarget(e.target)) {
      spaceDown = true;
      svg.classList.add('is-pan-ready');
      // Keep Space from scrolling the page or re-clicking a focused toolbar button while panning.
      if (!(e.target instanceof HTMLButtonElement)) e.preventDefault();
    }
  };
  const onKeyUp = (e: KeyboardEvent): void => {
    if (e.code === 'Space') {
      spaceDown = false;
      svg.classList.remove('is-pan-ready');
    }
  };

  svg.addEventListener('wheel', onWheel, { passive: false });
  svg.addEventListener('pointerdown', onPointerDown);
  svg.addEventListener('pointermove', onPointerMove);
  svg.addEventListener('pointerup', endDrag);
  svg.addEventListener('pointercancel', endDrag);
  svg.addEventListener('pointerleave', onLeave);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  return () => {
    svg.removeEventListener('wheel', onWheel);
    svg.removeEventListener('pointerdown', onPointerDown);
    svg.removeEventListener('pointermove', onPointerMove);
    svg.removeEventListener('pointerup', endDrag);
    svg.removeEventListener('pointercancel', endDrag);
    svg.removeEventListener('pointerleave', onLeave);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
  };
}
