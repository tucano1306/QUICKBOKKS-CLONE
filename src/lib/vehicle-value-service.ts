import { prisma } from '@/lib/prisma';
import { getVehicleMaintenance } from '@/lib/vehicle-maintenance-service';
import {
  classifyCostCategory,
  ownershipCost,
  valueAlerts,
  valueSeries,
  valueSummary,
  type CategorySpend,
  type OwnershipCost,
  type ValueAlert,
  type ValueInput,
} from '@/lib/vehicle-value';

/**
 * Lee las filas y arma el "valor del vehiculo": cuanto vale, cuanto se ha
 * perdido y cuanto cuesta tenerlo. La aritmetica vive en `vehicle-value.ts`.
 *
 * Los gastos de la empresa no llevan vehiculo, asi que solo se le atribuyen
 * cuando la empresa tiene UNO: con varios no hay forma honesta de repartir el
 * seguro, y se dice en pantalla en vez de inventarlo.
 */

export interface VehicleValue {
  summary: {
    purchasePrice: number;
    purchaseDate: string;
    purchaseMileage: number;
    currentValue: number;
    basis: 'appraisal' | 'estimate';
    anchor: { date: string; value: number; mileage: number; source: string } | null;
    lost: number;
    pctLost: number;
    monthsOwned: number;
    monthlyLoss: number;
    yearStart: string;
    yearStartValue: number;
    lostThisYear: number;
    pctThisYear: number;
    expectedValue: number;
    vsExpected: number;
    milesPerYear: number;
    projectedValue12: number;
  };
  series: Array<{
    date: string;
    value: number;
    kind: 'purchase' | 'appraisal' | 'history' | 'today' | 'projection';
    source?: string;
  }>;
  history: Array<{
    id: string;
    date: string;
    value: number;
    mileage: number;
    source: string;
    notes: string | null;
  }>;
  alerts: ValueAlert[];
  costs: OwnershipCost;
  nextOilChange: {
    nextDueOdometer: number;
    milesRemaining: number;
    level: 'ok' | 'soon' | 'due' | 'overdue';
  } | null;
}

const iso = (d: Date) => d.toISOString();

export async function getVehicleValue(
  assetId: string,
  opts: { interestPaid: number | null },
  asOf: Date = new Date()
): Promise<VehicleValue | null> {
  const asset = await prisma.asset.findUnique({
    where: { id: assetId },
    select: {
      companyId: true,
      purchasePrice: true,
      purchaseDate: true,
      purchaseMileage: true,
      currentMileage: true,
      lastMileageUpdate: true,
      valuations: { orderBy: { date: 'asc' } },
      serviceRecords: { select: { date: true, odometer: true, cost: true } },
      improvements: { select: { date: true, cost: true } },
    },
  });
  if (!asset) return null;

  const purchaseMileage = asset.purchaseMileage ?? 0;
  const input: ValueInput = {
    purchasePrice: asset.purchasePrice,
    purchaseDate: asset.purchaseDate,
    purchaseMileage,
    currentMileage: asset.currentMileage ?? purchaseMileage,
    currentMileageDate: asset.lastMileageUpdate,
    valuations: asset.valuations.map((v) => ({
      date: v.date,
      value: v.value,
      mileage: v.mileage,
      source: v.source,
    })),
    readings: asset.serviceRecords.map((r) => ({ date: r.date, mileage: r.odometer })),
    asOf,
  };

  const summary = valueSummary(input);
  const yearStart = new Date(Date.UTC(asOf.getUTCFullYear(), 0, 1));
  const inYear = (d: Date) => d.getTime() >= yearStart.getTime() && d.getTime() <= asOf.getTime();

  const [vehicleCount, categories, maintenance] = await Promise.all([
    asset.companyId
      ? prisma.asset.count({
          where: { companyId: asset.companyId, category: 'VEHICLE', status: { not: 'DISPOSED' } },
        })
      : Promise.resolve(0),
    asset.companyId ? categorySpend(asset.companyId, asset.purchaseDate, asOf, yearStart) : [],
    getVehicleMaintenance(assetId, asOf).catch(() => null),
  ]);

  const sum = <T>(rows: T[], amount: (r: T) => number | null, date: (r: T) => Date) => ({
    total: rows.reduce((s, r) => s + (amount(r) ?? 0), 0),
    thisYear: rows.filter((r) => inYear(date(r))).reduce((s, r) => s + (amount(r) ?? 0), 0),
  });

  const costs = ownershipCost({
    depreciation: summary.lost,
    interestPaid: opts.interestPaid,
    categories,
    expensesAttributed: vehicleCount === 1,
    serviceRecordsCost: sum(asset.serviceRecords, (r) => r.cost, (r) => r.date),
    improvementsCost: sum(asset.improvements, (r) => r.cost, (r) => r.date),
    monthsOwned: summary.monthsOwned,
    milesDriven: Math.max(0, input.currentMileage - purchaseMileage),
  });

  return {
    summary: {
      ...summary,
      purchaseDate: iso(summary.purchaseDate),
      purchaseMileage,
      yearStart: iso(summary.yearStart),
      anchor: summary.anchor
        ? {
            date: iso(summary.anchor.date),
            value: summary.anchor.value,
            mileage: summary.anchor.mileage,
            source: summary.anchor.source,
          }
        : null,
    },
    series: valueSeries(input).map((p) => ({ ...p, date: iso(p.date) })),
    history: asset.valuations.map((v) => ({
      id: v.id,
      date: iso(v.date),
      value: v.value,
      mileage: v.mileage,
      source: v.source,
      notes: v.notes,
    })),
    alerts: valueAlerts(summary, asOf),
    costs,
    nextOilChange: maintenance
      ? {
          nextDueOdometer: maintenance.status.nextDueOdometer,
          milesRemaining: maintenance.status.milesRemaining,
          level: maintenance.status.level,
        }
      : null,
  };
}

/** Gasto por categoria desde la compra, y cuanto de el es de este año. */
async function categorySpend(
  companyId: string,
  since: Date,
  asOf: Date,
  yearStart: Date
): Promise<CategorySpend[]> {
  const where = {
    companyId,
    status: { not: 'REJECTED' as const },
    date: { gte: since, lte: asOf },
  };
  const [total, thisYear] = await Promise.all([
    prisma.expense.groupBy({ by: ['categoryId'], where, _sum: { amount: true } }),
    prisma.expense.groupBy({
      by: ['categoryId'],
      where: { ...where, date: { gte: yearStart > since ? yearStart : since, lte: asOf } },
      _sum: { amount: true },
    }),
  ]);
  if (total.length === 0) return [];

  const names = await prisma.expenseCategory.findMany({
    where: { id: { in: total.map((t) => t.categoryId) } },
    select: { id: true, name: true },
  });

  return total
    .map((t) => {
      const name = names.find((n) => n.id === t.categoryId)?.name ?? '';
      return {
        name,
        role: classifyCostCategory(name),
        total: t._sum.amount ?? 0,
        thisYear: thisYear.find((y) => y.categoryId === t.categoryId)?._sum.amount ?? 0,
      };
    })
    .filter((c) => c.role !== null);
}
