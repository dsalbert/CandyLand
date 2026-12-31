import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ContentRegistry } from '@core/content/ContentRegistry';
import { startGameContext } from '@game/startup';
import { cloneDataset } from '../helpers/fixtures';

describe('startup content validation boundary', () => {
  it('routes invalid map marker data through the startup error description', () => {
    const dataset = cloneDataset();
    const objects = dataset.maps.downtown!.layers!.find(
      (layer) => layer.name === 'objects',
    )!.objects!;
    const npcMarker = objects.find((object) => object.type === 'npc')!;
    npcMarker.properties = [
      { name: 'contentId', type: 'string', value: 'ghost-npc' },
    ];

    const result = startGameContext({
      contentFactory: () => new ContentRegistry(dataset),
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.description.kind).toBe('content-validation');
    expect(result.description.title).toMatch(/content failed validation/i);
    expect(result.description.issues.join('\n')).toContain('ghost-npc');
    expect(result.description.issues.join('\n')).toMatch(
      /maps\.downtown\.layers\.objects\.objects\[1\]/,
    );
  });

  it('routes invalid content configuration through the startup error description', () => {
    const dataset = cloneDataset();
    dataset.balance.bribe.heatReduction = 0;
    const result = startGameContext({
      contentFactory: () => new ContentRegistry(dataset),
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.description.kind).toBe('content-validation');
    expect(result.description.issues.join('\n')).toMatch(
      /balance\.bribe\.heatReduction/,
    );
  });

  it('returns a generic startup error description for non-content errors', () => {
    const result = startGameContext({
      contentFactory: () => {
        throw new Error('registry exploded');
      },
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.description.kind).toBe('startup');
    expect(result.description.message).toContain('registry exploded');
  });

  it('keeps shipped content registry creation lazy and routed through startGameContext', () => {
    const registrySource = readFileSync(
      resolve(process.cwd(), 'src/content/build-content-registry.ts'),
      'utf8',
    );
    expect(registrySource).not.toMatch(/=\s*createGameContentRegistry\(\)/);
    expect(registrySource).not.toMatch(
      /export\s+const\s+(gameContentRegistry|contentRegistry|gameContent)\b/,
    );
    const mainSource = readFileSync(
      resolve(process.cwd(), 'src/main.ts'),
      'utf8',
    );
    expect(mainSource).toContain('startGameContext');
    expect(mainSource).toContain('showStartupError(startup.description)');
  });
});
