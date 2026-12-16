import type { Plugin } from "vite";

/**
 * Emits /nf-builder-runtime.json = `{}` so every host answers 200 and the app sees "no Studio" (F-412, ADR 0116 point 4).
 * The Studio image answers the same path itself, with its GitHub proxy.
 */
export function runtimeJson(): Plugin {
  return {
    name: "nf-builder:runtime-json",
    apply: "build",
    generateBundle() {
      this.emitFile({
        type: "asset",
        fileName: "nf-builder-runtime.json",
        source: "{}",
      });
    },
  };
}
