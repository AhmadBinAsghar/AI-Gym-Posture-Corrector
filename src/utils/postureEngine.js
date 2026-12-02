/**
 * Core Intelligent Posture Evaluation Engine (IPEE)
 * Calculates angles between body vectors and checks posture form rules.
 */

/** Single source of truth for every angle limit (degrees); the calibration UI reads these too. */
export const THRESHOLDS = {
  // kneeForwardMax: shin lean from vertical (live knee-forward squat: 32-33, fine).
  squat: { backMax: 35, kneeTooDeep: 60, downAt: 105, upAt: 160, kneeForwardMax: 45 },
  // handAtShoulder / handAtHip are ratios, not degrees: how far the wrist hangs below the
  // shoulder as a fraction of the trunk. See evaluateBicepCurl for why the curl needs them.
  // Tuned on a live front-view capture: the top of a real curl read elbow 30-70 deg (noisy,
  // spiking to 80-100) and wrist drop 0.21-0.42; a hanging arm read 150-167 deg and 0.78-0.96.
  // judgeFlareFrom: the flare is only judged with the arm this straight -- the elbow landmark
  // wanders outward once the forearm comes up towards the camera.
  curl: { tuckMax: 25, flexedAt: 70, extendedAt: 145, handAtShoulder: 0.35, handAtHip: 0.6, judgeFlareFrom: 120, surelyFlexedAt: 50 },
  // sagMin/pikeMin: shoulder-hip-ankle line (live: straight 173-179, visible sag 143-162).
  // hipMin: shoulder-hip-knee fallback when the ankle is not visible.
  // downAt/upAt: live fast reps topped out at only ~130-160 for a frame or two between dips.
  pushup: { sagMin: 165, pikeMin: 155, hipMin: 150, downAt: 105, upAt: 130 },

  // The exercises below start from standard coaching cues and joint ranges; unlike the three
  // above they have not yet been tuned on live captures, so expect to adjust them after testing.
  //
  // Lunge, side view: the bending knee (the smaller of the two knee angles) reaches ~90 at the
  // bottom. torsoMax: chest lean from vertical. kneeForwardMax: front shin lean from vertical.
  // Live (11-29): good lunges read front knee 76-95, back knee 46-79, chest lean 3-22 (25 was
  // too tight for a deep rep). stanceMin: feet apart front-to-back, in thighs (see
  // evaluateLunge). ankleJump: an ankle further than this many thighs from where it was last
  // trusted is a landmark glitch, unless it stays there ankleSettleFrames frames (a real step).
  lunge: { downAt: 100, upAt: 155, torsoMax: 30, kneeForwardMax: 45, stanceMin: 0.8, ankleJump: 0.35, ankleSettleFrames: 3 },
  // Romanian deadlift, side view: hip angle (shoulder-hip-knee) closes to ~90-110 at the
  // bottom. kneeMin: the knees stay soft but nearly straight -- bending them more turns it into
  // a squat. lowestTorso: trunk from vertical; past horizontal (90) the back cannot stay flat.
  rdl: { hingeAt: 115, standAt: 160, kneeMin: 125, lowestTorso: 105 },
  // Bent-over row, side view: elbow angle; the trunk must stay hinged forward torsoMin degrees.
  row: { pulledAt: 100, extendedAt: 145, torsoMin: 30 },
  // Shoulder press, front view: elbow angle, hands above the shoulders at the top.
  // unevenMax: wrist height difference as a share of shoulder width.
  press: { downAt: 100, upAt: 155, unevenMax: 0.5 },
  // Lateral raise, front view: arm angle from the trunk (hip-shoulder-elbow).
  // tooHigh: well above shoulder height. elbowMin: arms stay nearly straight while raised.
  lateral: { upAt: 75, downAt: 30, tooHigh: 115, elbowMin: 130 },
  // Jumping jacks, front view: ankle spread as a multiple of hip width.
  jacks: { openFeet: 1.6, closedFeet: 1.25 },
  // Plank, side view lying: the same straight-body limits as the pushup.
  plank: { sagMin: 165, pikeMin: 155, hipMin: 150 },
  // Glute bridge, lying on the back: hip extension (shoulder-hip-knee, past 180 when the hips
  // rise above the shoulder-knee line). archMax: over-arching the lower back at the top.
  // kneeMax: feet too far from the hips (knee angle at the top). Lying flat with the knees up
  // reads ~135 (thighs ~45 deg off the floor), so "lowered" needs headroom above that.
  bridge: { topAt: 160, bottomAt: 145, archMax: 195, kneeMax: 120 },
  // Sit-up, lying on the back: hip angle (shoulder-hip-knee). kneeMax: knees kept bent.
  situp: { upAt: 75, downAt: 115, kneeMax: 140 },
};

/**
 * Guards against ML Kit's guesses: it reports plausible-looking landmarks even when only
 * part of a body (or nobody) is in view, and those jitter. Without these guards the rep
 * counter fired on noise.
 */
export const GUARDS = {
  stableFrames: 5, // a plausible body must be seen this many frames in a row before scoring
  confirmFrames: 3, // a phase change must hold this many consecutive frames
  minRepMs: 700, // no rep can complete sooner than this after the previous one
  minSegmentPx: 20, // shorter limb segments are landmark noise, not a body
  maxLimbRatio: 2.5, // thigh:shin and upper-arm:forearm lengths must be similar
  maxTorsoRatio: 3.5, // torso vs limb length must be human-like
  facingRatio: 0.65, // shoulder width / torso height above this = facing the camera (side view is ~0.1-0.4)
  // Shoulder or hip moving more than this share of the trunk between two frames is a
  // different arm, not motion. Live: real motion peaked at ~0.17; ML Kit hopping between the
  // two arms of a seated user jumped 0.27-0.37 (and counted 6 phantom curls).
  maxJumpRatio: 0.25,
  // A body that was already tracked may fail the plausibility checks this many frames in a
  // row before tracking restarts from zero. Live pushups: at the bottom of every rep the
  // near forearm shrank to ~19px for 2-3 frames, and the full stableFrames re-earn blanked
  // the skeleton for about a second each rep.
  maxMisses: 3,
  // Pushup arms whose angles differ by more than this are not averaged (one is noise).
  maxArmDisagree: 40,
  // Pushups confirm a phase change in fewer frames: at the phone's ~5fps a fast rep spends
  // only 1-2 frames at the top, and 3 frames left 4 quick live reps stuck in DOWN.
  pushupConfirmFrames: 2,
  // A real shin never tips further than this from vertical in a squat; beyond it the ankle
  // landmark is noise (live: lost ankles read 90-116 deg) and the leg checks are skipped.
  maxShinLean: 70,
};

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** Both are real lengths and neither is more than `max` times the other. */
const similarLength = (a, b, max) =>
  a >= GUARDS.minSegmentPx && b >= GUARDS.minSegmentPx && a / b <= max && b / a <= max;

export const TURN_SIDEWAYS_WARNING = 'Turn sideways so I can check your form';
export const FACE_CAMERA_WARNING = 'Face the camera so I can see both arms';

/**
 * True when the user faces (or backs onto) the camera: the two shoulders are far apart
 * compared with the torso height. From the side they nearly overlap. Squat depth, back
 * lean and pushup sag cannot be judged from the front, so those exercises ask the user
 * to turn instead of scoring a misleading angle.
 */
export const isFacingCamera = joints => {
  const { leftShoulder: ls, rightShoulder: rs, leftHip: lh, rightHip: rh } = joints || {};
  if (!ls || !rs || !lh || !rh) return false;
  const width = dist(ls, rs);
  const torso = dist(
    { x: (ls.x + rs.x) / 2, y: (ls.y + rs.y) / 2 },
    { x: (lh.x + rh.x) / 2, y: (lh.y + rh.y) / 2 }
  );
  return torso >= GUARDS.minSegmentPx && width / torso > GUARDS.facingRatio;
};

const turnSideways = (joints, prevState) => ({
  joints,
  isPostureCorrect: true,
  isTracking: false,
  warning: TURN_SIDEWAYS_WARNING,
  nextState: { ...prevState, pending: null, streak: 0 },
});

/**
 * Where the ankle would sit if the shin hung straight down from the knee. Used only when
 * ML Kit loses the foot: standing close enough for the whole body to fill the frame puts
 * the feet at -- or just past -- the bottom edge, and the landmark is dropped there.
 */
