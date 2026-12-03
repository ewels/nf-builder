// F-322 (LA-14): a typed entry workflow calls a legacy process with a sole emit output and reads the call itself, as typed
// code reads a sole output (nextflow lint types a legacy sole output as a record and reports an error; it runs).
nextflow.enable.types = true

include { LEGACY_SOLE } from './modules/local/legacy_sole/main.nf'

workflow {
    ch_reads = channel.fromPath("${projectDir}/data/*.txt")
    legacy_out = LEGACY_SOLE(ch_reads)
    legacy_out.view { v -> "versions: ${v}" }
}
