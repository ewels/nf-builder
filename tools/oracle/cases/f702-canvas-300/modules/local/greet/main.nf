// F-702 (QA-05): a typed process with two inputs and one output, called by every node of the 300-node bench project.
nextflow.enable.types = true

process GREET {
    input:
    name: String
    greeting: String

    output:
    line: String = stdout()

    script:
    """
    echo '${greeting} ${name}'
    """

    stub:
    """
    echo '${greeting} ${name}'
    """
}
