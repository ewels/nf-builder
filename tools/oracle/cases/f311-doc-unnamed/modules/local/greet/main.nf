nextflow.enable.types = true

/**
 * Writes a greeting to a file.
 *
 * @param name Who to greet
 * @return The greeting file
 */
process GREET {
    input:
    name: String

    output:
    file('greeting.txt')

    script:
    """
    echo 'Hello ${name}' > greeting.txt
    """

    stub:
    """
    touch greeting.txt
    """
}
