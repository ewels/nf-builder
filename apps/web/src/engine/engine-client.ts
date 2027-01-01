// Main-thread side of the Comlink bridge (F-113, ADR 0003). The worker starts on the first `getEngine()`, never at import.

import type { EngineRefusal, ProjectChange } from "@nf-builder/engine";
import { type Endpoint, proxy, releaseProxy, transfer, wrap } from "comlink";
import type { ImportFile, WorkspaceApi } from "../workspace/types";

/** `request` with a copy of each file's buffer, so the page keeps its own (F-414). */
const copied = <R extends { readonly files: readonly ImportFile[] }>(
  request: R,
): R => ({
  ...request,
  files: request.files.map((f) => ({ ...f, bytes: f.bytes.slice(0) })),
});

/**
 * A plain facade over the Comlink proxy; `onProgress` and the `watch` listener are passed through `proxy`. Every call is raced against `failed`
 * (the worker could not load or crashed), so a call never waits for a worker that will not answer.
 */
export function connectEngine(
  endpoint: Endpoint,
  failed?: Promise<never>,
): WorkspaceApi & { dispose(): void } {
  const remote = wrap<WorkspaceApi>(endpoint);
  const race = <P extends Promise<unknown>>(call: P): P =>
    (failed ? Promise.race([call, failed]) : call) as P;
  return {
    exportProject: (options) => race(remote.exportProject(options)),
    backupStats: () => race(remote.backupStats()),
    exportAll: () => race(remote.exportAll()),
    restoreBackup: (id) => race(remote.restoreBackup(id)),
    palette: (version) => race(remote.palette(version)),
    templates: (version) => race(remote.templates(version)),
    open: (request, onProgress) =>
      race(remote.open(request, onProgress && proxy(onProgress))),
    writeFiles: (files) => race(remote.writeFiles(files)),
    apply: (command, revision, options) =>
      race(remote.apply(command, revision, options)),
    applyFix: (fix, revision, options) =>
      race(remote.applyFix(fix, revision, options)),
    undo: (revision, options) => race(remote.undo(revision, options)),
    redo: (revision) => race(remote.redo(revision)),
    history: () => race(remote.history()),
    copy: (request) => race(remote.copy(request)),
    clipboard: () => race(remote.clipboard()),
    planPaste: (request) => race(remote.planPaste(request)),
    paste: (request, revision) => race(remote.paste(request, revision)),
    applyPatches: (patches, revision) =>
      race(remote.applyPatches(patches, revision)),
    project: (path, workflow) => race(remote.project(path, workflow)),
    diagnostics: () => race(remote.diagnostics()),
    details: (path, workflow, node) =>
      race(remote.details(path, workflow, node)),
    declarationForm: (path, workflow, node) =>
      race(remote.declarationForm(path, workflow, node)),
    formAt: (at) => race(remote.formAt(at)),
    migrationPreview: (request) => race(remote.migrationPreview(request)),
    parseDeclaration: (request) => race(remote.parseDeclaration(request)),
    formatDeclaration: (request) => race(remote.formatDeclaration(request)),
    declarationText: (request) => race(remote.declarationText(request)),
    draftDiagnostics: (request) => race(remote.draftDiagnostics(request)),
    hover: (request) => race(remote.hover(request)),
    outline: (path) => race(remote.outline(path)),
    report: () => race(remote.report()),
    configView: (path) => race(remote.configView(path)),
    docsView: () => race(remote.docsView()),
    schemaView: (path) => race(remote.schemaView(path)),
    samplesheets: () => race(remote.samplesheets()),
    schemaKind: (path) => race(remote.schemaKind(path)),
    moduleSpecView: (path) => race(remote.moduleSpecView(path)),
    docsPublishingPreview: () => race(remote.docsPublishingPreview()),
    moduleSpecUpdatePreview: (path) =>
      race(remote.moduleSpecUpdatePreview(path)),
    configSchema: (version) => race(remote.configSchema(version)),
    plugins: () => race(remote.plugins()),
    setPluginScopes: (scopes) => race(remote.setPluginScopes(scopes)),
    setLayout: (write) => race(remote.setLayout(write)),
    metroPreview: () => race(remote.metroPreview()),
    metroDifferences: (path) => race(remote.metroDifferences(path)),
    setMetroSvg: (write) => race(remote.setMetroSvg(write)),
    readFile: (path) => race(remote.readFile(path)),
    readBytes: (path) => race(remote.readBytes(path)),
    listFiles: () => race(remote.listFiles()),
    connectionTargets: (request) => race(remote.connectionTargets(request)),
    portDropPlan: (request) => race(remote.portDropPlan(request)),
    freshName: (request) => race(remote.freshName(request)),
    paletteAddPlan: (request) => race(remote.paletteAddPlan(request)),
    registryModules: () => race(remote.registryModules()),
    registryInsertPlan: (request) => race(remote.registryInsertPlan(request)),
    // the files are reused for the review and the plan, so these two send copies; the plan sends them on (F-414)
    pipelineEntry: (request) => race(remote.pipelineEntry(copied(request))),
    pipelineReview: (request) => race(remote.pipelineReview(copied(request))),
    importPipelinePlan: (request) =>
      race(
        remote.importPipelinePlan(
          transfer(
            request,
            request.files.map((f) => f.bytes),
          ),
        ),
      ),
    includeCandidates: (request) => race(remote.includeCandidates(request)),
    calleeWorkflow: (request) => race(remote.calleeWorkflow(request)),
    callPath: (ref) => race(remote.callPath(ref)),
    close: () => race(remote.close()),
    watch: (listener) => race(remote.watch(proxy(listener))),
    stageZip: (file, name, options) =>
      race(remote.stageZip(file, name, options)),
    restageImport: (id, ignore) => race(remote.restageImport(id, ignore)),
    discardImport: (id) => race(remote.discardImport(id)),
    stageFiles: (files) => race(remote.stageFiles(files)),
    previewAdd: (choice) => race(remote.previewAdd(choice)),
    addFiles: (choice) => race(remote.addFiles(choice)),
    createProject: (input) => race(remote.createProject(input)),
    importProject: (input) =>
      race(
        remote.importProject(
          transfer(
            input,
            input.files.map((f) => f.bytes),
          ),
        ),
      ),
    openProject: (id) => race(remote.openProject(id)),
    renameProject: (id, name) => race(remote.renameProject(id, name)),
    deleteProject: (id) => race(remote.deleteProject(id)),
    changes: (projectId) => race(remote.changes(projectId)),
    changeCounts: () => race(remote.changeCounts()),
    adoptBaseline: (projectId, sha, entries) =>
      race(remote.adoptBaseline(projectId, sha, entries)),
    pushPlan: (projectId) => race(remote.pushPlan(projectId)),
    recordPush: (projectId, push) => race(remote.recordPush(projectId, push)),
    linkProject: (projectId, link) => race(remote.linkProject(projectId, link)),
    checkLinkable: (projectId) => race(remote.checkLinkable(projectId)),
    projectFileCounts: () => race(remote.projectFileCounts()),
    readSetting: (key) => race(remote.readSetting(key)),
    writeSetting: (key, value) => race(remote.writeSetting(key, value)),
    deleteSetting: (key) => race(remote.deleteSetting(key)),
    flush: () => race(remote.flush()),
    dispose: () => remote[releaseProxy](),
  };
}

