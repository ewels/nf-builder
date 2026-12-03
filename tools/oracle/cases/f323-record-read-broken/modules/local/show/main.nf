nextflow.enable.types = true

include { Sample } from '../../../lib/samples.nf'

process SHOW {
    input:
    s: Sample

    script:
    """
    echo ${s.id}
    """
}