const shinFoot = (hip, knee) => ({
  x: knee.x,
  y: knee.y + Math.max(dist(hip, knee), GUARDS.minSegmentPx),
});

const isPlausibleSquat = (shoulder, hip, knee, ankle) =>
  similarLength(dist(hip, knee), dist(knee, ankle), GUARDS.maxLimbRatio) &&
  similarLength(dist(shoulder, hip), dist(hip, knee), GUARDS.maxTorsoRatio) &&
  shoulder.y < hip.y && // head end up
  ankle.y > hip.y; // feet below the hips (the knee can drop below the ankle line when very deep)

/**
 * A curl is judged from the front, so the forearm swings towards the camera and the length
 * it projects onto the screen shrinks right through the rep -- measured off a real arm it
 * fell from ~90px to ~20px at the top of the curl, and ML Kit sometimes drops the wrist
 * landmark next to the elbow altogether. Comparing forearm to upper arm therefore threw
 * away perfectly good reps ("Show your arm clearly", skeleton blinking out mid-curl), so
 * the forearm is no longer part of the test.
 *
 * The upper arm can't be held to a trunk ratio either: filmed side-on from a few metres, the
 * trunk measured ~150px while ML Kit's elbow rode up beside the shoulder at the top of the
 * curl, leaving a 30-40px upper arm -- so the top of every rep was thrown out as "not a
 * body". It only has to be a real segment no longer than the trunk. Noise is mostly caught
 * by the upright-trunk test below and by the arm-continuity check in evaluateBicepCurl.
 */
const isPlausibleCurl = (shoulder, elbow, hip) =>
  dist(shoulder, hip) >= 2 * GUARDS.minSegmentPx &&
  dist(shoulder, elbow) >= GUARDS.minSegmentPx / 2 &&
  dist(shoulder, elbow) <= dist(shoulder, hip) * 1.2 &&
  // From the front, ML Kit's elbow rides up to shoulder level at the top of the curl, so
  // "level with the shoulder" must still pass; a head landmark sits well above it.
  elbow.y > shoulder.y - GUARDS.minSegmentPx &&
  // A curl is done standing: the trunk is closer to vertical than horizontal. Captured live,
  // a sideways "body" (trunk 110px across, 44px down) was otherwise accepted and scored.
  hip.y - shoulder.y > Math.abs(hip.x - shoulder.x);

const isPlausiblePushup = (shoulder, hip, knee, elbow, wrist) =>
  similarLength(dist(shoulder, elbow), dist(elbow, wrist), GUARDS.maxLimbRatio) &&
  similarLength(dist(shoulder, hip), dist(hip, knee), GUARDS.maxTorsoRatio) &&
  // body line must be closer to horizontal than vertical
  Math.abs(shoulder.x - knee.x) > 1.2 * Math.abs(shoulder.y - knee.y);

/**
 * Straight-body check shared by pushups and the plank. Measured to the ankle, not the knee: a
 * sagging body drops the knees together with the hips, so shoulder-hip-knee still read 160-175
 * ("straight") on visibly sagging pushups, while shoulder-hip-ankle read 173-179 straight and
 * 143-162 sagging. Without a visible ankle it falls back to the knee with the looser `hipMin`.
 *
 * The angle is unsigned (0-180), so the hip's side of the shoulder-ankle (or knee) line tells
 * sagging (hip below the line) from piking (hip above it). Sagging is the fault that hurts the
 * lower back, so it gets the stricter limit.
 */
const bodyLine = (joints, side, { sagMin, pikeMin, hipMin }) => {
  const shoulder = joints[`${side}Shoulder`];
  const hip = joints[`${side}Hip`];
  const ankle = joints[`${side}Ankle`];
  const useAnkle = !!ankle && dist(hip, ankle) >= GUARDS.minSegmentPx;
  const lineEnd = useAnkle ? ankle : joints[`${side}Knee`];
  const hipAngle = PostureEngine.calculateAngle(shoulder, hip, lineEnd);
  const dx = lineEnd.x - shoulder.x;
  const lineY = dx === 0
    ? (shoulder.y + lineEnd.y) / 2
    : shoulder.y + ((lineEnd.y - shoulder.y) * (hip.x - shoulder.x)) / dx;
  const sagging = hip.y > lineY;
  const limit = !useAnkle ? hipMin : sagging ? sagMin : pikeMin;
  return { hipAngle, sagging, ok: hipAngle >= limit };
};

// ---- Shared by the newer exercises -------------------------------------------------------

const SIDES = ['left', 'right'];

/** One side's joints by plain name: limb(joints, 'left').knee === joints.leftKnee. */
const limb = (joints, side) => ({
  shoulder: joints[`${side}Shoulder`],
  elbow: joints[`${side}Elbow`],
  wrist: joints[`${side}Wrist`],
  hip: joints[`${side}Hip`],
  knee: joints[`${side}Knee`],
  ankle: joints[`${side}Ankle`],
});

/** The first side (left, then right) that has every named joint, or null. */
const sideWith = (joints, names) =>
  SIDES.find(s => names.every(n => limb(joints, s)[n])) || null;

/** How far the segment bottom->top tips away from straight up, in degrees (0 = vertical). */
const fromVertical = (top, bottom) =>
  PostureEngine.calculateAngle(top, bottom, { x: bottom.x, y: bottom.y - 100 });

const notTracked = (joints, nextState, warning = '') => ({
  joints,
  isPostureCorrect: true,
  isTracking: false,
  warning,
  nextState,
});

/**
 * The common start of every newer evaluator, the same guards the pushup uses: a body that
 * fails the plausibility test is not scored (with a few frames' grace once it was tracked, so
 * one bad frame does not blank the skeleton), and a plausible one must hold for
 * GUARDS.stableFrames frames before it is scored. Returns `{ early }` -- a result to return
 * as is -- or `{ streak }` when the frame should be scored.
 */
const gateBody = (joints, prevState, plausible, lostWarning) => {
  if (!plausible) {
    const misses = (prevState?.misses || 0) + 1;
    if ((prevState?.streak || 0) >= GUARDS.stableFrames && misses <= GUARDS.maxMisses) {
      return { early: notTracked(joints, { ...prevState, misses }) };
    }
    return {
      early: notTracked(joints, { ...prevState, pending: null, streak: 0, misses: 0, lastAt: null }, lostWarning),
    };
  }
  const streak = (prevState?.streak || 0) + 1;
  if (streak < GUARDS.stableFrames) {
    return { early: notTracked(joints, { ...prevState, pending: null, streak, misses: 0 }) };
  }
  return { streak };
};

/** Turns the named joints red on the drawn skeleton. */
const markWrong = (checkedJoints, names) => {
  for (const n of names) if (checkedJoints[n]) checkedJoints[n].correct = false;
};

/** Packs a scored frame: the rep state from advancePhase plus the tracking streak. */
const scored = (joints, isPostureCorrect, warning, phase, streak, extra = {}) => {
  const { isRepCompleted, ...nextState } = phase;
  return {
    joints,
    isPostureCorrect,
    warning: isPostureCorrect ? '' : warning,
    isRepCompleted,
    nextState: { ...nextState, streak, misses: 0, ...extra },
  };
};

/**
 * Debounced rep state machine. A change from 'up' to 'down' (or back) is accepted only
 * after GUARDS.confirmFrames consecutive frames agree, and a completed rep is only
 * counted if at least GUARDS.minRepMs passed since the previous one.
 */
