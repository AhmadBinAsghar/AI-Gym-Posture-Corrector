import { createSlice } from '@reduxjs/toolkit';
import { exerciseByName, isHoldExercise } from '../../constants/exercises';

const initialState = {
  activeExercise: null, // an exercise name from constants/exercises, or null
  isRecording: false,
  reps: 0,
  calories: 0,
  duration: 0, // in seconds
  
  // Real-time joint correctness statuses
  isPostureCorrect: true,
  isTracking: false, // true while a person is detected in frame
  isCalibrationFrame: false, // true while the simulated calibration skeleton is shown
  postureWarning: '', // "Keep your back straight!", etc.
  
  // High-performance state tracking
  totalFrames: 0,
  correctFrames: 0,
  mistakes: 0, // form warnings shown during the workout (see recordMistake)
  accuracyScore: 100, // percentage, see accuracyOf
  
  // Active coordinate state for Skia canvas (simulated/live skeleton)
  joints: {
    nose: { x: 0, y: 0 },
    leftShoulder: { x: 0, y: 0, correct: true },
    rightShoulder: { x: 0, y: 0, correct: true },
    leftElbow: { x: 0, y: 0, correct: true },
    rightElbow: { x: 0, y: 0, correct: true },
    leftWrist: { x: 0, y: 0, correct: true },
    rightWrist: { x: 0, y: 0, correct: true },
    leftHip: { x: 0, y: 0, correct: true },
    rightHip: { x: 0, y: 0, correct: true },
    leftKnee: { x: 0, y: 0, correct: true },
    rightKnee: { x: 0, y: 0, correct: true },
    leftAnkle: { x: 0, y: 0, correct: true },
    rightAnkle: { x: 0, y: 0, correct: true },
  }
};

/**
 * Form accuracy, as a user reads it: "how many of my reps did I do right".
 *  - Rep exercises: good reps / (good reps + mistakes), where a mistake is each time a form
 *    warning appeared on screen. It used to be the share of tracked camera frames with correct
 *    form, so two wrong jumps among ten good jacks -- each wrong on about one frame out of
 *    hundreds -- still read 100%.
 *  - Timed holds (plank) have no reps: there it is the share of tracked time held in good form.
 */
const accuracyOf = state => {
  if (isHoldExercise(state.activeExercise)) {
    return state.totalFrames ? Math.round((state.correctFrames / state.totalFrames) * 100) : 100;
  }
  const attempts = state.reps + state.mistakes;
  return attempts ? Math.round((state.reps / attempts) * 100) : 100;
};

const exerciseSlice = createSlice({
  name: 'exercise',
  initialState,
  reducers: {
    startWorkout: (state, action) => {
      state.activeExercise = action.payload; // Name of exercise
      state.isRecording = true;
      state.reps = 0;
      state.calories = 0;
      state.duration = 0;
      state.isPostureCorrect = true;
      state.isTracking = false; // the clock starts once a person is actually detected
      state.postureWarning = '';
      state.totalFrames = 0;
      state.correctFrames = 0;
      state.mistakes = 0;
      state.accuracyScore = 100;
    },
    
    // "duration" is active time: it only runs while a person is being tracked, so an
    // empty frame (or the simulated calibration skeleton) earns no time or calories.
    incrementDuration: (state) => {
      if (state.isRecording && state.isTracking && !state.isCalibrationFrame) {
        state.duration += 1;
        // estimated calories burned, per exercise (see constants/exercises)
        const burnRate = exerciseByName(state.activeExercise)?.burnRate ?? 0.15;
        state.calories = Math.floor(state.duration * burnRate);
      }
    },
    
    updateSkeleton: (state, action) => {
      const { joints, isPostureCorrect, warning, isRepCompleted, isTracking = true, isCalibration = false } = action.payload;
      
      // Replace (not merge) so joints that are no longer detected disappear from the skeleton.
      state.joints = { ...initialState.joints, ...joints };
      state.isTracking = isTracking;
      state.isCalibrationFrame = isCalibration;
      
      if (!state.isRecording && !isCalibration) return;
      
      state.postureWarning = warning || '';
      // No person in frame: neither a good nor a bad frame, so don't touch accuracy or reps.
      if (!isTracking) {
        state.isPostureCorrect = true;
        return;
      }
      
      state.isPostureCorrect = isPostureCorrect;
      // Calibration frames use simulated joints: show feedback but never score them.
      if (isCalibration) return;
      state.totalFrames += 1;
      if (isPostureCorrect) {
        state.correctFrames += 1;
      }
      if (isRepCompleted) {
        state.reps += 1;
      }
      state.accuracyScore = accuracyOf(state);
    },

    // A form warning has just appeared on screen: one mistake (see accuracyOf). Called once per
    // warning shown, not per frame, so a fault held for a few seconds counts once.
    recordMistake: (state) => {
      if (!state.isRecording) return;
      state.mistakes += 1;
      state.accuracyScore = accuracyOf(state);
    },
    
    // Lets the smoothing timer update the banner when no new camera frame arrives.
    setPostureWarning: (state, action) => {
      if (state.isRecording) state.postureWarning = action.payload || '';
    },

    stopWorkout: (state) => {
      state.isRecording = false;
    },
    
    resetWorkoutState: () => initialState,
  }
});

export const {
  startWorkout,
  incrementDuration,
  updateSkeleton,
  setPostureWarning,
  recordMistake,
  stopWorkout,
  resetWorkoutState,
} = exerciseSlice.actions;

export default exerciseSlice.reducer;
