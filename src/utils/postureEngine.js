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
  // Jumping jacks, front view, in leg lengths (hip to ankle), which vary far less between body
  // types than hip width. Live (12-02): feet together median 0.19 (p90 0.27), a full jack
  // 0.8-1.6. footOut: each foot this far outside its own hip (a step moves only one foot).
  // sureOpenFeet: wide enough for a single frame to count. Jump (for the fault): feet lifted
  // jumpLift above the floor level of the last floorWindowMs, for 2+ frames and at most
  // jumpMaxMs, landed below landedLift; the warning is held warnHoldMs.
  jacks: {
    openFeet: 0.45, closedFeet: 0.3, footOut: 0.12, sureOpenFeet: 0.6,
    jumpLift: 0.3, landedLift: 0.15, jumpMaxMs: 600, floorWindowMs: 2000, warnHoldMs: 1500,
    maxOpenMs: 1500, // feet apart longer than this before closing is a stance, not a jack
    liftNearMs: 400, // a rep needs the feet off the floor (jumpLift) within this of the wide moment
    settleFrames: 2, // feet-together frames needed after locking on before a jack can start
  },
  // Plank, side view lying: the same straight-body limits as the pushup.
  // Live (12-03): good holds read 169-178 deg (shoulder-hip-ankle); a deliberate sag started
  // at 169-171 (hips ~4-5% of body length low) and only reached 165 a second later, close to
  // the floor -- warned too late. A forearm plank is low: hips resting fully on the floor bend
  // the line only ~15 deg (live: 12-16 with the body "merged with the floor"), so the warning
  // must come at about half of that: sagMin 173 (7 deg), cleared above sagClear (hysteresis),
  // judged on the median of the last smoothFrames readings so one jumpy frame neither raises
  // nor clears it. feetMissingMs: the sag cannot be judged without the ankles (the knee line
  // misses it), so after this long without them the user is told to get the feet in frame.
  plank: {
    sagMin: 173, sagClear: 175, pikeMin: 155, pikeClear: 158, hipMin: 150, smoothFrames: 5,
    feetMissingMs: 800,
  },
  // Glute bridge, lying on the back: hip extension (shoulder-hip-knee, past 180 when the hips
  // rise above the shoulder-knee line). archMax: over-arching the lower back at the top.
  // kneeMax: feet too far from the hips (knee angle at the top). Lying flat with the knees up
  // reads ~135 (thighs ~45 deg off the floor), so "lowered" needs headroom above that.
  // minRise: the hips must lift this many thigh lengths above where they rested in the last
  // restWindowMs (live real bridges: 0.4-0.55; legs sliding with the hips down: ~0).
  // archMax/archHyst: over-arch from 188 (live normal bridges 177-184, arched 183-201), held
  // until below archMax - archHyst. twistMax/twistHyst: left-right hip gap in thighs (live level
  // 0.06-0.2, twisted 0.23-0.40), held until below twistMax - twistHyst.
  bridge: {
    topAt: 160, bottomAt: 145, archMax: 188, archHyst: 6, kneeMax: 120, minRise: 0.3, restWindowMs: 5000,
    twistMax: 0.3, twistHyst: 0.08,
  },
  // Crunch, lying on the back, measured from the side. Lifts are in degrees above the user's own
  // lying position (hip as pivot), mainly the HEAD (hip -> nose); see evaluateCrunch for why.
  // Live (12-02): lying still the head read 0-9 deg; real crunches +12 to +36; the shoulders
  // barely moved. upAt: a rep. partialAt: a lift this big that stops short of upAt gets
  // "lift higher". downAt: back down. restBand: frames this close to lying feed the reference.
  // shoulderMin: the shoulders must come up at least this much (not just the head nodding).
  // tooHighAt / headTooHighAt: a sit-up, not a crunch. hipLiftMax: hips off the floor, in
  // upper-body lengths. kneeMax/kneeHyst: knee opened past this = feet too far from the hips
  // (live good set 31-60 deg, feet slid away 115-179), held until below kneeMax - kneeHyst.
  // warnHoldMs: how long "lift higher" stays up. maxCurlMs: a "crunch" longer than this means
  // the lying reference was wrong. headRestBand: a lying frame's head may be at most this far
  // ABOVE the reference (half-up frames between back-to-back reps must not feed it). restMin:
  // the reference always keeps this many latest lying frames, however old (see evaluateCrunch).
  // Live (12-03): full crunches raised the head +25 to +50 deg and the shoulders +12 to +30;
  // the small lifts the user did NOT want counted reached head +14/+15, shoulders +6 to +11.
  // upAt 18 / shoulderMin 8 sit between. A sit-up start read shoulders +43 before tracking was
  // lost, the biggest crunch +31: tooHighAt 40. Then (12-03, later) full crunches peaked at
  // +13 to +19 while a sit-up read +29 to +39 just before tracking was lost: tooHighAt 28.
  // One fixed line for everyone (12-03): a proper crunch lifts the shoulder blades off the floor
  // (about 30 deg of upper-back curl, ACE/ACSM). The camera cannot see the shoulder blades;
  // head +12 with the shoulders up +4 is that point as the side camera sees it: every real
  // crunch recorded passed it, a head nod alone does not. Below it: "lift higher".
  // kneeFrames: the knee is judged on the median of this many recent readings (the leg
  // landmarks jitter; single frames at 123-127 deg gave false "knees bent" warnings). maxCurlMs: staying up longer than this is not
  // one crunch (the user pulsed half-up for 20s) -- they must lie back down before the next.
  crunch: {
    upAt: 12, partialAt: 8, downAt: 6, shoulderDownAt: 4, restBand: 6, headRestBand: 4, shoulderMin: 4, tooHighAt: 28,
    headTooHighAt: 55, hipLiftMax: 0.4, kneeMax: 120, kneeHyst: 10, warnHoldMs: 1500,
    restWindowMs: 5000, restMin: 10, restHipBand: 0.2, maxCurlMs: 6000, partialFrames: 2, confirmFrames: 2,
    kneeFrames: 5, headCarryMs: 400,
  },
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
  // Front-view exercises only ask the user to turn when the ratio is below this. 0.65 is for
  // telling side-on from not side-on; facing the camera live (jumping jacks, 12-02) read 0.6-0.7
  // with the arms down and 0.4-0.5 with them overhead (the shoulders lift and narrow), while
  // side-on read 0.0-0.4. Using 0.65 rejected most frames and every arms-up frame.
  frontFacingMin: 0.35,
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
export const isFacingCamera = (joints, minRatio = GUARDS.facingRatio) => {
  const { leftShoulder: ls, rightShoulder: rs, leftHip: lh, rightHip: rh } = joints || {};
  if (!ls || !rs || !lh || !rh) return false;
  const width = dist(ls, rs);
  const torso = dist(
    { x: (ls.x + rs.x) / 2, y: (ls.y + rs.y) / 2 },
    { x: (lh.x + rh.x) / 2, y: (lh.y + rh.y) / 2 }
  );
  return torso >= GUARDS.minSegmentPx && width / torso > minRatio;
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
  return { hipAngle, sagging, useAnkle, ok: hipAngle >= limit };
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
    if (ls && rs && lh && rh && !isFacingCamera(joints, GUARDS.frontFacingMin)) return faceCamera(joints, prevState);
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
    if (torsoSeen && !isFacingCamera(joints, GUARDS.frontFacingMin)) return faceCamera(joints, prevState);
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
   * Jumping jacks, front view, judged on the LEGS. A rep is both feet jumping out wide and
   * back together; the arms are free (and ML Kit cannot follow them at jack speed anyway).
   * Fault: jumping with the feet staying together.
   */
  evaluateJumpingJack(joints, prevState, now = Date.now()) {
    const L = limb(joints, 'left');
    const R = limb(joints, 'right');
    const complete = ['shoulder', 'hip', 'ankle'].every(n => L[n] && R[n]);
    // Facing is checked only while finding the user. At the top of every jack the arms swing
    // up and lift the shoulders, which narrows them on camera (live: 0.18-0.37 for that one
    // frame) -- exactly the frame where the feet are wide, so checking it there threw the
    // jack away. Nobody turns sideways mid-set.
    const tracked = (prevState?.streak || 0) >= GUARDS.stableFrames;
    const T = THRESHOLDS.jacks;
    if (complete && !tracked && !isFacingCamera(joints, GUARDS.frontFacingMin)) {
      // Still finding the user. A frame with the feet wide is mid-jack (shoulders narrowed by
      // the arm swing), not a sideways body: skip it without restarting the lock-on count.
      // Restarting there meant a user who started jumping before the app locked on was never
      // picked up (live: jacks 2.2 legs wide ignored; only ~3 frames between jumps).
      const leg = (dist(L.hip, L.ankle) + dist(R.hip, R.ankle)) / 2;
      if (dist(L.ankle, R.ankle) / leg >= T.openFeet) return notTracked(joints, prevState);
      return faceCamera(joints, prevState);
    }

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

    // Distances in leg lengths (hip to ankle), which vary far less between body types than
    // hip width does.
    const leg = (dist(L.hip, L.ankle) + dist(R.hip, R.ankle)) / 2;
    const spread = dist(L.ankle, R.ankle) / leg;

    // A jack moves BOTH feet out from under the hips at once. Live (12-02) every false rep had
    // only one foot out (a step: 0.54-0.61 legs out on one side, ~0 on the other) or the hips
    // travelling sideways (walking into place), while every real jack had both feet outward.
    const midX = (L.hip.x + R.hip.x) / 2;
    const footOut = (hip, ankle) => ((ankle.x - hip.x) * (Math.sign(hip.x - midX) || 1)) / leg;
    const bothOut = footOut(L.hip, L.ankle) >= T.footOut && footOut(R.hip, R.ankle) >= T.footOut;
    const open = spread >= T.openFeet && bothOut;

    // Jump detection, for the fault. A jump lifts the feet off the floor for a moment: the
    // ankles rise above the floor level seen over the last couple of seconds. Live: jumps read
    // a 0.43-0.76 leg lift lasting 150-220ms; walking or shifting lifted longer than 2s, and
    // single-frame "lifts" were landmark noise.
    const ankleY = (L.ankle.y + R.ankle.y) / 2;
    const floor = (prevState?.floor || []).filter(f => now - f.t <= T.floorWindowMs);
    floor.push({ t: now, y: ankleY });
    const lift = (Math.max(...floor.map(f => f.y)) - ankleY) / leg;
    let jump = prevState?.jump || null;
    let closedJumpAt = prevState?.closedJumpAt ?? -Infinity;
    let justFlagged = false;
    if (lift >= T.jumpLift) {
      jump = jump
        ? { ...jump, frames: jump.frames + 1, maxSpread: Math.max(jump.maxSpread, spread), last: now }
        : { start: now, last: now, frames: 1, maxSpread: spread };
    } else if (jump && lift < T.landedLift) {
      // Landed: a real jump (not a one-frame blip, not a slow shift) with the feet never wide.
      const isJump = jump.frames >= 2 && jump.last - jump.start <= T.jumpMaxMs;
      if (isJump && jump.maxSpread < T.openFeet) {
        closedJumpAt = now;
        justFlagged = true;
      }
      jump = null;
    }

    // A jack is a JUMP: the feet leave the floor at the wide moment. Live, standing still and
    // just sliding the feet apart (lift 0.00-0.04) counted a rep; every real jack lifted
    // 0.59-1.09 leg lengths there. The lift can peak a frame before or after the widest frame,
    // so a lift within liftNearMs of the open phase counts.
    const lastLiftAt = lift >= T.jumpLift ? now : (prevState?.lastLiftAt ?? -Infinity);
    const airborne = now - lastLiftAt <= T.liftNearMs;

    // Only after the user has been seen standing with the feet together since locking on can a
    // jack start. Live, the app locked on while the user was still getting up (hips rising,
    // legs straightening, feet apart) and counted that as the first rep.
    const firstScored = gate.streak === GUARDS.stableFrames;
    const closedRun = spread <= T.closedFeet ? (firstScored ? 0 : prevState?.closedRun || 0) + 1 : 0;
    const settled = (!firstScored && !!prevState?.settled) || closedRun >= T.settleFrames;

    // The warning stays up for a moment after the landing so it can be read and spoken; the
    // jump itself counts against form accuracy once.
    const warn = now - closedJumpAt <= T.warnHoldMs;
    const checked = JSON.parse(JSON.stringify(joints));
    if (warn) markWrong(checked, ['leftAnkle', 'rightAnkle']);

    const { isRepCompleted: closedAgain, ...phase } = advancePhase(
      prevState,
      {
        upPhase: 'CLOSED',
        downPhase: 'OPEN',
        inDown: open && settled,
        inUp: spread <= T.closedFeet,
        // At ~15fps a brisk jack is wide for only 1-2 frames. Both feet clearly out is not
        // something a stray landmark produces, so one such frame is enough.
        downSure: open && settled && spread >= T.sureOpenFeet,
        confirmFrames: GUARDS.pushupConfirmFrames,
        minRepMs: 450,
      },
      now
    );
    // A jack is quick. Feet held apart for seconds and then brought together is a stance, not
    // a jack: live, a wide stance held 4s (and another hovering half-apart for 5s) each counted
    // a rep when the feet finally closed.
    const stillOpen = phase.phase === 'OPEN' && prevState?.phase === 'OPEN';
    const openedAt = phase.phase === 'OPEN' ? (stillOpen ? prevState.openedAt : now) : null;
    // Whether the feet left the floor during this open phase.
    const openJumped = phase.phase === 'OPEN' ? (stillOpen && !!prevState.openJumped) || airborne : false;
    const isRepCompleted =
      closedAgain &&
      now - (prevState?.openedAt ?? now) <= T.maxOpenMs &&
      (!!prevState?.openJumped || airborne);
    return {
      joints: checked,
      isPostureCorrect: !justFlagged,
      warning: warn ? 'Jump your feet out wide! ⭐' : '',
      isRepCompleted,
      nextState: {
        ...phase, streak: gate.streak, misses: 0, floor, jump, closedJumpAt, openedAt,
        lastLiftAt, openJumped, closedRun, settled,
      },
    };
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

    const T = THRESHOLDS.plank;
    // Feet out of the frame: say so instead of guessing the body line from the knees. Live
    // (12-03) the feet sat at the frame's edge and were missing in 4 of 10 frames; the app
    // judged from the knees, could not see the sag, and gave no hint. Seconds stop meanwhile.
    const hasFeet = SIDES.some(s => {
      const { ankle, hip } = limb(joints, s);
      return !!ankle && !!hip && dist(ankle, hip) >= GUARDS.minSegmentPx;
    });
    const feetGoneAt = hasFeet ? null : prevState?.feetGoneAt ?? now;
    if (feetGoneAt !== null && now - feetGoneAt >= T.feetMissingMs) {
      return notTracked(
        joints,
        { ...prevState, pending: null, streak: gate.streak, misses: 0, feetGoneAt, lastAt: null },
        'Move so your feet are in the frame too 👣'
      );
    }
    const raw = bodyLine(joints, side, T);
    // Signed bend: + hips below the straight line (sag), - above it (pike), in degrees.
    const bend = (raw.sagging ? 1 : -1) * (180 - raw.hipAngle);
    const bends = [...(prevState?.bends || []), bend].slice(-T.smoothFrames);
    const sorted = [...bends].sort((a, b) => a - b);
    const mid = (sorted[(sorted.length - 1) >> 1] + sorted[sorted.length >> 1]) / 2;
    const was = prevState?.fault; // 'sag' | 'pike' | undefined
    const sagAt = raw.useAnkle ? 180 - T.sagMin : 180 - T.hipMin;
    const sagOff = raw.useAnkle ? 180 - T.sagClear : sagAt;
    const pikeAt = raw.useAnkle ? 180 - T.pikeMin : 180 - T.hipMin;
    const pikeOff = raw.useAnkle ? 180 - T.pikeClear : pikeAt;
    const fault =
      mid > (was === 'sag' ? sagOff : sagAt) ? 'sag' : -mid > (was === 'pike' ? pikeOff : pikeAt) ? 'pike' : undefined;
    const line = { ok: !fault, sagging: fault === 'sag' };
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
      nextState: {
        ...prevState, pending: null, streak: gate.streak, misses: 0, heldMs, lastAt: now, bends, fault, feetGoneAt,
      },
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

    // The hips must actually leave the floor. The angle alone cannot tell a bridge from lying
    // flat with the legs slid out straight: both read ~180. Live (12-02), sliding the feet away
    // and back with the hips on the floor (hip height unchanged) counted three reps, and a
    // half lift while turning counted another; real bridges lifted the hips 0.4-0.55 thighs.
    // The resting level is the lowest the hips have been in the last few seconds of lying down.
    // It is not updated during a bridge: otherwise a bridge held longer than the window became
    // the new "rest", which read as lowered and counted the rep with the hips still up.
    const bridging = prevState?.phase === 'RAISED';
    const hipRest = bridging
      ? prevState?.hipRest || []
      : [...(prevState?.hipRest || []).filter(h => now - h.t <= T.restWindowMs), { t: now, y: p.hip.y }];
    const rise = hipRest.length ? (Math.max(...hipRest.map(h => h.y)) - p.hip.y) / thigh : 0;
    const lifted = rise >= T.minRise;

    const checked = JSON.parse(JSON.stringify(joints));
    let ok = true;
    let warning = '';

    // Twisting: lying on the back seen side-on, the two hips sit almost on top of each other
    // on screen (live: 0.06-0.2 thighs apart). Rolling the pelvis to one side pulls them apart
    // (live: 0.23-0.40, shoulders up to 0.53). Like the arch below, once flagged it stays until
    // clearly level again, so a reading hovering at the limit cannot flicker the warning away.
    // Judged only with the hips off the floor, i.e. during a bridge: rolling onto a side to get
    // up (or shifting while lying between reps) is not a bridge fault and must not cost accuracy.
    // Limit: a side-on camera sees one hip dropping below the other, but a pelvis turning
    // towards or away from the camera mostly moves in depth -- live it looked the same as
    // pushing the hips higher -- so that kind of twist cannot be judged reliably.
    const hipGap = joints.leftHip && joints.rightHip ? Math.abs(joints.leftHip.y - joints.rightHip.y) / thigh : 0;
    const offFloor = rise >= T.minRise / 2;
    const twisting =
      offFloor && (hipGap > T.twistMax || (!!prevState?.twisting && hipGap > T.twistMax - T.twistHyst));
    if (twisting) {
      ok = false;
      warning = "Keep your hips level, don't twist! ⚠️";
      markWrong(checked, ['leftHip', 'rightHip']);
    }

    // Form is judged only on a bridge in progress, not while lying down between reps. Over-
    // arching: live, a "hips too high" bridge read 183-201 (a normal one 177-184), flickering
    // across the old 195 limit -- the warning needs ~0.7s steady to show, so it never did.
    const arching = lifted && (extension > T.archMax || (!!prevState?.arching && extension > T.archMax - T.archHyst));
    if (arching) {
      ok = false;
      warning = warning || "Don't over-arch your lower back! ⚠️";
      markWrong(checked, ['leftHip', 'rightHip']);
    }
    const realAnkle = !!p.ankle && p.ankle.y > p.knee.y;
    if (lifted && realAnkle && extension >= T.topAt - 10 && this.calculateAngle(p.hip, p.knee, p.ankle) > T.kneeMax) {
      ok = false;
      warning = warning || 'Bring your feet closer to your hips 🦶';
      markWrong(checked, [`${side}Knee`, `${side}Ankle`]);
    }

    const phase = advancePhase(
      prevState,
      {
        upPhase: 'LOWERED',
        downPhase: 'RAISED',
        inDown: extension >= T.topAt && lifted && ok,
        inUp: extension <= T.bottomAt || rise < T.minRise / 3,
      },
      now
    );
    return scored(checked, ok, warning, phase, gate.streak, { hipRest, twisting, arching });
  },

  /**
   * Crunches, lying on the back, side view. A rep lifts the head and shoulders off the floor
   * while the lower back and hips stay down. The rep follows how far the head (hip -> nose;
   * the shoulders when the face is not seen) rises above where it was lying down a moment
   * ago, so a phone that is not perfectly level on the floor does not matter. The shoulders
   * must come up a little too.
   * Faults: sitting all the way up (that is a sit-up), hips lifting, straight legs.
   */
  evaluateCrunch(joints, prevState, now = Date.now()) {
    if (isFacingCamera(joints)) return turnSideways(joints, prevState);
    const T = THRESHOLDS.crunch;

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

    // Upper-body elevation in degrees: 0 with the shoulder level with the hip, 90 sitting
    // straight up (screen y grows downward).
    const elevation =
      (Math.atan2(p.hip.y - p.shoulder.y, Math.abs(p.shoulder.x - p.hip.x)) * 180) / Math.PI;

    // Lying reference: the TYPICAL (median) upper-body angle and hip height of the last few
    // seconds of lying. It is not updated during a crunch, or a held crunch would become the
    // new "lying". Live (12-02) the first version used the single flattest angle and lowest
    // hips instead: one glitched frame became the reference, lying flat then read as "lifted"
    // and "hips up", the app never saw the user back down, and "Keep your hips on the floor"
    // stayed on for 20 seconds with no rep counted.
    const curled = prevState?.phase === 'CURLED';
    // Restart from lying on the first scored frame after the body was (re)found: lying frames
    // from before tracking was lost may be from another position. Live (12-02) such leftovers
    // put the reference 8 deg low, the user never looked "back down", the first crunches were lost.
    const fresh = gate.streak === GUARDS.stableFrames;
    // Staying up longer than maxCurlMs is not one crunch. Live (12-03) the user stayed half-up
    // for 20s pulsing a few degrees up and down, and every pulse counted as a rep. Now nothing
    // counts until they lie back down (mustLower). If they never seem to get back down, the
    // lying reference itself must be wrong: start it again (`stuck`).
    const tooLong = !fresh && curled && now - (prevState?.curledAt ?? now) > T.maxCurlMs;
    const lowerSince = tooLong ? now : prevState?.mustLower ? prevState.lowerSince : null;
    const stuck = fresh || (lowerSince !== null && now - lowerSince > T.maxCurlMs);
    const median = values => {
      const s = [...values].sort((a, b) => a - b);
      return s[Math.floor(s.length / 2)];
    };
    // The head (hip -> nose) is the main measure. Live (12-02, two sessions): the shoulder
    // landmark was unreliable lying side-on -- the hip-to-shoulder length jumped between 144 and
    // 398px within seconds and the shoulders read barely +1-7 deg in real crunches -- while the
    // head held steady lying (3-5 deg) and rose +12 to +36 in every crunch.
    const headElev = joints.nose
      ? (Math.atan2(p.hip.y - joints.nose.y, Math.abs(joints.nose.x - p.hip.x)) * 180) / Math.PI
      : null;
    // Old lying frames age out, but the latest restMin always stay. Live (12-02) with
    // back-to-back crunches the user never lay fully flat for 5s: the whole reference expired,
    // the next half-up frame became "lying" (head ref 4 -> 10 -> 17 deg), and the real crunches
    // after it no longer looked lifted -- 2 reps counted out of 8.
    const prevRest = prevState?.rest || [];
    const kept = stuck
      ? []
      : prevRest.filter((r, i) => now - r.t <= T.restWindowMs || i >= prevRest.length - T.restMin);
    const refOf = (list, key) => {
      const vals = list.map(r => r[key]).filter(v => v !== null && v !== undefined);
      return vals.length ? median(vals) : null;
    };
    // Scale for the hip check: the typical hip-to-shoulder length while lying, not this
    // frame's (which jumped with the shoulder landmark).
    const torso = refOf(kept, 'torso') ?? dist(p.shoulder, p.hip);
    // Only frames that look like lying feed the reference: the start of a crunch (or the hips
    // coming up) must not drag the "lying" median towards itself and cancel the movement out.
    const keptHead = refOf(kept, 'head');
    // Only a frame HIGHER than the reference is limited. A flatter one (head, shoulders or hips
    // lower) is always more lying-like and always accepted: live (12-02) the body was found
    // again on a half-up frame (head 22 deg), that frame became the reference, every real lying
    // frame after it (head 0-5) was "too different" and rejected, and it never corrected itself.
    const looksLying =
      !kept.length ||
      (elevation - refOf(kept, 'elev') <= T.restBand &&
        (headElev === null || keptHead === null || headElev - keptHead <= T.headRestBand) &&
        Math.abs(refOf(kept, 'hipY') - p.hip.y) / torso <= T.restHipBand);
    const rest = curled && !stuck && !tooLong
      ? prevState?.rest || []
      : looksLying
        ? [...kept, { t: now, elev: elevation, head: headElev, hipY: p.hip.y, torso: dist(p.shoulder, p.hip) }]
        : kept;
    const lyingElev = refOf(rest, 'elev') ?? elevation;
    const lyingHead = refOf(rest, 'head');
    const lyingHipY = refOf(rest, 'hipY') ?? p.hip.y;
    const shoulderLift = elevation - lyingElev;
    const headLift = headElev !== null && lyingHead !== null ? headElev - lyingHead : null;
    // How far up the crunch is: the head when it is seen, the shoulders otherwise.
    // A frame without the nose keeps the last head reading for a moment (the shoulders alone
    // read about half the head's lift, so falling back to them looked like dropping down).
    const lastHead = prevState?.lastHead;
    const carried = lastHead && now - lastHead.t <= T.headCarryMs ? lastHead.lift : null;
    const lift = headLift ?? carried ?? shoulderLift;
    const crunching = lift > T.downAt;

    const checked = JSON.parse(JSON.stringify(joints));
    let ok = true;
    let warning = '';
    let formBroke = false; // sat up or hips off the floor

    if (shoulderLift > T.tooHighAt || (headLift ?? 0) > T.headTooHighAt) {
      ok = false;
      formBroke = true;
      warning = "Don't sit all the way up, just lift your shoulders! ⚠️";
      markWrong(checked, [`${side}Shoulder`, `${side}Hip`]);
    }
    if (crunching && (lyingHipY - p.hip.y) / torso > T.hipLiftMax) {
      ok = false;
      formBroke = true;
      warning = warning || 'Keep your hips on the floor! ⚠️';
      markWrong(checked, ['leftHip', 'rightHip']);
    }
    // Knees bent with the feet close to the hips, checked the whole time the user is in
    // position (live, a good set read 31-60 deg; feet slid away read 115-179). Once flagged it
    // stays until clearly bent again, so a reading at the limit cannot flicker it away.
    const realAnkle = !!p.ankle && dist(p.knee, p.ankle) >= GUARDS.minSegmentPx;
    const rawKnee = realAnkle ? this.calculateAngle(p.hip, p.knee, p.ankle) : null;
    const kneeHist = [...(prevState?.kneeHist || []), ...(rawKnee !== null ? [rawKnee] : [])].slice(-T.kneeFrames);
    // true median (the middle two averaged): with 2 readings the upper one alone is a blip
    const kneeAngle = kneeHist.length
      ? (median(kneeHist) + [...kneeHist].sort((x, y) => x - y)[Math.ceil(kneeHist.length / 2) - 1]) / 2
      : null;
    const kneesOut =
      kneeAngle !== null
        ? kneeAngle > T.kneeMax || (!!prevState?.kneesOut && kneeAngle > T.kneeMax - T.kneeHyst)
        : !!prevState?.kneesOut;
    if (kneesOut) {
      ok = false;
      warning = warning || 'Keep your knees bent, feet close to your hips! 🦵';
      markWrong(checked, [`${side}Knee`, `${side}Ankle`]);
    }

    // A lift that comes up partway and goes back down without reaching upAt: tell the user
    // instead of silently not counting it. It must last 2+ frames (one-frame landmark blips
    // are not attempts). The message is held a moment so it can be read and spoken; the
    // attempt counts against accuracy once.
    let attempt = curled || lowerSince !== null ? null : prevState?.attempt || null;
    let partialAt = prevState?.partialAt ?? -Infinity;
    let justPartial = false;
    if (!curled && lowerSince === null && lift >= T.partialAt) {
      attempt = { peak: Math.max(attempt?.peak ?? -Infinity, lift), frames: (attempt?.frames || 0) + 1 };
    } else if (attempt && lift <= T.downAt) {
      if (attempt.frames >= T.partialFrames && attempt.peak < T.upAt) {
        partialAt = now;
        justPartial = true;
      }
      attempt = null;
    }
    const partialShown = now - partialAt <= T.warnHoldMs;
    if (justPartial) ok = false;
    if (partialShown && !warning) warning = 'Lift your head and shoulders higher! ⬆️';

    // Back down: head AND shoulders near lying. Live (12-03) while pulsing half-up the head
    // dipped to +1..+5 but the shoulders stayed +6..+8 up (lying back down read 0-2).
    const backDown = lift <= T.downAt && shoulderLift <= T.shoulderDownAt;
    // Up too long: back to lying (no rep), and say so until they lie down.
    const mustLower = !stuck && lowerSince !== null && !backDown;
    if (mustLower && !warning) warning = 'Lower your shoulders to the floor between crunches ⬇️';

    const phase = advancePhase(
      stuck || tooLong ? { ...prevState, phase: 'LYING', pending: null } : prevState,
      {
        upPhase: 'LYING',
        downPhase: 'CURLED',
        // The shoulders must come up a little too: the head alone nodding forward is not a crunch.
        inDown: lift >= T.upAt && shoulderLift >= T.shoulderMin && ok && !mustLower,
        // Back down means back down: near the lying position. (A rule that also accepted "most
        // of the way down from the peak" made every small pulse while staying up a rep.)
        inUp: backDown,
        // Up: one frame with BOTH the head (+18) and the shoulders (+8) clearly up is enough --
        // jitter does not lift both that far at once. Live (12-03) with 2 frames required, real
        // crunches (head +25, shoulders +11-15) reached the first frame and then a single
        // in-between frame fell short: nothing counted all session. Back down still needs 2.
        downSure: true,
        confirmFrames: T.confirmFrames,
      },
      now
    );
    const nowCurled = phase.phase === 'CURLED';
    if (nowCurled) attempt = null;
    const curledAt = nowCurled ? (curled && !stuck && !tooLong ? prevState.curledAt : now) : null;
    // A rep whose form broke on the way (sat all the way up, hips) is not counted; the warning
    // already counted it as a mistake. Not the knee check: live (12-03) a good crunch read a
    // 121 deg knee for one frame on the way down and was thrown away (a rep cannot START with
    // the legs out, as inDown needs ok).
    const faulted = nowCurled ? (curled && !stuck && !!prevState?.faulted) || formBroke : false;
    const { isRepCompleted, ...nextPhase } = phase;

    return {
      joints: checked,
      isPostureCorrect: ok,
      warning: ok && !partialShown && !mustLower ? '' : warning,
      isRepCompleted: isRepCompleted && !prevState?.faulted,
      nextState: {
        ...nextPhase, streak: gate.streak, misses: 0, rest, curledAt, kneesOut, attempt, partialAt, faulted,
        mustLower, lowerSince: mustLower ? lowerSince : null, kneeHist,
        lastHead: headLift !== null ? { t: now, lift: headLift } : lastHead,
      },
    };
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
  Crunches: 'evaluateCrunch',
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
