import Icon from './Icon'

/** A short thing to read, never a question. */
export default function NoteCard({ title, text }: { title: string; text: string }) {
  return (
    <aside className="learn-note" aria-label={title}>
      <span className="note-icon"><Icon name="leaf" size={20} /></span>
      <div><strong>{title}</strong><p>{text}</p></div>
    </aside>
  )
}
