// A name that is read but not defined in scope (F-324, LA-55, ADR 0083). A port of the name resolution of nf-lang's
// VariableScopeVisitor (Apache-2.0, Nextflow v26.10.7, modules/nf-lang/src/main/java/nextflow/script/control/):
//  - L233-L292 workflows: takes declared first, then the main block, then emits, publishers, onComplete, onError; the
//    main block's own declarations are copied into the workflow scope (L277-L279);
//  - L318-L367 typed outputs: a bare name is a read, `name: Type` needs a variable, `name = value` reads the value;
//  - L395-L505 processes and agents: the sections are visited in nf-lang's order, each under its own DSL scope;
//  - L580-L696 assignments: the value first; a name not found is declared at the workflow or process scope, even from
//    inside a closure, and not at all in a function; `x += 1` reports nothing for `x`;
//  - L741-L783 method calls: an implicit-this call must name a DSL function or a declaration; `set`/`tap` declare;
//  - L788-L840 closures, and L847-L866 variables (`params` and `args` are never errors);
//  - ScriptResolveVisitor.java#L326 reports every variable still unresolved afterwards.
// Not reported, because nf-lang does not or because we cannot decide it (listed in ADR 0083): parameter defaults,
// `params` block values, legacy `params.x =` values, top-level statements, unknown classes and types, uppercase-initial
// names read as variables (class names), names from includes whose target is unresolved, and the DSL calls of an
// `output` block.
import type {
  Argument,
  AstNode,
  Closure,
  Expression,
  ExpressionStatement,
  LintContext,
  LintFinding,
  LintRule,
  NamedOutput,
  ProcessInput,
  Range,
  ScriptAst,
  Section,
  Statement,
  Variable,
} from "@nf-builder/lang-core";
import { bodyOf, scriptOf } from "./scan.ts";

interface Dsl {
  readonly vars: ReadonlySet<string>;
  readonly calls: ReadonlySet<string>;
  /** Implicit calls are not checked here. */
  readonly lenientCalls?: boolean;
  /** `emit:` and `topic:` entries are not read (OutputDslV1, `visitMapEntryExpression`). */
  readonly skipEmitTopic?: boolean;
  /** Calls reported by the agent-output rule instead. */
  readonly leaveToAgentOutput?: boolean;
}
interface Frame {
  readonly names: Set<string>;
  readonly dsl?: Dsl;
}
type Definition = "workflow" | "process" | "agent" | "function" | "output";

const EMPTY: ReadonlySet<string> = new Set();
const METHOD_KINDS = new Set(["Process", "Workflow", "Agent", "Function"]);

/** `emit:` and `topic:` entries of a legacy output are not read (`visitMapEntryExpression`, L458-L466). */
const isEmitOrTopic = (key: string): boolean =>
  key === "emit" || key === "topic";

const isClassName = (name: string): boolean => /^[A-Z]/.test(name);
/** The first segment of a fully qualified class name, `groovy.json.JsonOutput`. */
const PACKAGE_ROOTS = new Set(["groovy", "java", "javax", "org", "com"]);

/** `set` and `tap` as nf-lang reads them: the only argument is a closure whose body is one bare variable. */
function setTarget(call: Extract<Expression, { kind: "MethodCall" }>) {
  if (call.method.kind !== "Identifier") return null;
  if (call.method.name !== "set" && call.method.name !== "tap") return null;
  const all = [...call.args, ...call.closures];
  const [closure] = all;
  if (all.length !== 1 || closure?.kind !== "Closure") return null;
  const [only] = closure.body;
  if (closure.body.length !== 1 || only?.kind !== "ExpressionStatement")
    return null;
  return only.expression.kind === "Variable" ? only.expression : null;
}

export const undefinedName: LintRule = {
  code: "undefined-name",
  check: (context) => {
    const ast = scriptOf(context);
    if (ast === null) return [];
    // nf-lang resolves names only when the grammar accepts the file; builder errors still resolve
    if (context.file.problems.some((p) => p.source !== "builder")) return [];
    return new Checker(context, ast).run();
  },
};

