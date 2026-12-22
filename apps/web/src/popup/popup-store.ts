// The edit popup's pending state (F-303, UX-40, UX-44, AR-30): the form read from the engine, the user's draft of it, and
// Apply, which sends one command (or one group) through the canvas store. Nothing reaches the project until Apply.
import {
  type DeclarationForm,
  type DraftLints,
  type EngineApi,
  type FieldProblem,
  type FormAddress,
  type FormChoices,
  type FormField,
  formChanged,
  formName,
  formTitle,
  isIdentifier,
  legacyDeclared,
  type MigrationInput,
  type ParseProblem,
} from "@nf-builder/engine";
import { useStore } from "zustand";
import { createStore, type StoreApi } from "zustand/vanilla";
import {
  type CanvasStore,
  canvasStore,
  type DeclarationEdit,
} from "../canvas/canvas-store";
import { getEngine } from "../engine/engine-client";
import { isReadOnly } from "../read-only/read-only-store";
import { pageStore, showWorkflow } from "../shell/page-store";
import { toast } from "../ui/toast-store";
import type { PageEngineApi } from "../workspace/types";

export interface PopupRequest {
  /** What the form edits; without it the node's declaration is (F-316). */
  readonly at?: FormAddress;
  /** The workflow tab the node is on; the form of a node is read through it. */
  readonly tab?: string;
  /** The node the popup was opened from; selected again after Apply. Absent when opened from a workflow's summary. */
  readonly node?: string;
  /** What had the focus; it gets it back when the popup closes. */
  readonly opener: HTMLElement | null;
  /** The tab to open on; Configure when absent (F-304). */
  readonly section?: Section;
  /** The Configure field to focus once the popup shows (F-312). */
  readonly focus?: FormField;
}

export type Section = "configure" | "code" | "docs";

/** The Code tab's draft (F-304, UX-43, UX-44). Untouched, the form is the truth; once edited, the text is. */
export interface CodeDraft {
  /** The declaration's text as the project has it. */
  readonly original: string;
  readonly text: string;
  /** Typed or formatted in Code: the text is the truth from then on. */
  readonly touched: boolean;
  /** The form `text` was last rendered from or parsed to; Configure edits are measured against it. */
  readonly baseForm: DeclarationForm;
  readonly check: "valid" | "checking" | "invalid";
  /** The parse problems of `text`, on its own lines. */
  readonly problems: readonly ParseProblem[];
  readonly message: string | null;
  /** What `text` parsed to, when `check` is valid and the text is touched. */
  readonly parsed: {
    readonly name: string;
    readonly form: DeclarationForm;
    readonly choices: FormChoices;
  } | null;
  /** What the valid, touched text would cause, found in the worker; never blocks Apply (F-321, ADR 0069, ADR 0082). */
  readonly lints: DraftLints;
}

const NO_LINTS: DraftLints = { draft: [], calls: [], refused: null };

interface Opened {
  readonly opener: HTMLElement | null;
  readonly tab: string | null;
  readonly node: string | null;
  /** What the form edits. */
  readonly at: FormAddress;
  /** The revision the form was read at. */
  readonly revision: number;
  readonly original: DeclarationForm;
  readonly section: Section;
  /** The Configure field to focus on opening; null for none (F-312). */
  readonly focus: FormField | null;
  readonly code: CodeDraft;
  /** The inputs Migrate to typed asks the types of; null when it isn't available for the declaration (F-322, UX-45). */
  readonly migration: { readonly inputs: readonly MigrationInput[] } | null;
  /** The Migrate to typed dialog is open. */
  readonly migrating: boolean;
  /** The file span of the declaration, for Show whole file. */
  readonly span: { readonly start: number; readonly end: number };
  /** Esc was pressed with an edited code draft: asking before it is discarded. */
  readonly discarding: boolean;
  readonly draft: DeclarationForm;
  readonly choices: FormChoices;
  /** Why the last Apply was refused, for the live region. */
  readonly message: string | null;
  /** The fields the refusal is about. */
  readonly fields: readonly FieldProblem[];
}

