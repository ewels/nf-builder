include { sqlInsert } from 'plugin/nf-sqldb'

/**
 * The pipeline's entry workflow. Add processes and channels to the canvas to build it.
 */
workflow {
    channel.of(1).sqlInsert()
}
