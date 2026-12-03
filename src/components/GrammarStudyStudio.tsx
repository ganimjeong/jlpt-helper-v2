import React, { useEffect, useMemo, useState } from 'react';
import {
  BookMarked,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  HelpCircle,
  Lightbulb,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Volume2,
  X,
  Zap,
} from 'lucide-react';
import { GrammarItem } from '../data/n1Data';
import { formatNextDue, getMasteryLevel, SrsMap, SrsRating } from '../utils/srs';
import { speakJapanese } from '../utils/tts';
import { useCardSwipe, vibrateLight } from '../hooks/useCardSwipe';
import { RubyText } from './RubyText';

interface Props {
  items: GrammarItem[];
  srsMap: SrsMap;
  onRate: (id: string, rating: SrsRating) => void;
  speechRate: 0.75 | 1.0;
}

type GrammarMode = 'recall' | 'quiz' | 'list';
type GrammarQuizType = 'exampleToPattern' | 'patternToMeaning';

const CHAPTERS = Array.from({ length: 10 }, (_, idx) => ({
  id: idx + 1,
  start: idx * 10 + 1,
  end: (idx + 1) * 10,
  label: `${String(idx * 10 + 1).padStart(3, '0')}–${String((idx + 1) * 10).padStart(3, '0')}`,
}));