class Checker {
  readonly out: LintFinding[] = [];
  readonly frames: Frame[] = [];
  definition: Definition | null = null;
  definitionFrame: Frame | null = null;
  readonly catalogue: LintContext["catalogue"]["script"];
  readonly typed: boolean;
  readonly rootVars = new Set<string>();
  readonly rootCalls = new Set<string>();
  /** Included names that are variables in a workflow only. */
  readonly workflowVars = new Set<string>();
  /** Included names nf-lang leaves undeclared: certainly not class names, whatever their case. */
  readonly unresolved = new Set<string>();
  /** Declared and included processes, workflows, agents and functions: never class names, whatever their case. */
  readonly methods = new Set<string>();
  readonly sections: {
    readonly directives: Dsl;
    readonly inputs: Dsl;
    readonly outputs: Dsl;
    readonly typedOutputs: Dsl;
    readonly stage: Dsl;
    readonly agentDirectives: Dsl;
    readonly agentOutputs: Dsl;
    readonly workflow: Dsl;
    readonly process: Dsl;
    readonly output: Dsl;
  };

  private readonly ast: ScriptAst;

  constructor(context: LintContext, ast: ScriptAst) {
    this.ast = ast;
    this.catalogue = context.catalogue.script;
    this.typed = ast.typesEnabled;
    const c = this.catalogue;
    const names = (list: readonly { name: string }[]): string[] =>
      list.map((e) => e.name);
    for (const n of names(c.constants)) this.rootVars.add(n);
    for (const n of names(c.functions)) this.rootCalls.add(n);
    for (const item of bodyOf(context)) this.declare(item);
    for (const i of context.includes) {
      const name = (i.entry.alias ?? i.entry.name).name;
      const kind = i.binding.declaration?.kind;
      if (kind !== undefined && METHOD_KINDS.has(kind)) {
        this.methods.add(name);
        this.rootCalls.add(name);
        this.workflowVars.add(name);
      } else if (
        kind === undefined &&
        (i.target.kind === "missing" || i.target.kind === "file")
      ) {
        // nf-lang leaves the name of an include it cannot resolve undeclared (`declareInclude`, L138-L140): the call is
        // reported as well as the include. A plugin or external source stays unresolved here, which is never reported.
        this.unresolved.add(name);
      } else {
        // a type, or a target nothing resolved: never reported
        this.rootVars.add(name);
        this.rootCalls.add(name);
      }
    }
    const ops = this.typed ? [] : names(c.operators);
    const sec = c.processSections;
    this.sections = {
      directives: { vars: new Set(), calls: new Set(names(c.directives)) },
      inputs: { vars: new Set(["stdin"]), calls: new Set(names(sec.inputs)) },
      outputs: {
        vars: new Set(["stdout"]),
        calls: new Set(names(sec.outputs)),
        skipEmitTopic: true,
      },
      typedOutputs: {
        vars: new Set(["stdout"]),
        calls: new Set([...names(sec.typedOutputs), "file", "files"]),
      },
      stage: { vars: new Set(), calls: new Set(names(sec.stage)) },
      agentDirectives: {
        vars: new Set(),
        calls: new Set(names(c.agentDirectives)),
      },
      agentOutputs: {
        vars: new Set(["stdout"]),
        calls: new Set(["stdout", "file", "files"]),
        leaveToAgentOutput: true,
      },
      workflow: {
        vars: new Set([...ops, ...this.workflowVars]),
        calls: new Set(ops),
      },
      // `template` is ProcessDsl.java#L45, the one function the process scope adds that the catalogue does not list
      process: { vars: new Set(["task"]), calls: new Set(["template"]) },
      output: { vars: new Set(), calls: new Set(), lenientCalls: true },
    };
  }

  /** Names a top-level item declares for the whole file (`declareMethod`, `declareTypes`). */
  declare(item: ScriptAst["body"][number]): void {
    const method = (name: string, asVariable: boolean): void => {
      this.methods.add(name);
      this.rootCalls.add(name);
      if (asVariable) this.rootVars.add(name);
    };
    switch (item.kind) {
      case "Process":
      case "Agent":
        method(item.name.name, true);
        return;
      case "Workflow":
        if (item.name !== null) method(item.name.name, true);
        return;
      case "Function":
        method(item.name.name, false);
        return;
      case "Record":
      case "Enum":
        this.rootVars.add(item.name.name);
        return;
      case "Unparsed":
        if (item.head?.name) {
          this.rootVars.add(item.head.name);
          this.rootCalls.add(item.head.name);
        }
    }
  }

  run(): LintFinding[] {
    this.frames.push({
      names: new Set(),
      dsl: { vars: this.rootVars, calls: this.rootCalls },
    });
    for (const item of this.ast.body) this.item(item);
    return this.out.sort((a, b) => a.range.start - b.range.start);
  }

  // lookups

  hasVar(name: string): boolean {
    for (let i = this.frames.length - 1; i >= 0; i--) {
      const frame = this.frames[i] as Frame;
      if (frame.names.has(name) || frame.dsl?.vars.has(name)) return true;
    }
    return false;
  }

