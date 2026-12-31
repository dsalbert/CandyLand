import { describe, expect, it } from 'vitest';
import '@core/index';
import '@content/index';
import '@game/index';
import '@ui/index';
import '@platform/index';

describe('project scaffold', () => {
  it('resolves the configured layer aliases', () => {
    expect(true).toBe(true);
  });
});
