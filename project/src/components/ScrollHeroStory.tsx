import { useEffect, useRef, useState } from 'react';

export interface HeroStage {
  image: string;
  headline: string;
  subline?: string;
}

interface Props {
  stages: HeroStage[];
  onExplore: () => void;
  onQuote: () => void;
}

export default function ScrollHeroStory({ stages, onExplore, onQuote }: Props) {
  const trackRef = useRef<HTMLElement | null>(null);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    let raf = 0;

    const measure = () => {
      const el = trackRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const total = Math.max(el.offsetHeight - window.innerHeight, 1);
      const p = Math.min(1, Math.max(0, -rect.top / total));
      setProgress(p);
    };

    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(measure);
    };

    measure();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, []);

  const count = Math.max(stages.length, 1);
  const activeIdx = Math.min(count - 1, Math.floor(progress * count));
  const activeStage = stages[activeIdx] ?? stages[0];

  return (
    <section
      ref={trackRef}
      className="showcase-story-track bg-[#141517]"
      style={{ height: `${count * 115}vh` }}
    >
      <div className="showcase-story-sticky">
        {stages.map((stage, i) => {
          const start = i / count;
          const end = (i + 1) / count;
          const localT = Math.min(1, Math.max(0, (progress - start) / (end - start || 1)));
          const visible = i === 0 || progress >= start;
          const revealPct = i === 0 ? 0 : Math.max(0, (1 - localT) * 100);
          const scale = 1.08 - localT * 0.08;

          return (
            <div
              key={`${stage.image}-${i}`}
              className="absolute inset-0 will-change-transform"
              style={{
                zIndex: i + 1,
                opacity: visible ? 1 : 0,
                clipPath: `inset(${revealPct}% 0% 0% 0%)`,
              }}
            >
              <img
                src={stage.image}
                alt={stage.headline}
                className="h-full w-full object-cover"
                style={{ transform: `scale(${scale})` }}
              />
            </div>
          );
        })}

        <div className="pointer-events-none absolute inset-0 z-20 bg-gradient-to-b from-black/45 via-black/35 to-black/75" />

        <div className="relative z-30 mx-auto flex h-full max-w-5xl flex-col items-center justify-center px-4 text-center">
          <p className="mb-3 text-xs font-medium uppercase tracking-[0.26em] text-amber-300">
            0{activeIdx + 1} / 0{count}
          </p>
          <h1
            key={activeIdx}
            className="text-4xl font-semibold tracking-tight text-white drop-shadow-sm sm:text-6xl lg:text-7xl"
          >
            {activeStage?.headline}
          </h1>
          {activeStage?.subline && (
            <p className="mt-4 max-w-xl text-sm text-white/85 sm:text-lg">
              {activeStage.subline}
            </p>
          )}

          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <button
              onClick={onExplore}
              className="rounded-full bg-[#F6F5F2] px-6 py-3 text-sm font-medium text-[#111315] hover:bg-white"
            >
              Explore Projects
            </button>
            <button
              onClick={onQuote}
              className="rounded-full border border-white/40 bg-black/30 px-6 py-3 text-sm font-medium text-white backdrop-blur-sm hover:bg-white/15"
            >
              Get an Estimate
            </button>
          </div>
        </div>

        <div className="pointer-events-none absolute bottom-6 left-1/2 z-30 flex w-[min(420px,86vw)] -translate-x-1/2 items-center gap-3">
          <span className="text-[11px] uppercase tracking-[0.2em] text-white/75">Scroll</span>
          <div className="h-[2px] flex-1 overflow-hidden rounded-full bg-white/25">
            <div
              className="h-full bg-amber-300"
              style={{ width: `${Math.round(progress * 100)}%` }}
            />
          </div>
        </div>
      </div>
    </section>
  );
}