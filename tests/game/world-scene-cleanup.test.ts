import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('WorldScene shutdown cleanup contract', () => {
  const source = readFileSync(
    resolve(process.cwd(), 'src/game/scenes/WorldScene.ts'),
    'utf8',
  );

  function shutdownHandlerBlock(): string {
    const marker = 'private readonly handleShutdown = (): void => {';
    const start = source.indexOf(marker);
    expect(start, 'WorldScene must define a dedicated shutdown handler').toBeGreaterThanOrEqual(0);
    const open = source.indexOf('{', start);
    let depth = 0;
    for (let index = open; index < source.length; index += 1) {
      const char = source[index];
      if (char === '{') depth += 1;
      else if (char === '}') {
        depth -= 1;
        if (depth === 0) return source.slice(open, index + 1);
      }
    }
    throw new Error('Unable to locate WorldScene shutdown handler block.');
  }

  it('detaches scene subscriptions and flushes transforms without touching Phaser cameras/display objects', () => {
    const block = shutdownHandlerBlock();
    expect(block).toContain('flushPlayerTransform');
    expect(block).toContain('finally');
    expect(block).toContain('unsubscribeWorldInput');
    expect(block).toContain('unsubscribeBridge');
    expect(block).not.toContain('disposeDistrict');
    expect(block).not.toContain('cameras.main');
    expect(block).not.toContain('.destroy(');
    expect(block).not.toContain('emitPromptChanged');
    expect(source).toContain("this.events.once('shutdown', this.handleShutdown)");
  });

  it('keeps map-switch cleanup guarded so subscriptions detach even if a destroy throws', () => {
    const marker = 'private disposeDistrict(): void {';
    const start = source.indexOf(marker);
    expect(start).toBeGreaterThanOrEqual(0);
    const block = source.slice(start, start + 1200);
    expect(block).toContain('unsubscribeWorldInput');
    expect(block).toContain('try {');
    expect(block).toContain('finally {');
    expect(block).toContain('stopFollow');
  });
});