  hasCall(name: string): boolean {
    for (let i = this.frames.length - 1; i >= 0; i--)
      if ((this.frames[i] as Frame).dsl?.calls.has(name)) return true;
    return false;
  }

  dsl(): Dsl | undefined {
    for (let i = this.frames.length - 1; i >= 0; i--) {
      const dsl = (this.frames[i] as Frame).dsl;
      if (dsl && dsl !== this.frames[0]?.dsl) return dsl;
    }
    return undefined;
  }

  /** A call, or a name that looks like a process, workflow or function, is advised to be included or defined. */
  report(range: Range, name: string, declared = false): void {
    const advice =
      declared || isClassName(name)
        ? "check the spelling, or include or define it"
        : "check the spelling, or declare it with `def`";
    this.out.push({
      range,
      message: `\`${name}\` is not defined -- ${advice}`,
    });
  }

  declareLocal(name: string): void {
    this.frames.at(-1)?.names.add(name);
  }

  /** An assignment to `name`: nothing when it is found, else declared at the workflow or process scope. */
  declareAssigned(name: string): void {
    if (this.hasVar(name)) return;
    if (this.definition === "workflow" || this.definition === "process")
      this.definitionFrame?.names.add(name);
  }

  scoped(frame: Frame, body: () => void): void {
    this.frames.push(frame);
    body();
    this.frames.pop();
  }

  // declarations

  item(item: ScriptAst["body"][number]): void {
    switch (item.kind) {
      case "Function": {
        const frame: Frame = {
          names: new Set(item.params.map((p) => p.name.name)),
        };
        this.define("function", frame, () => this.statement(item.body));
        return;
      }
      case "Process":
        if (item.typed) this.typedProcess(item);
        else this.legacyProcess(item);
        return;
      case "Agent":
        this.agent(item);
        return;
      case "Workflow":
        this.workflow(item);
        return;
      case "OutputBlock":
        for (const output of item.outputs)
          this.define(
            "output",
            { names: new Set(), dsl: this.sections.output },
            () => this.directives(output.body.statements),
          );
        return;
      default:
        return;
    }
  }

  define(kind: Definition, frame: Frame, body: () => void): void {
    const saved = [this.definition, this.definitionFrame] as const;
    this.definition = kind;
    this.definitionFrame = frame;
    this.scoped(frame, body);
    [this.definition, this.definitionFrame] = saved;
  }

  /** A section of statements is one block: its `def`s end with it. */
  block(section: Section<Statement> | null): void {
    this.scoped({ names: new Set() }, () => {
      for (const s of section?.items ?? []) this.statement(s);
    });
  }

  declareInputs(inputs: readonly ProcessInput[]): void {
    for (const input of inputs) {
      if (input.kind === "TypedName") this.declareLocal(input.name.name);
      else if (input.kind === "RecordInput")
        for (const f of input.fields) this.declareLocal(f.name.name);
      else for (const c of input.components) this.declareLocal(c.name.name);
    }
  }

  legacyProcess(
    node: Extract<ScriptAst["body"][number], { kind: "Process" }> & {
      typed: false;
    },
  ): void {
    const frame: Frame = { names: new Set(), dsl: this.sections.process };
    this.define("process", frame, () => {
      this.declareLegacyInputs(node.inputs?.items ?? []);
      this.scoped({ names: new Set(), dsl: this.sections.inputs }, () =>
        this.directives(node.inputs?.items ?? []),
      );
      for (const e of node.when?.items ?? []) this.expression(e);
      this.block(node.exec);
      this.block(node.stub);
      this.scoped({ names: new Set(), dsl: this.sections.directives }, () =>
        this.directives(node.directives?.items ?? []),
      );
      this.scoped({ names: new Set(), dsl: this.sections.outputs }, () =>
        this.directives(node.outputs?.items ?? []),
      );
    });
  }

  /** `declareProcessInputsV1`: the last bare variable of `val`, `file` and `path`, `each`, and `tuple` components. */
  declareLegacyInputs(
    items: readonly { readonly expression: Expression }[],
  ): void {
    const declaring = new Set(["val", "file", "path"]);
    const positional = (call: Extract<Expression, { kind: "MethodCall" }>) =>
      call.args.filter((a) => a.kind !== "NamedArgument");
    const input = (call: Extract<Expression, { kind: "MethodCall" }>): void => {
      if (call.method.kind !== "Identifier") return;
      if (!declaring.has(call.method.name)) return;
      const last = positional(call).at(-1);
      if (last?.kind === "Variable") this.declareLocal(last.name);
    };
    for (const { expression: e } of items) {
      if (e.kind !== "MethodCall" || e.method.kind !== "Identifier") continue;
      if (e.method.name === "tuple") {
        for (const a of e.args) if (a.kind === "MethodCall") input(a);
      } else if (e.method.name === "each") {
        const args = positional(e);
        const only = args[0];
        if (args.length !== 1 || e.args.length !== 1 || !only) continue;
        if (only.kind === "MethodCall") input(only);
        else if (only.kind === "Variable") this.declareLocal(only.name);
      } else input(e);
    }
  }

