nextflow.enable.types = true

include { SAY_HELLO } from './modules/local/say_hello/main.nf'
include { FASTQC } from 'nf-core/fastqc'
include { FASTQC as FASTQC_2 } from 'nf-core/fastqc'

params {
    greeting: String = 'Hello, world!'
}

/**
 * Writes the greeting to a text file and publishes it.
 */
workflow {

    main:
    greetings = channel.of(params.greeting)
    greeting_file = SAY_HELLO(greetings)
    FASTQC(greeting_file)
    FASTQC_2(greeting_file)

    publish:
    greeting_file = greeting_file
}

output {
    greeting_file: Channel<Path> {
        path 'greetings'
    }
}
