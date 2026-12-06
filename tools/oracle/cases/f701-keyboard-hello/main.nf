nextflow.enable.types = true

include { SAY_HELLO } from './modules/local/say_hello/main.nf'

/**
 * The pipeline's parameters. Add one here for each setting a user can change.
 */
params {
    greeting: String = 'Hello, world!'
}

/**
 * The pipeline's entry workflow. Add processes and channels to the canvas to build it.
 */
workflow {

    main:
    of_ch = channel.of(params.greeting)
    say_hello = SAY_HELLO(of_ch)

    publish:
    greeting_file = say_hello
}

output {
    greeting_file: Channel<Path> {
        path 'greetings'
    }
}
