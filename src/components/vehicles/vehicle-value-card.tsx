'use client'

import { useState } from 'react'
import Link from 'next/link'
import {
  AlertTriangle,
  Car,
  CheckCircle2,
  ChevronDown,
  Droplet,
  History,
  Info,
  Pencil,
  PiggyBank,
  Plus,
  Receipt,
  Trash2,
  TrendingDown,
  Wrench,
  XCircle,
} from 'lucide-react'
import type { VehicleValue } from '@/lib/vehicle-value-service'
import { ValueChart } from '@/components/vehicles/value-chart'

/**
 * Cuanto vale el vehiculo hoy y cuanto dinero se ha perdido desde la compra.
 *
 * Arriba, en grande, las cuatro cifras que responden a eso; se tiene que
 * entender en cinco segundos. Debajo, lo que el dueño mira despues: cuando
 * toca el aceite, cuanto lleva gastado este año y cuanto le cuesta de verdad
 * tenerlo. La contabilidad (valor en libros, prestamo) sigue en su seccion.
 *
 * El componente no calcula: todo llega de /api/accounting/vehicle-economics.
 */

export type VehicleValueData = VehicleValue

export interface ValueAlertView {
  level: 'good' | 'info' | 'warning' | 'danger'
  title: string
  detail: string
}

