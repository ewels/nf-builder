nextflow.enable.types = true

/**
 * Greets someone.
 *
 * @param name who to greet
 */
process hello {
    input:
    name: String
    title: String

    output:
    text: String = name + title

    exec:
    println name
}

/**
 * Runs the greeting.
 */
workflow greet {
    take:
    name: String

    main:
    hello(name, 'x')
}

/**
 * The entry point.
 */
workflow {
    main:
    greet('a')
}
