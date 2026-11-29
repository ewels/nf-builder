nextflow.enable.types = true

process COUNT {
    input:
    greeting: Path?

    exec:
    println('count')
}
