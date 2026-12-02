/**
 * Safe, zero-XSS Markdown-to-HTML renderer for personal notes (FR-LEARN-01, NFR-04).
 * Escapes all raw HTML entities BEFORE applying safe inline/block formatting.
 */

export function escapeHtml(raw: string): string {
  return raw.replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      default:
        return '&#39;';
    }
  });
}

function formatInline(escapedLine: string): string {
  let out = escapedLine;
  out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(
    /\[([^\]]+)\]\((https?:\/\/[^\s)<>"']+)\)/g,
    '<a href="$2" target="_blank" rel="noopener noreferrer">$1 ↗</a>'
  );
  return out;
}

export function renderSafeMarkdown(markdown: string): string {
  const normalized = markdown.replace(/\r\n/g, '\n');
  if (!normalized.trim()) {
    return '<p class="muted">尚無筆記內容。</p>';
  }

  const lines = normalized.split('\n');
  const htmlParts: string[] = [];
  let inCodeBlock = false;
  let codeLines: string[] = [];
  let inList = false;

  const closeList = () => {
    if (inList) {
      htmlParts.push('</ul>');
      inList = false;
    }
  };

  for (const rawLine of lines) {
    if (rawLine.trimStart().startsWith('```')) {
      closeList();
      if (!inCodeBlock) {
        inCodeBlock = true;
        codeLines = [];
      } else {
        htmlParts.push(`<pre class="md-code"><code>${codeLines.join('\n')}</code></pre>`);
        inCodeBlock = false;
      }
      continue;
    }

    if (inCodeBlock) {
      codeLines.push(escapeHtml(rawLine));
      continue;
    }

    const trimmed = rawLine.trim();
    if (!trimmed) {
      closeList();
      continue;
    }

    const escaped = escapeHtml(rawLine);

    if (/^###\s+/.test(escaped)) {
      closeList();
      htmlParts.push(`<h4>${formatInline(escaped.replace(/^###\s+/, ''))}</h4>`);
    } else if (/^##\s+/.test(escaped)) {
      closeList();
      htmlParts.push(`<h3>${formatInline(escaped.replace(/^##\s+/, ''))}</h3>`);
    } else if (/^#\s+/.test(escaped)) {
      closeList();
      htmlParts.push(`<h2>${formatInline(escaped.replace(/^#\s+/, ''))}</h2>`);
    } else if (/^\s*[-*]\s+/.test(escaped)) {
      if (!inList) {
        htmlParts.push('<ul>');
        inList = true;
      }
      htmlParts.push(`<li>${formatInline(escaped.replace(/^\s*[-*]\s+/, ''))}</li>`);
    } else {
      closeList();
      htmlParts.push(`<p>${formatInline(escaped)}</p>`);
    }
  }

  closeList();
  if (inCodeBlock) {
    htmlParts.push(`<pre class="md-code"><code>${codeLines.join('\n')}</code></pre>`);
  }

  return htmlParts.join('\n');
}
