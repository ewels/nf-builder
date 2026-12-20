nextflow.enable.types = true

process GREET {
    input:
    name: String
    greeting: String

    output:
    line: String = stdout()

    script:
    """
    echo '${greeting} ${name} cpus=${task.cpus} args=${task.ext.args ?: ''}'
    """

    stub:
    """
    echo '${greeting} ${name} cpus=${task.cpus} args=${task.ext.args ?: ''}'
    """
}
