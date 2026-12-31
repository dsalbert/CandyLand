import type Phaser from 'phaser';
import type { GameEvent } from '@core/events/GameEvent';
import type { GameState } from '@core/state/GameState';
import type { GameContext } from './gameContext';

export interface QaAudioSnapshot {
  unlocked: boolean;
  muted: boolean;
  available: boolean;
  hasContext: boolean;
}

export interface QaControlSnapshot {
  id: string;
  enabled: boolean;
}

export interface QaSnapshot {
  version: 1;
  ready: boolean;
  scenes: string[];
  texts: string[];
  uiText: string;
  controls: QaControlSnapshot[];
  state: GameState | null;
  events: GameEvent[];
  audio: QaAudioSnapshot;
}

export interface QaBridge {
  version: 1;
  snapshot(): QaSnapshot;
}

declare global {
  interface Window {
    __CANDYLAND_QA__?: QaBridge;
  }
}

interface DisplayNode {
  visible?: boolean;
  alpha?: number;
  text?: unknown;
  id?: unknown;
  isEnabled?: unknown;
  list?: unknown;
}

const MAX_RECORDED_EVENTS = 200;

export function isQaModeEnabled(search: string): boolean {
  return new URLSearchParams(search).get('qa') === '1';
}

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function collectDisplayNode(
  node: unknown,
  parentVisible: boolean,
  texts: string[],
  controls: QaControlSnapshot[],
): void {
  if (!node || typeof node !== 'object') return;
  const record = node as DisplayNode;
  const visible =
    parentVisible &&
    record.visible !== false &&
    (record.alpha === undefined || record.alpha > 0);
  if (!visible) return;
  if (typeof record.text === 'string' && record.text.length > 0) {
    texts.push(record.text);
  }
  if (
    typeof record.id === 'string' &&
    typeof record.isEnabled === 'function' &&
    !controls.some((entry) => entry.id === record.id)
  ) {
    try {
      const enabled = Boolean((record.isEnabled as () => unknown).call(node));
      controls.push({ id: record.id, enabled });
    } catch {
      // Ignore non-UI objects that happen to expose id/isEnabled-like fields.
    }
  }
  if (Array.isArray(record.list)) {
    for (const child of record.list) {
      collectDisplayNode(child, visible, texts, controls);
    }
  }
}

function collectSceneSnapshot(scene: Phaser.Scene): {
  texts: string[];
  controls: QaControlSnapshot[];
} {
  const texts: string[] = [];
  const controls: QaControlSnapshot[] = [];
  const displayList = (
    scene as unknown as { children?: { list?: unknown } }
  ).children?.list;
  if (!Array.isArray(displayList)) return { texts, controls };
  for (const child of displayList) {
    collectDisplayNode(child, true, texts, controls);
  }
  return { texts, controls };
}

/**
 * Read-only browser QA bridge, installed only when the page is opened with
 * `?qa=1`. It never dispatches commands, mutates state/storage, or changes
 * rendering/input behavior; it only reports observable UI text, state, events,
 * and audio status for deterministic Playwright assertions.
 */
export function installQaBridge(game: Phaser.Game, context: GameContext): void {
  const recentEvents: GameEvent[] = [];
  context.store.onEvent((event) => {
    recentEvents.push(cloneJson(event));
    if (recentEvents.length > MAX_RECORDED_EVENTS) {
      recentEvents.shift();
    }
  });

  const bridge: QaBridge = {
    version: 1,
    snapshot(): QaSnapshot {
      const activeScenes = game.scene?.getScenes?.(true) ?? [];
      const scenes: string[] = [];
      const texts: string[] = [];
      const controls: QaControlSnapshot[] = [];
      for (const scene of activeScenes) {
        scenes.push(String(scene.scene.key));
        const sceneSnapshot = collectSceneSnapshot(scene);
        for (const text of sceneSnapshot.texts) {
          if (!texts.includes(text)) texts.push(text);
        }
        for (const control of sceneSnapshot.controls) {
          if (!controls.some((entry) => entry.id === control.id)) {
            controls.push(control);
          }
        }
      }

      let state: GameState | null = null;
      try {
        if (context.store.hasActiveSession()) {
          state = cloneJson(context.store.getState());
        }
      } catch {
        state = null;
      }

      return {
        version: 1,
        ready: Boolean(game.isBooted) && scenes.length > 0,
        scenes,
        texts,
        uiText: texts.join('\n'),
        controls,
        state,
        events: cloneJson(recentEvents),
        audio: {
          unlocked: context.audio.isUnlocked(),
          muted: context.audio.isMuted(),
          available: context.audio.isAvailable(),
          hasContext: context.audio.hasContext(),
        },
      };
    },
  };

  window.__CANDYLAND_QA__ = bridge;
}
