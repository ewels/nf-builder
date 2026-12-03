// F-322 (LA-14): a legacy entry workflow calls a legacy process with a sole emit output and reads it as
// LEGACY_SOLE.out.versions. The start of the migration whose sole output keeps its name.
include { LEGACY_SOLE } from './modules/local/legacy_sole/main.nf'

workflow {
    ch_reads = channel.fromPath("${projectDir}/data/*.txt")
    LEGACY_SOLE(ch_reads)
    LEGACY_SOLE.out.versions.view { v -> "versions: ${v}" }
}
