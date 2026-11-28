import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { userCanAccessCompany } from '@/lib/company-access';
import { getServerSession } from 'next-auth';
import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const status = searchParams.get('status');
    const category = searchParams.get('category');
    const companyId = searchParams.get('companyId');

    // Sin companyId esto devolvia los activos de TODAS las empresas a cualquiera
    // con sesion. Ahora es obligatorio y hay que pertenecer a la empresa.
    if (!companyId) {
      return NextResponse.json({ error: 'Se requiere companyId' }, { status: 400 });
    }
    if (!(await userCanAccessCompany(session.user.id, companyId))) {
      return NextResponse.json({ error: 'No tienes acceso a esta empresa' }, { status: 403 });
    }

    const where: any = {};
    if (status) where.status = status;
    if (category) where.category = category;
    // Un activo sin empresa es compartido por diseno: el esquema declara el
    // campo opcional y esas filas se consideran visibles para todos.
    where.OR = [{ companyId }, { companyId: null }];

    const assets = await prisma.asset.findMany({
      where,
      include: {
        costCenter: true,
        depreciations: {
          orderBy: { period: 'desc' },
          take: 12,
        },
      },
      orderBy: { purchaseDate: 'desc' },
    });

    return NextResponse.json(assets);
  } catch (error) {
    console.error('Error fetching assets:', error);
    return NextResponse.json({ error: 'Error al obtener activos' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    }

    const body = await request.json();
    const {
      name,
      description,
      category,
      purchaseDate,
      purchasePrice,
      salvageValue,
      usefulLife,
      depreciationMethod,
      accountId,
      locationId,
      costCenterId,
      // Campos de millas para vehículos
      currentMileage,
      purchaseMileage,
      estimatedLifetimeMiles,
      yearModel,
      vin,
      companyId,
    } = body;

    // Sin esto el activo nacia sin empresa, y un activo sin empresa lo ve todo
    // el mundo. Se exige y se comprueba la pertenencia.
    if (!companyId) {
      return NextResponse.json({ error: 'Se requiere companyId' }, { status: 400 });
    }
    if (!(await userCanAccessCompany(session.user.id, companyId))) {
      return NextResponse.json({ error: 'No tienes acceso a esta empresa' }, { status: 403 });
    }

    // Lo minimo para que el vehiculo tenga sentido. Antes entraba cualquier
    // cosa: un precio vacio llegaba como NaN y Prisma lo rechazaba con un 500.
    const nombre = typeof name === 'string' ? name.trim() : '';
    if (!nombre) {
      return NextResponse.json({ error: 'Ponle un nombre al vehículo' }, { status: 400 });
    }
    const price = Number(purchasePrice);
    if (!Number.isFinite(price) || price <= 0) {
      return NextResponse.json({ error: 'El precio de compra tiene que ser mayor que cero' }, { status: 400 });
    }
    const bought = new Date(purchaseDate);
    if (!purchaseDate || Number.isNaN(bought.getTime())) {
      return NextResponse.json({ error: 'La fecha de compra no es válida' }, { status: 400 });
    }
    if (bought.getTime() > Date.now() + 36 * 60 * 60 * 1000) {
      return NextResponse.json({ error: 'La fecha de compra está en el futuro' }, { status: 400 });
    }
    const intOrNull = (v: unknown) =>
      v != null && v !== '' && Number.isFinite(Number(v)) ? Math.round(Number(v)) : null;
    const startMiles = intOrNull(purchaseMileage);
    const nowMiles = intOrNull(currentMileage) ?? startMiles;
    if (startMiles != null && nowMiles != null && nowMiles < startMiles) {
      return NextResponse.json(
        { error: 'El odómetro de hoy no puede ser menor que el de la compra' },
        { status: 400 }
      );
    }
    const year = intOrNull(yearModel);
    if (year != null && (year < 1900 || year > new Date().getFullYear() + 1)) {
      return NextResponse.json({ error: `${year} no es un año de modelo válido` }, { status: 400 });
    }
    const salvage = Number(salvageValue) || 0;
    if (salvage < 0 || salvage >= price) {
      return NextResponse.json(
        { error: 'El valor residual tiene que estar entre 0 y el precio de compra' },
        { status: 400 }
      );
    }

    // Numero de activo: el mayor que haya mas uno. Ordenar el texto ponia
    // "ASSET-9" por delante de "ASSET-10" y repetia numeros.
    const numbers = await prisma.asset.findMany({
      where: { assetNumber: { startsWith: 'ASSET-' } },
      select: { assetNumber: true },
    });
    const nextNumber =
      numbers.reduce((max, a) => Math.max(max, Number.parseInt(a.assetNumber.slice(6), 10) || 0), 0) + 1;
    const assetNumber = `ASSET-${nextNumber}`;

    const asset = await prisma.asset.create({
      data: {
        assetNumber,
        name: nombre,
        description: description || null,
        category: category || 'VEHICLE',
        purchaseDate: bought,
        purchasePrice: price,
        salvageValue: salvage,
        usefulLife: intOrNull(usefulLife) ?? 5,
        depreciationMethod: depreciationMethod || undefined,
        accountId,
        locationId,
        costCenterId,
        companyId,
        bookValue: price,
        // Campos de millas
        currentMileage: nowMiles,
        purchaseMileage: startMiles,
        estimatedLifetimeMiles: intOrNull(estimatedLifetimeMiles),
        lastMileageUpdate: nowMiles != null ? new Date() : null,
        yearModel: year,
        vin: typeof vin === 'string' && vin.trim() ? vin.trim().toUpperCase() : null,
      },
      include: {
        costCenter: true,
      },
    });

    return NextResponse.json(asset, { status: 201 });
  } catch (error) {
    console.error('Error creating asset:', error);
    return NextResponse.json({ error: 'Error al crear activo' }, { status: 500 });
  }
}
