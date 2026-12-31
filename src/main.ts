import Phaser from 'phaser';
import { isWebGLAvailable } from '@platform/browser/webgl';
import type { StartupErrorDescription } from '@platform/browser/startup-errors';
import { createCandyLandGame, DEFAULT_SEED } from '@game/CandyLandGame';
import { installQaBridge, isQaModeEnabled } from '@game/qaBridge';
import { startGameContext } from '@game/startup';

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

function showStartupError(description: StartupErrorDescription): void {
  const app = document.getElementById('app');
  if (!app) {
    return;
  }

  const section = document.createElement('section');
  section.className = 'fallback startup-error';
  section.setAttribute('role', 'alert');
  section.setAttribute('aria-live', 'assertive');
  section.setAttribute('aria-labelledby', 'startup-error-title');

  const heading = document.createElement('h1');
  heading.id = 'startup-error-title';
  heading.textContent = description.title;

  const message = document.createElement('p');
  message.textContent = description.message;

  const list = document.createElement('ul');
  for (const issue of description.issues) {
    const item = document.createElement('li');
    item.textContent = issue;
    list.append(item);
  }

  section.append(heading, message, list);
  app.replaceChildren(section);
}

function readSeed(): string {
  const seed = new URLSearchParams(window.location.search).get('seed');
  return seed && seed.length > 0 ? seed : DEFAULT_SEED;
}

function startGame(): void {
  // Validate content and build the session/storage context first so invalid
  // content/map data fails fast with the readable validation screen.
  const startup = startGameContext({ seed: readSeed() });
  if (!startup.ok) {
    showStartupError(startup.description);
    return;
  }
  const context = startup.context;

  if (!isWebGLAvailable()) {
    context.dispose();
    showWebGLFallback('WebGL is unavailable in this browser environment.');
    return;
  }

  try {
    const game = createCandyLandGame(context);
    if (isQaModeEnabled(window.location.search)) {
      installQaBridge(game, context);
    }

    game.events.once(Phaser.Core.Events.READY, () => {
      if (!(game.renderer instanceof Phaser.Renderer.WebGL.WebGLRenderer)) {
        game.destroy(true);
        showWebGLFallback('Phaser could not initialize the WebGL renderer.');
      }
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    context.dispose();
    showWebGLFallback(reason);
  }
}

startGame();
