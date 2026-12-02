import { postJson, request } from '@/common/utilities/http'
import type { MatchState } from '../types/match.types'

export function createMatch(): Promise<MatchState> {
  return postJson('/matches', {})
}

/** Гость входит по сырому коду приглашения из ссылки (сервер хранит только его SHA-256). */
export function joinMatch(matchId: string, code: string): Promise<MatchState> {
  return postJson(`/matches/${matchId}/join`, { code })
}

export function leaveMatch(matchId: string): Promise<unknown> {
  return postJson(`/matches/${matchId}/leave`, {})
}

/** С `since` сервер отвечает, когда версия вырастет, или через 25 с. Код нужен только до входа. */
export function fetchMatchState(matchId: string, code: string | undefined, since: number | undefined, signal?: AbortSignal): Promise<MatchState> {
  const params = new URLSearchParams()
  if (code) params.set('code', code)
  if (since !== undefined) params.set('since', String(since))
  const query = params.size ? `?${params.toString()}` : ''
  return request(`/matches/${matchId}/state${query}`, { signal })
}
