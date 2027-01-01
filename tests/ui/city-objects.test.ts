import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cityObjectId } from '@core/index';
import { ModalStack, selectCityObjectView } from '@ui/index';
import {
  createTestRegistry,
  createTestState,
  mutateState,
} from '../helpers/fixtures';

const restObject = cityObjectId('downtown-plaza-bench');
const inspectObject = cityObjectId('downtown-plaza-fountain');

describe('city object selector', () => {
  it('builds an inspect view with description and no rest action', () => {
    const content = createTestRegistry();
    const state = createTestState('city-object-inspect', content);
    const view = selectCityObjectView(state, content, inspectObject);
    expect(view).toMatchObject({
      id: inspectObject,
      name: 'Candy Plaza Fountain',
      prompt: 'E: Inspect Candy Plaza Fountain',
      action: 'inspect',
      restMinutes: 0,
      clockText: 'Day 1 08:00',
      previewClockText: 'Day 1 08:00',
      canRest: false,
    });
    expect(view.description).toContain('fountain');
    expect(view.unavailableReason).toBeUndefined();
    expect(view.validationError).toBeUndefined();
  });

  it('previews rest time and availability for playing status', () => {
    const content = createTestRegistry();
    const state = mutateState(createTestState('city-object-rest', content), (draft) => {
      draft.heat = 10;
      draft.clock = { day: 1, minutes: 1435 };
    });
    const view = selectCityObjectView(state, content, restObject);
    expect(view).toMatchObject({
      id: restObject,
      name: 'Plaza Bench',
      action: 'rest',
      restMinutes: 60,
      clockText: 'Day 1 23:55',
      previewClockText: 'Day 2 00:55',
      heat: 10,
      canRest: true,
    });
    expect(view.description).toContain('wrought-iron bench');
    expect(view.unavailableReason).toBeUndefined();

    const jailed = mutateState(state, (draft) => {
      draft.status = 'jailed';
      draft.jail = { releaseDay: 2, bailAmount: 100, trialUsed: false };
    });
    const blocked = selectCityObjectView(jailed, content, restObject);
    expect(blocked.canRest).toBe(false);
    expect(blocked.unavailableReason).toBe(
      'Resting is only available while playing.',
    );
  });

  it('returns a safe validation view for unknown object IDs', () => {
    const content = createTestRegistry();
    const state = createTestState('city-object-unknown', content);
    const view = selectCityObjectView(
      state,
      content,
      cityObjectId('ghost-object'),
    );
    expect(view).toMatchObject({
      id: 'ghost-object',
      action: 'inspect',
      canRest: false,
      restMinutes: 0,
    });
    expect(view.validationError).toBe("Unknown city object 'ghost-object'.");
  });
});

describe('CityObjectScreen and interaction wiring', () => {
  it('wires the screen to selector, rest/close controls, and bounded wrapping', () => {
    const source = readFileSync(
      resolve(process.cwd(), 'src/ui/screens/CityObjectScreen.ts'),
      'utf8',
    );
    expect(source).toContain('selectCityObjectView(');
    expect(source).toContain("id: 'city-object-rest'");
    expect(source).toContain("id: 'city-object-close'");
    expect(source).toContain('wrapTextLimited(this.view.description, 72, 4)');
    expect(source).toContain('this.options.onRest()');
    expect(source).toContain('options.onClose');
    expect(source).toContain('Esc: Close');
  });

  it('wires object interactions, modal kind, and rest dispatch in UIScene', () => {
    const ui = readFileSync(
      resolve(process.cwd(), 'src/game/scenes/UIScene.ts'),
      'utf8',
    );
    expect(ui).toContain("case 'object':");
    expect(ui).toContain('new CityObjectScreen(');
    expect(ui).toContain("type: 'REST_OR_ADVANCE_TIME'");
    expect(ui).toContain("this.pushModal('cityObject'");
    const modalStack = new ModalStack();
    modalStack.push({
      id: 'object',
      kind: 'cityObject',
      dismissible: true,
    });
    expect(modalStack.topKind()).toBe('cityObject');
  });
});
