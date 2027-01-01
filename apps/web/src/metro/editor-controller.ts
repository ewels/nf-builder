// The messages between the Metro map page and nf-metro's editor in its frame (F-727, ADR 0142; the protocol is in the
// header of vendor/nf-metro-playground/page/embed.js). The project's `.mmd` is the only copy of the map: this keeps the
// frame showing the file's text and the file holding the frame's changes. No DOM, so it can be tested on its own.

export type MetroEdit =
  | {
      readonly op: "add-station";
      readonly label: string;
      readonly section?: string;
      readonly pattern: string;
      readonly from: readonly string[];
      readonly to: readonly string[];
    }
  | { readonly op: "delete-station"; readonly station: string }
  | {
      readonly op: "link" | "unlink";
      readonly station: string;
      readonly pattern: string;
    }
  | { readonly op: "ignore"; readonly pattern: string };

export type HostMessage =
  | {
      readonly type: "load";
      readonly source: string;
      readonly readOnly: boolean;
    }
  | { readonly type: "theme"; readonly theme: "light" | "dark" }
  | { readonly type: "edit"; readonly edits: readonly MetroEdit[] }
  | { readonly type: "select"; readonly station: string };

/** What a text draws, or why it can't be drawn. */
export interface Drawing {
  readonly source: string;
  readonly svg: string | null;
  readonly error: string | null;
  readonly missingLogos: readonly string[];
}

export interface EditorHost {
  /** The frame's window; messages from anything else are ignored. */
  frame(): unknown;
  readonly origin: string;
  post(message: HostMessage): void;
  /** The map file's text now; null when there is none. */
  read(): Promise<string | null>;
  /** Writes the file as one undo step; resolves to why it was refused, or null. */
  write(source: string): Promise<string | null>;
  /** Saves the drawing of `mmd`, where this map's drawing is saved at all. */
  save(mmd: string, svg: string): Promise<void>;
  ready(): void;
  drawn(drawing: Drawing): void;
  /** Undoes or redoes in the project; awaits `flush()` first, as the canvas store does. */
  history(action: "undo" | "redo"): Promise<unknown>;
  /** The renderer couldn't start. */
  failed(error: string): void;
  refused(message: string): void;
  readOnly(): boolean;
  theme(): "light" | "dark";
}

export interface EditorController {
  receive(event: {
    readonly source: unknown;
    readonly origin: string;
    readonly data: unknown;
  }): void;
  /** The file may have changed: loads it into the frame when it isn't what the frame holds. */
  sync(): Promise<void>;
  /** Read-only was turned on or off: the map is loaded again. */
  reload(): void;
  retheme(): void;
  edit(edits: readonly MetroEdit[]): void;
  select(station: string): void;
  /** The frame is making a change it hasn't sent yet. */
  busy(): boolean;
  /**
   * Resolves when the frame isn't busy (or after 5 s, so a dead renderer blocks nobody) and every change and undo it has
   * reported is done.
   */
  flush(): Promise<void>;
  /** Listens no more; what is already on its way is still written. */
  dispose(): void;
}

/** How long a busy frame is waited for. */
const BUSY_MS = 5000;

const LOST =
  "The last change to the map wasn't saved: the editor took too long to draw it.";

const drawingOf = (data: Record<string, unknown>): Drawing | null =>
  typeof data.source !== "string"
    ? null
    : {
        source: data.source,
        svg: typeof data.svg === "string" ? data.svg : null,
        error: typeof data.error === "string" ? data.error : null,
        missingLogos: Array.isArray(data.missingLogos)
          ? data.missingLogos.filter((l) => typeof l === "string")
          : [],
      };

