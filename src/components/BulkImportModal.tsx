import React, { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { VocaItem } from '../data/n1Data';

interface Props {
  open: boolean;
  onClose: () => void;
  onAddVoca: (items: VocaItem[]) => void;
}

export const BulkImportModal: React.FC<Props> = ({ open, onClose, onAddVoca }) => {
  const [text, setText] = useState('');
  const [kanaGroup, setKanaGroup] = useState('か');

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const lines = text
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);

    const parsed: VocaItem[] = lines
      .map((line, idx) => {
        const cols = line.split(/[|\t]/).map((c) => c.trim());
        if (cols.length < 3) return null;
        const [word, reading, meaning, freqRaw, mnemonicRaw] = cols;
        const freq = freqRaw ? parseInt(freqRaw.replace(/[^0-9]/g, ''), 10) || undefined : undefined;
        return {
          id: `custom-${Date.now()}-${idx}`,
          sectionNo: 1,
          sectionTitle: '직접 추가한 어휘',
          kanaGroup,
          word,
          reading,
          hasSeparateKana: reading !== word,
          meaning,
          freq,
          mnemonic: mnemonicRaw || undefined,
          exampleJp: `${word}（${reading}）`,
          exampleJpPlain: `${word}（${reading}）`,
          exampleKo: meaning,
          custom: true,
        } as VocaItem;
      })
      .filter((x): x is VocaItem => x !== null);

    if (parsed.length > 0) {
      onAddVoca(parsed);
      setText('');
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="washi-card w-full max-w-xl rounded-3xl p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
          <div>
            <h3 className="text-lg font-extrabold">교재 다음 페이지 단어 일괄 추가</h3>
            <p className="text-xs text-[var(--text-muted)]">
              한 줄에 하나씩 <code className="font-mono">한자 | 요미가나 | 뜻 | 기출(선택) | 연상팁(선택)</code> 형식으로 붙여넣으세요
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="flex items-center gap-2 text-xs">
            <span className="font-semibold text-[var(--text-secondary)]">50음도 행:</span>
            {['あ', 'か', 'さ', 'た', 'な', 'は', 'ま', 'や', 'ら', 'わ'].map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setKanaGroup(k)}
                className={`h-7 w-7 rounded-lg font-jp text-xs font-bold transition ${
                  kanaGroup === k
                    ? 'bg-[var(--accent-crimson)] text-white'
                    : 'bg-[var(--bg-muted)] text-[var(--text-secondary)]'
                }`}
              >
                {k}
              </button>
            ))}
          </div>

          <textarea
            rows={7}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={`예시:\n介入 | かいにゅう | 개입 | 2회 | 介(끼일 개)+入(들 입)\n快諾 | かいだく | 쾌락, 기꺼이 승낙함`}
            className="w-full rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-base)] p-3.5 font-mono text-xs leading-relaxed text-[var(--text-primary)] focus:border-[var(--accent-indigo)] focus:outline-none"
          />

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-xs font-bold text-[var(--text-secondary)]"
            >
              취소
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-indigo)] px-4 py-2 text-xs font-bold text-white transition hover:opacity-90"
            >
              <Plus className="h-4 w-4" />
              단어장에 추가
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
