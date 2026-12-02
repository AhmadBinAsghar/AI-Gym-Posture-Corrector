import { NativeModules } from 'react-native';
import { EXERCISES } from '../constants/exercises';

/**
 * Screen orientation lock: a native module on both platforms (Android: OrientationModule.kt,
 * iOS: modules/react-native-pose-landmarker/ios/OrientationLock.swift). The app is portrait
 * everywhere except the camera for floor exercises (pushups, plank, ...), which films a body
 * lying down and needs the wide side of the screen. A no-op where the module does not exist
 * (Jest).
 */
const native = NativeModules.OrientationLock;

/** The exercises filmed lying down, which get a landscape camera. */
export const LANDSCAPE_EXERCISES = EXERCISES.filter(e => e.lying).map(e => e.name);

export const wantsLandscape = exercise => LANDSCAPE_EXERCISES.includes(exercise);

export const lockLandscape = () => native?.lockLandscape?.();
export const lockPortrait = () => native?.lockPortrait?.();
