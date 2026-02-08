import { marked } from 'marked';
import katex from 'katex';

/**
 * Formats float32 audio data to 16-bit PCM.
 */
export function floatTo16BitPCM(input) {
    const output = new Int16Array(input.length);
    for (let i = 0; i < input.length; i++) {
        const s = Math.max(-1, Math.min(1, input[i]));
        output[i] = s < 0 ? s * 0x8000 : s * 0x7FFF;
    }
    return output.buffer;
}

/**
 * Downsamples audio buffer to target sample rate.
 */
export function downsampleBuffer(buffer, sampleRate, outSampleRate) {
    if (sampleRate === outSampleRate) return buffer;
    const sampleRateRatio = sampleRate / outSampleRate;
    const result = new Float32Array(Math.round(buffer.length / sampleRateRatio));
    let offsetResult = 0, offsetBuffer = 0;
    while (offsetResult < result.length) {
        const nextOffsetBuffer = Math.round((offsetResult + 1) * sampleRateRatio);
        let accum = 0, count = 0;
        for (let i = offsetBuffer; i < nextOffsetBuffer && i < buffer.length; i++) {
            accum += buffer[i];
            count++;
        }
        result[offsetResult] = accum / count;
        offsetResult++;
        offsetBuffer = nextOffsetBuffer;
    }
    return result;
}

/**
 * Robustly renders markdown with embedded math.
 */
export function renderMarkdownWithMath(text) {
    if (!text) return "";
    // No need to check window.marked now that it's imported

    const mathBlocks = [];
    let processed = text;

    // 1. Extract block math $$...$$
    processed = processed.replace(/\$\$([\s\S]+?)\$\$/g, (match, math) => {
        const id = `MATHBLOCKZ${mathBlocks.length}Z`;
        mathBlocks.push({ id, math, display: true });
        return id;
    });

    // 2. Extract inline math $...$
    processed = processed.replace(/\$([^$]+?)\$/g, (match, math) => {
        const id = `MATHINLINEZ${mathBlocks.length}Z`;
        mathBlocks.push({ id, math, display: false });
        return id;
    });

    // 3. Render Markdown
    let html = marked.parse(processed);

    // 4. Re-inject Math
    mathBlocks.forEach(({ id, math, display }) => {
        try {
            const katexHtml = katex.renderToString(math, {
                displayMode: display,
                throwOnError: false
            });
            html = html.split(id).join(katexHtml);
        } catch (e) {
            console.error("KaTeX error:", e);
            html = html.split(id).join(math);
        }
    });

    return html;
}
