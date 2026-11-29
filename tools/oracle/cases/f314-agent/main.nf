nextflow.enable.types = true

include { NEW_AGENT } from './modules/local/new_agent/main.nf'

/**
 * The pipeline's parameters. Add one here for each setting a user can change.
 */
params {
}

/**
 * The pipeline's entry workflow. Add processes and channels to the canvas to build it.
 */
workflow {
    NEW_AGENT()
}
