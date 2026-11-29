nextflow.enable.types = true

include { SORT } from '../sort/main.nf'

workflow ALIGN {
    take:
    reads: Channel<String>

    main:
    sorted = SORT(reads).upper

    emit:
    bam: Channel<String> = sorted
}
