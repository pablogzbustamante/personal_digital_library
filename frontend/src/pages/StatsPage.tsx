import { useEffect, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell,
  PieChart, Pie, LineChart, Line, CartesianGrid, Legend,
} from 'recharts'
import { useLibraryStore } from '../store/useLibraryStore'
import Sidebar from '../components/Sidebar/Sidebar'
import type { Document } from '../types'

const PURPLE = '#534AB7'
const PURPLE_LIGHT = '#7C75D4'
const GREEN = '#10B981'
const AMBER = '#F59E0B'
const SLATE = '#94A3B8'

const CHART_COLORS = [PURPLE, '#7C75D4', '#A5A0E8', '#C4C1F0', '#DDD9F8']

// ── Shared tooltip style ───────────────────────────────────────────────────────
const tooltipStyle = {
  contentStyle: {
    background: 'var(--bg-surface)',
    border: '1px solid var(--border)',
    borderRadius: 10,
    fontSize: 11,
    color: 'var(--text-primary)',
    boxShadow: '0 4px 16px rgba(0,0,0,0.12)',
  },
  cursor: { fill: 'rgba(83,74,183,0.07)' },
}

// ── Card wrapper ──────────────────────────────────────────────────────────────
function Card({ title, children, span2 = false }: { title: string; children: React.ReactNode; span2?: boolean }) {
  return (
    <div
      className="flex flex-col gap-3 rounded-2xl p-5"
      style={{
        background: 'var(--bg-surface)',
        border: '1px solid var(--border)',
        gridColumn: span2 ? 'span 2' : undefined,
      }}
    >
      <p className="text-[11px] font-semibold uppercase tracking-widest" style={{ color: 'var(--text-faint)' }}>
        {title}
      </p>
      {children}
    </div>
  )
}

function BigStat({ value, label, color = PURPLE }: { value: string; label: string; color?: string }) {
  return (
    <div className="flex flex-col">
      <span className="text-4xl font-bold" style={{ color }}>{value}</span>
      <span className="text-[12px] mt-1" style={{ color: 'var(--text-muted)' }}>{label}</span>
    </div>
  )
}

// ── Data helpers ───────────────────────────────────────────────────────────────
function getMonthLabel(dateStr: string) {
  const d = new Date(dateStr)
  return d.toLocaleString('es', { month: 'short', year: '2-digit' })
}

