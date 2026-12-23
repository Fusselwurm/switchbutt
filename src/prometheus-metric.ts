export function formatMetric(
    name: string,
    labels: Record<string, string>,
    value: string | number,
    timestamp?: number,
): string {
    const formattedLabels = Object.entries(labels)
        .map(([key, label]) => `${key}="${escapeLabel(label)}"`)
        .join(',')
    return `${name}{${formattedLabels}} ${value}${timestamp === undefined ? '' : ` ${timestamp}`}\n`
}

function escapeLabel(value: string): string {
    return value.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/"/g, '\\"')
}
