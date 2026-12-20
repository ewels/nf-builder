nextflow.enable.types = true

include { GREET } from '../../modules/local/greet'

workflow GREET_ALL {
    take:
    names: Channel<String>
    greeting: String

    main:
    lines = GREET(names, greeting)

    emit:
    lines
}
