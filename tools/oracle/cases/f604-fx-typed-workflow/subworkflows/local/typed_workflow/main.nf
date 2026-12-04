nextflow.enable.types = true

workflow W1 {
    take:
    reads: Channel<Path>
    n: Integer
    v: Value<String>

    main:
    out = reads.map { f -> f.name }

    emit:
    names: Channel<String> = out
    reads: Channel<Path> = reads
    total: Value<Integer> = channel.value(1)
}
