import { PostureEngine } from '../src/utils/postureEngine';

/**
 * Replays real camera sessions (joint positions logged on-device, one entry per frame) through
 * the posture engine, so tuning changes are checked against actual movement, not only
 * hand-built poses.
 */
const replay = (exercise, frames) => {
  let state = { phase: 'UP' };
  const reps = [];
  const warnings = [];
  for (const { t, joints } of frames) {
    const r = PostureEngine.evaluate(exercise, joints, state, t);
    state = r.nextState;
    if (r.isRepCompleted && r.isTracking !== false) reps.push(t);
    if (r.warning) warnings.push({ t, warning: r.warning });
  }
  return { reps, warnings };
};
const at = ms => {
  const s = ms / 1000;
  return `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${(s % 60).toFixed(1).padStart(4, '0')}`;
};

describe('live replay: lunges (11-29 session)', () => {
  const frames = require('./fixtures/live-lunges.json');
  const { reps, warnings } = replay('Lunges', frames);

  // What the user did, read off the recording: seven real lunges (feet split ~280px), then a
  // squat with the feet together at ~16:00:00 and a single-leg attempt the camera could not read.
  it('counts the seven real lunges', () => {
    expect(reps.map(at)).toEqual([
      '15:58:42.6', '15:58:56.7', '15:59:03.2', '15:59:23.1', '15:59:28.9', '15:59:35.2', '15:59:50.8',
    ]);
  });

  it('does not count the squat done with the feet together, and says why', () => {
    const squat = warnings.filter(w => at(w.t) >= '15:59:59' && at(w.t) <= '16:00:04').map(w => w.warning);
    expect(squat).toContain('Step one foot forward into a lunge 🦵');
  });

  it('raises no false knee or chest warnings on the real lunges', () => {
    const form = warnings.filter(w => /Front knee|chest up/.test(w.warning));
    expect(form).toEqual([]);
  });
});
