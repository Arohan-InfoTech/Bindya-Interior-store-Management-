import { useEffect, useMemo, useState } from 'react'
import { EditorContent, useEditor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Underline from '@tiptap/extension-underline'
import Placeholder from '@tiptap/extension-placeholder'
import styles from '../Styles/dashboard.module.css'
import { resolveApiBaseUrl } from '../api'

const API_BASE_URL = resolveApiBaseUrl()
const BILLS_API_URL = `${API_BASE_URL}/api/bills`
const PRODUCTS_API_URL = `${API_BASE_URL}/api/products`
const NOTES_API_URL = `${API_BASE_URL}/api/notes`
const NOTE_EXTENSIONS = [
  StarterKit,
  Underline,
  Placeholder.configure({ placeholder: 'Write your note here...' }),
]
const EMPTY_NOTE_CONTENT = { type: 'doc', content: [{ type: 'paragraph' }] }
const NOTE_TTL_MS = 24 * 60 * 60 * 1000

const requestApi = async (url, options) => {
  const response = await fetch(url, { credentials: 'include', ...options })
  const responseText = await response.text()
  let payload = {}

  if (responseText) {
    try {
      payload = JSON.parse(responseText)
    } catch {
      throw new Error('The backend returned an invalid response.')
    }
  }

  if (!response.ok) {
    throw new Error(payload.message || `The request failed (${response.status}).`)
  }

  return payload
}

const formatCurrency = (amount) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount)

const NotePreview = ({ note }) => {
  const editor = useEditor({
    extensions: NOTE_EXTENSIONS,
    content: note.Content,
    editable: false,
    immediatelyRender: false,
  })

  useEffect(() => {
    if (editor) editor.commands.setContent(note.Content)
  }, [editor, note.Content])

  return <EditorContent className={styles.notePreview} editor={editor} />
}

