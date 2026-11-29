nextflow.enable.types = true

include { SORT } from '../sort/main.nf'

workflow ALIGN {
    take:
    reads: Channel<String>

    main:
    sorted = SORT(reads)

    emit:
    bam: Channel<String> = sorted
}
