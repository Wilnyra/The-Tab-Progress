import type { PhotoData } from '@/entities/photos'
import type { ProgressData } from '@/entities/progress'
import type { TodoData } from '@/entities/todo'
import { supabase } from '@/shared/lib/supabase'

interface ExportData {
  exportedAt: string
  user: {
    id: string
    email: string | undefined
  }
  data: {
    progress: ProgressData[]
    photos: PhotoData[]
    todos: TodoData[]
  }
}

const PAGE_SIZE = 1000

const fetchAllRows = async <T extends { id: string }>(
  table: 'progress' | 'photos' | 'todo',
  userId: string,
): Promise<T[]> => {
  const rows: T[] = []
  let total: number | undefined

  while (total === undefined || rows.length < total) {
    const query = supabase
      .from(table)
      .select('*', { count: 'exact' })
      .eq('user_id', userId)

    // Break timestamp ties consistently across page boundaries.
    if (table === 'progress') query.order('created_at')

    const { data, count, error } = await query
      .order('id')
      .range(rows.length, rows.length + PAGE_SIZE - 1)

    if (error) {
      throw new Error(`Failed to fetch ${table} data: ${error.message}`)
    }

    if (count === null || !data || (!data.length && count > 0)) {
      throw new Error(`Incomplete ${table} data. Please retry the export.`)
    }

    total ??= count
    rows.push(...(data as T[]))
    if (count !== total || rows.length > total) {
      throw new Error('Data changed during export. Please try again.')
    }
  }

  if (new Set(rows.map(row => row.id)).size !== total) {
    throw new Error('Data changed during export. Please try again.')
  }

  return rows
}

export const exportAllData = async (): Promise<ExportData> => {
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    throw new Error('User not authenticated')
  }

  const [progress, photos, todos] = await Promise.all([
    fetchAllRows<ProgressData>('progress', user.id),
    fetchAllRows<PhotoData>('photos', user.id),
    fetchAllRows<TodoData>('todo', user.id),
  ])

  const exportData: ExportData = {
    exportedAt: new Date().toISOString(),
    user: {
      id: user.id,
      email: user.email,
    },
    data: { progress, photos, todos },
  }

  return exportData
}

export const downloadJSON = (data: ExportData, filename: string): void => {
  const jsonString = JSON.stringify(data, null, 2)
  const blob = new Blob([jsonString], { type: 'application/json' })
  const url = URL.createObjectURL(blob)

  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)

  URL.revokeObjectURL(url)
}

export const generateExportFilename = (): string => {
  const now = new Date()
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  const hours = String(now.getHours()).padStart(2, '0')
  const minutes = String(now.getMinutes()).padStart(2, '0')
  const seconds = String(now.getSeconds()).padStart(2, '0')

  return `the-tab-progress-data-export-${year}-${month}-${day}-${hours}-${minutes}-${seconds}.json`
}
