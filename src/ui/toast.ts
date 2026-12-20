/**
 * The `toast` status line: one fixed element at the bottom of the page for status and error messages (saves,
 * loads, storage problems; export/import later). It is always in the DOM and `hidden` when idle. Each message
 * replaces the previous one and hides itself after a few seconds (errors stay longer).
 */

export type ToastKind = 'info' | 'error';

export interface Toast {
  readonly element: HTMLElement;
  show(message: string, kind?: ToastKind): void;
  hide(): void;
}

export const TOAST_INFO_MS = 4000;
export const TOAST_ERROR_MS = 8000;

export function createToast(): Toast {
  const el = document.createElement('div');
  el.className = 'toast';
  el.dataset.testid = 'toast';
  el.setAttribute('role', 'status');
  el.setAttribute('aria-live', 'polite');
  el.hidden = true;

  let timer: ReturnType<typeof setTimeout> | null = null;

  const hide = (): void => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    el.hidden = true;
    el.textContent = '';
    delete el.dataset.kind;
  };

  return {
    element: el,
    show(message, kind = 'info') {
      if (timer !== null) clearTimeout(timer);
      el.textContent = message;
      el.dataset.kind = kind;
      el.classList.toggle('toast--error', kind === 'error');
      el.hidden = false;
      timer = setTimeout(hide, kind === 'error' ? TOAST_ERROR_MS : TOAST_INFO_MS);
    },
    hide,
  };
}
