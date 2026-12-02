import { configureStore } from '@reduxjs/toolkit';

// The phone reports no connection.
jest.mock('@react-native-community/netinfo', () => {
  const api = { fetch: async () => ({ isConnected: mockConnected }), addEventListener: () => () => {} };
  return { __esModule: true, default: api, ...api };
});
let mockConnected = false;

const mockUpload = jest.fn(async () => []);
jest.mock('../src/api/supabase', () => ({
  SupabaseService: { uploadWorkoutLogs: (...a) => mockUpload(...a), fetchWorkoutHistory: async () => [] },
}));

let mockMem;
jest.mock('../src/utils/storage', () => ({
  LocalStorage: {
    getHistory: async () => mockMem.history,
    saveHistory: async v => {
      mockMem.history = v;
    },
    getSyncQueue: async () => mockMem.queue,
    saveSyncQueue: async v => {
      mockMem.queue = v;
    },
    addToSyncQueue: async log => {
      mockMem.queue = [...mockMem.queue, log];
    },
  },
}));

const history = require('../src/redux/slices/historySlice').default;
const { addWorkoutLog, syncPendingQueue } = require('../src/redux/slices/historySlice');

// A cloud account id (guests never sync).
const USER = '11111111-2222-3333-4444-555555555555';
const workout = { exerciseName: 'Lunges', reps: 10, duration: 60, accuracy: 90, calories: 8 };

describe('offline-first sync', () => {
  beforeEach(() => {
    mockMem = { history: [], queue: [] };
    mockUpload.mockClear();
  });

  it('saves offline without touching the network, and uploads once back online', async () => {
    mockConnected = false;
    const store = configureStore({ reducer: { history } });
    await store.dispatch(addWorkoutLog({ userId: USER, logData: workout }));
    await new Promise(r => setTimeout(r, 0)); // let the save-time sync attempt finish

    expect(mockUpload).not.toHaveBeenCalled();
    expect(mockMem.queue).toHaveLength(1);
    expect(store.getState().history.logs[0].isSynced).toBe(false);
    expect(store.getState().history.isSyncing).toBe(false); // nothing left hanging

    mockConnected = true;
    await store.dispatch(syncPendingQueue({ userId: USER })).unwrap();
    expect(mockUpload).toHaveBeenCalledTimes(1);
    expect(mockMem.queue).toHaveLength(0);
    expect(store.getState().history.logs[0].isSynced).toBe(true);
  });

  it('does not let one workout the cloud refuses hold back the others', async () => {
    mockConnected = true;
    mockMem.queue = [
      { id: 'a', userId: USER, exerciseName: 'Lunges' },
      { id: 'b', userId: USER, exerciseName: 'Deep Squats' },
    ];
    mockMem.history = mockMem.queue.map(l => ({ ...l, isSynced: false }));
    const refused = Object.assign(new Error('violates check constraint'), { code: '23514' });
    mockUpload.mockImplementation(async (_, logs) => {
      if (logs.some(l => l.exerciseName === 'Lunges')) throw refused;
      return logs;
    });

    const store = configureStore({ reducer: { history } });
    const synced = await store.dispatch(syncPendingQueue({ userId: USER })).unwrap();

    expect(synced).toEqual(['b']);
    expect(mockMem.queue.map(l => l.id)).toEqual(['a']); // kept for later
    expect(mockMem.history.find(l => l.id === 'b').isSynced).toBe(true);
    mockUpload.mockImplementation(async () => []);
  });
});
