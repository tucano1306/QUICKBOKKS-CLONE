import type { Field } from '@/components/vehicles/form-modal'
import type { VehicleEconomicsData } from '@/components/vehicles/vehicle-economics-card'

export type LoanView = NonNullable<VehicleEconomicsData['loan']>

/** "2026-09-21T22:16:43Z" -> "2026-09-21", como lo quiere un campo de fecha. */
const dateInput = (iso: string | null | undefined) => (iso ? iso.slice(0, 10) : undefined)

/**
 * El formulario del prestamo, relleno con lo que ya hay.
 *
 * Antes se abria vacio: para corregir un solo dato habia que volver a teclear
 * el contrato entero, y lo que no se tecleaba se borraba al guardar.
 *
 * Los pagos se piden como HECHOS, que es lo que sabe el dueño ("llevo 41"),
 * y llegan ya al dia de hoy. El saldo y la cancelacion son los del banco, con
 * su fecha: el calculo los adelanta solo con cada cuota.
 */
export function loanFields(loan: LoanView | null): Field[] {
  const lender = loan?.lender || 'el banco'
  return [
    { name: 'lender', label: 'Financiera', placeholder: 'GM Financial', defaultValue: loan?.lender ?? undefined },
    { name: 'amountFinanced', label: 'Importe financiado ($)', type: 'number', numberKind: 'amount', required: true,
      defaultValue: loan?.amountFinanced },
    { name: 'downPayment', label: 'Enganche ($)', type: 'number', numberKind: 'amount', defaultValue: loan?.downPayment },
    { name: 'apr', label: 'APR (%)', type: 'number', required: true, placeholder: '8.90',
      defaultValue: loan ? Math.round(loan.apr * 10000) / 100 : undefined },
    { name: 'termMonths', label: 'Plazo (meses)', type: 'number', numberKind: 'integer', required: true,
      defaultValue: loan?.termMonths },
    { name: 'contractPayment', label: 'Cuota real del contrato ($)', type: 'number', numberKind: 'amount',
      defaultValue: loan?.contractPayment ?? undefined,
      hint: 'La que cobra el banco de verdad. Manda sobre la que sale de la fórmula: si no coinciden hay un cargo que no está en el APR.' },
    { name: 'paymentsMade', label: 'Pagos hechos hasta hoy', type: 'number', numberKind: 'integer',
      defaultValue: loan?.paymentsMade,
      hint: loan
        ? `De ${loan.termMonths}. Míralo en tu estado de cuenta o en la app de ${lender}. Cada mes se suma uno solo al vencer la cuota.`
        : 'Míralo en tu estado de cuenta. Cada mes se suma uno solo al vencer la cuota.' },
    { name: 'currentBalance', label: 'Saldo de capital ($)', type: 'number', numberKind: 'amount',
      defaultValue: loan?.bank.balance ?? undefined,
      hint: 'El principal que queda según el estado de cuenta, sin intereses devengados.' },
    { name: 'payoffAmount', label: 'Cancelación ($)', type: 'number', numberKind: 'amount',
      defaultValue: loan?.bank.payoff ?? undefined,
      hint: 'Lo que pide el banco para liberar el título. Siempre es mayor que el saldo: incluye los intereses corridos desde el último pago.' },
    { name: 'payoffDate', label: 'Fecha de ese saldo y esa cancelación', type: 'date',
      defaultValue: dateInput(loan?.payoffDate),
      hint: 'Los dos son del mismo día. Si cambias uno sin tocar la fecha, se guarda la de hoy, y el que no cambies se descarta porque sería de otro día.' },
    { name: 'interestPaidLast12', label: 'Interés pagado últimos 12 meses ($)', type: 'number', numberKind: 'amount',
      defaultValue: loan?.interestPaidLast12 ?? undefined,
      hint: 'Comparado con el cuadro teórico delata los pagos tardíos: tu contrato calcula el interés a diario sobre el saldo (cláusula 1.a)' },
    { name: 'maturityDate', label: 'Fecha de vencimiento', type: 'date', defaultValue: dateInput(loan?.maturityDate) },
  ]
}

/**
 * Lo que se manda al guardar.
 *
 * Un saldo o una cancelacion nuevos son de hoy aunque la fecha se quede como
 * estaba: si no, el calculo los adelantaria con cuotas que ya incluyen. Y el
 * que no se cambio se descarta: es de la fecha vieja, y con la nueva pareceria
 * de hoy.
 */
export function loanPayload(v: Record<string, string | number>, loan: LoanView | null): Record<string, unknown> {
  if (!loan) return v
  const changed = (k: string, before: number | null) => v[k] != null && Number(v[k]) !== before
  const balance = changed('currentBalance', loan.bank.balance)
  const payoff = changed('payoffAmount', loan.bank.payoff)
  if ((!balance && !payoff) || v.payoffDate !== dateInput(loan.payoffDate)) return v
  return {
    ...v,
    payoffDate: new Date().toLocaleDateString('en-CA'),
    ...(balance ? {} : { currentBalance: null }),
    ...(payoff ? {} : { payoffAmount: null }),
  }
}