const usd = (n: number) => `$${Math.round(Math.abs(n)).toLocaleString('en-US')}`
const usd2 = (n: number) =>
  `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const miles = (n: number) => `${Math.round(n).toLocaleString('en-US')} mi`
const pct = (n: number) => `${n.toLocaleString('en-US', { maximumFractionDigits: 1 })}%`
/** Fechas guardadas como dia sin hora (medianoche UTC). */
const day = (iso: string) =>
  new Date(iso).toLocaleDateString('es', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
const monthYear = (iso: string) =>
  new Date(iso).toLocaleDateString('es', { month: '2-digit', year: 'numeric', timeZone: 'UTC' })

const ALERT = {
  good: { box: 'border-green-200 bg-green-50', icon: 'text-green-600', title: 'text-green-900', body: 'text-green-800', Icon: CheckCircle2 },
  info: { box: 'border-blue-200 bg-blue-50', icon: 'text-blue-600', title: 'text-blue-900', body: 'text-blue-800', Icon: Info },
  warning: { box: 'border-amber-200 bg-amber-50', icon: 'text-amber-600', title: 'text-amber-900', body: 'text-amber-800', Icon: AlertTriangle },
  danger: { box: 'border-red-200 bg-red-50', icon: 'text-red-600', title: 'text-red-900', body: 'text-red-800', Icon: XCircle },
} as const

export function VehicleValueCard({
  name,
  vin,
  value,
  alerts,
  onUpdateValue,
  onDeleteValuation,
  onEditValuation,
  onEditVehicle,
}: Readonly<{
  name: string
  vin: string | null
  value: VehicleValueData
  /** Los avisos del valor mas los de la financiacion, ya juntos. */
  alerts: ValueAlertView[]
  onUpdateValue?: () => void
  onDeleteValuation?: (id: string) => void
  onEditValuation?: (id: string) => void
  /** Corregir el nombre, el VIN y los datos de la compra. */
  onEditVehicle?: () => void
}>) {
  const { summary: s, costs } = value
  const estimated = s.basis === 'estimate'

  return (
    <div className="space-y-5">
      {/* Lo que se viene a mirar */}
      <section
        className="rounded-2xl border border-gray-200 bg-gradient-to-br from-slate-50 to-white p-5 shadow-sm sm:p-7"
        aria-label={`Valor de ${name}`}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="rounded-xl bg-white p-2.5 shadow-sm ring-1 ring-gray-100">
              <Car className="h-6 w-6 text-[#0D2942]" />
            </span>
            <div className="min-w-0">
              <h2 className="truncate text-xl font-bold text-[#0D2942] sm:text-2xl">{name}</h2>
              <p className="text-xs text-gray-500">
                <span className="break-all">
                  Comprado el {day(s.purchaseDate)}
                  {vin ? ` · VIN ${vin}` : ''}
                </span>
                {onEditVehicle && (
                  <button
                    type="button"
                    onClick={onEditVehicle}
                    className="ml-2 inline-flex items-center gap-1 font-semibold text-[#0077C5] hover:underline"
                  >
                    <Pencil className="h-3 w-3" />
                    Editar datos
                  </button>
                )}
              </p>
            </div>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold ring-1 ${
              estimated
                ? 'bg-amber-50 text-amber-800 ring-amber-200'
                : 'bg-green-100 text-green-800 ring-green-200'
            }`}
          >
            {estimated ? <Info className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
            {estimated ? 'Valor estimado' : `Tasación ${s.anchor?.source ?? ''}`.trim()}
          </span>
        </div>

        <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Big label="Precio de compra" value={usd(s.purchasePrice)} note={day(s.purchaseDate)} />
          <Big
            label={estimated ? 'Valor actual estimado' : 'Valor actual'}
            value={`${estimated ? '~' : ''}${usd(s.currentValue)}`}
            note={
              estimated
                ? 'por edad y millaje'
                : s.anchor
                  ? `${s.anchor.source}, ${day(s.anchor.date)}`
                  : 'tasación'
            }
            tone="text-[#0077C5]"
            hero
          />
          <Big
            label="Depreciación acumulada"
            value={`−${usd(s.lost)}`}
            note={`${pct(s.pctLost)} del precio`}
            tone="text-red-600"
          />
          <Big
            label="Pérdida mensual promedio"
            value={`−${usd(s.monthlyLoss)}`}
            note={`en ${Math.round(s.monthsOwned)} ${Math.round(s.monthsOwned) === 1 ? 'mes' : 'meses'}`}
            tone="text-red-600"
            wide
          />
        </div>

        <p className="mt-4 flex items-start gap-2 text-sm text-gray-700">
          <TrendingDown className="mt-0.5 h-4 w-4 shrink-0 text-red-500" />
          <span>
            <strong>Tendencia:</strong> a este ritmo, dentro de un año valdría unos{' '}
            <strong>{usd(s.projectedValue12)}</strong> (−{usd(s.currentValue - s.projectedValue12)}).
          </span>
        </p>

        {estimated && (
          <p className="mt-3 rounded-xl bg-white/80 p-3 text-sm text-gray-700 ring-1 ring-amber-200">
            Es una estimación por edad y millaje, no una oferta. Busca tu vehículo en Kelley Blue
            Book, Edmunds o Carvana y apúntalo en <strong>Actualizar valor</strong>: la curva se
            ajusta a ese dato.
          </p>
        )}

        <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          {onUpdateValue && (
            <button
              type="button"
              onClick={onUpdateValue}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#2CA01C] px-5 py-3 text-base font-semibold text-white shadow-sm transition hover:bg-[#248016]"
            >
              <Plus className="h-5 w-5" />
              Actualizar valor
            </button>
          )}
          <Link
            href="/company/accounting/mileage-control?registrar=1"
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-gray-300 bg-white px-4 py-3 text-sm font-medium text-gray-700 transition hover:bg-gray-50"
          >
            <Wrench className="h-4 w-4" />
            Registrar mantenimiento
          </Link>
          <Link
            href="/company/expenses/new"
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-gray-300 bg-white px-4 py-3 text-sm font-medium text-gray-700 transition hover:bg-gray-50"
          >
            <Receipt className="h-4 w-4" />
            Registrar gasto
          </Link>
        </div>
      </section>

      {/* El vehiculo de un vistazo: servicio, gasto y coste real */}
      <section className="grid gap-3 sm:grid-cols-3" aria-label="Resumen del vehículo">
        <OilTile next={value.nextOilChange} />
        <Tile
          icon={<Receipt className="h-4 w-4 text-[#0077C5]" />}
          label={`Gasto en ${new Date(s.yearStart).getUTCFullYear()}`}
          value={usd(costs.spentThisYear)}
          note={
            costs.expensesAttributed
              ? 'seguro y mantenimiento, sin las cuotas'
              : 'servicios del taller registrados'
          }
        />
        <Tile
          icon={<PiggyBank className="h-4 w-4 text-[#0077C5]" />}
          label="Te cuesta al mes"
          value={usd(costs.perMonth)}
          note={costs.perMile > 0 ? `${usd2(costs.perMile)} por milla recorrida` : 'costo real de tenerlo'}
        />
      </section>

      <Alerts alerts={alerts} />

      {/* La curva */}
      <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
        <div className="mb-3 flex items-center gap-2">
          <TrendingDown className="h-5 w-5 text-[#0077C5]" />
          <h3 className="font-semibold text-[#0D2942]">Valor en el tiempo</h3>
        </div>
        <ValueChart points={value.series} todayEstimated={estimated} />
      </section>

      <div className="grid gap-5 lg:grid-cols-[2fr_3fr]">
        <DepreciationBox value={value} />
        <HistoryTable
          value={value}
          onDelete={onDeleteValuation}
          onEdit={onEditValuation}
          onEditPurchase={onEditVehicle}
          onAdd={onUpdateValue}
        />
      </div>

      <OwnershipBox value={value} />
    </div>
  )
}

