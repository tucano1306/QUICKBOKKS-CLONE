import { prisma } from '@/lib/prisma';
import {
  alerts,
  bankDateOf,
  depreciation,
  estimatedPayoff,
  loanProgress,
  rollBalanceForward,
  interestDrift,
  interestNow,
  loanStatus,
  marketValue,
  monthlyPayment,
  ownership,
  paymentVariance,
  type CapitalImprovement,
  type DepreciationResult,
  type InterestDrift,
  type InterestNow,
  type LoanStatus,
  type MarketValuation,
  type MarketValue,
  type OwnershipResult,
  type PaymentVariance,
  type VehicleAlert,
} from '@/lib/vehicle-economics';

/**
 * Ensambla los datos del activo y le aplica el motor de calculo.
 *
 * Toda la aritmetica vive en `vehicle-economics.ts`, que es puro y esta
 * cubierto por tests. Aqui solo se leen filas y se traducen a las entradas que
 * ese modulo espera, para que la ruta de API no tenga logica que probar.
 */

const MS_PER_YEAR = 365.25 * 24 * 3600 * 1000;

export interface VehicleEconomics {
  asset: {
    id: string;
    name: string;
    assetNumber: string;
    vin: string | null;
    yearModel: number | null;
    purchaseDate: string;
    purchasePrice: number;
    salvageValue: number;
    purchaseMileage: number;
    currentMileage: number;
    lifetimeMiles: number;
    lastMileageUpdate: string | null;
  };
  usage: {
    milesDriven: number;
    ageYears: number;
    milesPerYear: number;
    /** Cuantas veces el uso tipico (13.500 mi/ano). */
    vsNormalUse: number;
  };
  depreciation: DepreciationResult;
  market: MarketValue;
  valuations: MarketValuation[];
  improvements: Array<
    CapitalImprovement & {
      id: string;
      componentMiles: number | null;
      notes: string | null;
      /** El odometro tal como se guardo; el de arriba lleva el de hoy si falta. */
      storedMileageAtImprovement: number | null;
    }
  >;
  loan: (LoanStatus & {
    lender: string | null;
    apr: number;
    termMonths: number;
    amountFinanced: number;
    downPayment: number;
    reportedBalance: number | null;
    payoffAmount: number | null;
    payoffDate: string | null;
    accruedSincePayment: number | null;
    paymentVariance: PaymentVariance | null;
    maturityDate: string | null;
    monthsRemaining: number;
    drift: InterestDrift | null;
    interestNow: InterestNow;
    contractPayment: number | null;
    interestPaidLast12: number | null;
    /** La cancelacion no es la del banco sino adelantada con los pagos de despues. */
    payoffEstimated: boolean;
    /**
     * Lo ultimo que dijo el banco, y lo que ha pasado desde entonces.
     *
     * El saldo, la cancelacion y los pagos de arriba son de HOY: los del banco
     * adelantados con las cuotas vencidas despues, que se dan por pagadas.
     */
    bank: {
      date: string | null;
      paymentsMade: number;
      scheduledBalance: number;
      balance: number | null;
      payoff: number | null;
      dueSince: string[];
    };
  }) | null;
  ownership: OwnershipResult | null;
  alerts: VehicleAlert[];
}

/** Uso anual tipico de un vehiculo particular, la referencia del mercado. */
export const NORMAL_MILES_PER_YEAR = 13500;

