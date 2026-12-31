import { describe, expect, it, vi } from 'vitest';
import { ContentValidationError } from '@core/content/content-errors';
import {
  BrowserFilePicker,
  type FileInputLike,
  type FilePickerDocumentLike,
  type FilePickerWindowLike,
  type FileLike,
} from '@platform/browser/read-file';
import {
  downloadJsonFile,
  exportSaveFilename,
  type DownloadAnchorLike,
  type DownloadDocumentLike,
} from '@platform/browser/download-file';
import { describeStartupError } from '@platform/browser/startup-errors';
import {
  createBrowserVisibility,
  isBrowserDocumentHidden,
  type VisibilityDocumentLike,
} from '@platform/browser/visibility';
import { createBrowserIdGenerator } from '@platform/browser/id-generator';
import { createBrowserClock } from '@platform/browser/browser-clock';

class FakeFileInput implements FileInputLike {
  type = '';
  accept = '';
  value = '';
  files: ArrayLike<FileLike> | null = null;
  style: Record<string, string> = {};
  tabIndex = 0;
  readonly attributes = new Map<string, string>();
  readonly listeners = new Map<string, Set<() => void>>();
  click = vi.fn();

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }
  addEventListener(type: string, listener: () => void): void {
    const set = this.listeners.get(type) ?? new Set<() => void>();
    set.add(listener);
    this.listeners.set(type, set);
  }
  removeEventListener(type: string, listener: () => void): void {
    this.listeners.get(type)?.delete(listener);
  }
  dispatch(type: string): void {
    for (const listener of [...(this.listeners.get(type) ?? [])]) {
      listener();
    }
  }
}

class FakeWindow implements FilePickerWindowLike {
  readonly listeners = new Map<string, Set<() => void>>();
  addEventListener(type: string, listener: () => void): void {
    const set = this.listeners.get(type) ?? new Set<() => void>();
    set.add(listener);
    this.listeners.set(type, set);
  }
  removeEventListener(type: string, listener: () => void): void {
    this.listeners.get(type)?.delete(listener);
  }
}

function createPickerHarness() {
  const input = new FakeFileInput();
  const previousFocus = { focus: vi.fn() };
  const appended: FileInputLike[] = [];
  const doc: FilePickerDocumentLike = {
    activeElement: previousFocus,
    createElement: vi.fn(() => input),
    body: {
      appendChild: vi.fn((node: FileInputLike) => {
        appended.push(node);
        return node;
      }),
      removeChild: vi.fn(),
    },
  };
  const windowTarget = new FakeWindow();
  const onFileDialogOpen = vi.fn();
  const onFocusRestore = vi.fn();
  const picker = new BrowserFilePicker({
    document: doc,
    windowTarget,
    onFileDialogOpen,
    onFocusRestore,
  });
  return {
    picker,
    input,
    previousFocus,
    appended,
    doc,
    windowTarget,
    onFileDialogOpen,
    onFocusRestore,
  };
}

function fakeFile(name = 'save.json', text = '{"format":"candyland-save"}'): FileLike & {
  text: ReturnType<typeof vi.fn>;
} {
  return {
    name,
    text: vi.fn(async () => text),
  };
}

