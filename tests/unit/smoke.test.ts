import { describe, expect, it } from 'vitest';
import { APP_TITLE } from '../../src/shell.ts';

describe('smoke', () => {
  it('exposes an app title that mentions Bathroom', () => {
    expect(APP_TITLE).toContain('Bathroom');
  });
});
