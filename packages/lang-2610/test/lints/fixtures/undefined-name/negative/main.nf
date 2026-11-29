include { INC } from './mod.nf'
include { INF as INF2 } from './mod.nf'

def fn(a, b = fallback) {
    def y = a + b
    return y
}

process P {
    cpus 1
    memory { task.cpus * 1.GB }
    tag "${task.process}"

    input:
    val a
    tuple val(b), path(c)
    each d
    path e, stageAs: 'x'
    stdin

    output:
    val a, emit: named
    path 'x', topic: other
    val b
    stdout

    when:
    a

    script:
    z = 1
    def loc = a
    """
    ${a} ${b} ${c} ${d} ${e} ${z} ${loc} ${task.cpus} ${params.x} ${args}
    """
}

process T {
    script:
    template 'run.sh'
}

process E {
    exec:
    println(workflow.runName + projectDir + launchDir)
}

workflow W {
    take:
    xin

    main:
    r = P(xin, 1, 2, 3, 4)
    local = xin
    def inner = local
    xin | map { it } | view

    emit:
    out = r
    local
    inner
}

workflow {
    ch = channel.of(1, 2)
    ch.map { it + 1 }.set { next }
    next.map { v -> v * 2 }.tap { copy }
    copy.view { -> it }
    x = 1
    x += 1
    println(x)
    (y1, y2) = [1, 2]
    def (y3, y4) = [3, 4]
    println(y1 + y2 + y3 + y4)
    try { println(1) } catch (Exception e) { println(e) }
    println(INC.out)
    P(INC.out, 1, 2, 3, 4)
    INF2(1)
    println(Math.max(1, 2) + file('x').size() + groovy.json.JsonOutput.toJson([:]).size())
    println("${workflow.runName} $projectDir")
    def lst = [1, 2].collect { n -> n + 1 }
    println(lst[0] + lst.size())
    ch | map { it } | view
    workflow.onComplete = { log.info "done ${workflow.success}" }
}
