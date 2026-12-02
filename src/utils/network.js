import NetInfo from '@react-native-community/netinfo';

/**
 * False only when the phone positively reports no connection. Unknown (null) counts as
 * online, so a sync is still attempted when the platform cannot tell.
 */
export const isOnline = async () => {
  try {
    const state = await NetInfo.fetch();
    return state.isConnected !== false;
  } catch (e) {
    return true;
  }
};
