import { useRef, useState, type ComponentProps } from 'react'
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowUpFromLine,
  Check,
  House,
  Share2,
  Redo2,
  Undo2,
} from 'lucide-react'
import { ProjectMenu } from '../ProjectControls'
import ToolButton from './ToolButton'
import { ShareDialog } from './ProjectShare'

type Props = {
  projects: ComponentProps<typeof ProjectMenu>
  saveState: 'saving' | 'saved' | 'error'
  canUndo: boolean
  canRedo: boolean
  onUndo: () => void
  onRedo: () => void
  onImport: (file?: File) => Promise<void>
  onExport: () => void
}

export default function EditorHeader({
  projects,
  saveState,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onImport,
  onExport,
}: Props) {
  const fileInput = useRef<HTMLInputElement>(null)
  const [sharing, setSharing] = useState(false)
  const saveLabel =
    saveState === 'saved'
      ? 'Saved on this device'
      : saveState === 'saving'
        ? 'Saving…'
        : 'Export to save'
  return (
    <header className="app-header">
      <div className="brand">
        <span className="brand-mark">
          <House size={22} strokeWidth={1.7} />
        </span>
        <span className="brand-wordmark">
          roomwise<span className="brand-period">.</span>
        </span>
      </div>
      <div className="header-divider" />
      <ProjectMenu {...projects} />
      <span
        className={`save-status ${saveState === 'error' ? 'error' : ''}`}
        role="status"
        title={saveLabel}
      >
        {saveState === 'saved' ? (
          <Check size={13} />
        ) : saveState === 'error' ? (
          <AlertTriangle size={13} />
        ) : (
          <span className="saving-dot" />
        )}
        <span className="save-status-label">{saveLabel}</span>
      </span>
      <div className="header-actions">
        <ToolButton label="Undo (⌘Z)" onClick={onUndo} disabled={!canUndo}>
          <Undo2 size={17} />
        </ToolButton>
        <ToolButton label="Redo (⇧⌘Z)" onClick={onRedo} disabled={!canRedo}>
          <Redo2 size={17} />
        </ToolButton>
        <span className="action-divider" />
        <button
          className="quiet-button import-button"
          aria-label="Import layout"
          title="Import layout"
          onClick={() => fileInput.current?.click()}
        >
          <ArrowUpFromLine size={15} />
          Import
        </button>
        <button
          className="outline-button export-button"
          aria-label="Export layout"
          title="Export layout"
          onClick={onExport}
        >
          <ArrowDownToLine size={15} />
          Export layout
        </button>
        <button
          className="primary-button share-button"
          title="Share project"
          onClick={() => setSharing(true)}
        >
          <Share2 size={15} />
          Share
        </button>
        <input
          ref={fileInput}
          hidden
          type="file"
          accept=".json,application/json"
          aria-label="Import layout file"
          onChange={async (event) => {
            const input = event.currentTarget
            try {
              await onImport(input.files?.[0])
            } finally {
              input.value = ''
            }
          }}
        />
      </div>
      {sharing && (
        <ShareDialog
          project={projects.project}
          onClose={() => setSharing(false)}
          onExport={onExport}
        />
      )}
    </header>
  )
}
