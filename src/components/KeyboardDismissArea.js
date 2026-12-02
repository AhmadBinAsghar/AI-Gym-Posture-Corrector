import React from 'react';
import { Keyboard, Pressable, StyleSheet } from 'react-native';

/**
 * Closes the keyboard when the user taps anywhere outside a text field.
 *
 * Wraps a form screen's ScrollView. Fields, buttons and links still receive their own taps
 * (they claim the touch first), and dragging still scrolls (the ScrollView takes over the
 * touch once it moves), so only taps on empty space reach this handler. The ScrollView's
 * own keyboardShouldPersistTaps="handled" did not do this reliably on its own: tapping
 * beside a field left the keyboard open.
 */
const KeyboardDismissArea = ({ children, style }) => (
  <Pressable style={[styles.fill, style]} onPress={Keyboard.dismiss} accessible={false}>
    {children}
  </Pressable>
);

export default KeyboardDismissArea;

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
