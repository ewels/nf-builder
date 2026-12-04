nextflow.enable.types = true

include { SHOW } from './modules/local/show/main.nf'
include { Kind } from './lib/samples.nf'

workflow {
    SHOW(record(name: 'S1', kind: Kind.PAIRED, lanes: 1))
}