const changeListeners = new Set<(change: ProjectChange) => void>();

/** Calls `listener` after every successful write or edit made through `getEngine()`, hooks included (F-205). */
export function onEngineChange(
  listener: (change: ProjectChange) => void,
): () => void {
  changeListeners.add(listener);
  return () => changeListeners.delete(listener);
}

const layoutListeners = new Set<(paths: readonly string[]) => void>();

/** Calls `listener` with the paths a `setLayout` made through `getEngine()` wrote (the sidecar), so the Files view can list a new one (F-210). */
export function onLayoutWritten(
  listener: (paths: readonly string[]) => void,
): () => void {
  layoutListeners.add(listener);
  return () => layoutListeners.delete(listener);
}

const announced = <R extends ProjectChange | EngineRefusal>(result: R): R => {
  if ("files" in result)
    for (const listener of changeListeners) listener(result);
  return result;
};

/** The facade whose writes and edits notify `onEngineChange` listeners. */
function withChangeEvents<E extends WorkspaceApi>(api: E): E {
  return {
    ...api,
    writeFiles: async (files) => announced(await api.writeFiles(files)),
    apply: async (command, revision, options) =>
      announced(await api.apply(command, revision, options)),
    applyFix: async (fix, revision, options) =>
      announced(await api.applyFix(fix, revision, options)),
    undo: async (revision, options) =>
      announced(await api.undo(revision, options)),
    redo: async (revision) => announced(await api.redo(revision)),
    applyPatches: async (patches, revision) =>
      announced(await api.applyPatches(patches, revision)),
    paste: async (request, revision) =>
      announced(await api.paste(request, revision)),
    addFiles: async (choice) => announced(await api.addFiles(choice)),
    setLayout: async (write) => {
      const result = await api.setLayout(write);
      if ("files" in result && result.files.length > 0) {
        const paths = result.files.map((f) => f.path);
        for (const listener of layoutListeners) listener(paths);
      }
      return result;
    },
  };
}

let engine: WorkspaceApi | undefined;

/** The engine in its module worker, started lazily. After a load failure the next call starts a new worker. */
export function getEngine(): WorkspaceApi {
  if (!engine) {
    const worker = new Worker(new URL("./engine.worker.ts", import.meta.url), {
      type: "module",
      name: "engine",
    });
    let fail: (reason: Error) => void = () => undefined;
    const failed = new Promise<never>((_, reject) => {
      fail = reject;
    });
    failed.catch(() => undefined); // calls that race it handle the rejection; this one is only a guard
    const current = withChangeEvents(connectEngine(worker, failed));
    const onFailure = (kind: string, detail: string | undefined) => {
      console.error(`Engine worker ${kind}`, detail);
      if (engine === current) engine = undefined;
      worker.terminate();
      fail(
        new Error(
          `The engine worker failed (${kind}): ${detail ?? "no detail"}`,
        ),
      );
    };
    worker.addEventListener("error", (event) =>
      onFailure("error", event.message),
    );
    worker.addEventListener("messageerror", () =>
      onFailure("messageerror", undefined),
    );
    engine = current;
  }
  return engine;
}
