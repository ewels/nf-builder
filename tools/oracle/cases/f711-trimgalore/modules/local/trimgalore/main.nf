nextflow.enable.types = true

/**
 * Adapter and quality trimming for paired-end reads.
 *
 * @param sample The sample name
 * @param reads Paired-end reads for one sample
 * @return report The trimming report
 * @return trimmed The trimmed reads
 * @return tool The tool that ran
 */
process TRIMGALORE {
    label 'process_high'
    container 'quay.io/biocontainers/trim-galore:0.6.10'
    tag sample

    input:
    sample: String
    reads: String

    output:
    report: Path = file('*_trimming_report.txt')
    trimmed: Set<Path> = files('*.fq.gz')
    tool: String = 'trim_galore'

    script:
    """
    trim_galore --paired --gzip ${reads}
    """

    stub:
    """
    touch ${sample}_trimming_report.txt ${sample}_1.fq.gz
    """
}
