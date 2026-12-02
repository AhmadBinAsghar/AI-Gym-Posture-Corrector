import { PostureEngine, SUPPORTED_EXERCISES, FACE_CAMERA_WARNING, TURN_SIDEWAYS_WARNING } from '../src/utils/postureEngine';
import { EXERCISES, CATEGORIES, exerciseByName, isHoldExercise, repUnit } from '../src/constants/exercises';
import { LANDSCAPE_EXERCISES, wantsLandscape } from '../src/utils/orientation';
import { introFor } from '../src/utils/introSpeech';
import { reminderFor } from '../src/utils/presenceReminder';
import guides, { markGuideSeen } from '../src/redux/slices/guideSlice';

/**
 * Hand-built poses (screen pixels, y grows downward) for the exercises added after squats,
 * curls and pushups. Each sequence holds a pose for several frames, 100ms apart, the way the
 * camera delivers them, so the stable-body and phase-confirmation guards are exercised too.
 */

const j = (x, y) => ({ x, y, correct: true });
// Side view, one side only: isFacingCamera needs both shoulders, so it is never triggered.
const side = (s, pts) => Object.fromEntries(Object.entries(pts).map(([k, [x, y]]) => [`${s}${k[0].toUpperCase()}${k.slice(1)}`, j(x, y)]));
const both = (left, right) => ({ ...side('left', left), ...side('right', right) });

/** Runs [pose, frames] pairs through an exercise; returns reps, the last result and all warnings. */
const run = (exercise, steps) => {
  let state = { phase: 'UP' };
  let now = 1000;
  let reps = 0;
  let last = null;
  const warnings = new Set();
  for (const [pose, frames] of steps) {
    for (let i = 0; i < frames; i++) {
      now += 100;
      last = PostureEngine.evaluate(exercise, pose, state, now);
      state = last.nextState;
      if (last.isRepCompleted && last.isTracking !== false) reps += 1;
      if (last.warning) warnings.add(last.warning);
    }
  }
  return { reps, last, warnings: [...warnings] };
};

describe('exercise catalogue', () => {
  it('has form rules for every exercise it lists, and lists every exercise with rules', () => {
    expect(EXERCISES.map(e => e.name).sort()).toEqual([...SUPPORTED_EXERCISES].sort());
  });

  it('gives every exercise the fields the screens read', () => {
    for (const e of EXERCISES) {
      for (const field of ['id', 'name', 'category', 'target', 'duration', 'icon', 'view', 'guide', 'hint', 'intro', 'reminder']) {
        expect(e[field]).toBeTruthy();
      }
      expect(CATEGORIES).toContain(e.category);
      expect(['full', 'upper', 'lying']).toContain(e.guide);
      expect(e.burnRate).toBeGreaterThan(0);
      // The how-to guide: numbered steps, plus a set-up line taken from the intro.
      expect(e.steps.length).toBeGreaterThanOrEqual(4);
      // Few, short steps so the dialog stays readable on a small phone in landscape; each step
      // is unique (the dialog uses the text as the list key, a repeat would be dropped).
      expect(e.steps.length).toBeLessThanOrEqual(6);
      expect(new Set(e.steps).size).toBe(e.steps.length);
      for (const s of e.steps) expect(s.length).toBeLessThanOrEqual(110);
      expect(e.intro.replace(/^[^.]+\.\s*/, '')).toMatch(/phone/i);
    }
    expect(new Set(EXERCISES.map(e => e.id)).size).toBe(EXERCISES.length);
  });

  it('turns the camera to landscape exactly for the floor exercises', () => {
    expect(LANDSCAPE_EXERCISES.sort()).toEqual(['Crunches', 'Glute Bridges', 'Plank', 'Pushups']);
    expect(wantsLandscape('Lunges')).toBe(false);
  });

  it('keeps the original three exercises worded as before', () => {
    expect(introFor('Bicep Curls')).toMatch(/^Bicep curls\./);
    expect(reminderFor('Pushups')).toBe("I can't see you. Line your whole body up with the outline.");
    expect(exerciseByName('Deep Squats').burnRate).toBe(0.15);
  });

  it('counts the plank in seconds and everything else in reps', () => {
    expect(isHoldExercise('Plank')).toBe(true);
    expect(repUnit('Plank')).toBe('Secs');
    expect(repUnit('Lunges')).toBe('Reps');
    expect(repUnit('Some old name')).toBe('Reps');
  });

  it('shows an exercise without rules unscored instead of crashing', () => {
    const r = PostureEngine.evaluate('Unknown', {}, { phase: 'UP' });
    expect(r.isPostureCorrect).toBe(true);
    expect(r.isRepCompleted).toBe(false);
  });
});

