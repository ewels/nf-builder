process S {
    input:
    each val(y)
    each file(w)
    val 'in'
    val 5
    tuple val(a), val('b'), path(c, stageAs: 's*'), val(meta)
    tuple path('one'), val(m2)

    output:
    val 3.5
    val 7L
    val [a: 1]
    val null
    val y
    val y.z
    val meta
    path 'p', optional: true
    path y
    file y
    path('q', maxDepth: 1)
    tuple val(meta), val(y), emit: z
    tuple val(meta), path('x'), topic: tt
    val meta, topic: tm
    val meta, emit: me, topic: tm2
    val y, topic: ty
    val 'zz', topic: tz

    script:
    "true"
}
