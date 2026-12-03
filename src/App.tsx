import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Brain,
  Gauge,
  Moon,
  Plus,
  ScrollText,
  Sun,
} from 'lucide-react';
import { INITIAL_GRAMMAR, INITIAL_VOCA, VocaItem } from './data/n1Data';
import {
  getMasteryLevel,
  loadSrsMap,
  reviewCard,
  saveSrsMap,
  SrsMap,
  SrsRating,
} from './utils/srs';
import { VocaStudyStudio } from './components/VocaStudyStudio';
import { GrammarStudyStudio } from './components/GrammarStudyStudio';
import { BulkImportModal } from './components/BulkImportModal';

const CUSTOM_VOCA_KEY = 'kotoba_n1_custom_voca_v1';

export function App() {
  const [theme, setTheme] = useState<'washi' | 'sumi'>('washi');
  const [section, setSection] = useState<'voca' | 'grammar'>('voca');
  const [speechRate, setSpeechRate] = useState<0.75 | 1.0>(1.0);
  const [importOpen, setImportOpen] = useState(false);

  const [customVoca, setCustomVoca] = useState<VocaItem[]>(() => {
    try {
      const raw = localStorage.getItem(CUSTOM_VOCA_KEY);
      return raw ? (JSON.parse(raw) as VocaItem[]) : [];
    } catch {
      return [];
    }
  });

  const [srsMap, setSrsMap] = useState<SrsMap>(() => loadSrsMap());
  const [todayReviews, setTodayReviews] = useState(0);

  const allVoca = useMemo(() => [...INITIAL_VOCA, ...customVoca], [customVoca]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'washi' ? '#f6f3eb' : '#0d0f14');
    }
  }, [theme]);

  const handleRate = (id: string, rating: SrsRating) => {
    setSrsMap((prev) => {
      const updated = {
        ...prev,
        [id]: reviewCard(prev[id], id, rating),
      };
      saveSrsMap(updated);
      return updated;
    });
    setTodayReviews((c) => c + 1);
  };

  const handleAddVoca = (added: VocaItem[]) => {
    setCustomVoca((prev) => {
      const next = [...prev, ...added];
      try {
        localStorage.setItem(CUSTOM_VOCA_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const stats = useMemo(() => {
    const vocaMastered = allVoca.filter((v) => getMasteryLevel(srsMap[v.id]) === 'mastered').length;
    const grammarMastered = INITIAL_GRAMMAR.filter(
      (g) => getMasteryLevel(srsMap[g.id]) === 'mastered'
    ).length;
    const learningCount = [...allVoca, ...INITIAL_GRAMMAR].filter(
      (x) => getMasteryLevel(srsMap[x.id]) === 'learning'
    ).length;
    return { vocaMastered, grammarMastered, learningCount };
  }, [allVoca, srsMap]);

  return (
    <div className="flex h-[100dvh] flex-col overflow-hidden md:block md:h-auto md:min-h-screen md:overflow-visible md:pb-20">
      {/* Sticky Header: Compact App Bar on Mobile, Editorial Header on Desktop */}
      <header className="shrink-0 border-b border-[var(--border-subtle)] bg-[var(--bg-base)]/95 backdrop-blur-md safe-top md:sticky md:top-0 md:z-30 md:pt-0">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-3 py-2 sm:px-6 md:py-3">
          {/* Left Brand */}
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--accent-crimson)] font-serifJp text-sm font-extrabold text-white shadow-sm md:h-9 md:w-9 md:text-base">
              N1
            </span>
            <div className="hidden md:block">
              <div className="font-mono text-xs font-extrabold tracking-wider text-[var(--text-primary)]">
                KOTOBA.N1
              </div>
              <div className="text-[11px] text-[var(--text-muted)]">
                간격반복(SRS) · 능동회상 · 문맥 클로즈
              </div>
            </div>
          </div>

          {/* Mobile Inline Domain Switcher right inside Top Bar (saves vertical space!) */}
          <div className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5 md:hidden">
            <button
              type="button"
              onClick={() => setSection('voca')}
              className={`rounded-lg px-3 py-1 text-xs font-extrabold transition ${
                section === 'voca'
                  ? 'bg-[var(--accent-indigo)] text-white shadow-xs'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              어휘 {allVoca.length}
            </button>
            <button
              type="button"
              onClick={() => setSection('grammar')}
              className={`rounded-lg px-3 py-1 text-xs font-extrabold transition ${
                section === 'grammar'
                  ? 'bg-[var(--accent-crimson)] text-white shadow-xs'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              문법 {INITIAL_GRAMMAR.length}
            </button>
          </div>

          {/* Right Quick Actions */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => setSpeechRate((r) => (r === 1.0 ? 0.75 : 1.0))}
              className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1.5 font-mono text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] sm:px-2.5 sm:text-xs"
              title="일본어 TTS 재생 속도"
            >
              <Gauge className="h-3.5 w-3.5 text-[var(--accent-indigo)]" />
              <span>{speechRate === 1.0 ? '1×' : '0.75×'}</span>
            </button>

            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="hidden items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-bold text-[var(--text-primary)] hover:border-[var(--accent-indigo)] md:inline-flex"
            >
              <Plus className="h-3.5 w-3.5 text-[var(--accent-crimson)]" />
              단어 추가
            </button>

            <button
              type="button"
              onClick={() => setTheme((t) => (t === 'washi' ? 'sumi' : 'washi'))}
              className="flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
              title="화지 라이트 / 먹색 야간 모드 전환"
              aria-label="Toggle theme"
            >
              {theme === 'washi' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4 text-amber-400" />}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Stage: flex-1 min-h-0 zero-scroll on Mobile, spacious editorial on Desktop */}
      <main className="mx-auto flex min-h-0 w-full max-w-5xl flex-1 flex-col px-3 pt-2.5 sm:px-6 md:block md:pt-8">
        {/* Desktop Mastery Strip (hidden on mobile; shown inside mobile filter sheet instead) */}
        <div className="mb-6 hidden grid-cols-4 gap-3 md:grid">
          <div className="washi-card rounded-2xl p-3.5">
            <div className="font-mono text-[10px] text-[var(--text-muted)]">VOCA MASTERY</div>
            <div className="mt-1 text-xl font-extrabold text-[var(--accent-indigo)]">
              {stats.vocaMastered}{' '}
              <span className="text-xs font-normal text-[var(--text-muted)]">/ {allVoca.length}</span>
            </div>
          </div>
          <div className="washi-card rounded-2xl p-3.5">
            <div className="font-mono text-[10px] text-[var(--text-muted)]">GRAMMAR MASTERY</div>
            <div className="mt-1 text-xl font-extrabold text-[var(--accent-crimson)]">
              {stats.grammarMastered}{' '}
              <span className="text-xs font-normal text-[var(--text-muted)]">
                / {INITIAL_GRAMMAR.length}
              </span>
            </div>
          </div>
          <div className="washi-card rounded-2xl p-3.5">
            <div className="font-mono text-[10px] text-[var(--text-muted)]">IN PROGRESS (SRS)</div>
            <div className="mt-1 text-xl font-extrabold text-[var(--accent-amber)]">
              {stats.learningCount}개
            </div>
          </div>
          <div className="washi-card rounded-2xl p-3.5">
            <div className="font-mono text-[10px] text-[var(--text-muted)]">TODAY REVIEWS</div>
            <div className="mt-1 flex items-center gap-1.5 text-xl font-extrabold text-[var(--accent-jade)]">
              <Brain className="h-4 w-4" />
              {todayReviews}회
            </div>
          </div>
        </div>

        {/* Desktop Primary Domain Switcher */}
        <div className="mb-6 hidden grid-cols-2 gap-3 md:grid">
          <button
            type="button"
            onClick={() => setSection('voca')}
            className={`flex items-center justify-between rounded-2xl border-2 px-5 py-3.5 text-left transition ${
              section === 'voca'
                ? 'border-[var(--accent-indigo)] bg-[var(--accent-indigo)] text-white shadow-lg'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--border-strong)]'
            }`}
          >
            <div className="flex items-center gap-3">
              <BookOpen className="h-5 w-5 shrink-0" />
              <div>
                <div className="text-base font-extrabold">언어지식 · 문자·어휘 (4파트)</div>
                <div className="text-[11px] opacity-80">
                  한자읽기 · 문맥규정 · 유의표현 · 용법 전체 수록
                </div>
              </div>
            </div>
            <span className="font-mono text-xs font-bold">{allVoca.length.toLocaleString()}어</span>
          </button>

          <button
            type="button"
            onClick={() => setSection('grammar')}
            className={`flex items-center justify-between rounded-2xl border-2 px-5 py-3.5 text-left transition ${
              section === 'grammar'
                ? 'border-[var(--accent-crimson)] bg-[var(--accent-crimson)] text-white shadow-lg'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--border-strong)]'
            }`}
          >
            <div className="flex items-center gap-3">
              <ScrollText className="h-5 w-5 shrink-0" />
              <div>
                <div className="text-base font-extrabold">N1 필수문법 100</div>
                <div className="text-[11px] opacity-80">
                  001~100 전체 · 교재 원문 예문 185개 · SRS &amp; 4지선다
                </div>
              </div>
            </div>
            <span className="font-mono text-xs font-bold">{INITIAL_GRAMMAR.length}패턴</span>
          </button>
        </div>

        {/* Active Study Studio */}
        {section === 'voca' ? (
          <VocaStudyStudio
            items={allVoca}
            srsMap={srsMap}
            onRate={handleRate}
            speechRate={speechRate}
            onOpenImport={() => setImportOpen(true)}
            todayReviews={todayReviews}
          />
        ) : (
          <GrammarStudyStudio
            items={INITIAL_GRAMMAR}
            srsMap={srsMap}
            onRate={handleRate}
            speechRate={speechRate}
          />
        )}
      </main>

      <BulkImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onAddVoca={handleAddVoca}
      />
    </div>
  );
}

export default App;
