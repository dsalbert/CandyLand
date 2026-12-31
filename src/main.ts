import Phaser from 'phaser';
import { isWebGLAvailable } from '@platform/browser/webgl';
import {
  createCandyLandGame,
  createGameContext,
  DEFAULT_SEED,
} from '@game/CandyLandGame';

function showWebGLFallback(reason?: string): void {
  const app = document.getElementById('app');
  if (!app) {
    return;
  }

  const fallback = document.createElement('section');
  fallback.className = 'fallback';
  fallback.setAttribute('role', 'alert');
  fallback.setAttribute('aria-live', 'assertive');
  fallback.setAttribute('aria-labelledby', 'webgl-fallback-title');

  const heading = document.createElement('h1');
  heading.id = 'webgl-fallback-title';
  heading.textContent = 'CandyLand requires WebGL';

  const message = document.createElement('p');
  message.textContent =
    'This game needs a browser with WebGL enabled. Please update your browser or enable hardware acceleration and WebGL, then reload the page.';

  fallback.append(heading, message);

  if (reason) {
    const detail = document.createElement('p');
    detail.textContent = `Details: ${reason}`;
    fallback.append(detail);
  }

  app.replaceChildren(fallback);
}

function readSeed(): string {
  const seed = new URLSearchParams(window.location.search).get('seed');
  return seed && seed.length > 0 ? seed : DEFAULT_SEED;
}

function startGame(): void {
  if (!isWebGLAvailable()) {
    showWebGLFallback('WebGL is unavailable in this browser environment.');
    return;
  }

  try {
    const context = createGameContext({ seed: readSeed() });
    const game = createCandyLandGame(context);

    game.events.once(Phaser.Core.Events.READY, () => {
      if (!(game.renderer instanceof Phaser.Renderer.WebGL.WebGLRenderer)) {
        game.destroy(true);
        showWebGLFallback('Phaser could not initialize the WebGL renderer.');
      }
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    showWebGLFallback(reason);
  }
}

startGame();