describe('how-to guide memory', () => {
  it('remembers each exercise whose guide was shown, and nothing else', () => {
    let state = guides(undefined, { type: '@@init' });
    expect(state.seen).toEqual({});
    state = guides(state, markGuideSeen('Plank'));
    expect(state.seen).toEqual({ Plank: true });
    expect(state.seen.Lunges).toBeUndefined();
  });
});

describe('Lunges (side view)', () => {
  const standing = both(
    { shoulder: [200, 250], hip: [200, 400], knee: [200, 540], ankle: [200, 680] },
    { shoulder: [212, 250], hip: [212, 400], knee: [212, 540], ankle: [212, 680] }
  );
  // Front thigh level, front shin upright; back knee down, back shin flat.
  const bottom = both(
    { shoulder: [200, 330], hip: [200, 480], knee: [340, 485], ankle: [340, 620] },
    { shoulder: [212, 330], hip: [212, 480], knee: [212, 620], ankle: [72, 620] }
  );
  const leaning = both(
    { shoulder: [290, 350], hip: [200, 480], knee: [340, 485], ankle: [340, 620] },
    { shoulder: [302, 350], hip: [212, 480], knee: [212, 620], ankle: [72, 620] }
  );
  const kneeOver = both(
    { shoulder: [200, 330], hip: [200, 480], knee: [400, 500], ankle: [270, 620] },
    { shoulder: [212, 330], hip: [212, 480], knee: [212, 620], ankle: [72, 620] }
  );

  it('counts a lunge down and back up', () => {
    expect(run('Lunges', [[standing, 6], [bottom, 4], [standing, 4]]).reps).toBe(1);
  });

  it('warns about leaning forward and does not count that rep', () => {
    const r = run('Lunges', [[standing, 6], [leaning, 4], [standing, 4]]);
    expect(r.reps).toBe(0);
    expect(r.warnings).toContain('Keep your chest up! 🧍');
  });

  it('warns when the front knee shoots far past the foot', () => {
    const r = run('Lunges', [[standing, 6], [kneeOver, 3]]);
    expect(r.last.isPostureCorrect).toBe(false);
    expect(r.last.warning).toMatch(/Front knee too far forward/);
    expect(r.last.joints.leftKnee.correct).toBe(false);
  });

  it('does not count a squat (both feet together) as a lunge', () => {
    const squatBottom = both(
      { shoulder: [230, 330], hip: [180, 480], knee: [320, 500], ankle: [210, 640] },
      { shoulder: [242, 330], hip: [192, 480], knee: [332, 500], ankle: [222, 640] }
    );
    const r = run('Lunges', [[standing, 6], [squatBottom, 4], [standing, 4]]);
    expect(r.reps).toBe(0);
    expect(r.warnings).toContain('Step one foot forward into a lunge 🦵');
  });

  it('asks a user facing the camera to turn sideways', () => {
    const facing = both(
      { shoulder: [140, 250], hip: [165, 400], knee: [165, 540], ankle: [165, 680] },
      { shoulder: [260, 250], hip: [235, 400], knee: [235, 540], ankle: [235, 680] }
    );
    expect(run('Lunges', [[facing, 3]]).last.warning).toBe(TURN_SIDEWAYS_WARNING);
  });
});

