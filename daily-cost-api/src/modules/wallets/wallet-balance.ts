export interface LedgerTotals {
  incomeMinor: number;
  expenseMinor: number;
  transfersInMinor: number;
  transfersOutMinor: number;
}

export const emptyTotals = (): LedgerTotals => ({
  incomeMinor: 0,
  expenseMinor: 0,
  transfersInMinor: 0,
  transfersOutMinor: 0,
});

export function calculateBalance(
  openingBalanceMinor: number,
  totals: LedgerTotals,
): number {
  return (
    openingBalanceMinor +
    totals.incomeMinor -
    totals.expenseMinor +
    totals.transfersInMinor -
    totals.transfersOutMinor
  );
}

export function balanceOf(
  wallet: { id: string; openingBalanceMinor: number },
  totalsByWallet: ReadonlyMap<string, LedgerTotals>,
): number {
  return calculateBalance(
    wallet.openingBalanceMinor,
    totalsByWallet.get(wallet.id) ?? emptyTotals(),
  );
}
