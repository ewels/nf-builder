nextflow.enable.types = true

include { BAM_APPLYBQSR } from './modules/local/bam_applybqsr/main.nf'

/**
 * The pipeline's parameters. Add one here for each setting a user can change.
 */
params {
}

/**
 * The pipeline's entry workflow. Add processes and channels to the canvas to build it.
 */
workflow {
}
