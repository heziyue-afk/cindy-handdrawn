import type { RunningIndicatorPhase } from './lib/runningIndicatorPhase';
import './handdrawnStatus.css';

type InkPhase = RunningIndicatorPhase | 'queued' | 'reconnecting';

// Each entry follows the pen's travel, from the silhouette to the small finishing marks.
const strokes: Record<InkPhase, readonly string[]> = {
  thinking: [
    'M5.5 5.7C9 2.7 16.8 3.2 19.3 7.4C22.5 13.2 16 16.5 9.5 15.2L5 18.8L5.8 14C2.4 12.2 2.6 8.4 5.5 5.7Z',
    'M7.7 9.8l.35-.15m3.5-.4l.4-.1m3.3-.35l.35-.1',
  ],
  writing: [
    'M5.6 15.4L6.9 11.3L16 2.8Q16.9 2 18 3.1L20.1 5.4Q20.8 6.2 19.7 7.2L10.4 15.8L5.4 17.5Z',
    'M14.9 4.1l4.1 4M6.9 11.5l3.4 3.9',
    'M3 20.2Q7.4 18.5 11 19.8T20.9 19',
  ],
  searching: ['M14.1 4.6C6.5 1.8 1.5 9.7 6.2 14.4C10.3 18.6 18.2 13.7 16.1 7.6Q15.6 5.6 14.1 4.6Z', 'M14.4 14.1l6.1 6'],
  editing: ['M14.3 3.1L5.7 4Q4.2 4 4.4 6L5.1 20.2L17.2 19.4L17 15.6', 'M11.1 14.2l1-3.6 6.6-6.4 2.7 2.6-6.8 6.5-3.5.9Z'],
  tool: ['M19.8 4.5l-3.3 3.2-2.6-.7-.5-2.5 3-2.6C10.9 1.9 9 6.2 10.4 10.1L3.9 16.7C1.7 19.4 4.9 22 7 19.8L13.7 13C18.6 14.2 21.9 9.6 19.8 4.5Z'],
  image: ['M3.7 5.5L19.3 4.1L20.6 18.5L4.6 19.8Z', 'M5.1 16.6l4-5 3.2 2.7 3.3-4.6 4.2 5.2', 'M8.2 8.9l.6-.2'],
  delegating: ['M4.2 12.5l4.7-.3q2-.1 3-2.8l1.3-3q.7-1.5 3-1.6l3.1-.2m-3-2.2 3.2 2.1-2.4 3', 'M9.8 12.1q2.3.3 3.5 3.7t5.8 3.2m-2.2-2.5 2.7 2.6-3.1 2'],
  compacting: ['M3.2 5.9l8.2-3 9.1 2.2-8.5 3.4Z', 'M4.1 11.1l8.1 2.3 7.6-3.3', 'M4.7 16.2l7.8 2.5 7.1-3.2'],
  background: ['M7.7 4.7l11.6-.9 1 11.2-3.5.4', 'M3.6 8.9l11.8-.9 1 11.2-11.8 1Z', 'M7.4 12.6l2.1 1.5-1.9 1.9m3.5-.1 2-.2'],
  waiting: ['M5.1 4.2l13.2-.7M6.7 4.5c.2 4.1 1.9 5.1 5.3 7.2-3.8 2.9-5.1 4.4-4.8 7.8m9.8-15.4c.3 3.4-1.4 5.5-4.9 7.8 3.2 2 5.2 4.4 5.3 7.2', 'M5.7 20.1l13.8-.8'],
  queued: ['M4.5 6.2l14-.9M4.9 11.6l10.3-.6M5.3 17l6.8-.5'],
  reconnecting: ['M4.6 9.7c2.3-6.8 10.9-8.5 15-2.2m.1-4.1.2 4.5-4.3-.6', 'M19.5 14c-2 6.7-10.9 8.3-15.1 2.2m.1 4.3-.3-4.5 4.1.4'],
  done: ['M3.8 12.4Q6.6 14.7 9.1 18C12.6 13 16 8.8 20.3 5'],
};

export function HanddrawnStatusMark({ phase, still }: { phase: InkPhase; still: boolean }) {
  return (
    <svg className="handdrawn-status-mark" data-phase={phase} data-still={still}
      width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <g key={phase}>
        {strokes[phase].map(d => <path key={d} d={d} pathLength="1" />)}
      </g>
    </svg>
  );
}
