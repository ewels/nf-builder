## syntax

- Groovy `import` declarations are not supported -- use fully-qualified name inline instead

## include-target

- Invalid include source: 'missing.nf' -- create the file, or correct the path in the include

## include-not-parsed

- Module could not be parsed: 'broken.nf' -- fix the syntax errors in that file first

## include-name

- Included name 'goodbye' is not defined in module 'hello.nf' -- check the name, or define it in that file

## deprecated-when

- The `when` section is deprecated -- use conditional logic in the calling workflow, or the `process.when` config option to disable a process at runtime

## deprecated-shell

- The `shell` block is deprecated, use `script` instead

## deprecated-channel

- The use of `Channel` to access channel factories is deprecated -- use `channel` instead

## implicit-it

- Implicit closure parameter is deprecated, declare an explicit parameter instead

## deprecated-directive

- The `storeDir` directive is deprecated -- use explicit workflow logic that reuses an existing output instead

## legacy-process

- Process `hello` uses legacy inputs and outputs -- migrate it to static types: give it its own script with `nextflow.enable.types = true` and typed inputs and outputs

## legacy-workflow

- The entry workflow is written in the legacy syntax -- migrate it to static types: give it its own script with `nextflow.enable.types = true` and typed inputs and outputs
- Workflow `greet` is written in the legacy syntax -- migrate it to static types: give it its own script with `nextflow.enable.types = true` and typed inputs and outputs

## legacy-params

- Legacy parameter declarations are discouraged -- use the `params` block instead

## params-outside-entry

- The use of `params` outside the entry workflow is discouraged -- pass the value in as an input instead

## tuple-where-record

- A tuple is matched by position -- use a record (`record(...)`) so values are matched by name

## tuple-arity

- Tuple with 1 component is passed to the `tuple` input `tuple(meta, reads)` of `LEGACY_COUNT`, which declares 2 -- pass one argument per declared component

## publish-dir

- The `publishDir` directive is discouraged -- publish outputs from the entry workflow (`publish:` and the `output` block) instead

## missing-type

- Process input should have a type annotation -- add a type, such as `name: String`
- Process input should have a type annotation -- add a type, such as `q: String`
- Tuple component should have a type annotation -- add a type, such as `a: String`
- Tuple component should have a type annotation -- add a type, such as `b: String`
- Typed workflow input should have a type annotation -- add a type, such as `names: String`

## typed-process-outputs

- Typed process should have only one output -- consider combining outputs into a record

## publish-type-ignored

- Workflow output type should be declared in the output block -- the type annotation in the publish statement is ignored

## feature-flag

- Unrecognized feature flag 'nextflow.enable.typess' -- use one of nextflow.enable.configProcessNamesValidation, nextflow.enable.dsl, nextflow.enable.moduleBinaries, nextflow.enable.strict, nextflow.enable.types, nextflow.preview.recursion, or remove it

## pipeline-include-types

- Including a pipeline requires `nextflow.enable.types = true` in the including script -- add `nextflow.enable.types = true` to this script

## config-include-placement

- Config includes are only allowed at the top-level or in a profile -- move it to the top level or into a profile

## config-unknown-option

- Unrecognized config option 'docker.enable' -- check the name against the config reference, add the plugin that defines it, or remove it
- Unrecognized config option 'mystery.level' -- check the name against the config reference, add the plugin that defines it, or remove it
- Unrecognized config option 'process.cpuss' -- check the name against the config reference, add the plugin that defines it, or remove it
- Unrecognized config option 'process.memmory' -- check the name against the config reference, add the plugin that defines it, or remove it
- Unrecognized config option 'process.memry' -- check the name against the config reference, add the plugin that defines it, or remove it

## agent-output

- Agent output `b` has unsupported field `meta` with type Map -- supported types are Boolean, Float, Integer, List<E>, Path, String, or a record type
- Agent output `items` has unsupported type List -- supported types are Boolean, Float, Integer, List<E>, Path, String, or a record type
- Agent output `q` should declare a type -- typed outputs are answered by the model
- `eval` is not defined -- use `stdout()`, `file()` or `files()` in an agent output

## include-alias

- An included pipeline must be aliased, e.g. `params as MY_PIPELINE`
- An included pipeline must be aliased, e.g. `workflow as MY_PIPELINE`
- Included types cannot be aliased -- remove the alias

## duplicate-name

- `hello` is already included -- remove the duplicate, or rename one or alias it with `as`

## call-arity

