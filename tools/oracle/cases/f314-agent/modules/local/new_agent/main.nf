nextflow.enable.types = true

agent NEW_AGENT {
    model 'openai/gpt-5-mini'

    output:
    stdout()

    prompt:
    """
    Say hello.
    """
}