const Dashboard = () => {
  const [bills, setBills] = useState([])
  const [products, setProducts] = useState([])
  const [notes, setNotes] = useState([])
  const [error, setError] = useState('')
  const [notesError, setNotesError] = useState('')
  const [noteTitle, setNoteTitle] = useState('')
  const [editingNoteId, setEditingNoteId] = useState('')
  const [noteMessage, setNoteMessage] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [areNotesLoading, setAreNotesLoading] = useState(true)
  const [isSavingNote, setIsSavingNote] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)

  const editor = useEditor({
    extensions: NOTE_EXTENSIONS,
    content: EMPTY_NOTE_CONTENT,
    immediatelyRender: false,
    editorProps: {
      attributes: {
        'aria-label': 'Write a dashboard note',
        spellcheck: 'true',
      },
    },
  })

  useEffect(() => {
    let active = true

    const loadDashboardData = async () => {
      try {
        const [billList, productList] = await Promise.all([
          requestApi(BILLS_API_URL),
          requestApi(PRODUCTS_API_URL),
        ])
        if (!Array.isArray(billList) || !Array.isArray(productList)) {
          throw new Error('The backend returned invalid dashboard data.')
        }

        if (active) {
          setBills(billList)
          setProducts(productList)
          setError('')
        }
      } catch (loadError) {
        if (active) setError(loadError.message)
      } finally {
        if (active) setIsLoading(false)
      }
    }

    const loadNotes = async () => {
      try {
        const noteList = await requestApi(NOTES_API_URL)
        if (!Array.isArray(noteList)) {
          throw new Error('The backend returned an invalid notes list.')
        }
        if (active) {
          setNotes(noteList)
          setNotesError('')
        }
      } catch (loadError) {
        if (active) setNotesError(loadError.message)
      } finally {
        if (active) setAreNotesLoading(false)
      }
    }

    loadDashboardData()
    loadNotes()
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    setCurrentTime(Date.now())
  }, [])

  useEffect(() => {
    const nextExpiry = notes
      .map((note) => new Date(note.createdAt).getTime() + NOTE_TTL_MS)
      .filter((expiry) => Number.isFinite(expiry) && expiry > currentTime)
      .sort((first, second) => first - second)[0]
    if (!nextExpiry) return undefined

    const timeout = window.setTimeout(
      () => setCurrentTime(Date.now()),
      Math.max(0, nextExpiry - currentTime + 25),
    )
    return () => window.clearTimeout(timeout)
  }, [notes, currentTime])

  const today = new Date()
  const currentMonth = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`
  const monthlyBills = bills.filter(
    (bill) => typeof bill.BillingDate === 'string' && bill.BillingDate.startsWith(currentMonth),
  )
  const monthlyNetIncome = useMemo(
    () => Math.round(
      monthlyBills.reduce((total, bill) => total + (Number(bill.NetIncome) || 0), 0) * 100,
    ) / 100,
    [monthlyBills],
  )
  const recentPurchase = products
    .filter((product) => product.LastPurchaseAt && Number.isFinite(new Date(product.LastPurchaseAt).getTime()))
    .sort((first, second) =>
      new Date(second.LastPurchaseAt).getTime() - new Date(first.LastPurchaseAt).getTime(),
    )[0]
  const activeNotes = notes.filter(
    (note) => new Date(note.createdAt).getTime() + NOTE_TTL_MS > currentTime,
  )

  const clearNoteEditor = () => {
    setEditingNoteId('')
    setNoteTitle('')
    setNoteMessage('')
    if (editor) editor.commands.setContent(EMPTY_NOTE_CONTENT)
  }

  const editNote = (note) => {
    if (!editor) return
    setEditingNoteId(note._id)
    setNoteTitle(note.Title)
    setNoteMessage('')
    editor.commands.setContent(note.Content)
    document.getElementById('dashboard-note-editor')?.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    })
  }

  const saveNote = async (event) => {
    event.preventDefault()
    if (!editor) return

    if (!noteTitle.trim()) {
      setNoteMessage('Enter a title for your note.')
      return
    }
    if (editor.isEmpty) {
      setNoteMessage('Write something in the note before saving.')
      return
    }

    const isEditing = Boolean(editingNoteId)
    const url = isEditing
      ? `${NOTES_API_URL}/${encodeURIComponent(editingNoteId)}`
      : NOTES_API_URL
    setIsSavingNote(true)
    setNoteMessage('')

    try {
      const savedNote = await requestApi(url, {
        method: isEditing ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ Title: noteTitle.trim(), Content: editor.getJSON() }),
      })
      setNotes((currentNotes) => [
        savedNote,
        ...currentNotes.filter((note) => note._id !== savedNote._id),
      ])
      clearNoteEditor()
      setNoteMessage(isEditing ? 'Note updated.' : 'Note saved.')
      setNotesError('')
    } catch (saveError) {
      setNoteMessage(`Could not save note: ${saveError.message}`)
    } finally {
      setIsSavingNote(false)
    }
  }

  const toolbarButtons = [
    { label: 'B', title: 'Bold', active: editor?.isActive('bold'), run: () => editor?.chain().focus().toggleBold().run() },
    { label: 'I', title: 'Italic', active: editor?.isActive('italic'), run: () => editor?.chain().focus().toggleItalic().run() },
    { label: 'U', title: 'Underline', active: editor?.isActive('underline'), run: () => editor?.chain().focus().toggleUnderline().run() },
    { label: 'S', title: 'Strikethrough', active: editor?.isActive('strike'), run: () => editor?.chain().focus().toggleStrike().run() },
    { label: 'H2', title: 'Heading', active: editor?.isActive('heading', { level: 2 }), run: () => editor?.chain().focus().toggleHeading({ level: 2 }).run() },
    { label: '• List', title: 'Bullet list', active: editor?.isActive('bulletList'), run: () => editor?.chain().focus().toggleBulletList().run() },
    { label: '1. List', title: 'Numbered list', active: editor?.isActive('orderedList'), run: () => editor?.chain().focus().toggleOrderedList().run() },
    { label: 'Quote', title: 'Blockquote', active: editor?.isActive('blockquote'), run: () => editor?.chain().focus().toggleBlockquote().run() },
    { label: 'Undo', title: 'Undo', run: () => editor?.chain().focus().undo().run() },
    { label: 'Redo', title: 'Redo', run: () => editor?.chain().focus().redo().run() },
  ]

  return (
    <>
      <h1><center>Dashboard</center></h1>
      {error && <p role="alert">Dashboard data could not be loaded: {error}</p>}
      <div className={styles.updatepanel}>
        <div className={styles.totalbills}>
          <h2>Total Bills this Month</h2>
          <strong>{isLoading ? 'Loading...' : error ? 'Unavailable' : monthlyBills.length}</strong>
        </div>
        <div className={styles.RecentPurchase}>
          <h2>Recent Purchase Product</h2>
          {isLoading ? (
            <p>Loading...</p>
          ) : error ? (
            <p>Unavailable</p>
          ) : recentPurchase ? (
            <>
              <strong>{recentPurchase.Name}</strong>
              <p>{recentPurchase.LastPurchaseQuantity} units received</p>
              <p>{new Date(recentPurchase.LastPurchaseAt).toLocaleDateString()}</p>
            </>
          ) : (
            <p>No purchase recorded yet</p>
          )}
        </div>
        <div className={styles.Netrevenue}>
          <h2>Net Income this Month</h2>
          <strong>
            {isLoading ? 'Loading...' : error ? 'Unavailable' : formatCurrency(monthlyNetIncome)}
          </strong>
        </div>
      </div>
      <div className={styles.Notes}>
        <div className={styles.notesHeader}>
          <div>
            <h2>Dashboard Notes</h2>
            <p>Shared notes for everyone. Notes expire 24 hours after creation.</p>
          </div>
        </div>

        <section className={styles.savedNotes} aria-labelledby="saved-notes-heading">
          <h3 id="saved-notes-heading">Saved notes</h3>
          {notesError ? (
            <p className={styles.noteError} role="alert">Notes could not be loaded: {notesError}</p>
          ) : areNotesLoading ? (
            <p className={styles.notesEmpty}>Loading notes...</p>
          ) : activeNotes.length ? (
            <div className={styles.noteList}>
              {activeNotes.map((note) => (
                <article className={styles.noteCard} key={note._id}>
                  <div className={styles.noteCardHeader}>
                    <div>
                      <h4>{note.Title}</h4>
                      <time dateTime={note.updatedAt}>
                        Updated {new Date(note.updatedAt).toLocaleString()}
                        {' · '}Expires {new Date(
                          new Date(note.createdAt).getTime() + NOTE_TTL_MS,
                        ).toLocaleString()}
                      </time>
                    </div>
                    <button
                      className={styles.noteEditButton}
                      type="button"
                      onClick={() => editNote(note)}
                      disabled={!editor || isSavingNote}
                    >
                      Edit
                    </button>
                  </div>
                  <NotePreview note={note} />
                </article>
              ))}
            </div>
          ) : (
            <p className={styles.notesEmpty}>No active notes. Notes expire 24 hours after creation.</p>
          )}
        </section>

        <form className={styles.noteForm} id="dashboard-note-editor" onSubmit={saveNote}>
          <h3 className={styles.noteComposerHeading}>
            {editingNoteId ? 'Edit note' : 'Write a new note'}
          </h3>
          <label className={styles.noteTitleField}>
            <span>Note title</span>
            <input
              type="text"
              maxLength={120}
              value={noteTitle}
              onChange={(event) => {
                setNoteTitle(event.target.value)
                setNoteMessage('')
              }}
              placeholder="Give your note a title"
              required
            />
          </label>

          <div className={styles.editorToolbar} role="toolbar" aria-label="Text formatting">
            {toolbarButtons.map(({ label, title, active, run }) => (
              <button
                className={active ? styles.toolbarButtonActive : styles.toolbarButton}
                type="button"
                key={title}
                title={title}
                aria-label={title}
                aria-pressed={Boolean(active)}
                disabled={!editor}
                onMouseDown={(event) => event.preventDefault()}
                onClick={run}
              >
                {label}
              </button>
            ))}
            <span className={styles.emojiHint}>🌐 Languages and emoji supported</span>
          </div>

          <div className={styles.noteEditor}>
            <EditorContent editor={editor} />
          </div>

          <div className={styles.noteFormFooter}>
            <p className={styles.noteMessage} role="status" aria-live="polite">{noteMessage}</p>
            <div className={styles.noteActions}>
              {editingNoteId && (
                <button className={styles.noteCancelButton} type="button" onClick={clearNoteEditor}>
                  Cancel edit
                </button>
              )}
              <button className={styles.noteSaveButton} type="submit" disabled={!editor || isSavingNote}>
                {isSavingNote ? 'Saving...' : editingNoteId ? 'Save changes' : 'Save note'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </>
  )
}

export default Dashboard
