/**
 * The exercise catalogue: one entry per exercise, and the single place that describes it.
 * The dashboard cards, the camera (orientation, outline, spoken set-up), the calorie
 * estimate and the history screen all read from here, so adding an exercise means adding an
 * entry here plus its form rules in utils/postureEngine.js (PostureEngine.evaluate).
 *
 * Only exercises a single phone camera can actually judge are listed: the joints that decide
 * the rep and the form must be visible from one side or from the front. Bench presses, machine
 * and cable work are left out on purpose -- the bench, the machine or the other arm hides them.
 *
 * Fields:
 *  name        shown everywhere and stored in the history (do not rename: old logs use it)
 *  category    dashboard filter: 'Legs' | 'Upper Body' | 'Core' | 'Cardio'
 *  view        how the user stands to the camera: 'side' or 'front'
 *  lying       filmed lying on the floor: the camera turns to landscape
 *  guide       body outline on the camera: 'full' | 'upper' | 'lying'
 *  hold        a timed hold (plank): the counter is seconds held with good form, not reps
 *  burnRate    estimated kcal per active second
 *  steadyJoints joints this exercise keeps still (name endings): drawn with extra smoothing,
 *              as ML Kit jitters a lot on still legs seen side-on (utils/jointSmoother)
 */
export const EXERCISES = [
  {
    id: 'squats',
    name: 'Deep Squats',
    category: 'Legs',
    target: 'Quads, Glutes & Hamstrings',
    duration: '3 Sets x 10 Reps',
    icon: '🏋️',
    view: 'side',
    guide: 'full',
    burnRate: 0.15,
    hint: 'Stand so the outline covers you',
    intro:
      'Deep squats. Place your phone a few meters away, facing your side, so your whole body is in the frame. Then start squatting.',
    reminder: "I can't see you. Please step back so your whole body is in the frame.",
    steps: [
      'Stand with your feet shoulder-width apart, toes turned slightly out.',
      'Push your hips back and bend your knees, keeping your chest up.',
      'Lower until your thighs are about parallel to the floor.',
      'Keep your heels on the floor and your back straight.',
      'Push through your heels to stand back up.',
    ],
  },
  {
    id: 'lunges',
    name: 'Lunges',
    category: 'Legs',
    target: 'Quads, Glutes & Hamstrings',
    duration: '3 Sets x 10 Reps each leg',
    icon: '🦵',
    view: 'side',
    guide: 'full',
    burnRate: 0.13,
    hint: 'Stand side-on so the outline covers you',
    intro:
      'Lunges. Place your phone a few meters away, facing your side, so your whole body is in the frame. Step forward and lower your back knee towards the floor.',
    reminder: "I can't see you. Please step back so your whole body is in the frame.",
    steps: [
      'Stand tall with your feet hip-width apart.',
      'Take a big step forward with one leg.',
      'Lower until both knees bend to about 90°, back knee close to the floor.',
      'Keep your chest up and your front knee above your ankle.',
      'Push back up to standing and switch legs.',
    ],
  },
  {
    id: 'rdl',
    name: 'Romanian Deadlifts',
    category: 'Legs',
    target: 'Hamstrings, Glutes & Lower Back',
    duration: '3 Sets x 10 Reps',
    icon: '🏋️‍♂️',
    view: 'side',
    guide: 'full',
    burnRate: 0.14,
    hint: 'Stand side-on so the outline covers you',
    intro:
      'Romanian deadlifts. Place your phone a few meters away at a slight angle to your side, so your whole body is in the frame and the weight does not hide your knees. Push your hips back with soft knees, then stand tall.',
    reminder: "I can't see you. Please step back so your whole body is in the frame.",
    steps: [
      'Stand holding a barbell, dumbbells or a backpack in front of your thighs, knees slightly bent.',
      'Push your hips back and slide the weights down the front of your legs.',
      'Keep your back flat and your knees only slightly bent - this is not a squat.',
      'Stop when your back is about flat or you feel a stretch in your hamstrings.',
      'Squeeze your glutes and stand back up.',
    ],
  },
  {
    id: 'bridge',
    name: 'Glute Bridges',
    steadyJoints: ['Ankle', 'Heel', 'FootIndex'],
    category: 'Legs',
    target: 'Glutes & Hamstrings',
    duration: '3 Sets x 15 Reps',
    icon: '🍑',
    view: 'side',
    lying: true,
    guide: 'lying',
    burnRate: 0.08,
    hint: 'Lie on your back so your body fills the outline',
    intro:
      'Glute bridges. Stand your phone sideways on the floor, a couple of meters to your side. Lie on your back with your knees bent, then lift your hips.',
    reminder: "I can't see you. Line your whole body up with the outline.",
    steps: [
      'Lie on your back with your knees bent and feet flat, close to your hips.',
      'Rest your arms by your sides, palms down.',
      'Squeeze your glutes and lift your hips until shoulders, hips and knees form a line.',
      'Keep your hips level - do not twist to one side or arch your lower back at the top.',
      'Lower your hips slowly back to the floor.',
    ],
  },
  {
    id: 'curls',
    name: 'Bicep Curls',
    category: 'Upper Body',
    target: 'Biceps & Forearms',
    duration: '3 Sets x 12 Reps',
    icon: '💪',
    view: 'front',
    guide: 'upper',
    burnRate: 0.08,
    hint: 'Stand so your arm fills the outline',
    intro:
      'Bicep curls. Put the phone at chest height facing you, so your shoulder, arm and hand fill the frame. Then start curling.',
    reminder: "I can't see you. Come a little closer so your shoulder, arm and hand fill the outline.",
    steps: [
      'Stand tall holding the weights, arms straight, palms facing forward.',
      'Keep your elbows tucked in at your sides.',
      'Curl the weights up towards your shoulders.',
      'Do not swing your body or let your elbows drift out.',
      'Lower slowly until your arms are straight again.',
    ],
  },
  {
    id: 'press',
    name: 'Shoulder Press',
    category: 'Upper Body',
    target: 'Shoulders & Triceps',
    duration: '3 Sets x 10 Reps',
    icon: '🙌',
    view: 'front',
    guide: 'upper',
    burnRate: 0.1,
    hint: 'Face the camera so your upper body fills the outline',
    intro:
      'Shoulder press. Put the phone at chest height facing you, a couple of meters away, so your arms fit in the frame when raised. Start with your hands at your shoulders.',
    reminder: "I can't see you. Face the camera so your upper body and arms are in the frame.",
    steps: [
      'Stand facing the camera with the weights at shoulder height, palms forward.',
      'Brace your core and keep your back straight.',
      'Press both weights straight up until your arms are straight.',
      'Keep both arms moving together.',
      'Lower the weights back to your shoulders with control.',
    ],
  },
  {
    id: 'lateral',
    name: 'Lateral Raises',
    category: 'Upper Body',
    target: 'Side Shoulders',
    duration: '3 Sets x 12 Reps',
    icon: '🤸',
    view: 'front',
    guide: 'upper',
    burnRate: 0.08,
    hint: 'Face the camera so your upper body fills the outline',
    intro:
      'Lateral raises. Put the phone at chest height facing you, a couple of meters away. Raise your arms out to the side up to shoulder height.',
    reminder: "I can't see you. Face the camera so your upper body and arms are in the frame.",
    steps: [
      'Stand facing the camera with the weights at your sides.',
      'Keep a small bend in your elbows.',
      'Raise your arms out to the side up to shoulder height.',
      'Do not lift higher than your shoulders or shrug.',
      'Lower your arms slowly.',
    ],
  },
  {
    id: 'rows',
    name: 'Bent-over Rows',
    category: 'Upper Body',
    target: 'Back, Lats & Biceps',
    duration: '3 Sets x 10 Reps',
    icon: '🚣',
    view: 'side',
    guide: 'full',
    burnRate: 0.11,
    hint: 'Stand side-on so the outline covers you',
    intro:
      'Bent-over rows. Place your phone a few meters away, facing your side, so your whole body is in the frame. Lean forward from the hips and pull the weight to your stomach.',
    reminder: "I can't see you. Please step back so your whole body is in the frame.",
    steps: [
      'Hold the weights with your feet hip-width apart and knees slightly bent.',
      'Lean forward from your hips, keeping your back flat.',
      'Let your arms hang straight down.',
      'Pull the weights up to your stomach, squeezing your shoulder blades together.',
      'Lower with control and stay bent forward for the whole set.',
    ],
  },
  {
    id: 'pushups',
    name: 'Pushups',
    steadyJoints: ['Ankle', 'Heel', 'FootIndex'],
    category: 'Upper Body',
    target: 'Chest, Shoulders & Triceps',
    duration: '3 Sets x 15 Reps',
    icon: '🧘',
    view: 'side',
    lying: true,
    guide: 'lying',
    burnRate: 0.12,
    hint: 'Lie down so your body fills the outline',
    intro:
      'Pushups. Stand your phone sideways on the floor, a couple of meters to your side, so your whole body is in the frame. Then start your pushups.',
    reminder: "I can't see you. Line your whole body up with the outline.",
    steps: [
      'Put your hands a little wider than your shoulders.',
      'Keep your body in a straight line from head to heels.',
      'Brace your core so your hips do not sag or rise.',
      'Lower your chest until your elbows bend to about 90°.',
      'Push back up until your arms are straight.',
    ],
  },
  {
    id: 'plank',
    name: 'Plank',
    // a still hold: the whole body
    steadyJoints: ['Shoulder', 'Elbow', 'Wrist', 'Hip', 'Knee', 'Ankle', 'Heel', 'FootIndex'],
    category: 'Core',
    target: 'Core, Shoulders & Glutes',
    duration: '3 Sets x 30-60 Seconds',
    icon: '🧱',
    view: 'side',
    lying: true,
    guide: 'lying',
    hold: true,
    burnRate: 0.07,
    hint: 'Get into a plank so your body fills the outline',
    intro:
      'Plank. Stand your phone sideways on the floor, a couple of meters to your side. Hold a straight line from shoulders to ankles. I count the seconds you hold good form.',
    reminder: "I can't see you. Line your whole body up with the outline.",
    steps: [
      'Rest on your forearms with your elbows under your shoulders.',
      'Step your feet back so your body forms a straight line.',
      'Squeeze your glutes and tighten your stomach.',
      'Do not let your hips sag or rise.',
      'Breathe steadily and hold. Only good-form seconds count.',
    ],
  },
  {
    id: 'crunches',
    name: 'Crunches',
    // the legs stay put; only the head and shoulders move
    steadyJoints: ['Knee', 'Ankle', 'Heel', 'FootIndex'],
    category: 'Core',
    target: 'Upper Abs',
    duration: '3 Sets x 15 Reps',
    icon: '🔥',
    view: 'side',
    lying: true,
    guide: 'lying',
    burnRate: 0.08,
    hint: 'Lie on your back so your body fills the outline',
    intro:
      'Crunches. Stand your phone sideways on the floor, a couple of meters to your side. Lie on your back with your knees bent, then lift your head and shoulders.',
    reminder: "I can't see you. Line your whole body up with the outline.",
    steps: [
      'Lie on your back with your knees bent and feet flat on the floor, close to your hips.',
      'Cross your arms on your chest or rest your fingertips by your ears.',
      'Tighten your stomach and lift your head and shoulder blades clearly off the floor.',
      'Keep your lower back and hips on the floor - do not sit all the way up.',
      'Lower your shoulders all the way back to the floor, then repeat.',
    ],
  },
  {
    id: 'jacks',
    name: 'Jumping Jacks',
    category: 'Cardio',
    target: 'Full Body & Heart Rate',
    duration: '3 Sets x 30 Reps',
    icon: '⭐',
    view: 'front',
    guide: 'full',
    burnRate: 0.17,
    hint: 'Face the camera so the outline covers you',
    intro:
      'Jumping jacks. Place your phone a few meters away facing you, so your whole body fits in the frame with your arms up. Then start jumping.',
    reminder: "I can't see you. Please step back so your whole body is in the frame.",
    steps: [
      'Stand facing the camera, feet together, arms at your sides.',
      'Jump your feet out wide while raising your arms overhead.',
      'Jump back to feet together with your arms down.',
      'Land softly and keep a steady rhythm.',
    ],
  },
];

export const CATEGORIES = ['All', 'Legs', 'Upper Body', 'Core', 'Cardio'];

const BY_NAME = Object.fromEntries(EXERCISES.map(e => [e.name, e]));

/** The catalogue entry for an exercise name (as stored in the history), or undefined. */
export const exerciseByName = name => BY_NAME[name];

/** Timed holds count seconds, not repetitions. */
export const isHoldExercise = name => !!BY_NAME[name]?.hold;

/** "Reps" or "Secs": the unit of the counter for this exercise. */
export const repUnit = name => (isHoldExercise(name) ? 'Secs' : 'Reps');
