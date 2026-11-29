nextflow.enable.types = true

include { SAY_HELLO } from './modules/local/say_hello/main.nf'
include { shout } from './lib/greetings.nf'
include { NEW_EXEC_PROCESS } from './modules/local/new_exec_process/main.nf'
include { workflow as GREET } from './pipelines/greet/main.nf'

params {
    greeting: String = 'Hello, world!'
    new_param: String = ''
}

record NewRecord {
    id: String
}

enum NewEnum {
    VALUE,
}

def new_function() {
}

/**
 * Writes the greeting to a text file and publishes it.
 */
workflow {

    main:
    greetings = channel.of(params.greeting)
    greeting_file = SAY_HELLO(greetings)
    channel.of()
    NEW_EXEC_PROCESS()
    GREET()

    publish:
    greeting_file = greeting_file
    new_output = null
}

output {
    greeting_file: Channel<Path> {
        path 'greetings'
    }
    new_output: Channel<Path> {
        path 'new_output'
    }
}
