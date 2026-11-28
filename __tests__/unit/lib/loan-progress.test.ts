import {
  addMonthsUTC,
  bankDateOf,
  bankRemainingFor,
  dueDatesBetween,
  estimatedPayoff,
  loanProgress,
  rollBalanceForward,
} from '@/lib/vehicle-economics';

/**
 * El prestamo de la Suburban con GM Financial, tal como esta guardado: 36
 * pagos restantes anotados el 21 de septiembre de 2026, cuota el 14 de cada
 * mes, vencimiento el 14 de septiembre de 2029. El 28 de noviembre la
 * pantalla seguia diciendo 39 pagos hechos cuando ya iban 41.
 */
const d = (s: string) => new Date(s);
const SUBURBAN = {
  termMonths: 75,
  firstPaymentDate: d('2023-06-14T00:00:00Z'),
  maturityDate: d('2029-09-14T00:00:00Z'),
  bankRemaining: 36,
  bankDate: d('2026-09-21T22:16:43Z'),
  purchaseDate: d('2023-04-30T00:00:00Z'),
};
const HOY = d('2026-11-28T15:00:00Z');

describe('addMonthsUTC', () => {
  it('no se pasa del ultimo dia del mes', () => {
    expect(addMonthsUTC(d('2026-01-31T00:00:00Z'), 1).toISOString()).toBe('2026-02-28T00:00:00.000Z');
    expect(addMonthsUTC(d('2028-01-31T00:00:00Z'), 1).toISOString()).toBe('2028-02-29T00:00:00.000Z');
    expect(addMonthsUTC(d('2026-03-14T00:00:00Z'), -3).toISOString()).toBe('2025-12-14T00:00:00.000Z');
  });
});

describe('dueDatesBetween', () => {
  it('cuenta las cuotas del 14 vencidas entre septiembre y hoy', () => {
    const due = dueDatesBetween(SUBURBAN.maturityDate, SUBURBAN.bankDate, HOY);
    expect(due.map((x) => x.toISOString().slice(0, 10))).toEqual(['2026-10-14', '2026-11-14']);
  });

  it('el extremo final entra y el inicial no', () => {
    const ref = d('2026-01-14T00:00:00Z');
    expect(dueDatesBetween(ref, d('2026-10-14T00:00:00Z'), d('2026-11-14T00:00:00Z'))).toHaveLength(1);
  });

  it('sin tiempo de por medio no hay cuotas', () => {
    expect(dueDatesBetween(SUBURBAN.maturityDate, HOY, HOY)).toEqual([]);
  });
});

describe('loanProgress', () => {
  it('adelanta los pagos del banco con las cuotas vencidas: 41 hechos, no 39', () => {
    const p = loanProgress(SUBURBAN, HOY);
    expect(p.basis).toBe('bank');
    expect(p.bankRemaining).toBe(36);
    expect(p.dueSince).toHaveLength(2);
    expect(p.paymentsRemaining).toBe(34);
    expect(SUBURBAN.termMonths - p.paymentsRemaining).toBe(41);
  });

  it('el mismo dia del dato del banco no adelanta nada', () => {
    expect(loanProgress(SUBURBAN, d('2026-09-30T00:00:00Z')).paymentsRemaining).toBe(36);
  });

  it('sigue sumando el mes siguiente sin que nadie toque nada', () => {
    expect(loanProgress(SUBURBAN, d('2026-12-14T12:00:00Z')).paymentsRemaining).toBe(33);
  });

  it('coincide con la fecha de vencimiento cuando no hay dato del banco', () => {
    const p = loanProgress({ ...SUBURBAN, bankRemaining: null }, HOY);
    expect(p.basis).toBe('maturity');
    expect(p.paymentsRemaining).toBe(34);
  });

  it('nunca baja de cero', () => {
    expect(loanProgress(SUBURBAN, d('2031-01-01T00:00:00Z')).paymentsRemaining).toBe(0);
  });
});

describe('bankRemainingFor', () => {
  it('guarda los restantes a la fecha del banco para que hoy salgan los hechos', () => {
    const stored = bankRemainingFor(41, SUBURBAN, HOY);
    expect(stored).toBe(36);
    expect(loanProgress({ ...SUBURBAN, bankRemaining: stored }, HOY).paymentsRemaining).toBe(34);
  });

  it('con un dato del banco de hoy son plazo menos hechos', () => {
    expect(bankRemainingFor(41, { ...SUBURBAN, bankDate: HOY }, HOY)).toBe(34);
  });

  it('corregir a 40 hechos deja 35 restantes hoy', () => {
    const stored = bankRemainingFor(40, SUBURBAN, HOY);
    expect(loanProgress({ ...SUBURBAN, bankRemaining: stored }, HOY).paymentsRemaining).toBe(35);
  });
});

describe('rollBalanceForward y estimatedPayoff', () => {
  it('descuenta el capital de cada cuota pagada desde el estado de cuenta', () => {
    const b = rollBalanceForward(34619.67, 0.089, 1097.86, 2);
    // Octubre: 256.76 de interes y 841.10 a capital; noviembre: 250.52 y 847.34.
    expect(b).toBeCloseTo(32931.23, 1);
  });

  it('sin cuotas de por medio el saldo no se mueve', () => {
    expect(rollBalanceForward(34619.67, 0.089, 1097.86, 0)).toBe(34619.67);
  });

  it('la cancelacion suma el interes de los dias desde el ultimo pago', () => {
    const p = estimatedPayoff(32931.23, 0.089, d('2026-11-14T00:00:00Z'), HOY);
    expect(p - 32931.23).toBeCloseTo(((32931.23 * 0.089) / 365) * 14, 2);
  });
});

describe('bankDateOf', () => {
  it('toma el dato fechado mas reciente del banco', () => {
    expect(
      bankDateOf({ payoffDate: SUBURBAN.bankDate, statementDate: d('2026-09-01T00:00:00Z') })
    ).toEqual(SUBURBAN.bankDate);
  });

  it('sin fechas del banco, el dia en que se guardo', () => {
    const u = d('2026-10-02T10:00:00Z');
    expect(bankDateOf({ payoffDate: null, statementDate: null, updatedAt: u })).toEqual(u);
  });
});
