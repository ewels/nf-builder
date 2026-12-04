process R {
    input:
    val x
    path foo

    output:
    val x, emit: xo
    path foo, emit: bar
    path foo, topic: t1
    val 3
    val true
    val 'lit', emit: lit
    val "g${x}"
    val([1,2])
    val x.size()
    val(x), emit: paren
    env 'A'
    eval('b'), topic: t2
    eval('c'), emit: cc, topic: t3
    tuple path(foo), val(x), emit: tt, topic: t5
    path 'm', emit: mm, optional: true, topic: t6

    script:
    "true"
}
