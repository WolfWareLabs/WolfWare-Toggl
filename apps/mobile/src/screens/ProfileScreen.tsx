import React, { useState, useEffect } from 'react'
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../contexts/AuthContext'
import { supabase } from '../lib/supabase'
import { FloatingLabelInput } from '../components/FloatingLabelInput'
import { colors, typography, spacing, radius } from '../theme'

export function ProfileScreen() {
  const { profile, signOut } = useAuth()
  const queryClient = useQueryClient()

  // Profile form state
  const [firstName, setFirstName] = useState(profile?.first_name || '')
  const [lastName, setLastName] = useState(profile?.last_name || '')
  const [timezone, setTimezone] = useState(profile?.timezone || '')

  // Password form state
  const [oldPassword, setOldPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')

  // Sync profile data when it loads/changes
  useEffect(() => {
    if (profile) {
      setFirstName(profile.first_name || '')
      setLastName(profile.last_name || '')
      setTimezone(profile.timezone || '')
    }
  }, [profile])

  // Update profile mutation
  const updateProfileMutation = useMutation({
    mutationFn: async (updates: {
      first_name: string
      last_name: string
      timezone: string
    }) => {
      const { error } = await supabase
        .from('profiles')
        .update(updates)
        .eq('id', profile?.id)

      if (error) throw new Error(error.message)
    },
    onSuccess: () => {
      Alert.alert('Success', 'Profile updated successfully')
      queryClient.invalidateQueries({ queryKey: ['user'] })
    },
    onError: (error: Error) => {
      Alert.alert('Error', error.message)
    },
  })

  // Update password mutation
  const updatePasswordMutation = useMutation({
    mutationFn: async (password: string) => {
      const { error } = await supabase.auth.updateUser({ password })
      if (error) throw new Error(error.message)
    },
    onSuccess: () => {
      Alert.alert('Success', 'Password changed successfully')
      setOldPassword('')
      setNewPassword('')
    },
    onError: (error: Error) => {
      Alert.alert('Error', error.message)
    },
  })

  const validatePassword = (pwd: string): string | null => {
    if (pwd.length < 8) return 'Password must be at least 8 characters'
    if (!/[A-Z]/.test(pwd)) return 'Must contain an uppercase letter'
    if (!/[a-z]/.test(pwd)) return 'Must contain a lowercase letter'
    if (!/[0-9]/.test(pwd)) return 'Must contain a number'
    if (!/[^A-Za-z0-9]/.test(pwd)) return 'Must contain a special character'
    return null
  }

  const handleSave = () => {
    // Save profile changes
    const profileChanged =
      firstName !== (profile?.first_name || '') ||
      lastName !== (profile?.last_name || '') ||
      timezone !== (profile?.timezone || '')

    if (profileChanged) {
      updateProfileMutation.mutate({
        first_name: firstName,
        last_name: lastName,
        timezone,
      })
    }

    // Save password if fields are filled
    if (newPassword) {
      const pwError = validatePassword(newPassword)
      if (pwError) {
        Alert.alert('Password Error', pwError)
        return
      }
      updatePasswordMutation.mutate(newPassword)
    }

    // If nothing changed
    if (!profileChanged && !newPassword) {
      Alert.alert('No Changes', 'No changes to save')
    }
  }

  const isSaving = updateProfileMutation.isPending || updatePasswordMutation.isPending

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Text style={styles.screenTitle}>Profile</Text>

          {/* Profile fields */}
          <View style={styles.section}>
            <FloatingLabelInput
              label="First Name"
              value={firstName}
              onChangeText={setFirstName}
              autoCapitalize="words"
              editable={!isSaving}
              textContentType="givenName"
            />

            <FloatingLabelInput
              label="Last Name"
              value={lastName}
              onChangeText={setLastName}
              autoCapitalize="words"
              editable={!isSaving}
              textContentType="familyName"
            />

            <FloatingLabelInput
              label="Timezone"
              value={timezone}
              onChangeText={setTimezone}
              editable={!isSaving}
            />
          </View>

          {/* Change Password section */}
          <Text style={styles.sectionTitle}>Change Password</Text>

          <View style={styles.section}>
            <FloatingLabelInput
              label="Old Password"
              value={oldPassword}
              onChangeText={setOldPassword}
              secureTextEntry
              editable={!isSaving}
              textContentType="password"
            />

            <FloatingLabelInput
              label="New Password"
              value={newPassword}
              onChangeText={setNewPassword}
              secureTextEntry
              editable={!isSaving}
              textContentType="newPassword"
            />
          </View>

          {/* Save Changes button */}
          <TouchableOpacity
            style={[styles.saveButton, isSaving && styles.saveButtonDisabled]}
            onPress={handleSave}
            disabled={isSaving}
            activeOpacity={0.85}
          >
            {isSaving ? (
              <ActivityIndicator color={colors.white} />
            ) : (
              <Text style={styles.saveButtonText}>Save Changes</Text>
            )}
          </TouchableOpacity>

          {/* Sign Out */}
          <TouchableOpacity
            style={styles.signOutButton}
            onPress={() => {
              Alert.alert('Sign Out', 'Are you sure you want to sign out?', [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Sign Out', style: 'destructive', onPress: signOut },
              ])
            }}
            activeOpacity={0.7}
          >
            <Text style={styles.signOutText}>Sign Out</Text>
          </TouchableOpacity>
        </ScrollView>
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
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.xxl,
  },
  screenTitle: {
    ...typography.screenTitle,
    color: colors.primary,
    marginBottom: spacing.xl,
  },
  section: {
    marginBottom: spacing.md,
  },
  sectionTitle: {
    ...typography.sectionTitle,
    color: colors.primary,
    marginBottom: spacing.lg,
    marginTop: spacing.md,
  },
  saveButton: {
    backgroundColor: colors.primary,
    paddingVertical: 16,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 52,
    marginTop: spacing.md,
  },
  saveButtonDisabled: {
    opacity: 0.7,
  },
  saveButtonText: {
    ...typography.button,
    color: colors.white,
  },
  signOutButton: {
    marginTop: spacing.xl,
    alignItems: 'center',
    paddingVertical: spacing.md,
  },
  signOutText: {
    ...typography.label,
    color: colors.error,
    fontWeight: '600',
  },
})
