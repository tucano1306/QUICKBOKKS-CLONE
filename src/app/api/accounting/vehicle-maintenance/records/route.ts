import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { resolveAssetAccess } from '@/lib/company-access'
import { runOilChangeAlerts } from '@/lib/vehicle-alerts-service'
import { checkOdometerReading, serializeServiceTypes } from '@/lib/vehicle-maintenance'

export const dynamic = 'force-dynamic'

/**
 * Registro de un servicio: cambio de aceite y demas.
 *
 * Lo que se guarda es la LECTURA DEL ODOMETRO, que es lo unico observable. Las
 * millas del motor se derivan despues a partir de la linea base; guardarlas
 * tambien seria duplicar un dato que puede acabar contradiciendose.
 *
 * `types` es la lista de lo que se hizo en la visita (OIL_CHANGE,
 * TIRE_ROTATION...). Sin ella se asume cambio de aceite, que era lo unico que
 * se registraba antes.
 */
export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
    }

    const body = await request.json()
    const { assetId, odometer, date, cost, vendor, oilType, photoUrl, notes, type, types } = body

    if (!assetId || odometer == null) {
      return NextResponse.json(
        { error: 'Se requieren assetId y la lectura del odómetro' },
        { status: 400 }
      )
    }

    const reading = Number(odometer)
    if (!Number.isFinite(reading) || reading < 0) {
      return NextResponse.json({ error: 'La lectura del odómetro no es válida' }, { status: 400 })
    }

    const requested = types ?? type
    const serviceType = requested == null ? 'OIL_CHANGE' : serializeServiceTypes(requested)
    if (!serviceType) {
      return NextResponse.json({ error: 'Elige qué servicio se hizo' }, { status: 400 })
    }

    const readingDate = date ? new Date(date) : new Date()
    if (Number.isNaN(readingDate.getTime())) {
      return NextResponse.json({ error: 'La fecha no es válida' }, { status: 400 })
    }
    if (readingDate.getTime() > Date.now() + 36 * 60 * 60 * 1000) {
      return NextResponse.json(
        { error: 'La fecha está en el futuro: registra el servicio cuando se haga.' },
        { status: 400 }
      )
    }

    const amount = cost != null && cost !== '' ? Number(cost) : null
    if (amount != null && (!Number.isFinite(amount) || amount < 0)) {
      return NextResponse.json({ error: 'El costo no es válido' }, { status: 400 })
    }

    const access = await resolveAssetAccess(session.user.id, assetId)
    if (access.status !== 200) {
      return NextResponse.json(
        {
          error: access.status === 404 ? 'Activo no encontrado' : 'No tienes acceso a este activo',
        },
        { status: access.status }
      )
    }

    // El odometro tambien alimenta la depreciacion: una lectura con un digito
    // de mas hundiria el valor en libros sin que saltara ningun error.
    const asset0 = await prisma.asset.findUnique({
      where: { id: assetId },
      select: { currentMileage: true, lastMileageUpdate: true },
    })
    // Los servicios de antes y de despues de esta fecha acotan la lectura: se
    // puede apuntar tarde un servicio viejo, pero no con mas millas que el
    // siguiente ni con menos que el anterior.
    const [anterior, siguiente] = await Promise.all([
      prisma.vehicleServiceRecord.findFirst({
        where: { assetId, date: { lte: readingDate } },
        orderBy: { odometer: 'desc' },
        select: { odometer: true },
      }),
      prisma.vehicleServiceRecord.findFirst({
        where: { assetId, date: { gt: readingDate } },
        orderBy: { odometer: 'asc' },
        select: { odometer: true, date: true },
      }),
    ])
    const check = checkOdometerReading({
      reading: Math.round(reading),
      lastKnown: asset0?.currentMileage ?? null,
      lastKnownDate: asset0?.lastMileageUpdate ?? null,
      readingDate,
      highestServiceOdometer: anterior?.odometer ?? null,
      nextService: siguiente,
    })
    if (!check.ok) {
      return NextResponse.json({ error: check.reason }, { status: 400 })
    }

    const record = await prisma.vehicleServiceRecord.create({
      data: {
        assetId,
        companyId: access.companyId,
        type: serviceType,
        odometer: Math.round(reading),
        date: readingDate,
        cost: amount,
        vendor: vendor || null,
        oilType: oilType || null,
        photoUrl: photoUrl || null,
        notes: notes || null,
      },
    })

    // Un servicio es una lectura fiable del odometro. Si va por delante de la
    // guardada se adelanta el odometro del vehiculo: de lo contrario el control
    // diria que faltan millas que en realidad ya se hicieron.
    const asset = await prisma.asset.findUnique({
      where: { id: assetId },
      select: { currentMileage: true },
    })
    if (asset && (asset.currentMileage ?? 0) < record.odometer) {
      // La fecha del servicio llega sin hora y queda en medianoche UTC, que en
      // America es el dia anterior: la lectura del 22 se veia "del 21". A
      // mediodia UTC es el mismo dia en cualquier zona de UTC-11 a UTC+11.
      const stamp =
        typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)
          ? new Date(record.date.getTime() + 12 * 60 * 60 * 1000)
          : record.date
      await prisma.asset.update({
        where: { id: assetId },
        data: { currentMileage: record.odometer, lastMileageUpdate: stamp },
      })
    }

    // Un cambio registrado reinicia el contador: se reevaluan los avisos en
    // el acto para que no quede encendido uno que ya no aplica.
    await runOilChangeAlerts().catch((e) =>
      console.error('No se pudieron reevaluar los avisos:', e)
    )

    return NextResponse.json(record, { status: 201 })
  } catch (error) {
    console.error('Error guardando el servicio:', error)
    return NextResponse.json({ error: 'Error al guardar el servicio' }, { status: 500 })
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
      return NextResponse.json({ error: 'Se requiere el id del servicio' }, { status: 400 })
    }

    // Comprobar de quien es la fila antes de borrarla: el id viene de la URL.
    const row = await prisma.vehicleServiceRecord.findUnique({
      where: { id },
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

    await prisma.vehicleServiceRecord.delete({ where: { id } })
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Error borrando el servicio:', error)
    return NextResponse.json({ error: 'Error al borrar el servicio' }, { status: 500 })
  }
}