  typedProcess(
    node: Extract<ScriptAst["body"][number], { kind: "Process" }> & {
      typed: true;
    },
  ): void {
    const frame: Frame = { names: new Set(), dsl: this.sections.process };
    this.define("process", frame, () => {
      this.declareInputs(node.inputs?.items ?? []);
      this.scoped({ names: new Set(), dsl: this.sections.stage }, () =>
        this.directives(node.stage?.items ?? []),
      );
      this.block(node.exec);
      this.block(node.stub);
      this.scoped({ names: new Set(), dsl: this.sections.directives }, () =>
        this.directives(node.directives?.items ?? []),
      );
      this.scoped({ names: new Set(), dsl: this.sections.typedOutputs }, () => {
        this.typedOutputs(node.outputs?.items ?? [], true);
        for (const t of node.topics?.items ?? []) this.statement(t);
      });
    });
  }

  agent(node: Extract<ScriptAst["body"][number], { kind: "Agent" }>): void {
    const frame: Frame = { names: new Set() };
    this.define("agent", frame, () => {
      this.declareInputs(node.inputs?.items ?? []);
      this.scoped(
        { names: new Set(), dsl: this.sections.agentDirectives },
        () => this.directives(node.directives?.items ?? []),
      );
      this.block(node.prompt);
      this.scoped({ names: new Set(), dsl: this.sections.agentOutputs }, () =>
        this.typedOutputs(node.outputs?.items ?? [], false),
      );
    });
  }

  workflow(
    node: Extract<ScriptAst["body"][number], { kind: "Workflow" }>,
  ): void {
    const frame: Frame = {
      names: new Set((node.takes?.items ?? []).map((t) => t.name.name)),
      dsl: this.sections.workflow,
    };
    this.define("workflow", frame, () => {
      const main: Frame = { names: new Set() };
      this.scoped(main, () => {
        for (const s of node.main?.items ?? []) this.statement(s);
      });
      for (const n of main.names) frame.names.add(n);
      this.typedOutputs(node.emits?.items ?? [], true);
      this.typedOutputs(node.publishers?.items ?? [], true);
      this.block(node.onComplete);
      this.block(node.onError);
    });
  }

  typedOutputs(
    items: readonly (NamedOutput | ExpressionStatement)[],
    hasBody: boolean,
  ): void {
    for (const item of items) {
      if (item.kind !== "NamedOutput") {
        this.statement(item);
      } else if (item.value !== null) this.expression(item.value);
      else if (item.type === null) this.read(item.name.name, item.name.range);
      else if (hasBody && !this.hasVar(item.name.name))
        this.report(item.name.range, item.name.name);
    }
  }

  /** `visitDirectives`: the call's name is not checked here, its arguments and closures are read. */
  directives(statements: readonly (Statement | NamedOutput)[]): void {
    for (const s of statements) {
      if (s.kind !== "ExpressionStatement") continue;
      const e = s.expression;
      if (e.kind !== "MethodCall") continue;
      if (e.receiver !== null) this.expression(e.receiver);
      this.callArguments(e);
    }
  }

  // statements

  statement(s: Statement): void {
    switch (s.kind) {
      case "Block":
        this.scoped({ names: new Set() }, () => {
          for (const x of s.statements) this.statement(x);
        });
        return;
      case "ExpressionStatement":
        this.expression(s.expression);
        return;
      case "VariableDeclaration":
        if (s.initializer !== null) this.expression(s.initializer);
        for (const t of s.targets) this.declareLocal(t.name.name);
        return;
      case "Assignment": {
        this.expression(s.value);
        const target = s.target;
        if (target.kind === "TupleTarget")
          for (const n of target.names) this.declareAssigned(n.name);
        else if (target.kind === "Variable") this.declareAssigned(target.name);
        else this.expression(target);
        return;
      }
      case "If":
        this.expression(s.condition);
        this.statement(s.consequent);
        if (s.alternate !== null) this.statement(s.alternate);
        return;
      case "TryCatch":
        this.statement(s.body);
        for (const c of s.catches)
          this.scoped({ names: new Set([c.variable.name]) }, () =>
            this.statement(c.body),
          );
        return;
      case "Return":
        if (s.value !== null) this.expression(s.value);
        return;
      case "Throw":
        this.expression(s.value);
        return;
      case "Assert":
        this.expression(s.condition);
        if (s.message !== null) this.expression(s.message);
        return;
      default:
        return;
    }
  }

