import { Fragment, type ReactNode } from 'react';

/**
 * A small, safe Markdown renderer for chat replies: paragraphs, headings, lists, quotes, code blocks,
 * tables' rows as plain lines, inline code, bold, italics and links. It builds React elements (no
 * HTML strings), so model output can never inject markup; links open only http(s) and mailto.
 */
export function Markdown({ text, codeLabel }: { text: string; codeLabel?: (language: string) => ReactNode }) {
    return <>{blocks(text).map((block, index) => renderBlock(block, index, codeLabel))}</>;
}

type Block =
    | { kind: 'p'; text: string }
    | { kind: 'h'; level: number; text: string }
    | { kind: 'ul' | 'ol'; items: string[]; start?: number }
    | { kind: 'quote'; text: string }
    | { kind: 'code'; language: string; code: string }
    | { kind: 'hr' };

function blocks(source: string): Block[] {
    const lines = source.replace(/\r\n?/g, '\n').split('\n');
    const out: Block[] = [];
    let i = 0;
    while (i < lines.length) {
        const line = lines[i];
        const fence = /^\s*(```|~~~)\s*([\w+#.-]*)/.exec(line);
        if (fence) {
            const code: string[] = [];
            i++;
            // An unclosed fence (a reply still streaming in) runs to the end.
            while (i < lines.length && !lines[i].trimStart().startsWith(fence[1])) code.push(lines[i++]);
            i++;
            out.push({ kind: 'code', language: fence[2], code: code.join('\n') });
            continue;
        }
        if (!line.trim()) { i++; continue; }
        const heading = /^(#{1,6})\s+(.*)$/.exec(line);
        if (heading) { out.push({ kind: 'h', level: heading[1].length, text: heading[2] }); i++; continue; }
        if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { out.push({ kind: 'hr' }); i++; continue; }
        if (/^\s*>/.test(line)) {
            const quote: string[] = [];
            while (i < lines.length && /^\s*>/.test(lines[i])) quote.push(lines[i++].replace(/^\s*>\s?/, ''));
            out.push({ kind: 'quote', text: quote.join('\n') });
            continue;
        }
        const bullet = /^\s*[-*+]\s+/;
        const numbered = /^\s*(\d+)[.)]\s+/;
        if (bullet.test(line) || numbered.test(line)) {
            const ordered = numbered.test(line);
            const pattern = ordered ? numbered : bullet;
            const start = ordered ? Number(numbered.exec(line)![1]) : undefined;
            const items: string[] = [];
            while (i < lines.length && (pattern.test(lines[i]) || (items.length && /^\s{2,}\S/.test(lines[i])))) {
                if (pattern.test(lines[i])) items.push(lines[i].replace(pattern, ''));
                else items[items.length - 1] += `\n${lines[i].trim()}`;
                i++;
            }
            out.push({ kind: ordered ? 'ol' : 'ul', items, start });
            continue;
        }
        const para: string[] = [];
        while (i < lines.length && lines[i].trim() && !/^(#{1,6}\s|\s*```|\s*~~~|\s*>|\s*[-*+]\s+|\s*\d+[.)]\s+)/.test(lines[i])) para.push(lines[i++]);
        out.push({ kind: 'p', text: para.join('\n') });
    }
    return out;
}

function renderBlock(block: Block, key: number, codeLabel?: (language: string) => ReactNode): ReactNode {
    switch (block.kind) {
        case 'p': return <p key={key}>{inline(block.text)}</p>;
        case 'h': {
            const Tag = `h${Math.min(block.level + 2, 6)}` as 'h3';
            return <Tag key={key} className="uac-md__heading">{inline(block.text)}</Tag>;
        }
        case 'ul': return <ul key={key}>{block.items.map((item, i) => <li key={i}>{inline(item)}</li>)}</ul>;
        case 'ol': return <ol key={key} start={block.start}>{block.items.map((item, i) => <li key={i}>{inline(item)}</li>)}</ol>;
        case 'quote': return <blockquote key={key}>{inline(block.text)}</blockquote>;
        case 'hr': return <hr key={key} />;
        case 'code': return (
            <div key={key} className="uac-md__code">
                {block.language || codeLabel ? <div className="uac-md__code-bar"><span>{block.language}</span>{codeLabel?.(block.code)}</div> : null}
                <pre><code>{block.code}</code></pre>
            </div>
        );
    }
}

const TOKEN = /(`[^`\n]+`)|(\*\*[^*\n]+\*\*|__[^_\n]+__)|(\*[^*\n]+\*|_[^_\n]+_)|(\[[^\]\n]+\]\([^)\s]+\))|(https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"])/g;

function inline(text: string): ReactNode {
    const parts: ReactNode[] = [];
    let last = 0;
    let key = 0;
    const pushText = (value: string) => {
        // Keep single line breaks inside a paragraph.
        value.split('\n').forEach((line, i) => {
            if (i) parts.push(<br key={`br${key++}`} />);
            if (line) parts.push(line);
        });
    };
    for (const match of text.matchAll(TOKEN)) {
        const at = match.index ?? 0;
        if (at > last) pushText(text.slice(last, at));
        const [token, code, bold, italic, link, url] = match;
        if (code) parts.push(<code key={key++}>{code.slice(1, -1)}</code>);
        else if (bold) parts.push(<strong key={key++}>{inline(bold.slice(2, -2))}</strong>);
        else if (italic) parts.push(<em key={key++}>{inline(italic.slice(1, -1))}</em>);
        else if (link) {
            const m = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(link)!;
            parts.push(safeUrl(m[2]) ? <a key={key++} href={m[2]} target="_blank" rel="noopener noreferrer">{inline(m[1])}</a> : <Fragment key={key++}>{m[1]}</Fragment>);
        } else if (url) parts.push(<a key={key++} href={url} target="_blank" rel="noopener noreferrer">{url}</a>);
        else pushText(token);
        last = at + token.length;
    }
    if (last < text.length) pushText(text.slice(last));
    return parts;
}

function safeUrl(url: string): boolean {
    return /^(https?:|mailto:)/i.test(url);
}
