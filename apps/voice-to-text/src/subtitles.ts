/** Pure helpers (unit-tested): subtitle formats. */

export interface Segment {
    text: string;
    timestamp: [number, number | null];
}

/** 75.5 → "00:01:15,500" (SRT) */
export function srtTime(seconds: number): string {
    const ms = Math.max(0, Math.round(seconds * 1000));
    const h = Math.floor(ms / 3_600_000);
    const m = Math.floor((ms % 3_600_000) / 60_000);
    const s = Math.floor((ms % 60_000) / 1000);
    const pad = (n: number, w = 2) => String(n).padStart(w, '0');
    return `${pad(h)}:${pad(m)}:${pad(s)},${pad(ms % 1000, 3)}`;
}

/** Build an .srt file. A segment without an end time ends where the next starts (or +2s). */
export function toSrt(segments: Segment[], durationSeconds?: number): string {
    return segments
        .filter(segment => segment.text.trim())
        .map((segment, index, all) => {
            const start = segment.timestamp[0];
            const end = segment.timestamp[1] ?? all[index + 1]?.timestamp[0] ?? Math.min(start + 2, durationSeconds ?? start + 2);
            return `${index + 1}\n${srtTime(start)} --> ${srtTime(Math.max(end, start))}\n${segment.text.trim()}\n`;
        })
        .join('\n');
}

/** Human-readable transcript with [mm:ss] markers. */
export function toTimestampedText(segments: Segment[]): string {
    return segments
        .filter(segment => segment.text.trim())
        .map(segment => {
            const t = Math.floor(segment.timestamp[0]);
            return `[${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}] ${segment.text.trim()}`;
        })
        .join('\n');
}
