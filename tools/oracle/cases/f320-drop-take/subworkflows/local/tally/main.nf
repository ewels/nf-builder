nextflow.enable.types = true

workflow TALLY {
    take:
    greeting_file: Channel<Path>

    main:
    channel.of('tally').view()
}
