import { useLayoutEffect, useRef, useState } from 'react'
import Modal from './Modal'
import { MAX_INFO, linkParts } from '../lib/info'

// Tournament info under the title: the host's free text, links clickable, long text trimmed
// to a few lines with "Show more". onEdit (host only): save new text; leave out for viewers.
export default function TournamentInfo({ info = '', onEdit }) {
  const text = info.trim()
  const [open, setOpen] = useState(false) // showing all of a long text
  const [long, setLong] = useState(false) // text is taller than the trimmed view
  const [editing, setEditing] = useState(false)
  const box = useRef(null)

  // Is it long enough to need "Show more"? (re-checked when the text or screen width changes)
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const check = () => setLong(el.scrollHeight > el.clientHeight + 2)
    check()
    const watch = new ResizeObserver(check)
    watch.observe(el)
    return () => watch.disconnect()
  }, [text, open])

  if (!text && !onEdit) return null

  return (
    <div className="tournament-info">
      {text ? (
        <>
          <p ref={box} className={`info-text${open ? ' open' : ''}`}>
            {linkParts(text).map((p, i) =>
              p.href ? (
                <a key={i} href={p.href} target="_blank" rel="noopener noreferrer nofollow">
                  {p.text}
                </a>
              ) : (
                p.text
              )
            )}
          </p>
          <div className="info-actions">
            {(long || open) && (
              <button className="text-button" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
                {open ? 'Show less' : 'Show more'}
              </button>
            )}
            {onEdit && (
              <button className="text-button" onClick={() => setEditing(true)}>
                Edit info
              </button>
            )}
          </div>
        </>
      ) : (
        <button className="text-button add-info" onClick={() => setEditing(true)}>
          + Add info
        </button>
      )}
      {editing && (
        <InfoEditor
          initial={info}
          onClose={() => setEditing(false)}
          onSave={(value) => {
            onEdit(value.trim())
            setEditing(false)
          }}
        />
      )}
    </div>
  )
}

function InfoEditor({ initial, onSave, onClose }) {
  const [value, setValue] = useState(initial)
  const field = useRef(null)

  // Put the cursor at the end of the text when the box opens
  useLayoutEffect(() => {
    const el = field.current
    const t = setTimeout(() => {
      el.focus()
      el.setSelectionRange(el.value.length, el.value.length)
    })
    return () => clearTimeout(t)
  }, [])

  return (
    <Modal title="Tournament info" confirmLabel="Save" onConfirm={() => onSave(value)} onClose={onClose}>
      <textarea
        ref={field}
        className="info-input"
        rows={6}
        maxLength={MAX_INFO}
        value={value}
        placeholder="Where and when, format, prizes, contact… Links work too."
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => (e.metaKey || e.ctrlKey) && e.key === 'Enter' && onSave(value)}
      />
      <p className="muted info-count">
        {value.length} / {MAX_INFO}
      </p>
    </Modal>
  )
}