/** Cambiar cada cuantas millas toca el servicio en este vehiculo. */
export async function PUT(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
    }

    const { assetId, serviceIntervalMiles } = await request.json()
    if (!assetId || serviceIntervalMiles == null) {
      return NextResponse.json(
        { error: 'Se requieren assetId y serviceIntervalMiles' },
        { status: 400 }
      )
    }

    const interval = Number(serviceIntervalMiles)
    if (!Number.isFinite(interval) || interval <= 0) {
      return NextResponse.json({ error: 'El intervalo debe ser mayor que cero' }, { status: 400 })
    }

    const access = await resolveAssetAccess(session.user.id, assetId)
    if (access.status !== 200) {
      return NextResponse.json(
        {
          error: access.status === 404 ? 'Activo no encontrado' : 'No tienes acceso a este activo',
        },
        { status: access.status }
      )
    }

    const asset = await prisma.asset.update({
      where: { id: assetId },
      data: { serviceIntervalMiles: Math.round(interval) },
    })

    return NextResponse.json({ serviceIntervalMiles: asset.serviceIntervalMiles })
  } catch (error) {
    console.error('Error guardando el intervalo:', error)
    return NextResponse.json({ error: 'Error al guardar el intervalo' }, { status: 500 })
  }
}

/**
 * Corregir un servicio ya registrado.
 *
 * Mismas reglas que al crearlo, pero el propio servicio no cuenta como
 * "anterior" ni "siguiente": si no, corregir su lectura chocaria consigo
 * mismo. Si la lectura nueva va por delante del odometro guardado, lo
 * adelanta igual que un servicio nuevo.
 */
export async function PATCH(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
    }

    const body = await request.json()
    const { id, odometer, date, cost, vendor, oilType, photoUrl, notes, types } = body
    if (!id || odometer == null) {
      return NextResponse.json(
        { error: 'Se requieren el id del servicio y la lectura del odómetro' },
        { status: 400 }
      )
    }

    const row = await prisma.vehicleServiceRecord.findUnique({
      where: { id },
      select: { assetId: true, type: true },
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

    const reading = Number(odometer)
    if (!Number.isFinite(reading) || reading < 0) {
      return NextResponse.json({ error: 'La lectura del odómetro no es válida' }, { status: 400 })
    }
    const serviceType = types == null ? row.type : serializeServiceTypes(types)
    if (!serviceType) {
      return NextResponse.json({ error: 'Elige qué servicio se hizo' }, { status: 400 })
    }
    const readingDate = date ? new Date(date) : new Date()
    if (Number.isNaN(readingDate.getTime())) {
      return NextResponse.json({ error: 'La fecha no es válida' }, { status: 400 })
    }
    if (readingDate.getTime() > Date.now() + 36 * 60 * 60 * 1000) {
      return NextResponse.json({ error: 'La fecha está en el futuro' }, { status: 400 })
    }
    const amount = cost != null && cost !== '' ? Number(cost) : null
    if (amount != null && (!Number.isFinite(amount) || amount < 0)) {
      return NextResponse.json({ error: 'El costo no es válido' }, { status: 400 })
    }

    const assetId = row.assetId
    const [asset0, anterior, siguiente] = await Promise.all([
      prisma.asset.findUnique({
        where: { id: assetId },
        select: { currentMileage: true, lastMileageUpdate: true },
      }),
      prisma.vehicleServiceRecord.findFirst({
        where: { assetId, id: { not: id }, date: { lte: readingDate } },
        orderBy: { odometer: 'desc' },
        select: { odometer: true },
      }),
      prisma.vehicleServiceRecord.findFirst({
        where: { assetId, id: { not: id }, date: { gt: readingDate } },
        orderBy: { odometer: 'asc' },
        select: { odometer: true, date: true },
      }),
    ])
    const check = checkOdometerReading({
      reading: Math.round(reading),
      lastKnown: asset0?.currentMileage ?? null,
      lastKnownDate: asset0?.lastMileageUpdate ?? null,
      readingDate,
      highestServiceOdometer: anterior?.odometer ?? null,
      nextService: siguiente,
    })
    if (!check.ok) {
      return NextResponse.json({ error: check.reason }, { status: 400 })
    }

    const record = await prisma.vehicleServiceRecord.update({
      where: { id },
      data: {
        type: serviceType,
        odometer: Math.round(reading),
        date: readingDate,
        cost: amount,
        vendor: vendor || null,
        oilType: oilType || null,
        photoUrl: photoUrl || null,
        notes: notes || null,
      },
    })

    if (asset0 && (asset0.currentMileage ?? 0) < record.odometer) {
      const stamp =
        typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)
          ? new Date(record.date.getTime() + 12 * 60 * 60 * 1000)
          : record.date
      await prisma.asset.update({
        where: { id: assetId },
        data: { currentMileage: record.odometer, lastMileageUpdate: stamp },
      })
    }

    await runOilChangeAlerts().catch((e) =>
      console.error('No se pudieron reevaluar los avisos:', e)
    )

    return NextResponse.json(record)
  } catch (error) {
    console.error('Error corrigiendo el servicio:', error)
    return NextResponse.json({ error: 'Error al guardar el servicio' }, { status: 500 })
  }
}
