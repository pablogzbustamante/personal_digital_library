import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import ForceGraph2D from 'react-force-graph-2d'
import { Search, Tag as TagIcon, Eye, EyeOff, Plus, X as XIcon, Check } from 'lucide-react'
import { useLibraryStore } from '../store/useLibraryStore'
import { useThemeStore } from '../store/useThemeStore'
import { notesApi } from '../api/notes'
import type { Note } from '../types'
import Sidebar from '../components/Sidebar/Sidebar'

// ── Types ─────────────────────────────────────────────────────────────────────
interface GNode {
  id: string
  name: string
  type: 'note' | 'tag'
  color: string
  val: number
  fullContent?: string
  docTitle?: string | null
  x?: number
  y?: number
}

interface GLink {
  source: string | GNode
  target: string | GNode
}

// ── New tag inline form ───────────────────────────────────────────────────────
const TAG_PRESETS = ['#534AB7','#10B981','#F59E0B','#EF4444','#3B82F6','#EC4899','#8B5CF6','#06B6D4','#84CC16','#F97316']

function NewTagPopover({ onClose, onCreate }: { onClose: () => void; onCreate: (name: string, color: string) => void }) {
  const [name, setName] = useState('')
  const [color, setColor] = useState(TAG_PRESETS[0])
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handler = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose() }
    window.addEventListener('mousedown', handler)
    return () => window.removeEventListener('mousedown', handler)
  }, [onClose])

  return (
    <div
      ref={ref}
      className="absolute right-0 top-full mt-2 z-50 rounded-2xl shadow-2xl p-4 flex flex-col gap-3"
      style={{ width: 240, background: 'var(--bg-surface)', border: '1px solid var(--border)' }}
    >
      <p className="text-[12px] font-semibold" style={{ color: 'var(--text-primary)' }}>Nueva etiqueta</p>
      <input
        autoFocus
        placeholder="Nombre…"
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && name.trim()) { onCreate(name.trim(), color); onClose() } if (e.key === 'Escape') onClose() }}
        className="w-full px-3 py-1.5 rounded-lg text-[12px] outline-none"
        style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}
      />
      <div className="flex flex-wrap gap-1.5">
        {TAG_PRESETS.map((c) => (
          <button
            key={c}
            onClick={() => setColor(c)}
            className="w-5 h-5 rounded-full flex items-center justify-center transition-transform hover:scale-110"
            style={{ background: c }}
          >
            {color === c && <Check size={10} color="white" strokeWidth={3} />}
          </button>
        ))}
      </div>
      <button
        disabled={!name.trim()}
        onClick={() => { if (name.trim()) { onCreate(name.trim(), color); onClose() } }}
        className="w-full py-1.5 rounded-lg text-[12px] font-medium text-white transition-colors disabled:opacity-40"
        style={{ background: '#534AB7' }}
      >
        Crear
      </button>
    </div>
  )
}

// ── Notes Graph page ──────────────────────────────────────────────────────────
const NOTE_COLOR = '#F59E0B'

