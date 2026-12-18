import { Fragment, memo, type ReactNode } from 'react';
import { cn } from '@/shared/lib/cn';
import { matchChartPrices } from './matchChartPrices';

type PriceRenderer = (price: number, text: string) => ReactNode;

/**
 * 解析行内 Markdown：**加粗**、*斜体*、`行内代码`
 * 纯 React 元素渲染，绝不使用 dangerouslySetInnerHTML，安全防 XSS，并兼容流式未闭合片段。
 */
function parseInline(text: string, prices?: readonly number[], renderPrice?: PriceRenderer, symbol?: string): ReactNode[] {
  const amounts = prices?.length && renderPrice ? matchChartPrices(text, prices, symbol) : [];
  function renderText(start: number, end: number): ReactNode {
    if (!renderPrice || !amounts.length) return text.slice(start, end);
    const parts: ReactNode[] = [];
    for (const amount of amounts) {
      if (amount.start < start || amount.start + amount.text.length > end) continue;
      parts.push(text.slice(start, amount.start));
      parts.push(<Fragment key={amount.start}>{renderPrice(amount.price, amount.text)}</Fragment>);
      start = amount.start + amount.text.length;
    }
    parts.push(text.slice(start, end));
    return parts;
  }

  const nodes: ReactNode[] = [];
  const regex = /(\*\*[^*\n]+?\*\*|`[^`\n]+?`|\*[^*\n]+?\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(renderText(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={key++} className="font-semibold text-foreground">
          {renderText(match.index + 2, regex.lastIndex - 2)}
        </strong>,
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={key++}
          className="font-tabular rounded bg-secondary/90 px-1 py-[1px] font-mono text-[11px] text-ai"
        >
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(
        <em key={key++} className="italic text-foreground/90">
          {token.slice(1, -1)}
        </em>,
      );
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(renderText(lastIndex, text.length));
  }
  return nodes;
}

function isTableSeparator(line: string) {
  return /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?$/.test(line.trim());
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((cell) => cell.trim());
}

export const AssistantMarkdown = memo(function AssistantMarkdown({
  content,
  streaming = false,
  prices,
  renderPrice,
  symbol,
}: {
  content: string;
  streaming?: boolean;
  prices?: readonly number[];
  renderPrice?: PriceRenderer;
  symbol?: string;
}) {
  const renderInline = (text: string) => parseInline(text, streaming ? undefined : prices, renderPrice, symbol);
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let i = 0;
  let blockKey = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // 代码块 ```
    if (trimmed.startsWith('```')) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      blocks.push(
        <pre
          key={blockKey++}
          className="overflow-x-auto rounded-lg border border-border/70 bg-background/85 px-2.5 py-2 font-mono text-[11px] leading-relaxed text-foreground/90"
        >
          <code>{codeLines.join('\n')}</code>
        </pre>,
      );
      continue;
    }

    // 水平分隔线
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push(<hr key={blockKey++} className="my-1.5 border-border/70" />);
      i++;
      continue;
    }

    // 标题 # / ## / ### / ####
    const headingMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      const level = headingMatch[1].length;
      blocks.push(
        <div
          key={blockKey++}
          className={cn(
            'font-semibold tracking-tight text-foreground',
            level === 1 && 'mt-1 text-[13.5px]',
            level === 2 && 'mt-1 text-[12.5px] text-ai',
            level >= 3 && 'mt-0.5 text-[12px]',
          )}
        >
          {renderInline(headingMatch[2])}
        </div>,
      );
      i++;
      continue;
    }

    // 表格
    if (trimmed.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = splitTableRow(trimmed);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes('|')) {
        rows.push(splitTableRow(lines[i]));
        i++;
      }
      blocks.push(
        <div key={blockKey++} className="overflow-x-auto rounded-lg border border-border/70 bg-background/60">
          <table className="w-full border-collapse text-left font-tabular text-[11px]">
            <thead>
              <tr className="border-b border-border/70 bg-muted/60 text-muted-foreground">
                {headers.map((h, idx) => (
                  <th key={idx} className="whitespace-nowrap px-2 py-1 font-medium">
                    {renderInline(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rIdx) => (
                <tr key={rIdx} className="border-b border-border/40 last:border-b-0">
                  {headers.map((_, cIdx) => (
                    <td key={cIdx} className="whitespace-nowrap px-2 py-1 text-foreground/90">
                      {renderInline(row[cIdx] ?? '')}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    // 引用块 >
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      blocks.push(
        <blockquote
          key={blockKey++}
          className="border-l-2 border-ai/60 bg-ai/[0.06] py-1 pl-2.5 pr-2 text-[11.5px] leading-relaxed text-foreground/90 rounded-r-md"
        >
          {quoteLines.map((ql, idx) => (
            <div key={idx}>{renderInline(ql)}</div>
          ))}
        </blockquote>,
      );
      continue;
    }

    // 无序列表 - / * / •
    if (/^[-*•]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*•]\s+/, ''));
        i++;
      }
      blocks.push(
        <ul key={blockKey++} className="space-y-1 pl-3.5 list-disc marker:text-ai/70">
          {items.map((item, idx) => (
            <li key={idx} className="leading-relaxed text-foreground/95">
              {renderInline(item)}
            </li>
          ))}
        </ul>,
      );
      continue;
    }

    // 有序列表 1. 2.
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i++;
      }
      blocks.push(
        <ol key={blockKey++} className="space-y-1 pl-4 list-decimal marker:font-tabular marker:text-ai/80">
          {items.map((item, idx) => (
            <li key={idx} className="leading-relaxed text-foreground/95">
              {renderInline(item)}
            </li>
          ))}
        </ol>,
      );
      continue;
    }

    // 普通段落（合并连续非特殊行）
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].trim().startsWith('```') &&
      !lines[i].trim().startsWith('>') &&
      !/^#{1,4}\s+/.test(lines[i].trim()) &&
      !/^[-*•]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim()) &&
      !/^(-{3,}|\*{3,}|_{3,})$/.test(lines[i].trim()) &&
      !(lines[i].trim().includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
    ) {
      paraLines.push(lines[i]);
      i++;
    }
    blocks.push(
      <p key={blockKey++} className="leading-relaxed text-foreground/95">
        {paraLines.map((pl, idx) => (
          <Fragment key={idx}>
            {idx > 0 && <br />}
            {renderInline(pl)}
          </Fragment>
        ))}
      </p>,
    );
  }

  return (
    <div translate="no" className="space-y-2 break-words">
      {blocks}
      {streaming && (
        <span
          aria-hidden="true"
          className="inline-block h-3.5 w-1.5 animate-pulse rounded-sm bg-ai align-middle"
        />
      )}
    </div>
  );
});
