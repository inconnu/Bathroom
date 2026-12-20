/**
 * Pointer and keyboard input for placed objects: click or Tab to select, click on empty plan space (without
 * dragging) or Escape to deselect, R to rotate and Delete/Backspace to delete the selection. The host decides
 * whether anything is editable (only the After phase is), so in Before every handler here is a no-op.
 *
 * Drag-move, arrow nudges and resize handles (FEAT-008) hook in at `onObjectPointerDown` and `onKeyDown`.
 */

/** Pointer travel (screen px) below which a press on empty space counts as a click that clears the selection. */
export const CLICK_SLOP_PX = 4;

export interface ObjectInputHost {
  /** True when the layout can be edited (the After phase). */
  isEditable(): boolean;
  getSelection(): string | null;
  /** Selects an object (or clears the selection with null). `focus` asks to move keyboard focus to it. */
  select(id: string | null, focus: boolean): void;
  rotateSelected(): void;
  deleteSelected(): void;
}

/** The object id a DOM event target belongs to, if it is inside an `obj-<id>` group. */
export function objectIdOf(target: EventTarget | null): string | null {
  if (!(target instanceof Element)) return null;
  const g = target.closest('[data-testid^="obj-"]');
  if (g === null) return null;
  const id = g.getAttribute('data-id');
  return id === null || id === '' ? null : id;
}

function isTypingTarget(t: EventTarget | null): boolean {
  return t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName));
}

export function attachObjectInput(svg: SVGSVGElement, host: ObjectInputHost): () => void {
  let press: { id: number; x: number; y: number } | null = null;
  // Set by a press on an object; the following compatibility mousedown must not move focus.
  let objectPressed = false;

  const onPointerDown = (e: PointerEvent): void => {
    if (e.button !== 0 || !host.isEditable()) return;
    const id = objectIdOf(e.target);
    if (id === null) {
      press = { id: e.pointerId, x: e.clientX, y: e.clientY };
      return;
    }
    press = null;
    objectPressed = true;
    // FEAT-008: start a move drag here (history.beginDrag) after selecting.
    host.select(id, true);
  };

  const onPointerUp = (e: PointerEvent): void => {
    const p = press;
    press = null;
    if (p === null || p.id !== e.pointerId || !host.isEditable()) return;
    if (Math.hypot(e.clientX - p.x, e.clientY - p.y) <= CLICK_SLOP_PX) host.select(null, false);
  };

  // The press re-renders the plan, which replaces the pressed element (so the mousedown may target an ancestor);
  // stop the browser's own mousedown focus handling so it doesn't blur the freshly focused replacement.
  const onMouseDown = (e: MouseEvent): void => {
    if (objectPressed || (host.isEditable() && objectIdOf(e.target) !== null)) e.preventDefault();
    objectPressed = false;
  };

  // Tab (or any focus move) onto an object selects it.
  const onFocusIn = (e: FocusEvent): void => {
    if (!host.isEditable()) return;
    const id = objectIdOf(e.target);
    if (id !== null && id !== host.getSelection()) host.select(id, true);
  };

  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.defaultPrevented || isTypingTarget(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (!host.isEditable() || host.getSelection() === null) return;
    switch (e.key) {
      case 'r':
      case 'R':
        e.preventDefault();
        host.rotateSelected();
        break;
      case 'Delete':
      case 'Backspace':
        e.preventDefault();
        host.deleteSelected();
        break;
      case 'Escape':
        host.select(null, false);
        break;
      // FEAT-008: arrow-key nudges (1", Shift = 6").
    }
  };

  svg.addEventListener('pointerdown', onPointerDown);
  svg.addEventListener('pointerup', onPointerUp);
  svg.addEventListener('pointercancel', onPointerUp);
  svg.addEventListener('mousedown', onMouseDown);
  svg.addEventListener('focusin', onFocusIn);
  window.addEventListener('keydown', onKeyDown);

  return () => {
    svg.removeEventListener('pointerdown', onPointerDown);
    svg.removeEventListener('pointerup', onPointerUp);
    svg.removeEventListener('pointercancel', onPointerUp);
    svg.removeEventListener('mousedown', onMouseDown);
    svg.removeEventListener('focusin', onFocusIn);
    window.removeEventListener('keydown', onKeyDown);
  };
}
