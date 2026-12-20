nextflow.enable.types = true

include { params as GreetingsParams ; workflow as GREETINGS } from './pipelines/greetings/main.nf'

/**
 * The pipeline's parameters. Add one here for each setting a user can change.
 */
params {
    greetings: GreetingsParams
    outdir: String = 'results'
}

/**
 * The pipeline's entry workflow. Add processes and channels to the canvas to build it.
 */
workflow {
    GREETINGS(params.greetings)
}
