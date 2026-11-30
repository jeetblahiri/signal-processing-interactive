import { GraduationCap, Compass, X, Library, SlidersHorizontal, Activity } from 'lucide-react';
import './onboarding.css';

export const welcomeKey = 'phaseform:welcome:v1';

export function Welcome({
  startCourse,
  startTour,
  dismiss,
}: {
  startCourse: () => void;
  startTour: () => void;
  dismiss: () => void;
}) {
  return (
    <section className="welcome panel" aria-label="Welcome to Phaseform">
      <div className="welcome-intro">
        <div className="eyebrow">Welcome to Phaseform</div>
        <h2>Build intuition for signals by experimenting with them.</h2>
        <p>
          Construct signals, transform them and watch the waveforms and spectra respond as you go. The
          guided course explains the theory behind every tool, one experiment at a time.
        </p>
      </div>
      <ol className="welcome-steps" aria-label="How the Studio works">
        <li>
          <span className="welcome-step-icon">
            <Library size={16} />
          </span>
          <span>
            <strong>Pick a signal</strong>
            <small>from the signal library</small>
          </span>
        </li>
        <li>
          <span className="welcome-step-icon">
            <SlidersHorizontal size={16} />
          </span>
          <span>
            <strong>Tune or transform it</strong>
            <small>in the inspector</small>
          </span>
        </li>
        <li>
          <span className="welcome-step-icon">
            <Activity size={16} />
          </span>
          <span>
            <strong>Inspect it</strong>
            <small>in time, frequency and more</small>
          </span>
        </li>
      </ol>
      <div className="welcome-actions">
        <button className="primary" onClick={startCourse}>
          <GraduationCap size={16} />
          Start the guided course
        </button>
        <button className="button" onClick={startTour}>
          <Compass size={16} />
          Take the Studio tour
        </button>
      </div>
      <button className="icon-btn welcome-close" aria-label="Dismiss welcome" onClick={dismiss}>
        <X size={16} />
      </button>
    </section>
  );
}
