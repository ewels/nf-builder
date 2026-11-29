nextflow.enable.types = true

workflow TALLY {
    take:
    items: Channel<Path>

    main:
    channel.of('tally').view()
}
