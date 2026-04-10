import { LandingStarfield } from "@/components/landing/LandingStarfield";

type Props = { isDark: boolean };

/**
 * Public landing: starfield under theme wash — blue `info` in light, green `success` in dark.
 */
export function AmbientLandingBackground({ isDark }: Props) {
  return (
    <div
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
      aria-hidden
    >
      <LandingStarfield isDark={isDark} />
      <div className="landing-ambient-mesh absolute inset-0" />
      <div className="landing-ambient-hero-wash absolute inset-0" />
      <div className="landing-ambient-orb landing-ambient-orb-a absolute -left-[28%] -top-[32%] h-[72vmin] w-[72vmin] rounded-full blur-[100px]" />
      <div className="landing-ambient-orb landing-ambient-orb-b absolute -right-[22%] top-[5%] h-[62vmin] w-[62vmin] rounded-full blur-[100px]" />
      <div className="landing-ambient-orb landing-ambient-orb-b landing-ambient-orb-floor absolute left-[5%] -bottom-[38%] h-[58vmin] w-[58vmin] rounded-full blur-[100px]" />
      <div className="landing-ambient-edge landing-ambient-edge-t absolute inset-x-0 top-0 h-[2px]" />
      <div className="landing-ambient-edge landing-ambient-edge-b absolute inset-x-0 bottom-0 h-[2px]" />
    </div>
  );
}
