nextflow.enable.types = true

include { SAY_HELLO } from './modules/local/say_hello/main.nf'

params {
    greeting: String = 'Hello, world!'
}

/**
 * Writes the greeting to a text file and publishes it.
 */
workflow {

    main:
    greetings = channel.of(params.greeting)
    upper = greetings.map { g -> g.toUpperCase() }
    greeting_file = SAY_HELLO(upper)
    selected = upper ?: greetings
    selected.view()

    publish:
    greeting_file = greeting_file
}

output {
    greeting_file: Channel<Path> {
        path 'greetings'
    }
}
