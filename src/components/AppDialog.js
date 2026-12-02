import React, { useEffect, useState } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  useWindowDimensions,
} from 'react-native';
import { colors } from '../constants/colors';

const BOTTOM_GAP = 12;

/**
 * App-themed replacement for the system Alert.alert. The native dialog is a grey Material box
 * that clashed with the dark purple UI; this one uses the app's card, border and button styles.
 *
 * Call it like Alert.alert:
 *   showDialog('Log Out', 'Are you sure?', [{ text: 'Cancel', style: 'cancel' }, { text: 'Confirm', style: 'destructive', onPress }]);
 * with an optional 4th argument: { icon: '🎉', details: [{ label: 'Reps', value: '12' }] }
 * `details` renders as a stats grid (the workout summary), so numbers are not buried in text.
 *
 * <AppDialogHost /> is mounted once at the app root and shows whatever is queued.
 */

let listener = null;
const queue = [];

const publish = () => listener && listener(queue[0] || null);

export const showDialog = (title, message, buttons, options = {}) => {
  queue.push({
    title,
    message,
    buttons: buttons && buttons.length ? buttons : [{ text: 'OK' }],
    icon: options.icon,
    details: options.details,
    steps: options.steps,
  });
  if (queue.length === 1) publish();
};

const close = () => {
  queue.shift();
  publish();
};

