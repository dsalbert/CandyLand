export type WorldInputBlockedListener = (blocked: boolean) => void;

/**
 * Shared modal-blocking flag between UIScene/MainMenu and WorldScene.
 * When blocked, world movement and interaction activation are disabled.
 */
export class WorldInputState {
  private blocked = false;
  private readonly listeners = new Set<WorldInputBlockedListener>();

  isBlocked(): boolean {
    return this.blocked;
  }

  setBlocked(blocked: boolean): void {
    if (this.blocked === blocked) return;
    this.blocked = blocked;
    for (const listener of [...this.listeners]) {
      listener(blocked);
    }
  }

  subscribe(listener: WorldInputBlockedListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}
