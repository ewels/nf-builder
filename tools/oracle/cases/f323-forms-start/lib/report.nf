nextflow.enable.types = true

include { greet ; shout as loud ; Sample ; Kind } from './samples.nf'

def report(id: String) -> String {
    def sample = record(id: id, kind: Kind.PAIRED)
    greet(sample.id) + loud('!')
}
