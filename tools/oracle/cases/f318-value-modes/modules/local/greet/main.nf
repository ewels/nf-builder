nextflow.enable.types = true

/**
 * Writes a greeting.
 */
process GREET {
    container 'quay.io/biocontainers/fastqc:0.12.1--hdfd78af_0'
    publishDir 'results'
    tag 'it\'s greeting'

    input:
    name: String

    output:
    html: Path = file('*.html')

    topic:
    'greeting' >> 'words'

    script:
    """
    echo 'Hello ${name}' > greeting.txt
    """

    stub:
    """
    touch report.html
    """
}
