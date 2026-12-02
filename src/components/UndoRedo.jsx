// Host's Undo / Redo buttons. Redo only appears once something has been undone.
// floating: a pill in the bottom-left corner that stays in reach while scrolling the bracket;
// otherwise two buttons for the top bar.

// Where the buttons go. TEMPORARY, while trying both: add ?undo=top to the address for the
// top-bar version; the floating pill is the default.
export const undoPlacement = new URLSearchParams(location.search).get('undo') === 'top' ? 'top' : 'float'

const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)
const keys = { undo: isMac ? '⌘Z' : 'Ctrl+Z', redo: isMac ? '⇧⌘Z' : 'Ctrl+Shift+Z' }

export default function UndoRedo({ history, floating = false }) {
  const { undo, redo, undoLabel, redoLabel } = history
  const undoTip = undoLabel ? `Undo ${undoLabel} (${keys.undo})` : 'Nothing to undo'
  const redoTip = `Redo ${redoLabel} (${keys.redo})`

  const buttons = (
    <>
      <button className="undo-button" onClick={undo} disabled={!undoLabel} title={undoTip} aria-label={undoTip}>
        <UndoIcon />
        <span className={floating ? 'undo-label' : 'wide-only'}>Undo</span>
      </button>
      {redoLabel && (
        <button className="undo-button" onClick={redo} title={redoTip} aria-label={redoTip}>
          <RedoIcon />
          <span className={floating ? 'undo-label' : 'wide-only'}>Redo</span>
        </button>
      )}
    </>
  )

  return floating ? (
    <div className="undo-float" role="toolbar" aria-label="Undo and redo">
      {buttons}
    </div>
  ) : (
    buttons
  )
}

// Curved arrows, drawn like the pencil and download icons
function UndoIcon() {
  return (
    <svg className="undo-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M9 14 4 9l5-5" />
      <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
    </svg>
  )
}

function RedoIcon() {
  return (
    <svg className="undo-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="m15 14 5-5-5-5" />
      <path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" />
    </svg>
  )
}
