nextflow.enable.types = true

include { TYPED_RECORD } from './modules/local/typed_record/main.nf'

workflow {
    TYPED_RECORD(record(meta: [id: 's1']), ['a', 'b'])
}