describe('Romanian Deadlifts (side view)', () => {
  const standing = side('left', { shoulder: [200, 250], hip: [200, 400], knee: [205, 540], ankle: [200, 680] });
  const hinged = side('left', { shoulder: [100, 330], hip: [240, 400], knee: [205, 540], ankle: [200, 680] });
  const squatting = side('left', { shoulder: [80, 350], hip: [150, 470], knee: [260, 540], ankle: [200, 680] });
  const tooLow = side('left', { shoulder: [60, 470], hip: [240, 400], knee: [205, 540], ankle: [200, 680] });

  it('counts a hinge down and back up', () => {
    expect(run('Romanian Deadlifts', [[standing, 6], [hinged, 4], [standing, 4]]).reps).toBe(1);
  });

  it('flags bending the knees into a squat', () => {
    const r = run('Romanian Deadlifts', [[standing, 6], [squatting, 3]]);
    expect(r.last.warning).toMatch(/Push your hips back/);
    expect(r.last.joints.leftKnee.correct).toBe(false);
  });

  it('keeps counting when barbell plates hide the knees at the bottom', () => {
    // Bottom of the rep with only the trunk visible: knee and ankle lost behind the plates.
    const hingedHidden = side('left', { shoulder: [90, 360], hip: [240, 400] });
    const r = run('Romanian Deadlifts', [[standing, 6], [hingedHidden, 4], [standing, 4]]);
    expect(r.reps).toBe(1);
    expect(r.warnings).toEqual([]);
  });

  it('does not trust a hidden-legs body it never saw whole', () => {
    const hingedHidden = side('left', { shoulder: [90, 360], hip: [240, 400] });
    expect(run('Romanian Deadlifts', [[hingedHidden, 8]]).last.isTracking).toBe(false);
  });

  it('flags dropping the trunk below flat', () => {
    const r = run('Romanian Deadlifts', [[standing, 6], [tooLow, 3]]);
    expect(r.last.warning).toMatch(/Too low/);
  });
});

describe('Bent-over Rows (side view)', () => {
  const legs = { knee: [250, 540], ankle: [245, 680] };
  const hanging = side('left', { shoulder: [100, 330], hip: [240, 400], elbow: [100, 450], wrist: [100, 570], ...legs });
  const pulled = side('left', { shoulder: [100, 330], hip: [240, 400], elbow: [180, 360], wrist: [150, 430], ...legs });
  const uprightRow = side('left', { shoulder: [200, 250], hip: [200, 400], elbow: [200, 330], wrist: [260, 330], knee: [200, 540], ankle: [200, 680] });
  const uprightRest = side('left', { shoulder: [200, 250], hip: [200, 400], elbow: [200, 330], wrist: [200, 410], knee: [200, 540], ankle: [200, 680] });

  it('counts a row pulled and lowered', () => {
    expect(run('Bent-over Rows', [[hanging, 6], [pulled, 4], [hanging, 4]]).reps).toBe(1);
  });

  it('flags rowing standing upright, but not just standing between sets', () => {
    expect(run('Bent-over Rows', [[uprightRest, 8]]).last.isPostureCorrect).toBe(true);
    const r = run('Bent-over Rows', [[uprightRest, 6], [uprightRow, 3]]);
    expect(r.last.warning).toMatch(/Lean forward/);
  });
});

describe('Shoulder Press (front view)', () => {
  const torso = { leftShoulder: j(140, 300), rightShoulder: j(260, 300), leftHip: j(165, 450), rightHip: j(235, 450) };
  const racked = { ...torso, leftElbow: j(100, 350), leftWrist: j(100, 280), rightElbow: j(300, 350), rightWrist: j(300, 280) };
  const locked = { ...torso, leftElbow: j(120, 220), leftWrist: j(115, 150), rightElbow: j(280, 220), rightWrist: j(285, 150) };
  const uneven = { ...torso, leftElbow: j(120, 220), leftWrist: j(115, 150), rightElbow: j(300, 350), rightWrist: j(300, 280) };

  it('counts a press up and back down to the shoulders', () => {
    expect(run('Shoulder Press', [[racked, 6], [locked, 4], [racked, 4]]).reps).toBe(1);
  });

  it('flags one arm pressing ahead of the other', () => {
    const r = run('Shoulder Press', [[racked, 6], [uneven, 3]]);
    expect(r.last.warning).toMatch(/Press both arms evenly/);
    expect(r.last.joints.rightWrist.correct).toBe(false);
  });

  it('asks a user standing sideways to face the camera', () => {
    const sideways = { ...racked, leftShoulder: j(195, 300), rightShoulder: j(205, 300), leftHip: j(196, 450), rightHip: j(204, 450) };
    expect(run('Shoulder Press', [[sideways, 3]]).last.warning).toBe(FACE_CAMERA_WARNING);
  });
});