function computeStats(documents: Document[]) {
  const total = documents.length
  const completed = documents.filter((d) => d.progress >= 0.9).length
  const inProgress = documents.filter((d) => d.progress > 0.05 && d.progress < 0.9).length
  const notStarted = documents.filter((d) => d.progress <= 0.05).length
  const pagesRead = documents.reduce((s, d) => s + Math.round((d.page_count ?? 0) * d.progress), 0)
  const avgProgress = total > 0
    ? Math.round(documents.reduce((s, d) => s + d.progress, 0) / total * 100)
    : 0

  // by author
  const authorMap = new Map<string, number>()
  for (const doc of documents) {
    if (!doc.author) continue
    for (const a of doc.author.split('; ')) {
      authorMap.set(a, (authorMap.get(a) ?? 0) + 1)
    }
  }
  const byAuthor = [...authorMap.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([name, count]) => ({ name: name.split(' ').slice(-1)[0], fullName: name, count }))

  // by subject
  const subjectMap = new Map<string, number>()
  for (const doc of documents) {
    const s = doc.subject?.trim()
    if (!s) continue
    subjectMap.set(s, (subjectMap.get(s) ?? 0) + 1)
  }
  const bySubject = [...subjectMap.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([name, count]) => ({ name, count }))

  // by tag
  const tagMap = new Map<string, { name: string; color: string; count: number }>()
  for (const doc of documents) {
    for (const tag of doc.tags) {
      const e = tagMap.get(tag.id) ?? { name: tag.name, color: tag.color, count: 0 }
      e.count++
      tagMap.set(tag.id, e)
    }
  }
  const byTag = [...tagMap.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, 6)

  // by publication year
  const yearMap = new Map<number, number>()
  for (const doc of documents) {
    if (!doc.year) continue
    yearMap.set(doc.year, (yearMap.get(doc.year) ?? 0) + 1)
  }
  const byYear = [...yearMap.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([year, count]) => ({ year: String(year), count }))

  // added per month (last 10 months)
  const monthMap = new Map<string, number>()
  const now = new Date()
  for (let i = 9; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
    monthMap.set(getMonthLabel(d.toISOString()), 0)
  }
  for (const doc of documents) {
    if (!doc.created_at) continue
    const label = getMonthLabel(doc.created_at)
    if (monthMap.has(label)) monthMap.set(label, (monthMap.get(label) ?? 0) + 1)
  }
  const byMonth = [...monthMap.entries()].map(([month, count]) => ({ month, count }))

  // longest books
  const longest = [...documents]
    .filter((d) => d.page_count)
    .sort((a, b) => (b.page_count ?? 0) - (a.page_count ?? 0))
    .slice(0, 5)
    .map((d) => ({
      name: d.title.length > 22 ? d.title.slice(0, 20) + '…' : d.title,
      pages: d.page_count ?? 0,
    }))

  // progress distribution buckets
  const buckets = [
    { label: '0%', count: 0 },
    { label: '1–25%', count: 0 },
    { label: '26–50%', count: 0 },
    { label: '51–75%', count: 0 },
    { label: '76–99%', count: 0 },
    { label: '100%', count: 0 },
  ]
  for (const doc of documents) {
    const p = doc.progress * 100
    if (p === 0) buckets[0].count++
    else if (p <= 25) buckets[1].count++
    else if (p <= 50) buckets[2].count++
    else if (p <= 75) buckets[3].count++
    else if (p < 100) buckets[4].count++
    else buckets[5].count++
  }

  return {
    total, completed, inProgress, notStarted,
    pagesRead, avgProgress,
    byAuthor, bySubject, byTag, byYear, byMonth, longest, buckets,
    statusPie: [
      { name: 'Terminados', value: completed, color: GREEN },
      { name: 'Leyendo', value: inProgress, color: AMBER },
      { name: 'Sin empezar', value: notStarted, color: SLATE },
    ],
  }
}

