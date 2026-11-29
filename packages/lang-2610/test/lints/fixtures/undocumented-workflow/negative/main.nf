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
 * Runs the greeting.
 *
 * @param name who to greet
 */
workflow greet {
    take:
    name: String

    main:
    hello(name)
}

/**
 * The entry point.
 */
workflow {
    main:
    greet('a')
}
