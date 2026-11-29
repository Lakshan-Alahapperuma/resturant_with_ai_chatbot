'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowUpRight, ExternalLink } from 'lucide-react';

function toLocalHref(rawUrl: string): { isLocal: boolean; href: string } {
  if (rawUrl.startsWith('/')) {
    return { isLocal: true, href: rawUrl };
  }
  try {
    const parsed = new URL(rawUrl);
    if (
      parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1'
    ) {
      return { isLocal: true, href: `${parsed.pathname}${parsed.search}${parsed.hash}` };
    }
  } catch {
    // fallback to external
  }
  return { isLocal: false, href: rawUrl };
}

function renderInlineTokens(text: string): React.ReactNode[] {
  const tokenRegex = /(\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\)|https?:\/\/[^\s)]+)/g;
  const parts: React.ReactNode[] = [];
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIdx) {
      parts.push(text.slice(lastIdx, match.index));
    }

    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <strong key={match.index} className="font-semibold text-stone-900">
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith('[')) {
      const linkMatch = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      if (linkMatch) {
        const [, label, url] = linkMatch;
        const target = toLocalHref(url);
        if (target.isLocal) {
          parts.push(
            <Link
              key={match.index}
              href={target.href}
              className="mt-1.5 inline-flex items-center gap-1.5 rounded-xl bg-brand-primary px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-brand-dark transition"
            >
              {label}
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>,
          );
        } else {
          parts.push(
            <a
              key={match.index}
              href={target.href}
              target="_blank"
              rel="noreferrer"
              className="mt-1.5 inline-flex items-center gap-1.5 rounded-xl bg-brand-primary px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-brand-dark transition"
            >
              {label}
              <ExternalLink className="h-3.5 w-3.5" />
            </a>,
          );
        }
      }
    } else if (token.startsWith('http://') || token.startsWith('https://')) {
      const target = toLocalHref(token);
      parts.push(
        target.isLocal ? (
          <Link
            key={match.index}
            href={target.href}
            className="mt-1.5 inline-flex items-center gap-1.5 rounded-xl bg-brand-primary px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-brand-dark transition"
          >
            Open Order / Payment Page
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        ) : (
          <a
            key={match.index}
            href={target.href}
            target="_blank"
            rel="noreferrer"
            className="text-brand-primary underline font-medium"
          >
            Open Link
          </a>
        ),
      );
    }

    lastIdx = tokenRegex.lastIndex;
  }

  if (lastIdx < text.length) {
    parts.push(text.slice(lastIdx));
  }
  return parts;
}

export function ChatMessageContent({ content }: { content: string }) {
  const lines = content.split('\n');
  const blocks: React.ReactNode[] = [];
  let listItems: string[] = [];

  function flushList(keyPrefix: number) {
    if (listItems.length === 0) return;
    blocks.push(
      <ul
        key={`list-${keyPrefix}`}
        className="my-1.5 space-y-1.5 rounded-xl bg-stone-50 border border-stone-200/70 px-3 py-2.5"
      >
        {listItems.map((item, idx) => (
          <li key={idx} className="flex items-start gap-2 text-[12.5px] leading-snug text-stone-700">
            <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-brand-primary shrink-0" />
            <span>{renderInlineTokens(item)}</span>
          </li>
        ))}
      </ul>,
    );
    listItems = [];
  }

  lines.forEach((rawLine, idx) => {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      flushList(idx);
      return;
    }

    if (trimmed.startsWith('### ') || trimmed.startsWith('## ') || trimmed.startsWith('# ')) {
      flushList(idx);
      const headingText = trimmed.replace(/^#{1,3}\s+/, '');
      blocks.push(
        <p
          key={`h-${idx}`}
          className="pt-1.5 text-[11px] font-bold uppercase tracking-wider text-stone-500"
        >
          {renderInlineTokens(headingText)}
        </p>,
      );
      return;
    }

    if (trimmed.startsWith('* ') || trimmed.startsWith('- ') || trimmed.startsWith('• ')) {
      listItems.push(trimmed.slice(2).trim());
      return;
    }

    flushList(idx);
    const cleaned = trimmed.replace(/^👉\s*/, '');
    blocks.push(
      <p key={`p-${idx}`} className="text-[13px] leading-relaxed text-stone-800">
        {renderInlineTokens(cleaned)}
      </p>,
    );
  });

  flushList(lines.length);
  return <div className="space-y-1.5">{blocks}</div>;
}
