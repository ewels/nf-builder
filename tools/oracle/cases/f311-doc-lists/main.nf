include { LEGACY_COUNT } from './modules/local/legacy_count/main.nf'

workflow {
    numbers = channel.of(1, 2)
    pairs = channel.of(['s1', 'first'])
    LEGACY_COUNT(numbers, pairs)
    numbers.view { v -> "n: ${v}" }
}
