import { useState } from 'react';
import { useToast } from '../../context/ToastContext.jsx';

async function copyTextToClipboard(text) {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  document.execCommand('copy');
  textarea.remove();
}

function renderInlineFormatting(text, keyPrefix) {
  const parts = String(text).split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    const key = `${keyPrefix}-${idx}`;
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return <strong key={key}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return <em key={key}>{part.slice(1, -1)}</em>;
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code key={key} className="jt-copilot-inline-code">
          {part.slice(1, -1)}
        </code>
      );
    }
    return part;
  });
}

function isLikelyEmailDraft(text) {
  const trimmed = String(text || '').trim();
  return /^(?:\*\*|__)?(subject|to|hi|hello|dear)\b/im.test(trimmed) && trimmed.includes('\n');
}

function EmailDraftBlock({ content }) {
  const toast = useToast();
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await copyTextToClipboard(content);
      setCopied(true);
      toast.success('Email draft copied to clipboard', 'Review and send manually from your email client.');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('Unable to copy automatically', 'Select the draft text and copy manually.');
    }
  };

  return (
    <div className="jt-copilot-draft-card">
      <div className="jt-copilot-draft-header">
        <span className="jt-copilot-draft-label">
          Email Draft · Copy &amp; send manually (never sent automatically)
        </span>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={handleCopy}
          aria-label="Copy email draft"
        >
          {copied ? 'Copied' : 'Copy Draft'}
        </button>
      </div>
      <pre className="jt-copilot-draft-body">{content}</pre>
    </div>
  );
}

/**
 * Splits fenced ```...``` blocks and detects standalone Subject:-prefixed draft blocks
 * so generated email drafts receive dedicated copyable cards.
 */
function splitResponseSegments(rawText) {
  const segments = [];
  const text = String(rawText || '').replace(/\r\n/g, '\n');
  const fenceRegex = /```(?:[a-zA-Z0-9_-]+)?\n([\s\S]*?)```/g;
  let lastIndex = 0;
  let match;

  while ((match = fenceRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ type: 'markdown', content: text.slice(lastIndex, match.index) });
    }
    const blockText = match[1].trim();
    if (blockText) {
      segments.push({
        type: isLikelyEmailDraft(blockText) ? 'draft' : 'code',
        content: blockText,
      });
    }
    lastIndex = fenceRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    const tail = text.slice(lastIndex);
    // Detect an unfenced email draft block starting with "Subject:" or "**Subject:**"
    const subjectMatch = tail.match(/(?:^|\n)((?:\*\*|__)?Subject:(?:\*\*|__)?[\s\S]+)$/i);
    if (subjectMatch && subjectMatch.index !== undefined && !segments.some((s) => s.type === 'draft')) {
      const prefix = tail.slice(0, subjectMatch.index).trim();
      const draftBody = subjectMatch[1].trim().replace(/^\*\*(Subject:)\*\*/i, '$1');
      if (prefix) {
        segments.push({ type: 'markdown', content: prefix });
      }
      segments.push({ type: 'draft', content: draftBody });
    } else {
      segments.push({ type: 'markdown', content: tail });
    }
  }

  return segments;
}

function MarkdownSegment({ content, segmentIndex }) {
  const lines = String(content || '').split('\n');
  const elements = [];
  let listType = null;
  let listItems = [];

  const flushList = (keySuffix) => {
    if (!listType || listItems.length === 0) return;
    if (listType === 'ul') {
      elements.push(
        <ul key={`ul-${segmentIndex}-${keySuffix}`} className="jt-copilot-list">
          {listItems.map((item, idx) => (
            <li key={idx}>{renderInlineFormatting(item, `ul-${segmentIndex}-${keySuffix}-${idx}`)}</li>
          ))}
        </ul>
      );
    } else {
      elements.push(
        <ol key={`ol-${segmentIndex}-${keySuffix}`} className="jt-copilot-list jt-copilot-list--ordered">
          {listItems.map((item, idx) => (
            <li key={idx}>{renderInlineFormatting(item, `ol-${segmentIndex}-${keySuffix}-${idx}`)}</li>
          ))}
        </ol>
      );
    }
    listType = null;
    listItems = [];
  };

  lines.forEach((rawLine, lineIdx) => {
    const line = rawLine.trim();
    if (!line) {
      flushList(lineIdx);
      return;
    }

    if (/^-{3,}$/.test(line)) {
      flushList(lineIdx);
      elements.push(<hr key={`hr-${segmentIndex}-${lineIdx}`} className="jt-copilot-divider" />);
      return;
    }

    const headingMatch = line.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      flushList(lineIdx);
      const level = headingMatch[1].length;
      const headingText = renderInlineFormatting(headingMatch[2], `h-${segmentIndex}-${lineIdx}`);
      if (level <= 2) {
        elements.push(
          <h3 key={`h-${segmentIndex}-${lineIdx}`} className="jt-copilot-heading">
            {headingText}
          </h3>
        );
      } else {
        elements.push(
          <h4 key={`h-${segmentIndex}-${lineIdx}`} className="jt-copilot-subheading">
            {headingText}
          </h4>
        );
      }
      return;
    }

    const bulletMatch = line.match(/^[-*•]\s+(.+)$/);
    if (bulletMatch) {
      if (listType !== 'ul') {
        flushList(lineIdx);
        listType = 'ul';
      }
      listItems.push(bulletMatch[1]);
      return;
    }

    const orderedMatch = line.match(/^\d+[.)]\s+(.+)$/);
    if (orderedMatch) {
      if (listType !== 'ol') {
        flushList(lineIdx);
        listType = 'ol';
      }
      listItems.push(orderedMatch[1]);
      return;
    }

    flushList(lineIdx);
    elements.push(
      <p key={`p-${segmentIndex}-${lineIdx}`} className="jt-copilot-paragraph">
        {renderInlineFormatting(line, `p-${segmentIndex}-${lineIdx}`)}
      </p>
    );
  });

  flushList('end');
  return <>{elements}</>;
}

export function CopilotMessageContent({ content }) {
  const segments = splitResponseSegments(content);

  return (
    <div className="jt-copilot-rich-text">
      {segments.map((segment, index) => {
        if (segment.type === 'draft') {
          return <EmailDraftBlock key={index} content={segment.content} />;
        }
        if (segment.type === 'code') {
          return (
            <pre key={index} className="jt-copilot-code-block">
              <code>{segment.content}</code>
            </pre>
          );
        }
        return <MarkdownSegment key={index} content={segment.content} segmentIndex={index} />;
      })}
    </div>
  );
}