export const AppDialogHost = () => {
  const [dialog, setDialog] = useState(null);
  const { width, height } = useWindowDimensions();

  useEffect(() => {
    listener = setDialog;
    publish();
    return () => {
      if (listener === setDialog) listener = null;
    };
  }, []);

  if (!dialog) return null;

  const press = button => {
    close();
    if (button?.onPress) button.onPress();
  };
  // Back button / tap outside behaves like the Cancel button, and only when there is one:
  // the workout summary has no Cancel, so it cannot be dismissed without choosing.
  // A dialog with a single button (an "OK" / "Got it" notice) is dismissed by it too.
  const cancelButton = dialog.buttons.find(b => b.style === 'cancel') || (dialog.buttons.length === 1 ? dialog.buttons[0] : null);
  const onRequestClose = () => cancelButton && press(cancelButton);

  const landscape = width > height;
  const stacked = dialog.buttons.length > 2;
  // Short screens (landscape, small phones): tighter layout and the stat tiles in one row,
  // so the whole card usually fits without scrolling.
  const compact = height < 560;
  const topGap = (StatusBar.currentHeight || 0) + 8;

  return (
    <Modal
      transparent
      visible
      animationType="fade"
      statusBarTranslucent
      supportedOrientations={['portrait', 'landscape']}
      onRequestClose={onRequestClose}
    >
      {/* The modal draws under the status bar; keep the card below it (in landscape the clock
          and battery icons were drawn over the top of the card). */}
      <View style={[styles.backdrop, { paddingTop: topGap, paddingBottom: BOTTOM_GAP }]}>
        {/* Tapping the dim area closes the dialog (like Cancel). It is a layer BEHIND the card,
            not the card's parent: a touchable parent took every touch on the card, so the
            how-to steps could not be scrolled and the last ones stayed hidden behind the
            button. */}
        <Pressable style={StyleSheet.absoluteFill} onPress={onRequestClose} accessible={false} />
        <View
          style={[
            styles.card,
            landscape && styles.cardLandscape,
            compact && landscape && styles.cardWide,
            { maxHeight: height - topGap - BOTTOM_GAP },
          ]}
        >
          {/* Only the content scrolls; the buttons below always stay on screen. Before, a
              tall summary in landscape pushed Save/Discard below the bottom edge. The scrollbar
              stays visible so it is clear there is more to read. */}
          <ScrollView
            bounces={false}
            persistentScrollbar
            style={styles.scroll}
            contentContainerStyle={[styles.content, compact && styles.contentCompact]}
          >
            {dialog.icon ? (
              <View style={[styles.iconBubble, compact && styles.iconBubbleCompact]}>
                <Text style={[styles.icon, compact && styles.iconCompact]}>{dialog.icon}</Text>
              </View>
            ) : null}
            <Text style={[styles.title, compact && styles.titleCompact]}>{dialog.title}</Text>
            {dialog.message ? <Text style={styles.message}>{dialog.message}</Text> : null}

            {dialog.steps ? (
              <View style={styles.steps}>
                {dialog.steps.map((step, i) => (
                  <View key={step} style={styles.stepRow}>
                    <View style={styles.stepNum}>
                      <Text style={styles.stepNumText}>{i + 1}</Text>
                    </View>
                    <Text style={styles.stepText}>{step}</Text>
                  </View>
                ))}
              </View>
            ) : null}

            {dialog.details ? (
              <View style={[styles.details, compact && styles.detailsCompact]}>
                {dialog.details.map(d => (
                  <View key={d.label} style={[styles.detailCell, compact && styles.detailCellCompact]}>
                    <Text style={styles.detailValue} numberOfLines={1} adjustsFontSizeToFit>{d.value}</Text>
                    <Text style={styles.detailLabel} numberOfLines={1} adjustsFontSizeToFit>{d.label}</Text>
                  </View>
                ))}
              </View>
            ) : null}
          </ScrollView>

          <View style={[styles.buttons, stacked && styles.buttonsStacked, compact && styles.buttonsCompact]}>
              {dialog.buttons.map(b => (
                <TouchableOpacity activeOpacity={0.7}
                  key={b.text}
                  style={[
                    styles.button,
                    stacked && styles.buttonStacked,
                    b.style === 'cancel' ? styles.buttonCancel : b.style === 'destructive' ? styles.buttonDanger : styles.buttonPrimary,
                  ]}
                  onPress={() => press(b)}
                >
                  <Text
                    style={[styles.buttonText, b.style === 'cancel' && styles.buttonTextCancel]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                  >
                    {b.text}
                  </Text>
                </TouchableOpacity>
              ))}
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(8, 8, 12, 0.72)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#1E1E26',
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: colors.dot,
    shadowColor: colors.purple,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.35,
    shadowRadius: 20,
    elevation: 16,
  },
  cardLandscape: {
    maxWidth: 440,
  },
  content: {
    paddingHorizontal: 22,
    paddingTop: 22,
    paddingBottom: 18,
    alignItems: 'center',
  },
  iconBubble: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: 'rgba(124, 58, 237, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(124, 58, 237, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 14,
  },
  icon: {
    fontSize: 26,
  },
  title: {
    color: colors.text,
    fontSize: 19,
    fontWeight: '800',
    textAlign: 'center',
  },
  message: {
    color: colors.textSecondary,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    marginTop: 8,
  },
  details: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    width: '100%',
    marginTop: 16,
  },
  detailCell: {
    width: '48.5%',
    backgroundColor: colors.line,
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: 'center',
    marginBottom: 8,
  },
  detailValue: {
    color: colors.text,
    fontSize: 18,
    fontWeight: '800',
  },
  detailLabel: {
    color: colors.textSecondary,
    fontSize: 11,
    fontWeight: '600',
    marginTop: 2,
  },
  // Numbered how-to steps (exercise guide).
  steps: {
    width: '100%',
    marginTop: 14,
    gap: 10,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  stepNum: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(124, 58, 237, 0.25)',
    borderWidth: 1,
    borderColor: 'rgba(124, 58, 237, 0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
    marginTop: 1,
  },
  stepNumText: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '800',
  },
  stepText: {
    flex: 1,
    color: colors.text,
    fontSize: 14,
    lineHeight: 20,
  },
  // Fixed footer under the scrolling content.
  buttons: {
    flexDirection: 'row',
    paddingHorizontal: 22,
    paddingBottom: 22,
    paddingTop: 4,
    gap: 10,
  },
  buttonsStacked: {
    flexDirection: 'column',
  },
  buttonsCompact: {
    paddingHorizontal: 16,
    paddingBottom: 14,
  },
  scroll: {
    flexGrow: 0,
    flexShrink: 1,
  },
  contentCompact: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 10,
  },
  iconBubbleCompact: {
    width: 40,
    height: 40,
    borderRadius: 20,
    marginBottom: 8,
  },
  iconCompact: {
    fontSize: 19,
  },
  titleCompact: {
    fontSize: 17,
  },
  detailsCompact: {
    flexWrap: 'nowrap',
    gap: 6,
    marginTop: 12,
  },
  detailCellCompact: {
    width: 'auto',
    flex: 1,
    marginBottom: 0,
    paddingVertical: 8,
    paddingHorizontal: 4,
  },
  cardWide: {
    maxWidth: 560,
  },
  button: {
    flex: 1,
    height: 46,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 10,
  },
  buttonStacked: {
    flex: 0,
  },
  buttonPrimary: {
    backgroundColor: colors.purple,
  },
  buttonDanger: {
    backgroundColor: '#EF4444',
  },
  buttonCancel: {
    backgroundColor: 'transparent',
    borderWidth: 1.5,
    borderColor: colors.dot,
  },
  buttonText: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '800',
    textAlign: 'center',
  },
  buttonTextCancel: {
    color: colors.textSecondary,
  },
});
