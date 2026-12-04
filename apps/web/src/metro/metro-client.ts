// The page's side of the metro map worker (F-607, FI-54). Loaded only through `import()`, so a session that never draws
// a map loads none of it (QA-01). The worker starts on the first render and stays until `dispose`.
import type { MetroReply, MetroRequest } from "./protocol";

export interface MetroRenderer {
  render(source: string): Promise<string>;
  dispose(): void;
}

export interface MetroRendererOptions {
  /** How long the first render may take, boot included (default 120 s). */
  readonly bootTimeoutMs?: number;
  readonly createWorker?: () => Worker;
  readonly onProgress?: (detail: string) => void;
}

const defaultWorker = (): Worker =>
  new Worker(new URL("./metro.worker.ts", import.meta.url), {
    type: "module",
    name: "metro",
  });

interface Pending {
  readonly resolve: (svg: string) => void;
  readonly reject: (error: Error) => void;
}

export function createMetroRenderer(
  options: MetroRendererOptions = {},
): MetroRenderer {
  const { bootTimeoutMs = 120_000, createWorker = defaultWorker } = options;
  let worker: Worker | undefined;
  let warm = false;
  let ids = 0;
  const pending = new Map<number, Pending>();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const failAll = (error: Error): void => {
    clearTimeout(timer);
    for (const p of pending.values()) p.reject(error);
    pending.clear();
  };
  const stop = (): void => {
    worker?.terminate();
    worker = undefined;
    warm = false;
  };

  const start = (): Worker => {
    const w = createWorker();
    w.onmessage = (event: MessageEvent<MetroReply>) => {
      const reply = event.data;
      if (reply.type === "progress") {
        options.onProgress?.(reply.detail);
        return;
      }
      if (reply.type === "svg") {
        warm = true;
        clearTimeout(timer);
        const p = pending.get(reply.id);
        pending.delete(reply.id);
        p?.resolve(reply.svg);
        return;
      }
      if (reply.id === null) {
        failAll(new Error(reply.message));
        return;
      }
      const p = pending.get(reply.id);
      pending.delete(reply.id);
      p?.reject(new Error(reply.message));
    };
    w.onerror = (event: ErrorEvent) => {
      stop();
      failAll(
        new Error(
          event.message || "The metro map renderer stopped unexpectedly.",
        ),
      );
    };
    return w;
  };

  return {
    render(source) {
      return new Promise<string>((resolve, reject) => {
        worker ??= start();
        const id = ++ids;
        pending.set(id, { resolve, reject });
        if (!warm) {
          clearTimeout(timer);
          timer = setTimeout(() => {
            stop();
            failAll(
              new Error(
                `The metro map renderer did not start within ${Math.round(bootTimeoutMs / 1000)} s.`,
              ),
            );
          }, bootTimeoutMs);
        }
        const request: MetroRequest = { type: "render", id, source };
        worker.postMessage(request);
      });
    },
    dispose() {
      stop();
      failAll(new Error("The metro map renderer was closed."));
    },
  };
}
