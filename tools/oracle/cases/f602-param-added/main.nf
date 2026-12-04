nextflow.enable.types = true

include { SAY_HELLO } from './modules/local/say_hello/main.nf'

params {
    greeting: String = 'Hello, world!'
    suffix: String = ''
    times: Integer = 2
}

/**
 * Writes the greetings to text files and publishes them.
 */
workflow {

    main:
    greetings = channel.of(params.greeting, 'Bonjour')
    shouted = greetings.map { g -> g.toUpperCase() }
    greeting_file = SAY_HELLO(shouted)

    publish:
    greeting_file = greeting_file
}

output {
    greeting_file: Channel<Path> {
        path 'greetings'
    }
}
