// F-306 (LA-21): a legacy entry workflow (no types flag) calls the legacy process LEGACY_COUNT and reads its named
// outputs through .out, as legacy code does. The start of the emit rename that follows the legacy readers.
// .out.<emit>: https://github.com/nextflow-io/nextflow/blob/v26.10.7/docs/reference/process/inputs-outputs.mdx
include { LEGACY_COUNT } from './modules/local/legacy_count/main.nf'

workflow {
    ch_reads = channel.fromPath("${projectDir}/data/*.txt")
        .map { reads -> tuple([id: reads.baseName], reads) }
    LEGACY_COUNT(ch_reads)
    LEGACY_COUNT.out.map { r -> r.txt }.view { v -> "txt: ${v}" }
    LEGACY_COUNT.out.map { r -> r.versions }.view { v -> "versions: ${v}" }
}
