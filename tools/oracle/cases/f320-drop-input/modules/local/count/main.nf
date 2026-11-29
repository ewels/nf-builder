nextflow.enable.types = true

/**
 * Writes a count to a text file.
 */
process COUNT {
    input:
    greeting_file: Path

    output:
    file('count.txt')

    script:
    """
    echo 1 > count.txt
    """
}
