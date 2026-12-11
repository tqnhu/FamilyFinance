import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react'
import Modal from './Modal'

type Ask = { title: string; body?: string; action: string; danger?: boolean; /** Wording of the other button (default: Keep it as it is). */ cancel?: string }
type Ctx = { confirm: (a: Ask) => Promise<boolean>; notify: (message: string, title?: string) => Promise<void> }
type Open = { kind: 'confirm'; ask: Ask } | { kind: 'notice'; title: string; message: string }

const C = createContext<Ctx | null>(null)

/** Replaces the browser's confirm() and alert(): same questions, but styled, labelled and keyboard-safe. */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState<Open | null>(null)
  const done = useRef<(v: boolean) => void>(() => {})

  const confirm = useCallback((ask: Ask) => new Promise<boolean>(res => { done.current = res; setOpen({ kind: 'confirm', ask }) }), [])
  const notify = useCallback((message: string, title = 'Please note') => new Promise<void>(res => { done.current = () => res(); setOpen({ kind: 'notice', title, message }) }), [])
  function close(v: boolean) { setOpen(null); done.current(v) }

  return (
    <C.Provider value={{ confirm, notify }}>
      {children}
      {open?.kind === 'confirm' && (
        <Modal title={open.ask.title} onClose={() => close(false)}>
          {open.ask.body && <p className="muted">{open.ask.body}</p>}
          <div className="dialog-actions">
            <button type="button" data-autofocus onClick={() => close(false)}>{open.ask.cancel ?? 'Keep it as it is'}</button>
            <button type="button" className={open.ask.danger ? 'danger' : 'primary'} onClick={() => close(true)}>{open.ask.action}</button>
          </div>
        </Modal>
      )}
      {open?.kind === 'notice' && (
        <Modal title={open.title} onClose={() => close(true)}>
          <p className="muted" role="alert">{open.message}</p>
          <div className="dialog-actions"><button type="button" className="primary" data-autofocus onClick={() => close(true)}>OK</button></div>
        </Modal>
      )}
    </C.Provider>
  )
}

export function useConfirm(): Ctx {
  const c = useContext(C)
  if (!c) throw new Error('useConfirm needs ConfirmProvider')
  return c
}
