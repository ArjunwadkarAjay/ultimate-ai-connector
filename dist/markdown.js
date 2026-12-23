import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Fragment } from 'react';
/**
 * A small, safe Markdown renderer for chat replies: paragraphs, headings, lists, quotes, code blocks,
 * tables' rows as plain lines, inline code, bold, italics and links. It builds React elements (no
 * HTML strings), so model output can never inject markup; links open only http(s) and mailto.
 */
export function Markdown({ text, codeLabel }) {
    return _jsx(_Fragment, { children: blocks(text).map((block, index) => renderBlock(block, index, codeLabel)) });
}
function blocks(source) {
    const lines = source.replace(/\r\n?/g, '\n').split('\n');
    const out = [];
    let i = 0;
    while (i < lines.length) {
        const line = lines[i];
        const fence = /^\s*(```|~~~)\s*([\w+#.-]*)/.exec(line);
        if (fence) {
            const code = [];
            i++;
            // An unclosed fence (a reply still streaming in) runs to the end.
            while (i < lines.length && !lines[i].trimStart().startsWith(fence[1]))
                code.push(lines[i++]);
            i++;
            out.push({ kind: 'code', language: fence[2], code: code.join('\n') });
            continue;
        }
        if (!line.trim()) {
            i++;
            continue;
        }
        const heading = /^(#{1,6})\s+(.*)$/.exec(line);
        if (heading) {
            out.push({ kind: 'h', level: heading[1].length, text: heading[2] });
            i++;
            continue;
        }
        if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
            out.push({ kind: 'hr' });
            i++;
            continue;
        }
        if (/^\s*>/.test(line)) {
            const quote = [];
            while (i < lines.length && /^\s*>/.test(lines[i]))
                quote.push(lines[i++].replace(/^\s*>\s?/, ''));
            out.push({ kind: 'quote', text: quote.join('\n') });
            continue;
        }
        const bullet = /^\s*[-*+]\s+/;
        const numbered = /^\s*(\d+)[.)]\s+/;
        if (bullet.test(line) || numbered.test(line)) {
            const ordered = numbered.test(line);
            const pattern = ordered ? numbered : bullet;
            const start = ordered ? Number(numbered.exec(line)[1]) : undefined;
            const items = [];
            while (i < lines.length && (pattern.test(lines[i]) || (items.length && /^\s{2,}\S/.test(lines[i])))) {
                if (pattern.test(lines[i]))
                    items.push(lines[i].replace(pattern, ''));
                else
                    items[items.length - 1] += `\n${lines[i].trim()}`;
                i++;
            }
            out.push({ kind: ordered ? 'ol' : 'ul', items, start });
            continue;
        }
        const para = [];
        while (i < lines.length && lines[i].trim() && !/^(#{1,6}\s|\s*```|\s*~~~|\s*>|\s*[-*+]\s+|\s*\d+[.)]\s+)/.test(lines[i]))
            para.push(lines[i++]);
        out.push({ kind: 'p', text: para.join('\n') });
    }
    return out;
}
function renderBlock(block, key, codeLabel) {
    switch (block.kind) {
        case 'p': return _jsx("p", { children: inline(block.text) }, key);
        case 'h': {
            const Tag = `h${Math.min(block.level + 2, 6)}`;
            return _jsx(Tag, { className: "uac-md__heading", children: inline(block.text) }, key);
        }
        case 'ul': return _jsx("ul", { children: block.items.map((item, i) => _jsx("li", { children: inline(item) }, i)) }, key);
        case 'ol': return _jsx("ol", { start: block.start, children: block.items.map((item, i) => _jsx("li", { children: inline(item) }, i)) }, key);
        case 'quote': return _jsx("blockquote", { children: inline(block.text) }, key);
        case 'hr': return _jsx("hr", {}, key);
        case 'code': return (_jsxs("div", { className: "uac-md__code", children: [block.language || codeLabel ? _jsxs("div", { className: "uac-md__code-bar", children: [_jsx("span", { children: block.language }), codeLabel?.(block.code)] }) : null, _jsx("pre", { children: _jsx("code", { children: block.code }) })] }, key));
    }
}
const TOKEN = /(`[^`\n]+`)|(\*\*[^*\n]+\*\*|__[^_\n]+__)|(\*[^*\n]+\*|_[^_\n]+_)|(\[[^\]\n]+\]\([^)\s]+\))|(https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"])/g;
function inline(text) {
    const parts = [];
    let last = 0;
    let key = 0;
    const pushText = (value) => {
        // Keep single line breaks inside a paragraph.
        value.split('\n').forEach((line, i) => {
            if (i)
                parts.push(_jsx("br", {}, `br${key++}`));
            if (line)
                parts.push(line);
        });
    };
    for (const match of text.matchAll(TOKEN)) {
        const at = match.index ?? 0;
        if (at > last)
            pushText(text.slice(last, at));
        const [token, code, bold, italic, link, url] = match;
        if (code)
            parts.push(_jsx("code", { children: code.slice(1, -1) }, key++));
        else if (bold)
            parts.push(_jsx("strong", { children: inline(bold.slice(2, -2)) }, key++));
        else if (italic)
            parts.push(_jsx("em", { children: inline(italic.slice(1, -1)) }, key++));
        else if (link) {
            const m = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(link);
            parts.push(safeUrl(m[2]) ? _jsx("a", { href: m[2], target: "_blank", rel: "noopener noreferrer", children: inline(m[1]) }, key++) : _jsx(Fragment, { children: m[1] }, key++));
        }
        else if (url)
            parts.push(_jsx("a", { href: url, target: "_blank", rel: "noopener noreferrer", children: url }, key++));
        else
            pushText(token);
        last = at + token.length;
    }
    if (last < text.length)
        pushText(text.slice(last));
    return parts;
}
function safeUrl(url) {
    return /^(https?:|mailto:)/i.test(url);
}
//# sourceMappingURL=markdown.js.map