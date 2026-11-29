nextflow.enable.types = true

params {
    name: String = 'world'
}

workflow {
    main:
    channel.of(params.name).view()
}
