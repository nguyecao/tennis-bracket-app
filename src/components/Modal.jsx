import { useEffect, useRef } from 'react'
import { useExit } from './useExit'

// Small styled modal built on <dialog>, which gives us focus trapping and Escape-to-close.
// With onConfirm: Cancel + confirm buttons (confirmDisabled greys out confirm). Without: a single Close button.
export default function Modal({ title, children, confirmLabel = 'Confirm', confirmDisabled = false, danger, onConfirm, onClose, className = '' }) {
  const ref = useRef(null)
  const exitRef = useExit(ref, { modal: true }) // fades out however it closes

  useEffect(() => {
    ref.current.showModal()
  }, [])

  return (
    <dialog
      ref={exitRef}
      className={`modal ${className}`.trim()}
      onCancel={(e) => {
        e.preventDefault() // Escape: let React decide, so state stays in sync
        onClose()
      }}
      onClick={(e) => e.target === ref.current && onClose()} // click on the backdrop
    >
      {/* The title sits in its own tinted band; the body below scrolls if it's too tall */}
      {title && (
        <div className="modal-head">
          <h2>{title}</h2>
        </div>
      )}
      <div className="modal-body">
        {children}
        <div className="modal-actions">
          {onConfirm ? (
            <>
              <button onClick={onClose}>Cancel</button>
              <button className={danger ? 'danger' : 'primary'} autoFocus disabled={confirmDisabled} onClick={onConfirm}>
                {confirmLabel}
              </button>
            </>
          ) : (
            <button className="primary" autoFocus onClick={onClose}>
              Close
            </button>
          )}
        </div>
      </div>
    </dialog>
  )
}
