import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  Eye,
  EyeOff,
  Flame,
  Lightbulb,
  ListChecks,
  Repeat,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Volume2,
  X,
  Zap,
} from 'lucide-react';
import {
  buildVocabCloze,
  VOCA_SECTIONS,
  VocaItem,
  VocaSectionNo,
} from '../data/n1Data';
import { formatNextDue, getMasteryLevel, SrsMap, SrsRating } from '../utils/srs';
import { speakJapanese } from '../utils/tts';
import { useCardSwipe, vibrateLight } from '../hooks/useCardSwipe';

interface Props {
  items: VocaItem[];
  srsMap: SrsMap;
  onRate: (id: string, rating: SrsRating) => void;
  speechRate: 0.75 | 1.0;
  onOpenImport: () => void;
  todayReviews: number;
}

type VocaMode = 'recall' | 'quiz' | 'sheet';
type StatusFilter = 'all' | 'freq2' | 'mistakes' | 'unmastered';
type QuizType = 'reading' | 'meaning' | 'cloze' | 'synonym';

export const VocaStudyStudio: React.FC<Props> = ({
  items,
  srsMap,
  onRate,
  speechRate,
  onOpenImport,
  todayReviews,
}) => {
  const [sectionFilter, setSectionFilter] = useState<'all' | VocaSectionNo>(1);
  const [kanaFilter, setKanaFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [mode, setMode] = useState<VocaMode>('recall');
  const [batchSize, setBatchSize] = useState<5 | 10 | 20>(5);
  const [contextFirst, setContextFirst] = useState(false);
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);

  // Recall session state
  const [queue, setQueue] = useState<VocaItem[]>([]);
  const [revealed, setRevealed] = useState(false);
  const [hintStep, setHintStep] = useState<0 | 1 | 2>(0);
  const [sessionDoneCount, setSessionDoneCount] = useState(0);

  const cycleHint = () => {
    vibrateLight(8);
    setHintStep((s) => (s === 0 ? 1 : s === 1 ? 2 : 0));
  };

  // Speed Quiz state
  const [quizType, setQuizType] = useState<QuizType>('reading');
  const [quizSeed, setQuizSeed] = useState(0);
  const [quizPicked, setQuizPicked] = useState<string | null>(null);
  const [quizStreak, setQuizStreak] = useState(0);
  const [quizScore, setQuizScore] = useState({ correct: 0, total: 0 });

  // Red-Sheet & Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [hideReading, setHideReading] = useState(false);
  const [hideMeaning, setHideMeaning] = useState(true);
  const [peekedIds, setPeekedIds] = useState<Record<string, boolean>>({});
  const [sheetLimit, setSheetLimit] = useState(60);

  const handleSelectSection = (sec: 'all' | VocaSectionNo) => {
    setSectionFilter(sec);
    setKanaFilter('all');
    setSheetLimit(60);
    if (sec === 1) setQuizType('reading');
    else if (sec === 2 || sec === 4) setQuizType('cloze');
    else if (sec === 3) setQuizType('synonym');
  };

  const sectionItems = useMemo(() => {
    if (sectionFilter === 'all') return items;
    return items.filter((it) => it.sectionNo === sectionFilter);
  }, [items, sectionFilter]);

  const availableKanaRows = useMemo(() => {
    const set = new Set<string>();
    sectionItems.forEach((it) => set.add(it.kanaGroup));
    return Array.from(set);
  }, [sectionItems]);

  const filteredPool = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sectionItems.filter((item) => {
      if (kanaFilter !== 'all' && item.kanaGroup !== kanaFilter) return false;
      if (statusFilter === 'freq2' && !(item.freq && item.freq >= 2)) return false;
      if (statusFilter === 'mistakes' && !(srsMap[item.id]?.lapses > 0)) return false;
      if (statusFilter === 'unmastered' && getMasteryLevel(srsMap[item.id]) === 'mastered') {
        return false;
      }
      if (mode === 'sheet' && q) {
        const hay = `${item.word} ${item.reading} ${item.meaning} ${item.synonymJa ?? ''} ${item.synonymKo ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [sectionItems, kanaFilter, statusFilter, srsMap, mode, searchQuery]);

  const mistakeCount = useMemo(
    () => sectionItems.filter((i) => (srsMap[i.id]?.lapses ?? 0) > 0).length,
    [sectionItems, srsMap]
  );

  const freq2Count = useMemo(
    () => sectionItems.filter((i) => Boolean(i.freq && i.freq >= 2)).length,
    [sectionItems]
  );

  const sectionMastered = useMemo(
    () => sectionItems.filter((i) => getMasteryLevel(srsMap[i.id]) === 'mastered').length,
    [sectionItems, srsMap]
  );

  const startNewBatch = () => {
    const now = Date.now();
    const sorted = [...filteredPool].sort((a, b) => {
      const ra = srsMap[a.id];
      const rb = srsMap[b.id];
      const scoreA =
        (ra ? (ra.dueAt <= now ? -120 : 120) - ra.lapses * 25 : -60) - (a.freq ? 18 : 0);
      const scoreB =
        (rb ? (rb.dueAt <= now ? -120 : 120) - rb.lapses * 25 : -60) - (b.freq ? 18 : 0);
      return scoreA - scoreB;
    });
    setQueue(sorted.slice(0, batchSize));
    setRevealed(false);
    setHintStep(0);
    setSessionDoneCount(0);
  };

  useEffect(() => {
    startNewBatch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sectionFilter, kanaFilter, statusFilter, batchSize, items.length]);

  const currentCard = queue[0] ?? null;

  const handleRecallRate = (rating: SrsRating) => {
    if (!currentCard) return;
    vibrateLight(rating === 'again' ? 20 : 12);
    onRate(currentCard.id, rating);

    setQueue((prev) => {
      const [head, ...rest] = prev;
      if (rating === 'again') {
        const insertAt = Math.min(2, rest.length);
        const next = [...rest];
        next.splice(insertAt, 0, head);
        return next;
      }
      setSessionDoneCount((c) => c + 1);
      return rest;
    });
    setRevealed(false);
    setHintStep(0);
  };

  // Mobile Touch Swipe Hook for Recall Card
  const { bindSwipe, cardStyle, activeIntent } = useCardSwipe({
    enabled: Boolean(currentCard && revealed),
    onTap: () => {
      if (!currentCard) return;
      if (!revealed) {
        setRevealed(true);
        speakJapanese(currentCard.word, speechRate);
      } else {
        speakJapanese(currentCard.word, speechRate);
      }
    },
    onSwipeLeft: () => handleRecallRate('again'),
    onSwipeRight: () => handleRecallRate('good'),
    onSwipeUp: () => handleRecallRate('easy'),
    onSwipeDown: () => {
      if (currentCard) speakJapanese(currentCard.word, speechRate);
    },
  });

  // Eligible Quiz Pool
  const quizEligiblePool = useMemo(() => {
    const base = filteredPool.length >= 4 ? filteredPool : sectionItems;
    if (quizType === 'reading') {
      const valid = base.filter((x) => x.hasSeparateKana);
      return valid.length >= 4 ? valid : items.filter((x) => x.hasSeparateKana);
    }
    if (quizType === 'synonym') {
      const valid = base.filter((x) => Boolean(x.synonymJa));
      return valid.length >= 4 ? valid : items.filter((x) => Boolean(x.synonymJa));
    }
    if (quizType === 'cloze') {
      const valid = base.filter((x) => Boolean(buildVocabCloze(x)));
      return valid.length >= 4 ? valid : base;
    }
    return base;
  }, [filteredPool, sectionItems, items, quizType]);

  const currentQuizData = useMemo(() => {
    if (quizEligiblePool.length < 4) return null;
    const targetIdx = (quizSeed * 7 + 3) % quizEligiblePool.length;
    const target = quizEligiblePool[targetIdx];

    const distractorPool = quizEligiblePool.filter(
      (x) =>
        x.id !== target.id &&
        x.reading !== target.reading &&
        x.meaning !== target.meaning &&
        (!target.synonymJa || x.synonymJa !== target.synonymJa)
    );

    const pickedDistractors: VocaItem[] = [];
    const stride = Math.max(1, Math.floor(distractorPool.length / 5));
    for (let i = 0; i < distractorPool.length && pickedDistractors.length < 3; i++) {
      const candidate = distractorPool[(quizSeed * 13 + i * stride + i) % distractorPool.length];
      if (!pickedDistractors.some((d) => d.id === candidate.id)) {
        pickedDistractors.push(candidate);
      }
    }

    const choices = [target, ...pickedDistractors].sort(
      (a, b) =>
        ((a.id.charCodeAt(a.id.length - 1) + quizSeed) % 17) -
        ((b.id.charCodeAt(b.id.length - 1) + quizSeed) % 17)
    );

    return {
      target,
      choices,
      cloze: quizType === 'cloze' ? buildVocabCloze(target) : null,
    };
  }, [quizEligiblePool, quizSeed, quizType]);

  const handleQuizPick = (choice: VocaItem) => {
    if (!currentQuizData || quizPicked) return;
    vibrateLight(12);
    setQuizPicked(choice.id);
    const isCorrect = choice.id === currentQuizData.target.id;
    speakJapanese(
      quizType === 'cloze' ? currentQuizData.target.exampleJpPlain : currentQuizData.target.word,
      speechRate
    );
    setQuizScore((s) => ({
      correct: s.correct + (isCorrect ? 1 : 0),
      total: s.total + 1,
    }));
    setQuizStreak((st) => (isCorrect ? st + 1 : 0));
    onRate(currentQuizData.target.id, isCorrect ? 'good' : 'again');
  };

  const nextQuiz = () => {
    vibrateLight(8);
    setQuizPicked(null);
    setQuizSeed((s) => s + 1);
  };

  // Desktop keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (mode === 'recall' && currentCard) {
        if (e.code === 'Space') {
          e.preventDefault();
          setRevealed((r) => !r);
        } else if (e.key.toLowerCase() === 's') {
          speakJapanese(currentCard.word, speechRate);
        } else if (e.key.toLowerCase() === 'e') {
          speakJapanese(currentCard.exampleJpPlain, speechRate);
        } else if (e.key.toLowerCase() === 'h' && !revealed) {
          cycleHint();
        } else if (revealed) {
          if (e.key === '1') handleRecallRate('again');
          if (e.key === '2') handleRecallRate('hard');
          if (e.key === '3') handleRecallRate('good');
          if (e.key === '4') handleRecallRate('easy');
        }
      } else if (mode === 'quiz' && currentQuizData) {
        if (!quizPicked && ['1', '2', '3', '4'].includes(e.key)) {
          const choice = currentQuizData.choices[Number(e.key) - 1];
          if (choice) handleQuizPick(choice);
        } else if (quizPicked && (e.key === 'Enter' || e.code === 'Space')) {
          e.preventDefault();
          nextQuiz();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, currentCard, revealed, speechRate, currentQuizData, quizPicked]);

  const activeSectionMeta =
    sectionFilter === 'all' ? null : VOCA_SECTIONS.find((s) => s.no === sectionFilter) ?? null;

  const mobileFilterSummary = `${activeSectionMeta ? activeSectionMeta.shortTitle : '전체'}${
    kanaFilter !== 'all' ? `·${kanaFilter}` : ''
  }${statusFilter === 'freq2' ? '·2회' : statusFilter === 'mistakes' ? '·오답' : ''}`;

  return (
    <div className="flex h-full min-h-0 flex-col md:block md:h-auto md:space-y-5">
      {/* ========== DESKTOP FULL CONTROLS (hidden on mobile to preserve 0-scroll viewport!) ========== */}
      <div className="hidden space-y-4 md:block">
        <div className="grid grid-cols-5 gap-2">
          <button
            type="button"
            onClick={() => handleSelectSection('all')}
            className={`rounded-2xl border p-3 text-left transition ${
              sectionFilter === 'all'
                ? 'border-[var(--accent-indigo)] bg-[var(--accent-indigo)] text-white shadow'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]'
            }`}
          >
            <div className="text-xs font-extrabold">전체 파트</div>
            <div className="mt-0.5 font-mono text-[11px] opacity-80">{items.length.toLocaleString()}어</div>
          </button>

          {VOCA_SECTIONS.map((sec) => {
            const active = sectionFilter === sec.no;
            return (
              <button
                key={sec.no}
                type="button"
                onClick={() => handleSelectSection(sec.no)}
                className={`rounded-2xl border p-3 text-left transition ${
                  active
                    ? 'border-[var(--accent-indigo)] bg-[var(--accent-indigo)] text-white shadow'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]'
                }`}
              >
                <div className="text-xs font-extrabold">{sec.shortTitle}</div>
                <div className="mt-0.5 font-mono text-[11px] opacity-80">{sec.count}어</div>
              </button>
            );
          })}
        </div>

        <div className="washi-card flex items-center justify-between gap-3 rounded-2xl px-4 py-2.5">
          <div className="text-xs">
            <span className="font-bold text-[var(--accent-indigo)]">
              {activeSectionMeta ? activeSectionMeta.title : 'JLPT N1 문자·어휘 전체 통합'}
            </span>
            <span className="mx-2 text-[var(--text-muted)]">|</span>
            <span className="text-[var(--text-secondary)]">
              {activeSectionMeta
                ? activeSectionMeta.examFocus
                : '한자읽기·문맥규정·유의표현·용법 4개 출제영역 통합 훈련'}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-2 font-mono text-xs">
            <div className="h-2 w-24 overflow-hidden rounded-full bg-[var(--bg-muted)]">
              <div
                className="h-full rounded-full bg-[var(--accent-jade)] transition-all"
                style={{
                  width: `${sectionItems.length ? Math.round((sectionMastered / sectionItems.length) * 100) : 0}%`,
                }}
              />
            </div>
            <span className="font-bold text-[var(--accent-jade)]">
              {sectionMastered}/{sectionItems.length}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex gap-1 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1">
            {(
              [
                { id: 'recall', label: '5단어 집중 SRS', icon: <Sparkles className="h-3.5 w-3.5" /> },
                { id: 'quiz', label: '실전 4지선다 퀴즈', icon: <Zap className="h-3.5 w-3.5" /> },
                { id: 'sheet', label: '암기 시트 · 검색', icon: <ListChecks className="h-3.5 w-3.5" /> },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMode(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                  mode === tab.id
                    ? 'bg-[var(--text-primary)] text-[var(--bg-base)] shadow'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {tab.icon}
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: `전체 (${sectionItems.length})` },
                { id: 'freq2', label: `🔥 기출 2회 (${freq2Count})` },
                { id: 'mistakes', label: `🔁 오답 (${mistakeCount})` },
                { id: 'unmastered', label: `미암기 (${sectionItems.length - sectionMastered})` },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                className={`rounded-xl border px-2.5 py-1.5 font-mono text-[11px] font-semibold transition ${
                  statusFilter === f.id
                    ? 'border-[var(--accent-crimson)] bg-[var(--accent-crimson)] text-white'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 font-mono text-[11px] text-[var(--text-muted)]">50음도:</span>
          <button
            type="button"
            onClick={() => setKanaFilter('all')}
            className={`rounded-lg px-2.5 py-1 font-mono text-xs font-bold transition ${
              kanaFilter === 'all'
                ? 'bg-[var(--accent-indigo)] text-white'
                : 'bg-[var(--bg-muted)] text-[var(--text-secondary)]'
            }`}
          >
            전체
          </button>
          {availableKanaRows.map((row) => (
            <button
              key={row}
              type="button"
              onClick={() => setKanaFilter(row)}
              className={`rounded-lg px-2.5 py-1 font-jp text-xs font-bold transition ${
                kanaFilter === row
                  ? 'bg-[var(--accent-crimson)] text-white'
                  : 'border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
              }`}
            >
              {row}
            </button>
          ))}
        </div>
      </div>

      {/* ========== MOBILE COMPACT 1-ROW CONTROL BAR (< md) ========== */}
      <div className="mb-2 flex shrink-0 items-center justify-between gap-2 md:hidden">
        <div className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5">
          {(
            [
              { id: 'recall', label: '암기' },
              { id: 'quiz', label: '퀴즈' },
              { id: 'sheet', label: '시트' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setMode(t.id)}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-extrabold transition ${
                mode === t.id
                  ? 'bg-[var(--text-primary)] text-[var(--bg-base)]'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setFilterSheetOpen(true)}
          className="inline-flex max-w-[54%] items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-bold text-[var(--text-primary)]"
        >
          <SlidersHorizontal className="h-3.5 w-3.5 shrink-0 text-[var(--accent-indigo)]" />
          <span className="truncate">{mobileFilterSummary}</span>
          <span className="shrink-0 font-mono text-[10px] text-[var(--accent-crimson)]">
            {filteredPool.length}
          </span>
        </button>
      </div>

      {/* ========== MODE 1: ZERO-SCROLL SWIPEABLE RECALL STAGE ========== */}
      {mode === 'recall' && (
        <div className="flex min-h-0 flex-1 flex-col md:mx-auto md:max-w-2xl md:flex-none">
          {/* Desktop batch row / Mobile ultra-slim progress strip */}
          <div className="mb-2 flex shrink-0 items-center justify-between text-[11px] text-[var(--text-muted)]">
            <div className="hidden items-center gap-2 md:flex">
              <span className="font-mono">묶음:</span>
              {([5, 10, 20] as const).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => setBatchSize(sz)}
                  className={`rounded-lg px-2 py-0.5 font-mono text-[11px] font-semibold ${
                    batchSize === sz
                      ? 'bg-[var(--text-primary)] text-[var(--bg-base)]'
                      : 'bg-[var(--bg-muted)] text-[var(--text-secondary)]'
                  }`}
                >
                  {sz}개
                </button>
              ))}
              <button
                type="button"
                onClick={() => setContextFirst((v) => !v)}
                className={`ml-1 rounded-lg border px-2 py-0.5 font-mono text-[11px] font-semibold ${
                  contextFirst
                    ? 'border-[var(--accent-indigo)] bg-[var(--accent-indigo)]/15 text-[var(--accent-indigo)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                }`}
              >
                예문 먼저 {contextFirst ? 'ON' : 'OFF'}
              </button>
            </div>

            {/* Mobile slim progress bar */}
            <div className="flex flex-1 items-center gap-2 md:flex-none">
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--bg-muted)] md:hidden">
                <div
                  className="h-full rounded-full bg-[var(--accent-indigo)] transition-all duration-300"
                  style={{
                    width: `${Math.min(100, Math.round((sessionDoneCount / Math.max(1, sessionDoneCount + queue.length)) * 100))}%`,
                  }}
                />
              </div>
              <span className="shrink-0 font-mono">
                남음 <strong className="text-[var(--text-primary)]">{queue.length}</strong> · 완료{' '}
                <strong className="text-[var(--accent-jade)]">{sessionDoneCount}</strong>
              </span>
            </div>
          </div>

          {!currentCard ? (
            <div className="washi-card flex flex-1 flex-col items-center justify-center rounded-3xl p-8 text-center md:py-12">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--accent-jade)]/15 text-[var(--accent-jade)]">
                <Check className="h-7 w-7" />
              </div>
              <h3 className="mt-4 text-xl font-extrabold sm:text-2xl">
                {filteredPool.length === 0 ? '해당 조건의 카드가 없습니다' : '집중 라운드 완료!'}
              </h3>
              <p className="mt-2 max-w-sm text-xs leading-relaxed text-[var(--text-secondary)] sm:text-sm">
                {filteredPool.length === 0
                  ? '필터를 변경해서 학습할 단어를 선택하세요.'
                  : '바로 다음 묶음으로 넘어가거나 4지선다 퀴즈로 방금 외운 단어를 인출해보세요.'}
              </p>
              <div className="mt-6 flex flex-wrap justify-center gap-2.5">
                {filteredPool.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={startNewBatch}
                      className="inline-flex items-center gap-2 rounded-2xl bg-[var(--accent-indigo)] px-5 py-3 text-sm font-bold text-white"
                    >
                      <RotateCcw className="h-4 w-4" />
                      다음 {batchSize}개 라운드
                    </button>
                    <button
                      type="button"
                      onClick={() => setMode('quiz')}
                      className="inline-flex items-center gap-2 rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-5 py-3 text-sm font-bold"
                    >
                      <Zap className="h-4 w-4 text-[var(--accent-crimson)]" />
                      퀴즈로 검증
                    </button>
                  </>
                )}
              </div>
            </div>
          ) : (
            <>
              {/* Swipeable Main Card */}
              <div
                {...bindSwipe}
                style={cardStyle}
                className="washi-card relative flex min-h-0 flex-1 select-none flex-col justify-between overflow-hidden rounded-3xl p-5 touch-none md:min-h-[430px] md:flex-none md:cursor-pointer md:p-8 md:touch-auto"
              >
                {/* Live Mobile Swipe Stamp Overlay */}
                {activeIntent && (
                  <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-black/10 backdrop-blur-[1px]">
                    <div
                      className={`rounded-2xl border-2 px-5 py-2.5 text-lg font-black shadow-xl ${
                        activeIntent === 'left'
                          ? 'border-[var(--accent-crimson)] bg-[var(--accent-crimson)] text-white'
                          : activeIntent === 'right'
                          ? 'border-[var(--accent-indigo)] bg-[var(--accent-indigo)] text-white'
                          : activeIntent === 'up'
                          ? 'border-[var(--accent-jade)] bg-[var(--accent-jade)] text-white'
                          : 'border-[var(--accent-amber)] bg-[var(--accent-amber)] text-white'
                      }`}
                    >
                      {activeIntent === 'left' && '← 다시 복습'}
                      {activeIntent === 'right' && '알겠음 →'}
                      {activeIntent === 'up' && '↑ 완벽 암기'}
                      {activeIntent === 'down' && '🔊 발음 듣기'}
                    </div>
                  </div>
                )}

                {/* Card Top Badges */}
                <div className="flex shrink-0 items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-lg bg-[var(--accent-indigo)]/15 px-2 py-0.5 font-mono text-[10px] font-bold text-[var(--accent-indigo)]">
                      {VOCA_SECTIONS.find((s) => s.no === currentCard.sectionNo)?.shortTitle}
                    </span>
                    <span className="rounded-full bg-[var(--accent-crimson)]/15 px-2 py-0.5 font-jp text-[11px] font-bold text-[var(--accent-crimson)]">
                      {currentCard.kanaGroup}
                    </span>
                    {currentCard.freq && (
                      <span className="inline-flex items-center gap-0.5 rounded-full bg-[var(--accent-crimson)] px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                        <Flame className="h-3 w-3" />
                        {currentCard.freq}회
                      </span>
                    )}
                    <span className="hidden rounded-lg bg-[var(--bg-muted)] px-2 py-0.5 font-mono text-[10px] text-[var(--text-muted)] sm:inline">
                      {formatNextDue(srsMap[currentCard.id])}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => speakJapanese(currentCard.word, speechRate)}
                    className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-muted)] px-2.5 py-1.5 font-mono text-xs font-semibold text-[var(--text-primary)]"
                  >
                    <Volume2 className="h-4 w-4 text-[var(--accent-indigo)]" />
                    <span className="hidden md:inline">발음</span>
                    <span className="kbd-cap hidden md:inline-flex">S</span>
                  </button>
                </div>

                {/* Card Center Content (internal scroll only if tiny screen & lots of notes) */}
                <div className="my-auto flex min-h-0 flex-col justify-center overflow-y-auto py-3 text-center no-scrollbar">
                  <div className="font-serifJp text-[2.75rem] font-extrabold leading-tight tracking-wide text-[var(--text-primary)] sm:text-6xl">
                    {currentCard.word}
                  </div>

                  {contextFirst && !revealed && (
                    <p className="mx-auto mt-3 max-w-md rounded-2xl bg-[var(--bg-muted)]/70 px-3.5 py-2 font-jp text-xs leading-relaxed text-[var(--text-secondary)] sm:text-sm">
                      {currentCard.exampleJp}
                    </p>
                  )}

                  {!revealed ? (
                    <div className="mt-4 space-y-2.5">
                      <p className="text-xs text-[var(--text-muted)]">
                        <span className="md:hidden">카드를 탭하면 정답과 발음이 나옵니다 (↓ 발음)</span>
                        <span className="hidden md:inline">
                          읽기와 뜻을 떠올린 뒤 클릭하거나 <span className="kbd-cap">Space</span> · 힌트{' '}
                          <span className="kbd-cap">H</span>
                        </span>
                      </p>

                      {hintStep >= 1 && (
                        <div className="mx-auto max-w-md space-y-1.5 text-left">
                          <div className="rounded-2xl border border-[var(--accent-amber)]/35 bg-[var(--accent-amber)]/10 px-3.5 py-2 text-xs leading-relaxed text-[var(--text-primary)]">
                            <span className="font-bold text-[var(--accent-amber)]">💡 연상 힌트: </span>
                            {currentCard.mnemonic ||
                              (currentCard.hasSeparateKana
                                ? `읽기 첫 글자 "${currentCard.reading.slice(0, 1)}···"`
                                : currentCard.exampleJp)}
                          </div>

                          {hintStep >= 2 && (
                            <div className="rounded-2xl border border-[var(--accent-indigo)]/25 bg-[var(--bg-muted)]/75 px-3.5 py-2 text-xs leading-relaxed text-[var(--text-primary)]">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[10px] font-bold text-[var(--accent-indigo)]">
                                <span>📝 추가 힌트</span>
                                {currentCard.hasSeparateKana && (
                                  <span className="rounded bg-[var(--accent-indigo)]/15 px-1.5 py-0.5 font-jp text-[11px]">
                                    읽기 첫 글자: {currentCard.reading.slice(0, 1)}··· ({currentCard.reading.length}자)
                                  </span>
                                )}
                                {currentCard.synonymJa && (
                                  <span className="rounded bg-[var(--accent-crimson)]/12 px-1.5 py-0.5 font-jp text-[11px] text-[var(--accent-crimson)]">
                                    유의어 ≒ {currentCard.synonymJa.slice(0, 1)}···
                                  </span>
                                )}
                              </div>
                              {!contextFirst && (
                                <p className="mt-1 font-jp text-xs text-[var(--text-secondary)]">
                                  {currentCard.exampleJp}
                                </p>
                              )}
                              {currentCard.pairHint && (
                                <p className="mt-1 text-[11px] font-semibold text-[var(--accent-crimson)]">
                                  ⚡ 비교 주의: {currentCard.pairHint}
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="mt-2.5 space-y-3 text-left">
                      <div className="text-center">
                        {currentCard.hasSeparateKana && (
                          <div className="font-jp text-xl font-bold text-[var(--accent-crimson)] sm:text-2xl">
                            {currentCard.reading}
                          </div>
                        )}
                        <div className="mt-1 text-lg font-extrabold text-[var(--text-primary)] sm:text-2xl">
                          {currentCard.meaning}
                        </div>
                      </div>

                      {currentCard.synonymJa && (
                        <div className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--accent-crimson)]/35 bg-[var(--accent-crimson)]/[0.08] px-3.5 py-2.5">
                          <div className="min-w-0">
                            <span className="font-mono text-[10px] font-bold text-[var(--accent-crimson)]">
                              유의표현 ≒
                            </span>
                            <div className="font-jp text-sm font-extrabold text-[var(--text-primary)] sm:text-base">
                              {currentCard.synonymJa}
                              {currentCard.synonymKo && (
                                <span className="ml-1.5 font-sans text-xs font-normal text-[var(--text-secondary)]">
                                  ({currentCard.synonymKo})
                                </span>
                              )}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => speakJapanese(currentCard.synonymJa!, speechRate)}
                            className="rounded-lg bg-[var(--bg-surface)] p-1.5 text-[var(--accent-crimson)]"
                          >
                            <Volume2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}

                      {currentCard.mnemonic && (
                        <div className="rounded-2xl border border-[var(--accent-amber)]/30 bg-[var(--accent-amber)]/[0.08] px-3.5 py-2.5 text-xs leading-relaxed">
                          <span className="font-bold text-[var(--accent-amber)]">💡 한자 음훈 · 연상 팁: </span>
                          <span className="text-[var(--text-primary)]">{currentCard.mnemonic}</span>
                          {currentCard.pairHint && (
                            <div className="mt-1.5 rounded-xl bg-[var(--bg-surface)]/80 px-2.5 py-1 font-semibold text-[var(--accent-crimson)]">
                              ⚡ 비교 주의: {currentCard.pairHint}
                            </div>
                          )}
                        </div>
                      )}

                      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-muted)]/60 px-3.5 py-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <p className="font-jp text-xs font-medium leading-relaxed text-[var(--text-primary)] sm:text-sm">
                            {currentCard.exampleJp}
                          </p>
                          <button
                            type="button"
                            onClick={() => speakJapanese(currentCard.exampleJpPlain, speechRate)}
                            className="shrink-0 rounded-lg bg-[var(--bg-surface)] p-1.5 text-[var(--accent-indigo)]"
                            aria-label="예문 듣기"
                          >
                            <Volume2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <p className="mt-1 text-[11px] text-[var(--text-secondary)] sm:text-xs">
                          {currentCard.exampleKo}
                        </p>
                      </div>
                    </div>
                  )}
                </div>

                {/* Mobile Swipe Gesture Guide Footer inside Card */}
                <div className="flex shrink-0 items-center justify-center gap-3 pt-1 font-mono text-[10px] text-[var(--text-muted)] md:hidden">
                  {revealed ? (
                    <>
                      <span className="text-[var(--accent-crimson)]">← 다시</span>
                      <span>·</span>
                      <span className="text-[var(--accent-jade)]">↑ 완벽</span>
                      <span>·</span>
                      <span className="text-[var(--accent-indigo)]">알겠음 →</span>
                    </>
                  ) : (
                    <span>탭: 정답 확인 · ↓ 아래로 스와이프: 발음</span>
                  )}
                </div>
              </div>

              {/* Pinned Bottom One-Thumb Action Bar */}
              <div className="mt-2.5 shrink-0 safe-bottom md:mt-4 md:pb-0">
                {!revealed ? (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={cycleHint}
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-2xl border px-4 py-3.5 text-xs font-bold transition active:scale-[0.98] ${
                        hintStep > 0
                          ? 'border-[var(--accent-amber)] bg-[var(--accent-amber)]/15 text-[var(--accent-amber)]'
                          : 'border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--accent-amber)]'
                      }`}
                    >
                      <Lightbulb className="h-4 w-4" />
                      <span>{hintStep === 0 ? '힌트' : hintStep === 1 ? '힌트+' : '닫기'}</span>
                      <span className="kbd-cap hidden md:inline-flex">H</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        vibrateLight(8);
                        setRevealed(true);
                        speakJapanese(currentCard.word, speechRate);
                      }}
                      className="flex-1 rounded-2xl bg-[var(--text-primary)] py-3.5 text-sm font-extrabold text-[var(--bg-base)] active:scale-[0.99]"
                    >
                      정답 · 발음 확인 <span className="hidden md:inline">(Space)</span>
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
                    <button
                      type="button"
                      onClick={() => handleRecallRate('again')}
                      className="rounded-2xl border border-[var(--accent-crimson)]/45 bg-[var(--accent-crimson)]/12 py-3 text-center transition active:scale-95 hover:bg-[var(--accent-crimson)] hover:text-white"
                    >
                      <div className="text-xs font-extrabold sm:text-sm">다시</div>
                      <div className="font-mono text-[9px] opacity-80 sm:text-[10px]">2장 뒤</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRecallRate('hard')}
                      className="rounded-2xl border border-[var(--accent-amber)]/45 bg-[var(--accent-amber)]/12 py-3 text-center transition active:scale-95 hover:bg-[var(--accent-amber)] hover:text-white"
                    >
                      <div className="text-xs font-extrabold sm:text-sm">어려움</div>
                      <div className="font-mono text-[9px] opacity-80 sm:text-[10px]">10분 후</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRecallRate('good')}
                      className="rounded-2xl border border-[var(--accent-indigo)]/45 bg-[var(--accent-indigo)]/12 py-3 text-center transition active:scale-95 hover:bg-[var(--accent-indigo)] hover:text-white"
                    >
                      <div className="text-xs font-extrabold sm:text-sm">알겠음</div>
                      <div className="font-mono text-[9px] opacity-80 sm:text-[10px]">1~3일</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRecallRate('easy')}
                      className="rounded-2xl border border-[var(--accent-jade)]/45 bg-[var(--accent-jade)]/12 py-3 text-center transition active:scale-95 hover:bg-[var(--accent-jade)] hover:text-white"
                    >
                      <div className="text-xs font-extrabold sm:text-sm">완벽</div>
                      <div className="font-mono text-[9px] opacity-80 sm:text-[10px]">4일+</div>
                    </button>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* ========== MODE 2: ZERO-SCROLL THUMB-ZONE 4-CHOICE QUIZ ========== */}
      {mode === 'quiz' && currentQuizData && (
        <div className="flex min-h-0 flex-1 flex-col md:mx-auto md:max-w-2xl md:flex-none">
          <div className="mb-2 flex shrink-0 items-center justify-between gap-2">
            <div className="flex gap-1 overflow-x-auto no-scrollbar rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5">
              {(
                [
                  { id: 'reading', label: '읽기' },
                  { id: 'meaning', label: '뜻' },
                  { id: 'cloze', label: '빈칸' },
                  { id: 'synonym', label: '유의어' },
                ] as const
              ).map((qt) => (
                <button
                  key={qt.id}
                  type="button"
                  onClick={() => {
                    setQuizType(qt.id);
                    setQuizPicked(null);
                  }}
                  className={`shrink-0 rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                    quizType === qt.id
                      ? 'bg-[var(--accent-crimson)] text-white'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  {qt.label}
                </button>
              ))}
            </div>

            <div className="flex shrink-0 items-center gap-1.5 font-mono text-[11px]">
              <span className="rounded-lg bg-[var(--accent-amber)]/15 px-2 py-1 font-bold text-[var(--accent-amber)]">
                🔥{quizStreak}
              </span>
              <span className="text-[var(--text-muted)]">
                {quizScore.correct}/{quizScore.total}
              </span>
            </div>
          </div>

          <div className="washi-card flex min-h-0 flex-1 flex-col justify-between rounded-3xl p-4 sm:p-7 md:flex-none">
            {/* Compact Prompt */}
            <div className="shrink-0 text-center">
              {quizType === 'cloze' && currentQuizData.cloze ? (
                <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-muted)]/60 p-3.5 text-left">
                  <p className="font-jp text-sm font-bold leading-relaxed text-[var(--text-primary)] sm:text-lg">
                    {currentQuizData.cloze.before}
                    <span className="mx-1 inline-block min-w-[72px] rounded-lg border-2 border-dashed border-[var(--accent-crimson)] bg-[var(--bg-surface)] px-2 text-center text-[var(--accent-crimson)]">
                      {quizPicked ? currentQuizData.cloze.target : '　　'}
                    </span>
                    {currentQuizData.cloze.after}
                  </p>
                  <p className="mt-1.5 text-[11px] text-[var(--text-secondary)]">
                    {currentQuizData.target.exampleKo}
                  </p>
                </div>
              ) : (
                <div className="py-2 sm:py-4">
                  <div className="font-mono text-[10px] text-[var(--text-muted)]">
                    {quizType === 'reading' && '올바른 읽기(히라가나) 선택'}
                    {quizType === 'meaning' && '올바른 한국어 뜻 선택'}
                    {quizType === 'synonym' && '가장 가까운 일본어 유의어(≒) 선택'}
                  </div>
                  <div className="mt-2 font-serifJp text-4xl font-extrabold text-[var(--text-primary)] sm:text-5xl">
                    {currentQuizData.target.word}
                  </div>
                  {quizType === 'meaning' && currentQuizData.target.hasSeparateKana && (
                    <div className="mt-0.5 font-jp text-xs text-[var(--text-muted)]">
                      ({currentQuizData.target.reading})
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* 4 Choices — compact vertical stack on mobile, 2x2 grid on desktop */}
            <div className="my-auto grid grid-cols-1 gap-2 py-2 sm:grid-cols-2 sm:gap-2.5">
              {currentQuizData.choices.map((choice, idx) => {
                const isAnswer = choice.id === currentQuizData.target.id;
                const isSelected = quizPicked === choice.id;
                let styleClass =
                  'border-[var(--border-subtle)] bg-[var(--bg-muted)]/45 active:scale-[0.99] hover:border-[var(--accent-indigo)]';
                if (quizPicked) {
                  if (isAnswer) {
                    styleClass =
                      'border-[var(--accent-jade)] bg-[var(--accent-jade)]/15 text-[var(--accent-jade)]';
                  } else if (isSelected && !isAnswer) {
                    styleClass =
                      'border-[var(--accent-crimson)] bg-[var(--accent-crimson)]/15 text-[var(--accent-crimson)]';
                  } else {
                    styleClass = 'border-[var(--border-subtle)] opacity-40';
                  }
                }

                const label =
                  quizType === 'reading'
                    ? choice.reading
                    : quizType === 'meaning'
                    ? choice.meaning
                    : quizType === 'synonym'
                    ? choice.synonymJa || choice.meaning
                    : choice.word;

                return (
                  <button
                    key={choice.id}
                    type="button"
                    onClick={() => handleQuizPick(choice)}
                    className={`flex items-center gap-2.5 rounded-2xl border-2 px-3.5 py-3 text-left transition ${styleClass}`}
                  >
                    <span className="kbd-cap shrink-0">{idx + 1}</span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-jp text-sm font-bold sm:text-base">{label}</div>
                      {quizPicked && quizType === 'synonym' && choice.synonymKo && (
                        <div className="truncate text-[10px] opacity-80">{choice.synonymKo}</div>
                      )}
                      {quizPicked && quizType === 'cloze' && (
                        <div className="truncate text-[10px] opacity-80">
                          {choice.reading} · {choice.meaning}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Compact Answer Feedback Bar with Mnemonic & Pair Hint */}
            {quizPicked && (
              <div className="shrink-0 space-y-1 rounded-2xl bg-[var(--bg-muted)]/70 px-3.5 py-2.5 text-[11px] leading-snug">
                <div>
                  <span className="font-bold text-[var(--text-primary)]">
                    {currentQuizData.target.word}
                    {currentQuizData.target.hasSeparateKana && `(${currentQuizData.target.reading})`}
                    {' · '}
                    {currentQuizData.target.meaning}
                  </span>
                  {currentQuizData.target.synonymJa && (
                    <span className="ml-1.5 font-bold text-[var(--accent-crimson)]">
                      ≒ {currentQuizData.target.synonymJa}
                    </span>
                  )}
                </div>
                {currentQuizData.target.mnemonic && (
                  <div className="text-[var(--text-secondary)]">
                    <span className="font-bold text-[var(--accent-amber)]">💡 </span>
                    {currentQuizData.target.mnemonic}
                  </div>
                )}
                {currentQuizData.target.pairHint && (
                  <div className="font-semibold text-[var(--accent-crimson)]">
                    ⚡ {currentQuizData.target.pairHint}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Pinned Bottom Next Button on Mobile */}
          {quizPicked && (
            <div className="mt-2.5 shrink-0 safe-bottom md:mt-3 md:pb-0">
              <button
                type="button"
                onClick={nextQuiz}
                className="w-full rounded-2xl bg-[var(--accent-indigo)] py-3.5 text-sm font-extrabold text-white active:scale-[0.99]"
              >
                다음 문제 →
              </button>
            </div>
          )}
        </div>
      )}

      {/* ========== MODE 3: RED-SHEET LIST (internal scroll on mobile) ========== */}
      {mode === 'sheet' && (
        <div className="flex min-h-0 flex-1 flex-col gap-2.5 md:block md:space-y-4">
          <div className="flex shrink-0 flex-col gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 sm:flex-row sm:items-center sm:p-3.5">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setSheetLimit(60);
                }}
                placeholder="한자, 요미가나, 뜻, 유의어 검색..."
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-base)] py-2 pl-9 pr-3 text-xs text-[var(--text-primary)] focus:border-[var(--accent-indigo)] focus:outline-none"
              />
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setHideReading((v) => !v);
                  setPeekedIds({});
                }}
                className={`inline-flex flex-1 items-center justify-center gap-1 rounded-xl px-3 py-2 text-xs font-bold sm:flex-none ${
                  hideReading
                    ? 'bg-[var(--accent-crimson)] text-white'
                    : 'bg-[var(--bg-muted)] text-[var(--text-secondary)]'
                }`}
              >
                {hideReading ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                읽기 가림
              </button>
              <button
                type="button"
                onClick={() => {
                  setHideMeaning((v) => !v);
                  setPeekedIds({});
                }}
                className={`inline-flex flex-1 items-center justify-center gap-1 rounded-xl px-3 py-2 text-xs font-bold sm:flex-none ${
                  hideMeaning
                    ? 'bg-[var(--accent-crimson)] text-white'
                    : 'bg-[var(--bg-muted)] text-[var(--text-secondary)]'
                }`}
              >
                {hideMeaning ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                뜻 가림
              </button>
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto pb-6 md:overflow-visible">
            <div className="mb-2 flex items-center justify-between px-1 font-mono text-[11px] text-[var(--text-muted)]">
              <span className="inline-flex items-center gap-1">
                <BookOpen className="h-3.5 w-3.5 text-[var(--accent-crimson)]" />
                {filteredPool.length}어 (탭해서 확인)
              </span>
              {mistakeCount > 0 && (
                <span className="inline-flex items-center gap-1 text-[var(--accent-crimson)]">
                  <Repeat className="h-3 w-3" />
                  오답 {mistakeCount}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
              {filteredPool.slice(0, sheetLimit).map((item) => {
                const mastery = getMasteryLevel(srsMap[item.id]);
                const isPeeked = Boolean(peekedIds[item.id]);
                return (
                  <div
                    key={item.id}
                    onClick={() => setPeekedIds((p) => ({ ...p, [item.id]: !p[item.id] }))}
                    className="washi-card flex cursor-pointer items-center justify-between gap-3 rounded-2xl px-3.5 py-2.5"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span
                        className={`mt-2 h-2 w-2 shrink-0 rounded-full ${
                          mastery === 'mastered'
                            ? 'bg-[var(--accent-jade)]'
                            : mastery === 'learning'
                            ? 'bg-[var(--accent-amber)]'
                            : 'bg-[var(--border-strong)]'
                        }`}
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-serifJp text-base font-bold text-[var(--text-primary)] sm:text-lg">
                            {item.word}
                          </span>
                          {item.hasSeparateKana && (
                            <span
                              className={`rounded px-1.5 py-0.5 font-jp text-xs ${
                                hideReading && !isPeeked
                                  ? 'bg-[var(--accent-crimson)] text-transparent select-none'
                                  : 'font-semibold text-[var(--accent-crimson)]'
                              }`}
                            >
                              {item.reading}
                            </span>
                          )}
                          {item.freq && (
                            <span className="rounded bg-[var(--accent-crimson)]/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[var(--accent-crimson)]">
                              {item.freq}회
                            </span>
                          )}
                        </div>
                        <div
                          className={`mt-0.5 inline-block rounded text-xs ${
                            hideMeaning && !isPeeked
                              ? 'bg-[var(--accent-crimson)]/85 px-2 text-transparent select-none'
                              : 'text-[var(--text-secondary)]'
                          }`}
                        >
                          {item.meaning}
                          {item.synonymJa && ` ≒ ${item.synonymJa}`}
                        </div>
                        {isPeeked && item.mnemonic && (
                          <div className="mt-1.5 rounded-xl bg-[var(--accent-amber)]/[0.09] px-2.5 py-1.5 text-[11px] leading-snug text-[var(--text-primary)]">
                            <span className="font-bold text-[var(--accent-amber)]">💡 </span>
                            {item.mnemonic}
                            {item.pairHint && (
                              <div className="mt-0.5 font-semibold text-[var(--accent-crimson)]">
                                ⚡ {item.pairHint}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        speakJapanese(item.word, speechRate);
                      }}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-muted)] text-[var(--text-secondary)]"
                    >
                      <Volume2 className="h-4 w-4" />
                    </button>
                  </div>
                );
              })}
            </div>

            {filteredPool.length > sheetLimit && (
              <div className="pt-3 text-center">
                <button
                  type="button"
                  onClick={() => setSheetLimit((n) => n + 80)}
                  className="rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-6 py-2.5 font-mono text-xs font-bold"
                >
                  더 보기 ({sheetLimit} / {filteredPool.length}) ▼
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========== MOBILE SLIDE-UP FILTER & STATS BOTTOM SHEET ========== */}
      {filterSheetOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end bg-black/55 backdrop-blur-xs md:hidden"
          onClick={() => setFilterSheetOpen(false)}
        >
          <div
            className="washi-card max-h-[82dvh] w-full overflow-y-auto rounded-t-3xl p-5 safe-bottom"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[var(--border-strong)]" />
            <div className="flex items-center justify-between pb-3">
              <div>
                <h3 className="text-base font-extrabold">어휘 파트 · 필터 · 학습 현황</h3>
                <p className="font-mono text-[11px] text-[var(--text-muted)]">
                  마스터 {sectionMastered}/{sectionItems.length} · 오늘 {todayReviews}회 복습
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFilterSheetOpen(false)}
                className="rounded-xl bg-[var(--bg-muted)] p-1.5"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 pt-1">
              {/* 4 Sections */}
              <div>
                <div className="mb-1.5 font-mono text-[10px] font-bold text-[var(--text-muted)]">
                  JLPT N1 출제 파트
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleSelectSection('all')}
                    className={`rounded-xl border px-3 py-2 text-left text-xs font-bold ${
                      sectionFilter === 'all'
                        ? 'border-[var(--accent-indigo)] bg-[var(--accent-indigo)] text-white'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-base)]'
                    }`}
                  >
                    전체 ({items.length})
                  </button>
                  {VOCA_SECTIONS.map((s) => (
                    <button
                      key={s.no}
                      type="button"
                      onClick={() => handleSelectSection(s.no)}
                      className={`rounded-xl border px-3 py-2 text-left text-xs font-bold ${
                        sectionFilter === s.no
                          ? 'border-[var(--accent-indigo)] bg-[var(--accent-indigo)] text-white'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-base)]'
                      }`}
                    >
                      {s.shortTitle} ({s.count})
                    </button>
                  ))}
                </div>
              </div>

              {/* Status */}
              <div>
                <div className="mb-1.5 font-mono text-[10px] font-bold text-[var(--text-muted)]">
                  집중 필터
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { id: 'all', label: `전체 (${sectionItems.length})` },
                      { id: 'freq2', label: `🔥 기출 2회 (${freq2Count})` },
                      { id: 'mistakes', label: `🔁 오답 집중 (${mistakeCount})` },
                      { id: 'unmastered', label: `미암기 (${sectionItems.length - sectionMastered})` },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setStatusFilter(f.id)}
                      className={`rounded-xl border px-3 py-2 text-xs font-bold ${
                        statusFilter === f.id
                          ? 'border-[var(--accent-crimson)] bg-[var(--accent-crimson)] text-white'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-base)]'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* 50-Sound Kana */}
              <div>
                <div className="mb-1.5 font-mono text-[10px] font-bold text-[var(--text-muted)]">
                  50음도 행
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setKanaFilter('all')}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-bold ${
                      kanaFilter === 'all'
                        ? 'bg-[var(--accent-indigo)] text-white'
                        : 'bg-[var(--bg-muted)]'
                    }`}
                  >
                    전체
                  </button>
                  {availableKanaRows.map((row) => (
                    <button
                      key={row}
                      type="button"
                      onClick={() => setKanaFilter(row)}
                      className={`rounded-lg px-2.5 py-1.5 font-jp text-xs font-bold ${
                        kanaFilter === row
                          ? 'bg-[var(--accent-crimson)] text-white'
                          : 'bg-[var(--bg-muted)]'
                      }`}
                    >
                      {row}
                    </button>
                  ))}
                </div>
              </div>

              {/* Batch & Options */}
              <div className="flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-bold">묶음:</span>
                  {([5, 10, 20] as const).map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => setBatchSize(sz)}
                      className={`rounded-lg px-2.5 py-1 font-mono text-xs font-bold ${
                        batchSize === sz
                          ? 'bg-[var(--text-primary)] text-[var(--bg-base)]'
                          : 'bg-[var(--bg-muted)]'
                      }`}
                    >
                      {sz}개
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setContextFirst((v) => !v)}
                  className={`rounded-xl border px-3 py-1.5 text-xs font-bold ${
                    contextFirst
                      ? 'border-[var(--accent-indigo)] bg-[var(--accent-indigo)]/15 text-[var(--accent-indigo)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-base)]'
                  }`}
                >
                  예문 먼저 {contextFirst ? 'ON' : 'OFF'}
                </button>
              </div>

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setFilterSheetOpen(false);
                    onOpenImport();
                  }}
                  className="rounded-2xl border border-[var(--border-strong)] px-4 py-3 text-xs font-bold"
                >
                  + 단어 추가
                </button>
                <button
                  type="button"
                  onClick={() => setFilterSheetOpen(false)}
                  className="flex-1 rounded-2xl bg-[var(--accent-indigo)] py-3 text-sm font-extrabold text-white"
                >
                  적용하고 바로 학습 ({filteredPool.length}어)
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