describe('Lateral Raises (front view)', () => {
  const torso = { leftShoulder: j(140, 300), rightShoulder: j(260, 300), leftHip: j(165, 450), rightHip: j(235, 450) };
  const down = { ...torso, leftElbow: j(130, 400), leftWrist: j(128, 480), rightElbow: j(270, 400), rightWrist: j(272, 480) };
  const raised = { ...torso, leftElbow: j(50, 300), leftWrist: j(-30, 300), rightElbow: j(350, 300), rightWrist: j(430, 300) };
  const tooHigh = { ...torso, leftElbow: j(80, 220), leftWrist: j(30, 150), rightElbow: j(320, 220), rightWrist: j(370, 150) };
  const bentArms = { ...torso, leftElbow: j(50, 300), leftWrist: j(40, 230), rightElbow: j(350, 300), rightWrist: j(360, 230) };

  it('counts a raise to shoulder height and back down', () => {
    expect(run('Lateral Raises', [[down, 6], [raised, 4], [down, 4]]).reps).toBe(1);
  });

  it('flags raising well above shoulder height', () => {
    expect(run('Lateral Raises', [[down, 6], [tooHigh, 3]]).last.warning).toMatch(/Stop at shoulder height/);
  });

  it('flags heavily bent elbows', () => {
    expect(run('Lateral Raises', [[down, 6], [bentArms, 3]]).last.warning).toMatch(/arms almost straight/);
  });
});

describe('Jumping Jacks (front view)', () => {
  const torso = { leftShoulder: j(140, 250), rightShoulder: j(260, 250), leftHip: j(170, 400), rightHip: j(230, 400), nose: j(200, 200) };
  const closed = { ...torso, leftWrist: j(130, 420), rightWrist: j(270, 420), leftAnkle: j(180, 700), rightAnkle: j(220, 700) };
  // Mid-jump: feet wide and off the floor (live jacks lifted the feet 0.6-1.1 leg lengths).
  const open = { ...torso, leftWrist: j(110, 150), rightWrist: j(290, 150), leftAnkle: j(110, 600), rightAnkle: j(290, 600) };
  // Feet together off the floor: a jump that does not go wide (arms in any position).
  const jumpTogether = { ...closed, leftAnkle: j(180, 580), rightAnkle: j(220, 580) };
  // One foot stepped out to the side, the other still under its hip: a step, not a jack.
  const oneFootOut = { ...closed, leftAnkle: j(60, 700), rightAnkle: j(220, 700) };

  it('counts quick jacks from the legs, a rep each time the feet come back together', () => {
    const r = run('Jumping Jacks', [[closed, 6], [open, 3], [closed, 3], [open, 3], [closed, 3]]);
    expect(r.reps).toBe(2);
  });

  it('counts a fast jack whose wide moment lasts a single frame', () => {
    // Live fast jacks were 0.8-1.6 leg lengths wide at that moment.
    const wide = { ...open, leftAnkle: j(80, 590), rightAnkle: j(320, 590) };
    // About one jack a second, as live.
    const r = run('Jumping Jacks', [[closed, 6], [wide, 1], [closed, 6], [wide, 1], [closed, 6]]);
    expect(r.reps).toBe(2);
  });

  it('counts the legs whatever the arms do', () => {
    const armsDown = { ...open, leftWrist: j(130, 420), rightWrist: j(270, 420) };
    expect(run('Jumping Jacks', [[closed, 6], [armsDown, 2], [closed, 3]]).reps).toBe(1);
  });

  it('does not count a step with one foot', () => {
    const r = run('Jumping Jacks', [[closed, 6], [oneFootOut, 4], [closed, 4]]);
    expect(r.reps).toBe(0);
  });

  it('does not count sliding the feet apart without jumping', () => {
    const slideApart = { ...closed, leftAnkle: j(110, 700), rightAnkle: j(290, 700) };
    expect(run('Jumping Jacks', [[closed, 6], [slideApart, 6], [closed, 6]]).reps).toBe(0);
  });

  it('does not count getting into position with the feet apart', () => {
    // Locks on while the feet are still apart (getting up), then they come together.
    const gettingUp = { ...open, leftAnkle: j(110, 700), rightAnkle: j(290, 700) };
    expect(run('Jumping Jacks', [[gettingUp, 7], [closed, 6]]).reps).toBe(0);
  });

  it('warns about a jump with the feet staying together, and does not count it', () => {
    const r = run('Jumping Jacks', [[closed, 6], [jumpTogether, 2], [closed, 5]]);
    expect(r.reps).toBe(0);
    expect(r.warnings).toContain('Jump your feet out wide! ⭐');
  });

  it('does not warn about a real jack', () => {
    const r = run('Jumping Jacks', [[closed, 6], [{ ...open, leftAnkle: j(110, 600), rightAnkle: j(290, 600) }, 2], [closed, 5]]);
    expect(r.reps).toBe(1);
    expect(r.warnings).toEqual([]);
  });
});

