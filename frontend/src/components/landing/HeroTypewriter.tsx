import { useEffect, useMemo, useState } from "react";

/** Engaging one-line headlines; last word gets accent (deep green in light, deep blue in dark). */
const PHRASES = [
  "Trusted knowledge, verified by experts!",
  "Answers grounded in real documents!",
  "Knowledge you can trace, trust you can defend!",
  "Ask boldly—every reply cites the proof!",
  "Expert-authored truth, ready to query!",
  "Built for people who read the footnotes!",
  "Your questions, tied to real sources!",
  "Serious research, without the noise!",
  "Stop guessing—start citing!",
  "Curiosity meets rigor, in one search!",
  "Where expertise meets evidence!",
  "Turn scattered docs into clear answers!",
  "Read less noise, find more signal!",
  "The answer is only as good as its sources!",
];

/** Darker than default success/info so the hero accent reads crisp, not pastel. */
const accentClass = "text-emerald-900 dark:text-sky-600";

const TYPE_MS = 36;
const DELETE_MS = 18;
const HOLD_MS = 2700;
const BETWEEN_MS = 420;

function splitLastWord(full: string): { before: string; accent: string } {
  const t = full.trim();
  const i = t.lastIndexOf(" ");
  if (i < 0) return { before: "", accent: t };
  return { before: t.slice(0, i + 1), accent: t.slice(i + 1) };
}

export function HeroTypewriter() {
  const [reduceMotion, setReduceMotion] = useState(false);
  const [phraseIdx, setPhraseIdx] = useState(0);
  const [charCount, setCharCount] = useState(0);
  const [phase, setPhase] = useState<"typing" | "holding" | "deleting">("typing");

  useEffect(() => {
    setReduceMotion(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }, []);

  const phrase = PHRASES[phraseIdx % PHRASES.length];
  const fullLen = phrase.length;
  const { before, accent } = useMemo(() => splitLastWord(phrase), [phrase]);

  useEffect(() => {
    if (reduceMotion) return;

    let id: ReturnType<typeof setTimeout>;

    if (phase === "typing") {
      if (charCount >= fullLen) {
        id = setTimeout(() => setPhase("holding"), 0);
      } else {
        id = setTimeout(() => setCharCount((c) => c + 1), TYPE_MS);
      }
    } else if (phase === "holding") {
      id = setTimeout(() => setPhase("deleting"), HOLD_MS);
    } else if (charCount <= 0) {
      id = setTimeout(() => {
        setPhraseIdx((i) => (i + 1) % PHRASES.length);
        setCharCount(0);
        setPhase("typing");
      }, BETWEEN_MS);
    } else {
      id = setTimeout(() => setCharCount((c) => Math.max(0, c - 1)), DELETE_MS);
    }

    return () => clearTimeout(id);
  }, [reduceMotion, phase, charCount, fullLen]);

  const visible = phrase.slice(0, charCount);
  let showBefore = "";
  let showAccent = "";
  if (charCount <= before.length) {
    showBefore = visible;
  } else {
    showBefore = before;
    showAccent = accent.slice(0, charCount - before.length);
  }

  const showCursor =
    !reduceMotion &&
    ((phase === "typing" && charCount < fullLen) || (phase === "deleting" && charCount > 0));

  if (reduceMotion) {
    const sp = splitLastWord(PHRASES[0]);
    return (
      <h1 className="relative z-10 min-h-[3.25rem] w-full min-w-0 max-w-full text-[1.375rem] font-medium leading-[1.12] tracking-[-0.032em] text-foreground drop-shadow-sm sm:min-h-[3.75rem] sm:text-[1.625rem] md:min-h-[4rem] md:text-[1.875rem] dark:drop-shadow-[0_1px_12px_hsl(0_0%_0%/0.35)] break-words">
        {sp.before}
        <span className={accentClass}>{sp.accent}</span>
      </h1>
    );
  }

  return (
    <h1 className="relative z-10 min-h-[3.25rem] w-full min-w-0 max-w-full text-[1.375rem] font-medium leading-[1.12] tracking-[-0.032em] text-foreground drop-shadow-sm sm:min-h-[3.75rem] sm:text-[1.625rem] md:min-h-[4rem] md:text-[1.875rem] dark:drop-shadow-[0_1px_12px_hsl(0_0%_0%/0.35)] break-words">
      <span className="text-foreground">{showBefore}</span>
      {showAccent.length > 0 ? (
        <span className={accentClass}>{showAccent}</span>
      ) : null}
      {showCursor ? (
        <span className={`ml-0.5 inline-block w-0.5 animate-pulse ${accentClass}`} aria-hidden>
          |
        </span>
      ) : null}
    </h1>
  );
}