export async function getVehicleEconomics(
  assetId: string,
  asOf: Date = new Date()
): Promise<VehicleEconomics | null> {
  const asset = await prisma.asset.findUnique({
    where: { id: assetId },
    include: {
      valuations: { orderBy: { date: 'desc' } },
      improvements: { orderBy: { date: 'asc' } },
      loan: true,
    },
  });
  if (!asset) return null;

  const purchaseMileage = asset.purchaseMileage ?? 0;
  const currentMileage = asset.currentMileage ?? purchaseMileage;
  const lifetimeMiles = asset.estimatedLifetimeMiles ?? 0;

  const improvements: CapitalImprovement[] = asset.improvements.map((i) => ({
    label: i.label,
    date: i.date,
    cost: i.cost,
    addsLifetimeMiles: i.addsLifetimeMiles,
    // El odometro del dia de la mejora. Sin el hay que asumir el actual, y
    // entonces la mejora "viaja" hacia adelante cada vez que se actualiza el
    // odometro y no llega a depreciar nunca.
    mileageAtImprovement: i.mileageAtImprovement ?? currentMileage,
  }));

  const dep = depreciation({
    purchasePrice: asset.purchasePrice,
    salvageValue: asset.salvageValue,
    purchaseMileage,
    currentMileage,
    lifetimeMiles,
    improvements,
  });

  // Para la pantalla: lo mismo mas los datos informativos que el calculo ignora.
  const improvementsView = improvements.map((imp, i) => ({
    ...imp,
    id: asset.improvements[i].id,
    componentMiles: asset.improvements[i]?.componentMiles ?? null,
    notes: asset.improvements[i]?.notes ?? null,
    storedMileageAtImprovement: asset.improvements[i]?.mileageAtImprovement ?? null,
  }));

  const valuations: MarketValuation[] = asset.valuations.map((v) => ({
    date: v.date,
    value: v.value,
    mileage: v.mileage,
    source: v.source,
  }));

  const mkt = marketValue(
    asset.purchasePrice,
    asset.purchaseDate,
    currentMileage,
    dep.bookValue,
    valuations,
    asOf,
    { normalMilesPerYear: NORMAL_MILES_PER_YEAR }
  );

  const ageYears = Math.max(
    0.01,
    (asOf.getTime() - asset.purchaseDate.getTime()) / MS_PER_YEAR
  );
  const milesPerYear = dep.milesDriven / ageYears;

  let loanBlock: VehicleEconomics['loan'] = null;
  let own: OwnershipResult | null = null;
  let monthsRemaining = 0;
  let payoffNowForAlerts: number | null = null;

  if (asset.loan) {
    const l = asset.loan;
    const terms = {
      amountFinanced: l.amountFinanced,
      apr: l.apr,
      termMonths: l.termMonths,
      contractPayment: l.contractPayment,
    };
    // Los pagos restantes del banco son de un dia concreto: se adelantan con
    // las cuotas vencidas desde entonces. Sin ese dato salen de la fecha de
    // vencimiento, y si tampoco hay, del plazo desde la compra.
    const bankDate = bankDateOf(l);
    const progress = loanProgress(
      {
        termMonths: l.termMonths,
        firstPaymentDate: l.firstPaymentDate,
        maturityDate: l.maturityDate,
        bankRemaining: l.paymentsRemaining,
        bankDate,
        purchaseDate: asset.purchaseDate,
      },
      asOf
    );
    monthsRemaining = progress.paymentsRemaining;

    // El saldo y la cancelacion, adelantados con esas mismas cuotas. Sin
    // cuotas de por medio se quedan los del banco, que son el dato bueno.
    const paidSince = progress.dueSince.length;
    const lastPayment = progress.dueSince[paidSince - 1];
    const balanceNow =
      l.currentBalance != null && l.currentBalance > 0
        ? rollBalanceForward(l.currentBalance, l.apr, monthlyPayment(terms), paidSince)
        : null;
    const payoffNow =
      paidSince === 0
        ? l.payoffAmount
        : l.payoffAmount != null && balanceNow != null && lastPayment
          ? estimatedPayoff(balanceNow, l.apr, lastPayment, asOf)
          : null;

    const st = loanStatus(terms, monthsRemaining, balanceNow);
    payoffNowForAlerts = payoffNow;
    // Cuanto se aparto el saldo del cuadro se mide el dia del banco: ahi el
    // saldo es un hecho y no una estimacion.
    const atBank =
      progress.bankRemaining != null ? loanStatus(terms, progress.bankRemaining, l.currentBalance) : st;

    loanBlock = {
      ...st,
      balanceDrift: atBank.balanceDrift,
      lender: l.lender,
      apr: l.apr,
      termMonths: l.termMonths,
      amountFinanced: l.amountFinanced,
      downPayment: l.downPayment,
      reportedBalance: l.currentBalance,
      payoffAmount: payoffNow,
      payoffEstimated: paidSince > 0 && payoffNow != null,
      payoffDate: l.payoffDate ? l.payoffDate.toISOString() : null,
      // Intereses devengados desde el ultimo pago: lo que separa el saldo de
      // capital de lo que hay que entregar para liberar el titulo.
      accruedSincePayment:
        payoffNow != null && balanceNow != null ? payoffNow - balanceNow : null,
      contractPayment: l.contractPayment,
      interestPaidLast12: l.interestPaidLast12,
      bank: {
        date: bankDate ? bankDate.toISOString() : null,
        paymentsMade: atBank.paymentsMade,
        scheduledBalance: atBank.scheduledBalance,
        balance: l.currentBalance,
        payoff: l.payoffAmount,
        dueSince: progress.dueSince.map((d) => d.toISOString()),
      },
      paymentVariance: paymentVariance(terms),
      // Sobre el saldo que manda: es el que genera intereses de verdad.
      interestNow: interestNow(l.apr, st.actualBalance, st.monthlyPayment, st.financeCharge, l.termMonths),
      maturityDate: l.maturityDate ? l.maturityDate.toISOString() : null,
      monthsRemaining,
      // El interes de 12 meses es del estado de cuenta: se compara con el cuadro
      // en ese punto, no en el de hoy.
      drift:
        l.interestPaidLast12 != null
          ? interestDrift(terms, progress.bankRemaining ?? monthsRemaining, l.interestPaidLast12)
          : null,
    };

    own = ownership({
      purchasePrice: asset.purchasePrice,
      downPayment: l.downPayment,
      loan: terms,
      improvements,
      milesDriven: dep.milesDriven,
      paymentsRemaining: monthsRemaining,
    });
  }

  const vehicleAlerts = loanBlock
    ? alerts({
        depreciation: dep,
        market: mkt,
        loanStatus: loanBlock,
        milesPerYear,
        monthsRemaining,
        normalMilesPerYear: NORMAL_MILES_PER_YEAR,
        payoffAmount: payoffNowForAlerts,
      latestValuationDate: valuations[0]?.date,
      })
    : [];

  return {
    asset: {
      id: asset.id,
      name: asset.name,
      assetNumber: asset.assetNumber,
      vin: asset.vin,
      yearModel: asset.yearModel,
      purchaseDate: asset.purchaseDate.toISOString(),
      purchasePrice: asset.purchasePrice,
      salvageValue: asset.salvageValue,
      purchaseMileage,
      currentMileage,
      lifetimeMiles,
      lastMileageUpdate: asset.lastMileageUpdate ? asset.lastMileageUpdate.toISOString() : null,
    },
    usage: {
      milesDriven: dep.milesDriven,
      ageYears,
      milesPerYear,
      vsNormalUse: milesPerYear / NORMAL_MILES_PER_YEAR,
    },
    depreciation: dep,
    market: mkt,
    valuations,
    improvements: improvementsView,
    loan: loanBlock,
    ownership: own,
    alerts: vehicleAlerts,
  };
}

/** Cuota mensual de unos terminos sueltos, para simulaciones en la pantalla. */
export { monthlyPayment };
