import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'
import type { Member } from './lib/types'

export type Family = { id: string; name: string; ai_help?: boolean }
type Ctx = {
  session: Session | null; member: Member | null; family: Family | null; loading: boolean; refresh: () => Promise<void>
  /** True while someone who followed a reset-password email must choose a new password. */
  recovering: boolean; loadError: boolean; finishRecovery: () => void
}
const AuthCtx = createContext<Ctx>(null!)
export const useAuth = () => useContext(AuthCtx)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [member, setMember] = useState<Member | null>(null)
  const [family, setFamily] = useState<Family | null>(null)
  const [recovering, setRecovering] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)

  async function loadMember(s: Session | null) {
    if (!s) { setMember(null); setFamily(null); return }
    const { data, error } = await supabase.from('members').select('*').eq('user_id', s.user.id).maybeSingle()
    if (error) { setLoadError(true); return } // could not ask: do not treat that as "no member yet" (that would show Setup)
    setLoadError(false)
    setMember(data)
    if (!data) return setFamily(null)
    const { data: fam } = await supabase.from('families').select('id, name, ai_help').maybeSingle() // row-level security returns only your own family
    setFamily(fam)
  }

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      setSession(data.session)
      await loadMember(data.session)
      setLoading(false)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === 'PASSWORD_RECOVERY') setRecovering(true) // arrived from a reset-password email
      if (event === 'SIGNED_OUT') setRecovering(false)
      setSession(s)
      void loadMember(s)
    })
    return () => sub.subscription.unsubscribe()
  }, [])

  return (
    <AuthCtx.Provider value={{ session, member, family, loading, refresh: () => loadMember(session), recovering, loadError, finishRecovery: () => setRecovering(false) }}>
      {children}
    </AuthCtx.Provider>
  )
}
