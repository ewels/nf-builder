nextflow.enable.types = true

include { GREET_ALL } from './workflows/greet_all'

params {
    names: String = 'a,b'
    greeting: String = 'hello'
}

workflow NFCORE_GREETINGS {
    take:
    names: Channel<String>
    greeting: String

    main:
    out = GREET_ALL(names, greeting)

    emit:
    lines: Channel<String> = out
}

workflow {
    main:
    names = channel.fromList(params.names.tokenize(','))
    result = NFCORE_GREETINGS(names, params.greeting)

    publish:
    lines = result
}

output {
    lines: Channel<String> {
    }
}