describe('Plank (timed hold, side view lying)', () => {
  const straight = side('left', { shoulder: [200, 200], elbow: [200, 280], hip: [400, 205], knee: [500, 207], ankle: [600, 210] });
  const sagging = side('left', { shoulder: [200, 200], elbow: [200, 280], hip: [400, 250], knee: [500, 230], ankle: [600, 210] });

  it('counts whole seconds held with a straight body', () => {
    // 5 frames to lock on, then 21 scored frames 100ms apart = 2 seconds held.
    const r = run('Plank', [[straight, 26]]);
    expect(r.reps).toBe(2);
    expect(r.last.isPostureCorrect).toBe(true);
  });

  it('does not count time spent sagging, and says so', () => {
    const r = run('Plank', [[straight, 6], [sagging, 30]]);
    expect(r.reps).toBe(0);
    expect(r.last.warning).toBe("Don't sag your hips! 🧘");
    expect(r.last.joints.leftHip.correct).toBe(false);
  });

  it('keeps the time held across a break but does not count the break', () => {
    const r = run('Plank', [[straight, 10], [{}, 6], [straight, 10]]);
    // 500ms held on each side of the break adds up to one second; the 600ms out of view
    // would make it more if it were counted.
    expect(r.reps).toBe(1);
    expect(r.last.nextState.heldMs).toBe(1000);
  });
});

