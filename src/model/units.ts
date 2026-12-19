/**
 * Unit helpers. The model stores every length in inches (floats allowed); these helpers convert to and from the
 * feet-and-inches strings shown in the UI. Display precision is 1/4 inch.
 */

/** Inches per foot. A unit definition, not a measurement. */
export const INCHES_PER_FOOT = 12;

/** Display precision: values are rounded to the nearest 1/QUARTER_STEPS of an inch. */
const QUARTER_STEPS = 4;

const FRACTION_LABELS: Readonly<Record<number, string>> = { 1: '1/4', 2: '1/2', 3: '3/4' };

/** Rounds a length in inches to the nearest 1/4". Throws a RangeError for non-finite input. */
export function roundToQuarter(inches: number): number {
  if (!Number.isFinite(inches)) {
    throw new RangeError(`Expected a finite number of inches, got ${String(inches)}`);
  }
  const rounded = Math.round(inches * QUARTER_STEPS) / QUARTER_STEPS;
  // Normalise -0 so callers never see "-0".
  return rounded === 0 ? 0 : rounded;
}

/**
 * Formats inches as feet and inches, rounded to the nearest 1/4".
 *
 * Examples: `148` -> `12'4"`, `63.5` -> `5'3 1/2"`, `0` -> `0'0"`, `-14` -> `-1'2"`.
 * Throws a RangeError for NaN or infinite input.
 */
export function formatFtIn(inches: number): string {
  const rounded = roundToQuarter(inches);
  const sign = rounded < 0 ? '-' : '';
  const quarters = Math.round(Math.abs(rounded) * QUARTER_STEPS);
  const quartersPerFoot = INCHES_PER_FOOT * QUARTER_STEPS;
  const feet = Math.floor(quarters / quartersPerFoot);
  const remQuarters = quarters % quartersPerFoot;
  const wholeInches = Math.floor(remQuarters / QUARTER_STEPS);
  const fraction = FRACTION_LABELS[remQuarters % QUARTER_STEPS];
  const inchText = fraction === undefined ? `${wholeInches}` : `${wholeInches} ${fraction}`;
  return `${sign}${feet}'${inchText}"`;
}

const NUMBER = String.raw`(?:\d+(?:\.\d+)?|\.\d+)`;
const FEET_RE = new RegExp(String.raw`^(${NUMBER})\s*(?:'|′|’|ft|feet|foot)\s*-?\s*(.*)$`);
const INCH_MARK_RE = /\s*(?:"|″|”|in|inch|inches)$/;
const INCH_BODY_RE = new RegExp(String.raw`^(?:(${NUMBER})(?:\s+(\d+)\/(\d+))?|(\d+)\/(\d+))$`);

/** Parses the inches portion (no feet): `3`, `3.5`, `3 1/2`, `1/2`. Returns null when malformed. */
function parseInchBody(body: string): number | null {
  const m = INCH_BODY_RE.exec(body);
  if (m === null) return null;
  const [, whole, num, den, fracNum, fracDen] = m;
  if (whole !== undefined) {
    let value = Number(whole);
    if (num !== undefined && den !== undefined) {
      const d = Number(den);
      if (d === 0 || whole.includes('.')) return null;
      value += Number(num) / d;
    }
    return value;
  }
  if (fracNum !== undefined && fracDen !== undefined) {
    const d = Number(fracDen);
    if (d === 0) return null;
    return Number(fracNum) / d;
  }
  return null;
}

/**
 * Parses a user-entered length and returns inches, or `null` when the text is not a valid length.
 *
 * Accepted forms (whitespace-tolerant, optional leading `-`):
 * - plain inches: `63`, `63.5`, `63"`, `63 in`, `3 1/2"`, `1/2`
 * - feet and inches: `5'3"`, `5' 3 1/2"`, `5'-3"`, `5'3`, `5'`, `5 ft 3 in`
 *
 * The value is returned exactly as entered (not rounded); use `roundToQuarter` for display precision.
 */
export function parseFtIn(text: string): number | null {
  let s = text.trim().toLowerCase();
  if (s === '') return null;
  let sign = 1;
  if (s.startsWith('-')) {
    sign = -1;
    s = s.slice(1).trim();
  }

  let feet = 0;
  let inchPart = s;
  const feetMatch = FEET_RE.exec(s);
  if (feetMatch !== null) {
    feet = Number(feetMatch[1]);
    inchPart = (feetMatch[2] ?? '').trim();
  }

  const hadInchMark = INCH_MARK_RE.test(inchPart);
  inchPart = inchPart.replace(INCH_MARK_RE, '').trim();

  let inches = 0;
  if (inchPart === '') {
    // Only valid when feet were given, e.g. `5'` (a bare `"` with nothing else is rejected).
    if (feetMatch === null || hadInchMark) return null;
  } else {
    const parsed = parseInchBody(inchPart);
    if (parsed === null) return null;
    inches = parsed;
  }

  const total = sign * (feet * INCHES_PER_FOOT + inches);
  if (!Number.isFinite(total)) return null;
  return total === 0 ? 0 : total;
}
