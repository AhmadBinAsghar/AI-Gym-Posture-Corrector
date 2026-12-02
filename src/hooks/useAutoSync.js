import { useEffect, useRef } from 'react';
import NetInfo from '@react-native-community/netinfo';
import { useDispatch, useSelector } from 'react-redux';
import { syncPendingQueue, fetchCloudHistory } from '../redux/slices/historySlice';
import { isCloudUser } from '../utils/user';
import { isOnline } from '../utils/network';

const RETRY_MS = 5000;
const MAX_RETRIES = 6;

/**
 * App-wide offline-first sync.
 *
 * Workouts are always written to the device first (see `addWorkoutLog`), so the app
 * stays fully usable without internet. This hook is what gets them to the cloud on
 * its own: whenever the connection comes back - or on launch, if already online - it
 * flushes the queued uploads and refreshes the cloud copy. Nothing is deleted on
 * failure, so an interrupted sync simply retries the next time the network returns.
 */
export const useAutoSync = () => {
  const dispatch = useDispatch();
  const user = useSelector(state => state.auth.user);
  const wasOnline = useRef(null);

  useEffect(() => {
    // Guests and offline-sandbox accounts have nowhere to upload to.
    if (!isCloudUser(user)) return undefined;

    // A sync can be skipped (another one still running -- e.g. the upload tried the moment a
    // workout was saved offline) or fail while the connection is still settling. Either way
    // try again shortly, a few times, instead of waiting for the next reconnect.
    let retryTimer = null;
    let retries = 0;
    const retryLater = () => {
      if (retries >= MAX_RETRIES) return;
      retries += 1;
      clearTimeout(retryTimer);
      retryTimer = setTimeout(runSync, RETRY_MS);
    };

    const runSync = async () => {
      try {
        await dispatch(syncPendingQueue({ userId: user.id })).unwrap();
        retries = 0;
      } catch (e) {
        // The queue is kept either way. Only a connection problem is worth retrying soon: a
        // stale login or a row the database refuses would fail the same way every time.
        const skipped = e?.name === 'ConditionError';
        const networkish = typeof e === 'string' && /network|fetch|abort|timed? ?out|connection/i.test(e);
        if ((skipped || networkish) && (await isOnline())) retryLater();
        return;
      }
      try {
        await dispatch(fetchCloudHistory(user.id)).unwrap();
      } catch (e) {
        // Pull failed: the local cache still shows everything the user has done.
      }
    };

    const unsubscribe = NetInfo.addEventListener(state => {
      const online = !!state.isConnected;
      const cameOnline = wasOnline.current === false && online;
      wasOnline.current = online;
      if (cameOnline) {
        retries = 0;
        runSync();
      }
    });

    // The app may already be online at launch - e.g. it was closed while offline and
    // reopened once the connection returned. In that case no change event fires.
    NetInfo.fetch().then(state => {
      wasOnline.current = !!state.isConnected;
      if (state.isConnected) runSync();
    });

    return () => {
      unsubscribe();
      clearTimeout(retryTimer);
    };
  }, [dispatch, user]);
};
