import { Dimensions, PixelRatio } from 'react-native';

/**
 * Responsive font size.
 *
 * Fonts used to be a percentage of the screen height (hp('1.6%')), which made text tiny on short
 * phones (about 10dp on a 640dp-tall screen) and oversized on tall tablets. rf() instead starts
 * from the size on a typical 360dp-wide phone and follows the screen's short side at half
 * strength, clamped, so small phones stay readable and tablets grow a little but not a lot.
 * The user's system font-size setting still applies on top, as with any Text.
 *
 * The short side is used so the value is the same in portrait and landscape.
 */
const BASE_WIDTH = 360;
const MIN_FACTOR = 0.85;
const MAX_FACTOR = 1.4;

const { width, height } = Dimensions.get('window');
const ratio = Math.min(width, height) / BASE_WIDTH;

export const rf = size => {
  const factor = Math.min(MAX_FACTOR, Math.max(MIN_FACTOR, 1 + (ratio - 1) * 0.5));
  return PixelRatio.roundToNearestPixel(size * factor);
};
