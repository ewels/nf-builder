nextflow.enable.types = true

process P {
    input:
    a: String

    exec:
    r = 1
    def hidden = 2

    output:
    o1 = r
    o2 = hidden
    o3: Integer
    a
    zz1
    o4 = file(zz2)

    topic:
    zz3 >> 'topic'
}

workflow W {
    take:
    xin: String

    main:
    println(map)
    z = zz4

    emit:
    out = xin
    zz5
    z
}

workflow {
    main:
    ch = channel.of(1)
    println(zz6)

    publish:
    pub = zz7

    onComplete:
    println(zz8)
    println(ch)

    onError:
    println(zz9)
}

output {
    pub {
        path zz10
        mode params.x
    }
}
