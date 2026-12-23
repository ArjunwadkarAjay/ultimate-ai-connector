import { type ReactNode } from 'react';
/**
 * A small, safe Markdown renderer for chat replies: paragraphs, headings, lists, quotes, code blocks,
 * tables' rows as plain lines, inline code, bold, italics and links. It builds React elements (no
 * HTML strings), so model output can never inject markup; links open only http(s) and mailto.
 */
export declare function Markdown({ text, codeLabel }: {
    text: string;
    codeLabel?: (language: string) => ReactNode;
}): import("react").JSX.Element;
