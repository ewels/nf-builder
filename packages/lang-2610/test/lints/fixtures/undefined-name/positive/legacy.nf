include { INC } from './mod.nf'
include { INF as INF2 } from './mod.nf'
include { INMISS } from './missing.nf'

def fn(a) {
    x = 1
    println(x)
    return a + zz1
}

process P {
    cpus zz2
    memory { task.cpus * zz3 }

    input:
    val a
    tuple val(b), path(c)
    path d, stageAs: zz4

    output:
    val zz5
    val a, emit: ignored
    val b

    when:
    zz6 && a

    script:
    z = 1
    """
    ${a} ${b} ${c} ${z} ${task.cpus} ${zz7} $zz8 ${INC}
    """
}

process E {
    exec:
    println(zz9)
}

workflow W {
    take:
    xin

    main:
    r = P(xin, 1, 2)
    local = xin
    def inner = local

    emit:
    out = r
    zz10
    inner
}

workflow {
    ch = channel.of(1)
    println(zz11 + ch)
    ch.map { v -> v + zz12 }
    ch.map { v -> it }
    ch.set { sv }
    println(sv + zz13)
    def q = q
    x1 = x1 + 1
    zz14(1)
    fn(1)
    println(fn)
    def cl = { x -> x }
    cl(1)
    try { println(zz15) } catch (Exception e) { println(e) }
    println(e)
    if (true) { def blockLocal = 1 }
    println(blockLocal)
    m = [k: zz16, other: 1]
    println(zz18.size() + zz19.zz20(zz21))
    INF2(1)
    INMISS(2)
    println(INMISS)
    println(INC.out)
    println(NEVER.out.zip)
    zc += 1
    zd.b += 1
    println("${zz22} ${zz23.size()}")
    println(P)
    workflow.onComplete = { log.info zz24 }
    ch | zz25
}
