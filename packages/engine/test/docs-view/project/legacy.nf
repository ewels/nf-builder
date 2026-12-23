/**
 * Every kind of legacy input and output line.
 *
 * @param a The a
 * @param b The b
 * @param c The c
 * @param meta The meta
 * @param bam The bam
 * @param e The e
 * @param x The x
 * @return o1 The first output
 * @return o2 The second output
 * @return o3 The third output
 */
process LEGACY {
    input:
    val a
    val(b)
    path c, stageAs: 'c.txt'
    tuple val(meta), path(bam)
    each e
    each path(x)
    path '*.txt'
    env 'FOO'
    stdin

    output:
    path 'a.txt', emit: o1
    tuple val(meta), path('*.bam'), emit: o2
    val b, emit: o3
    stdout
    path 'z.txt'

    script:
    """
    echo
    """
}
