import { useState, useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useAuth } from '@/contexts/AuthContext'
import { usersService } from '@/services/users'
import { useTranslation } from 'react-i18next'
import { ChevronDown } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Button } from '@/components/ui/button'
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command'
import { cn } from '@/lib/utils'
import type { Profile } from '@/types'

interface UserFilterProps {
  value: string | null
  onChange: (userId: string | null) => void
}

function filterUsers(users: Profile[] | undefined, search: string): Profile[] {
  if (!users) return []
  const q = search.trim().toLowerCase()
  if (!q) return users
  return users.filter((u) => {
    const name = [u.first_name, u.last_name].filter(Boolean).join(' ').toLowerCase()
    const email = (u.email ?? '').toLowerCase()
    return name.includes(q) || email.includes(q)
  })
}

export function UserFilter({ value, onChange }: UserFilterProps) {
  const { t } = useTranslation()
  const { isAdmin } = useAuth()
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')

  const { data: users } = useQuery({
    queryKey: ['users'],
    queryFn: async () => {
      const { data } = await usersService.getAll(true)
      return data
    },
    enabled: isAdmin,
  })

  const filteredUsers = useMemo(() => filterUsers(users ?? undefined, search), [users, search])

  if (!isAdmin) {
    return null
  }

  const selectedUser = value ? users?.find((u) => u.id === value) : null
  const displayLabel = selectedUser
    ? `${selectedUser.first_name ?? ''} ${selectedUser.last_name ?? ''}`.trim() || selectedUser.email
    : t('admin.allUsers')

  const handleSelect = (id: string | null) => {
    onChange(id)
    setOpen(false)
    setSearch('')
  }

  return (
    <Popover open={open} onOpenChange={(o) => { setOpen(o); if (!o) setSearch('') }}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          className={cn(
            'h-10 w-full justify-between font-normal',
            !displayLabel && 'text-muted-foreground'
          )}
        >
          <span className="truncate">{displayLabel}</span>
          <ChevronDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0" align="start">
        <Command shouldFilter={false}>
          <CommandInput
            placeholder={t('common.search')}
            value={search}
            onValueChange={setSearch}
          />
          <CommandList>
            <CommandItem
              value="all"
              onSelect={() => handleSelect(null)}
            >
              {t('admin.allUsers')}
            </CommandItem>
            {search.trim() && filteredUsers.length === 0 ? (
              <CommandEmpty>{t('analytics.noUserFound')}</CommandEmpty>
            ) : (
              filteredUsers.map((user) => (
                <CommandItem
                  key={user.id}
                  value={`${user.first_name ?? ''} ${user.last_name ?? ''} ${user.email ?? ''}`}
                  onSelect={() => handleSelect(user.id)}
                >
                  {[user.first_name, user.last_name].filter(Boolean).join(' ') || user.email}
                </CommandItem>
              ))
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
