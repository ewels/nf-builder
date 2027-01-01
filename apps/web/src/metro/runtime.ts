// The runtime the worker loads (F-607, ADR 0097): Pyodide and six wheels, served from our own origin at
// metro/<pyodide>/<file>. A root test keeps these equal to scripts/metro-runtime.json.

export const PYODIDE_VERSION = "314.0.8";

/** nf-metro first; installed by URL, so nothing is resolved and av and resvg-py are never fetched. */
export const WHEELS: readonly string[] = [
  "nf_metro-3.3.0-py3-none-any.whl",
  "lark-1.3.1-py3-none-any.whl",
  "drawsvg-2.5.1-py3-none-any.whl",
  "networkx-3.6.1-py3-none-any.whl",
  "pillow-12.2.0-cp314-cp314-pyemscripten_2026_0_wasm32.whl",
  "pyyaml-6.0.3-cp314-cp314-pyemscripten_2026_0_wasm32.whl",
];
