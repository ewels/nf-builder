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
    text: Path = file('greeting.txt')
    html: Path = file('report.html')
    archives: Set<Path> = files('*.{zip,tar}')
    label: String = 'done'

    topic:
    'greeting' >> 'words'

    script:
    """
    echo 'Hello ${name}' > greeting.txt
    """

    stub:
    """
    touch greeting.txt report.html a.zip
    """
}
