process Q {
    input:
    val meta
    val x
    path reads
    path 'fixed.txt'
    path("glob*.txt")
    file old
    env 'FOO'
    stdin
    each y
    each path(z)
    tuple val(id), path(bam), path('b*.bai'), env('E'), val(meta2)
    val(paren)
    path reads2, stageAs: 'x*'

    output:
    path 'a.txt'
    path 'b.txt', emit: bee
    path('c.txt'), emit: cee, optional: true
    val x, emit: xo
    val meta
    val 'lit'
    env 'FOO', emit: foo
    eval('echo hi'), emit: ev
    stdout
    path "x"
    tuple val(meta), path('*.bam'), emit: tb
    tuple val(meta), path('*.bai')
    path 'd.txt', topic: tp
    path 'e.txt', emit: ee, topic: tp2
    tuple val(meta), eval('x'), topic: tp3
    path x
    file 'f.txt'
    path "${meta.id}.txt"

    script:
    "true"
}
