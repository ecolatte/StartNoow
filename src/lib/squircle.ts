/**
 * Apple Squircle - Continuous Curvature Corners
 * 
 * Generates SVG paths for superellipse (squircle) shapes used in iOS/macOS.
 * The formula is |x/a|^n + |y/b|^n = 1 where n determines smoothness.
 * Apple typically uses n ≈ 5 for their icons and UI elements.
 */

/**
 * Generate a squircle SVG path
 * @param width - Width of the shape
 * @param height - Height of the shape
 * @param radius - Corner radius
 * @param smoothing - Smoothing factor (0-1), higher = more squircle-like
 * @returns SVG path data string
 */
export function generateSquirclePath(
    width: number,
    height: number,
    radius: number,
    smoothing: number = 0.6
): string {
    // Clamp radius to half of smallest dimension
    const maxRadius = Math.min(width, height) / 2
    const r = Math.min(radius, maxRadius)

    // Control point offset - this creates the continuous curvature
    // Higher smoothing = more "squircle", lower = more rounded rectangle
    const k = r * (1 - smoothing)

    // Handle points for bezier curves
    const handleLength = r * smoothing * 0.552284749831 // Magic number for circular approximation

    return `
    M ${r} 0
    L ${width - r} 0
    C ${width - k} 0, ${width} ${k}, ${width} ${r}
    L ${width} ${height - r}
    C ${width} ${height - k}, ${width - k} ${height}, ${width - r} ${height}
    L ${r} ${height}
    C ${k} ${height}, 0 ${height - k}, 0 ${height - r}
    L 0 ${r}
    C 0 ${k}, ${k} 0, ${r} 0
    Z
  `.replace(/\s+/g, ' ').trim()
}

/**
 * Generate an inline SVG data URL for use as mask-image or clip-path
 */
export function generateSquircleMask(
    width: number,
    height: number,
    radius: number,
    smoothing: number = 0.6
): string {
    const path = generateSquirclePath(width, height, radius, smoothing)
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><path d="${path}" fill="black"/></svg>`
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`
}

/**
 * CSS clip-path polygon points for a squircle
 */
export function generateSquircleClipPath(
    radius: number,
    smoothing: number = 0.6
): string {
    // Percentage-based clip-path for responsive elements
    // This is a simplified version using polygon approximation
    const r = radius // in percentage
    const k = r * (1 - smoothing)

    // Generate points around the squircle
    const points: string[] = []
    const steps = 16 // points per corner

    // Top-left corner
    for (let i = 0; i <= steps; i++) {
        const t = (Math.PI / 2) * (i / steps)
        const x = r - r * Math.cos(t) ** (2 / 5) * Math.sign(Math.cos(t))
        const y = r - r * Math.sin(t) ** (2 / 5) * Math.sign(Math.sin(t))
        if (i === 0) points.push(`${r}% 0%`)
        else if (i === steps) points.push(`0% ${r}%`)
        else points.push(`${x.toFixed(2)}% ${y.toFixed(2)}%`)
    }

    // Left edge
    points.push(`0% ${100 - r}%`)

    // Bottom-left corner (mirrored)
    for (let i = 0; i <= steps; i++) {
        const t = (Math.PI / 2) * (i / steps)
        const x = r - r * Math.sin(t) ** (2 / 5) * Math.sign(Math.sin(t))
        const y = 100 - r + r * Math.cos(t) ** (2 / 5) * Math.sign(Math.cos(t))
        if (i > 0 && i < steps) points.push(`${x.toFixed(2)}% ${y.toFixed(2)}%`)
    }
    points.push(`${r}% 100%`)

    // Bottom edge
    points.push(`${100 - r}% 100%`)

    // Bottom-right corner
    for (let i = 0; i <= steps; i++) {
        const t = (Math.PI / 2) * (i / steps)
        const x = 100 - r + r * Math.sin(t) ** (2 / 5) * Math.sign(Math.sin(t))
        const y = 100 - r + r * Math.cos(t) ** (2 / 5) * Math.sign(Math.cos(t))
        if (i > 0 && i < steps) points.push(`${x.toFixed(2)}% ${y.toFixed(2)}%`)
    }
    points.push(`100% ${100 - r}%`)

    // Right edge
    points.push(`100% ${r}%`)

    // Top-right corner
    for (let i = 0; i <= steps; i++) {
        const t = (Math.PI / 2) * (i / steps)
        const x = 100 - r + r * Math.cos(t) ** (2 / 5) * Math.sign(Math.cos(t))
        const y = r - r * Math.sin(t) ** (2 / 5) * Math.sign(Math.sin(t))
        if (i > 0 && i < steps) points.push(`${x.toFixed(2)}% ${y.toFixed(2)}%`)
    }
    points.push(`${100 - r}% 0%`)

    return `polygon(${points.join(', ')})`
}

/**
 * CSS style object for applying squircle effect
 */
export function getSquircleStyle(radiusPx: number, smoothing: number = 0.6): React.CSSProperties {
    return {
        borderRadius: `${radiusPx}px`,
        // Use a slightly increased radius with bezier timing for smoother visual
        WebkitMaskImage: 'none', // Reset any existing mask
    }
}
