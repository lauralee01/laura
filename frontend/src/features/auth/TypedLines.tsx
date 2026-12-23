import { useEffect, useEffectEvent, useState, useSyncExternalStore } from 'react';

export type TypedLine = { text: string; className: string };

const TYPE_MS = 55;
const FIRST_LINE_START_MS = 900;
const NEXT_LINE_START_MS = 500;
const LINE_PAUSE_MS = 800;
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    (notify) => {
      const mq = window.matchMedia(REDUCED_MOTION_QUERY);
      mq.addEventListener('change', notify);
      return () => mq.removeEventListener('change', notify);
    },
    () => window.matchMedia(REDUCED_MOTION_QUERY).matches,
    () => false,
  );
}

/**
 * Types out Laura's lines one after another as big text on the page.
 * The full text is exposed to screen readers immediately; the typing is
 * visual only. Calls onComplete once everything is on screen.
 */
export function TypedLines({
  lines,
  onComplete,
}: {
  lines: TypedLine[];
  onComplete: () => void;
}) {
  const reduceMotion = usePrefersReducedMotion();
  const [lineIndex, setLineIndex] = useState(0);
  const [count, setCount] = useState(0);
  const handleComplete = useEffectEvent(() => onComplete());

  const allDone = reduceMotion || lineIndex >= lines.length;
  const current = allDone ? null : lines[lineIndex];
  const lineDone = current !== null && count >= current.text.length;

  useEffect(() => {
    if (allDone) {
      const timer = window.setTimeout(handleComplete, reduceMotion ? 0 : 150);
      return () => window.clearTimeout(timer);
    }

    const delay = lineDone
      ? LINE_PAUSE_MS
      : count === 0
        ? lineIndex === 0
          ? FIRST_LINE_START_MS
          : NEXT_LINE_START_MS
        : TYPE_MS;

    const timer = window.setTimeout(() => {
      if (lineDone) {
        setLineIndex((i) => i + 1);
        setCount(0);
      } else {
        setCount((c) => c + 1);
      }
    }, delay);
    return () => window.clearTimeout(timer);
  }, [allDone, lineDone, count, lineIndex, reduceMotion]);

  const skip = () => {
    setLineIndex(lines.length);
    setCount(0);
  };

  const finishedLines = allDone ? lines : lines.slice(0, lineIndex);

  return (
    <div>
      <h1 className="sr-only">{lines.map((l) => l.text).join(' ')}</h1>

      <div aria-hidden="true">
        {finishedLines.map((line) => (
          <p key={line.text} className={line.className}>
            {line.text}
          </p>
        ))}
        {current ? (
          <p className={current.className}>
            {current.text.slice(0, count)}
            <span className="ml-1 inline-block h-[0.85em] w-[0.12em] translate-y-[0.08em] rounded-sm bg-accent animate-pulse" />
          </p>
        ) : null}
      </div>

      {!allDone && (lineIndex > 0 || count > 0) ? (
        <button
          type="button"
          onClick={skip}
          className="mt-4 cursor-pointer text-xs text-ink-muted transition hover:text-ink"
        >
          Skip
        </button>
      ) : null}
    </div>
  );
}
