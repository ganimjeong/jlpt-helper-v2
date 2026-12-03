import rawDataset from './n1-merged-raw.json';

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

// Handcrafted Korean Kanji-Sound Mnemonics & Trap-Pair hints for key N1 words
const MNEMONIC_MAP: Record<string, { mnemonic: string; pairHint?: string }> = {
  合間: { mnemonic: '合(합할 합) + 間(사이 간) → 바쁜 일들이 맞물린 사이의 짬·틈' },
  悪癖: { mnemonic: '悪(악) + 癖(버릇 벽) → 한국어 한자음 "악벽" 그대로!' },
  鮮やか: { mnemonic: '鮮(고울 선) → 갓 잡은 생선처럼 색과 솜씨가 또렷·선명함' },
  値する: { mnemonic: '値(값 치·あたい) + する → 그만한 값어치가 있다 (~に値する)' },
  跡地: { mnemonic: '跡(자취 적·あと) + 地(땅 지·ち) → 건물이 사라진 흔적만 남은 철거부지' },
  侮る: { mnemonic: '侮(업신여길 모) → "아, 나도(あなど) 그쯤은 해!" 하며 상대를 얕봄' },
  危ぶむ: { mnemonic: '危(위태로울 위·あやうい) → 위태로워 보여 걱정·의심함' },
  粗い: {
    mnemonic: '粗(거칠 조) → 입자·마감이 곱지 않고 성글고 조잡함',
    pairHint: '荒い(성격·파도가 거칠다) vs 粗い(결·마감이 조잡하다)',
  },
  意義: {
    mnemonic: '意(뜻 의) + 義(옳을 의) → 한국어 "의의"',
    pairHint: '意義(의의·가치) vs 異議(이의 제기)',
  },
  憤り: { mnemonic: '憤(분할 분) → 숨(息·いき)이 턱 막힐 정도로 치미는 분노' },
  憩い: { mnemonic: '憩(쉴 게) → 휴게(休憩)의 憩! 憩いの場(휴식의 장) 세트 암기' },
  潔い: { mnemonic: '潔(깨끗할 결) → 청결의 潔! 패배를 깨끗이 인정하는 쿨함·떳떳함' },
  一概に: { mnemonic: '一概(한 일+대개 개) → 뒤에 부정(~とは言えない)과 호응! "무조건 ~라 할 수 없다"' },
  否めない: { mnemonic: '否(아닐 부·いなむ) → 否む(부정하다)의 가능 부정형! N1 독해 단골' },
  戒める: { mnemonic: '戒(경계할 계) → 경계(警戒)의 戒! "지금(いま) 멈춰!" 경고·제지' },
  促す: { mnemonic: '促(재촉할 촉) → 촉진(促進)의 促! 행동·성장을 빨리 하도록 촉구' },
  潤う: {
    mnemonic: '潤(윤택할 윤) + う(자동사) → 비·관광객 덕분에 저절로 촉촉·윤택해짐',
    pairHint: '潤う(자동사: ~が潤う) ↔ 潤す(타동사: ~を潤す)',
  },
  潤す: {
    mnemonic: '潤(윤택할 윤) + す(타동사) → 목을 적시거나 경제를 윤택하게 "만들다"',
    pairHint: '潤す(타동사: 적시다·윤택하게 하다) ↔ 潤う(자동사: 축축해지다·혜택받다)',
  },
  円滑: { mnemonic: '円(둥글 원) + 滑(미끄러울 활) → 둥글게 미끄러지듯 막힘없이 원활' },
  怠る: { mnemonic: '怠(게으를 태) → 태만(怠慢)의 怠! 努力を怠る(게을리하다), 注意を怠る(방심하다)' },
  惜しむ: { mnemonic: '惜(아낄 석) → 惜しい(아깝다)의 동사형! 労力を惜しまない(노력을 아끼지 않다)' },
  穏やか: { mnemonic: '穏(평온할 온) → 평온(平穏)의 穏! 날씨·바다·성격이 온화함' },
  訪れる: { mnemonic: '訪(찾을 방) → 소리(音·おと)를 전하며 찾아오다 → 장소 방문 + 계절/기회 도래' },
  衰える: { mnemonic: '衰(쇠할 쇠) → 쇠퇴(衰退)의 衰! 체력·기억력·세력이 쇠약해짐' },
  脅かす: { mnemonic: '脅(위협할 협) → 위협(脅威)의 脅! 생명·안전·지위를 위협하다' },
  貝殻: { mnemonic: '貝(조개 패·かい) + 殻(껍질 각·から→がら 연탁!) → 조개껍데기' },
};

const GRAMMAR_EXTRA_META: Record<number, { connection: string; nuanceTip: string }> = {
  1: {
    connection: '동사 의지형 + が/と | 의지형+が+사전형+まいが | 명사·な형용사 + だろうが',
    nuanceTip: '앞 조건이 어떻든 뒤 결과는 변하지 않는 강한 무관/양보. どんなに·いくら와 자주 호응!',
  },
  2: {
    connection: '동사 의지형 + にも + 같은 동사의 가능 부정형',
    nuanceTip: '의지(〜よう)는 있지만 외부 제약으로 도저히 할 수 없는 안타까움. 앞뒤 같은 동사 반복이 핵심!',
  },
  3: {
    connection: '형용사/동사 보통형 + 思いをする (경험) / 思いだ (현재 심정)',
    nuanceTip: '단순한 기분보다 가슴에 깊이 남는 강렬한 감정·체험(つらい, 胸が詰まる 등)에 사용.',
  },
  4: {
    connection: '동사 사전형/ている/た형 + 限り(では) | 동사 ない형 + 限り',
    nuanceTip: '① 知る限り(범위 한도) ② 調べた限りでは(조사 범위) ③ 〜ない限り(유일한 예외 조건).',
  },
};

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

  const extra = GRAMMAR_EXTRA_META[g.no];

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
    examples: g.examples || [],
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
