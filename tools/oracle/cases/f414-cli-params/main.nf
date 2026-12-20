nextflow.enable.types = true

include { params as GreetingsParams ; workflow as GREETINGS } from './pipelines/greetings/main.nf'

params {
    greetings: GreetingsParams
}

workflow {
    r = GREETINGS(params.greetings)
    r.view { s -> "caller got: ${s.trim()}" }
}
