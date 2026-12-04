include { COUNT_READS } from './subworkflows/local/count_reads/main.nf'

workflow {
    COUNT_READS(channel.fromPath("${projectDir}/data/*.txt"), channel.of('a'))
}
