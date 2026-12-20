nextflow.enable.types = true

include { COUNT } from './modules/local/count/main.nf'
include { TALLY } from './subworkflows/local/tally/main.nf'
include { params as DefaultsParams ; workflow as DEFAULTS } from './pipelines/defaults/main.nf'

/**
 * The pipeline's parameters. Add one here for each setting a user can change.
 */
params {
    defaults: DefaultsParams
}

/**
 * The pipeline's entry workflow. Add processes and channels to the canvas to build it.
 */
workflow {
    COUNT(null)
    TALLY(null)
    DEFAULTS(params.defaults)
}
