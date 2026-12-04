// The only Pyodide surface the worker uses, typed by hand so there is no npm dependency (ADR 0097).
export interface PyodideApi {
  loadPackage(names: string[]): Promise<unknown>;
  runPython(code: string): unknown;
  FS: {
    writeFile(path: string, data: string | Uint8Array): void;
  };
}

type PyodideModule = {
  loadPyodide(options: {
    indexURL: string;
    packageBaseUrl: string;
  }): Promise<PyodideApi>;
};

/**
 * Loads `${indexURL}pyodide.mjs` and starts the runtime. `packageBaseUrl` keeps Pyodide from falling back to its CDN.
 * A runtime that can't start can hang without an error; the client's boot timeout ends the worker then.
 */
export async function loadPyodideFrom(indexURL: string): Promise<PyodideApi> {
  const module = (await import(
    /* @vite-ignore */ `${indexURL}pyodide.mjs`
  )) as PyodideModule;
  return module.loadPyodide({ indexURL, packageBaseUrl: indexURL });
}
