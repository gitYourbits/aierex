/**
 * Organic “chewed gum” color wash behind the hero title (blue light / green dark).
 * CSS blobs + slow morph; disabled when prefers-reduced-motion.
 */
export function HeroHeadingBlob() {
  return (
    <div className="landing-hero-blob-shell" aria-hidden>
      <div className="landing-hero-blob landing-hero-blob--1" />
      <div className="landing-hero-blob landing-hero-blob--2" />
      <div className="landing-hero-blob landing-hero-blob--3" />
    </div>
  );
}
