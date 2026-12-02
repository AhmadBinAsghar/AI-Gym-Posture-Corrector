import { StyleSheet } from 'react-native';
import {
  widthPercentageToDP as wp,
  heightPercentageToDP as hp,
} from 'react-native-responsive-screen';
import { rf } from '../../../utils/responsive';
import { colors } from '../../../constants/colors';

export const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#121214',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: wp('6%'),
    paddingTop: hp('3%'),
    paddingBottom: hp('2%'),
  },
  greeting: {
    fontSize: rf(25),
    fontWeight: '900',
    color: '#FFFFFF',
  },
  emailText: {
    fontSize: rf(13),
    color: '#9CA3AF',
    marginTop: hp('0.5%'),
    fontWeight: '500',
  },
  logoutBtn: {
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
    paddingHorizontal: wp('4%'),
    paddingVertical: hp('1%'),
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.2)',
  },
  logoutText: {
    color: '#EF4444',
    fontSize: rf(12),
    fontWeight: '700',
  },
  statsContainer: {
    flexDirection: 'row',
    backgroundColor: '#1E1E26',
    borderRadius: 20,
    marginHorizontal: wp('6%'),
    paddingVertical: hp('2%'),
    borderWidth: 1,
    borderColor: '#2D2D3A',
    marginBottom: hp('3%'),
  },
  statBox: {
    flex: 1,
    alignItems: 'center',
  },
  statBorder: {
    borderLeftWidth: 1,
    borderLeftColor: '#2D2D3A',
  },
  statValGood: {
    color: '#10B981',
  },
  statVal: {
    fontSize: rf(25),
    fontWeight: '800',
    color: '#FFFFFF',
  },
  statLbl: {
    fontSize: rf(13),
    color: '#9CA3AF',
    marginTop: hp('0.5%'),
    fontWeight: '600',
  },
  body: {
    flex: 1,
    paddingHorizontal: wp('6%'),
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: hp('1.5%'),
  },
  sectionTitle: {
    fontSize: rf(18),
    fontWeight: '800',
    color: '#FFFFFF',
  },
  sectionAction: {
    fontSize: rf(13),
    color: '#9F7AEA',
    fontWeight: '700',
  },
  listContent: {
    paddingBottom: hp('3%'),
  },
  // Category filter chips
  chipScroll: {
    flexGrow: 0,
    // The exercise list below takes the remaining height; without this the row was squeezed
    // and the chip labels were cut off at the bottom.
    flexShrink: 0,
    marginBottom: hp('1.5%'),
  },
  chipRow: {
    gap: 8,
    alignItems: 'center',
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: colors.dot,
    backgroundColor: '#1E1E26',
  },
  chipSelected: {
    backgroundColor: colors.purple,
    borderColor: colors.purple,
  },
  chipText: {
    fontSize: rf(13),
    color: colors.textSecondary,
    fontWeight: '700',
  },
  chipTextSelected: {
    color: '#FFFFFF',
  },
});
