import {
  balanceOf,
  calculateBalance,
  emptyTotals,
  type LedgerTotals,
} from './wallet-balance';

const totals = (over: Partial<LedgerTotals> = {}): LedgerTotals => ({
  ...emptyTotals(),
  ...over,
});

describe('calculateBalance', () => {
  it('is the opening balance when nothing was recorded', () => {
    expect(calculateBalance(500_000, totals())).toBe(500_000);
    expect(calculateBalance(0, totals())).toBe(0);
  });

  it('adds income', () => {
    expect(calculateBalance(1000, totals({ incomeMinor: 500 }))).toBe(1500);
  });

  it('subtracts expenses', () => {
    expect(calculateBalance(1000, totals({ expenseMinor: 200 }))).toBe(800);
  });

  it('adds transfers in and subtracts transfers out', () => {
    expect(calculateBalance(1000, totals({ transfersInMinor: 300 }))).toBe(
      1300,
    );
    expect(calculateBalance(1000, totals({ transfersOutMinor: 300 }))).toBe(
      700,
    );
  });

  it('follows opening + income - expense + transfers in - transfers out', () => {
    const balance = calculateBalance(
      1000,
      totals({
        incomeMinor: 500,
        expenseMinor: 200,
        transfersInMinor: 300,
        transfersOutMinor: 100,
      }),
    );
    expect(balance).toBe(1500);
  });

  it('can go negative', () => {
    expect(calculateBalance(100, totals({ expenseMinor: 500 }))).toBe(-400);
  });

  it('is exact beyond 32-bit integers', () => {
    expect(
      calculateBalance(2_000_000_000, totals({ incomeMinor: 4_000_000_000 })),
    ).toBe(6_000_000_000);
  });

  it('does not change its inputs', () => {
    const t = totals({ incomeMinor: 5 });
    calculateBalance(1, t);
    expect(t).toEqual(totals({ incomeMinor: 5 }));
  });
});

describe('transfers between wallets', () => {
  it('move money without changing the total', () => {
    const source = calculateBalance(1000, totals({ transfersOutMinor: 300 }));
    const target = calculateBalance(200, totals({ transfersInMinor: 300 }));
    expect(source).toBe(700);
    expect(target).toBe(500);
    expect(source + target).toBe(1000 + 200);
  });

  it('there and back leave both balances unchanged', () => {
    const a = calculateBalance(
      1000,
      totals({ transfersOutMinor: 300, transfersInMinor: 300 }),
    );
    const b = calculateBalance(
      200,
      totals({ transfersInMinor: 300, transfersOutMinor: 300 }),
    );
    expect([a, b]).toEqual([1000, 200]);
  });

  it('chain through a middle wallet: it keeps only what it did not pass on', () => {
    // A -> B 300, B -> C 250
    const a = calculateBalance(1000, totals({ transfersOutMinor: 300 }));
    const b = calculateBalance(
      0,
      totals({ transfersInMinor: 300, transfersOutMinor: 250 }),
    );
    const c = calculateBalance(0, totals({ transfersInMinor: 250 }));
    expect([a, b, c]).toEqual([700, 50, 250]);
    expect(a + b + c).toBe(1000);
  });

  it('a transfer can leave the source negative (the API does not block it)', () => {
    expect(calculateBalance(100, totals({ transfersOutMinor: 400 }))).toBe(
      -300,
    );
  });
});

describe('balanceOf', () => {
  const totalsByWallet = new Map([
    ['w1', totals({ incomeMinor: 500, expenseMinor: 100 })],
    ['w2', totals({ transfersInMinor: 50 })],
  ]);

  it("uses the wallet's own totals", () => {
    expect(
      balanceOf({ id: 'w1', openingBalanceMinor: 1000 }, totalsByWallet),
    ).toBe(1400);
    expect(
      balanceOf({ id: 'w2', openingBalanceMinor: 0 }, totalsByWallet),
    ).toBe(50);
  });

  it('falls back to the opening balance for a wallet with no transactions', () => {
    expect(
      balanceOf({ id: 'w3', openingBalanceMinor: 700 }, totalsByWallet),
    ).toBe(700);
    expect(balanceOf({ id: 'w3', openingBalanceMinor: 700 }, new Map())).toBe(
      700,
    );
  });
});

describe('emptyTotals', () => {
  it('returns a new object every time', () => {
    const a = emptyTotals();
    a.incomeMinor = 5;
    expect(emptyTotals().incomeMinor).toBe(0);
  });
});
