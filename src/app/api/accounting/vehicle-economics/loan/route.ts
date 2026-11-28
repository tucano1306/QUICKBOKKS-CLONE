import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { resolveAssetAccess } from '@/lib/company-access'
import { bankDateOf, bankRemainingFor } from '@/lib/vehicle-economics'

export const dynamic = 'force-dynamic'

/**
 * Financiacion del activo.
 *
 * Un activo tiene como mucho un prestamo, asi que va por upsert: la pantalla
 * usa el mismo formulario para crearlo y para actualizarlo tras cada estado de
 * cuenta.
 *
 * `interestPaidLast12` es el interes real que reporta el banco. Comparado con
 * el cuadro teorico delata los pagos tardios: estos contratos llevan interes
 * simple diario, asi que cada dia de retraso corre.
 *
 * Al actualizar solo se tocan los campos que llegan: el formulario no tiene
 * todos (la primera cuota, el estado de cuenta, las notas), y guardarlo no
 * puede borrar lo que no muestra.
 *
 * Los pagos pueden llegar como `paymentsMade`, que es lo que sabe el dueño
 * ("llevo 41"). Se guardan como restantes a la fecha del dato del banco, que
 * es como los lee el calculo.
 */
export async function PUT(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
    }

    const body = await request.json()
    const {
      assetId, lender, amountFinanced, downPayment, apr, termMonths,
      firstPaymentDate, maturityDate, currentBalance, paymentsRemaining,
      interestPaidLast12, statementDate, notes,
      contractPayment, payoffAmount, payoffDate, paymentsMade,
    } = body

    if (!assetId || amountFinanced == null || apr == null || !termMonths) {
      return NextResponse.json(
        { error: 'Se requieren assetId, amountFinanced, apr y termMonths' },
        { status: 400 }
      )
    }
    if (Number(termMonths) <= 0) {
      return NextResponse.json({ error: 'El plazo debe ser mayor que cero' }, { status: 400 })
    }
    // Un APR llega a veces como 8.9 en vez de 0.089; se normaliza para que la
    // cuota no salga disparatada por un malentendido de unidades.
    const normalizedApr = Number(apr) > 1 ? Number(apr) / 100 : Number(apr)

    const access = await resolveAssetAccess(session.user.id, assetId)
    if (access.status !== 200) {
      return NextResponse.json(
        { error: access.status === 404 ? 'Activo no encontrado' : 'No tienes acceso a este activo' },
        { status: access.status }
      )
    }

    const term = Number(termMonths)
    if (paymentsMade != null) {
      const made = Number(paymentsMade)
      if (!Number.isInteger(made) || made < 0 || made > term) {
        return NextResponse.json(
          { error: `Los pagos hechos tienen que estar entre 0 y ${term}` },
          { status: 400 }
        )
      }
    }

    const num = (v: unknown) => (v != null && v !== '' ? Number(v) : null)
    const day = (v: unknown) => (v ? new Date(String(v)) : null)
    const all = {
      lender: lender || null,
      amountFinanced: Number(amountFinanced),
      downPayment: Number(downPayment) || 0,
      apr: normalizedApr,
      termMonths: term,
      firstPaymentDate: day(firstPaymentDate),
      maturityDate: day(maturityDate),
      contractPayment: num(contractPayment),
      currentBalance: num(currentBalance),
      payoffAmount: num(payoffAmount),
      payoffDate: day(payoffDate),
      paymentsRemaining: num(paymentsRemaining),
      interestPaidLast12: num(interestPaidLast12),
      statementDate: day(statementDate),
      notes: notes || null,
    }
    // Solo lo que vino en la peticion. Lo obligatorio siempre viene.
    const sent = Object.fromEntries(
      Object.entries(all).filter(([k]) => k in body || ['amountFinanced', 'apr', 'termMonths'].includes(k))
    ) as Partial<typeof all>

    const existing = await prisma.assetLoan.findUnique({ where: { assetId } })
    const merged = { ...(existing ?? {}), ...sent }

    if (paymentsMade != null) {
      // Restantes a la fecha del dato del banco: el calculo adelanta desde ahi.
      // Si esa fecha es hoy, o no hay ninguna, son simplemente plazo - hechos.
      const bankDate = bankDateOf({
        payoffDate: merged.payoffDate ?? null,
        statementDate: merged.statementDate ?? null,
        updatedAt: null,
      })
      sent.paymentsRemaining = bankRemainingFor(
        Number(paymentsMade),
        {
          termMonths: term,
          firstPaymentDate: merged.firstPaymentDate ?? null,
          maturityDate: merged.maturityDate ?? null,
          bankDate,
        },
        new Date()
      )
    }

    const loan = await prisma.assetLoan.upsert({
      where: { assetId },
      create: { assetId, companyId: access.companyId, ...all, ...sent },
      update: { companyId: access.companyId, ...sent },
    })

    return NextResponse.json(loan)
  } catch (error) {
    console.error('Error guardando financiacion:', error)
    return NextResponse.json({ error: 'Error al guardar la financiación' }, { status: 500 })
  }
}
