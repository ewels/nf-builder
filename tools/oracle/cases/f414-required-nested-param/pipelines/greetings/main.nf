nextflow.enable.types = true

params {
    names: String
}

workflow {
    main:
    channel.fromList(params.names.tokenize(',')).view()
}
