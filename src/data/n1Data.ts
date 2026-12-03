import rawDataset from './n1-merged-raw.json';
import vocaHintsRaw from './n1-voca-hints.json';
import grammarMetaRaw from './n1-grammar-meta.json';

export type VocaSectionNo = 1 | 2 | 3 | 4;

export interface VocaSectionMeta {
  no: VocaSectionNo;
  shortTitle: string;
  title: string;
  examFocus: string;
  count: number;
}

export interface VocaItem {
  id: string;
  sectionNo: VocaSectionNo;
  sectionTitle: string;
  kanaGroup: string;
  word: string;
  reading: string;
  hasSeparateKana: boolean;
  meaning: string;
  freq?: number;
  synonymJa?: string;
  synonymKo?: string;
  mnemonic?: string;
  pairHint?: string;
  exampleJp: string;
  exampleJpPlain: string;
  exampleKo: string;
  page?: string;
  custom?: boolean;
}

export interface GrammarExample {
  ja: string;
  ko: string;
  jpAnnotated?: string;
}

export interface GrammarItem {
  id: string;
  no: number;
  number: string;
  patterns: { form: string; meaning: string }[];
  patternRaw: string;
  meaningRaw: string;
  kana?: string;
  note?: string;
  connection?: string;
  nuanceTip?: string;
  examples: GrammarExample[];
  page?: string;
  custom?: boolean;
}

interface VocaHintEntry {
  mnemonic: string;
  pairHint?: string;
}

interface GrammarMetaEntry {
  connection: string;
  nuanceTip: string;
  examplesAnnotated: string[];
}

const MNEMONIC_MAP = vocaHintsRaw as Record<string, VocaHintEntry>;
const GRAMMAR_EXTRA_META = grammarMetaRaw as Record<string, GrammarMetaEntry>;

interface RawWord {
  kanji: string;
  kana?: string;
  meaningKo: string;
  count?: number;
  synonymJa?: string;
  synonymKo?: string;
  exampleJa?: string;
  exampleKo?: string;
  page?: string;
}

interface RawRow {
  label: string;
  words: RawWord[];
}

interface RawVocabSection {
  no: number;
  title: string;
  rows: RawRow[];
}

interface RawGrammar {
  no: number;
  pattern: string;
  kana?: string;
  note?: string;
  meaningKo: string;
  examples: { ja: string; ko: string }[];
  page?: string;
}

const raw = rawDataset as unknown as {
  vocab: RawVocabSection[];
  grammar: RawGrammar[];
};

const SECTION_SHORT: Record<VocaSectionNo, { shortTitle: string; examFocus: string }> = {
  1: { shortTitle: '① 한자읽기', examFocus: '한자를 보고 정확한 요미가나(히라가나) 즉각 인출' },
  2: { shortTitle: '② 문맥규정', examFocus: '문장 속 빈칸에 가장 자연스러운 N1 어휘 고르기' },
  3: { shortTitle: '③ 유의표현', examFocus: '밑줄 친 N1 어휘를 같은 뜻의 일본어 유의어(≒)로 바꾸기' },
  4: { shortTitle: '④ 용법', examFocus: '어휘의 실제 쓰임새와 자연스러운 문장 호응(연어) 체화' },
};

export const VOCA_SECTIONS: VocaSectionMeta[] = raw.vocab.map((s) => {
  const no = s.no as VocaSectionNo;
  const count = s.rows.reduce((sum, r) => sum + r.words.length, 0);
  return {
    no,
    shortTitle: SECTION_SHORT[no]?.shortTitle ?? `파트 ${no}`,
    title: s.title,
    examFocus: SECTION_SHORT[no]?.examFocus ?? '',
    count,
  };
});

export const INITIAL_VOCA: VocaItem[] = (() => {
  const list: VocaItem[] = [];
  let seq = 1;
  for (const sec of raw.vocab) {
    const sectionNo = sec.no as VocaSectionNo;
    for (const row of sec.rows) {
      for (const w of row.words) {
        const reading = (w.kana && w.kana.trim()) || w.kanji;
        const hasSeparateKana = Boolean(w.kana && w.kana.trim() && w.kana.trim() !== w.kanji);
        const exRaw = w.exampleJa || `${w.kanji}（${reading}）`;
        const exPlain = exRaw.replace(/\s+/g, '');
        const extra = MNEMONIC_MAP[w.kanji];

        list.push({
          id: `n1-v-${sectionNo}-${seq++}`,
          sectionNo,
          sectionTitle: sec.title,
          kanaGroup: row.label,
          word: w.kanji,
          reading,
          hasSeparateKana,
          meaning: w.meaningKo,
          freq: w.count,
          synonymJa: w.synonymJa,
          synonymKo: w.synonymKo,
          mnemonic: extra?.mnemonic,
          pairHint: extra?.pairHint,
          exampleJp: exRaw,
          exampleJpPlain: exPlain,
          exampleKo: w.exampleKo || w.meaningKo,
          page: w.page,
        });
      }
    }
  }
  return list;
})();

export const INITIAL_GRAMMAR: GrammarItem[] = raw.grammar.map((g) => {
  const formParts = g.pattern.split(' / ').map((s) => s.trim()).filter(Boolean);
  const meanParts = g.meaningKo.split(' / ').map((s) => s.trim()).filter(Boolean);

  const patterns = formParts.map((form, i) => ({
    form,
    meaning: meanParts[i] ?? meanParts[meanParts.length - 1] ?? g.meaningKo,
  }));

  const extra = GRAMMAR_EXTRA_META[String(g.no)];
  const examples: GrammarExample[] = (g.examples || []).map((ex, idx) => ({
    ja: ex.ja,
    ko: ex.ko,
    jpAnnotated: extra?.examplesAnnotated?.[idx],
  }));

  return {
    id: `n1-g-${String(g.no).padStart(3, '0')}`,
    no: g.no,
    number: String(g.no).padStart(3, '0'),
    patterns,
    patternRaw: g.pattern,
    meaningRaw: g.meaningKo,
    kana: g.kana || undefined,
    note: g.note || undefined,
    connection: extra?.connection,
    nuanceTip: extra?.nuanceTip,
    examples,
    page: g.page,
  };
});

/**
 * Helper to create an automatic context-cloze sentence from a vocab item's exampleJa.
 * Blanks out the exact target word (or its stem if conjugated) cleanly!
 */
export function buildVocabCloze(item: VocaItem): { before: string; target: string; after: string } | null {
  const plain = item.exampleJpPlain;
  const cleanWord = item.word.replace(/[〜~（）()]/g, '').trim();
  if (!cleanWord) return null;

  // Try exact match first
  const exactIdx = plain.indexOf(cleanWord);
  if (exactIdx !== -1) {
    return {
      before: plain.slice(0, exactIdx),
      target: cleanWord,
      after: plain.slice(exactIdx + cleanWord.length),
    };
  }

  // Try matching kanji stem (verbs/adjectives often conjugate in example sentences!)
  const stem = cleanWord.replace(/[うくすつぬふむゆるい]$/, '');
  if (stem.length >= 1) {
    const stemIdx = plain.indexOf(stem);
    if (stemIdx !== -1) {
      // Grab up to the next particle/punctuation or 2 kana chars
      const rest = plain.slice(stemIdx);
      const tokenMatch = rest.match(/^[^、。！？\s]{1,8}/);
      const target = tokenMatch ? tokenMatch[0] : stem;
      return {
        before: plain.slice(0, stemIdx),
        target,
        after: plain.slice(stemIdx + target.length),
      };
    }
  }

  return null;
}
