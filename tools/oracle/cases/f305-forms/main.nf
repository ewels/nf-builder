nextflow.enable.types = true

include { SAY_HELLO } from './modules/local/say_hello/main.nf'

params {
    salutation: String = 'Hello, world!'
    suffix: String = '!'
    times: Integer = 2
}

/**
 * Writes the greetings to text files and publishes them.
 */
workflow {

    main:
    greetings = channel.of(params.salutation, 'Salut', 'Hola')
    shouted = greetings.map { g -> g.toUpperCase() + params.suffix }
    greeting_file = SAY_HELLO(shouted)

    publish:
    salutation_file = greeting_file
}

output {
    salutation_file: Channel<Path> {
        path 'salutations'
    }
}
