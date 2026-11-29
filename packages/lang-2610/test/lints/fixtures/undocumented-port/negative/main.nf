nextflow.enable.types = true

/**
 * Greets someone.
 *
 * @param name who to greet
 * @param title how to address them
 * @return text the greeting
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
 *
 * @param name who to greet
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
