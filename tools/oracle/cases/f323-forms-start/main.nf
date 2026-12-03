nextflow.enable.types = true

include { report } from './lib/report.nf'

workflow {
    main:
    println report('S1')
}
