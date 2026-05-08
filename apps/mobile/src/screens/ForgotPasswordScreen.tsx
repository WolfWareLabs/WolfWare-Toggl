import React, { useState, useRef } from 'react'
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  TextInput,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import { supabase } from '../lib/supabase'
import { FloatingLabelInput } from '../components/FloatingLabelInput'
import { colors, typography, spacing, radius } from '../theme'

type Step = 'email' | 'code' | 'password'

interface ForgotPasswordScreenProps {
  navigation?: { goBack: () => void }
}

export function ForgotPasswordScreen({ navigation }: ForgotPasswordScreenProps) {
  const [step, setStep] = useState<Step>('email')
  const [email, setEmail] = useState('')
  const [code, setCode] = useState(['', '', '', '', '', ''])
  const [newPassword, setNewPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const codeRefs = useRef<(TextInput | null)[]>([])

  // Step 1: Request code
  const handleRequestCode = async () => {
    if (!email) {
      setError('Please enter your email')
      return
    }

    setError(null)
    setLoading(true)

    try {
      const { data, error: fnError } = await supabase.functions.invoke('password-reset', {
        body: { action: 'request', email },
      })

      if (fnError) {
        setError(fnError.message || 'Something went wrong')
      } else if (data?.error) {
        setError(data.error as string)
      } else {
        setStep('code')
      }
    } catch {
      setError('Something went wrong')
    } finally {
      setLoading(false)
    }
  }

  // Step 2: Verify code
  const handleVerifyCode = async () => {
    const codeString = code.join('')
    if (codeString.length !== 6) {
      setError('Please enter the full 6-digit code')
      return
    }

    setError(null)
    setLoading(true)

    try {
      const { data, error: fnError } = await supabase.functions.invoke('password-reset', {
        body: { action: 'verify', email, code: codeString },
      })

      if (fnError) {
        setError(fnError.message || 'Something went wrong')
      } else if (data?.error) {
        setError(data.error as string)
      } else {
        setStep('password')
      }
    } catch {
      setError('Something went wrong')
    } finally {
      setLoading(false)
    }
  }

  // Step 3: Set new password
  const handleResetPassword = async () => {
    if (!newPassword) {
      setError('Please enter a new password')
      return
    }

    // Validate password
    if (newPassword.length < 8) {
      setError('Password must be at least 8 characters')
      return
    }
    if (!/[A-Z]/.test(newPassword)) {
      setError('Must contain an uppercase letter')
      return
    }
    if (!/[a-z]/.test(newPassword)) {
      setError('Must contain a lowercase letter')
      return
    }
    if (!/[0-9]/.test(newPassword)) {
      setError('Must contain a number')
      return
    }
    if (!/[^A-Za-z0-9]/.test(newPassword)) {
      setError('Must contain a special character')
      return
    }

    setError(null)
    setLoading(true)

    try {
      const { data, error: fnError } = await supabase.functions.invoke('password-reset', {
        body: {
          action: 'verify',
          email,
          code: code.join(''),
          newPassword,
        },
      })

      if (fnError) {
        setError(fnError.message || 'Something went wrong')
      } else if (data?.error) {
        setError(data.error as string)
      } else {
        // Success — go back to login
        navigation?.goBack()
      }
    } catch {
      setError('Something went wrong')
    } finally {
      setLoading(false)
    }
  }

  const handleCodeChange = (text: string, index: number) => {
    const digit = text.replace(/\D/g, '').slice(-1)
    const newCode = [...code]
    newCode[index] = digit
    setCode(newCode)

    // Auto-focus next input
    if (digit && index < 5) {
      codeRefs.current[index + 1]?.focus()
    }
  }

  const handleCodeKeyPress = (key: string, index: number) => {
    if (key === 'Backspace' && !code[index] && index > 0) {
      codeRefs.current[index - 1]?.focus()
    }
  }

  const handleContinue = () => {
    switch (step) {
      case 'email':
        handleRequestCode()
        break
      case 'code':
        handleVerifyCode()
        break
      case 'password':
        handleResetPassword()
        break
    }
  }

  const getButtonLabel = () => {
    switch (step) {
      case 'email':
        return 'Send Code'
      case 'code':
        return 'Verify Code'
      case 'password':
        return 'Reset Password'
    }
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          bounces={false}
        >
          {/* Back button */}
          <TouchableOpacity
            style={styles.backButton}
            onPress={() => {
              if (step === 'email') {
                navigation?.goBack()
              } else if (step === 'code') {
                setStep('email')
                setError(null)
              } else {
                setStep('code')
                setError(null)
              }
            }}
            hitSlop={12}
          >
            <Ionicons name="arrow-back" size={24} color={colors.primary} />
          </TouchableOpacity>

          <Text style={styles.title}>Reset Password</Text>

          {step === 'email' && (
            <>
              <Text style={styles.description}>
                Enter your email address and we'll send you a 6-digit code to reset your password.
              </Text>
              <View style={styles.formArea}>
                <FloatingLabelInput
                  label="Email"
                  value={email}
                  onChangeText={setEmail}
                  autoCapitalize="none"
                  keyboardType="email-address"
                  autoCorrect={false}
                  editable={!loading}
                  textContentType="emailAddress"
                />
              </View>
            </>
          )}

          {step === 'code' && (
            <>
              <Text style={styles.description}>
                Enter the 6-digit code sent to {email}
              </Text>
              <View style={styles.codeContainer}>
                {code.map((digit, index) => (
                  <TextInput
                    key={index}
                    ref={(ref) => { codeRefs.current[index] = ref }}
                    style={[
                      styles.codeInput,
                      digit ? styles.codeInputFilled : null,
                    ]}
                    value={digit}
                    onChangeText={(text) => handleCodeChange(text, index)}
                    onKeyPress={({ nativeEvent }) =>
                      handleCodeKeyPress(nativeEvent.key, index)
                    }
                    keyboardType="number-pad"
                    maxLength={1}
                    editable={!loading}
                    selectTextOnFocus
                  />
                ))}
              </View>
            </>
          )}

          {step === 'password' && (
            <>
              <Text style={styles.description}>
                Create a new password for your account.
              </Text>
              <View style={styles.formArea}>
                <FloatingLabelInput
                  label="New Password"
                  value={newPassword}
                  onChangeText={setNewPassword}
                  secureTextEntry
                  editable={!loading}
                  textContentType="newPassword"
                />
                <Text style={styles.hint}>
                  Min 8 characters, uppercase, lowercase, number, special character
                </Text>
              </View>
            </>
          )}

          {error && (
            <View style={styles.errorContainer}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          )}
        </ScrollView>

        {/* Action button pinned to bottom */}
        <SafeAreaView edges={['bottom']} style={styles.bottomArea}>
          <TouchableOpacity
            style={[styles.button, loading && styles.buttonDisabled]}
            onPress={handleContinue}
            disabled={loading}
            activeOpacity={0.85}
          >
            {loading ? (
              <ActivityIndicator color={colors.white} />
            ) : (
              <Text style={styles.buttonText}>{getButtonLabel()}</Text>
            )}
          </TouchableOpacity>
        </SafeAreaView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: spacing.lg,
  },
  backButton: {
    marginTop: spacing.md,
    marginBottom: spacing.md,
    alignSelf: 'flex-start',
  },
  title: {
    ...typography.screenTitle,
    color: colors.primary,
    marginBottom: spacing.md,
  },
  description: {
    ...typography.body,
    color: colors.muted,
    marginBottom: spacing.xl,
    lineHeight: 22,
  },
  formArea: {
    marginBottom: spacing.md,
  },
  hint: {
    ...typography.caption,
    color: colors.muted,
    marginTop: -12,
    marginBottom: spacing.md,
  },
  codeContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: spacing.xl,
    gap: 8,
  },
  codeInput: {
    flex: 1,
    height: 56,
    borderWidth: 1.5,
    borderColor: colors.inputBorderLight,
    borderRadius: radius.sm,
    textAlign: 'center',
    fontSize: 24,
    fontWeight: '700',
    color: colors.primary,
    backgroundColor: colors.background,
  },
  codeInputFilled: {
    borderColor: colors.primary,
  },
  errorContainer: {
    backgroundColor: colors.errorBg,
    padding: spacing.md,
    borderRadius: radius.sm,
    marginTop: spacing.sm,
  },
  errorText: {
    ...typography.label,
    color: colors.error,
    textAlign: 'center',
  },
  bottomArea: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    backgroundColor: colors.background,
  },
  button: {
    backgroundColor: colors.primary,
    paddingVertical: 16,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 52,
  },
  buttonDisabled: {
    opacity: 0.7,
  },
  buttonText: {
    ...typography.button,
    color: colors.white,
  },
})
