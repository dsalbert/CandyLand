/**
 * Checks whether the current browser can create a WebGL context.
 *
 * Phaser 4 is started with the explicit WEBGL renderer, so the bootstrap must
 * detect WebGL support before constructing the game and show a DOM fallback
 * instead of silently falling back to the deprecated Canvas renderer.
 */
export function isWebGLAvailable(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return false;
  }

  try {
    const canvas = document.createElement('canvas');
    const context =
      canvas.getContext('webgl') ??
      canvas.getContext('experimental-webgl') ??
      canvas.getContext('webgl2');

    if (!context) {
      return false;
    }

    const loseContext = (context as WebGLRenderingContext).getExtension('WEBGL_lose_context');
    loseContext?.loseContext();
    return true;
  } catch {
    return false;
  }
}