describe('Glute Bridges (lying, side view)', () => {
  const base = { shoulder: [150, 300], knee: [420, 200], ankle: [440, 300] };
  const lowered = side('left', { ...base, hip: [300, 300] });
  const raised = side('left', { ...base, hip: [300, 250] });
  const arched = side('left', { ...base, hip: [300, 200] });
  const feetFar = side('left', { ...base, hip: [300, 250], ankle: [560, 300] });
  // Seen side-on the two hips nearly overlap; rolling the pelvis separates them on screen.
  const level = { ...lowered, rightHip: j(305, 305) };
  const raisedLevel = { ...raised, rightHip: j(305, 255) };
  const raisedTwisted = { ...raised, rightHip: j(305, 315) }; // ~0.4 thighs apart, mid-bridge
  const lyingTwisted = { ...lowered, rightHip: j(305, 365) }; // rolling on the floor, e.g. to get up
  const slightlyHigh = side('left', { ...base, hip: [300, 238] }); // ~185: just above straight

  it('warns about twisting the hips during a bridge, and not when they stay level', () => {
    expect(run('Glute Bridges', [[level, 6], [raisedLevel, 3]]).warnings).toEqual([]);
    expect(run('Glute Bridges', [[level, 6], [raisedTwisted, 3]]).last.warning).toMatch(/don't twist/);
  });

  it('does not count rolling over on the floor (getting up) as a twist', () => {
    expect(run('Glute Bridges', [[level, 6], [lyingTwisted, 4]]).warnings).toEqual([]);
  });

  it('keeps the over-arch warning while the hips stay above the line, instead of flickering', () => {
    const r = run('Glute Bridges', [[lowered, 6], [arched, 3], [slightlyHigh, 3]]);
    expect(r.last.warning).toMatch(/over-arch/);
    expect(run('Glute Bridges', [[lowered, 6], [arched, 3], [raised, 3]]).last.warning).toBe('');
  });

  it('counts the hips raised and lowered', () => {
    expect(run('Glute Bridges', [[lowered, 6], [raised, 4], [lowered, 4]]).reps).toBe(1);
  });

  it('flags over-arching at the top', () => {
    expect(run('Glute Bridges', [[lowered, 6], [arched, 3]]).last.warning).toMatch(/over-arch/);
  });

  it('flags feet placed too far from the hips', () => {
    expect(run('Glute Bridges', [[lowered, 6], [feetFar, 3]]).last.warning).toMatch(/feet closer/);
  });
});

describe('Crunches (lying, side view)', () => {
  // Upper body (hip -> shoulder, 150px) at 0 degrees lying, 20 in a crunch, 70 sitting up.
  const legs = { knee: [400, 220], ankle: [470, 300] };
  const lying = side('left', { shoulder: [150, 300], hip: [300, 300], ...legs });
  const crunch = side('left', { shoulder: [159, 249], hip: [300, 300], ...legs }); // 20 deg
  const sitUp = side('left', { shoulder: [249, 159], hip: [300, 300], ...legs });
  // Crunching while lifting the hips too, and crunching with the legs straight.
  const hipsUp = side('left', { shoulder: [159, 169], hip: [300, 220], knee: [400, 220], ankle: [470, 300] });
  const straightLegs = side('left', { shoulder: [159, 249], hip: [300, 300], knee: [420, 300], ankle: [560, 300] });
  const restingLegsOut = side('left', { shoulder: [150, 300], hip: [300, 300], knee: [420, 300], ankle: [560, 300] });

  it('counts a crunch: shoulders up, then back down', () => {
    const r = run('Crunches', [[lying, 6], [crunch, 4], [lying, 4]]);
    expect(r.reps).toBe(1);
    expect(r.warnings).toEqual([]);
  });

  it('flags sitting all the way up, and does not count it as a crunch', () => {
    const r = run('Crunches', [[lying, 6], [sitUp, 4], [lying, 4]]);
    expect(r.reps).toBe(0);
    expect(r.warnings).toContain("Don't sit all the way up, just lift your shoulders! ⚠️");
  });

  it('flags the hips lifting off the floor during a crunch', () => {
    expect(run('Crunches', [[lying, 6], [hipsUp, 3]]).last.warning).toBe('Keep your hips on the floor! ⚠️');
  });

  it('flags crunching with straight legs', () => {
    expect(run('Crunches', [[lying, 6], [straightLegs, 3]]).last.warning).toBe('Keep your knees bent, feet close to your hips! 🦵');
  });

  it('flags the feet sliding away from the hips even between reps', () => {
    expect(run('Crunches', [[lying, 6], [restingLegsOut, 3]]).last.warning).toBe('Keep your knees bent, feet close to your hips! 🦵');
    // and clears once the knees are bent again
    expect(run('Crunches', [[lying, 6], [restingLegsOut, 3], [lying, 3]]).last.warning).toBe('');
  });

  it('says "lift higher" for a lift that stops short, and does not count it', () => {
    const halfway = side('left', { shoulder: [152, 275], hip: [300, 300], ...legs }); // ~9.5 deg
    const r = run('Crunches', [[lying, 6], [halfway, 3], [lying, 3]]);
    expect(r.reps).toBe(0);
    expect(r.warnings).toContain('Lift your head and shoulders higher! ⬆️');
  });

  it('counts a crunch led by the head, as long as the shoulders come up too', () => {
    const nose = (x, y) => ({ nose: j(x, y) });
    const lyingN = { ...lying, ...nose(100, 300) };
    // Shoulders only ~8 deg up, head ~30 deg up: a real crunch seen from a floor-level camera.
    const smallCrunch = { ...side('left', { shoulder: [152, 279], hip: [300, 300], ...legs }), ...nose(127, 200) };
    const headOnly = { ...lyingN, ...nose(127, 200) };
    expect(run('Crunches', [[lyingN, 6], [smallCrunch, 4], [lyingN, 4]]).reps).toBe(1);
    expect(run('Crunches', [[lyingN, 6], [headOnly, 4], [lyingN, 4]]).reps).toBe(0);
  });

  it('does not mistake a standing person for a crunch', () => {
    const standing = side('left', { shoulder: [200, 250], hip: [200, 400], knee: [200, 540], ankle: [200, 680] });
    expect(run('Crunches', [[standing, 8]]).last.isTracking).toBe(false);
  });
});