describe('BrowserFilePicker', () => {
  it('clicks the persistent hidden input synchronously and reads the selected file', async () => {
    const h = createPickerHarness();
    const file = fakeFile();
    const order: string[] = [];
    h.input.click.mockImplementation(() => {
      order.push('click');
    });
    h.onFileDialogOpen.mockImplementation(() => {
      order.push('dialog');
    });

    const promise = h.picker.pickFile();
    // click() has already run before awaiting the promise.
    expect(order).toEqual(['dialog', 'click']);
    expect(h.input.click).toHaveBeenCalledTimes(1);
    expect(h.input.type).toBe('file');
    expect(h.input.accept).toBe('application/json,.json');
    expect(h.appended).toHaveLength(1);
    expect(h.input.attributes.get('aria-hidden')).toBe('true');

    h.input.value = 'C:\\fakepath\\save.json';
    h.input.files = [file];
    h.input.dispatch('change');
    const result = await promise;
    expect(result).toEqual({
      status: 'selected',
      file,
      text: '{"format":"candyland-save"}',
    });
    expect(h.input.value).toBe('');
    expect(h.previousFocus.focus).toHaveBeenCalledTimes(1);
    expect(h.onFocusRestore).toHaveBeenCalledTimes(1);
    expect(h.doc.body.appendChild).toHaveBeenCalledTimes(1);
  });

  it('clears value so re-importing the same file works repeatedly', async () => {
    const h = createPickerHarness();
    const file = fakeFile('same.json', '{"same":true}');

    for (let attempt = 0; attempt < 2; attempt += 1) {
      const promise = h.picker.pickFile();
      h.input.value = 'C:\\fakepath\\same.json';
      h.input.files = [file];
      h.input.dispatch('change');
      const result = await promise;
      expect(result.status).toBe('selected');
      if (result.status === 'selected') {
        expect(result.text).toBe('{"same":true}');
        expect(result.file.name).toBe('same.json');
      }
      expect(h.input.value).toBe('');
    }
    expect(h.input.click).toHaveBeenCalledTimes(2);
    expect(h.doc.createElement).toHaveBeenCalledTimes(1);
    expect(h.doc.body.appendChild).toHaveBeenCalledTimes(1);
  });

  it('resolves cancelled on cancel event and restores focus with no slot changes', async () => {
    const h = createPickerHarness();
    const promise = h.picker.pickFile();
    h.input.value = 'C:\\fakepath\\cancelled.json';
    h.input.dispatch('cancel');
    await expect(promise).resolves.toEqual({ status: 'cancelled' });
    expect(h.input.value).toBe('');
    expect(h.previousFocus.focus).toHaveBeenCalledTimes(1);
    expect(h.onFocusRestore).toHaveBeenCalledTimes(1);
  });

  it('treats an empty change as cancelled and restores focus on read errors', async () => {
    const empty = createPickerHarness();
    const emptyPromise = empty.picker.pickFile();
    empty.input.files = [];
    empty.input.dispatch('change');
    await expect(emptyPromise).resolves.toEqual({ status: 'cancelled' });

    const failing = createPickerHarness();
    const failingFile: FileLike = {
      name: 'broken.json',
      text: vi.fn(async () => {
        throw new Error('read failed');
      }),
    };
    const failingPromise = failing.picker.pickFile();
    failing.input.files = [failingFile];
    failing.input.dispatch('change');
    await expect(failingPromise).rejects.toThrow('read failed');
    expect(failing.previousFocus.focus).toHaveBeenCalledTimes(1);
    expect(failing.onFocusRestore).toHaveBeenCalledTimes(1);
  });

  it('can use a focus event fallback for cancelled dialogs', async () => {
    const h = createPickerHarness();
    const promise = h.picker.pickFile();
    expect(h.windowTarget.listeners.get('focus')?.size).toBe(1);
    for (const listener of [...(h.windowTarget.listeners.get('focus') ?? [])]) {
      listener();
    }
    await expect(promise).resolves.toEqual({ status: 'cancelled' });
  });
});

