export type UserRole = 'superadmin' | 'admin' | 'user'

export type Theme = 'light' | 'dark'

export interface Profile {
  id: string
  email: string
  first_name: string | null
  last_name: string | null
  role: UserRole
  timezone: string
  theme: Theme
  is_active: boolean
  deleted_at: string | null
  created_by: string | null
  must_change_password: boolean
  created_at: string
  updated_at: string
}

export interface Department {
  id: string
  name: string
  is_active: boolean
  deleted_at: string | null
  created_by: string | null
  created_at: string
  updated_at: string
}

export interface UserDepartment {
  user_id: string
  department_id: string
  created_at: string
}

export interface TimeEntry {
  id: string
  user_id: string
  department_id: string | null
  fallback_work_label: string | null
  description: string
  start_at: string
  end_at: string | null
  allow_overlap: boolean
  allow_future: boolean
  created_at: string
  updated_at: string
}

/** Shape of time_entries when selected with profiles + departments (e.g. analytics, export) */
export interface TimeEntryWithRelations extends TimeEntry {
  profiles?: { first_name: string | null; last_name: string | null; email: string } | null
  departments?: { name: string } | null
}

export interface UserInvite {
  id: string
  email: string
  first_name: string
  last_name: string
  token_hash: string
  expires_at: string
  accepted_at: string | null
  created_by: string
  created_at: string
  invited_role: 'admin' | 'user'
}
