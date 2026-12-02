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

describe('live replay: jumping jacks (12-02 session)', () => {
  // Two stretches of the session: walking into place (21:05), then sets of jacks with a wide
  // stance, one-foot steps and jumps with the feet together mixed in (21:09-21:13).
  const frames = require('./fixtures/live-jumping-jacks.json');
  const walkIn = replay('Jumping Jacks', frames.filter(f => at(f.t) < '21:06'));
  const sets = replay('Jumping Jacks', frames.filter(f => at(f.t) > '21:09'));
  const repsBetween = (r, a, b) => r.reps.map(at).filter(x => x >= a && x <= b);
  const warned = (r, a, b) => r.warnings.some(w => at(w.t) >= a && at(w.t) <= b && w.warning.startsWith('Jump your feet'));

  it('does not count walking into position', () => {
    expect(walkIn.reps).toEqual([]);
  });

  it('counts real jacks, including ones whose wide moment narrowed the shoulders', () => {
    expect(repsBetween(sets, '21:09:45', '21:09:47')).toHaveLength(1);
    expect(repsBetween(sets, '21:11:47', '21:11:58')).toHaveLength(5);
  });

  it('does not count a wide stance held for seconds, or one-foot steps', () => {
    expect(repsBetween(sets, '21:10:24', '21:10:40')).toEqual([]);
    expect(repsBetween(sets, '21:11:30', '21:11:38')).toEqual([]);
  });

  it('warns about each jump with the feet together', () => {
    expect(warned(sets, '21:12:05.5', '21:12:08')).toBe(true);
    expect(warned(sets, '21:12:23.5', '21:12:26')).toBe(true);
    expect(warned(sets, '21:12:26.2', '21:12:28.5')).toBe(true);
  });

  it('never warns during real jacks', () => {
    expect(sets.warnings.filter(w => at(w.t) >= '21:11:47' && at(w.t) <= '21:11:59')).toEqual([]);
  });
});

describe('live replay: jumping jacks, second session (12-02, 21:30)', () => {
  // Getting up into position, four real jacks, then standing and sliding the feet apart.
  const { reps } = replay('Jumping Jacks', require('./fixtures/live-jumping-jacks-2.json'));
  const counted = reps.map(at);

  it('does not count getting up into position', () => {
    expect(counted.filter(x => x < '21:30:40')).toEqual([]);
  });

  it('does not count sliding the feet apart without jumping', () => {
    expect(counted.filter(x => x >= '21:30:59' && x <= '21:31:02')).toEqual([]);
  });

  it('counts the four real jacks', () => {
    expect(counted).toHaveLength(4);
  });
});

describe('live replay: glute bridges (12-02 session)', () => {
  // Five real bridges (the fourth held long, then arched and with the feet slid away while up),
  // a bridge with the feet far from the hips, and the legs slid out straight and back with the
  // hips on the floor three times.
  const { reps, warnings } = replay('Glute Bridges', require('./fixtures/live-glute-bridges.json'));
  const counted = reps.map(at);
  const warnedBetween = (a, b, text) => warnings.some(w => at(w.t) >= a && at(w.t) <= b && w.warning.startsWith(text));

  it('counts the five real bridges, the long hold once', () => {
    expect(counted).toHaveLength(5);
  });

  it('does not count sliding the legs out and back with the hips on the floor', () => {
    expect(counted.filter(x => x > '21:45:55' && x < '21:46:30')).toEqual([]);
    expect(counted.filter(x => x > '21:46:43' && x < '21:47:00')).toEqual([]);
  });

  it('warns about a bridge with the feet too far, and about arching, without counting them extra', () => {
    expect(warnedBetween('21:45:21', '21:45:25', 'Bring your feet closer')).toBe(true);
    expect(warnedBetween('21:47:04', '21:47:09', "Don't over-arch")).toBe(true);
    expect(counted.filter(x => x >= '21:45:20' && x <= '21:45:35')).toEqual([]);
  });
});

