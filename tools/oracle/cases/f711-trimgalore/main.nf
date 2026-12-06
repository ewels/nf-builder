nextflow.enable.types = true

include { TRIMGALORE } from './modules/local/trimgalore/main.nf'

workflow {
    trimmed = TRIMGALORE('sample1', 'sample1_R1.fq.gz')
    trimmed.report.view()
    trimmed.trimmed.view()
}
