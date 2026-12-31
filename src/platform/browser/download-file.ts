export interface DownloadAnchorLike {
  href: string;
  download: string;
  style?: { display?: string };
  click(): void;
  remove?(): void;
  setAttribute?(name: string, value: string): void;
}

export interface DownloadDocumentLike {
  createElement(tagName: string): DownloadAnchorLike;
  body: {
    appendChild(node: DownloadAnchorLike): unknown;
    removeChild?(node: DownloadAnchorLike): unknown;
  };
}

export interface DownloadUrlLike {
  createObjectURL(blob: Blob): string;
  revokeObjectURL(url: string): void;
}

export interface DownloadEnvironment {
  document?: DownloadDocumentLike;
  url?: DownloadUrlLike;
  blobFactory?: (parts: BlobPart[], options: BlobPropertyBag) => Blob;
  scheduleRevoke?: (revoke: () => void) => void;
}

export function exportSaveFilename(slotId: string): string {
  const safeSlot = slotId.replace(/[^a-z0-9-]/gi, '-');
  return `candyland-${safeSlot}.json`;
}

function defaultEnvironment(): DownloadEnvironment {
  return {
    ...(typeof document !== 'undefined'
      ? { document: document as unknown as DownloadDocumentLike }
      : {}),
    ...(typeof URL !== 'undefined' &&
    typeof URL.createObjectURL === 'function' &&
    typeof URL.revokeObjectURL === 'function'
      ? { url: URL }
      : {}),
    ...(typeof Blob !== 'undefined'
      ? {
          blobFactory: (parts: BlobPart[], options: BlobPropertyBag) =>
            new Blob(parts, options),
        }
      : {}),
  };
}

/**
 * Downloads text as a JSON file using an object URL and a temporary anchor.
 * Throws a readable error if the required browser APIs are unavailable.
 */
export function downloadJsonFile(
  filename: string,
  jsonText: string,
  environment: DownloadEnvironment = {},
): void {
  const env: DownloadEnvironment = { ...defaultEnvironment(), ...environment };
  if (!env.document || !env.document.body) {
    throw new Error('Download is unavailable: no document is present.');
  }
  if (!env.url) {
    throw new Error('Download is unavailable: object URLs are not supported.');
  }
  const blobFactory =
    env.blobFactory ??
    ((parts: BlobPart[], options: BlobPropertyBag) => new Blob(parts, options));
  const blob = blobFactory([jsonText], { type: 'application/json' });
  const url = env.url.createObjectURL(blob);
  const anchor = env.document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  if (anchor.style) anchor.style.display = 'none';
  anchor.setAttribute?.('aria-hidden', 'true');
  const revoke = (): void => {
    try {
      env.url?.revokeObjectURL(url);
    } catch {
      // Revoking is best-effort; the download has already been initiated.
    }
  };
  const scheduleRevoke =
    env.scheduleRevoke ??
    ((callback: () => void) => {
      if (typeof setTimeout === 'function') {
        setTimeout(callback, 0);
      } else {
        callback();
      }
    });

  try {
    env.document.body.appendChild(anchor);
    anchor.click();
  } finally {
    try {
      anchor.remove?.();
      if (!anchor.remove) {
        env.document.body.removeChild?.(anchor);
      }
    } catch {
      // Removing the temporary anchor is best-effort.
    }
    scheduleRevoke(revoke);
  }
}
