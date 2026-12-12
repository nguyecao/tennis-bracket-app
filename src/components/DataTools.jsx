import { useEffect, useRef, useState } from 'react'
import Modal from './Modal'
import { exportData, fileName, toJson, readImport } from '../lib/transfer'

// Hidden owner's tool: export the setup or the whole tournament as a JSON file, and import one.
// There's no button for it: Ctrl + Alt + Shift + D opens it (Ctrl + Option + Shift + D on a Mac),
// on the host's pages only. Not a secret (the code is public), just out of the way.
export function useDataToolsKey(open) {
  const latest = useRef(open)
  latest.current = open
  useEffect(() => {
    const onKey = (e) => {
      // e.code, not e.key: Option changes the letter on a Mac
      if (e.code !== 'KeyD' || !e.ctrlKey || !e.altKey || !e.shiftKey || e.metaKey || e.repeat) return
      e.preventDefault()
      // never on top of another pop-up
      if (!document.querySelector('dialog[open]')) latest.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}

// state: the host's saved state. onImport({ setup, tournament }): applies a checked file.
export default function DataTools({ state, onImport, onClose }) {
  const [pending, setPending] = useState(null) // the file read, waiting for Import
  const [error, setError] = useState('')
  const input = useRef(null)

  function download(withState) {
    const data = exportData(state, { withState })
    const url = URL.createObjectURL(new Blob([toJson(data)], { type: 'application/json' }))
    const a = document.createElement('a')
    a.href = url
    a.download = fileName(data)
    document.body.append(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  async function choose(file) {
    setPending(null)
    setError('')
    if (!file) return
    try {
      setPending({ ...readImport(await file.text()), file: file.name })
    } catch (e) {
      setError(e.message)
    } finally {
      input.current.value = '' // choosing the same file again still reads it
    }
  }

  const replaces = pending?.tournament
    ? state.tournament
      ? 'Replaces your current bracket and setup page.'
      : 'Replaces your setup page and opens the bracket.'
    : 'Replaces your setup page. Your bracket is kept.'

  return (
    <Modal
      title="Export / import"
      className="data-tools"
      confirmLabel="Import"
      confirmDisabled={!pending}
      onConfirm={() => {
        onImport(pending)
        onClose()
      }}
      onClose={onClose}
    >
      <p className="muted">Owner's tool, hidden from everyone else. Files are JSON.</p>

      <h3>Export</h3>
      <div className="data-tools-row">
        <button onClick={() => download(false)}>Setup</button>
        <button onClick={() => download(true)} disabled={!state.tournament} title={state.tournament ? '' : 'No bracket yet'}>
          Tournament (setup + state)
        </button>
      </div>

      <h3>Import</h3>
      <div className="data-tools-row">
        <button onClick={() => input.current.click()}>Choose file…</button>
        <input ref={input} type="file" accept=".json,application/json" hidden onChange={(e) => choose(e.target.files[0])} />
      </div>
      {error && <p className="error">{error}</p>}
      {pending && (
        <div className="data-tools-file">
          <strong>{pending.file}</strong>
          <ul>
            <li>{pending.summary.kind}</li>
            <li>{pending.summary.name}</li>
            <li>{pending.summary.players}</li>
            {pending.summary.results != null && (
              <li>
                {pending.summary.results} {pending.summary.results === 1 ? 'result' : 'results'}
              </li>
            )}
            {pending.summary.when && <li>Exported {pending.summary.when}</li>}
          </ul>
          {pending.warnings.map((w) => (
            <p key={w} className="data-tools-warning">
              {w}
            </p>
          ))}
          <p>{replaces}</p>
        </div>
      )}
    </Modal>
  )
}
