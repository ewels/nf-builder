nextflow.enable.types = true

/**
 * The pipeline's parameters. Add one here for each setting a user can change.
 */
params {
}

/**
 * The pipeline's entry workflow. Add processes and channels to the canvas to build it.
 */
workflow {

    main:
    new_output = channel.empty()

    publish:
    new_output = new_output
}

output {
    new_output: Channel<Path> {
        path 'new_output'
    }
}