export type PopupData =
  | { readonly status: "closed" }
  | ({ readonly status: "loading" } & Pick<Opened, "opener" | "tab" | "node">)
  | ({ readonly status: "editing" | "applying" } & Opened);

export interface PopupActions {
  /** Reads the form of a node and shows the popup; nothing in read-only (F-703), and a refusal leaves it closed and raises a toast. */
  openPopup(request: PopupRequest): Promise<void>;
  updateDraft(change: (draft: DeclarationForm) => DeclarationForm): void;
  /** Validates the draft and applies it; no change closes without a step. A refusal keeps the popup open. */
  applyPopup(): Promise<void>;
  /** Cancel, Esc and narrowing below 1024 px: closes and discards the draft. */
  closePopup(): void;
  /** Esc: closes at once, but asks first when the code draft was edited (F-304; amends ADR 0066). */
  requestClose(): void;
  keepEditing(): void;
  /** Shows a tab. Code to Configure needs code that parses; Configure to Code renders the form's changes into the text. */
  showSection(section: Section): Promise<void>;
  /** The editor's text; the parse check follows after a pause. */
  editCode(text: string): void;
  /** Puts the declaration through the formatter. */
  formatCode(): Promise<void>;
  /** The editor's flush (F-209): runs the pending check now. It applies nothing. */
  flushCode(): Promise<void>;
  /** Shows the Migrate to typed dialog; nothing when it isn't available or in read-only (F-322, UX-45). */
  openMigrate(): void;
  /** Closes the dialog and changes nothing. */
  cancelMigrate(): void;
  /** Applies the migration with the user's types as one undo step and closes the popup; a refusal keeps the dialog open. */
  confirmMigrate(
    types: readonly { readonly name: string; readonly type: string }[],
  ): Promise<void>;
}

export type PopupStore = PopupData & PopupActions;

/** Whether the code on show was edited and doesn't parse: Apply and the Configure tab are off (UX-44). */
export function isCodeBlocked(s: PopupData): boolean {
  if (s.status !== "editing" && s.status !== "applying") return false;
  return s.section === "code" && s.code.touched && s.code.check !== "valid";
}

/** Whether the Apply button is allowed (UX-44). */
export function canApply(s: PopupData): boolean {
  return s.status === "editing" && !isCodeBlocked(s);
}

/** Whether Esc should ask: the code text was changed from the project's (F-304). */
export function codeEdited(s: PopupData): boolean {
  return (
    (s.status === "editing" || s.status === "applying") &&
    s.code.touched &&
    s.code.text !== s.code.original
  );
}

/** `form` with the name a declaration's form has; the other kinds are as they were. */
const withName = (form: DeclarationForm, name: string): DeclarationForm =>
  "name" in form ? { ...form, name } : form;

/** The name of the declaration a form edits; empty for the blocks and statements that have none. */
const atName = (at: FormAddress): string =>
  at.kind === "declaration" ? at.name : "";

