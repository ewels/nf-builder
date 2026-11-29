// Malformed on purpose: process SHOUT and the entry workflow read names nothing defines.
process SHOUT {
    input:
    val greeting

    output:
    stdout

    script:
    """
    echo '${greeting} ${punctuation}'
    """
}

workflow {
    greetings = channel.of('hello', 'hi')
    SHOUT(greetings).view { line -> line + ending }
    println(missing)
}
