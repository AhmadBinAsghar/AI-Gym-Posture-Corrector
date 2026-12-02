import { exerciseByName } from '../constants/exercises';

/** What the coach says once when a workout begins, so the user can set up the phone. */
const DEFAULT_INTRO = 'Place your phone so your whole body is in the frame, then start.';

export const introFor = exercise => exerciseByName(exercise)?.intro || DEFAULT_INTRO;
