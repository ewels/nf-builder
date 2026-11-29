nextflow.enable.types = true

workflow TALLY {
    main:
    channel.of('tally').view()
}
