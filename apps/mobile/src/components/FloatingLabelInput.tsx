import React, { useRef, useEffect, useState } from 'react'
import {
  View,
  TextInput,
  Text,
  Animated,
  StyleSheet,
  TextInputProps,
  TouchableWithoutFeedback,
} from 'react-native'
import { colors, typography, radius } from '../theme'

interface FloatingLabelInputProps extends TextInputProps {
  label: string
  error?: string | null
}

export function FloatingLabelInput({
  label,
  value,
  error,
  onFocus,
  onBlur,
  style,
  ...rest
}: FloatingLabelInputProps) {
  const [isFocused, setIsFocused] = useState(false)
  const inputRef = useRef<TextInput>(null)
  const animatedValue = useRef(new Animated.Value(value ? 1 : 0)).current

  const isActive = isFocused || (value != null && value !== '')

  useEffect(() => {
    Animated.timing(animatedValue, {
      toValue: isActive ? 1 : 0,
      duration: 150,
      useNativeDriver: false,
    }).start()
  }, [isActive, animatedValue])

  const labelTop = animatedValue.interpolate({
    inputRange: [0, 1],
    outputRange: [18, -9],
  })

  const labelFontSize = animatedValue.interpolate({
    inputRange: [0, 1],
    outputRange: [16, 12],
  })

  const borderColor = error
    ? colors.error
    : isFocused
      ? colors.inputBorder
      : colors.inputBorderLight

  return (
    <View style={styles.wrapper}>
      <TouchableWithoutFeedback onPress={() => inputRef.current?.focus()}>
        <View style={[styles.container, { borderColor }, style]}>
          {/* Label background mask — sits behind label text to cut through border */}
          <Animated.View
            style={[
              styles.labelBg,
              { top: labelTop, opacity: animatedValue },
            ]}
            pointerEvents="none"
          >
            <Text style={styles.labelBgText}>{label}</Text>
          </Animated.View>

          {/* Floating label */}
          <Animated.Text
            style={[
              styles.label,
              {
                top: labelTop,
                fontSize: labelFontSize,
                color: error
                  ? colors.error
                  : isFocused
                    ? colors.primary
                    : colors.inputBorderLight,
              },
            ]}
            pointerEvents="none"
          >
            {label}
          </Animated.Text>

          <TextInput
            ref={inputRef}
            style={styles.input}
            value={value}
            onFocus={(e) => {
              setIsFocused(true)
              onFocus?.(e)
            }}
            onBlur={(e) => {
              setIsFocused(false)
              onBlur?.(e)
            }}
            placeholderTextColor={colors.muted}
            selectionColor={colors.primary}
            {...rest}
          />
        </View>
      </TouchableWithoutFeedback>

      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  wrapper: {
    marginBottom: 20,
  },
  container: {
    borderWidth: 1.5,
    borderRadius: radius.sm,
    paddingHorizontal: 14,
    paddingTop: 14,
    paddingBottom: 10,
    backgroundColor: colors.background,
    position: 'relative',
  },
  label: {
    position: 'absolute',
    left: 12,
    paddingHorizontal: 4,
    zIndex: 2,
  },
  labelBg: {
    position: 'absolute',
    left: 12,
    paddingHorizontal: 4,
    zIndex: 1,
    backgroundColor: colors.background,
  },
  labelBgText: {
    ...typography.caption,
    color: 'transparent',
  },
  input: {
    ...typography.body,
    color: colors.primary,
    padding: 0,
    margin: 0,
    minHeight: 24,
  },
  error: {
    ...typography.caption,
    color: colors.error,
    marginTop: 4,
    marginLeft: 4,
  },
})
