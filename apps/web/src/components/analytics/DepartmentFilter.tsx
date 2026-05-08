import { useState, useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { useAuth } from '@/contexts/AuthContext'
import { departmentsService } from '@/services/departments'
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
import type { Department } from '@/types'

interface DepartmentFilterProps {
  value: string | null
  onChange: (departmentId: string | null) => void
}

function filterDepartments(departments: Department[] | undefined, search: string): Department[] {
  if (!departments) return []
  const q = search.trim().toLowerCase()
  if (!q) return departments
  return departments.filter((d) => d.name.toLowerCase().includes(q))
}

export function DepartmentFilter({ value, onChange }: DepartmentFilterProps) {
  const { isAdmin } = useAuth()
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')

  const { data: departments } = useQuery({
    queryKey: ['departments'],
    queryFn: async () => {
      const { data } = await departmentsService.getAll(true)
      return data
    },
    enabled: isAdmin,
  })

  const filteredDepartments = useMemo(
    () => filterDepartments(departments ?? undefined, search),
    [departments, search]
  )

  if (!isAdmin) {
    return null
  }

  const selectedDept = value ? departments?.find((d) => d.id === value) : null
  const displayLabel = selectedDept ? selectedDept.name : t('analytics.allCompanies')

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
              {t('analytics.allCompanies')}
            </CommandItem>
            {search.trim() && filteredDepartments.length === 0 ? (
              <CommandEmpty>{t('analytics.noCompanyFound')}</CommandEmpty>
            ) : (
              filteredDepartments.map((dept) => (
                <CommandItem
                  key={dept.id}
                  value={dept.name}
                  onSelect={() => handleSelect(dept.id)}
                >
                  {dept.name}
                </CommandItem>
              ))
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
