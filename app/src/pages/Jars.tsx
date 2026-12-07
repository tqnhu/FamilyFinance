import { useEffect } from 'react'
import { useAuth } from '../auth'
import { announceChange, jarsSeenKey } from '../lib/badges'
import { jarsVisitedKey } from '../lib/checklist'
import { setLocal } from '../lib/local'
import { useJars } from '../lib/jars'
import LoadError from '../components/LoadError'
import ChildView from '../components/ChildView'
import ParentView from '../components/ParentView'

export default function Jars() {
  const { member } = useAuth()
  const data = useJars()
  const isChild = member?.role === 'child'
  useEffect(() => {
    if (!isChild || data.loading || !member) return
    const now = new Date().toISOString()
    setLocal(jarsSeenKey(member.user_id), now); setLocal(jarsVisitedKey(member.user_id), '1') // they have now seen their answers and their jars
    announceChange()
  }, [isChild, data.loading, member])
  return (
    <>
      <h1 className="page-title">Jars</h1>
      {data.loading ? <p className="muted center-text">Loading…</p>
        : data.error ? <LoadError what="the jars" onRetry={() => void data.reload()} />
        : member?.role === 'parent'
          ? <ParentView data={data} onChange={data.reload} />
          : <ChildView childId={member!.user_id} data={data} onChange={data.reload} />}
    </>
  )
}
