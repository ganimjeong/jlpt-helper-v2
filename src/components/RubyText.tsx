import React from 'react';

interface Props {
  /** Supports {漢字|かんじ} for ruby and **text** for crimson grammar highlight */
  text: string;
  showFurigana: boolean;
  className?: string;
}

function renderRubyChunk(chunk: string, showFurigana: boolean, keyPrefix: string) {
  const parts = chunk.split(/(\{[^|}]+\|[^}]+\})/g);
  return parts.map((part, idx) => {
    const match = part.match(/^\{([^|]+)\|([^}]+)\}$/);
    if (match) {
      const [, base, reading] = match;
      return (
        <ruby key={`${keyPrefix}-${idx}`}>
          {base}
          {showFurigana && <rt>{reading}</rt>}
        </ruby>
      );
    }
    return <React.Fragment key={`${keyPrefix}-${idx}`}>{part}</React.Fragment>;
  });
}

export const RubyText: React.FC<Props> = ({ text, showFurigana, className = '' }) => {
  const segments = text.split(/(\*\*[^*]+\*\*)/g);

  return (
    <span className={`font-jp ${showFurigana ? 'leading-[2.1]' : 'leading-relaxed'} ${className}`}>
      {segments.map((seg, idx) => {
        if (seg.startsWith('**') && seg.endsWith('**')) {
          const inner = seg.slice(2, -2);
          return (
            <span
              key={idx}
              className="font-bold text-[var(--accent-crimson)] underline decoration-[var(--accent-crimson)]/35 decoration-2 underline-offset-4"
            >
              {renderRubyChunk(inner, showFurigana, `hl-${idx}`)}
            </span>
          );
        }
        return (
          <React.Fragment key={idx}>
            {renderRubyChunk(seg, showFurigana, `tx-${idx}`)}
          </React.Fragment>
        );
      })}
    </span>
  );
};
