import { describe, expect, it } from 'vitest';
import { formatFtIn, parseFtIn, roundToQuarter } from '../../src/model/units.ts';

describe('roundToQuarter', () => {
  it.each([
    [0, 0],
    [1.1, 1],
    [1.125, 1.25],
    [1.12, 1],
    [1.3, 1.25],
    [1.4, 1.5],
    [1.874, 1.75],
    [1.875, 2],
    [-1.3, -1.25],
    [-0.1, 0],
  ])('%d -> %d', (input, expected) => {
    expect(roundToQuarter(input)).toBe(expected);
  });

  it('never returns negative zero', () => {
    expect(Object.is(roundToQuarter(-0.05), -0)).toBe(false);
  });

  it.each([NaN, Infinity, -Infinity])('rejects %d', (v) => {
    expect(() => roundToQuarter(v)).toThrow(RangeError);
  });
});

describe('formatFtIn', () => {
  it.each([
    [148, `12'4"`],
    [137, `11'5"`],
    [159, `13'3"`],
    [124, `10'4"`],
    [38, `3'2"`],
    [60, `5'0"`],
    [95, `7'11"`],
    [63.5, `5'3 1/2"`],
    [63.25, `5'3 1/4"`],
    [63.75, `5'3 3/4"`],
    [0, `0'0"`],
    [0.25, `0'0 1/4"`],
    [11, `0'11"`],
    [12, `1'0"`],
    [120, `10'0"`],
    [-14, `-1'2"`],
    [-0.5, `-0'0 1/2"`],
  ])('%d -> %s', (inches, text) => {
    expect(formatFtIn(inches)).toBe(text);
  });

  it('rounds to the nearest quarter inch', () => {
    expect(formatFtIn(63.6)).toBe(`5'3 1/2"`);
    expect(formatFtIn(63.63)).toBe(`5'3 3/4"`);
    expect(formatFtIn(63.1)).toBe(`5'3"`);
    expect(formatFtIn(63.13)).toBe(`5'3 1/4"`);
  });

  it('carries rounding into the next inch and foot', () => {
    expect(formatFtIn(11.9)).toBe(`1'0"`);
    expect(formatFtIn(23.88)).toBe(`2'0"`);
    expect(formatFtIn(5.9)).toBe(`0'6"`);
  });

  it('formats tiny negatives as zero', () => {
    expect(formatFtIn(-0.1)).toBe(`0'0"`);
  });

  it.each([NaN, Infinity, -Infinity])('rejects %d', (v) => {
    expect(() => formatFtIn(v)).toThrow(RangeError);
  });
});

describe('parseFtIn', () => {
  it.each([
    [`12'4"`, 148],
    [`5'3"`, 63],
    [`5'3 1/2"`, 63.5],
    [`5' 3 1/2"`, 63.5],
    [`5' 3.5"`, 63.5],
    [`5'-3"`, 63],
    [`5'3`, 63],
    [`5'`, 60],
    [`5 ft 3 in`, 63],
    [`5ft`, 60],
    [`5 feet 3 inches`, 63],
    [`5′3″`, 63],
    [`5’3”`, 63],
    [`63`, 63],
    [`63.5`, 63.5],
    [`.5`, 0.5],
    [`63"`, 63],
    [`63 in`, 63],
    [`3 1/2"`, 3.5],
    [`3 1/2`, 3.5],
    [`1/2`, 0.5],
    [`1/4"`, 0.25],
    [`  7'11"  `, 95],
    [`0`, 0],
    [`0'0"`, 0],
    [`-1'2"`, -14],
    [`-6`, -6],
    [`1.5'`, 18],
    [`5'13"`, 73],
  ])('%s -> %d', (text, inches) => {
    expect(parseFtIn(text)).toBe(inches);
  });

  it.each([
    '',
    '   ',
    'abc',
    `5'3"x`,
    `"`,
    `5'"`,
    `'`,
    '1/0',
    `3 1/0"`,
    '3.5 1/2',
    '5 5',
    '--5',
    '5..5',
    `5' 3' `,
    '1e3',
    'NaN',
    'Infinity',
    `12'4"5`,
  ])('rejects %j', (text) => {
    expect(parseFtIn(text)).toBeNull();
  });

  it('round-trips formatted values', () => {
    for (let q = -200; q <= 2000; q += 1) {
      const inches = q / 4;
      expect(parseFtIn(formatFtIn(inches))).toBe(inches);
    }
  });

  it('round-trips the documented examples both ways', () => {
    expect(formatFtIn(parseFtIn(`12'4"`) ?? NaN)).toBe(`12'4"`);
    expect(formatFtIn(parseFtIn(`5'3 1/2"`) ?? NaN)).toBe(`5'3 1/2"`);
    expect(parseFtIn(formatFtIn(148))).toBe(148);
    expect(parseFtIn(formatFtIn(63.5))).toBe(63.5);
  });

  it('parse then format rounds to a quarter inch', () => {
    expect(formatFtIn(parseFtIn(`5' 3 1/3"`) ?? NaN)).toBe(`5'3 1/4"`);
  });
});