- Incorrect number of call arguments, expected 1 but received 2 -- pass one argument for each input: `x`
- Process `hello` expects 2 argument(s) but received 1 -- pass one argument for each input: `x`, `y`

## null-argument

- Input `name` of process `hello` is not nullable but receives `null` -- pass a value, or add `?` to the input's type

## duplicate-call

- Process `BYE` is already called in this workflow -- include it again under another name (`include { BYE as BYE_2 }`) to call it twice
- Process `HELLO` is already called in this workflow -- include it again under another name (`include { HELLO as HELLO_2 }`) to call it twice

## unused-output

- The outputs of `hello` are never used -- connect it, publish it, or remove the call

## type-mismatch

- Argument with type Channel<Integer> is not compatible with parameter of type Channel<String> -- pass a Channel<String>
- Argument with type Integer is not compatible with process input of type String -- pass a String, or a channel or value of String
- Argument with type Path is not compatible with process input of type Sample -- pass a Sample, or a channel or value of Sample
- Workflow emit `greeted` with type Channel<Integer> cannot be assigned to value with type Channel<String> -- change the declared type, or emit a Channel<String>
- Workflow output `summary` with type Integer cannot be assigned to value with type Path -- change the output's type in the output block, or publish a value of type Integer

## multiple-channels

- Process `pair` was called with multiple channel arguments which can lead to non-deterministic behavior -- make sure that at most one argument is a channel and that all other arguments are dataflow values

## undocumented-process

- Process `hello` has no doc comment -- write a description of what it does

## undocumented-workflow

- The entry workflow has no doc comment -- write a description of what it does
- Workflow `greet` has no doc comment -- write a description of what it does

## undocumented-port

- Input `title` of process `hello` has no description -- add `@param title <description>` to its doc comment
- Output `text` of process `hello` has no description -- add `@return text <description>` to its doc comment
- Take `name` of workflow `greet` has no description -- add `@param name <description>` to its doc comment

## undocumented-param

- Parameter `input` has no description in nextflow_schema.json -- add one to its entry there

## undefined-name

- `INC` is not defined -- check the spelling, or include or define it
- `INMISS` is not defined -- check the spelling, or include or define it
- `NEVER` is not defined -- check the spelling, or include or define it
- `blockLocal` is not defined -- check the spelling, or declare it with `def`
- `cl` is not defined -- check the spelling, or include or define it
- `e` is not defined -- check the spelling, or declare it with `def`
- `fn` is not defined -- check the spelling, or declare it with `def`
- `hidden` is not defined -- check the spelling, or declare it with `def`
- `it` is not defined -- check the spelling, or declare it with `def`
- `map` is not defined -- check the spelling, or declare it with `def`
- `o3` is not defined -- check the spelling, or declare it with `def`
- `q` is not defined -- check the spelling, or declare it with `def`
- `x1` is not defined -- check the spelling, or declare it with `def`
- `x` is not defined -- check the spelling, or declare it with `def`
- `zd` is not defined -- check the spelling, or declare it with `def`
- `zz10` is not defined -- check the spelling, or declare it with `def`
- `zz11` is not defined -- check the spelling, or declare it with `def`
- `zz12` is not defined -- check the spelling, or declare it with `def`
- `zz13` is not defined -- check the spelling, or declare it with `def`
- `zz14` is not defined -- check the spelling, or include or define it
- `zz15` is not defined -- check the spelling, or declare it with `def`
- `zz16` is not defined -- check the spelling, or declare it with `def`
- `zz18` is not defined -- check the spelling, or declare it with `def`
- `zz19` is not defined -- check the spelling, or declare it with `def`
- `zz1` is not defined -- check the spelling, or declare it with `def`
- `zz21` is not defined -- check the spelling, or declare it with `def`
- `zz22` is not defined -- check the spelling, or declare it with `def`
- `zz23` is not defined -- check the spelling, or declare it with `def`
- `zz24` is not defined -- check the spelling, or declare it with `def`
- `zz25` is not defined -- check the spelling, or declare it with `def`
- `zz2` is not defined -- check the spelling, or declare it with `def`
- `zz3` is not defined -- check the spelling, or declare it with `def`
- `zz4` is not defined -- check the spelling, or declare it with `def`
- `zz5` is not defined -- check the spelling, or declare it with `def`
- `zz6` is not defined -- check the spelling, or declare it with `def`
- `zz7` is not defined -- check the spelling, or declare it with `def`
- `zz8` is not defined -- check the spelling, or declare it with `def`
- `zz9` is not defined -- check the spelling, or declare it with `def`
