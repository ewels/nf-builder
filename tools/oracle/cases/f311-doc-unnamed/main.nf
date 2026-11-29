nextflow.enable.types = true

include { GREET } from './modules/local/greet/main.nf'

workflow {
    greeting = GREET('world')
    greeting.view()
}
