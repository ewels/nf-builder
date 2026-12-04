// Module worker: Pyodide plus nf-metro (F-607, FI-54). Starts on the first request and stays for the session; renders
// one map at a time. Everything it loads comes from the site's own origin.
import type { MetroReply, MetroRequest } from "./protocol";
import { loadPyodideFrom, type PyodideApi } from "./pyodide";
import { PYODIDE_VERSION, WHEELS } from "./runtime";

const BOOT_TIMEOUT_MS = 120_000;

const scope = self as unknown as {
  location: Location;
  postMessage(message: MetroReply): void;
  onmessage: ((event: MessageEvent<MetroRequest>) => void) | null;
};

const HELPER = `
import warnings
from pathlib import Path
from nf_metro import render_string

def nfm_render():
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        return render_string(Path("/map.mmd").read_text())
`;

let booted: Promise<PyodideApi> | undefined;

function boot(): Promise<PyodideApi> {
  booted ??= (async () => {
    const root = new URL(
      `${import.meta.env.BASE_URL}metro/${PYODIDE_VERSION}/`,
      scope.location.origin,
    );
    const post = (detail: string) =>
      scope.postMessage({ type: "progress", detail });
    post("Starting Python");
    const pyodide = await loadPyodideFrom(root.href, BOOT_TIMEOUT_MS);
    post("Installing nf-metro");
    await pyodide.loadPackage(WHEELS.map((w) => new URL(w, root).href));
    pyodide.runPython(HELPER);
    return pyodide;
  })();
  // a failed boot is tried again by the next request
  booted.catch(() => {
    booted = undefined;
  });
  return booted;
}

let queue: Promise<void> = Promise.resolve();

scope.onmessage = (event) => {
  const request = event.data;
  if (request.type !== "render") return;
  queue = queue.then(async () => {
    try {
      const pyodide = await boot();
      pyodide.FS.writeFile("/map.mmd", request.source);
      const svg = pyodide.runPython("nfm_render()");
      if (typeof svg !== "string") throw new Error("nf-metro returned no SVG");
      scope.postMessage({ type: "svg", id: request.id, svg });
    } catch (error) {
      scope.postMessage({
        type: "error",
        id: request.id,
        message: error instanceof Error ? error.message : String(error),
      });
    }
  });
};