const advancePhase = (
  prevState,
  {
    upPhase,
    downPhase,
    inDown,
    inUp,
    downSure = false,
    confirmFrames = GUARDS.confirmFrames,
    minRepMs = GUARDS.minRepMs,
  },
  now
) => {
  // Anything that is not the down phase counts as the up phase. The rep state carried between
  // frames is seeded generically (useCamera starts it at 'UP'), and the squat and pushup both
  // happen to name their phases UP/DOWN -- but a curl names them EXTENDED/FLEXED. Matching the
  // incoming name for equality meant a curl could never leave that seeded 'UP': `target` stayed
  // null on every frame, so `isRepCompleted` was never true and the counter sat at zero.
  const phase = prevState?.phase === downPhase ? downPhase : upPhase;
  const lastRepAt = prevState?.lastRepAt ?? -Infinity;
  const pending = prevState?.pending;

  let target = null;
  if (phase === upPhase && inDown) target = downPhase;
  else if (phase === downPhase && inUp) target = upPhase;

  if (!target) return { phase, lastRepAt, pending: null, isRepCompleted: false };

  const count = (pending && pending.to === target ? pending.count : 0) + 1;
  // `downSure`: the caller has independent evidence the down position is real (see the
  // curl), so a quick rep whose bottom lasts only a frame or two is not thrown away.
  const sure = target === downPhase && downSure;
  if (!sure && count < confirmFrames) {
    return { phase, lastRepAt, pending: { to: target, count }, isRepCompleted: false };
  }
  const completesRep = target === upPhase && now - lastRepAt >= minRepMs;
  return {
    phase: target,
    lastRepAt: completesRep ? now : lastRepAt,
    pending: null,
    isRepCompleted: completesRep,
  };
};

