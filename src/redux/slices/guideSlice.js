import { createSlice } from '@reduxjs/toolkit';

/**
 * Which exercises' how-to guides this device has already shown. The guide opens by itself
 * the first time an exercise is started; after that it is only opened from the camera's
 * info button. Persisted (see store.js), so it survives restarts.
 */
const guideSlice = createSlice({
  name: 'guides',
  initialState: { seen: {} },
  reducers: {
    markGuideSeen: (state, action) => {
      state.seen[action.payload] = true;
    },
  },
});

export const { markGuideSeen } = guideSlice.actions;
export default guideSlice.reducer;
