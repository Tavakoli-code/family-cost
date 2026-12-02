import { AttemptLimiter } from './attempt-limiter';

describe('AttemptLimiter', () => {
  let t: number;
  const clock = () => t;
  const make = () => new AttemptLimiter(3, 60_000, clock);

  beforeEach(() => {
    t = 1_000_000;
  });

  it('allows a key that has not failed', () => {
    expect(make().retryAfterSeconds('u1')).toBe(0);
  });

  it('allows up to the maximum failures, then blocks', () => {
    const limiter = make();
    limiter.recordFailure('u1');
    limiter.recordFailure('u1');
    expect(limiter.retryAfterSeconds('u1')).toBe(0);
    limiter.recordFailure('u1');
    expect(limiter.retryAfterSeconds('u1')).toBeGreaterThan(0);
  });

  it('reports how long until the oldest failure leaves the window', () => {
    const limiter = make();
    limiter.recordFailure('u1'); // t = 0
    t += 10_000;
    limiter.recordFailure('u1');
    t += 10_000;
    limiter.recordFailure('u1'); // blocked at t = 20 s
    expect(limiter.retryAfterSeconds('u1')).toBe(40); // oldest expires at 60 s
    t += 15_000;
    expect(limiter.retryAfterSeconds('u1')).toBe(25);
  });

  it('unlocks when the oldest failure leaves the window', () => {
    const limiter = make();
    for (let i = 0; i < 3; i++) limiter.recordFailure('u1');
    t += 60_001;
    expect(limiter.retryAfterSeconds('u1')).toBe(0);
  });

  it('keeps keys independent', () => {
    const limiter = make();
    for (let i = 0; i < 3; i++) limiter.recordFailure('u1');
    expect(limiter.retryAfterSeconds('u1')).toBeGreaterThan(0);
    expect(limiter.retryAfterSeconds('u2')).toBe(0);
  });

  it('keeps counting while blocked without growing without bound', () => {
    const limiter = make();
    for (let i = 0; i < 50; i++) limiter.recordFailure('u1');
    expect(limiter.retryAfterSeconds('u1')).toBeGreaterThan(0);
    t += 60_001;
    expect(limiter.retryAfterSeconds('u1')).toBe(0);
  });

  it('always asks to wait at least one second while blocked', () => {
    const limiter = make();
    for (let i = 0; i < 3; i++) limiter.recordFailure('u1');
    t += 59_900;
    expect(limiter.retryAfterSeconds('u1')).toBe(1);
  });
});