export const PostureEngine = {
  /**
   * Calculates the angle in degrees between three points (A, B, C) where B is the vertex/joint.
   */
  calculateAngle(a, b, c) {
    if (!a || !b || !c) return 180;
    
    // Vector BA
    const ba = { x: a.x - b.x, y: a.y - b.y };
    // Vector BC
    const bc = { x: c.x - b.x, y: c.y - b.y };

    const dotProduct = ba.x * bc.x + ba.y * bc.y;
    const magBA = Math.sqrt(ba.x * ba.x + ba.y * ba.y);
    const magBC = Math.sqrt(bc.x * bc.x + bc.y * bc.y);

    if (magBA === 0 || magBC === 0) return 0;

    const cosTheta = dotProduct / (magBA * magBC);
    // Clamp cosTheta to avoid NaN in acos due to floating point inaccuracies
    const cosThetaClamped = Math.max(-1, Math.min(1, cosTheta));
    
    const angleRad = Math.acos(cosThetaClamped);
    return Math.round(angleRad * (180 / Math.PI));
  },

  /**
   * Evaluates Deep Squats
   * Targets: knee bend to <= 105 deg without going below 60 deg, back lean vs vertical <= 35 deg.
   */
  evaluateSquat(joints, prevState, now = Date.now()) {
    if (isFacingCamera(joints)) return turnSideways(joints, prevState);

    // The squat is judged from the shoulder-hip-knee chain, so only those are required. The
    // ankle is the joint ML Kit loses first -- stand close enough for the whole body to fill
    // the frame and the feet sit at, or just past, the bottom edge, where the landmark is
    // dropped. Instead of rejecting the pose over a missing foot, stand in for it with where
    // a vertical shin would put it, which keeps the knee angle (and so the rep count) usable.
    const leftSideVisible = joints.leftShoulder && joints.leftHip && joints.leftKnee;
    const rightSideVisible = joints.rightShoulder && joints.rightHip && joints.rightKnee;

    const shoulder = leftSideVisible ? joints.leftShoulder : joints.rightShoulder;
    const hip = leftSideVisible ? joints.leftHip : joints.rightHip;
    const knee = leftSideVisible ? joints.leftKnee : joints.rightKnee;
    const ankle = leftSideVisible ? joints.leftAnkle : joints.rightAnkle;
    // An ankle at or above the knee, or a "shin" tipped past maxShinLean, is a lost landmark,
    // not a leg: it bent the knee angle into false "too deep" warnings. Use the stand-in then.
    const ankleOk = !!(ankle && knee && ankle.y > knee.y &&
      this.calculateAngle(knee, ankle, { x: ankle.x, y: ankle.y - 100 }) <= GUARDS.maxShinLean);
    const foot = ankleOk ? ankle : (hip && knee ? shinFoot(hip, knee) : null);

    if (!shoulder || !hip || !knee || !foot || !isPlausibleSquat(shoulder, hip, knee, foot)) {
      return { joints, isPostureCorrect: true, isTracking: false, warning: 'Position yourself clearly in frame', nextState: { ...prevState, pending: null, streak: 0 } };
    }

    // A real body stays plausible; noise rarely does for several frames in a row.
    const streak = (prevState?.streak || 0) + 1;
    if (streak < GUARDS.stableFrames) {
      return { joints, isPostureCorrect: true, isTracking: false, warning: '', nextState: { ...prevState, pending: null, streak } };
    }

    // 1. Calculate main joints
    const kneeAngle = this.calculateAngle(hip, knee, foot);
    
    // Back lean angle (relative to the vertical line through the hip)
    const hipVertical = { x: hip.x, y: hip.y - 100 };
    const backAngle = this.calculateAngle(shoulder, hip, hipVertical);

    let isPostureCorrect = true;
    let warning = '';
    
    const checkedJoints = JSON.parse(JSON.stringify(joints));
    
    // Back check: if back bends too far forward (> 35 deg)
    if (backAngle > THRESHOLDS.squat.backMax) {
      isPostureCorrect = false;
      warning = 'Keep your back straight! 🧘';
      if (leftSideVisible) {
        checkedJoints.leftShoulder.correct = false;
        checkedJoints.leftHip.correct = false;
      }
      if (rightSideVisible) {
        checkedJoints.rightShoulder.correct = false;
        checkedJoints.rightHip.correct = false;
      }
    }

    // Knee depth check
    if (kneeAngle < THRESHOLDS.squat.kneeTooDeep) {
      isPostureCorrect = false;
      warning = 'Squatting too deep! Protect knees. ⚠️';
      if (leftSideVisible) checkedJoints.leftKnee.correct = false;
      if (rightSideVisible) checkedJoints.rightKnee.correct = false;
    }

    // Leg checks, judged only on a real (detected) ankle, never the stand-in foot.
    // Knees travelling past the toes is normal and safe in a squat as long as the heels stay
    // down, so moderate forward knee travel is NOT a fault (live: a user's knee-forward squat
    // put the shin at 32-33 deg from vertical, which is fine). What IS a fault is extreme
    // forward travel: the shin tipped far over (> kneeForwardMax from vertical), which loads
    // the knee and usually means the hips are not sitting back.
    //
    // Heel lift is deliberately NOT checked. It was tried (heel vs toe height) and measured
    // live: with the phone low and the feet at the bottom edge of the frame, flat-footed
    // standing already read heel-above-toe at a median 23% of foot length, 47% at p90 and up
    // to 89%, so no threshold told a real lift from landmark noise (133 mostly-false warnings
    // in one set). The heel and toe points are still logged and drawn.
    //
    // A shin is only judged when it can be real: ankle below the knee and tipped no more than
    // GUARDS.maxShinLean. Live, a lost ankle near the bottom edge put "shins" at 90-116 deg
    // (pointing upward) and fired 21 false "knees too far forward" warnings in deep squats
    // and while the user was still walking into frame.
    const side = leftSideVisible ? 'left' : 'right';
    const shinLean = ankle ? this.calculateAngle(knee, ankle, { x: ankle.x, y: ankle.y - 100 }) : 180;
    if (ankleOk) {
      if (shinLean > THRESHOLDS.squat.kneeForwardMax) {
        isPostureCorrect = false;
        warning = warning || 'Knees too far forward! Sit your hips back. ⚠️';
        checkedJoints[`${side}Knee`].correct = false;
        checkedJoints[`${side}Ankle`].correct = false;
      }
    }

    // Repetition state tracking
    const { isRepCompleted, ...nextState } = advancePhase(
      prevState,
      {
        upPhase: 'UP',
        downPhase: 'DOWN',
        inDown: kneeAngle <= THRESHOLDS.squat.downAt && isPostureCorrect,
        inUp: kneeAngle >= THRESHOLDS.squat.upAt,
      },
      now
    );

    return { joints: checkedJoints, isPostureCorrect, warning, isRepCompleted, nextState: { ...nextState, streak } };
  },

  /**
   * Evaluates Bicep Curls
   * Rule: Elbow acts as a pivot, shoulder remains stationary (tucked to trunk).
   */
  evaluateBicepCurl(joints, prevState, now = Date.now()) {
    const complete = s =>
      joints[`${s}Shoulder`] && joints[`${s}Elbow`] && joints[`${s}Wrist`] && joints[`${s}Hip`];
    // Each arm is followed on its own, with its own rep state. Following a single arm (the
    // first one seen) ignored the other entirely: live, 10 right-arm curls then 5-6 left-arm
    // curls showed 13, because the idle right arm stayed in view and kept being watched.
    const arms = {};
    let anyPlausible = false;
    let anyTracked = false;
    const flaredSides = [];
    let counted = false;
    let countedSide = null;
    let lastRepAt = prevState?.lastRepAt ?? -Infinity;
    // A seed without per-arm state (the calibration preview starts "already stable" with a
    // top-level streak) applies to both arms.
    const seed = prevState?.streak ? { streak: prevState.streak } : undefined;
    for (const side of ['left', 'right']) {
      const prevArm = prevState?.arms?.[side] ?? seed;
      const arm = complete(side)
        ? evaluateCurlArm(
            {
              shoulder: joints[`${side}Shoulder`],
              elbow: joints[`${side}Elbow`],
              wrist: joints[`${side}Wrist`],
              hip: joints[`${side}Hip`],
            },
            prevArm,
            now
          )
        : { plausible: false, tracked: false, next: { ...prevArm, pending: null, streak: 0 } };
      arms[side] = arm.next;
      anyPlausible = anyPlausible || arm.plausible;
      anyTracked = anyTracked || arm.tracked;
      if (arm.flared) flaredSides.push(side);
      // Both arms curled together finish within a moment of each other: that is one rep,
      // so a rep only counts GUARDS.minRepMs after the last one counted from either arm.
      if (arm.isRepCompleted && !prevArm?.consumed && now - lastRepAt >= GUARDS.minRepMs) {
        counted = true;
        countedSide = side;
        lastRepAt = now;
      }
    }
    // One physical curl counts once. Side-on, ML Kit sometimes puts BOTH labels on the one
    // arm being curled (live: left and right wrists 1-17px apart, both "curled"). Each label
    // then finished its own curl: the right one when it snapped back onto the idle hanging arm
    // while the real arm was still up ("goes up, counts one"), the left one when the arm
    // actually came down ("comes down, counts another"), 1.7s apart. So when a rep counts, a
    // curl the other label has in progress is that same movement: it is marked `consumed`
    // and finishes without counting again. (Simply resetting it is not enough -- the real arm
    // is still up, so it would re-curl and count on the way down.) Alternating curls are
    // unaffected: the idle arm is not mid-curl when the working arm finishes. Facing the
    // camera the two arms are far apart and never confused, and alternating curls overlap
    // (one rises while the other lowers), so the rule only applies when not facing it.
    const sideOn = !isFacingCamera(joints);
    if (countedSide && sideOn) {
      for (const side of ['left', 'right']) {
        if (side !== countedSide && arms[side]?.phase === 'FLEXED') {
          arms[side] = { ...arms[side], consumed: true };
        }
      }
    }
    // And while that already-counted curl is still up, a label that jumps back onto the
    // curling arm starts no new curl of its own. Live: the label that had snapped away (and
    // counted) jumped back onto the still-raised arm, looked like a fresh curl, and counted
    // again on the way down -- twice in one right-arm set.
    if (sideOn) {
      for (const side of ['left', 'right']) {
        const other = side === 'left' ? 'right' : 'left';
        const startedCurl = arms[side]?.phase === 'FLEXED' && prevState?.arms?.[side]?.phase !== 'FLEXED';
        const otherHeld = arms[other]?.phase === 'FLEXED' && arms[other]?.consumed;
        if (startedCurl && otherHeld) arms[side] = { ...arms[side], consumed: true };
      }
    }
    const nextState = { arms, lastRepAt };

    if (!anyPlausible) {
      return { joints, isPostureCorrect: true, isTracking: false, warning: 'Show your arm clearly', nextState };
    }
    if (!anyTracked) {
      return { joints, isPostureCorrect: true, isTracking: false, warning: '', nextState };
    }

    const checkedJoints = JSON.parse(JSON.stringify(joints));
    for (const side of flaredSides) checkedJoints[`${side}Elbow`].correct = false;
    const isPostureCorrect = flaredSides.length === 0;
    return {
      joints: checkedJoints,
      isPostureCorrect,
      warning: isPostureCorrect ? '' : 'Keep your elbow tucked! 🦾',
      isRepCompleted: counted,
      nextState,
    };
  },

  /**
   * Evaluates Pushups
   * Rule: Shoulder-Hip-Knee should stay straight (>= 150 deg). Elbow flexes to <= 100 deg.
   */
  evaluatePushup(joints, prevState, now = Date.now()) {
    if (isFacingCamera(joints)) return turnSideways(joints, prevState);

    // Score whichever side of the body passes the plausibility checks, left first. From the
    // side the far arm is partly hidden, and at the bottom of a rep ML Kit often squashes
    // one forearm to a stub while the other stays clean; falling back keeps tracking alive.
    const sideOf = s => ({
      shoulder: joints[`${s}Shoulder`],
      hip: joints[`${s}Hip`],
      knee: joints[`${s}Knee`],
      elbow: joints[`${s}Elbow`],
      wrist: joints[`${s}Wrist`],
    });
    const side = ['left', 'right'].find(s => {
      const p = sideOf(s);
      return p.shoulder && p.hip && p.knee && p.elbow && p.wrist &&
        isPlausiblePushup(p.shoulder, p.hip, p.knee, p.elbow, p.wrist);
    });

    if (!side) {
      // A body tracked a moment ago gets a few frames' grace: no warning, and the streak is
      // kept so the next good frame is scored at once (the screen holds the last skeleton).
      const misses = (prevState?.misses || 0) + 1;
      if ((prevState?.streak || 0) >= GUARDS.stableFrames && misses <= GUARDS.maxMisses) {
        return { joints, isPostureCorrect: true, isTracking: false, warning: '', nextState: { ...prevState, misses } };
      }
      return { joints, isPostureCorrect: true, isTracking: false, warning: 'Position for pushup', nextState: { ...prevState, pending: null, streak: 0, misses: 0 } };
    }

    const { shoulder, elbow, wrist } = sideOf(side);

    // A real body stays plausible; noise rarely does for several frames in a row.
    const streak = (prevState?.streak || 0) + 1;
    if (streak < GUARDS.stableFrames) {
      return { joints, isPostureCorrect: true, isTracking: false, warning: '', nextState: { ...prevState, pending: null, streak, misses: 0 } };
    }

    // 1. Body line: hips neither sagging nor piked (see bodyLine).
    const line = bodyLine(joints, side, THRESHOLDS.pushup);

    // 2. Arm flex angle
    // Both arms bend together in a pushup. When the other arm also looks like an arm and the
    // two agree, use their average: one arm alone is often half hidden or squashed by ML Kit
    // (live: one arm read 104 while the other read 82 on the same rep).
    let elbowAngle = this.calculateAngle(shoulder, elbow, wrist);
    const other = side === 'left' ? 'right' : 'left';
    const oS = joints[`${other}Shoulder`], oE = joints[`${other}Elbow`], oW = joints[`${other}Wrist`];
    if (oS && oE && oW && similarLength(dist(oS, oE), dist(oE, oW), GUARDS.maxLimbRatio)) {
      const otherAngle = this.calculateAngle(oS, oE, oW);
      if (Math.abs(otherAngle - elbowAngle) <= GUARDS.maxArmDisagree) {
        elbowAngle = (elbowAngle + otherAngle) / 2;
      }
    }

    let isPostureCorrect = true;
    let warning = '';

    const checkedJoints = JSON.parse(JSON.stringify(joints));

    if (!line.ok) {
      isPostureCorrect = false;
      warning = line.sagging ? 'Don\'t sag your hips! 🧘' : 'Hips too high! ⚠️';
      // Both hips go red (whichever side was scored): it is one body line.
      if (checkedJoints.leftHip) checkedJoints.leftHip.correct = false;
      if (checkedJoints.rightHip) checkedJoints.rightHip.correct = false;
    }

    // Repetition tracking
    const { isRepCompleted, ...nextState } = advancePhase(
      prevState,
      {
        upPhase: 'UP',
        downPhase: 'DOWN',
        inDown: elbowAngle <= THRESHOLDS.pushup.downAt && isPostureCorrect,
        inUp: elbowAngle >= THRESHOLDS.pushup.upAt,
        confirmFrames: GUARDS.pushupConfirmFrames,
      },
      now
    );

    return { joints: checkedJoints, isPostureCorrect, warning, isRepCompleted, nextState: { ...nextState, streak, misses: 0 } };
  },

  /**
   * Scores one frame of any exercise in the catalogue (constants/exercises), by name.
   * An exercise without rules is shown but not scored.
   */
  evaluate(exercise, joints, prevState, now = Date.now()) {
    const method = EVALUATORS[exercise];
    if (!method) {
      return { joints, isPostureCorrect: true, warning: '', isRepCompleted: false, isTracking: true, nextState: prevState };
    }
    return this[method](joints, prevState, now);
  },

  /**
   * Lunges, side view. Both knees bend in a lunge, so the rep follows whichever is bent more.
   * Faults: leaning the chest forward, and the front shin tipping far over the toes.
   */
  evaluateLunge(joints, prevState, now = Date.now()) {
    if (isFacingCamera(joints)) return turnSideways(joints, prevState);
    const T = THRESHOLDS.lunge;

    const top = sideWith(joints, ['shoulder', 'hip']);
    const torso = top ? limb(joints, top) : null;
    const legs = SIDES.map(side => {
      const { hip, knee, ankle } = limb(joints, side);
      if (!hip || !knee) return null;
      const thigh = dist(hip, knee);
      // The back leg's shin lies almost flat, so "ankle below the knee" (the squat's test for
      // a real ankle) does not hold here; a lost ankle is told by its length instead.
      // A planted foot also does not teleport: live, the front ankle landmark drifted
      // 30 -> 111 -> 190px over two frames mid-rep, tilting the "shin" to 60-85 deg and
      // raising a false "knee too far forward" that also blocked the rep. An ankle far from
      // where it was last trusted is not used -- unless it stays there for a few frames,
      // which is a real step (see `trustedAnkles` below).
      const anchor = prevState?.ankles?.[side];
      const moved = !!ankle && !!anchor && dist(ankle, anchor) > T.ankleJump * thigh;
      const settled = moved && (prevState?.ankleMoves?.[side] || 0) + 1 >= T.ankleSettleFrames;
      const realAnkle =
        !!ankle && (!moved || settled) && similarLength(thigh, dist(knee, ankle), GUARDS.maxLimbRatio);
      return {
        side,
        hip,
        knee,
        thigh,
        ankle: realAnkle ? ankle : null,
        angle: this.calculateAngle(hip, knee, realAnkle ? ankle : shinFoot(hip, knee)),
        shinLean: realAnkle ? fromVertical(knee, ankle) : null,
        moved,
      };
    }).filter(Boolean);
    // Where each ankle was last trusted, and for how many frames it has been away from there.
    const ankles = { ...prevState?.ankles };
    const ankleMoves = { ...prevState?.ankleMoves };
    for (const side of SIDES) {
      const leg = legs.find(l => l.side === side);
      if (leg?.ankle) {
        ankles[side] = { x: leg.ankle.x, y: leg.ankle.y };
        ankleMoves[side] = 0;
      } else if (leg?.moved) {
        ankleMoves[side] = (ankleMoves[side] || 0) + 1;
      }
    }

    const plausible =
      !!torso &&
      legs.length > 0 &&
      torso.shoulder.y < torso.hip.y &&
      // knees below the hips -- the front thigh may come level with the hip at the bottom
      legs.every(l => l.knee.y > l.hip.y - 0.3 * dist(l.hip, l.knee)) &&
      similarLength(dist(torso.shoulder, torso.hip), dist(legs[0].hip, legs[0].knee), GUARDS.maxTorsoRatio);
    const gate = gateBody(joints, prevState, plausible, 'Position yourself clearly in frame');
    if (gate.early) return { ...gate.early, nextState: { ...gate.early.nextState, ankles, ankleMoves } };

    const bent = Math.min(...legs.map(l => l.angle));
    const checked = JSON.parse(JSON.stringify(joints));
    let ok = true;
    let warning = '';

    // A lunge is a split stance: one foot well in front of the other. Bending both knees
    // with the feet together is a squat -- live, one was counted as a lunge. Seen side-on
    // the feet are then a thigh's length or more apart (live lunges: ~280px apart with a
    // ~170px thigh; squats: 10-40px). When an ankle is not visible this frame, the last
    // known stance is kept.
    const withAnkle = legs.filter(l => l.ankle);
    const split =
      withAnkle.length === 2
        ? Math.abs(withAnkle[0].ankle.x - withAnkle[1].ankle.x) >= T.stanceMin * ((legs[0].thigh + legs[1].thigh) / 2)
        : !!prevState?.split;
    if (!split && bent <= T.upAt - 35) {
      ok = false;
      warning = 'Step one foot forward into a lunge 🦵';
      markWrong(checked, ['leftAnkle', 'rightAnkle']);
    }

    if (fromVertical(torso.shoulder, torso.hip) > T.torsoMax) {
      ok = false;
      warning = warning || 'Keep your chest up! 🧍';
      markWrong(checked, [`${top}Shoulder`, `${top}Hip`]);
    }
    // The front leg is the one whose shin stands closer to upright (the back shin lies
    // almost flat). That needs both shins: with one, the back leg's flat shin was judged as
    // a front knee "too far forward" (live, while the user was getting into position).
    // Only judged while actually lunging.
    const withShin = legs.filter(l => l.shinLean !== null);
    const front = withShin.length === 2 ? withShin.reduce((a, b) => (a.shinLean <= b.shinLean ? a : b)) : null;
    if (front && bent <= T.upAt - 35 && front.shinLean > T.kneeForwardMax) {
      ok = false;
      warning = warning || 'Front knee too far forward! Take a longer step. ⚠️';
      markWrong(checked, [`${front.side}Knee`, `${front.side}Ankle`]);
    }

    const phase = advancePhase(
      prevState,
      {
        upPhase: 'UP',
        downPhase: 'DOWN',
        inDown: bent <= T.downAt && ok,
        inUp: legs.every(l => l.angle >= T.upAt),
        // At the phone's ~5fps the bottom of a brisk lunge lasts only 2-3 frames.
        confirmFrames: GUARDS.pushupConfirmFrames,
      },
      now
    );
    return scored(checked, ok, warning, phase, gate.streak, { ankles, ankleMoves, split });
  },

  /**
   * Romanian deadlifts, side view: a hip hinge. The rep follows the hip angle; the knees must
   * stay nearly straight (bending them is a squat) and the trunk must not drop past flat.
   */
  evaluateRomanianDeadlift(joints, prevState, now = Date.now()) {
    if (isFacingCamera(joints)) return turnSideways(joints, prevState);
    const T = THRESHOLDS.rdl;

    const side = sideWith(joints, ['shoulder', 'hip', 'knee']);
    const p = side ? limb(joints, side) : null;
    const realAnkle = !!p?.ankle && p.ankle.y > p.knee.y;
    const foot = p ? (realAnkle ? p.ankle : shinFoot(p.hip, p.knee)) : null;
    const plausible =
      !!p &&
      p.knee.y > p.hip.y &&
      similarLength(dist(p.shoulder, p.hip), dist(p.hip, p.knee), GUARDS.maxTorsoRatio) &&
      similarLength(dist(p.hip, p.knee), dist(p.knee, foot), GUARDS.maxLimbRatio);
    if (!plausible) {
      const hidden = rdlWithLegsHidden(joints, prevState, now);
      if (hidden) return hidden;
    }
    const gate = gateBody(joints, prevState, plausible, 'Position yourself clearly in frame');
    if (gate.early) return gate.early;

    const hipAngle = this.calculateAngle(p.shoulder, p.hip, p.knee);
    const checked = JSON.parse(JSON.stringify(joints));
    let ok = true;
    let warning = '';

    if (fromVertical(p.shoulder, p.hip) > T.lowestTorso) {
      ok = false;
      warning = 'Too low! Stop when your back is flat. ⚠️';
      markWrong(checked, [`${side}Shoulder`, `${side}Hip`]);
    }
    // Knee bend is judged on a real ankle only, and only while hinging.
    if (realAnkle && hipAngle < T.standAt && this.calculateAngle(p.hip, p.knee, p.ankle) < T.kneeMin) {
      ok = false;
      warning = warning || "Push your hips back, don't squat it! 🍑";
      markWrong(checked, [`${side}Knee`]);
    }

    const phase = advancePhase(
      prevState,
      { upPhase: 'UP', downPhase: 'DOWN', inDown: hipAngle <= T.hingeAt && ok, inUp: hipAngle >= T.standAt },
      now
    );
    // The trunk length is remembered for rdlWithLegsHidden.
    return scored(checked, ok, warning, phase, gate.streak, { torsoLen: dist(p.shoulder, p.hip) });
  },

  /**
   * Bent-over rows, side view. The rep follows the elbow; rowing with the trunk upright is
   * the fault (it turns into a shrug), judged while the arm is pulling -- standing up between
   * sets is not a fault.
   */
  evaluateRow(joints, prevState, now = Date.now()) {
    if (isFacingCamera(joints)) return turnSideways(joints, prevState);
    const T = THRESHOLDS.row;

    const side = SIDES.find(s => {
      const p = limb(joints, s);
      return p.shoulder && p.elbow && p.wrist && p.hip &&
        similarLength(dist(p.shoulder, p.elbow), dist(p.elbow, p.wrist), GUARDS.maxLimbRatio);
    });
    const p = side ? limb(joints, side) : null;
    const plausible = !!p && dist(p.shoulder, p.hip) >= 2 * GUARDS.minSegmentPx && (!p.knee || p.knee.y > p.hip.y);
    const gate = gateBody(joints, prevState, plausible, 'Position yourself clearly in frame');
    if (gate.early) return gate.early;

    const elbowAngle = armAngle(joints, side);
    const checked = JSON.parse(JSON.stringify(joints));
    let ok = true;
    let warning = '';
    if (elbowAngle < T.extendedAt && fromVertical(p.shoulder, p.hip) < T.torsoMin) {
      ok = false;
      warning = 'Lean forward from your hips! 🙇';
      markWrong(checked, [`${side}Shoulder`, `${side}Hip`]);
    }

    const phase = advancePhase(
      prevState,
      { upPhase: 'EXTENDED', downPhase: 'PULLED', inDown: elbowAngle <= T.pulledAt && ok, inUp: elbowAngle >= T.extendedAt },
      now
    );
    return scored(checked, ok, warning, phase, gate.streak);
  },

  /**
   * Shoulder press, front view. A rep is hands at the shoulders -> arms locked out overhead ->
   * back down. Fault: one arm pressing well ahead of the other.
   */
  evaluateShoulderPress(joints, prevState, now = Date.now()) {
    const { leftShoulder: ls, rightShoulder: rs, leftHip: lh, rightHip: rh } = joints;
    if (ls && rs && lh && rh && !isFacingCamera(joints)) return faceCamera(joints, prevState);
    const T = THRESHOLDS.press;

    const width = ls && rs ? dist(ls, rs) : 0;
    const arms = SIDES.map(side => ({ side, ...limb(joints, side) })).filter(
      a => a.shoulder && a.elbow && a.wrist &&
        dist(a.shoulder, a.elbow) >= GUARDS.minSegmentPx / 2 &&
        dist(a.elbow, a.wrist) >= GUARDS.minSegmentPx / 2
    );
    const plausible =
      arms.length > 0 &&
      width >= 2 * GUARDS.minSegmentPx &&
      arms.every(a => dist(a.shoulder, a.elbow) <= GUARDS.maxLimbRatio * width);
    const gate = gateBody(joints, prevState, plausible, 'Show your shoulders and arms clearly');
    if (gate.early) return gate.early;

    const angles = arms.map(a => this.calculateAngle(a.shoulder, a.elbow, a.wrist));
    const racked = arms.every((a, i) => angles[i] <= T.downAt && a.wrist.y < a.elbow.y);
    const locked = arms.every((a, i) => angles[i] >= T.upAt && a.wrist.y < a.shoulder.y);
    const pressing = arms.some(a => a.wrist.y < a.shoulder.y);

    const checked = JSON.parse(JSON.stringify(joints));
    let ok = true;
    if (arms.length === 2 && pressing && Math.abs(arms[0].wrist.y - arms[1].wrist.y) > T.unevenMax * width) {
      ok = false;
      markWrong(checked, ['leftElbow', 'leftWrist', 'rightElbow', 'rightWrist']);
    }

    const phase = advancePhase(
      prevState,
      { upPhase: 'RACKED', downPhase: 'LOCKED', inDown: locked && ok, inUp: racked },
      now
    );
    return scored(checked, ok, 'Press both arms evenly! ⚖️', phase, gate.streak);
  },

  /**
   * Lateral raises, front view. The rep follows how far the arms rise from the trunk.
   * Faults: raising well above shoulder height, and bending the elbows a lot.
   */
  evaluateLateralRaise(joints, prevState, now = Date.now()) {
    const { leftShoulder: ls, rightShoulder: rs, leftHip: lh, rightHip: rh } = joints;
    const torsoSeen = !!(ls && rs && lh && rh);
    if (torsoSeen && !isFacingCamera(joints)) return faceCamera(joints, prevState);
    const T = THRESHOLDS.lateral;

    const arms = SIDES.map(side => ({ side, ...limb(joints, side) })).filter(
      a => a.shoulder && a.elbow && a.hip && dist(a.shoulder, a.elbow) >= GUARDS.minSegmentPx / 2
    );
    const plausible =
      torsoSeen &&
      arms.length > 0 &&
      arms.every(a => a.hip.y > a.shoulder.y && dist(a.shoulder, a.elbow) <= dist(a.shoulder, a.hip) * 1.2);
    const gate = gateBody(joints, prevState, plausible, 'Show your upper body clearly');
    if (gate.early) return gate.early;

    const raise = arms.map(a => this.calculateAngle(a.hip, a.shoulder, a.elbow));
    const checked = JSON.parse(JSON.stringify(joints));
    let ok = true;
    let warning = '';
    arms.forEach((a, i) => {
      if (raise[i] > T.tooHigh) {
        ok = false;
        warning = warning || 'Stop at shoulder height! ✋';
        markWrong(checked, [`${a.side}Elbow`, `${a.side}Wrist`]);
      } else if (a.wrist && raise[i] >= 45 && this.calculateAngle(a.shoulder, a.elbow, a.wrist) < T.elbowMin) {
        ok = false;
        warning = warning || 'Keep your arms almost straight! 💪';
        markWrong(checked, [`${a.side}Elbow`]);
      }
    });

    const highest = Math.max(...raise);
    const phase = advancePhase(
      prevState,
      { upPhase: 'LOWERED', downPhase: 'RAISED', inDown: highest >= T.upAt && ok, inUp: highest <= T.downAt },
      now
    );
    return scored(checked, ok, warning, phase, gate.streak);
  },

  /**
   * Jumping jacks, front view. A rep is arms overhead with feet wide, then back to arms down.
   * Fault: arms going all the way up while the feet stay together (a half jack).
   */
  evaluateJumpingJack(joints, prevState, now = Date.now()) {
    const L = limb(joints, 'left');
    const R = limb(joints, 'right');
    const complete = ['shoulder', 'hip', 'wrist', 'ankle'].every(n => L[n] && R[n]);
    if (complete && !isFacingCamera(joints)) return faceCamera(joints, prevState);
    const T = THRESHOLDS.jacks;

    const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    const trunk = complete ? dist(mid(L.shoulder, R.shoulder), mid(L.hip, R.hip)) : 0;
    const hipWidth = complete ? dist(L.hip, R.hip) : 0;
    const plausible =
      complete &&
      trunk >= 2 * GUARDS.minSegmentPx &&
      hipWidth >= GUARDS.minSegmentPx / 2 &&
      L.shoulder.y < L.hip.y && R.shoulder.y < R.hip.y &&
      L.ankle.y > L.hip.y && R.ankle.y > R.hip.y;
    const gate = gateBody(joints, prevState, plausible, 'Step back so your whole body is in frame');
    if (gate.early) return gate.early;

    const spread = dist(L.ankle, R.ankle) / hipWidth;
    const armsUp = L.wrist.y < L.shoulder.y && R.wrist.y < R.shoulder.y;
    const armsDown = L.wrist.y > L.shoulder.y + 0.3 * trunk && R.wrist.y > R.shoulder.y + 0.3 * trunk;
    // Only fully overhead counts for the fault: on the way up the feet may still be landing.
    const overhead = joints.nose ? L.wrist.y < joints.nose.y && R.wrist.y < joints.nose.y : armsUp;

    const checked = JSON.parse(JSON.stringify(joints));
    let ok = true;
    if (overhead && spread < T.closedFeet) {
      ok = false;
      markWrong(checked, ['leftAnkle', 'rightAnkle']);
    }

    const phase = advancePhase(
      prevState,
      {
        upPhase: 'CLOSED',
        downPhase: 'OPEN',
        inDown: armsUp && spread >= T.openFeet,
        inUp: armsDown,
        // Jacks are quick: about a rep a second, each position lasting only a few frames.
        confirmFrames: GUARDS.pushupConfirmFrames,
        minRepMs: 450,
      },
      now
    );
    return scored(checked, ok, 'Jump your feet out wide! ⭐', phase, gate.streak);
  },

  /**
   * Plank, side view lying: a timed hold. The body line uses the pushup's straight-body check,
   * and the counter is whole seconds held with good form (isRepCompleted fires once per
   * second), so time spent sagging or piked does not count.
   */
  evaluatePlank(joints, prevState, now = Date.now()) {
    if (isFacingCamera(joints)) return turnSideways(joints, prevState);

    const side = SIDES.find(s => {
      const p = limb(joints, s);
      const end = p.ankle || p.knee;
      return p.shoulder && p.hip && p.knee && end &&
        similarLength(dist(p.shoulder, p.hip), dist(p.hip, p.knee), GUARDS.maxTorsoRatio) &&
        // body line closer to horizontal than vertical
        Math.abs(p.shoulder.x - end.x) > 1.2 * Math.abs(p.shoulder.y - end.y);
    });
    const gate = gateBody(joints, prevState, !!side, 'Get into a plank position');
    if (gate.early) return gate.early;

    const line = bodyLine(joints, side, THRESHOLDS.plank);
    const checked = JSON.parse(JSON.stringify(joints));
    if (!line.ok) markWrong(checked, ['leftHip', 'rightHip']);

    // Time since the previous scored frame, capped so a stall cannot add a burst of seconds.
    const before = prevState?.heldMs || 0;
    const gained = line.ok && prevState?.lastAt ? Math.min(now - prevState.lastAt, 1000) : 0;
    const heldMs = before + gained;
    return {
      joints: checked,
      isPostureCorrect: line.ok,
      warning: line.ok ? '' : line.sagging ? "Don't sag your hips! 🧘" : 'Hips too high! ⚠️',
      isRepCompleted: Math.floor(heldMs / 1000) > Math.floor(before / 1000),
      nextState: { ...prevState, pending: null, streak: gate.streak, misses: 0, heldMs, lastAt: now },
    };
  },

  /**
   * Glute bridges, lying on the back, side view. The rep follows hip extension: the hips rise
   * from below the shoulder-knee line up to it. Faults: arching past straight, and feet too
   * far from the hips at the top.
   */
  evaluateGluteBridge(joints, prevState, now = Date.now()) {
    if (isFacingCamera(joints)) return turnSideways(joints, prevState);
    const T = THRESHOLDS.bridge;

    const side = sideWith(joints, ['shoulder', 'hip', 'knee']);
    const p = side ? limb(joints, side) : null;
    const thigh = p ? dist(p.hip, p.knee) : 0;
    const plausible =
      !!p &&
      similarLength(dist(p.shoulder, p.hip), thigh, GUARDS.maxTorsoRatio) &&
      // lying: the shoulder-knee line is closer to horizontal than vertical...
      Math.abs(p.shoulder.x - p.knee.x) > Math.abs(p.shoulder.y - p.knee.y) &&
      // ...and the knees are up, not hanging below the hips as when standing
      p.knee.y < p.hip.y + 0.3 * thigh;
    const gate = gateBody(joints, prevState, plausible, 'Lie on your back with your knees bent');
    if (gate.early) return gate.early;

    // The angle is unsigned; a hip above the shoulder-knee line has gone past straight.
    const angle = this.calculateAngle(p.shoulder, p.hip, p.knee);
    const dx = p.knee.x - p.shoulder.x;
    const lineY = dx === 0
      ? (p.shoulder.y + p.knee.y) / 2
      : p.shoulder.y + ((p.knee.y - p.shoulder.y) * (p.hip.x - p.shoulder.x)) / dx;
    const extension = p.hip.y < lineY ? 360 - angle : angle;

    const checked = JSON.parse(JSON.stringify(joints));
    let ok = true;
    let warning = '';
    if (extension > T.archMax) {
      ok = false;
      warning = "Don't over-arch your lower back! ⚠️";
      markWrong(checked, ['leftHip', 'rightHip']);
    }
    const realAnkle = !!p.ankle && p.ankle.y > p.knee.y;
    if (realAnkle && extension >= T.topAt - 10 && this.calculateAngle(p.hip, p.knee, p.ankle) > T.kneeMax) {
      ok = false;
      warning = warning || 'Bring your feet closer to your hips 🦶';
      markWrong(checked, [`${side}Knee`, `${side}Ankle`]);
    }

    const phase = advancePhase(
      prevState,
      { upPhase: 'LOWERED', downPhase: 'RAISED', inDown: extension >= T.topAt && ok, inUp: extension <= T.bottomAt },
      now
    );
    return scored(checked, ok, warning, phase, gate.streak);
  },

  /**
   * Sit-ups, lying on the back, side view. The rep follows the hip angle closing as the trunk
   * comes up to the knees. Fault: straight legs (they pull on the lower back).
   */
  evaluateSitUp(joints, prevState, now = Date.now()) {
    if (isFacingCamera(joints)) return turnSideways(joints, prevState);
    const T = THRESHOLDS.situp;

    const side = sideWith(joints, ['shoulder', 'hip', 'knee']);
    const p = side ? limb(joints, side) : null;
    const thigh = p ? dist(p.hip, p.knee) : 0;
    const plausible =
      !!p &&
      similarLength(dist(p.shoulder, p.hip), thigh, GUARDS.maxTorsoRatio) &&
      // not standing: a standing knee hangs a full thigh below the hip
      p.knee.y - p.hip.y < 0.7 * thigh;
    const gate = gateBody(joints, prevState, plausible, 'Lie on your back with your knees bent');
    if (gate.early) return gate.early;

    const hipAngle = this.calculateAngle(p.shoulder, p.hip, p.knee);
    const checked = JSON.parse(JSON.stringify(joints));
    let ok = true;
    const realAnkle = !!p.ankle && dist(p.knee, p.ankle) >= GUARDS.minSegmentPx;
    if (realAnkle && this.calculateAngle(p.hip, p.knee, p.ankle) > T.kneeMax) {
      ok = false;
      markWrong(checked, [`${side}Knee`, `${side}Ankle`]);
    }

    const phase = advancePhase(
      prevState,
      { upPhase: 'LYING', downPhase: 'SAT_UP', inDown: hipAngle <= T.upAt && ok, inUp: hipAngle >= T.downAt },
      now
    );
    return scored(checked, ok, 'Keep your knees bent! 🦵', phase, gate.streak);
  },
};

