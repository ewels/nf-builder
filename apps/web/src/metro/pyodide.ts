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
 * Rejects after `timeoutMs`: a runtime that can't start can hang without an error.
 */
export async function loadPyodideFrom(
  indexURL: string,
  timeoutMs: number,
): Promise<PyodideApi> {
  const module = (await import(
    /* @vite-ignore */ `${indexURL}pyodide.mjs`
  )) as PyodideModule;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () =>
        reject(
          new Error(
            `The metro map renderer did not start within ${timeoutMs / 1000} s.`,
          ),
        ),
      timeoutMs,
    );
  });
  try {
    return await Promise.race([
      module.loadPyodide({ indexURL, packageBaseUrl: indexURL }),
      timeout,
    ]);
  } finally {
    clearTimeout(timer);
  }
}