describe('live replay: glute bridges, second session (12-02, 21:54)', () => {
  // Lying down, a twist with the hips on the floor, a bridge pushed above the straight line,
  // then a normal bridge.
  const { reps, warnings } = replay('Glute Bridges', require('./fixtures/live-glute-bridges-2.json'));
  const between = (a, b) => warnings.filter(w => at(w.t) >= a && at(w.t) <= b).map(w => w.warning);

  it('counts both bridges', () => {
    expect(reps).toHaveLength(2);
  });

  it('does not count a roll with the hips on the floor, or rolling over to get up, as a twist', () => {
    // Twists are judged during a bridge only: these cost the user accuracy for no form fault.
    expect(between('21:54:24.5', '21:54:26.5').some(w => /don't twist/.test(w))).toBe(false);
    expect(between('21:54:52.5', '21:54:55').some(w => /don't twist/.test(w))).toBe(false);
  });

  it('holds the over-arch warning through the high bridge (it used to flicker and never show)', () => {
    const high = warnings.filter(w => at(w.t) >= '21:54:38.3' && at(w.t) <= '21:54:42.4');
    expect(high.length).toBeGreaterThan(10);
    expect(high.every(w => /over-arch/.test(w.warning))).toBe(true);
  });

  it('says nothing during the normal bridge', () => {
    expect(between('21:54:47', '21:54:52')).toEqual([]);
  });
});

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

describe('live replay: crunches (12-02 and 12-03 sessions)', () => {
  // 12-02, first: crunches with the feet slid away between them, then a full sit-up at 23:17:23.
  const first = replay('Crunches', require('./fixtures/live-crunches.json'));
  // 12-02, second: small back-to-back lifts, the feet slid away at 23:25:12-19.
  const second = replay('Crunches', require('./fixtures/live-crunches-2.json'));
  // 12-03: four full crunches (02:52:28-02:52:42), then 20s staying half-up and pulsing a few
  // degrees, a sit-up (02:53:09), and four small lifts (02:53:21-02:53:33).
  const third = replay('Crunches', require('./fixtures/live-crunches-3.json'));
  // 12-03, later: lying still with the knees bent (the leg landmarks jittering), the feet slid
  // away (03:16:12-19), seven full crunches (03:16:38-03:16:56), then a sit-up (03:17:38).
  const fourth = replay('Crunches', require('./fixtures/live-crunches-4.json'));
  // 12-03, logged at full frame rate: 17 crunches (head +14 to +22, shoulders +4 to +11), the
  // smallest one +14/+4, and the feet slid away at 03:32:03-08.
  const fifth = replay('Crunches', require('./fixtures/live-crunches-5.json'));
  const repsBetween = (r, a, b) => r.reps.map(at).filter(x => x >= a && x <= b);
  const warnedWith = (r, a, b, start) =>
    r.warnings.filter(w => at(w.t) >= a && at(w.t) <= b && w.warning.startsWith(start));

  it('counts each full crunch once', () => {
    // the fourth lift here (02:52:41) went to shoulders +31 deg: flagged as sitting up instead
    expect(repsBetween(third, '02:52:28', '02:52:40')).toHaveLength(3);
    // (a 9th lift at 03:16:56.6 was not lowered again before the next: not counted)
    expect(repsBetween(fourth, '03:16:38', '03:16:57')).toHaveLength(7);
    // every lift past the line (head +12, shoulders +4), the smallest +14/+4 included
    expect(repsBetween(fifth, '03:31:10', '03:32:22')).toHaveLength(18);
    expect(warnedWith(fifth, '03:32:03', '03:32:08', 'Keep your knees')).not.toHaveLength(0);
  });

  it('does not flash the knee warning from leg-landmark jitter while lying still', () => {
    expect(warnedWith(fourth, '03:15:49', '03:16:11.5', 'Keep your knees')).toEqual([]);
    expect(warnedWith(fourth, '03:16:20', '03:16:37', 'Keep your knees')).toEqual([]);
    expect(warnedWith(fourth, '03:16:12', '03:16:19', 'Keep your knees')).not.toHaveLength(0);
  });

  it('does not count pulsing while staying half-up, and says to lie back down', () => {
    expect(repsBetween(third, '02:52:44', '02:53:20')).toEqual([]);
    expect(warnedWith(third, '02:52:44', '02:53:09', 'Lower your shoulders')).not.toHaveLength(0);
  });

  it('counts lifts past the line and says "lift higher" for the one below it', () => {
    // 02:53:21 (+14) and 02:53:29 (+15) pass the +12 line; 02:53:24 (+9) does not
    expect(repsBetween(third, '02:53:20', '02:53:36')).toHaveLength(2);
    expect(warnedWith(third, '02:53:23', '02:53:27', 'Lift your head')).not.toHaveLength(0);
  });

  it('flags a full sit-up and does not count it', () => {
    expect(warnedWith(third, '02:53:09', '02:53:11', "Don't sit all the way up")).not.toHaveLength(0);
    expect(warnedWith(fourth, '03:17:37.5', '03:17:39', "Don't sit all the way up")).not.toHaveLength(0);
    expect(repsBetween(first, '23:17:22', '23:17:32')).toEqual([]);
    expect(warnedWith(first, '23:17:22', '23:17:26', "Don't sit all the way up")).not.toHaveLength(0);
  });

  it('warns when the feet slide away from the hips', () => {
    expect(warnedWith(second, '23:25:12', '23:25:19.5', 'Keep your knees bent')).not.toHaveLength(0);
  });

  it('gives no false hip warnings (the side-on hip landmark is noisy)', () => {
    expect(warnedWith(first, '23:16:56', '23:17:21', 'Keep your hips')).toEqual([]);
    expect(warnedWith(second, '23:24:20', '23:25:08', 'Keep your hips')).toEqual([]);
    expect(warnedWith(third, '02:52:14', '02:53:08', 'Keep your hips')).toEqual([]);
  });
});

describe('live replay: plank (12-03 session)', () => {
  // Good holds (04:05:44-47, 04:05:57-04:06:00), hips raised (04:05:28-44), and two sags:
  // 04:05:23-28 and a slow one starting 04:05:47 (hips 4-5% low, then ~8%).
  const r = replay('Plank', require('./fixtures/live-plank.json'));
  const warned = (a, b, start) => r.warnings.filter(w => at(w.t) >= a && at(w.t) <= b && w.warning.startsWith(start));

  it('flags a sag as the hips start to drop, not once they are near the floor', () => {
    // the hips pass 10 deg low at ~04:05:48.7; before, the warning reached the screen at 04:05:52.5
    expect(warned('04:05:47.5', '04:05:49.1', "Don't sag")).not.toHaveLength(0);
  });

  it('stays quiet while the plank is held straight', () => {
    expect(r.warnings.filter(w => at(w.t) >= '04:05:44.8' && at(w.t) <= '04:05:47.3')).toEqual([]);
    expect(r.warnings.filter(w => at(w.t) >= '04:05:57.4' && at(w.t) <= '04:06:00.2')).toEqual([]);
  });

  it('flags the hips raised too high', () => {
    expect(warned('04:05:29', '04:05:44', 'Hips too high')).not.toHaveLength(0);
  });
});

describe('live replay: plank, feet at the frame edge (12-03, 04:15)', () => {
  // The feet sat at the edge of the frame: no ankles at 04:15:56-04:16:04 and 04:16:07-11.
  const r = replay('Plank', require('./fixtures/live-plank-2.json'));
  const warned = (a, b, start) => r.warnings.filter(w => at(w.t) >= a && at(w.t) <= b && w.warning.startsWith(start));

  it('asks for the feet in frame instead of judging from the knees', () => {
    expect(warned('04:15:56', '04:16:05', 'Move so your feet')).not.toHaveLength(0);
  });

  it('flags the sag at 04:15:39-43 as it happens', () => {
    expect(warned('04:15:37.5', '04:15:40', "Don't sag")).not.toHaveLength(0);
  });
});