/** Exercise name (constants/exercises) -> its PostureEngine method. */
const EVALUATORS = {
  'Deep Squats': 'evaluateSquat',
  'Bicep Curls': 'evaluateBicepCurl',
  Pushups: 'evaluatePushup',
  Lunges: 'evaluateLunge',
  'Romanian Deadlifts': 'evaluateRomanianDeadlift',
  'Bent-over Rows': 'evaluateRow',
  'Shoulder Press': 'evaluateShoulderPress',
  'Lateral Raises': 'evaluateLateralRaise',
  'Jumping Jacks': 'evaluateJumpingJack',
  Plank: 'evaluatePlank',
  'Glute Bridges': 'evaluateGluteBridge',
  'Sit-ups': 'evaluateSitUp',
};

/** Exercises with form rules; a catalogue entry missing here would be shown but never scored. */
export const SUPPORTED_EXERCISES = Object.keys(EVALUATORS);

/**
 * Romanian deadlift with the legs hidden. Filmed side-on with a loaded barbell, the plates
 * pass in front of the knees and shins at the bottom of every rep, and without a knee the
 * hip angle cannot be measured. But in this lift the legs stay close to vertical, so the
 * trunk's lean from vertical is ~180 minus the hip angle, and the rep can be followed from
 * the shoulder and hip alone.
 *
 * Only for a body that was already tracked with its legs in view: the trunk must still be
 * the same length as then (ML Kit's guess at a hidden body is not trusted otherwise). The
 * knee-bend check is skipped -- there is no knee to judge. Returns null when not applicable.
 */
