nextflow.enable.types = true

process SAY_HELLO {
    input:
    greeting: String

    output:
    file('greeting.txt')

    script:
    """
    echo '${greeting}' > greeting.txt
    """
}
