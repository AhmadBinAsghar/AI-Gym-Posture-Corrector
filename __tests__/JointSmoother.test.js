import { createJointSmoother } from '../src/utils/jointSmoother';

const makeRandom = seed => {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
};

const std = values => {
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  return Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length);
};

describe('joint smoother (skeleton shiver)', () => {
  test('a joint held still with +-10px landmark jitter barely moves on screen', () => {
    const random = makeRandom(3);
    const smoother = createJointSmoother();
    const raws = [];
    const xs = [];
    for (let i = 0; i < 90; i++) {
      const x = 140 + (random() - 0.5) * 20;
      raws.push(x);
      xs.push(smoother.smooth({ leftShoulder: { x, y: 100, correct: true } }, i * 66).leftShoulder.x);
    }
    // After settling, the drawn joint shivers well under the raw landmark jitter. This uniform
    // +-10px noise on every frame is harsher than real ML Kit output; the real-data limits are
    // in the recorded-session test below.
    expect(std(xs.slice(15))).toBeLessThan(0.6 * std(raws.slice(15)));
  });

  test('on a recorded live session: follows fast moves closely and still steadies a body at rest', () => {
    const frames = require('./fixtures/live-lunges.json');
    const smoother = createJointSmoother();
    const NAMES = ['leftAnkle', 'rightAnkle', 'leftKnee', 'rightKnee', 'leftWrist', 'rightWrist', 'leftShoulder', 'rightShoulder', 'leftHip', 'rightHip'];
    const prevRaw = {};
    const prevOut = {};
    const lag = [];
    const rawStep = [];
    const outStep = [];
    for (const { t, joints } of frames) {
      const out = smoother.smooth(joints, t);
      for (const k of NAMES) {
        const r = joints[k];
        const p = prevRaw[k];
        if (r && p && t - p.t > 0 && t - p.t < 200) {
          const step = Math.hypot(r.x - p.x, r.y - p.y);
          const speed = step / ((t - p.t) / 1000);
          if (speed > 800) lag.push(Math.hypot(out[k].x - r.x, out[k].y - r.y));
          if (speed < 150 && prevOut[k]) {
            rawStep.push(step);
            outStep.push(Math.hypot(out[k].x - prevOut[k].x, out[k].y - prevOut[k].y));
          }
        }
        if (r) {
          prevRaw[k] = { x: r.x, y: r.y, t };
          prevOut[k] = { x: out[k].x, y: out[k].y };
        }
      }
    }
    const avg = a => a.reduce((s, v) => s + v, 0) / a.length;
    // Measured 12-02: the old setting trailed fast joints by ~28px (felt laggy); now ~12px.
    expect(avg(lag)).toBeLessThan(15);
    // ...while a body at rest still moves on screen clearly less than the raw landmarks (~79%).
    expect(avg(outStep) / avg(rawStep)).toBeLessThan(0.85);
  });

  test('a fast-moving wrist is followed closely, not dragged behind', () => {
    const smoother = createJointSmoother();
    let last;
    // a curl: wrist rises 150px in 400ms at ~15 frames/s
    for (let i = 0; i <= 6; i++) {
      last = smoother.smooth({ leftWrist: { x: 100, y: 270 - 25 * i } }, i * 66).leftWrist;
    }
    expect(Math.abs(last.y - 120)).toBeLessThan(30);
  });

  test('keeps other fields (form colour) and passes missing joints through', () => {
    const smoother = createJointSmoother();
    const out = smoother.smooth({ leftElbow: { x: 1, y: 2, correct: false } }, 0);
    expect(out.leftElbow).toEqual({ x: 1, y: 2, correct: false });
    expect(smoother.smooth({}, 66)).toEqual({});
  });

  test('a joint that reappears after a gap jumps to its new place instead of gliding', () => {
    const smoother = createJointSmoother();
    smoother.smooth({ leftWrist: { x: 0, y: 0 } }, 0);
    const back = smoother.smooth({ leftWrist: { x: 200, y: 200 } }, 1000).leftWrist;
    expect(back).toEqual({ x: 200, y: 200 });
  });
});

describe('steady joints (legs held still in a crunch)', () => {
  // A still knee whose landmark jitters +-20px every frame (as measured live, 12-03).
  const shake = (smoother, name) => {
    const rand = makeRandom(7);
    let prev = null;
    let moved = 0;
    for (let i = 0; i < 150; i++) {
      const p = smoother.smooth({ [name]: { x: 300 + (rand() - 0.5) * 40, y: 200 + (rand() - 0.5) * 40 } }, i * 66)[name];
      if (prev && i > 30) moved += Math.hypot(p.x - prev.x, p.y - prev.y);
      prev = p;
    }
    return moved / 119;
  };

  it('shakes far less than the default filter on a still, jittery joint', () => {
    const normal = shake(createJointSmoother(), 'leftKnee');
    const steady = shake(createJointSmoother({}, ['Knee']), 'leftKnee');
    expect(steady).toBeLessThan(normal * 0.6);
  });

  it('leaves the other joints on the default filter', () => {
    const normal = shake(createJointSmoother(), 'leftShoulder');
    expect(shake(createJointSmoother({}, ['Knee']), 'leftShoulder')).toBeCloseTo(normal, 5);
  });
});
