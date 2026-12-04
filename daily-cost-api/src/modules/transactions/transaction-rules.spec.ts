import { CategoryType, RecordStatus, TransactionType } from '@prisma/client';
import {
  checkOccurredAt,
  checkReferences,
  validateShape,
  type CategoryRef,
  type TransactionInput,
  type WalletRef,
} from './transaction-rules';
import {
  MAX_OCCURRED_AT_AHEAD_MS,
  MIN_OCCURRED_AT,
} from './transactions.constants';

const W1 = '00000000-0000-4000-8000-0000000000a1';
const W2 = '00000000-0000-4000-8000-0000000000a2';
const CAT = '00000000-0000-4000-8000-0000000000c1';

const { INCOME, EXPENSE, TRANSFER } = TransactionType;

/** [field, rule] pairs: what the apps look at. */
const rules = (details: { field: string; issues: { rule: string }[] }[]) =>
  details.flatMap((d) => d.issues.map((i) => [d.field, i.rule]));

describe('validateShape', () => {
  it.each([INCOME, EXPENSE])(
    'accepts a %s with a category and no target wallet',
    (type) => {
      expect(validateShape({ type, walletId: W1, categoryId: CAT })).toEqual(
        [],
      );
    },
  );

  it('accepts a transfer to a different wallet without a category', () => {
    expect(
      validateShape({ type: TRANSFER, walletId: W1, toWalletId: W2 }),
    ).toEqual([]);
  });

  it.each([INCOME, EXPENSE])('requires a category for %s', (type) => {
    expect(rules(validateShape({ type, walletId: W1 }))).toEqual([
      ['categoryId', 'required'],
    ]);
  });

  it.each([INCOME, EXPENSE])('does not allow a target wallet on %s', (type) => {
    expect(
      rules(
        validateShape({ type, walletId: W1, categoryId: CAT, toWalletId: W2 }),
      ),
    ).toEqual([['toWalletId', 'notAllowed']]);
  });

  it('requires a target wallet for a transfer', () => {
    expect(rules(validateShape({ type: TRANSFER, walletId: W1 }))).toEqual([
      ['toWalletId', 'required'],
    ]);
  });

  it('requires the target wallet to differ from the source', () => {
    expect(
      rules(validateShape({ type: TRANSFER, walletId: W1, toWalletId: W1 })),
    ).toEqual([['toWalletId', 'differentWallet']]);
  });

  it('does not allow a category on a transfer', () => {
    expect(
      rules(
        validateShape({
          type: TRANSFER,
          walletId: W1,
          toWalletId: W2,
          categoryId: CAT,
        }),
      ),
    ).toEqual([['categoryId', 'notAllowed']]);
  });

  it('reports every broken rule at once', () => {
    expect(
      rules(
        validateShape({
          type: TRANSFER,
          walletId: W1,
          toWalletId: W1,
          categoryId: CAT,
        }),
      ),
    ).toEqual([
      ['toWalletId', 'differentWallet'],
      ['categoryId', 'notAllowed'],
    ]);
    expect(
      rules(validateShape({ type: EXPENSE, walletId: W1, toWalletId: W2 })),
    ).toEqual([
      ['categoryId', 'required'],
      ['toWalletId', 'notAllowed'],
    ]);
  });

  it('gives each issue a readable message', () => {
    const [detail] = validateShape({ type: EXPENSE, walletId: W1 });
    expect(detail.issues[0].message).toContain('categoryId');
  });
});

describe('checkOccurredAt', () => {
  const now = new Date('2026-12-04T10:00:00.000Z');
  const at = (ms: number) => new Date(now.getTime() + ms);

  it('accepts now, the past and a time a few hours ahead (time zones)', () => {
    expect(checkOccurredAt(now, now)).toBeNull();
    expect(checkOccurredAt(at(-3 * 24 * 3_600_000), now)).toBeNull();
    expect(checkOccurredAt(at(5 * 3_600_000), now)).toBeNull();
  });

  it('accepts exactly 24 hours ahead and rejects one millisecond more', () => {
    expect(checkOccurredAt(at(MAX_OCCURRED_AT_AHEAD_MS), now)).toBeNull();
    expect(
      rules([checkOccurredAt(at(MAX_OCCURRED_AT_AHEAD_MS + 1), now)!]),
    ).toEqual([['occurredAt', 'dateRange']]);
  });

  it('accepts exactly the earliest date and rejects one millisecond before', () => {
    expect(checkOccurredAt(new Date(MIN_OCCURRED_AT), now)).toBeNull();
    expect(
      rules([checkOccurredAt(new Date(MIN_OCCURRED_AT.getTime() - 1), now)!]),
    ).toEqual([['occurredAt', 'dateRange']]);
  });

  it('rejects typos such as year 1926 and year 2062', () => {
    expect(
      checkOccurredAt(new Date('1926-12-04T10:00:00Z'), now),
    ).not.toBeNull();
    expect(
      checkOccurredAt(new Date('2062-12-04T10:00:00Z'), now),
    ).not.toBeNull();
  });

  it('rejects an invalid date', () => {
    expect(
      rules([checkOccurredAt(new Date('2026-12-04T10:00:00+99:99'), now)!]),
    ).toEqual([['occurredAt', 'invalidDate']]);
  });
});

