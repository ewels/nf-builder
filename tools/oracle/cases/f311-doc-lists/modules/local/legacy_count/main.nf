/**
 * Counts numbers.
 *
 * Inputs:
 *   - numbers: the numbers to count
 *   - - meta: the sample id
 *     - label: the sample label
 * Outputs:
 *   - count: the count file
 */
process LEGACY_COUNT {
    input:
    val numbers
    tuple val(meta), val(label)

    output:
    path 'count.txt', emit: count

    script:
    """
    echo ${numbers} ${meta} ${label} > count.txt
    """
}
