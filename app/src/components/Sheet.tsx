import type { ReactNode } from 'react'
import Modal from './Modal'

/** Bottom sheet used for small forms. */
export default function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <Modal title={title} onClose={onClose}>
      {children}
      <button type="button" className="link" onClick={onClose}>Cancel</button>
    </Modal>
  )
}
