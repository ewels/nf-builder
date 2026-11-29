nextflow.enable.types = true

/**
 * Writes a greeting.
 */
process GREET {
    container 'quay.io/biocontainers/fastqc:0.12.1--hdfd78af_0'
    label 'small'
    tag 'it\'s greeting'

    input:
    name: String

    output:
    html: Path = file('*.html')

    topic:
    'greeting' >> 'words'

    script:
    """
    echo 'Hello ${name}' > greeting.html
    """

    stub:
    """
    touch greeting.html
    """
}
