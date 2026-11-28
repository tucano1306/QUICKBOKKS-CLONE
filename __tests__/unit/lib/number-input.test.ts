/**
 * Numeros tecleados a mano.
 *
 * El caso real: el odometro escrito "147.701" llegaba como 147,701 millas y el
 * servidor lo rechazaba diciendo que el odometro no retrocede.
 */

import { formatNumberInput, parseNumberInput } from '@/lib/number-input';

describe('parseNumberInput: millas (integer)', () => {
  it('el punto de millares de español no es un decimal', () => {
    expect(parseNumberInput('147.701', 'integer')).toBe(147701);
  });

  it('la coma de millares de ingles tampoco', () => {
    expect(parseNumberInput('147,701', 'integer')).toBe(147701);
  });

  it('sin separadores, tal cual', () => {
    expect(parseNumberInput('147701', 'integer')).toBe(147701);
  });

  it('con espacios o espacio duro de millares', () => {
    expect(parseNumberInput(' 147 701 ', 'integer')).toBe(147701);
    expect(parseNumberInput('147 701', 'integer')).toBe(147701);
  });

  it('un millon con dos puntos', () => {
    expect(parseNumberInput('1.147.701', 'integer')).toBe(1147701);
  });

  it('una decima suelta se redondea, no se toma por millares', () => {
    expect(parseNumberInput('147701.6', 'integer')).toBe(147702);
  });

  it('los grupos mal formados no se adivinan', () => {
    expect(parseNumberInput('14.77.01', 'integer')).toBeNull();
    expect(parseNumberInput('1.47.701', 'integer')).toBeNull();
  });

  it('lo que vuelve a leer es lo que escribe al rellenar', () => {
    expect(parseNumberInput(formatNumberInput(145822, 'integer'), 'integer')).toBe(145822);
    expect(parseNumberInput(formatNumberInput(5000, 'integer'), 'integer')).toBe(5000);
  });
});

describe('parseNumberInput: dinero (amount)', () => {
  it('la coma decimal de español', () => {
    expect(parseNumberInput('186,48', 'amount')).toBe(186.48);
  });

  it('el punto decimal de ingles', () => {
    expect(parseNumberInput('186.48', 'amount')).toBe(186.48);
  });

  it('el simbolo de moneda sobra', () => {
    expect(parseNumberInput('$186.48', 'amount')).toBe(186.48);
  });

  it('con millares y decimales, el ultimo separador es el decimal', () => {
    expect(parseNumberInput('1.234,56', 'amount')).toBe(1234.56);
    expect(parseNumberInput('1,234.56', 'amount')).toBe(1234.56);
  });

  it('tres cifras tras un separador son millares', () => {
    expect(parseNumberInput('1.500', 'amount')).toBe(1500);
  });

  it('pero un cero delante es un decimal', () => {
    expect(parseNumberInput('0.125', 'amount')).toBe(0.125);
  });

  it('el cero es un importe valido', () => {
    expect(parseNumberInput('0', 'amount')).toBe(0);
  });
});

describe('parseNumberInput: decimal', () => {
  it('el precio del galon no son miles de dolares', () => {
    expect(parseNumberInput('3.459', 'decimal')).toBe(3.459);
  });

  it('la coma tambien vale como decimal', () => {
    expect(parseNumberInput('8,90', 'decimal')).toBe(8.9);
  });

  it('dos separadores iguales solo pueden ser millares', () => {
    expect(parseNumberInput('1.234.567', 'decimal')).toBe(1234567);
  });
});

describe('parseNumberInput: lo que no es un numero', () => {
  it('vacio', () => {
    expect(parseNumberInput('', 'integer')).toBeNull();
    expect(parseNumberInput('   ', 'amount')).toBeNull();
  });

  it('letras', () => {
    expect(parseNumberInput('abc', 'integer')).toBeNull();
    expect(parseNumberInput('147k', 'integer')).toBeNull();
  });

  it('solo separadores', () => {
    expect(parseNumberInput('.', 'amount')).toBeNull();
    expect(parseNumberInput(',,', 'integer')).toBeNull();
  });

  it('negativos', () => {
    expect(parseNumberInput('-12,5', 'amount')).toBe(-12.5);
  });
});