/* ------------------------------------------------------------------ piezas */

/** Cuantos avisos se ven de entrada. Seis a la vez tapaban la respuesta de arriba. */
const ALERTS_SHOWN = 3

/** Los avisos, del mas grave al menos; los primeros a la vista y el resto a un clic. */
function Alerts({ alerts }: Readonly<{ alerts: ValueAlertView[] }>) {
  const [all, setAll] = useState(false)
  if (alerts.length === 0) return null
  const shown = all ? alerts : alerts.slice(0, ALERTS_SHOWN)
  const hidden = alerts.length - ALERTS_SHOWN

  return (
    <section className="space-y-2" aria-label="Avisos">
      {shown.map((a, i) => {
        const st = ALERT[a.level]
        return (
          <div key={i} className={`flex gap-3 rounded-xl border p-4 ${st.box}`}>
            <st.Icon className={`h-5 w-5 shrink-0 ${st.icon}`} />
            <div>
              <p className={`text-sm font-semibold ${st.title}`}>{a.title}</p>
              <p className={`mt-0.5 text-sm ${st.body}`}>{a.detail}</p>
            </div>
          </div>
        )
      })}
      {hidden > 0 && (
        <button
          type="button"
          onClick={() => setAll((v) => !v)}
          aria-expanded={all}
          className="inline-flex items-center gap-1 text-sm font-medium text-[#0077C5] hover:underline"
        >
          <ChevronDown className={`h-4 w-4 transition ${all ? 'rotate-180' : ''}`} />
          {all ? 'Ver menos' : `Ver ${hidden} ${hidden === 1 ? 'aviso más' : 'avisos más'}`}
        </button>
      )}
    </section>
  )
}

function Big({
  label,
  value,
  note,
  tone,
  hero,
  wide,
}: Readonly<{
  label: string
  value: string
  note?: string
  tone?: string
  /** La respuesta: en el movil va primero y a lo ancho. */
  hero?: boolean
  /** A lo ancho en el movil, para no dejar un hueco al lado. */
  wide?: boolean
}>) {
  return (
    <div
      className={`min-w-0 rounded-xl bg-white p-3 ring-1 ring-gray-100 sm:p-4 ${
        hero ? 'order-first col-span-2 lg:order-none lg:col-span-1' : wide ? 'col-span-2 lg:col-span-1' : ''
      }`}
    >
      <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">{label}</p>
      <p
        className={`mt-1 font-bold sm:text-3xl ${hero ? 'text-3xl' : 'text-xl'} ${tone ?? 'text-[#0D2942]'}`}
      >
        {value}
      </p>
      {note && <p className="mt-0.5 text-xs text-gray-500">{note}</p>}
    </div>
  )
}

