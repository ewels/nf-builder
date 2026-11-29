nextflow.enable.types = true

/**
 * Writes a greeting to a file.
 *
 * @param who Who to greet
 * @return text The greeting file
 */
process GREET {
    input:
    who: String

    output:
    text: Path = file('greeting.txt')

    script:
    """
    echo 'Hello ${who}' > greeting.txt
    """

    stub:
    """
    touch greeting.txt
    """
}
