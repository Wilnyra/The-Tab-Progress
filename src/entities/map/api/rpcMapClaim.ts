import type { MapCoordinates, MapState } from '../model/types'
import { parseMapState } from './parseMapState'
import { supabase } from '@/shared/lib/supabase'

export const rpcMapClaim = async (
  tz: string,
  x: number,
  y: number,
): Promise<MapState> => {
  const { data, error } = await supabase.rpc('map_claim', {
    p_tz: tz,
    p_x: x,
    p_y: y,
  })
  if (error) throw new Error(error.message)
  return parseMapState(data)
}

export const rpcMapClaimMany = async (
  tz: string,
  cells: readonly MapCoordinates[],
): Promise<MapState> => {
  const { data, error } = await supabase.rpc('map_claim_many', {
    p_tz: tz,
    p_xs: cells.map(({ x }) => x),
    p_ys: cells.map(({ y }) => y),
  })
  if (error) throw new Error(error.message)
  return parseMapState(data)
}