export const GrammarStudyStudio: React.FC<Props> = ({
  items,
  srsMap,
  onRate,
  speechRate,
}) => {
  const [mode, setMode] = useState<GrammarMode>('recall');
  const [chapter, setChapter] = useState<number>(0);
  const [onlyUnmastered, setOnlyUnmastered] = useState(false);
  const [showFurigana, setShowFurigana] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);

  // SRS Recall state
  const [queue, setQueue] = useState<GrammarItem[]>([]);
  const [revealed, setRevealed] = useState(false);
  const [hintStep, setHintStep] = useState<0 | 1 | 2>(0);
  const [doneCount, setDoneCount] = useState(0);

  const cycleHint = () => {
    vibrateLight(8);
    setHintStep((s) => (s === 0 ? 1 : s === 1 ? 2 : 0));
  };

  // Quiz state
  const [quizType, setQuizType] = useState<GrammarQuizType>('exampleToPattern');
  const [quizSeed, setQuizSeed] = useState(0);
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [showHintKo, setShowHintKo] = useState(false);
  const [streak, setStreak] = useState(0);
  const [score, setScore] = useState({ correct: 0, total: 0 });

  // List Red-Sheet toggles
  const [hideMeaning, setHideMeaning] = useState(false);
  const [hideKorean, setHideKorean] = useState(false);
  const [peeked, setPeeked] = useState<Record<string, boolean>>({});

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((g) => {
      if (chapter > 0) {
        const start = (chapter - 1) * 10 + 1;
        const end = chapter * 10;
        if (g.no < start || g.no > end) return false;
      }
      if (onlyUnmastered && getMasteryLevel(srsMap[g.id]) === 'mastered') return false;
      if (mode === 'list' && q) {
        const exText = g.examples.map((e) => `${e.ja} ${e.ko}`).join(' ');
        const hay = `${g.number} ${g.patternRaw} ${g.meaningRaw} ${g.kana ?? ''} ${exText}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, chapter, onlyUnmastered, srsMap, mode, searchQuery]);

  const startBatch = () => {
    const now = Date.now();
    const sorted = [...filteredItems].sort((a, b) => {
      const ra = srsMap[a.id];
      const rb = srsMap[b.id];
      const sa = ra ? (ra.dueAt <= now ? -100 : 100) - ra.lapses * 20 : -50;
      const sb = rb ? (rb.dueAt <= now ? -100 : 100) - rb.lapses * 20 : -50;
      return sa - sb;
    });
    setQueue(sorted.slice(0, 5));
    setRevealed(false);
    setHintStep(0);
    setDoneCount(0);
  };

  useEffect(() => {
    startBatch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapter, onlyUnmastered, items.length]);

  const currentCard = queue[0] ?? null;

  const handleRateCard = (rating: SrsRating) => {
    if (!currentCard) return;
    vibrateLight(rating === 'again' ? 20 : 12);
    onRate(currentCard.id, rating);
    setQueue((prev) => {
      const [head, ...rest] = prev;
      if (rating === 'again') {
        const next = [...rest];
        next.splice(Math.min(2, rest.length), 0, head);
        return next;
      }
      setDoneCount((c) => c + 1);
      return rest;
    });
    setRevealed(false);
    setHintStep(0);
  };

  // Mobile Swipe Hook for Grammar Card
  const { bindSwipe, cardStyle, activeIntent } = useCardSwipe({
    enabled: Boolean(currentCard && revealed),
    onTap: () => {
      if (!currentCard) return;
      if (!revealed) {
        setRevealed(true);
        if (currentCard.examples[0]) speakJapanese(currentCard.examples[0].ja, speechRate);
      } else if (currentCard.examples[0]) {
        speakJapanese(currentCard.examples[0].ja, speechRate);
      }
    },
    onSwipeLeft: () => handleRateCard('again'),
    onSwipeRight: () => handleRateCard('good'),
    onSwipeUp: () => handleRateCard('easy'),
    onSwipeDown: () => {
      if (currentCard?.examples[0]) speakJapanese(currentCard.examples[0].ja, speechRate);
    },
  });

  const quizPool = useMemo(() => {
    const base = filteredItems.length >= 4 ? filteredItems : items;
    if (quizType === 'exampleToPattern') {
      const valid = base.filter((g) => g.examples.length > 0);
      return valid.length >= 4 ? valid : items.filter((g) => g.examples.length > 0);
    }
    return base;
  }, [filteredItems, items, quizType]);

  const currentQuiz = useMemo(() => {
    if (quizPool.length < 4) return null;
    const target = quizPool[(quizSeed * 7 + 1) % quizPool.length];
    const patternExamples = target.examples.filter((e) => e.jpAnnotated?.includes('**'));
    const candidateExamples = patternExamples.length > 0 ? patternExamples : target.examples;
    const ex = candidateExamples[quizSeed % Math.max(1, candidateExamples.length)];
    const others = quizPool.filter((g) => g.id !== target.id);
    const distractors: GrammarItem[] = [];
    const stride = Math.max(1, Math.floor(others.length / 5));
    for (let i = 0; i < others.length && distractors.length < 3; i++) {
      const cand = others[(quizSeed * 11 + i * stride + i) % others.length];
      if (!distractors.some((d) => d.id === cand.id)) distractors.push(cand);
    }
    const choices = [target, ...distractors].sort(
      (a, b) => ((a.no + quizSeed * 3) % 13) - ((b.no + quizSeed * 3) % 13)
    );
    return { target, example: ex, choices };
  }, [quizPool, quizSeed]);

  const handleQuizPick = (choice: GrammarItem) => {
    if (!currentQuiz || pickedId) return;
    vibrateLight(12);
    setPickedId(choice.id);
    const ok = choice.id === currentQuiz.target.id;
    if (currentQuiz.example) speakJapanese(currentQuiz.example.ja, speechRate);
    setScore((s) => ({ correct: s.correct + (ok ? 1 : 0), total: s.total + 1 }));
    setStreak((st) => (ok ? st + 1 : 0));
    onRate(currentQuiz.target.id, ok ? 'good' : 'again');
  };

  const nextQuiz = () => {
    vibrateLight(8);
    setPickedId(null);
    setShowHintKo(false);
    setQuizSeed((s) => s + 1);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (mode === 'recall' && currentCard) {
        if (e.code === 'Space') {
          e.preventDefault();
          setRevealed((r) => !r);
        } else if (e.key.toLowerCase() === 'e' && currentCard.examples[0]) {
          speakJapanese(currentCard.examples[0].ja, speechRate);
        } else if (e.key.toLowerCase() === 'h' && !revealed) {
          cycleHint();
        } else if (revealed) {
          if (e.key === '1') handleRateCard('again');
          if (e.key === '2') handleRateCard('hard');
          if (e.key === '3') handleRateCard('good');
          if (e.key === '4') handleRateCard('easy');
        }
      } else if (mode === 'quiz' && currentQuiz) {
        if (!pickedId && ['1', '2', '3', '4'].includes(e.key)) {
          const ch = currentQuiz.choices[Number(e.key) - 1];
          if (ch) handleQuizPick(ch);
        } else if (pickedId && (e.key === 'Enter' || e.code === 'Space')) {
          e.preventDefault();
          nextQuiz();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, currentCard, revealed, currentQuiz, pickedId, speechRate]);

  const chapterLabel = chapter === 0 ? '전체 100' : CHAPTERS[chapter - 1].label;

  return (
    <div className="flex h-full min-h-0 flex-col md:block md:h-auto md:space-y-5">
      {/* ========== DESKTOP CONTROLS ========== */}
      <div className="hidden space-y-4 md:block">
        <div className="flex items-center justify-between gap-3">
          <div className="inline-flex gap-1 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1">
            {(
              [
                { id: 'recall', label: '5패턴 집중 SRS', icon: <Sparkles className="h-3.5 w-3.5" /> },
                { id: 'quiz', label: '실전 예문 4지선다', icon: <Zap className="h-3.5 w-3.5" /> },
                { id: 'list', label: '필수문법 100 전체', icon: <BookMarked className="h-3.5 w-3.5" /> },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setMode(t.id)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                  mode === t.id
                    ? 'bg-[var(--accent-crimson)] text-white shadow'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {t.icon}
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowFurigana((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 font-mono text-xs font-semibold transition ${
                showFurigana
                  ? 'border-[var(--accent-indigo)] bg-[var(--accent-indigo)]/12 text-[var(--accent-indigo)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
              }`}
            >
              {showFurigana ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
              후리가나 {showFurigana ? 'ON' : 'OFF'}
            </button>
            <button
              type="button"
              onClick={() => setOnlyUnmastered((v) => !v)}
              className={`rounded-xl border px-3 py-1.5 font-mono text-xs font-semibold transition ${
                onlyUnmastered
                  ? 'border-[var(--accent-crimson)] bg-[var(--accent-crimson)] text-white'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
              }`}
            >
              미암기 문법만 {onlyUnmastered ? 'ON' : 'OFF'}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setChapter(0)}
            className={`rounded-lg px-2.5 py-1 font-mono text-[11px] font-bold ${
              chapter === 0
                ? 'bg-[var(--text-primary)] text-[var(--bg-base)]'
                : 'bg-[var(--bg-muted)] text-[var(--text-secondary)]'
            }`}
          >
            전체 100
          </button>
          {CHAPTERS.map((ch) => (
            <button
              key={ch.id}
              type="button"
              onClick={() => setChapter(ch.id)}
              className={`rounded-lg border px-2.5 py-1 font-mono text-[11px] font-semibold ${
                chapter === ch.id
                  ? 'border-[var(--accent-crimson)] bg-[var(--accent-crimson)] text-white'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
              }`}
            >
              {ch.label}
            </button>
          ))}
        </div>
      </div>

      {/* ========== MOBILE COMPACT 1-ROW CONTROL BAR ========== */}
      <div className="mb-2 flex shrink-0 items-center justify-between gap-2 md:hidden">
        <div className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5">
          {(
            [
              { id: 'recall', label: '암기' },
              { id: 'quiz', label: '퀴즈' },
              { id: 'list', label: '100목록' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setMode(t.id)}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-extrabold transition ${
                mode === t.id
                  ? 'bg-[var(--accent-crimson)] text-white'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowFurigana((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-xl border px-2 py-1.5 font-jp text-[11px] font-bold transition ${
              showFurigana
                ? 'border-[var(--accent-indigo)] bg-[var(--accent-indigo)]/12 text-[var(--accent-indigo)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)]'
            }`}
            title="예문 후리가나 ON/OFF"
          >
            ふり
          </button>
          <button
            type="button"
            onClick={() => setFilterSheetOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-bold text-[var(--text-primary)]"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--accent-crimson)]" />
            <span>{chapterLabel}</span>
            {onlyUnmastered && <span className="text-[10px] text-[var(--accent-crimson)]">·미암기</span>}
          </button>
        </div>
      </div>

      {/* ========== MODE 1: ZERO-SCROLL SWIPEABLE GRAMMAR RECALL ========== */}
      {mode === 'recall' && (
        <div className="flex min-h-0 flex-1 flex-col md:mx-auto md:max-w-2xl md:flex-none">
          <div className="mb-2 flex shrink-0 items-center justify-between gap-2 font-mono text-[11px] text-[var(--text-muted)]">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--bg-muted)] md:hidden">
              <div
                className="h-full rounded-full bg-[var(--accent-crimson)] transition-all"
                style={{
                  width: `${Math.min(100, Math.round((doneCount / Math.max(1, doneCount + queue.length)) * 100))}%`,
                }}
              />
            </div>
            <span className="hidden md:inline">범위: {chapterLabel}</span>
            <span className="shrink-0">
              남음 <strong className="text-[var(--text-primary)]">{queue.length}</strong> · 완료{' '}
              <strong className="text-[var(--accent-jade)]">{doneCount}</strong>
            </span>
          </div>

          {!currentCard ? (
            <div className="washi-card flex flex-1 flex-col items-center justify-center rounded-3xl p-8 text-center md:py-12">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--accent-jade)]/15 text-[var(--accent-jade)]">
                <Check className="h-7 w-7" />
              </div>
              <h3 className="mt-4 text-xl font-extrabold sm:text-2xl">문법 라운드 완료!</h3>
              <p className="mt-2 text-xs text-[var(--text-secondary)] sm:text-sm">
                다음 5개 패턴으로 넘어가거나 예문 4지선다 퀴즈로 실전 감각을 다지세요.
              </p>
              <div className="mt-6 flex flex-wrap justify-center gap-2.5">
                <button
                  type="button"
                  onClick={startBatch}
                  className="inline-flex items-center gap-2 rounded-2xl bg-[var(--accent-crimson)] px-5 py-3 text-sm font-bold text-white"
                >
                  <RotateCcw className="h-4 w-4" />
                  다음 5패턴 시작
                </button>
                <button
                  type="button"
                  onClick={() => setMode('quiz')}
                  className="inline-flex items-center gap-2 rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-5 py-3 text-sm font-bold"
                >
                  <Zap className="h-4 w-4 text-[var(--accent-crimson)]" />
                  예문 퀴즈
                </button>
              </div>
            </div>
          ) : (
            <>
              <div
                {...bindSwipe}
                style={cardStyle}
                className="washi-card relative flex min-h-0 flex-1 select-none flex-col justify-between overflow-hidden rounded-3xl p-5 touch-none md:min-h-[430px] md:flex-none md:cursor-pointer md:p-8 md:touch-auto"
              >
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
                      {activeIntent === 'up' && '↑ 완벽 체화'}
                      {activeIntent === 'down' && '🔊 예문 듣기'}
                    </div>
                  </div>
                )}

                <div className="flex shrink-0 items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="rounded-lg bg-[var(--text-primary)] px-2 py-0.5 font-mono text-xs font-extrabold text-[var(--bg-base)]">
                      No.{currentCard.number}
                    </span>
                    {currentCard.note && (
                      <span className="rounded-lg bg-[var(--accent-amber)]/15 px-2 py-0.5 text-[11px] font-bold text-[var(--accent-amber)]">
                        ({currentCard.note})
                      </span>
                    )}
                    <span className="hidden rounded-lg bg-[var(--bg-muted)] px-2 py-0.5 font-mono text-[10px] text-[var(--text-muted)] sm:inline">
                      {formatNextDue(srsMap[currentCard.id])}
                    </span>
                  </div>

                  {currentCard.examples[0] && (
                    <button
                      type="button"
                      onClick={() => speakJapanese(currentCard.examples[0].ja, speechRate)}
                      className="inline-flex items-center gap-1 rounded-xl bg-[var(--bg-muted)] px-2.5 py-1.5 font-mono text-xs font-semibold text-[var(--accent-indigo)]"
                    >
                      <Volume2 className="h-4 w-4" />
                      <span className="hidden md:inline">예문</span>
                      <span className="kbd-cap hidden md:inline-flex">E</span>
                    </button>
                  )}
                </div>

                {/* Inner Content */}
                <div className="my-auto flex min-h-0 flex-col justify-center overflow-y-auto py-3 no-scrollbar">
                  <div className="space-y-1.5 text-center">
                    {currentCard.patterns.map((p) => (
                      <div
                        key={p.form}
                        className="font-jp text-xl font-extrabold leading-snug text-[var(--accent-crimson)] sm:text-3xl"
                      >
                        {p.form}
                      </div>
                    ))}
                    {currentCard.kana && (
                      <div className="font-jp text-xs text-[var(--text-muted)]">
                        {currentCard.kana}
                      </div>
                    )}
                  </div>

                  {!revealed ? (
                    <div className="mt-4 space-y-2.5">
                      <p className="text-center text-xs text-[var(--text-muted)]">
                        <span className="md:hidden">카드를 탭하면 뜻과 교재 원문 예문이 나옵니다</span>
                        <span className="hidden md:inline">
                          한국어 뜻과 접속을 떠올린 뒤 클릭하거나 <span className="kbd-cap">Space</span> · 힌트{' '}
                          <span className="kbd-cap">H</span>
                        </span>
                      </p>

                      {hintStep >= 1 && (
                        <div className="mx-auto max-w-md space-y-1.5 text-left">
                          {currentCard.connection && (
                            <div className="rounded-2xl border border-[var(--accent-indigo)]/30 bg-[var(--accent-indigo)]/[0.08] px-3.5 py-2 text-xs leading-relaxed">
                              <span className="font-mono text-[10px] font-bold text-[var(--accent-indigo)]">
                                접속 공식:
                              </span>
                              <div className="mt-0.5 font-jp font-semibold text-[var(--text-primary)]">
                                {currentCard.connection}
                              </div>
                            </div>
                          )}
                          {hintStep >= 2 && currentCard.nuanceTip && (
                            <div className="rounded-2xl border border-[var(--accent-amber)]/35 bg-[var(--accent-amber)]/10 px-3.5 py-2 text-xs leading-relaxed text-[var(--text-primary)]">
                              <span className="font-bold text-[var(--accent-amber)]">💡 뉘앙스 힌트: </span>
                              {currentCard.nuanceTip}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="mt-4 space-y-2.5 text-left">
                      <div className="space-y-1 rounded-2xl border border-[var(--accent-crimson)]/25 bg-[var(--accent-crimson)]/[0.06] px-3.5 py-2.5">
                        {currentCard.patterns.map((p) => (
                          <div key={p.form} className="text-xs sm:text-sm">
                            <span className="font-jp font-bold text-[var(--accent-crimson)]">
                              {p.form}
                            </span>
                            <span className="mx-1.5 text-[var(--text-muted)]">→</span>
                            <span className="font-extrabold text-[var(--text-primary)]">
                              {p.meaning}
                            </span>
                          </div>
                        ))}
                      </div>

                      {(currentCard.connection || currentCard.nuanceTip) && (
                        <div className="space-y-1.5 rounded-2xl border border-[var(--accent-amber)]/30 bg-[var(--accent-amber)]/[0.07] px-3.5 py-2.5 text-xs leading-relaxed">
                          {currentCard.connection && (
                            <div>
                              <span className="font-mono text-[10px] font-bold text-[var(--accent-indigo)]">
                                접속 공식{' '}
                              </span>
                              <span className="font-jp font-semibold text-[var(--text-primary)]">
                                {currentCard.connection}
                              </span>
                            </div>
                          )}
                          {currentCard.nuanceTip && (
                            <p className="text-[var(--text-primary)]">
                              <span className="font-bold text-[var(--accent-amber)]">✨ 포인트: </span>
                              {currentCard.nuanceTip}
                            </p>
                          )}
                        </div>
                      )}

                      {currentCard.examples.map((ex, idx) => (
                        <div
                          key={idx}
                          className="flex items-start justify-between gap-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-muted)]/55 px-3.5 py-2.5"
                        >
                          <div>
                            <div className="text-xs font-bold text-[var(--text-primary)] sm:text-sm">
                              <RubyText
                                text={ex.jpAnnotated || ex.ja}
                                showFurigana={showFurigana}
                              />
                            </div>
                            <p className="mt-0.5 text-[11px] leading-relaxed text-[var(--text-secondary)] sm:text-xs">
                              {ex.ko}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => speakJapanese(ex.ja, speechRate)}
                            className="shrink-0 rounded-lg bg-[var(--bg-surface)] p-1.5 text-[var(--accent-indigo)]"
                          >
                            <Volume2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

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
                    <span>탭: 정답 확인 · ↓ 아래로 스와이프: 예문 듣기</span>
                  )}
                </div>
              </div>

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
                        if (currentCard.examples[0]) {
                          speakJapanese(currentCard.examples[0].ja, speechRate);
                        }
                      }}
                      className="flex-1 rounded-2xl bg-[var(--text-primary)] py-3.5 text-sm font-extrabold text-[var(--bg-base)] active:scale-[0.99]"
                    >
                      뜻 · 원문 예문 확인 <span className="hidden md:inline">(Space)</span>
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
                    <button
                      type="button"
                      onClick={() => handleRateCard('again')}
                      className="rounded-2xl border border-[var(--accent-crimson)]/45 bg-[var(--accent-crimson)]/12 py-3 text-center active:scale-95 hover:bg-[var(--accent-crimson)] hover:text-white"
                    >
                      <div className="text-xs font-extrabold sm:text-sm">다시</div>
                      <div className="font-mono text-[9px] opacity-80">즉시</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRateCard('hard')}
                      className="rounded-2xl border border-[var(--accent-amber)]/45 bg-[var(--accent-amber)]/12 py-3 text-center active:scale-95 hover:bg-[var(--accent-amber)] hover:text-white"
                    >
                      <div className="text-xs font-extrabold sm:text-sm">어려움</div>
                      <div className="font-mono text-[9px] opacity-80">10분</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRateCard('good')}
                      className="rounded-2xl border border-[var(--accent-indigo)]/45 bg-[var(--accent-indigo)]/12 py-3 text-center active:scale-95 hover:bg-[var(--accent-indigo)] hover:text-white"
                    >
                      <div className="text-xs font-extrabold sm:text-sm">알겠음</div>
                      <div className="font-mono text-[9px] opacity-80">1~3일</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRateCard('easy')}
                      className="rounded-2xl border border-[var(--accent-jade)]/45 bg-[var(--accent-jade)]/12 py-3 text-center active:scale-95 hover:bg-[var(--accent-jade)] hover:text-white"
                    >
                      <div className="text-xs font-extrabold sm:text-sm">완벽</div>
                      <div className="font-mono text-[9px] opacity-80">4일+</div>
                    </button>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* ========== MODE 2: ZERO-SCROLL THUMB-ZONE GRAMMAR QUIZ ========== */}
      {mode === 'quiz' && currentQuiz && (
        <div className="flex min-h-0 flex-1 flex-col md:mx-auto md:max-w-2xl md:flex-none">
          <div className="mb-2 flex shrink-0 items-center justify-between gap-2">
            <div className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5">
              <button
                type="button"
                onClick={() => {
                  setQuizType('exampleToPattern');
                  setPickedId(null);
                }}
                className={`rounded-lg px-2.5 py-1 text-xs font-bold ${
                  quizType === 'exampleToPattern'
                    ? 'bg-[var(--accent-crimson)] text-white'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                예문→문형
              </button>
              <button
                type="button"
                onClick={() => {
                  setQuizType('patternToMeaning');
                  setPickedId(null);
                }}
                className={`rounded-lg px-2.5 py-1 text-xs font-bold ${
                  quizType === 'patternToMeaning'
                    ? 'bg-[var(--accent-crimson)] text-white'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                문형→뜻
              </button>
            </div>

            <div className="flex items-center gap-1.5 font-mono text-[11px]">
              <span className="rounded-lg bg-[var(--accent-amber)]/15 px-2 py-1 font-bold text-[var(--accent-amber)]">
                🔥{streak}
              </span>
              <span className="text-[var(--text-muted)]">
                {score.correct}/{score.total}
              </span>
            </div>
          </div>

          <div className="washi-card flex min-h-0 flex-1 flex-col justify-between rounded-3xl p-4 sm:p-7 md:flex-none">
            {quizType === 'exampleToPattern' && currentQuiz.example ? (
              <div className="shrink-0">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] text-[var(--text-muted)]">
                    이 예문에 쓰인 N1 문법은?
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowHintKo((v) => !v)}
                    className="inline-flex items-center gap-1 rounded-lg bg-[var(--bg-muted)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)]"
                  >
                    <HelpCircle className="h-3 w-3" />
                    해석 힌트
                  </button>
                </div>
                <div className="mt-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-muted)]/60 p-3.5">
                  <div className="text-sm font-bold text-[var(--text-primary)] sm:text-lg">
                    <RubyText
                      text={
                        pickedId
                          ? currentQuiz.example.jpAnnotated || currentQuiz.example.ja
                          : (currentQuiz.example.jpAnnotated || currentQuiz.example.ja).replace(/\*\*/g, '')
                      }
                      showFurigana={showFurigana}
                    />
                  </div>
                  {(showHintKo || pickedId) && (
                    <p className="mt-1.5 text-[11px] text-[var(--text-secondary)] sm:text-xs">
                      {currentQuiz.example.ko}
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <div className="shrink-0 py-3 text-center">
                <div className="font-mono text-[10px] text-[var(--text-muted)]">
                  올바른 한국어 뜻을 고르세요
                </div>
                <div className="mt-2 font-jp text-2xl font-extrabold text-[var(--accent-crimson)] sm:text-3xl">
                  {currentQuiz.target.patterns[0].form}
                </div>
              </div>
            )}

            <div className="my-auto grid grid-cols-1 gap-2 py-2">
              {currentQuiz.choices.map((ch, idx) => {
                const isAnswer = ch.id === currentQuiz.target.id;
                const isSelected = pickedId === ch.id;
                let cls =
                  'border-[var(--border-subtle)] bg-[var(--bg-surface)] active:scale-[0.99] hover:border-[var(--accent-indigo)]';
                if (pickedId) {
                  if (isAnswer) {
                    cls =
                      'border-[var(--accent-jade)] bg-[var(--accent-jade)]/15 text-[var(--accent-jade)]';
                  } else if (isSelected && !isAnswer) {
                    cls =
                      'border-[var(--accent-crimson)] bg-[var(--accent-crimson)]/15 text-[var(--accent-crimson)]';
                  } else {
                    cls = 'border-[var(--border-subtle)] opacity-40';
                  }
                }

                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => handleQuizPick(ch)}
                    className={`flex items-start gap-2.5 rounded-2xl border-2 px-3.5 py-2.5 text-left transition sm:py-3 ${cls}`}
                  >
                    <span className="kbd-cap mt-0.5 shrink-0">{idx + 1}</span>
                    <div className="min-w-0">
                      <div className="line-clamp-2 font-jp text-xs font-bold sm:text-sm">
                        {quizType === 'exampleToPattern'
                          ? `[${ch.number}] ${ch.patterns[0].form}`
                          : ch.meaningRaw}
                      </div>
                      {quizType === 'exampleToPattern' && pickedId && (
                        <div className="truncate text-[10px] opacity-85">{ch.meaningRaw}</div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            {pickedId && (
              <div className="shrink-0 space-y-1 rounded-2xl bg-[var(--bg-muted)]/70 px-3.5 py-2.5 text-[11px] leading-snug">
                <span className="inline-flex items-center gap-1 font-bold text-[var(--accent-crimson)]">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  No.{currentQuiz.target.number} · {currentQuiz.target.meaningRaw}
                </span>
                {currentQuiz.target.connection && (
                  <div className="font-jp text-[var(--text-primary)]">
                    <span className="font-sans font-bold text-[var(--accent-indigo)]">접속: </span>
                    {currentQuiz.target.connection}
                  </div>
                )}
                {currentQuiz.target.nuanceTip && (
                  <div className="text-[var(--text-secondary)]">
                    <span className="font-bold text-[var(--accent-amber)]">✨ </span>
                    {currentQuiz.target.nuanceTip}
                  </div>
                )}
              </div>
            )}
          </div>

          {pickedId && (
            <div className="mt-2.5 shrink-0 safe-bottom md:mt-3 md:pb-0">
              <button
                type="button"
                onClick={nextQuiz}
                className="w-full rounded-2xl bg-[var(--accent-crimson)] py-3.5 text-sm font-extrabold text-white"
              >
                다음 문제 →
              </button>
            </div>
          )}
        </div>
      )}

      {/* ========== MODE 3: 100-GRAMMAR LIST (internal scroll on mobile) ========== */}
      {mode === 'list' && (
        <div className="flex min-h-0 flex-1 flex-col gap-2.5 md:block md:space-y-4">
          <div className="flex shrink-0 flex-col gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 sm:flex-row sm:items-center sm:p-3.5">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="문법 번호, 패턴, 뜻, 예문 검색..."
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-base)] py-2 pl-9 pr-3 text-xs text-[var(--text-primary)] focus:border-[var(--accent-crimson)] focus:outline-none"
              />
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setHideMeaning((v) => !v);
                  setPeeked({});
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
              <button
                type="button"
                onClick={() => {
                  setHideKorean((v) => !v);
                  setPeeked({});
                }}
                className={`inline-flex flex-1 items-center justify-center gap-1 rounded-xl px-3 py-2 text-xs font-bold sm:flex-none ${
                  hideKorean
                    ? 'bg-[var(--accent-crimson)] text-white'
                    : 'bg-[var(--bg-muted)] text-[var(--text-secondary)]'
                }`}
              >
                {hideKorean ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                해석 가림
              </button>
            </div>
          </div>

          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pb-6 md:overflow-visible">
            {filteredItems.map((g) => {
              const mastery = getMasteryLevel(srsMap[g.id]);
              const isPeeked = Boolean(peeked[g.id]);
              return (
                <article
                  key={g.id}
                  onClick={() => setPeeked((p) => ({ ...p, [g.id]: !p[g.id] }))}
                  className="washi-card cursor-pointer rounded-3xl p-4 sm:p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[var(--border-subtle)] pb-2.5">
                    <div className="flex items-start gap-2.5">
                      <span className="mt-0.5 rounded-lg bg-[var(--text-primary)] px-2 py-0.5 font-mono text-xs font-extrabold text-[var(--bg-base)]">
                        {g.number}
                      </span>
                      <div className="space-y-1">
                        {g.patterns.map((p) => (
                          <div key={p.form} className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                            <span className="font-jp text-sm font-extrabold text-[var(--accent-crimson)] sm:text-base">
                              {p.form}
                            </span>
                            <span
                              className={`rounded text-xs font-bold ${
                                hideMeaning && !isPeeked
                                  ? 'bg-[var(--accent-crimson)] px-2 text-transparent select-none'
                                  : 'text-[var(--text-primary)]'
                              }`}
                            >
                              {p.meaning}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                    <span
                      className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                        mastery === 'mastered'
                          ? 'bg-[var(--accent-jade)]/15 text-[var(--accent-jade)]'
                          : 'bg-[var(--bg-muted)] text-[var(--text-muted)]'
                      }`}
                    >
                      {formatNextDue(srsMap[g.id])}
                    </span>
                  </div>

                  {(g.connection || g.nuanceTip) && (
                    <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {g.connection && (
                        <div className="rounded-2xl bg-[var(--bg-muted)]/60 px-3 py-2 text-xs">
                          <div className="font-mono text-[10px] font-bold text-[var(--accent-indigo)]">
                            접속 공식 (CONNECTION)
                          </div>
                          <p className="mt-0.5 font-jp font-semibold leading-relaxed text-[var(--text-primary)]">
                            {g.connection}
                          </p>
                        </div>
                      )}
                      {g.nuanceTip && (
                        <div className="rounded-2xl border border-[var(--accent-amber)]/25 bg-[var(--accent-amber)]/[0.07] px-3 py-2 text-xs">
                          <div className="flex items-center gap-1 font-mono text-[10px] font-bold text-[var(--accent-amber)]">
                            <Sparkles className="h-3 w-3" />
                            핵심 뉘앙스 &amp; 시험 포인트
                          </div>
                          <p className="mt-0.5 leading-relaxed text-[var(--text-primary)]">
                            {g.nuanceTip}
                          </p>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="mt-2.5 space-y-2">
                    {g.examples.map((ex, i) => (
                      <div
                        key={i}
                        className="flex items-start justify-between gap-2.5 rounded-2xl bg-[var(--bg-muted)]/45 p-3"
                      >
                        <div>
                          <div className="text-xs font-medium text-[var(--text-primary)] sm:text-sm">
                            <RubyText
                              text={ex.jpAnnotated || ex.ja}
                              showFurigana={showFurigana}
                            />
                          </div>
                          <p
                            className={`mt-0.5 inline-block rounded text-[11px] ${
                              hideKorean && !isPeeked
                                ? 'bg-[var(--accent-crimson)]/80 px-2 text-transparent select-none'
                                : 'text-[var(--text-secondary)]'
                            }`}
                          >
                            {ex.ko}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            speakJapanese(ex.ja, speechRate);
                          }}
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--bg-surface)] text-[var(--accent-indigo)]"
                        >
                          <Volume2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}

      {/* ========== MOBILE CHAPTER FILTER BOTTOM SHEET ========== */}
      {filterSheetOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end bg-black/55 backdrop-blur-xs md:hidden"
          onClick={() => setFilterSheetOpen(false)}
        >
          <div
            className="washi-card w-full rounded-t-3xl p-5 safe-bottom"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[var(--border-strong)]" />
            <div className="flex items-center justify-between pb-3">
              <h3 className="text-base font-extrabold">N1 필수문법 챕터 선택</h3>
              <button
                type="button"
                onClick={() => setFilterSheetOpen(false)}
                className="rounded-xl bg-[var(--bg-muted)] p-1.5"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setChapter(0)}
                className={`rounded-xl py-2.5 font-mono text-xs font-bold ${
                  chapter === 0
                    ? 'bg-[var(--text-primary)] text-[var(--bg-base)]'
                    : 'bg-[var(--bg-muted)]'
                }`}
              >
                전체 100
              </button>
              {CHAPTERS.map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => setChapter(ch.id)}
                  className={`rounded-xl border py-2.5 font-mono text-xs font-bold ${
                    chapter === ch.id
                      ? 'border-[var(--accent-crimson)] bg-[var(--accent-crimson)] text-white'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-base)]'
                  }`}
                >
                  {ch.label}
                </button>
              ))}
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setShowFurigana((v) => !v)}
                className={`rounded-2xl border px-3.5 py-3 text-xs font-bold ${
                  showFurigana
                    ? 'border-[var(--accent-indigo)] bg-[var(--accent-indigo)]/15 text-[var(--accent-indigo)]'
                    : 'border-[var(--border-strong)]'
                }`}
              >
                후리가나 {showFurigana ? 'ON' : 'OFF'}
              </button>
              <button
                type="button"
                onClick={() => setOnlyUnmastered((v) => !v)}
                className={`rounded-2xl border px-3.5 py-3 text-xs font-bold ${
                  onlyUnmastered
                    ? 'border-[var(--accent-crimson)] bg-[var(--accent-crimson)]/15 text-[var(--accent-crimson)]'
                    : 'border-[var(--border-strong)]'
                }`}
              >
                미암기만 {onlyUnmastered ? 'ON' : 'OFF'}
              </button>
              <button
                type="button"
                onClick={() => setFilterSheetOpen(false)}
                className="flex-1 rounded-2xl bg-[var(--accent-crimson)] py-3 text-sm font-extrabold text-white"
              >
                적용 ({filteredItems.length}패턴)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
