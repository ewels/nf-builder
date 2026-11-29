nextflow.enable.types = true

/**
 * The pipeline's parameters. Add one here for each setting a user can change.
 */
params {
}

/**
 * The pipeline's entry workflow. Add processes and channels to the canvas to build it.
 */
workflow {
    channel.fromPath('*.txt').map { v -> v }
    channel.fromPath('*.txt').flatMap { v -> [v] }
    channel.fromPath('*.txt').filter { v -> v != null }
    channel.fromPath('*.txt').unique()
    channel.fromPath('*.txt').until { v -> v == null }
    channel.fromPath('*.txt').combine(channel.empty())
    channel.of(record(id: 'a')).join(channel.empty(), by: 'id')
    channel.fromPath('*.txt').mix(channel.empty())
    channel.fromPath('*.txt').collect()
    channel.of(tuple('a', 1)).groupBy()
    channel.fromPath('*.txt').reduce { acc, _v -> acc }
    channel.fromPath('*.txt').view()
    channel.fromPath('*.txt').subscribe { v -> println(v) }
}
