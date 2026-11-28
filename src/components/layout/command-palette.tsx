'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowRight, CornerDownLeft, Search, type LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import { normalize, queryWords, searchNav, type NavSection } from '@/lib/nav-search'

export interface PaletteAction {
  name: string
  description: string
  href: string
  icon: LucideIcon
  /** Clases del cuadro del icono, p. ej. 'bg-blue-50 text-blue-600'. */
  tone: string
}

interface Row {
  key: string
  group: string
  icon: LucideIcon
  tone: string
  label: string
  description?: string
  href: string
}

/**
 * Buscador de pantallas y acciones (Ctrl+K / ⌘K). Con mas de cincuenta
 * pantallas repartidas en once secciones, escribir "millas" es mas rapido que
 * acordarse de que Control de Millas vive en Vehiculo detalles.
 */
export function CommandPalette({
  sections,
  actions,
  onClose,
}: Readonly<{
  sections: NavSection<LucideIcon>[]
  actions: PaletteAction[]
  onClose: () => void
}>) {
  const router = useRouter()
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)

  const rows = useMemo<Row[]>(() => {
    const words = queryWords(query)
    const actionRows: Row[] = actions
      .filter((a) => {
        const text = normalize(`${a.name} ${a.description} crear nuevo nueva`)
        return words.every((w) => text.includes(w))
      })
      .map((a) => ({
        key: `accion:${a.href}`,
        group: 'Crear',
        icon: a.icon,
        tone: a.tone,
        label: a.name,
        description: a.description,
        href: a.href,
      }))
    const navRows: Row[] = searchNav(sections, query).map((m) => ({
      key: `pantalla:${m.item.href}`,
      group: m.section.name,
      icon: m.section.icon,
      tone: 'bg-slate-100 text-slate-500',
      label: m.label,
      description: m.item.description,
      href: m.item.href,
    }))
    // Sin busqueda, crear va arriba como atajo; buscando, lo que se busca casi
    // siempre es una pantalla ("millas" es Control de Millas, no un alta).
    return words.length === 0 ? [...actionRows, ...navRows] : [...navRows, ...actionRows]
  }, [actions, sections, query])

  // Sin busqueda la lista sigue el orden del menu y se agrupa por seccion;
  // con busqueda va por relevancia y cada fila lleva su seccion al lado.
  const grouped = queryWords(query).length === 0

  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [])

  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [active])

  const open = (row: Row | undefined) => {
    if (!row) return
    onClose()
    router.push(row.href)
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((i) => Math.min(i + 1, rows.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((i) => Math.max(i - 1, 0))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      open(rows[active])
    } else if (e.key === 'Escape') {
      e.preventDefault()
      onClose()
    }
  }

  return (
    <div
      className="fixed inset-0 z-[60] flex items-start justify-center px-3 pt-[10vh] sm:px-4 sm:pt-[12vh]"
      role="dialog"
      aria-modal="true"
      aria-label="Buscar pantallas y acciones"
    >
      <button
        type="button"
        aria-label="Cerrar el buscador"
        onClick={onClose}
        className="absolute inset-0 cursor-default bg-slate-900/40 backdrop-blur-sm animate-in fade-in duration-150"
      />

      <div className="relative flex w-full max-w-xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl shadow-slate-900/20 ring-1 ring-slate-900/10 animate-in fade-in zoom-in-95 duration-150">
        <div className="flex items-center gap-3 border-b border-slate-100 px-4">
          <Search className="h-5 w-5 flex-shrink-0 text-slate-400" />
          <input
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setActive(0)
            }}
            onKeyDown={onKeyDown}
            placeholder="Busca una pantalla o una acción…"
            className="h-14 min-w-0 flex-1 bg-transparent text-[15px] text-slate-900 placeholder:text-slate-400 focus:outline-none"
            role="combobox"
            aria-expanded="true"
            aria-controls="paleta-resultados"
            aria-activedescendant={rows[active] ? `paleta-opcion-${active}` : undefined}
            autoComplete="off"
            spellCheck={false}
          />
          <kbd className="hidden rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-sans text-[11px] font-medium text-slate-500 sm:inline">
            Esc
          </kbd>
        </div>

        <div
          ref={listRef}
          id="paleta-resultados"
          role="listbox"
          className="max-h-[min(60vh,440px)] overflow-y-auto overscroll-contain p-2"
        >
          {rows.length === 0 ? (
            <div className="px-4 py-12 text-center">
              <p className="text-sm font-medium text-slate-700">Nada con «{query.trim()}»</p>
              <p className="mt-1 text-xs text-slate-500">Prueba con otra palabra: gastos, millas, facturas…</p>
            </div>
          ) : (
            rows.map((row, i) => {
              const Icon = row.icon
              const isActive = i === active
              const showHeader = grouped && (i === 0 || rows[i - 1].group !== row.group)
              return (
                <div key={row.key}>
                  {showHeader && (
                    <p className="px-3 pb-1.5 pt-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400 first:pt-1.5">
                      {row.group}
                    </p>
                  )}
                  <button
                    type="button"
                    id={`paleta-opcion-${i}`}
                    data-index={i}
                    role="option"
                    aria-selected={isActive}
                    onMouseMove={() => setActive(i)}
                    onClick={() => open(row)}
                    className={cn(
                      'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors',
                      isActive ? 'bg-slate-100' : 'hover:bg-slate-50'
                    )}
                  >
                    <span
                      className={cn(
                        'flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg',
                        isActive && row.tone.includes('slate') ? 'bg-[#2CA01C]/10 text-[#2CA01C]' : row.tone
                      )}
                    >
                      <Icon className="h-[18px] w-[18px]" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-slate-900">{row.label}</span>
                      {row.description && (
                        <span className="block truncate text-xs text-slate-500">{row.description}</span>
                      )}
                    </span>
                    {!grouped && (
                      <span
                        className={cn(
                          'hidden flex-shrink-0 rounded-md px-2 py-0.5 text-[11px] font-medium text-slate-500 sm:inline',
                          isActive ? 'bg-white ring-1 ring-slate-200' : 'bg-slate-100'
                        )}
                      >
                        {row.group}
                      </span>
                    )}
                    {isActive ? (
                      <CornerDownLeft className="h-4 w-4 flex-shrink-0 text-slate-400" />
                    ) : (
                      <ArrowRight className="h-4 w-4 flex-shrink-0 text-transparent" />
                    )}
                  </button>
                </div>
              )
            })
          )}
        </div>

        <div className="hidden items-center gap-4 border-t border-slate-100 bg-slate-50/80 px-4 py-2.5 text-xs text-slate-500 sm:flex">
          <span className="flex items-center gap-1.5">
            <Key>↑</Key>
            <Key>↓</Key>
            moverte
          </span>
          <span className="flex items-center gap-1.5">
            <Key>↵</Key>
            abrir
          </span>
          <span className="flex items-center gap-1.5">
            <Key>Esc</Key>
            cerrar
          </span>
        </div>
      </div>
    </div>
  )
}

function Key({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <kbd className="inline-flex min-w-[20px] items-center justify-center rounded border border-slate-200 bg-white px-1 py-px font-sans text-[11px] font-medium text-slate-600 shadow-sm">
      {children}
    </kbd>
  )
}
