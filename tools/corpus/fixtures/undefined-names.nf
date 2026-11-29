// Malformed on purpose: process SHOUT, the function and the entry workflow read names nothing defines.
def tag(sample) {
    return sample + suffix
}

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
    println(tag(missing))
}