  // expressions

  /** `certain`: the name cannot be a class (`X.out` reads the results of a call). */
  read(name: string, at: Range, certain = false): void {
    if (name === "params" || name === "args") return;
    if (this.hasVar(name) || PACKAGE_ROOTS.has(name)) return;
    if (
      isClassName(name) &&
      !certain &&
      !this.unresolved.has(name) &&
      !this.methods.has(name)
    )
      return;
    this.report(at, name);
  }

  closure(c: Closure): void {
    const names = new Set<string>();
    // `{ -> it }` has an empty parameter list, and nf-lang still gives it the implicit parameter
    if (c.params === null || c.params.length === 0) names.add("it");
    else for (const p of c.params) names.add(p.name.name);
    this.scoped({ names }, () => {
      for (const s of c.body) this.statement(s);
    });
  }

  callArguments(call: {
    readonly args: readonly Argument[];
    readonly closures: readonly Closure[];
  }): void {
    const skip = this.dsl()?.skipEmitTopic === true;
    for (const arg of call.args) {
      if (arg.kind === "NamedArgument") {
        const key =
          arg.name.kind === "Identifier" ? arg.name.name : arg.name.value;
        if (skip && isEmitOrTopic(key)) continue;
        this.expression(arg.value);
      } else this.expression(arg);
    }
    for (const c of call.closures) this.closure(c);
  }

  expression(e: Expression): void {
    switch (e.kind) {
      case "Variable":
        this.read((e as Variable).name, e.range);
        return;
      case "GString":
        for (const part of e.parts) {
          if (part.kind !== "Interpolation") continue;
          const inner = part.expression;
          if (!part.braced && inner.kind === "Variable")
            this.read(inner.name, part.range);
          else this.expression(inner);
        }
        return;
      case "Closure":
        this.closure(e);
        return;
      case "Property":
        if (
          e.object.kind === "Variable" &&
          e.property.kind === "Identifier" &&
          e.property.name === "out"
        )
          this.read(e.object.name, e.object.range, true);
        else this.expression(e.object);
        return;
      case "Index":
        this.expression(e.object);
        for (const i of e.indices) this.expression(i);
        return;
      case "MethodCall": {
        const target = this.definition === "workflow" ? setTarget(e) : null;
        if (target !== null) {
          if (e.receiver !== null) this.expression(e.receiver);
          this.declareAssigned(target.name);
          return;
        }
        if (e.receiver !== null) this.expression(e.receiver);
        else this.implicitCall(e);
        this.callArguments(e);
        return;
      }
      case "Call":
        this.expression(e.callee);
        this.callArguments(e);
        return;
      case "New":
        this.callArguments({ args: e.args, closures: [] });
        return;
      case "Unary":
        this.expression(e.operand);
        return;
      case "Binary":
        this.expression(e.left);
        this.expression(e.right);
        return;
      case "Cast":
      case "TypeTest":
        this.expression(e.operand);
        return;
      case "Ternary":
        this.expression(e.condition);
        this.expression(e.consequent);
        this.expression(e.alternate);
        return;
      case "Elvis":
        this.expression(e.condition);
        this.expression(e.alternate);
        return;
      case "Parenthesized":
        this.expression(e.expression);
        return;
      case "List":
        for (const x of e.elements) this.expression(x);
        return;
      case "Map": {
        const skip = this.dsl()?.skipEmitTopic === true;
        for (const entry of e.entries) {
          if (entry.key.kind !== "Identifier") this.expression(entry.key);
          else if (
            skip &&
            (entry.key.name === "emit" || entry.key.name === "topic")
          )
            continue;
          this.expression(entry.value);
        }
        return;
      }
      case "IncompleteExpression":
        this.expression(e.object);
        return;
      default:
        return;
    }
  }

  implicitCall(call: Extract<Expression, { kind: "MethodCall" }>): void {
    if (call.method.kind !== "Identifier") return;
    const name = call.method.name;
    if (this.hasCall(name)) return;
    const dsl = this.dsl();
    if (dsl?.lenientCalls) return;
    if (dsl?.leaveToAgentOutput && (name === "eval" || name === "env")) return;
    this.report(call.method.range, name, true);
  }
}