function Tile({
  icon,
  label,
  value,
  note,
  tone,
  href,
}: Readonly<{
  icon: React.ReactNode
  label: string
  value: string
  note?: string
  tone?: string
  href?: string
}>) {
  const body = (
    <>
      <p className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-gray-500">
        {icon}
        {label}
      </p>
      <p className={`mt-1 text-2xl font-bold ${tone ?? 'text-[#0D2942]'}`}>{value}</p>
      {note && <p className="mt-0.5 text-xs text-gray-500">{note}</p>}
    </>
  )
  const cls = 'block rounded-xl border border-gray-200 bg-white p-4'
  return href ? (
    <Link href={href} className={`${cls} transition hover:border-gray-300 hover:shadow-sm`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  )
}

function OilTile({ next }: Readonly<{ next: VehicleValue['nextOilChange'] }>) {
  const icon = <Droplet className="h-4 w-4 text-[#0077C5]" />
  if (!next) {
    return <Tile icon={icon} label="Próximo cambio de aceite" value="—" note="sin datos del taller" href="/company/accounting/mileage-control" />
  }
  const overdue = next.milesRemaining < 0
  return (
    <Tile
      icon={icon}
      label="Próximo cambio de aceite"
      value={overdue ? `Vencido por ${miles(-next.milesRemaining)}` : `En ${miles(next.milesRemaining)}`}
      note={`con el odómetro en ${miles(next.nextDueOdometer)} · ver control de millas`}
      tone={overdue ? 'text-red-600' : next.level === 'ok' ? 'text-[#0D2942]' : 'text-amber-700'}
      href="/company/accounting/mileage-control"
    />
  )
}

/** Comprado, vale, perdido: la cuenta de la depreciacion en una columna. */
function DepreciationBox({ value }: Readonly<{ value: VehicleValueData }>) {
  const s = value.summary
  const kept = Math.max(0, Math.min(100, 100 - s.pctLost))
  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <div className="flex items-center gap-2">
        <TrendingDown className="h-5 w-5 text-red-500" />
        <h3 className="font-semibold text-[#0D2942]">Depreciación total</h3>
      </div>
      <dl className="mt-4 space-y-2 text-sm">
        <div className="flex justify-between gap-3">
          <dt className="text-gray-600">Comprado</dt>
          <dd className="font-semibold text-[#0D2942]">{usd(s.purchasePrice)}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-gray-600">Valor actual{s.basis === 'estimate' ? ' (estimado)' : ''}</dt>
          <dd className="font-semibold text-[#0D2942]">{usd(s.currentValue)}</dd>
        </div>
        <div className="flex justify-between gap-3 border-t border-gray-100 pt-2">
          <dt className="font-medium text-gray-700">Pérdida</dt>
          <dd className="font-bold text-red-600">−{usd(s.lost)}</dd>
        </div>
      </dl>

      <div className="mt-5">
        <div className="mb-1.5 flex justify-between text-sm">
          <span className="text-gray-600">Porcentaje depreciado</span>
          <span className="font-bold text-[#0D2942]">{pct(s.pctLost)}</span>
        </div>
        <div
          className="flex h-2.5 overflow-hidden rounded-full bg-gray-100"
          role="img"
          aria-label={`Conserva el ${pct(kept)} del precio de compra`}
        >
          <div className="h-full rounded-full bg-[#0077C5]" style={{ width: `${kept}%` }} />
        </div>
        <p className="mt-1.5 text-xs text-gray-500">
          Conserva el {pct(kept)} de lo que costó. Este año:{' '}
          {s.lostThisYear > 0 ? `−${usd(s.lostThisYear)} (${pct(s.pctThisYear)})` : 'sin pérdida'}.
        </p>
      </div>
    </section>
  )
}

