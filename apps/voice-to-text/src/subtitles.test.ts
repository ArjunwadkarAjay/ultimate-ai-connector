import { describe, expect, it } from 'vitest';
import { srtTime, toSrt, toTimestampedText } from './subtitles';

describe('subtitle helpers', () => {
    it('formats SRT timestamps', () => {
        expect(srtTime(0)).toBe('00:00:00,000');
        expect(srtTime(75.5)).toBe('00:01:15,500');
        expect(srtTime(3725.0049)).toBe('01:02:05,005');
        expect(srtTime(-1)).toBe('00:00:00,000');
    });

    it('builds SRT, filling missing end times from the next segment', () => {
        const srt = toSrt([
            { text: ' Hello there. ', timestamp: [0, 1.5] },
            { text: '   ', timestamp: [1.5, 2] },
            { text: 'How are you?', timestamp: [2, null] },
            { text: 'Fine.', timestamp: [4.25, null] },
        ], 5);
        expect(srt).toBe(
            '1\n00:00:00,000 --> 00:00:01,500\nHello there.\n\n' +
            '2\n00:00:02,000 --> 00:00:04,250\nHow are you?\n\n' +
            '3\n00:00:04,250 --> 00:00:05,000\nFine.\n',
        );
    });

    it('makes a readable timestamped transcript', () => {
        expect(toTimestampedText([{ text: 'Hi', timestamp: [0, 1] }, { text: 'Later', timestamp: [65.9, null] }])).toBe('[00:00] Hi\n[01:05] Later');
    });
});
