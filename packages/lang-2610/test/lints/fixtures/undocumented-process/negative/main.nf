nextflow.enable.types = true

/**
 * Greets someone.
 *
 * @param name who to greet
 * @return text the greeting
 */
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
