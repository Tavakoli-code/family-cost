import { AppException } from '../../../common/exceptions/app.exception';
import { createValidationPipe } from '../../../common/pipes/app-validation.pipe';
import { AcceptInvitationDto } from './accept-invitation.dto';

const run = (body: unknown) =>
  createValidationPipe().transform(body, { type: 'body', metatype: AcceptInvitationDto });

async function failure(body: unknown): Promise<AppException> {
  try {
    await run(body);
  } catch (e) {
    return e as AppException;
  }
  throw new Error('expected validation to fail');
}

const fields = (e: AppException) => (e.details as { field: string }[]).map((d) => d.field);

describe('AcceptInvitationDto', () => {
  it.each(['K7M2QX9P', 'k7m2-qx9p', ' k7m2 qx9p ', 'x', 'a'.repeat(64)])(
    'accepts %p (cleaning and checking happen in the service)',
    async (code) => {
      expect(((await run({ code })) as AcceptInvitationDto).code).toBe(code);
    },
  );

  it.each([
    ['missing', {}],
    ['empty', { code: '' }],
    ['a number', { code: 12345678 }],
    ['null', { code: null }],
    ['an array', { code: ['K7M2QX9P'] }],
    ['too long', { code: 'a'.repeat(65) }],
  ])('rejects a code that is %s', async (_name, body) => {
    expect(fields(await failure(body))).toEqual(['code']);
  });

  it('rejects unknown fields', async () => {
    expect(fields(await failure({ code: 'K7M2QX9P', role: 'ADMIN' }))).toEqual(['role']);
  });
});