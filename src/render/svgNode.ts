/**
 * A tiny virtual SVG tree. Renderers build plain `SvgNode` objects (pure and unit-testable without a DOM); `toDom`
 * turns them into real elements.
 */

export type AttrValue = string | number | boolean;

export interface SvgNode {
  readonly tag: string;
  readonly attrs: Readonly<Record<string, AttrValue | undefined>>;
  readonly children?: readonly SvgNode[];
  readonly text?: string;
}

export const SVG_NS = 'http://www.w3.org/2000/svg';

export function h(
  tag: string,
  attrs: Record<string, AttrValue | undefined> = {},
  children: readonly SvgNode[] = [],
  text?: string,
): SvgNode {
  return text === undefined ? { tag, attrs, children } : { tag, attrs, children, text };
}

/** Rounds coordinates so the generated markup stays compact and deterministic. */
export function num(n: number): number {
  const r = Math.round(n * 1000) / 1000;
  return r === 0 ? 0 : r;
}

function attrText(v: AttrValue): string {
  return typeof v === 'number' ? String(num(v)) : String(v);
}

/** Builds a DOM element tree from a node. Attributes set to `undefined` or `false` are omitted. */
export function toDom(node: SvgNode, doc: Document = document): SVGElement {
  const el = doc.createElementNS(SVG_NS, node.tag);
  for (const [k, v] of Object.entries(node.attrs)) {
    if (v === undefined || v === false) continue;
    el.setAttribute(k, attrText(v));
  }
  if (node.text !== undefined) el.textContent = node.text;
  for (const child of node.children ?? []) el.append(toDom(child, doc));
  return el;
}

/**
 * Renders `node` (an `<svg>` node) into an existing root element: replaces its attributes and children. Keeping the
 * root element alive preserves pointer capture and listeners across re-renders.
 */
export function renderInto(root: SVGElement, node: SvgNode): void {
  const fresh = toDom(node, root.ownerDocument);
  for (const name of root.getAttributeNames()) {
    if (!fresh.hasAttribute(name)) root.removeAttribute(name);
  }
  for (const name of fresh.getAttributeNames()) {
    const value = fresh.getAttribute(name);
    if (value !== null && root.getAttribute(name) !== value) root.setAttribute(name, value);
  }
  root.replaceChildren(...Array.from(fresh.childNodes));
}

/** Depth-first search over a node tree. */
export function findAll(node: SvgNode, pred: (n: SvgNode) => boolean): SvgNode[] {
  const out: SvgNode[] = [];
  const walk = (n: SvgNode): void => {
    if (pred(n)) out.push(n);
    for (const c of n.children ?? []) walk(c);
  };
  walk(node);
  return out;
}

/** Concatenated text content of a node and its descendants. */
export function textOf(node: SvgNode): string {
  return (node.text ?? '') + (node.children ?? []).map(textOf).join('');
}