/** La compra y cada tasacion, con lo que cambio desde la anterior. */
function HistoryTable({
  value,
  onDelete,
  onEdit,
  onEditPurchase,
  onAdd,
}: Readonly<{
  value: VehicleValueData
  onDelete?: (id: string) => void
  onEdit?: (id: string) => void
  /** La fila de la compra se corrige en los datos del vehiculo. */
  onEditPurchase?: () => void
  onAdd?: () => void
}>) {
  const s = value.summary
  type Row = { key: string; id?: string; date: string; value: number; source: string; mileage: number; estimated?: boolean }
  const rows: Row[] = [
    { key: 'purchase', date: s.purchaseDate, value: s.purchasePrice, source: 'Compra', mileage: s.purchaseMileage },
    ...value.history.map((h) => ({ key: h.id, id: h.id, date: h.date, value: h.value, source: h.source, mileage: h.mileage })),
  ]
  if (s.basis === 'estimate') {
    const today = value.series.find((p) => p.kind === 'today')
    rows.push({
      key: 'today',
      date: today?.date ?? new Date().toISOString(),
      value: s.currentValue,
      source: 'Hoy (estimado)',
      mileage: NaN,
      estimated: true,
    })
  }

  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <div className="flex items-center gap-2">
        <History className="h-5 w-5 text-[#0077C5]" />
        <h3 className="font-semibold text-[#0D2942]">Historial de valoración</h3>
        {onAdd && (
          <button
            type="button"
            onClick={onAdd}
            className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-[#0077C5] hover:underline"
          >
            <Plus className="h-3.5 w-3.5" />
            Añadir
          </button>
        )}
      </div>

      <div className="mt-3 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-100 text-left text-xs uppercase tracking-wide text-gray-500">
              <th className="py-2 pr-3 font-medium">Fecha</th>
              <th className="py-2 pr-3 text-right font-medium">Valor</th>
              <th className="hidden py-2 pr-3 text-right font-medium sm:table-cell">Cambio</th>
              <th className="py-2 pr-3 font-medium">Fuente</th>
              <th className="w-16" />
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const prev = rows[i - 1]
              const change = prev ? r.value - prev.value : null
              return (
                <tr key={r.key} className="border-b border-gray-50 last:border-0">
                  <td className="py-2.5 pr-3 tabular-nums text-gray-700">{monthYear(r.date)}</td>
                  <td className={`py-2.5 pr-3 text-right font-semibold tabular-nums ${r.estimated ? 'text-gray-500' : 'text-[#0D2942]'}`}>
                    {r.estimated ? '~' : ''}
                    {usd(r.value)}
                  </td>
                  <td className="hidden py-2.5 pr-3 text-right tabular-nums sm:table-cell">
                    {change == null ? (
                      <span className="text-gray-400">—</span>
                    ) : (
                      <span className={change < 0 ? 'text-red-600' : 'text-green-700'}>
                        {change < 0 ? '−' : '+'}
                        {usd(change)}
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 pr-3 text-gray-600">
                    {r.source}
                    {Number.isFinite(r.mileage) && (
                      <span className="block text-xs text-gray-400">{miles(r.mileage)}</span>
                    )}
                  </td>
                  <td className="whitespace-nowrap py-2.5 text-right">
                    {(r.id ? onEdit : r.key === 'purchase' && onEditPurchase) && (
                      <button
                        type="button"
                        onClick={() => (r.id ? onEdit?.(r.id) : onEditPurchase?.())}
                        aria-label={
                          r.id
                            ? `Corregir la valoración de ${monthYear(r.date)}`
                            : 'Corregir el precio y la fecha de compra'
                        }
                        className="rounded p-1 text-gray-400 transition hover:bg-blue-50 hover:text-[#0077C5]"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                    )}
                    {r.id && onDelete && (
                      <button
                        type="button"
                        onClick={() => onDelete(r.id as string)}
                        aria-label={`Borrar la valoración de ${monthYear(r.date)}`}
                        className="rounded p-1 text-gray-400 transition hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {value.history.length === 0 && (
        <p className="mt-3 text-xs text-gray-500">
          Aún no hay ninguna tasación. Con una cada pocos meses verás la curva real, no la estimada.
        </p>
      )}
    </section>
  )
}

/** Lo que cuesta de verdad tenerlo: lo perdido de valor mas lo pagado por usarlo. */
function OwnershipBox({ value }: Readonly<{ value: VehicleValueData }>) {
  const { costs } = value
  const max = Math.max(...costs.lines.map((l) => l.amount), 1)

  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <PiggyBank className="h-5 w-5 self-center text-[#0077C5]" />
        <h3 className="font-semibold text-[#0D2942]">Costo real de propiedad</h3>
        <span className="text-sm text-gray-500">desde la compra</span>
      </div>

      <ul className="mt-4 space-y-3">
        {costs.lines.map((l) => (
          <li key={l.key}>
            <div className="flex justify-between gap-3 text-sm">
              <span className="text-gray-700">{l.label}</span>
              <span className="font-semibold tabular-nums text-[#0D2942]">{usd(l.amount)}</span>
            </div>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-gray-100">
              <div className="h-full rounded-full bg-[#0D2942]/80" style={{ width: `${(l.amount / max) * 100}%` }} />
            </div>
          </li>
        ))}
      </ul>

      <div className="mt-4 flex flex-wrap items-baseline justify-between gap-3 border-t border-gray-100 pt-4">
        <span className="font-semibold text-[#0D2942]">Total</span>
        <span className="text-2xl font-bold text-[#0D2942]">{usd(costs.total)}</span>
      </div>
      <p className="mt-1 text-right text-xs text-gray-500">
        {usd(costs.perMonth)} al mes
        {costs.perMile > 0 ? ` · ${usd2(costs.perMile)} por milla` : ''}
      </p>

      <div className="mt-4 rounded-xl bg-gray-50 p-3 text-xs text-gray-600">
        {costs.expensesAttributed ? (
          <>
            {costs.counted.length > 0 ? (
              <p>
                Sale de tus gastos en:{' '}
                {costs.counted.map((c, i) => (
                  <span key={c.name}>
                    {i > 0 ? ', ' : ''}
                    <strong>{c.name}</strong>
                  </span>
                ))}
                .
              </p>
            ) : (
              <p>No hay gastos de seguro, combustible ni mantenimiento en las categorías de la empresa.</p>
            )}
            {costs.excludedFinancing.length > 0 && (
              <p className="mt-1">
                No se suman las cuotas de «{costs.excludedFinancing.join('», «')}»: del préstamo solo es
                costo el interés, y la depreciación ya recoge el precio del vehículo.
              </p>
            )}
            {costs.maintenanceSource === 'expenses' && (
              <p className="mt-1">
                El mantenimiento sale de los gastos, que ya incluyen las reparaciones y el motor: no se
                suma otra vez desde el control de millas.
              </p>
            )}
          </>
        ) : (
          <p>
            La empresa tiene varios vehículos y los gastos no dicen de cuál son, así que el seguro y el
            combustible no se reparten. El mantenimiento sale del historial de cada vehículo.
          </p>
        )}
      </div>
    </section>
  )
}
