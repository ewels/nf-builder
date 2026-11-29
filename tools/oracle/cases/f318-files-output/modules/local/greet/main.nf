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
    archives: Set<Path> = files('*.{html,zip}')

    topic:
    'greeting' >> 'words'

    script:
    """
    echo 'Hello ${name}' > greeting.html
    touch greeting.zip
    """

    stub:
    """
    touch greeting.html greeting.zip
    """
}
