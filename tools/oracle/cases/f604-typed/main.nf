nextflow.enable.types = true

include { TYPED_STATS } from './modules/local/typed_stats/main.nf'

workflow {
    TYPED_STATS(
        tuple([id: 's1'], file("${projectDir}/data/s1.txt")),
        [file("${projectDir}/data/s1.txt")],
        1,
        true,
        record(id: 's1', reads: file("${projectDir}/data/s1.txt")),
    )
}
