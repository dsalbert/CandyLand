export async function loadRestrictedModule(): Promise<unknown> {
  return import('phaser');
}

export {};
