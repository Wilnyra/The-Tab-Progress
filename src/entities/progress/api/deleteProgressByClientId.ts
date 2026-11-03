import type { PostgrestError } from '@supabase/supabase-js'
import { supabase } from '@/shared/lib/supabase'

export const deleteProgressByClientId = async (
  userId: string,
  clientId: string,
): Promise<{ error: PostgrestError | null }> => {
  const { error } = await supabase
    .from('progress')
    .delete()
    .eq('user_id', userId)
    .eq('client_id', clientId)
  return { error }
}
