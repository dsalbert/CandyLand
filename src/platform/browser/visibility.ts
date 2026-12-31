export interface VisibilityDocumentLike {
  visibilityState?: string;
  hidden?: boolean;
  addEventListener(
    type: string,
    listener: () => void,
    options?: unknown,
  ): void;
  removeEventListener(
    type: string,
    listener: () => void,
    options?: unknown,
  ): void;
}

export interface BrowserVisibility {
  isHidden(): boolean;
  onChange(listener: (hidden: boolean) => void): () => void;
}

function getDocument(): VisibilityDocumentLike | undefined {
  return typeof document !== 'undefined'
    ? (document as unknown as VisibilityDocumentLike)
    : undefined;
}

export function isBrowserDocumentHidden(
  doc: VisibilityDocumentLike | undefined = getDocument(),
): boolean {
  if (!doc) return false;
  return doc.visibilityState === 'hidden' || doc.hidden === true;
}

export function createBrowserVisibility(
  doc: VisibilityDocumentLike | undefined = getDocument(),
): BrowserVisibility {
  return {
    isHidden: () => isBrowserDocumentHidden(doc),
    onChange(listener: (hidden: boolean) => void): () => void {
      if (!doc) return () => {};
      const handler = (): void => {
        listener(isBrowserDocumentHidden(doc));
      };
      doc.addEventListener('visibilitychange', handler);
      return () => {
        doc.removeEventListener('visibilitychange', handler);
      };
    },
  };
}
