import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { resolveAssetAccess } from '@/lib/company-access'
import { checkOdometerReading } from '@/lib/vehicle-maintenance'

// GET /api/accounting/assets/[id] - Get a specific asset
export async function GET(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions)
    
    if (!session?.user?.id) {
      return NextResponse.json(
        { error: 'No autorizado' },
        { status: 401 }
      )
    }

    // El id viene de la URL: sin comprobar la empresa, cualquiera con cuenta
    // podria leer, modificar o borrar el activo de otra.
    const access = await resolveAssetAccess(session.user.id, params.id)
    if (access.status !== 200) {
      return NextResponse.json(
        { error: access.status === 404 ? 'Activo no encontrado' : 'No tienes acceso a este activo' },
        { status: access.status }
      )
    }

    const asset = await prisma.asset.findFirst({
      where: {
        id: params.id
      }
    })

    if (!asset) {
      return NextResponse.json(
        { error: 'Activo no encontrado' },
        { status: 404 }
      )
    }

    return NextResponse.json(asset)
  } catch (error) {
    console.error('Error fetching asset:', error)
    return NextResponse.json(
      { error: 'Error al obtener el activo' },
      { status: 500 }
    )
  }
}

// PUT /api/accounting/assets/[id] - Update an asset
export async function PUT(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions)
    
    if (!session?.user?.id) {
      return NextResponse.json(
        { error: 'No autorizado' },
        { status: 401 }
      )
    }

    // El id viene de la URL: sin comprobar la empresa, cualquiera con cuenta
    // podria leer, modificar o borrar el activo de otra.
    const access = await resolveAssetAccess(session.user.id, params.id)
    if (access.status !== 200) {
      return NextResponse.json(
        { error: access.status === 404 ? 'Activo no encontrado' : 'No tienes acceso a este activo' },
        { status: access.status }
      )
    }

    const data = await request.json()

    // Verify asset exists
    const existingAsset = await prisma.asset.findFirst({
      where: {
        id: params.id
      }
    })

    if (!existingAsset) {
      return NextResponse.json(
        { error: 'Activo no encontrado' },
        { status: 404 }
      )
    }

    // Los datos de la compra tambien se pueden corregir: un precio o una fecha
    // mal tecleados al dar de alta el vehiculo movian todo el calculo y no
    // habia forma de arreglarlos desde la pantalla.
    const bad = (error: string) => NextResponse.json({ error }, { status: 400 })
    const intOrNull = (v: unknown) =>
      v != null && v !== '' && Number.isFinite(Number(v)) ? Math.round(Number(v)) : null

    let name = existingAsset.name
    if (data.name !== undefined) {
      name = String(data.name ?? '').trim()
      if (!name) return bad('Ponle un nombre al vehículo')
    }
    let purchasePrice = existingAsset.purchasePrice
    if (data.purchasePrice !== undefined) {
      purchasePrice = Number(data.purchasePrice)
      if (!Number.isFinite(purchasePrice) || purchasePrice <= 0) {
        return bad('El precio de compra tiene que ser mayor que cero')
      }
    }
    let purchaseDate = existingAsset.purchaseDate
    if (data.purchaseDate !== undefined) {
      purchaseDate = new Date(data.purchaseDate)
      if (Number.isNaN(purchaseDate.getTime())) return bad('La fecha de compra no es válida')
      if (purchaseDate.getTime() > Date.now() + 36 * 60 * 60 * 1000) {
        return bad('La fecha de compra está en el futuro')
      }
    }
    let yearModel = existingAsset.yearModel
    if (data.yearModel !== undefined) {
      yearModel = intOrNull(data.yearModel)
      if (yearModel != null && (yearModel < 1900 || yearModel > new Date().getFullYear() + 1)) {
        return bad(`${yearModel} no es un año de modelo válido`)
      }
    }
    const salvageValue =
      data.salvageValue !== undefined ? Number(data.salvageValue) || 0 : existingAsset.salvageValue
    if (salvageValue < 0 || salvageValue >= purchasePrice) {
      return bad('El valor residual tiene que estar entre 0 y el precio de compra')
    }
    const purchaseMileage =
      data.purchaseMileage !== undefined ? intOrNull(data.purchaseMileage) : existingAsset.purchaseMileage
    const lifetime =
      data.estimatedLifetimeMiles !== undefined
        ? intOrNull(data.estimatedLifetimeMiles)
        : existingAsset.estimatedLifetimeMiles
    if (lifetime != null && lifetime <= 0) return bad('La vida útil en millas tiene que ser mayor que cero')

    const mileageChanged =
      data.currentMileage !== undefined && Number(data.currentMileage) !== existingAsset.currentMileage
    const currentMileage = mileageChanged ? Math.round(Number(data.currentMileage)) : existingAsset.currentMileage
    if (purchaseMileage != null && currentMileage != null && purchaseMileage > currentMileage) {
      return bad('El odómetro de la compra no puede ser mayor que el de hoy')
    }

    // El odometro alimenta la depreciacion por millas: una lectura con un
    // digito de mas hundiria el valor en libros sin que saltara ningun error.
    if (mileageChanged) {
      const mayor = await prisma.vehicleServiceRecord.findFirst({
        where: { assetId: params.id },
        orderBy: { odometer: 'desc' },
        select: { odometer: true },
      })
      const check = checkOdometerReading({
        reading: Number(data.currentMileage),
        lastKnown: existingAsset.currentMileage,
        lastKnownDate: existingAsset.lastMileageUpdate,
        readingDate: new Date(),
        highestServiceOdometer: mayor?.odometer ?? null,
      })
      if (!check.ok) {
        return NextResponse.json({ error: check.reason }, { status: 400 })
      }
    }

    const usefulLife = data.usefulLife !== undefined ? data.usefulLife : existingAsset.usefulLife

    // Update the asset
    const updatedAsset = await prisma.asset.update({
      where: { id: params.id },
      data: {
        name,
        description: data.description !== undefined ? data.description : existingAsset.description,
        purchasePrice,
        purchaseDate,
        yearModel,
        vin:
          data.vin !== undefined
            ? String(data.vin ?? '').trim().toUpperCase() || null
            : existingAsset.vin,
        currentMileage,
        purchaseMileage,
        estimatedLifetimeMiles: lifetime,
        // Escribir la misma lectura tambien cuenta: confirma que hoy marca eso.
        lastMileageUpdate:
          data.currentMileage !== undefined ? new Date() : existingAsset.lastMileageUpdate,
        salvageValue,
        usefulLife,
        status: data.status !== undefined ? data.status : existingAsset.status,
        // Recalculate book value based on current depreciation
        bookValue: calculateBookValue(purchasePrice, purchaseDate, usefulLife, salvageValue),
        accumulatedDepreciation: calculateAccumulatedDepreciation(
          purchasePrice,
          purchaseDate,
          usefulLife,
          salvageValue
        ),
      }
    })

    return NextResponse.json(updatedAsset)
  } catch (error) {
    console.error('Error updating asset:', error)
    return NextResponse.json(
      { error: 'Error al actualizar el activo' },
      { status: 500 }
    )
  }
}

