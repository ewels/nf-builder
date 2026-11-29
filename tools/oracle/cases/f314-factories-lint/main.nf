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
    channel.of()
    channel.fromPath('*.txt')
    channel.fromList([])
    channel.value(null)
    channel.empty()
    channel.topic('new_topic')
    channel.interval('1s')
    channel.watchPath('*.txt', 'create')
    channel.fromLineage(label: 'new_label')
}
