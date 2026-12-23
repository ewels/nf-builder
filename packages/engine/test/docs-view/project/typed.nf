nextflow.enable.types = true

record Sample {
    id: String
}

/**
 * Plain and wrapped types.
 *
 * @param a The a
 * @param b The b
 * @param c The c
 * @param d The d
 * @param e The e
 * @return o1 The first output
 * @return o2 The second output
 * @return o3 The third output
 * @return o4 The fourth output
 */
process PLAIN {
    input:
    a: Integer
    b: List<Path>
    c: Path
    d: Path?
    e: Bag<Path>

    output:
    o1: Path = file('o1')
    o2: Path? = file('o2', optional: true)
    o3: Set<Path> = files('*.x')
    o4: Record = record(id: a)

    script:
    'true'
}

/**
 * A tuple input.
 *
 * @param t1 The t1
 * @param t2 The t2
 * @param z The z
 */
process TUPLED {
    input:
    tuple(t1: String, t2: Path)
    z: String

    output:
    file('a.txt')

    script:
    'true'
}

/**
 * A record input first.
 *
 * @param id The id
 * @param f1 The f1
 * @param f2 The f2
 * @param later The later
 */
process RECORDFIRST {
    input:
    record(
        id: String,
        f1: Path,
        f2: Path?
    )
    later: Integer

    output:
    o: Path = file('o')

    script:
    'true'
}

/**
 * A named record type.
 *
 * @param first The first
 * @param sample The sample
 * @param later The later
 */
process NAMEDRECORD {
    input:
    first: Integer
    sample: Sample
    later: Integer

    output:
    o: Path = file('o')

    script:
    'true'
}