export default function NotesGraphPage() {
  const navigate = useNavigate()
  const store = useLibraryStore()
  const { dark } = useThemeStore()

  const [notes, setNotes] = useState<Note[]>([])
  const [showTagNodes, setShowTagNodes] = useState(true)
  const [tagSearch, setTagSearch] = useState('')
  const [activeTagIds, setActiveTagIds] = useState<Set<string>>(new Set())
  const [selectedAuthor, setSelectedAuthor] = useState('')
  const [selectedSubject, setSelectedSubject] = useState('')
  const [selectedDocId, setSelectedDocId] = useState('')
  const [showNewTag, setShowNewTag] = useState(false)
  const [hovered, setHovered] = useState<GNode | null>(null)
  const fgRef = useRef<any>(null)

  useEffect(() => {
    store.fetchAll()
    notesApi.list().then(setNotes)
  }, [])

  const bgColor = dark ? '#111115' : '#f8f8fa'
  const linkColor = dark ? 'rgba(245,158,11,0.2)' : 'rgba(245,158,11,0.15)'
  const labelColor = dark ? 'rgba(255,255,255,0.8)' : 'rgba(20,20,40,0.8)'

  const visibleTags = useMemo(() => {
    const q = tagSearch.toLowerCase()
    return q ? store.tags.filter((t) => t.name.toLowerCase().includes(q)) : store.tags
  }, [store.tags, tagSearch])

  const toggleTag = (id: string) => {
    setActiveTagIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const filterTagIds: Set<string> = useMemo(
    () => (activeTagIds.size === 0 ? new Set(store.tags.map((t) => t.id)) : activeTagIds),
    [activeTagIds, store.tags],
  )

  // derive unique authors and documents from notes
  const availableAuthors = useMemo(() => {
    const seen = new Set<string>()
    const result: string[] = []
    for (const n of notes) {
      const a = n.document?.author
      if (a && !seen.has(a)) { seen.add(a); result.push(a) }
    }
    return result.sort()
  }, [notes])

  const availableDocs = useMemo(() => {
    const seen = new Set<string>()
    const result: { id: string; title: string }[] = []
    for (const n of notes) {
      if (n.document && !seen.has(n.document.id)) {
        seen.add(n.document.id)
        result.push({ id: n.document.id, title: n.document.title })
      }
    }
    return result.sort((a, b) => a.title.localeCompare(b.title))
  }, [notes])

  // subject lookup via store.documents (note.document only has id/title/author)
  const docSubjectMap = useMemo(() => {
    const map = new Map<string, string>()
    for (const d of store.documents) { if (d.subject) map.set(d.id, d.subject) }
    return map
  }, [store.documents])

  const availableSubjects = useMemo(() => {
    const seen = new Set<string>()
    const result: string[] = []
    for (const n of notes) {
      if (!n.document_id) continue
      const s = docSubjectMap.get(n.document_id)
      if (s && !seen.has(s)) { seen.add(s); result.push(s) }
    }
    return result.sort()
  }, [notes, docSubjectMap])

  const hasActiveFilters = activeTagIds.size > 0 || selectedAuthor !== '' || selectedSubject !== '' || selectedDocId !== ''

  const graphData = useMemo(() => {
    const nodes: GNode[] = []
    const links: GLink[] = []

    const includedNoteIds = new Set(
      notes
        .filter((n) => {
          if (activeTagIds.size > 0 && !n.tags.some((t) => filterTagIds.has(t.id))) return false
          if (selectedAuthor && n.document?.author !== selectedAuthor) return false
          if (selectedSubject && (n.document_id ? docSubjectMap.get(n.document_id) : undefined) !== selectedSubject) return false
          if (selectedDocId && n.document_id !== selectedDocId) return false
          return true
        })
        .map((n) => n.id),
    )

    for (const note of notes) {
      if (!includedNoteIds.has(note.id)) continue
      const label = note.content.length > 24 ? note.content.slice(0, 23) + '…' : note.content
      nodes.push({
        id: note.id,
        name: label,
        type: 'note',
        color: NOTE_COLOR,
        val: 2,
        fullContent: note.content,
        docTitle: note.document?.title ?? null,
      })
    }

    if (showTagNodes) {
      const usedTagIds = new Set<string>()
      for (const note of notes) {
        if (!includedNoteIds.has(note.id)) continue
        for (const tag of note.tags) {
          if (!filterTagIds.has(tag.id)) continue
          usedTagIds.add(tag.id)
          links.push({ source: note.id, target: `tag::${tag.id}` })
        }
      }
      for (const tag of store.tags) {
        if (!usedTagIds.has(tag.id)) continue
        nodes.push({ id: `tag::${tag.id}`, name: tag.name, type: 'tag', color: tag.color, val: 8 })
      }
    } else {
      const notesByTag = new Map<string, string[]>()
      for (const note of notes) {
        if (!includedNoteIds.has(note.id)) continue
        for (const tag of note.tags) {
          if (!filterTagIds.has(tag.id)) continue
          const arr = notesByTag.get(tag.id) ?? []
          arr.push(note.id)
          notesByTag.set(tag.id, arr)
        }
      }
      const seen = new Set<string>()
      for (const ids of notesByTag.values()) {
        for (let i = 0; i < ids.length; i++) {
          for (let j = i + 1; j < ids.length; j++) {
            const key = ids[i] < ids[j] ? `${ids[i]}::${ids[j]}` : `${ids[j]}::${ids[i]}`
            if (!seen.has(key)) { seen.add(key); links.push({ source: ids[i], target: ids[j] }) }
          }
        }
      }
    }

    return { nodes, links }
  }, [notes, store.tags, filterTagIds, showTagNodes, activeTagIds, selectedAuthor, selectedSubject, selectedDocId, docSubjectMap])

  useEffect(() => {
    const fg = fgRef.current as any
    if (!fg) return
    fg.d3Force('charge')?.strength(-320)
    fg.d3Force('link')?.distance(80).strength(0.4)
    fg.d3ReheatSimulation()
  }, [graphData])

  const paintNode = useCallback(
    (node: GNode, ctx: CanvasRenderingContext2D, globalScale: number) => {
      const x = node.x ?? 0
      const y = node.y ?? 0
      const isNote = node.type === 'note'
      const isHov = hovered?.id === node.id
      const screenFs = isNote ? 10 : 11
      const fs = screenFs / globalScale

      if (isNote) {
        const r = isHov ? 7 : 5.5

        ctx.beginPath()
        ctx.arc(x, y, r, 0, Math.PI * 2)
        ctx.fillStyle = NOTE_COLOR
        ctx.globalAlpha = isHov ? 1 : 0.88
        ctx.fill()
        ctx.globalAlpha = 1

        ctx.beginPath()
        ctx.arc(x, y, r, 0, Math.PI * 2)
        ctx.strokeStyle = dark ? 'rgba(255,255,255,0.35)' : 'rgba(255,255,255,0.8)'
        ctx.lineWidth = 1.2 / globalScale
        ctx.stroke()

        if (globalScale > 0.5 || isHov) {
          ctx.font = `500 ${fs}px Inter,sans-serif`
          ctx.textAlign = 'center'
          ctx.textBaseline = 'top'
          ctx.shadowColor = dark ? 'rgba(0,0,0,0.8)' : 'rgba(255,255,255,0.9)'
          ctx.shadowBlur = 4 / globalScale
          ctx.fillStyle = labelColor
          ctx.fillText(node.name, x, y + r + 3 / globalScale)
          ctx.shadowBlur = 0
          ctx.textBaseline = 'alphabetic'
        }
      } else {
        ctx.font = `600 ${fs}px Inter,sans-serif`
        const textW = ctx.measureText(node.name).width
        const padX = 9 / globalScale
        const padY = 5 / globalScale
        const pw = textW + padX * 2
        const ph = fs + padY * 2
        const rx = pw / 2
        const ry = ph / 2
        const radius = ry

        ctx.save()
        ctx.translate(x, y)
        if (isHov) ctx.scale(1.08, 1.08)

        ctx.beginPath()
        ctx.roundRect(-rx, -ry, pw, ph, radius)
        ctx.fillStyle = node.color
        ctx.globalAlpha = isHov ? 1 : 0.88
        ctx.fill()
        ctx.globalAlpha = 1

        ctx.beginPath()
        ctx.roundRect(-rx, -ry, pw, ph, radius)
        ctx.strokeStyle = 'rgba(255,255,255,0.55)'
        ctx.lineWidth = 1.5 / globalScale
        ctx.stroke()

        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillStyle = '#ffffff'
        ctx.fillText(node.name, 0, 0)
        ctx.textBaseline = 'alphabetic'
        ctx.restore()
      }
    },
    [hovered, dark, labelColor],
  )

  const handleNodeClick = useCallback(
    (node: GNode) => { if (node.type === 'note') navigate('/notes') },
    [navigate],
  )

  const handleNodeHover = useCallback((node: GNode | null) => { setHovered(node) }, [])

  const hoveredNote = hovered?.type === 'note' ? hovered : null

  return (
    <div className="flex h-screen overflow-hidden">
      <Sidebar
        folders={store.folders}
        documents={store.documents}
        tags={store.tags}
        authors={store.authors}
        activeFolderId={null}
        activeTagId={null}
        onSelectFolder={() => navigate('/')}
        onSelectTag={() => {}}
        onNewFolder={() => {}}
        onRenameFolder={() => {}}
        onDeleteFolder={() => {}}
        onCreateSubfolder={() => {}}
        onDeleteTag={() => {}}
      />

      <div className="flex-1 flex flex-col overflow-hidden" style={{ background: bgColor }}>
        {/* ── Top bar ─────────────────────────────────────────────────────── */}
        <div
          className="flex items-center gap-2 px-5 py-2 shrink-0 flex-wrap"
          style={{ background: 'var(--bg-surface)', borderBottom: '1px solid var(--border)', minHeight: 48 }}
        >
          <span className="text-[13px] font-semibold shrink-0" style={{ color: 'var(--text-primary)' }}>Grafo de Notas</span>
          <span className="text-[11px] shrink-0" style={{ color: 'var(--text-faint)' }}>
            {graphData.nodes.filter((n) => n.type === 'note').length} notas · {graphData.links.length} conexiones
          </span>

          <div className="w-px h-4 shrink-0" style={{ background: 'var(--border)' }} />

          {/* Tag search */}
          <div className="relative shrink-0">
            <Search size={11} className="absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'var(--text-faint)' }} />
            <input
              className="pl-7 pr-3 py-1 rounded-lg text-[11px] outline-none w-36 focus:w-48 transition-all"
              style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}
              placeholder="Buscar etiqueta…"
              value={tagSearch}
              onChange={(e) => setTagSearch(e.target.value)}
            />
            {tagSearch && (
              <button onClick={() => setTagSearch('')} className="absolute right-2 top-1/2 -translate-y-1/2" style={{ color: 'var(--text-faint)' }}>
                <XIcon size={10} />
              </button>
            )}
          </div>

          {/* Tag chips */}
          <div className="flex items-center gap-1.5 flex-1 overflow-x-auto min-w-0">
            {visibleTags.map((tag) => {
              const active = activeTagIds.has(tag.id)
              return (
                <button
                  key={tag.id}
                  onClick={() => toggleTag(tag.id)}
                  className="flex items-center gap-1 rounded-full whitespace-nowrap shrink-0 transition-all"
                  style={{
                    fontSize: 11,
                    padding: '3px 9px',
                    backgroundColor: active ? tag.color + '33' : tag.color + '11',
                    color: tag.color,
                    border: active ? `1.5px solid ${tag.color}` : `1px solid ${tag.color}33`,
                    fontWeight: active ? 600 : 400,
                  }}
                >
                  <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: tag.color }} />
                  {tag.name}
                </button>
              )
            })}
          </div>

          <div className="w-px h-4 shrink-0" style={{ background: 'var(--border)' }} />

          {/* Author filter */}
          <select
            value={selectedAuthor}
            onChange={(e) => setSelectedAuthor(e.target.value)}
            className="py-1 pl-2 pr-6 rounded-lg text-[11px] outline-none shrink-0 appearance-none cursor-pointer"
            style={{
              background: selectedAuthor ? '#534AB711' : 'var(--bg-elevated)',
              border: selectedAuthor ? '1.5px solid #534AB7' : '1px solid var(--border)',
              color: selectedAuthor ? '#534AB7' : 'var(--text-muted)',
              backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='10' viewBox='0 0 24 24' fill='none' stroke='%23888' stroke-width='2'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E")`,
              backgroundRepeat: 'no-repeat',
              backgroundPosition: 'right 6px center',
            }}
          >
            <option value="">Autor</option>
            {availableAuthors.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>

          {/* Subject filter */}
          <select
            value={selectedSubject}
            onChange={(e) => setSelectedSubject(e.target.value)}
            className="py-1 pl-2 pr-6 rounded-lg text-[11px] outline-none shrink-0 appearance-none cursor-pointer"
            style={{
              maxWidth: 160,
              background: selectedSubject ? '#534AB711' : 'var(--bg-elevated)',
              border: selectedSubject ? '1.5px solid #534AB7' : '1px solid var(--border)',
              color: selectedSubject ? '#534AB7' : 'var(--text-muted)',
              backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='10' viewBox='0 0 24 24' fill='none' stroke='%23888' stroke-width='2'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E")`,
              backgroundRepeat: 'no-repeat',
              backgroundPosition: 'right 6px center',
            }}
          >
            <option value="">Materia</option>
            {availableSubjects.map((s) => (
              <option key={s} value={s}>
                {s.length > 28 ? s.slice(0, 27) + '…' : s}
              </option>
            ))}
          </select>

          {/* Document filter */}
          <select
            value={selectedDocId}
            onChange={(e) => setSelectedDocId(e.target.value)}
            className="py-1 pl-2 pr-6 rounded-lg text-[11px] outline-none shrink-0 appearance-none cursor-pointer"
            style={{
              maxWidth: 160,
              background: selectedDocId ? '#534AB711' : 'var(--bg-elevated)',
              border: selectedDocId ? '1.5px solid #534AB7' : '1px solid var(--border)',
              color: selectedDocId ? '#534AB7' : 'var(--text-muted)',
              backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='10' viewBox='0 0 24 24' fill='none' stroke='%23888' stroke-width='2'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E")`,
              backgroundRepeat: 'no-repeat',
              backgroundPosition: 'right 6px center',
            }}
          >
            <option value="">Lectura</option>
            {availableDocs.map((d) => (
              <option key={d.id} value={d.id}>
                {d.title.length > 28 ? d.title.slice(0, 27) + '…' : d.title}
              </option>
            ))}
          </select>

          {/* Clear all filters */}
          {hasActiveFilters && (
            <button
              onClick={() => { setActiveTagIds(new Set()); setSelectedAuthor(''); setSelectedSubject(''); setSelectedDocId('') }}
              className="flex items-center gap-1 text-[11px] whitespace-nowrap shrink-0 px-2 py-1 rounded-lg transition-colors"
              style={{ color: 'var(--text-faint)', border: '1px solid var(--border)' }}
            >
              <XIcon size={10} />
              Limpiar
            </button>
          )}

          <div className="w-px h-4 shrink-0" style={{ background: 'var(--border)' }} />

          {/* Show/hide tag nodes */}
          <button
            onClick={() => setShowTagNodes((v) => !v)}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] shrink-0 transition-colors"
            style={{
              border: '1px solid var(--border)',
              color: showTagNodes ? '#534AB7' : 'var(--text-muted)',
              background: showTagNodes ? '#534AB711' : 'transparent',
            }}
            title={showTagNodes ? 'Ocultar nodos de etiqueta' : 'Mostrar nodos de etiqueta'}
          >
            {showTagNodes ? <Eye size={12} /> : <EyeOff size={12} />}
            <span>Etiquetas</span>
          </button>

          {/* New tag */}
          <div className="relative shrink-0">
            <button
              onClick={() => setShowNewTag((v) => !v)}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium text-white transition-colors"
              style={{ background: '#534AB7' }}
            >
              <Plus size={12} />
              Etiqueta
            </button>
            {showNewTag && (
              <NewTagPopover
                onClose={() => setShowNewTag(false)}
                onCreate={(name, color) => store.createTag(name, color)}
              />
            )}
          </div>
        </div>

        {/* ── Graph canvas ──────────────────────────────────────────────── */}
        <div className="flex-1 relative">
          {graphData.nodes.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full gap-3" style={{ color: 'var(--text-faint)' }}>
              <TagIcon size={32} strokeWidth={1} />
              <p className="text-sm">Sin notas con etiquetas para mostrar</p>
              <p className="text-[12px]">Asigna etiquetas a tus notas desde la sección de Notas</p>
            </div>
          ) : (
            <ForceGraph2D
              ref={fgRef}
              graphData={graphData as any}
              backgroundColor={bgColor}
              nodeCanvasObject={paintNode as any}
              nodeCanvasObjectMode={() => 'replace'}
              nodePointerAreaPaint={(node: any, color: string, ctx: CanvasRenderingContext2D) => {
                ctx.fillStyle = color
                ctx.beginPath()
                ctx.arc(node.x, node.y, node.type === 'note' ? 8 : 18, 0, Math.PI * 2)
                ctx.fill()
              }}
              onNodeClick={handleNodeClick as any}
              onNodeHover={handleNodeHover as any}
              linkColor={() => linkColor}
              linkWidth={1.5}
              linkDirectionalParticles={0}
              cooldownTicks={120}
              d3AlphaDecay={0.02}
              d3VelocityDecay={0.3}
              enableNodeDrag
              enableZoomInteraction
              enablePanInteraction
            />
          )}

          {/* Hover tooltip */}
          {hovered && (
            <div
              className="absolute bottom-5 left-1/2 -translate-x-1/2 px-4 py-2 rounded-xl shadow-xl pointer-events-none"
              style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', maxWidth: 320 }}
            >
              {hoveredNote ? (
                <>
                  <p className="text-[12px] font-medium" style={{ color: 'var(--text-primary)' }}>
                    {hoveredNote.fullContent && hoveredNote.fullContent.length > 80
                      ? hoveredNote.fullContent.slice(0, 79) + '…'
                      : hoveredNote.fullContent}
                  </p>
                  {hoveredNote.docTitle && (
                    <p className="text-[10px] mt-0.5" style={{ color: 'var(--text-faint)' }}>{hoveredNote.docTitle}</p>
                  )}
                  <p className="text-[10px] mt-0.5" style={{ color: NOTE_COLOR }}>Clic para ir a Notas</p>
                </>
              ) : (
                <>
                  <p className="text-[12px] font-medium" style={{ color: 'var(--text-primary)' }}>{hovered.name}</p>
                  <p className="text-[10px] mt-0.5" style={{ color: 'var(--text-faint)' }}>Etiqueta</p>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
