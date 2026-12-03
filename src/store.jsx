import React, { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { api } from './api.js'
import { loadTheme, applyTheme } from './theme.js'

// 三种角色:玩家 / 战队管理员 / 平台运营
export const ROLES = [
  { key: 'player', name: '玩家', operator: null },
  { key: 'admin', name: '战队管理员', operator: '战队管理员·临渊' },
  { key: 'ops', name: '平台运营', operator: '平台运营·照野' },
]

const AppCtx = createContext(null)

export function AppProvider({ children }) {
  const [theme, setTheme] = useState(loadTheme)
  const [role, setRole] = useState('player')
  const [meta, setMeta] = useState(null)

  useEffect(() => { applyTheme(theme) }, [theme])
  useEffect(() => { api.meta().then(setMeta).catch(console.error) }, [])

  const value = useMemo(() => ({
    theme, setTheme,
    role, setRole,
    roleInfo: ROLES.find((r) => r.key === role),
    meta,
    currentUser: meta?.currentUser,
  }), [theme, role, meta])

  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>
}

export function useApp() { return useContext(AppCtx) }