export function createEditorController(host: EditorHost): EditorController {
  let ready = false;
  let disposed = false;
  /** The file's text as last received from or sent to the frame. */
  let held: string | null = null;
  /** The frame is to be loaded even when the text is the one it holds. */
  let force = false;
  /** Changes not yet written; while there are any, file and frame aren't compared. */
  let pending = 0;
  /** Counts the frame's changes, so a read they overtook is dropped. */
  let changes = 0;
  let reads = 0;
  let queue: Promise<void> = Promise.resolve();
  /** A queued undo or redo is being started: its own flush mustn't wait for the queue it is in. */
  let stepping = false;
  let busy = false;
  /** Who waits for the frame to stop being busy. */
  let idle: (() => void)[] = [];
  const setBusy = (next: boolean): void => {
    busy = next;
    if (next) return;
    for (const resolve of idle) resolve();
    idle = [];
  };
  const untilIdle = (): Promise<void> =>
    new Promise((resolve) => {
      const timer = setTimeout(() => {
        host.refused(LOST);
        resolve();
      }, BUSY_MS);
      idle.push(() => {
        clearTimeout(timer);
        resolve();
      });
    });
  const enqueue = (task: () => Promise<void>): void => {
    queue = queue.then(task).catch((error: unknown) => {
      host.refused(error instanceof Error ? error.message : String(error));
    });
  };

  const sync = async (): Promise<void> => {
    if (!ready || disposed || pending > 0) return;
    const mine = ++reads;
    const before = changes;
    const text = await host.read();
    if (mine !== reads || before !== changes || disposed) return;
    if (text === null || (!force && text === held)) return;
    held = text;
    force = false;
    // the frame drops what it was making for the map it had
    setBusy(false);
    host.post({ type: "load", source: text, readOnly: host.readOnly() });
  };

  const change = (source: string): void => {
    if (host.readOnly()) {
      // nothing is written, and the frame goes back to the file
      force = true;
      void sync();
      return;
    }
    changes++;
    held = source;
    pending++;
    enqueue(async () => {
      try {
        const refusal = await host.write(source);
        if (refusal !== null) host.refused(refusal);
      } finally {
        pending--;
      }
      await sync();
    });
  };

  // in the queue, so it acts on the changes before it and the changes after it wait
  const step = (action: "undo" | "redo"): void =>
    enqueue(async () => {
      stepping = true;
      let done: Promise<unknown>;
      try {
        done = host.history(action);
      } finally {
        stepping = false;
      }
      await done;
    });

  const drawn = (drawing: Drawing): void => {
    host.drawn(drawing);
    const { source, svg, error, missingLogos } = drawing;
    if (host.readOnly() || svg === null || error !== null) return;
    if (missingLogos.length > 0) return;
    // after the change it follows is written, and only while the file has that text
    enqueue(async () => {
      if ((await host.read()) === source) await host.save(source, svg);
    });
  };

  return {
    receive(event) {
      if (disposed || event.origin !== host.origin) return;
      if (event.source === null || event.source !== host.frame()) return;
      const data = event.data as Record<string, unknown> | null;
      switch (data?.type) {
        case "ready":
          ready = true;
          force = true;
          host.post({ type: "theme", theme: host.theme() });
          host.ready();
          void sync();
          break;
        case "busy":
          setBusy(data.busy === true);
          break;
        case "change":
          if (typeof data.source === "string") change(data.source);
          break;
        case "drawing": {
          const drawing = drawingOf(data);
          if (drawing !== null) drawn(drawing);
          break;
        }
        case "undo":
        case "redo":
          if (!host.readOnly()) step(data.type);
          break;
        case "failed":
          host.failed(String(data.error));
          break;
      }
    },
    sync,
    reload() {
      force = true;
      void sync();
    },
    retheme() {
      if (ready && !disposed) host.post({ type: "theme", theme: host.theme() });
    },
    edit(edits) {
      if (ready && !disposed && !host.readOnly() && edits.length > 0)
        host.post({ type: "edit", edits });
    },
    select(station) {
      if (ready && !disposed) host.post({ type: "select", station });
    },
    busy: () => busy,
    flush: () => {
      if (stepping) return Promise.resolve();
      // the change is sent before the frame says it is no longer busy: it is in the queue by then
      return busy ? untilIdle().then(() => queue) : queue;
    },
    dispose() {
      disposed = true;
      setBusy(false);
    },
  };
}
