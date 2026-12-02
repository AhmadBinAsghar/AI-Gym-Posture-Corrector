import React from 'react';
import { Canvas, Group, Path, Circle } from '@shopify/react-native-skia';

/**
 * Eye / eye-off icon for password fields, drawn with Skia (already in the app), so no icon
 * font or extra native package is needed. Outlines follow the widely used 24x24 Lucide
 * "eye" and "eye-off" icons (ISC licence), scaled to `size`.
 */
const EYE = 'M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0';
const EYE_OFF = [
  'M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49',
  'M14.084 14.158a3 3 0 0 1-4.242-4.242',
  'M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143',
  'M2 2l20 20',
];

const EyeIcon = ({ off = false, size = 22, color = '#9CA3AF' }) => {
  const s = size / 24;
  const stroke = { style: 'stroke', strokeWidth: 2, strokeCap: 'round', strokeJoin: 'round', color };
  return (
    <Canvas style={{ width: size, height: size }} pointerEvents="none">
      <Group transform={[{ scale: s }]}>
        {off ? (
          EYE_OFF.map(d => <Path key={d} path={d} {...stroke} />)
        ) : (
          <>
            <Path path={EYE} {...stroke} />
            <Circle cx={12} cy={12} r={3} {...stroke} />
          </>
        )}
      </Group>
    </Canvas>
  );
};

export default EyeIcon;