// ── Page ─────────────────────────────────────────────────────────────────────
export default function StatsPage() {
  const navigate = useNavigate()
  const store = useLibraryStore()

  useEffect(() => { store.fetchAll() }, [])

  const stats = useMemo(() => computeStats(store.documents), [store.documents])

  const handleLogout = () => {
    localStorage.removeItem('folio_token')
    navigate('/login')
  }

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

      <div className="flex-1 flex flex-col overflow-hidden" style={{ background: 'var(--bg-page)' }}>
        {/* Header */}
        <div className="flex items-center justify-between px-7 py-4 shrink-0" style={{ borderBottom: '1px solid var(--border)', background: 'var(--bg-surface)' }}>
          <div>
            <h1 className="text-lg font-bold" style={{ color: 'var(--text-primary)' }}>Estadísticas</h1>
            <p className="text-[12px]" style={{ color: 'var(--text-muted)' }}>
              {stats.total} libro{stats.total !== 1 ? 's' : ''} en tu biblioteca
            </p>
          </div>
          <button
            onClick={handleLogout}
            className="text-[11px] px-3 py-1.5 rounded-lg transition-colors"
            style={{ color: 'var(--text-faint)', border: '1px solid var(--border)' }}
            onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.borderColor = '#534AB7'; (e.currentTarget as HTMLElement).style.color = '#534AB7' }}
            onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.borderColor = ''; (e.currentTarget as HTMLElement).style.color = 'var(--text-faint)' }}
          >
            Cerrar sesión
          </button>
        </div>

        {/* Grid */}
        <div className="flex-1 overflow-y-auto p-7">
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 18 }}>

            {/* 1 — Colección (pie donut) */}
            <Card title="Colección">
              <div className="flex items-center gap-4">
                <PieChart width={100} height={100}>
                  <Pie
                    data={stats.statusPie}
                    cx={45} cy={45}
                    innerRadius={30} outerRadius={46}
                    dataKey="value"
                    strokeWidth={0}
                  >
                    {stats.statusPie.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                </PieChart>
                <div className="flex flex-col gap-2">
                  {stats.statusPie.map((s) => (
                    <div key={s.name} className="flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: s.color }} />
                      <span className="text-[12px]" style={{ color: 'var(--text-muted)' }}>{s.name}</span>
                      <span className="text-[12px] font-semibold ml-auto pl-3" style={{ color: 'var(--text-primary)' }}>{s.value}</span>
                    </div>
                  ))}
                </div>
              </div>
            </Card>

            {/* 2 — Progreso promedio */}
            <Card title="Progreso promedio">
              <div className="flex items-center gap-5 flex-1">
                <BigStat value={`${stats.avgProgress}%`} label="de la biblioteca leída" />
                <div className="flex-1">
                  <ResponsiveContainer width="100%" height={80}>
                    <BarChart data={stats.buckets} barSize={14}>
                      <XAxis dataKey="label" tick={{ fontSize: 9, fill: 'var(--text-faint)' }} axisLine={false} tickLine={false} />
                      <YAxis hide />
                      <Tooltip {...tooltipStyle} formatter={(v) => [v, 'Libros']} />
                      <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                        {stats.buckets.map((_, i) => (
                          <Cell key={i} fill={i === 5 ? GREEN : i === 0 ? SLATE : PURPLE} fillOpacity={0.7 + i * 0.06} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </Card>

            {/* 3 — Páginas leídas */}
            <Card title="Páginas leídas">
              <BigStat
                value={stats.pagesRead > 0 ? stats.pagesRead.toLocaleString() : '—'}
                label="páginas estimadas leídas"
              />
              <div className="flex gap-4 mt-auto">
                <div>
                  <p className="text-[11px]" style={{ color: 'var(--text-faint)' }}>Terminados</p>
                  <p className="text-[18px] font-bold" style={{ color: GREEN }}>{stats.completed}</p>
                </div>
                <div>
                  <p className="text-[11px]" style={{ color: 'var(--text-faint)' }}>En lectura</p>
                  <p className="text-[18px] font-bold" style={{ color: AMBER }}>{stats.inProgress}</p>
                </div>
                <div>
                  <p className="text-[11px]" style={{ color: 'var(--text-faint)' }}>Sin empezar</p>
                  <p className="text-[18px] font-bold" style={{ color: SLATE }}>{stats.notStarted}</p>
                </div>
              </div>
            </Card>

            {/* 4 — Añadidos por mes */}
            <Card title="Añadidos por mes">
              <ResponsiveContainer width="100%" height={130}>
                <LineChart data={stats.byMonth}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                  <XAxis dataKey="month" tick={{ fontSize: 9, fill: 'var(--text-faint)' }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 9, fill: 'var(--text-faint)' }} axisLine={false} tickLine={false} width={20} />
                  <Tooltip {...tooltipStyle} formatter={(v) => [v, 'Libros añadidos']} />
                  <Line type="monotone" dataKey="count" stroke={PURPLE} strokeWidth={2} dot={{ fill: PURPLE, r: 3 }} activeDot={{ r: 5 }} />
                </LineChart>
              </ResponsiveContainer>
            </Card>

            {/* 5 — Por autor */}
            <Card title="Libros por autor">
              {stats.byAuthor.length === 0 ? (
                <p className="text-[12px]" style={{ color: 'var(--text-faint)' }}>Sin datos de autor</p>
              ) : (
                <ResponsiveContainer width="100%" height={130}>
                  <BarChart data={stats.byAuthor} layout="vertical" barSize={12}>
                    <XAxis type="number" hide />
                    <YAxis type="category" dataKey="name" tick={{ fontSize: 10, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} width={60} />
                    <Tooltip {...tooltipStyle} labelFormatter={(_, payload) => payload?.[0]?.payload?.fullName ?? ''} formatter={(v) => [v, 'Libros']} />
                    <Bar dataKey="count" radius={[0, 4, 4, 0]}>
                      {stats.byAuthor.map((_, i) => (
                        <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </Card>

            {/* 6 — Por materia */}
            <Card title="Libros por materia">
              {stats.bySubject.length === 0 ? (
                <p className="text-[12px]" style={{ color: 'var(--text-faint)' }}>Sin materias asignadas</p>
              ) : (
                <ResponsiveContainer width="100%" height={130}>
                  <BarChart data={stats.bySubject} layout="vertical" barSize={12}>
                    <XAxis type="number" hide />
                    <YAxis type="category" dataKey="name" tick={{ fontSize: 10, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} width={70} />
                    <Tooltip {...tooltipStyle} formatter={(v) => [v, 'Libros']} />
                    <Bar dataKey="count" radius={[0, 4, 4, 0]}>
                      {stats.bySubject.map((_, i) => (
                        <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </Card>

            {/* 7 — Por etiqueta */}
            <Card title="Libros por etiqueta">
              {stats.byTag.length === 0 ? (
                <p className="text-[12px]" style={{ color: 'var(--text-faint)' }}>Sin etiquetas asignadas</p>
              ) : (
                <ResponsiveContainer width="100%" height={130}>
                  <BarChart data={stats.byTag} layout="vertical" barSize={12}>
                    <XAxis type="number" hide />
                    <YAxis type="category" dataKey="name" tick={{ fontSize: 10, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} width={70} />
                    <Tooltip {...tooltipStyle} formatter={(v) => [v, 'Libros']} />
                    <Bar dataKey="count" radius={[0, 4, 4, 0]}>
                      {stats.byTag.map((entry, i) => (
                        <Cell key={i} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </Card>

            {/* 8 — Libros más largos */}
            <Card title="Libros más largos">
              {stats.longest.length === 0 ? (
                <p className="text-[12px]" style={{ color: 'var(--text-faint)' }}>Sin datos de páginas</p>
              ) : (
                <ResponsiveContainer width="100%" height={130}>
                  <BarChart data={stats.longest} layout="vertical" barSize={12}>
                    <XAxis type="number" tick={{ fontSize: 9, fill: 'var(--text-faint)' }} axisLine={false} tickLine={false} />
                    <YAxis type="category" dataKey="name" tick={{ fontSize: 10, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} width={75} />
                    <Tooltip {...tooltipStyle} formatter={(v) => [v, 'Páginas']} />
                    <Bar dataKey="pages" fill={PURPLE_LIGHT} radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </Card>

            {/* 9 — Por año de publicación */}
            <Card title="Por año de publicación">
              {stats.byYear.length === 0 ? (
                <p className="text-[12px]" style={{ color: 'var(--text-faint)' }}>Sin datos de año</p>
              ) : (
                <ResponsiveContainer width="100%" height={130}>
                  <BarChart data={stats.byYear} barSize={16}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
                    <XAxis dataKey="year" tick={{ fontSize: 9, fill: 'var(--text-faint)' }} axisLine={false} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 9, fill: 'var(--text-faint)' }} axisLine={false} tickLine={false} width={20} />
                    <Tooltip {...tooltipStyle} formatter={(v) => [v, 'Libros']} />
                    <Bar dataKey="count" fill={PURPLE} radius={[4, 4, 0, 0]} fillOpacity={0.85} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </Card>

          </div>
        </div>
      </div>
    </div>
  )
}
