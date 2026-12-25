import { Film, Music2, Play, Scissors } from "lucide-react";

const BAR_HEIGHTS = Array.from({ length: 52 }, (_, index) => {
  const wave = Math.abs(Math.sin(index * 0.43 + 1.2));
  const envelope = 0.55 + 0.45 * Math.abs(Math.sin(index * 0.11 + 0.4));
  return Math.max(12, Math.round((wave * envelope) * 92));
});

export function HeroVisual() {
  return (
    <div className="hero-visual" aria-hidden="true">
      <div className="hero-glow" />
      <div className="mock-window">
        <div className="mock-titlebar">
          <div className="mock-window-dots">
            <span />
            <span />
            <span />
          </div>
          <div className="mock-titlebar-icons">
            <span className="mock-mini-icon">
              <Film size={13} />
            </span>
            <span className="mock-mini-icon mock-mini-icon-alt">
              <Music2 size={13} />
            </span>
          </div>
        </div>
        <div className="mock-ruler" />
        <div className="mock-stage">
          <div className="mock-waveform">
            {BAR_HEIGHTS.map((height, index) => (
              <span key={index} style={{ height: `${height}%` }} />
            ))}
          </div>
          <div className="mock-range mock-range-keep">
            <span className="mock-range-label">
              <Scissors size={11} />
            </span>
          </div>
          <div className="mock-range mock-range-remove" />
          <div className="mock-range mock-range-selection" />
          <div className="mock-playhead" />
        </div>
        <div className="mock-transport">
          <span className="mock-play">
            <Play size={14} fill="currentColor" />
          </span>
          <span className="mock-transport-line" />
          <span className="mock-transport-line short" />
        </div>
      </div>
      <div className="floating-badge floating-badge-a">
        <Scissors size={17} />
      </div>
      <div className="floating-badge floating-badge-b">
        <Music2 size={17} />
      </div>
      <div className="floating-badge floating-badge-c">
        <Film size={17} />
      </div>
    </div>
  );
}
