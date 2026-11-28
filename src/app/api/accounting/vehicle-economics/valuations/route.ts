import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { resolveAssetAccess } from '@/lib/company-access'
import { checkOdometerReading } from '@/lib/vehicle-maintenance'

export const dynamic = 'force-dynamic'

/**
 * Tasaciones de mercado.
 *
 * Es el dato que ninguna formula puede producir: lo que un dealer o CarMax
 * pagaria de verdad. Lo entra el usuario a partir de una oferta real, y se
 * guarda con el millaje del momento para poder extrapolar cuando envejece.
 */
type Checked =
  | { ok: false; response: NextResponse }
  | { ok: true; data: { date: Date; value: number; mileage: number; source: string; notes: string | null } }

/**
 * Las reglas de una tasacion, iguales al crearla y al corregirla.
 *
 * El millaje de la tasacion entra en la curva del odometro: un digito de mas
 * desplazaria todo el calculo. Por eso pasa las mismas reglas que un servicio.
 */
async function checkValuation(assetId: string, body: Record<string, unknown>): Promise<Checked> {
  const fail = (error: string): Checked => ({
    ok: false,
    response: NextResponse.json({ error }, { status: 400 }),
  })
  const { date, value, mileage, source, notes } = body

  if (value == null || mileage == null || !source) {
    return fail('Se requieren value, mileage y source')
  }
  const amount = Number(value)
  const reading = Math.round(Number(mileage))
  if (!Number.isFinite(amount) || amount <= 0) return fail('El valor tiene que ser mayor que cero')
  if (!Number.isFinite(reading) || reading < 0) return fail('El millaje no es válido')

  const when = date ? new Date(String(date)) : new Date()
  if (Number.isNaN(when.getTime())) return fail('La fecha no es válida')
  if (when.getTime() > Date.now() + 36 * 60 * 60 * 1000) return fail('La fecha está en el futuro')

  const [asset, anterior, siguiente] = await Promise.all([
    prisma.asset.findUnique({
      where: { id: assetId },
      select: { currentMileage: true, lastMileageUpdate: true },
    }),
    prisma.vehicleServiceRecord.findFirst({
      where: { assetId, date: { lte: when } },
      orderBy: { odometer: 'desc' },
      select: { odometer: true },
    }),
    prisma.vehicleServiceRecord.findFirst({
      where: { assetId, date: { gt: when } },
      orderBy: { odometer: 'asc' },
      select: { odometer: true, date: true },
    }),
  ])
  const check = checkOdometerReading({
    reading,
    lastKnown: asset?.currentMileage ?? null,
    lastKnownDate: asset?.lastMileageUpdate ?? null,
    readingDate: when,
    highestServiceOdometer: anterior?.odometer ?? null,
    nextService: siguiente,
  })
  if (!check.ok) return fail(check.reason ?? 'El millaje no es válido')

  return {
    ok: true,
    data: {
      date: when,
      value: amount,
      mileage: reading,
      source: String(source).trim(),
      notes: typeof notes === 'string' && notes.trim() ? notes : null,
    },
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
    }

    const body = await request.json()
    const { assetId } = body
    if (!assetId) {
      return NextResponse.json({ error: 'Se requiere assetId' }, { status: 400 })
    }

    const access = await resolveAssetAccess(session.user.id, assetId)
    if (access.status !== 200) {
      return NextResponse.json(
        { error: access.status === 404 ? 'Activo no encontrado' : 'No tienes acceso a este activo' },
        { status: access.status }
      )
    }

    const checked = await checkValuation(assetId, body)
    if ('response' in checked) return checked.response

    const valuation = await prisma.assetValuation.create({
      data: { assetId, companyId: access.companyId, ...checked.data },
    })

    return NextResponse.json(valuation, { status: 201 })
  } catch (error) {
    console.error('Error guardando tasacion:', error)
    return NextResponse.json({ error: 'Error al guardar la tasación' }, { status: 500 })
  }
}

/** Corregir una tasacion: mismas reglas que al crearla. */
export async function PUT(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
    }

    const body = await request.json()
    if (!body.id) {
      return NextResponse.json({ error: 'Se requiere el id de la tasación' }, { status: 400 })
    }

    // El id viene del cliente: de quien es la fila lo dice la base, no el cuerpo.
    const row = await prisma.assetValuation.findUnique({
      where: { id: body.id },
      select: { assetId: true },
    })
    if (!row) {
      return NextResponse.json({ error: 'No encontrado' }, { status: 404 })
    }
    const access = await resolveAssetAccess(session.user.id, row.assetId)
    if (access.status !== 200) {
      return NextResponse.json(
        { error: access.status === 404 ? 'No encontrado' : 'No tienes acceso a este activo' },
        { status: access.status }
      )
    }

    const checked = await checkValuation(row.assetId, body)
    if ('response' in checked) return checked.response

    const valuation = await prisma.assetValuation.update({
      where: { id: body.id },
      data: checked.data,
    })
    return NextResponse.json(valuation)
  } catch (error) {
    console.error('Error corrigiendo tasacion:', error)
    return NextResponse.json({ error: 'Error al guardar la tasación' }, { status: 500 })
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
    }

    const id = new URL(request.url).searchParams.get('id')
    if (!id) {
      return NextResponse.json({ error: 'Se requiere el id de la tasación' }, { status: 400 })
    }

    // Comprobar de quien es la fila antes de borrarla: el id viene de la URL.
    const row = await prisma.assetValuation.findUnique({ where: { id }, select: { assetId: true } })
    if (!row) {
      return NextResponse.json({ error: 'No encontrado' }, { status: 404 })
    }
    const access = await resolveAssetAccess(session.user.id, row.assetId)
    if (access.status !== 200) {
      return NextResponse.json(
        { error: access.status === 404 ? 'No encontrado' : 'No tienes acceso a este activo' },
        { status: access.status }
      )
    }

    await prisma.assetValuation.delete({ where: { id } })
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Error borrando tasacion:', error)
    return NextResponse.json({ error: 'Error al borrar la tasación' }, { status: 500 })
  }
}