const rdlWithLegsHidden = (joints, prevState, now) => {
  const T = THRESHOLDS.rdl;
  const tracked = (prevState?.streak || 0) >= GUARDS.stableFrames && prevState?.torsoLen;
  const side = sideWith(joints, ['shoulder', 'hip']);
  if (!tracked || !side) return null;
  const { shoulder, hip } = limb(joints, side);
  const len = dist(shoulder, hip);
  if (len < 0.6 * prevState.torsoLen || len > 1.5 * prevState.torsoLen) return null;

  const lean = fromVertical(shoulder, hip);
  const checked = JSON.parse(JSON.stringify(joints));
  const ok = lean <= T.lowestTorso;
  if (!ok) markWrong(checked, [`${side}Shoulder`, `${side}Hip`]);
  const phase = advancePhase(
    prevState,
    { upPhase: 'UP', downPhase: 'DOWN', inDown: lean >= 180 - T.hingeAt && ok, inUp: lean <= 180 - T.standAt },
    now
  );
  return scored(checked, ok, 'Too low! Stop when your back is flat. ⚠️', phase, prevState.streak, {
    torsoLen: prevState.torsoLen,
  });
};

const faceCamera = (joints, prevState) =>
  notTracked(joints, { ...prevState, pending: null, streak: 0 }, FACE_CAMERA_WARNING);

