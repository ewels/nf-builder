nextflow.enable.types = true

process hello {
    input:
    name: String

    output:
    text: String = name

    exec:
    println name
}

/**
 * Greets someone.
 */
workflow {
    main:
    hello('a')
}
