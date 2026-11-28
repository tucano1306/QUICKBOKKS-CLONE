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
export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
    }

    const body = await request.json()
    const { assetId, date, value, mileage, source, notes } = body

    if (!assetId || value == null || mileage == null || !source) {
      return NextResponse.json(
        { error: 'Se requieren assetId, value, mileage y source' },
        { status: 400 }
      )
    }
    const amount = Number(value)
    const reading = Math.round(Number(mileage))
    if (!Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json({ error: 'El valor tiene que ser mayor que cero' }, { status: 400 })
    }
    if (!Number.isFinite(reading) || reading < 0) {
      return NextResponse.json({ error: 'El millaje no es válido' }, { status: 400 })
    }

    const when = date ? new Date(date) : new Date()
    if (Number.isNaN(when.getTime())) {
      return NextResponse.json({ error: 'La fecha no es válida' }, { status: 400 })
    }
    if (when.getTime() > Date.now() + 36 * 60 * 60 * 1000) {
      return NextResponse.json({ error: 'La fecha está en el futuro' }, { status: 400 })
    }

    const access = await resolveAssetAccess(session.user.id, assetId)
    if (access.status !== 200) {
      return NextResponse.json(
        { error: access.status === 404 ? 'Activo no encontrado' : 'No tienes acceso a este activo' },
        { status: access.status }
      )
    }

    // El millaje de la tasacion entra en la curva del odometro: un digito de
    // mas desplazaria todo el calculo. Mismas reglas que un servicio.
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
    if (!check.ok) {
      return NextResponse.json({ error: check.reason }, { status: 400 })
    }

    const valuation = await prisma.assetValuation.create({
      data: {
        assetId,
        companyId: access.companyId,
        date: when,
        value: amount,
        mileage: reading,
        source: String(source).trim(),
        notes: notes || null,
      },
    })

    return NextResponse.json(valuation, { status: 201 })
  } catch (error) {
    console.error('Error guardando tasacion:', error)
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
