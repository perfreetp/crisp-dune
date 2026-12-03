// 极简请求封装:所有请求都走本地模拟接口服务
async function req(path, options) {
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || `请求失败 (${res.status})`)
  return data
}

export const api = {
  meta: () => req('/api/meta'),
  rooms: (params = {}) => req('/api/rooms?' + new URLSearchParams(Object.entries(params).filter(([, v]) => v))),
  room: (id) => req(`/api/rooms/${id}`),
  createRoom: (body) => req('/api/rooms', { method: 'POST', body: JSON.stringify(body) }),
  apply: (roomId, playerId) => req(`/api/rooms/${roomId}/apply`, { method: 'POST', body: JSON.stringify({ playerId }) }),
  review: (appId, action, operator) => req(`/api/applications/${appId}/review`, { method: 'POST', body: JSON.stringify({ action, operator }) }),
  startRoom: (roomId, operator) => req(`/api/rooms/${roomId}/start`, { method: 'POST', body: JSON.stringify({ operator }) }),
  joinQueue: (game, mode) => req('/api/matchmaking/join', { method: 'POST', body: JSON.stringify({ game, mode }) }),
  leaveQueue: (game, mode) => req('/api/matchmaking/leave', { method: 'POST', body: JSON.stringify({ game, mode }) }),
  records: (playerId) => req(`/api/players/${playerId}/records`),
  leaderboard: (params) => req('/api/leaderboard?' + new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== ''))),
}
