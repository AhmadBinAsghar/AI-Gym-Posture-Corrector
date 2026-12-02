/**
 * Steadies the drawn skeleton. ML Kit's landmarks jitter by 10-20px from frame to frame even
 * on a body standing still (measured on-device: a resting shoulder read x = 129, 150, 137,
 * 132 within a second), and drawing them raw made the skeleton visibly shiver.
 *
 * Each joint coordinate goes through a One Euro filter (Casiez et al., 2012): a low-pass
 * filter whose cutoff rises with the joint's speed, so a still joint is smoothed hard while
 * a fast-moving one (a wrist mid-curl) follows with almost no lag.
 *
 * Display only: the PostureEngine still scores the raw landmarks.
 */

const DEFAULTS = {
  // Live squats: 0.6 Hz / 0.007 left the knee up to 31px behind on fast moves (felt slow).
  // 1.0 / 0.01 cuts that to 24px (avg 6.7 -> 5.0px) and still passes the hold-still shiver
  // test; 0.015 and up let the jitter through again.
  minCutoff: 1.0, // Hz: smoothing for a joint at rest; lower = steadier but laggier
  // How quickly the cutoff opens up with speed (px/s). Higher let the jitter itself (~150px/s
  // of frame-to-frame noise) count as motion and pass straight through.
  // Replayed on recorded jumping jacks and lunges (12-02): 0.01 with a 1 Hz speed estimate
  // left a fast-moving joint ~28px behind the body (the skeleton felt laggy in jacks); the
  // speed estimate only caught up after the limb had already moved. 0.02 with a 3 Hz speed
  // estimate cuts that to ~12px, while shiver at rest went from 66% to 70% of the raw
  // landmark jitter (0.03 -> 9px but 72%). See __tests__/JointSmoother.test.js.
  beta: 0.02,
  dCutoff: 3.0, // Hz: smoothing of the speed estimate itself
  resetAfterMs: 400, // a joint unseen for this long starts afresh instead of gliding back
};

// For joints that should stay still during an exercise (the legs in a crunch, the feet in a
// bridge). There, ML Kit's jitter is as fast as real movement, so the speed-adaptive filter
// above lets it through: live (12-03) lying still for a crunch, the knees and feet jumped
// 13-23px per logged frame (up to 50-60) while the shoulders moved 5px, and the drawn legs
// shook. Replayed on that session this cuts the leg shiver to ~35% of raw (default: ~72%);
// the cost is a short lag (~0.5s) when those joints really do move, e.g. sliding the feet out.
const STEADY = { minCutoff: 0.3, beta: 0.002 };

const alpha = (cutoffHz, dtSec) => {
  const tau = 1 / (2 * Math.PI * cutoffHz);
  return 1 / (1 + tau / dtSec);
};

const createAxisFilter = opts => {
  let prev = null; // { x, dx, t }
  return {
    filter(value, tMs) {
      if (!prev || tMs - prev.t > opts.resetAfterMs || tMs <= prev.t) {
        prev = { x: value, dx: 0, t: tMs };
        return value;
      }
      const dt = (tMs - prev.t) / 1000;
      const rawDx = (value - prev.x) / dt;
      const dx = prev.dx + alpha(opts.dCutoff, dt) * (rawDx - prev.dx);
      const cutoff = opts.minCutoff + opts.beta * Math.abs(dx);
      const x = prev.x + alpha(cutoff, dt) * (value - prev.x);
      prev = { x, dx, t: tMs };
      return x;
    },
  };
};

/**
 * steadyJoints: joint-name endings (e.g. 'Knee', 'Ankle') smoothed with the STEADY settings,
 * for joints the exercise keeps still. Every other joint uses `options` over the defaults.
 */
export const createJointSmoother = (options = {}, steadyJoints = []) => {
  const opts = { ...DEFAULTS, ...options };
  const steadyOpts = { ...opts, ...STEADY };
  const isSteady = name => steadyJoints.some(end => name.toLowerCase().endsWith(end.toLowerCase()));
  const filters = {};

  return {
    /** Returns a copy of `joints` with smoothed x/y; every other field is kept as-is. */
    smooth(joints, tMs) {
      if (!joints) return joints;
      const out = {};
      for (const name of Object.keys(joints)) {
        const j = joints[name];
        if (!j || typeof j.x !== 'number' || typeof j.y !== 'number') {
          out[name] = j;
          continue;
        }
        if (!filters[name]) {
          const o = isSteady(name) ? steadyOpts : opts;
          filters[name] = { x: createAxisFilter(o), y: createAxisFilter(o) };
        }
        out[name] = { ...j, x: filters[name].x.filter(j.x, tMs), y: filters[name].y.filter(j.y, tMs) };
      }
      return out;
    },
  };
};