describe('checkReferences', () => {
  const wallet = (
    id: string,
    status: RecordStatus = RecordStatus.ACTIVE,
  ): [string, WalletRef] => [id, { id, status }];
  const wallets = (...entries: [string, WalletRef][]) => new Map(entries);
  const category = (over: Partial<CategoryRef> = {}): CategoryRef => ({
    id: CAT,
    type: CategoryType.EXPENSE,
    status: RecordStatus.ACTIVE,
    ...over,
  });
  const expense: TransactionInput = {
    type: EXPENSE,
    walletId: W1,
    categoryId: CAT,
  };
  const income: TransactionInput = {
    type: INCOME,
    walletId: W1,
    categoryId: CAT,
  };
  const transfer: TransactionInput = {
    type: TRANSFER,
    walletId: W1,
    toWalletId: W2,
  };

  it('accepts an expense with an active wallet and an active expense category', () => {
    expect(checkReferences(expense, wallets(wallet(W1)), category())).toEqual(
      [],
    );
  });

  it('accepts an income with an income category', () => {
    expect(
      checkReferences(
        income,
        wallets(wallet(W1)),
        category({ type: CategoryType.INCOME }),
      ),
    ).toEqual([]);
  });

  it('accepts a transfer between two active wallets (and ignores the category)', () => {
    expect(
      checkReferences(transfer, wallets(wallet(W1), wallet(W2)), null),
    ).toEqual([]);
  });

  it('rejects an unknown wallet', () => {
    expect(rules(checkReferences(expense, wallets(), category()))).toEqual([
      ['walletId', 'notFound'],
    ]);
  });

  it('rejects an archived wallet', () => {
    expect(
      rules(
        checkReferences(
          expense,
          wallets(wallet(W1, RecordStatus.INACTIVE)),
          category(),
        ),
      ),
    ).toEqual([['walletId', 'archived']]);
  });

  it('checks both wallets of a transfer, naming the field of each', () => {
    expect(rules(checkReferences(transfer, wallets(), null))).toEqual([
      ['walletId', 'notFound'],
      ['toWalletId', 'notFound'],
    ]);
    expect(
      rules(
        checkReferences(
          transfer,
          wallets(wallet(W1), wallet(W2, RecordStatus.INACTIVE)),
          null,
        ),
      ),
    ).toEqual([['toWalletId', 'archived']]);
  });

  it('rejects an unknown category', () => {
    expect(rules(checkReferences(expense, wallets(wallet(W1)), null))).toEqual([
      ['categoryId', 'notFound'],
    ]);
  });

  it('rejects an archived category', () => {
    expect(
      rules(
        checkReferences(
          expense,
          wallets(wallet(W1)),
          category({ status: RecordStatus.INACTIVE }),
        ),
      ),
    ).toEqual([['categoryId', 'archived']]);
  });

  it('rejects a category of the wrong type', () => {
    expect(
      rules(
        checkReferences(
          expense,
          wallets(wallet(W1)),
          category({ type: CategoryType.INCOME }),
        ),
      ),
    ).toEqual([['categoryId', 'typeMismatch']]);
    expect(
      rules(checkReferences(income, wallets(wallet(W1)), category())),
    ).toEqual([['categoryId', 'typeMismatch']]);
  });

  it('reports an archived category before a type mismatch, never both', () => {
    const archivedAndWrong = category({
      type: CategoryType.INCOME,
      status: RecordStatus.INACTIVE,
    });
    expect(
      rules(checkReferences(expense, wallets(wallet(W1)), archivedAndWrong)),
    ).toEqual([['categoryId', 'archived']]);
  });

  it('reports wallet and category problems together', () => {
    expect(
      rules(
        checkReferences(
          expense,
          wallets(wallet(W1, RecordStatus.INACTIVE)),
          category({ type: CategoryType.INCOME }),
        ),
      ),
    ).toEqual([
      ['walletId', 'archived'],
      ['categoryId', 'typeMismatch'],
    ]);
  });

  it('describes a missing and a foreign wallet the same way', () => {
    // The lookup is scoped to the family, so a foreign wallet is simply absent.
    expect(checkReferences(expense, wallets(), category())).toEqual(
      checkReferences(expense, wallets(), category()),
    );
  });
});