/**
 * Elbow angle of a side-view arm, averaged with the other arm when that one also looks like an
 * arm and the two agree (one arm alone is often half hidden; see the pushup).
 */
const armAngle = (joints, side) => {
  const p = limb(joints, side);
  const angle = PostureEngine.calculateAngle(p.shoulder, p.elbow, p.wrist);
  const o = limb(joints, side === 'left' ? 'right' : 'left');
  if (o.shoulder && o.elbow && o.wrist && similarLength(dist(o.shoulder, o.elbow), dist(o.elbow, o.wrist), GUARDS.maxLimbRatio)) {
    const other = PostureEngine.calculateAngle(o.shoulder, o.elbow, o.wrist);
    if (Math.abs(other - angle) <= GUARDS.maxArmDisagree) return (angle + other) / 2;
  }
  return angle;
};

/**
 * One arm of a bicep curl. `prev` is that arm's own state from the previous frame.
 * Returns whether the arm looks like an arm (`plausible`), whether it has been stable long
 * enough to be scored (`tracked`), its form and rep verdicts, and its next state.
 */
function evaluateCurlArm({ shoulder, elbow, wrist, hip }, prev, now) {
  if (!isPlausibleCurl(shoulder, elbow, hip)) {
    return { plausible: false, tracked: false, next: { ...prev, pending: null, streak: 0 } };
  }

  // Arm continuity. ML Kit can hop between the two arms (or swap their labels) from one
  // frame to the next. Seated, one arm rested bent on the lap ("curled") and the other hung
  // ("extended"), so every hop looked like a full curl: 6 phantom reps without moving. A
  // shoulder or hip that teleports means a different arm: forget the rep in progress and
  // re-earn the stable streak, rather than let the other arm finish it.
  const trunk = dist(shoulder, hip);
  const anchor = prev?.anchor;
  const jumped =
    !!anchor &&
    Math.max(dist(shoulder, anchor.shoulder), dist(hip, anchor.hip)) > GUARDS.maxJumpRatio * trunk;
  const base = jumped
    ? { phase: 'EXTENDED', lastRepAt: prev?.lastRepAt, pending: null, streak: 0, repFlared: false }
    : prev;
  const tracked = { anchor: { shoulder, hip } };

  // A real body stays plausible; noise rarely does for several frames in a row.
  const streak = (base?.streak || 0) + 1;
  if (streak < GUARDS.stableFrames) {
    return { plausible: true, tracked: false, next: { ...base, ...tracked, pending: null, streak } };
  }

  // 1. Elbow angle (flexion/extension)
  const elbowAngle = PostureEngine.calculateAngle(shoulder, elbow, wrist);

  // 2. Elbow tuck check (shoulder-elbow relative to hip vertical trunk)
  const shoulderAngle = PostureEngine.calculateAngle(elbow, shoulder, hip);

  // From the front, ML Kit's elbow landmark slides up and out as the arm folds (measured:
  // 69px below the shoulder hanging, level with it at the top; tuck reading 26-45 deg
  // mid-lift on an arm reading 1-16 deg while hanging). So the flare is only judged while
  // the upper arm clearly hangs AND the arm is mostly straight -- otherwise every lift was a
  // "fault" and no rep counted. A flare seen there still spoils the whole rep: it is carried
  // in `repFlared` until the arm is next seen hanging tucked, so a curl done with the elbow
  // out from the start is never counted just because its top could not be judged.
  // "Hanging" scales with the body: a fixed pixel margin let a user standing a few metres
  // back (trunk ~150px, hanging elbow ~75px down) be judged mid-fold with the elbow only
  // 21px down, read as a 50 deg flare, and lose the rep.
  const armHanging = elbow.y - shoulder.y > 0.3 * trunk;
  const judgeFlare = armHanging && elbowAngle >= THRESHOLDS.curl.judgeFlareFrom;
  const flared = judgeFlare && shoulderAngle > THRESHOLDS.curl.tuckMax;
  const repFlared = judgeFlare ? flared : !!base?.repFlared;

  // The wrist keeps a clean signal when the elbow doesn't: how far it hangs below the
  // shoulder, as a fraction of the trunk. Measured ~0.9 with the arm hanging, ~-0.4 at the
  // top of a real curl. It decides "extended" outright, because at the top of the curl the
  // unreliable elbow can produce any angle, including a falsely straight one.
  const wristDrop = (wrist.y - shoulder.y) / trunk;

  // A brisk curl's top lasts 1-2 frames at ~15 poses/s (measured: 141 -> 41 -> 128 deg in
  // under 400ms), which the 3-frame confirmation always dropped -- so a frame where the elbow
  // angle and the wrist height *both* say "fully curled" may confirm the top on its own. But
  // a single glitch frame looks exactly like that: live, ML Kit put a hanging arm's wrist at
  // the shoulder for one frame, the arm read hanging again on both sides of it, and that
  // counted as a rep with nobody moving. What tells them apart is the next frame: after a
  // real top the arm is still on its way down (the real fast curl read drop 0.40), after a
  // glitch the wrist is straight back at the hip. So the lone "fully curled" frame is only
  // remembered (`sureTop`), and confirmed by the following frame still being partway up.
  const fullyCurled =
    elbowAngle <= THRESHOLDS.curl.surelyFlexedAt && wristDrop <= THRESHOLDS.curl.handAtShoulder;
  const topConfirmed = !!base?.sureTop && wristDrop < THRESHOLDS.curl.handAtHip;

  // Repetition tracking
  const { isRepCompleted, ...nextState } = advancePhase(
    base,
    {
      upPhase: 'EXTENDED',
      downPhase: 'FLEXED',
      // A raised wrist alone is also a straight arm lifted sideways, so it only counts as
      // curled when the elbow is visibly bent too.
      inDown:
        (topConfirmed ||
          elbowAngle <= THRESHOLDS.curl.flexedAt ||
          (wristDrop <= THRESHOLDS.curl.handAtShoulder && elbowAngle < THRESHOLDS.curl.extendedAt)) &&
        !repFlared,
      inUp: wristDrop >= THRESHOLDS.curl.handAtHip,
      downSure: topConfirmed,
    },
    now
  );

  return {
    plausible: true,
    tracked: true,
    flared,
    isRepCompleted,
    next: {
      ...nextState,
      ...tracked,
      streak,
      repFlared,
      sureTop: fullyCurled && !repFlared,
      // An already-counted curl stays consumed until it finishes (see evaluateBicepCurl).
      consumed: nextState.phase === 'FLEXED' && !!base?.consumed,
    },
  };
}
