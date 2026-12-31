import { describe, expect, it, vi } from 'vitest';
import {
  InteractionController,
  type InteractionActivation,
  type InteractionTarget,
} from '@game/world/InteractionController';
import { NO_MOVEMENT_INPUT, PlayerController } from '@game/world/PlayerController';

const TARGETS: InteractionTarget[] = [
  {
    id: 'mara',
    type: 'npc',
    x: 112,
    y: 96,
    prompt: 'E: Talk to Mara',
  },
  {
    id: 'candy-wholesaler',
    type: 'supplier',
    x: 160,
    y: 96,
    prompt: 'E: Restock from Candy Wholesaler',
  },
  {
    id: 'city-charity',
    type: 'charity',
    x: 208,
    y: 96,
    prompt: 'E: Donate to City Charity',
  },
  {
    id: 'downtown-plaza-bench',
    type: 'object',
    x: 296,
    y: 232,
    prompt: 'E: Sit on Plaza Bench',
  },
];

describe('proximity prompts and interaction activation', () => {
  it('shows a prompt within the configured radius and hides it when leaving', () => {
    const controller = new InteractionController({
      targets: TARGETS,
      defaultRadius: 24,
    });
    expect(controller.update({ x: 80, y: 96 })).toBeNull();
    expect(controller.getPrompt()).toBeNull();

    const prompt = controller.update({ x: 112, y: 96 });
    expect(prompt).toMatchObject({
      text: 'E: Talk to Mara',
      target: { id: 'mara', type: 'npc' },
      distance: 0,
    });
    expect(controller.getPrompt()?.target.id).toBe('mara');

    expect(controller.update({ x: 136, y: 96 })?.target.id).toBe('mara');
    expect(controller.update({ x: 137, y: 130 })).toBeNull();
    expect(controller.getPrompt()).toBeNull();
  });

  it('activates the nearest in-range target for NPC, supplier, and charity', () => {
    const activations: InteractionActivation[] = [];
    const beforeActivate = vi.fn();
    const onActivate = vi.fn((activation: InteractionActivation) => {
      activations.push(activation);
    });
    const ordered: string[] = [];
    const controller = new InteractionController({
      targets: TARGETS,
      defaultRadius: 24,
      beforeActivate: () => {
        ordered.push('before');
        beforeActivate();
      },
      onActivate: (activation) => {
        ordered.push('activate');
        onActivate(activation);
      },
    });

    controller.update({ x: 112, y: 96 });
    expect(controller.activateNearest()).toEqual({
      targetId: 'mara',
      targetType: 'npc',
    });
    controller.update({ x: 160, y: 96 });
    expect(controller.activateNearest()).toEqual({
      targetId: 'candy-wholesaler',
      targetType: 'supplier',
    });
    controller.update({ x: 208, y: 96 });
    expect(controller.activateNearest()).toEqual({
      targetId: 'city-charity',
      targetType: 'charity',
    });
    controller.update({ x: 296, y: 232 });
    expect(controller.activateNearest()).toEqual({
      targetId: 'downtown-plaza-bench',
      targetType: 'object',
    });

    expect(activations).toEqual([
      { targetId: 'mara', targetType: 'npc' },
      { targetId: 'candy-wholesaler', targetType: 'supplier' },
      { targetId: 'city-charity', targetType: 'charity' },
      { targetId: 'downtown-plaza-bench', targetType: 'object' },
    ]);
    expect(beforeActivate).toHaveBeenCalledTimes(4);
    expect(onActivate).toHaveBeenCalledTimes(4);
    expect(ordered).toEqual([
      'before',
      'activate',
      'before',
      'activate',
      'before',
      'activate',
      'before',
      'activate',
    ]);
  });

  it('selects the nearest target when multiple are in range', () => {
    const controller = new InteractionController({
      targets: [
        { id: 'far', type: 'npc', x: 20, y: 0, prompt: 'far' },
        { id: 'near', type: 'charity', x: 5, y: 0, prompt: 'near' },
      ],
      defaultRadius: 30,
    });
    expect(controller.update({ x: 0, y: 0 })?.target.id).toBe('near');
  });

  it('returns no activation outside range or while input is blocked', () => {
    const onActivate = vi.fn();
    const controller = new InteractionController({
      targets: TARGETS,
      defaultRadius: 24,
      onActivate,
    });
    controller.update({ x: 80, y: 96 });
    expect(controller.activateNearest()).toBeNull();

    controller.update({ x: 112, y: 96 });
    controller.setBlocked(true);
    expect(controller.update({ x: 112, y: 96 })).toBeNull();
    expect(controller.activateNearest()).toBeNull();
    expect(onActivate).not.toHaveBeenCalled();

    controller.setBlocked(false);
    expect(controller.update({ x: 112, y: 96 })?.target.id).toBe('mara');
    expect(controller.activateNearest()).toEqual({
      targetId: 'mara',
      targetType: 'npc',
    });
  });

  it('stops world movement and interaction while blocked and resumes after release', () => {
    const onActivate = vi.fn();
    const interactions = new InteractionController({
      targets: TARGETS,
      defaultRadius: 24,
      onActivate,
    });
    const player = new PlayerController({
      x: 112,
      y: 96,
      facing: 'down',
      isWalkable: () => true,
    });
    let blocked = true;
    interactions.setBlocked(blocked);

    const stopped = player.update(
      100,
      { ...NO_MOVEMENT_INPUT, right: true },
      blocked,
    );
    expect(stopped.x).toBe(112);
    expect(interactions.update({ x: 112, y: 96 })).toBeNull();
    expect(interactions.activateNearest({ x: 112, y: 96 })).toBeNull();
    expect(onActivate).not.toHaveBeenCalled();

    blocked = false;
    interactions.setBlocked(blocked);
    const resumed = player.update(
      100,
      { ...NO_MOVEMENT_INPUT, right: true },
      blocked,
    );
    expect(resumed.x).toBeGreaterThan(112);
    expect(interactions.update({ x: 112, y: 96 })?.target.id).toBe('mara');
    expect(interactions.activateNearest()).toEqual({
      targetId: 'mara',
      targetType: 'npc',
    });
    expect(onActivate).toHaveBeenCalledTimes(1);
  });
});
