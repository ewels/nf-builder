nextflow.enable.types = true

include { params as GreetingsParams ; workflow as GREETINGS } from './pipelines/greetings/main.nf'

params {
    greetings: GreetingsParams
}

workflow {
    GREETINGS(params.greetings)
}
