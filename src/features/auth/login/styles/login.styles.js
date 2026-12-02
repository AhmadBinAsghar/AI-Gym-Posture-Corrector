import { StyleSheet } from 'react-native';
import {
  widthPercentageToDP as wp,
  heightPercentageToDP as hp,
} from 'react-native-responsive-screen';
import { colors } from '../../../../constants/colors';
import { rf } from '../../../../utils/responsive';

export const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.dullBlue,
  },
  scrollContainer: {
    flexGrow: 1,
    paddingHorizontal: wp('6%'),
    justifyContent: 'center',
    // Short phones: 3% top and bottom keeps the whole form on one screen (5% pushed the footer
    // link off a 640dp phone). Tablets: the form keeps a readable width, centred.
    paddingVertical: hp('3%'),
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
  },
  titleContainer: {
    alignItems: 'center',
    marginBottom: hp('3%'),
  },
  title: {
    fontSize: rf(29),
    fontWeight: '900',
    color: colors.text,
    marginBottom: hp('1%'),
    letterSpacing: 0.5,
  },
  subtitle: {
    fontSize: rf(14),
    color: colors.textSecondary,
    textAlign: 'center',
    fontWeight: '500',
  },
  form: {
    width: '100%',
    marginBottom: hp('2%'),
  },
  submitBtn: {
    marginTop: hp('2%'),
  },
  dividerContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: hp('2%'),
  },
  line: {
    flex: 1,
    height: 1,
    backgroundColor: colors.line,
  },
  dividerText: {
    color: colors.divider,
    paddingHorizontal: wp('3%'),
    fontSize: rf(12),
    fontWeight: '700',
  },
  sandboxBtn: {
    borderColor: colors.purple,
    // Opaque + no elevation: a translucent fill lets Android draw the shadow through the button.
    backgroundColor: '#1A1530',
    elevation: 0,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 12, // 48dp-tall touch target
  },
  footerText: {
    color: colors.textSecondary,
    fontSize: rf(14),
    fontWeight: '500',
  },
  linkText: {
    color: colors.purple,
    fontSize: rf(14),
    fontWeight: '700',
  },
  forgotRow: {
    alignSelf: 'flex-end',
    paddingVertical: 4,
  },
  logoText: {
    fontSize: rf(45),
    marginBottom: hp('1%'),
  },  errorText: {
    color: colors.error || '#EF4444',
    fontSize: rf(14),
    marginTop: hp('0.75%'),
    paddingLeft: wp('1%'),
  },});
