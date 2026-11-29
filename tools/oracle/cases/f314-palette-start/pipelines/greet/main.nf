nextflow.enable.types = true

workflow {
    main:
    channel.of('Hello').view()
}
