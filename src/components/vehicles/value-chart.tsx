'use client'

import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'

/**
 * El valor del vehiculo en el tiempo: de la compra a hoy, y lo que viene.
 *
 * Una sola serie. Lo vivido va en linea continua; la proyeccion, discontinua,
 * porque todavia no ha pasado. Las tasaciones reales llevan punto: son los
 * unicos datos firmes ademas de la compra. Solo se rotulan dos valores -- la
 * compra y hoy --, el resto sale al pasar el raton.
 */

export interface ChartPoint {
  date: string
  value: number
  kind: 'purchase' | 'appraisal' | 'history' | 'today' | 'projection'
  source?: string
}

const LINE = '#0077C5'
const INK = '#0D2942'
const GRID = '#E5E7EB'
const MUTED = '#6B7280'

const usd = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`
const usdShort = (n: number) =>
  n >= 1000 ? `$${(n / 1000).toLocaleString('en-US', { maximumFractionDigits: 0 })}k` : usd(n)
const monthYear = (iso: string) =>
  new Date(iso).toLocaleDateString('es', { month: 'short', year: 'numeric', timeZone: 'UTC' })

const KIND_LABEL: Record<ChartPoint['kind'], string> = {
  purchase: 'Compra',
  appraisal: 'Tasación',
  history: 'Estimado',
  today: 'Hoy',
  projection: 'Proyección',
}

/** Paso "redondo" para el eje: 10k, 20k, 25k... */
function niceStep(max: number, ticks: number): number {
  const raw = max / ticks
  const mag = Math.pow(10, Math.floor(Math.log10(raw)))
  const n = raw / mag
  const step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10
  return step * mag
}

export function ValueChart({
  points,
  todayEstimated,
}: Readonly<{ points: ChartPoint[]; todayEstimated: boolean }>) {
  const wrap = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(640)
  const [hover, setHover] = useState<number | null>(null)

  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(280, entry.contentRect.width)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const height = width < 480 ? 220 : 260
  const pad = { top: 28, right: 16, bottom: 28, left: 48 }
  const innerW = width - pad.left - pad.right
  const innerH = height - pad.top - pad.bottom

  const geo = useMemo(() => {
    const times = points.map((p) => new Date(p.date).getTime())
    const t0 = Math.min(...times)
    const t1 = Math.max(...times)
    const maxV = Math.max(...points.map((p) => p.value))
    const step = niceStep(maxV, 4)
    const top = Math.ceil((maxV * 1.04) / step) * step
    const x = (t: number) => pad.left + ((t - t0) / Math.max(1, t1 - t0)) * innerW
    const y = (v: number) => pad.top + innerH - (v / top) * innerH
    const ticks: number[] = []
    for (let v = 0; v <= top + 1e-6; v += step) ticks.push(v)

    const years: Array<{ x: number; label: string }> = []
    for (let yr = new Date(t0).getUTCFullYear() + 1; yr <= new Date(t1).getUTCFullYear(); yr++) {
      years.push({ x: x(Date.UTC(yr, 0, 1)), label: String(yr) })
    }

    const xy = points.map((p, i) => ({ ...p, px: x(times[i]), py: y(p.value) }))
    return { xy, ticks, years, y }
  }, [points, innerW, innerH, pad.left, pad.top])

  if (points.length < 2) return null

  const todayIdx = geo.xy.findIndex((p) => p.kind === 'today')
  const past = geo.xy.slice(0, todayIdx + 1)
  const future = geo.xy.slice(todayIdx)
  const path = (pts: typeof geo.xy) =>
    pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.px.toFixed(1)},${p.py.toFixed(1)}`).join(' ')
  const area = `${path(past)} L${past[past.length - 1].px.toFixed(1)},${geo.y(0)} L${past[0].px.toFixed(1)},${geo.y(0)} Z`

  const purchase = geo.xy[0]
  const today = geo.xy[todayIdx]

  const onMove = (e: PointerEvent<SVGRectElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    const mx = ((e.clientX - box.left) / box.width) * innerW + pad.left
    let best = 0
    for (let i = 1; i < geo.xy.length; i++) {
      if (Math.abs(geo.xy[i].px - mx) < Math.abs(geo.xy[best].px - mx)) best = i
    }
    setHover(best)
  }

  const h = hover != null ? geo.xy[hover] : null
  const tipLeft = h ? Math.min(Math.max(h.px - 80, 0), width - 160) : 0

  return (
    <div ref={wrap} className="relative w-full select-none">
      <svg
        width={width}
        height={height}
        role="img"
        aria-label={`Valor del vehículo: ${usd(purchase.value)} en la compra, ${usd(today.value)} hoy${
          future.length > 1 ? ` y unos ${usd(future[future.length - 1].value)} dentro de un año` : ''
        }.`}
      >
        <defs>
          <linearGradient id="value-area" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor={LINE} stopOpacity="0.14" />
            <stop offset="100%" stopColor={LINE} stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Rejilla: hairline continua, discreta */}
        {geo.ticks.map((v) => (
          <g key={v}>
            <line x1={pad.left} x2={width - pad.right} y1={geo.y(v)} y2={geo.y(v)} stroke={GRID} strokeWidth={1} />
            <text x={pad.left - 8} y={geo.y(v) + 4} textAnchor="end" fontSize={11} fill={MUTED}>
              {usdShort(v)}
            </text>
          </g>
        ))}
        {geo.years.map((yr) => (
          <text key={yr.label} x={yr.x} y={height - 8} textAnchor="middle" fontSize={11} fill={MUTED}>
            {yr.label}
          </text>
        ))}

        <path d={area} fill="url(#value-area)" />
        <path d={path(past)} fill="none" stroke={LINE} strokeWidth={2} strokeLinejoin="round" />
        {future.length > 1 && (
          <path
            d={path(future)}
            fill="none"
            stroke={LINE}
            strokeWidth={2}
            strokeDasharray="5 5"
            strokeOpacity={0.6}
          />
        )}

        {/* Datos firmes: la compra y las tasaciones */}
        {geo.xy
          .filter((p) => p.kind === 'purchase' || p.kind === 'appraisal')
          .map((p) => (
            <circle key={p.date} cx={p.px} cy={p.py} r={4.5} fill={LINE} stroke="#fff" strokeWidth={2} />
          ))}
        <circle cx={today.px} cy={today.py} r={6} fill={todayEstimated ? '#fff' : LINE} stroke={LINE} strokeWidth={2.5} />

        {/* Solo dos rotulos: de donde se parte y donde se esta */}
        <text x={purchase.px + 8} y={purchase.py - 10} fontSize={12} fontWeight={600} fill={INK}>
          {usd(purchase.value)}
        </text>
        <text
          x={today.px}
          y={today.py - 12}
          textAnchor={today.px > width - 90 ? 'end' : 'middle'}
          fontSize={12}
          fontWeight={700}
          fill={INK}
        >
          {todayEstimated ? '~' : ''}
          {usd(today.value)}
        </text>

        {h && (
          <g pointerEvents="none">
            <line x1={h.px} x2={h.px} y1={pad.top} y2={pad.top + innerH} stroke={MUTED} strokeWidth={1} />
            <circle cx={h.px} cy={h.py} r={5} fill={LINE} stroke="#fff" strokeWidth={2} />
          </g>
        )}

        <rect
          x={pad.left}
          y={pad.top}
          width={innerW}
          height={innerH}
          fill="transparent"
          onPointerMove={onMove}
          onPointerLeave={() => setHover(null)}
        />
      </svg>

      {h && (
        <div
          className="pointer-events-none absolute top-0 w-40 rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs shadow-md"
          style={{ left: tipLeft }}
        >
          <p className="text-gray-500">{monthYear(h.date)}</p>
          <p className="text-sm font-bold text-[#0D2942]">{usd(h.value)}</p>
          <p className="text-gray-500">
            {KIND_LABEL[h.kind]}
            {h.source ? ` · ${h.source}` : ''}
            {h.kind === 'today' && todayEstimated ? ' (estimado)' : ''}
          </p>
        </div>
      )}

      <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-5 bg-[#0077C5]" /> Valor
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#0077C5] ring-2 ring-white" /> Compra y
          tasaciones
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block w-5 border-t-2 border-dashed border-[#0077C5]/60" /> Proyección a 12
          meses
        </span>
      </div>
    </div>
  )
}
