import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { getVehicleEconomics } from '@/lib/vehicle-economics-service'
import { getVehicleValue } from '@/lib/vehicle-value-service'
import {
  resolveAssetAccess,
  userCanAccessCompany,
  vehiclesInOtherCompanies,
} from '@/lib/company-access'

export const dynamic = 'force-dynamic'

/**
 * Economia completa de un vehiculo: libros, mercado, prestamo, coste y avisos.
 *
 * Sin `assetId` devuelve todos los activos de la empresa ya calculados, que es
 * lo que pinta la pantalla de listado.
 *
 * Cuando la empresa activa no tiene vehiculos se devuelve ademas `otherCompanies`:
 * las OTRAS empresas del usuario que si tienen alguno. Sin ese dato la pantalla
 * queda en un callejon sin salida que invita a dar de alta un vehiculo que ya
 * existe en otra empresa, y acabas con el mismo activo duplicado.
 */
/**
 * La economia contable mas el valor de mercado y el coste de tenerlo. Los
 * intereses pagados salen del prestamo, asi que el valor se calcula despues.
 */
async function withValue(assetId: string) {
  const economics = await getVehicleEconomics(assetId)
  if (!economics) return null
  const value = await getVehicleValue(assetId, { interestPaid: economics.loan?.interestPaid ?? null })
  return { ...economics, value }
}

export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
    }
    const userId = session.user.id

    const { searchParams } = new URL(request.url)
    const assetId = searchParams.get('assetId')
    const companyId = searchParams.get('companyId')

    if (assetId) {
      const access = await resolveAssetAccess(userId, assetId)
      if (access.status !== 200) {
        return NextResponse.json(
          { error: access.status === 404 ? 'Activo no encontrado' : 'No tienes acceso a este activo' },
          { status: access.status }
        )
      }
      const vehicle = await withValue(assetId)
      if (!vehicle) {
        return NextResponse.json({ error: 'Activo no encontrado' }, { status: 404 })
      }
      return NextResponse.json({ vehicles: [vehicle] })
    }

    if (!companyId) {
      return NextResponse.json({ error: 'Se requiere assetId o companyId' }, { status: 400 })
    }
    if (!(await userCanAccessCompany(userId, companyId))) {
      return NextResponse.json({ error: 'No tienes acceso a esta empresa' }, { status: 403 })
    }

    const assets = await prisma.asset.findMany({
      where: { companyId, category: 'VEHICLE', status: { not: 'DISPOSED' } },
      select: { id: true },
      orderBy: { purchaseDate: 'desc' },
    })

    const vehicles = (await Promise.all(assets.map((a) => withValue(a.id)))).filter(
      (v): v is NonNullable<typeof v> => v !== null
    )

    if (vehicles.length > 0) {
      return NextResponse.json({ vehicles })
    }

    return NextResponse.json({ vehicles, otherCompanies: await vehiclesInOtherCompanies(userId, companyId) })
  } catch (error) {
    console.error('Error calculando economia del vehiculo:', error)
    return NextResponse.json(
      {
        error: 'Error al calcular la economía del vehículo',
        details: error instanceof Error ? error.message : 'Error desconocido',
      },
      { status: 500 }
    )
  }
}