describe('downloadJsonFile', () => {
  it('downloads JSON via object URL and temporary anchor then revokes', () => {
    const anchors: DownloadAnchorLike[] = [];
    const doc: DownloadDocumentLike = {
      createElement: vi.fn(() => {
        const anchor: DownloadAnchorLike = {
          href: '',
          download: '',
          style: {},
          click: vi.fn(),
          remove: vi.fn(),
          setAttribute: vi.fn(),
        };
        anchors.push(anchor);
        return anchor;
      }),
      body: {
        appendChild: vi.fn(),
        removeChild: vi.fn(),
      },
    };
    const createObjectURL = vi.fn(() => 'blob:candyland');
    const revokeObjectURL = vi.fn();
    const blobFactory = vi.fn(
      (parts: BlobPart[], options: BlobPropertyBag) =>
        ({ parts, options }) as unknown as Blob,
    );
    const scheduled: Array<() => void> = [];

    const json = '{"format":"candyland-save"}';
    downloadJsonFile('candyland-slot-1.json', json, {
      document: doc,
      url: { createObjectURL, revokeObjectURL },
      blobFactory,
      scheduleRevoke: (callback) => scheduled.push(callback),
    });

    expect(blobFactory).toHaveBeenCalledWith([json], {
      type: 'application/json',
    });
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(anchors).toHaveLength(1);
    const anchor = anchors[0]!;
    expect(anchor.href).toBe('blob:candyland');
    expect(anchor.download).toBe('candyland-slot-1.json');
    expect(anchor.click).toHaveBeenCalledTimes(1);
    expect(doc.body.appendChild).toHaveBeenCalledWith(anchor);
    expect(anchor.remove).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).not.toHaveBeenCalled();
    expect(scheduled).toHaveLength(1);
    scheduled[0]!();
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:candyland');
    expect(exportSaveFilename('autosave')).toBe('candyland-autosave.json');
  });

  it('throws a readable error without document or object URL support', () => {
    expect(() =>
      downloadJsonFile('x.json', '{}', {
        document: {
          createElement: () => ({ href: '', download: '', click() {} }),
          body: { appendChild() {} },
        },
        url: undefined,
      }),
    ).toThrow(/object URLs/i);
  });
});

describe('startup error and browser utility adapters', () => {
  it('describes content validation errors as a readable issue list', () => {
    const error = new ContentValidationError([
      { path: 'balance.bribe.heatReduction', message: 'must be >= 1.' },
      { path: 'maps.downtown', message: 'missing spawn marker.' },
    ]);
    const description = describeStartupError(error);
    expect(description.kind).toBe('content-validation');
    expect(description.title).toMatch(/content failed validation/i);
    expect(description.issues).toEqual([
      'balance.bribe.heatReduction: must be >= 1.',
      'maps.downtown: missing spawn marker.',
    ]);
    const generic = describeStartupError(new Error('boom'));
    expect(generic.kind).toBe('startup');
    expect(generic.message).toBe('boom');
    expect(generic.issues).toEqual(['boom']);
    const shaped = describeStartupError({
      issues: [{ path: 'items', message: 'bad' }],
    });
    expect(shaped.kind).toBe('content-validation');
    expect(shaped.issues).toEqual(['items: bad']);
  });

  it('tracks document visibility through a minimal adapter', () => {
    const listeners = new Set<() => void>();
    const doc: VisibilityDocumentLike = {
      visibilityState: 'visible',
      hidden: false,
      addEventListener: (_type, listener) => listeners.add(listener),
      removeEventListener: (_type, listener) => listeners.delete(listener),
    };
    expect(isBrowserDocumentHidden(doc)).toBe(false);
    const visibility = createBrowserVisibility(doc);
    const seen: boolean[] = [];
    const unsubscribe = visibility.onChange((hidden) => seen.push(hidden));
    doc.visibilityState = 'hidden';
    doc.hidden = true;
    for (const listener of listeners) listener();
    expect(visibility.isHidden()).toBe(true);
    expect(seen).toEqual([true]);
    unsubscribe();
    expect(listeners.size).toBe(0);
  });

  it('creates browser clock and unique id-generator values', () => {
    const clock = createBrowserClock();
    expect(Number.isFinite(clock.nowMs())).toBe(true);
    expect(() => new Date(clock.nowIso()).toISOString()).not.toThrow();

    const withUuid = createBrowserIdGenerator({ randomUUID: () => 'abc' });
    expect(withUuid.next('save')).toBe('save-abc');
    const fallback = createBrowserIdGenerator({
      randomUUID: undefined,
      now: () => 1234,
    });
    const first = fallback.next('save');
    const second = fallback.next('save');
    expect(first).toMatch(/^save-/);
    expect(second).not.toBe(first);
  });
});