// DELETE /api/accounting/assets/[id] - Delete an asset
export async function DELETE(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions)
    
    if (!session?.user?.id) {
      return NextResponse.json(
        { error: 'No autorizado' },
        { status: 401 }
      )
    }

    // El id viene de la URL: sin comprobar la empresa, cualquiera con cuenta
    // podria leer, modificar o borrar el activo de otra.
    const access = await resolveAssetAccess(session.user.id, params.id)
    if (access.status !== 200) {
      return NextResponse.json(
        { error: access.status === 404 ? 'Activo no encontrado' : 'No tienes acceso a este activo' },
        { status: access.status }
      )
    }

    // Verify asset exists
    const existingAsset = await prisma.asset.findFirst({
      where: {
        id: params.id
      }
    })

    if (!existingAsset) {
      return NextResponse.json(
        { error: 'Activo no encontrado' },
        { status: 404 }
      )
    }

    // Delete the asset
    await prisma.asset.delete({
      where: { id: params.id }
    })

    return NextResponse.json({ message: 'Activo eliminado exitosamente' })
  } catch (error) {
    console.error('Error deleting asset:', error)
    return NextResponse.json(
      { error: 'Error al eliminar el activo' },
      { status: 500 }
    )
  }
}

// Helper function to calculate accumulated depreciation
function calculateAccumulatedDepreciation(
  purchasePrice: number,
  purchaseDate: Date,
  usefulLife: number,
  salvageValue: number
): number {
  const purchase = new Date(purchaseDate)
  const now = new Date()
  const monthsOwned = (now.getFullYear() - purchase.getFullYear()) * 12 + 
                      (now.getMonth() - purchase.getMonth())
  
  const depreciableAmount = purchasePrice - salvageValue
  const totalMonths = usefulLife * 12
  const monthsToDepreciate = Math.min(Math.max(0, monthsOwned), totalMonths)
  
  const accumulatedDep = (depreciableAmount / totalMonths) * monthsToDepreciate
  return Math.min(accumulatedDep, depreciableAmount)
}

// Helper function to calculate book value
function calculateBookValue(
  purchasePrice: number,
  purchaseDate: Date,
  usefulLife: number,
  salvageValue: number
): number {
  const accumulatedDep = calculateAccumulatedDepreciation(
    purchasePrice,
    purchaseDate,
    usefulLife,
    salvageValue
  )
  return Math.max(purchasePrice - accumulatedDep, salvageValue)
}
