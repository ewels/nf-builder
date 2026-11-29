nextflow.enable.types = true

params {
    input: String = 'a'
    outdir: String = 'results'
}

/**
 * The entry point.
 */
workflow {
    main:
    println params.input
}