/** The problems the page finds itself: names that aren't identifiers or are used twice, and directives with no value (UX-44). */
export function draftProblems(draft: DeclarationForm): FieldProblem[] {
  const problems: FieldProblem[] = [];
  const add = (
    section: FieldProblem["field"]["section"],
    row: number | null,
    part: string | null,
    message: string,
  ) => problems.push({ field: { section, row, part }, message });
  const invalid = (what: string, name: string) =>
    `${what} "${name}" isn't a valid name. Use letters, digits and underscores, and don't start with a digit.`;
  if (draft.kind === "params") {
    const names = new Set<string>();
    draft.params.forEach((row, i) => {
      if (row.name === "")
        add("params", i, "name", "Enter a name for the param.");
      else if (!isIdentifier(row.name))
        add("params", i, "name", invalid("The param", row.name));
      else if (names.has(row.name))
        add(
          "params",
          i,
          "name",
          `Another param is already called ${row.name}.`,
        );
      names.add(row.name);
      if (row.type.trim() === "")
        add("params", i, "type", "Enter a type, for example String.");
    });
    return problems;
  }
  if (draft.kind === "outputs") {
    const names = new Set<string>();
    draft.outputs.forEach((row, i) => {
      if (row.name === "")
        add("outputs", i, "name", "Enter a name for the output.");
      else if (!isIdentifier(row.name))
        add("outputs", i, "name", invalid("The output", row.name));
      else if (names.has(row.name))
        add(
          "outputs",
          i,
          "name",
          `Another output is already called ${row.name}.`,
        );
      names.add(row.name);
      if (!row.custom && (row.path.trim() === "" || /['\\\n\r]/.test(row.path)))
        add(
          "outputs",
          i,
          "path",
          "Enter a path without quotes or backslashes.",
        );
    });
    return problems;
  }
  if (draft.kind === "chain") {
    if (draft.steps.length === 0)
      add("steps", null, null, "A chain needs at least one operator.");
    draft.steps.forEach((row, i) => {
      if (row.kind === "step" && !isIdentifier(row.operator))
        add("steps", i, "operator", "Pick an operator.");
    });
    return problems;
  }
  if (draft.kind === "factory") {
    if (!isIdentifier(draft.factory))
      add("factory", null, null, "Pick a channel factory.");
    draft.args.forEach((row, i) => {
      if (row.name !== "" && !isIdentifier(row.name))
        add("arguments", i, "name", invalid("The argument", row.name));
    });
    return problems;
  }
  if (draft.kind === "record") {
    if (!isIdentifier(draft.name))
      add("name", null, null, invalid("The name", draft.name));
    const names = new Set<string>();
    draft.fields.forEach((row, i) => {
      if (row.name === "")
        add("fields", i, "name", "Enter a name for the field.");
      else if (!isIdentifier(row.name))
        add("fields", i, "name", invalid("The field", row.name));
      else if (names.has(row.name))
        add(
          "fields",
          i,
          "name",
          `Another field is already called ${row.name}.`,
        );
      names.add(row.name);
      if (row.type.trim() === "")
        add("fields", i, "type", "Enter a type, for example String.");
    });
    return problems;
  }
  if (draft.kind === "function") {
    if (!isIdentifier(draft.name))
      add("name", null, null, invalid("The name", draft.name));
    const names = new Set<string>();
    draft.params.forEach((row, i) => {
      if (row.kind !== "named") return;
      if (row.name === "")
        add("parameters", i, "name", "Enter a name for the parameter.");
      else if (!isIdentifier(row.name))
        add("parameters", i, "name", invalid("The parameter", row.name));
      else if (names.has(row.name))
        add(
          "parameters",
          i,
          "name",
          `Another parameter is already called ${row.name}.`,
        );
      names.add(row.name);
    });
    return problems;
  }
  if (draft.kind === "include") {
    if (draft.source.trim() === "")
      add("source", null, null, "Enter the include's source.");
    const locals = new Set<string>();
    draft.entries.forEach((row, i) => {
      if (row.name === "")
        add("entries", i, "name", "Enter a name for the entry.");
      else if (!isIdentifier(row.name))
        add("entries", i, "name", invalid("The entry", row.name));
      if (row.alias !== "" && !isIdentifier(row.alias))
        add("entries", i, "alias", invalid("The alias", row.alias));
      const local = row.alias === "" ? row.name : row.alias;
      if (local !== "" && locals.has(local))
        add("entries", i, "alias", `${local} is included twice.`);
      locals.add(local);
    });
    return problems;
  }
  if (draft.kind === "workflow") {
    const takes = new Set<string>();
    draft.takes.forEach((row, i) => {
      if (row.name === "")
        add("takes", i, "name", "Enter a name for the take.");
      else if (!isIdentifier(row.name))
        add("takes", i, "name", invalid("The take", row.name));
      else if (takes.has(row.name))
        add("takes", i, "name", `Another take is already called ${row.name}.`);
      takes.add(row.name);
      if (draft.typed && row.type.trim() === "")
        add("takes", i, "type", "Enter a type, for example Channel<Path>.");
    });
    const emits = new Set<string>();
    draft.emits.forEach((row, i) => {
      if (row.kind !== "named") return;
      if (row.name === "")
        add("emits", i, "name", "Enter a name for the emit.");
      else if (!isIdentifier(row.name))
        add("emits", i, "name", invalid("The emit", row.name));
      else if (emits.has(row.name))
        add("emits", i, "name", `Another emit is already called ${row.name}.`);
      emits.add(row.name);
      if (draft.typed && row.type.trim() === "")
        add("emits", i, "type", "Enter a type, for example Channel<Path>.");
    });
    if (!isIdentifier(draft.name))
      add("name", null, null, invalid("The name", draft.name));
    return problems;
  }
  if (draft.kind === "legacyProcess") {
    if (!isIdentifier(draft.name))
      add("name", null, null, invalid("The name", draft.name));
    // a line declares the names the script reads: a repeated one is a clash, and an emit has to be a name (UX-44, LA-21)
    const declared = new Set<string>();
    draft.inputs.forEach((row, i) => {
      if (row.kind !== "qualified") return;
      const own = legacyDeclared(row).filter((n) => n !== "");
      for (const n of own) {
        if (declared.has(n))
          add("inputs", i, "arg", `Another input is already called ${n}.`);
        declared.add(n);
      }
    });
    const emits = new Set<string>();
    draft.outputs.forEach((row, i) => {
      if (row.kind !== "qualified" || row.emit === "") return;
      if (!isIdentifier(row.emit))
        add("outputs", i, "emit", invalid("The emit name", row.emit));
      else if (emits.has(row.emit))
        add(
          "outputs",
          i,
          "emit",
          `Another output is already called ${row.emit}.`,
        );
      emits.add(row.emit);
    });
    draft.directives.forEach((row, i) => {
      if (row.kind === "named" && row.args.trim() === "")
        add("directives", i, "args", `Enter a value for ${row.name}.`);
    });
    return problems;
  }
  if (!isIdentifier(draft.name))
    add("name", null, null, invalid("The name", draft.name));
  const inputs = new Set<string>();
  draft.inputs.forEach((row, i) => {
    if (row.kind !== "named") return;
    if (row.name === "")
      add("inputs", i, "name", "Enter a name for the input.");
    else if (!isIdentifier(row.name))
      add("inputs", i, "name", invalid("The input", row.name));
    else if (inputs.has(row.name))
      add("inputs", i, "name", `Another input is already called ${row.name}.`);
    inputs.add(row.name);
  });
  const outputs = new Set<string>();
  draft.outputs.forEach((row, i) => {
    if (row.name === "") return;
    if (!isIdentifier(row.name))
      add("outputs", i, "name", invalid("The output", row.name));
    else if (outputs.has(row.name))
      add(
        "outputs",
        i,
        "name",
        `Another output is already called ${row.name}.`,
      );
    outputs.add(row.name);
  });
  draft.directives.forEach((row, i) => {
    if (row.kind === "named" && row.args.trim() === "")
      add("directives", i, "args", `Enter a value for ${row.name}.`);
  });
  return problems;
}

export function createPopupStore(deps: {
  readonly canvas: CanvasStore;
  readonly engine: () => PageEngineApi;
  readonly readOnly: () => boolean;
}): StoreApi<PopupStore> {
  return createStore<PopupStore>()((set, get) => {
    // a result for a popup that was closed or opened again meanwhile is dropped
    let generation = 0;
    const opened = () => {
      const s = get();
      return s.status === "editing" ? s : null;
    };
    const CHECK_DELAY_MS = 300;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const stopTimer = () => {
      if (timer !== null) clearTimeout(timer);
      timer = null;
    };
    const patchCode = (change: Partial<CodeDraft>, rest: object = {}) => {
      const s = opened();
      if (s !== null) set({ ...rest, code: { ...s.code, ...change } });
    };
    /** Parses the text on show; a result for text or a popup that has moved on is dropped. */
    const check = async (): Promise<void> => {
      stopTimer();
      const s = opened();
      if (s === null) return;
      const mine = generation;
      const { text } = s.code;
      let result: Awaited<ReturnType<EngineApi["parseDeclaration"]>>;
      try {
        result = await deps.engine().parseDeclaration({ at: s.at, text });
      } catch (error) {
        result = {
          ok: false,
          revision: null,
          code: "internal",
          message: error instanceof Error ? error.message : String(error),
          path: null,
          problems: [],
        };
      }
      const now = opened();
      if (mine !== generation || now === null || now.code.text !== text) return;
      if ("ok" in result)
        patchCode({
          check: "invalid",
          problems: result.problems,
          message: result.message,
          parsed: null,
          lints: NO_LINTS,
        });
      else {
        patchCode({
          check: "valid",
          problems: [],
          message: null,
          parsed: {
            name: result.name,
            form: result.form,
            choices: result.choices,
          },
          lints: NO_LINTS,
        });
        // off the typing path and off Apply: the lints arrive when the worker has them (F-321)
        void lint();
      }
    };
    /**
     * Asks the worker what the valid draft would cause, one request at a time: when one returns for text that has since
     * changed, it asks once more for the latest text. A result for older text or another popup is dropped (F-321).
     */
    let linting = false;
    const lint = async (): Promise<void> => {
      if (linting) return;
      linting = true;
      try {
        for (;;) {
          const s = opened();
          if (
            s === null ||
            s.code.check !== "valid" ||
            s.code.text === s.code.original
          )
            return;
          const mine = generation;
          const { text } = s.code;
          let result: Awaited<ReturnType<EngineApi["draftDiagnostics"]>>;
          try {
            result = await deps.engine().draftDiagnostics({ at: s.at, text });
          } catch {
            return;
          }
          const now = opened();
          const current =
            mine === generation &&
            now !== null &&
            now.code.text === text &&
            now.code.check === "valid";
          if (current && !("ok" in result)) {
            const { draft, calls, refused } = result;
            patchCode({ lints: { draft, calls, refused } });
            return;
          }
          // nothing to ask again when the text is the same, or the popup is gone
          if (now === null || (mine === generation && now.code.text === text))
            return;
        }
      } finally {
        linting = false;
      }
    };
    /**
     * The name the declaration ends with: the code's, or the Configure draft's when the form was renamed after the
     * code was last read (the render keeps the code's name, so the rename is carried here, UX-44).
     */
    const endName = (
      s: { draft: DeclarationForm; code: CodeDraft },
      codeName: string,
    ) =>
      codeName === formName(s.code.baseForm) ? formName(s.draft) : codeName;
    /** Renders the Configure draft over the code text, so a form edit made after a code edit isn't lost, and checks it. */
    const renderForm = async (): Promise<boolean> => {
      const s = opened();
      if (s === null) return false;
      const mine = generation;
      const base = s.code.touched ? s.code.text : null;
      const rendered = await deps
        .engine()
        .declarationText({
          at: s.at,
          base,
          form: s.draft,
        })
        .catch(() => null);
      if (mine !== generation || opened() === null) return false;
      if (rendered === null || "ok" in rendered) {
        set({
          message:
            rendered?.message ?? "The form couldn't be turned into code.",
        });
        return false;
      }
      patchCode({
        text: rendered.text,
        // the name stays the code's, so a rename in the draft still counts as a change
        baseForm: withName(s.draft, formName(s.code.baseForm)),
        check: s.code.touched ? "checking" : "valid",
        problems: [],
        message: null,
        parsed: null,
        lints: NO_LINTS,
      });
      if (s.code.touched) await check();
      return true;
    };
    /** Apply when the code text is the truth (F-304, UX-44). */
    const applyCode = async (): Promise<void> => {
      let s = opened();
      if (s === null) return;
      if (s.section !== "code") {
        const problems = draftProblems(s.draft);
        if (problems.length > 0) {
          set({ message: problems[0]?.message ?? null, fields: problems });
          return;
        }
        if (formChanged(s.code.baseForm, s.draft) && !(await renderForm()))
          return;
      } else await get().flushCode();
      s = opened();
      if (s === null) return;
      const { parsed } = s.code;
      if (s.code.check !== "valid" || parsed === null) {
        set({ message: s.code.message ?? "The code doesn't parse." });
        return;
      }
      const last = endName(s, parsed.name);
      if (s.code.text === s.code.original && last === atName(s.at)) {
        generation++;
        set({ status: "closed" });
        return;
      }
      const mine = generation;
      set({ status: "applying" });
      const outcome = await deps.canvas.getState().editDeclarationText({
        at: s.at,
        revision: s.revision,
        text: s.code.text,
        name: parsed.name,
        ...(last === parsed.name ? {} : { newName: last }),
        ...(s.original.kind === "workflow" ? { workflow: true } : {}),
        title: formTitle(s.at, s.original.kind),
        form: parsed.form,
        node: s.node,
      });
      if (mine !== generation) return;
      if (outcome.ok) {
        generation++;
        set({ status: "closed" });
        return;
      }
      set({
        status: "editing",
        message: outcome.message,
        fields: outcome.fields,
      });
    };
    // the popup belongs to the Workflow page: leaving it drops a form still loading, so it can't open over another (F-719)
    pageStore.subscribe(({ page }, before) => {
      if (
        page !== before.page &&
        page !== "workflow" &&
        get().status === "loading"
      )
        get().closePopup();
    });
    return {
      status: "closed",

      async openPopup(request) {
        if (deps.readOnly()) return;
        const mine = ++generation;
        const { canvas } = deps;
        const tab =
          request.tab === undefined
            ? undefined
            : canvas.getState().tabs.find((t) => t.id === request.tab);
        if (request.at === undefined) {
          if (tab === undefined || tab.kind !== "workflow") return;
          if (request.node === undefined) return;
        }
        const node = request.node ?? null;
        set({
          status: "loading",
          opener: request.opener,
          tab: request.tab ?? null,
          node,
        });
        let result: Awaited<ReturnType<EngineApi["formAt"]>>;
        try {
          const { at } = request;
          result =
            at !== undefined
              ? await deps.engine().formAt(at)
              : await deps
                  .engine()
                  .declarationForm(
                    (tab as { path: string }).path,
                    (tab as { workflow: string | null }).workflow,
                    node as string,
                  );
        } catch (error) {
          result = {
            ok: false,
            revision: null,
            code: "internal",
            message: error instanceof Error ? error.message : String(error),
            path: null,
            problems: [],
          };
        }
        if (mine !== generation) return;
        if ("ok" in result) {
          set({ status: "closed" });
          // a refusal is a toast, not a notice that outlives the node (F-319, B7)
          toast({ text: result.message, key: "popup" });
          return;
        }
        set({
          status: "editing",
          opener: request.opener,
          tab: request.tab ?? null,
          node,
          at: result.at,
          revision: result.revision,
          original: result.form,
          draft: result.form,
          choices: result.choices,
          section: request.section ?? "configure",
          focus: request.focus ?? null,
          span: result.span,
          migration: result.migration ?? null,
          migrating: false,
          discarding: false,
          code: {
            original: result.text,
            text: result.text,
            touched: false,
            baseForm: result.form,
            check: "valid",
            problems: [],
            message: null,
            parsed: null,
            lints: NO_LINTS,
          },
          message: null,
          fields: [],
        });
      },

      updateDraft(change) {
        const s = opened();
        if (s === null) return;
        set({ draft: change(s.draft), message: null, fields: [] });
      },

      async applyPopup() {
        const s = opened();
        if (s === null) return;
        if (s.code.touched) return applyCode();
        if (!formChanged(s.original, s.draft)) {
          generation++;
          set({ status: "closed" });
          return;
        }
        const problems = draftProblems(s.draft);
        if (problems.length > 0) {
          set({
            message: problems[0]?.message ?? null,
            fields: problems,
          });
          return;
        }
        const mine = generation;
        set({ status: "applying" });
        const request: DeclarationEdit = {
          at: s.at,
          revision: s.revision,
          form: s.draft,
          node: s.node,
        };
        const outcome = await deps.canvas.getState().editDeclaration(request);
        if (mine !== generation) return;
        if (outcome.ok) {
          generation++;
          set({ status: "closed" });
          return;
        }
        set({
          status: "editing",
          message: outcome.message,
          fields: outcome.fields,
        });
      },

      closePopup() {
        generation++;
        stopTimer();
        set({ status: "closed" });
      },

      requestClose() {
        const s = get();
        if (codeEdited(s) && s.status === "editing") set({ discarding: true });
        else get().closePopup();
      },

      keepEditing() {
        if (opened() !== null) set({ discarding: false });
      },

      async showSection(section) {
        const s = opened();
        if (s === null || s.section === section) return;
        if (section === "code") {
          const changed = s.code.touched
            ? formChanged(s.code.baseForm, s.draft)
            : formChanged(s.original, s.draft);
          set({ section, message: null, fields: [] });
          if (changed) await renderForm();
          return;
        }
        if (s.code.touched) {
          await get().flushCode();
          const now = opened();
          if (now === null) return;
          const { parsed } = now.code;
          if (now.code.check !== "valid" || parsed === null) return;
          set({
            section,
            draft: withName(parsed.form, endName(now, parsed.name)),
            choices: parsed.choices,
            code: { ...now.code, baseForm: parsed.form },
            message: null,
            fields: [],
          });
          return;
        }
        set({ section, message: null, fields: [] });
      },

      editCode(text) {
        const s = opened();
        if (s === null || text === s.code.text) return;
        set({
          code: {
            ...s.code,
            text,
            touched: true,
            check: "checking",
            message: null,
            parsed: null,
            lints: NO_LINTS,
          },
          message: null,
          fields: [],
        });
        stopTimer();
        timer = setTimeout(() => void check(), CHECK_DELAY_MS);
      },

      async formatCode() {
        const s = opened();
        if (s === null || s.code.check !== "valid") return;
        const mine = generation;
        const result = await deps
          .engine()
          .formatDeclaration({ at: s.at, text: s.code.text })
          .catch(() => null);
        const now = opened();
        if (mine !== generation || now === null) return;
        if (result === null || "ok" in result) {
          set({
            message: result?.message ?? "The code couldn't be formatted.",
          });
          return;
        }
        if (result.text === now.code.text) return;
        get().editCode(result.text);
        await check();
      },

      async flushCode() {
        const s = opened();
        if (s !== null && s.code.check === "checking") await check();
      },

      openMigrate() {
        const s = opened();
        if (s === null || deps.readOnly() || s.migration === null) return;
        set({ migrating: true, message: null, fields: [] });
      },

      cancelMigrate() {
        const s = get();
        if (s.status === "editing" && s.migrating)
          set({ migrating: false, message: null, fields: [] });
      },

      async confirmMigrate(types) {
        const s = opened();
        if (s === null || !s.migrating || deps.readOnly()) return;
        const mine = generation;
        set({ status: "applying" });
        const outcome = await deps.canvas.getState().migrateProcess({
          at: s.at,
          revision: s.revision,
          node: s.node,
          types,
        });
        if (mine !== generation) return;
        if (outcome.ok) {
          generation++;
          set({ status: "closed" });
          return;
        }
        set({
          status: "editing",
          message: outcome.message,
          fields: outcome.fields,
        });
      },
    };
  });
}

export const popupStore = createPopupStore({
  canvas: canvasStore,
  engine: getEngine,
  readOnly: isReadOnly,
});

export function usePopup<T>(select: (state: PopupStore) => T): T {
  return useStore(popupStore, select);
}
/** The popup belongs to the Workflow page, so that shows first (F-719). */
export const openPopup = (request: PopupRequest): Promise<void> => {
  showWorkflow();
  return popupStore.getState().openPopup(request);
};
export const closePopup = (): void => popupStore.getState().closePopup();
