import { AppException } from '../../../common/exceptions/app.exception';
import { createValidationPipe } from '../../../common/pipes/app-validation.pipe';
import { CreateInvitationDto } from './create-invitation.dto';

const run = (body: unknown) =>
  createValidationPipe().transform(body, { type: 'body', metatype: CreateInvitationDto });

async function failure(body: unknown): Promise<AppException> {
  try {
    await run(body);
  } catch (e) {
    return e as AppException;
  }
  throw new Error('expected validation to fail');
}

const fields = (e: AppException) => (e.details as { field: string }[]).map((d) => d.field);

describe('CreateInvitationDto', () => {
  it('accepts an empty body (the defaults apply in the service)', async () => {
    const dto = (await run({})) as CreateInvitationDto;
    expect(dto.role).toBeUndefined();
    expect(dto.expiresInHours).toBeUndefined();
  });

  it.each(['ADMIN', 'MEMBER', 'VIEWER'])('accepts role %s', async (role) => {
    expect(((await run({ role })) as CreateInvitationDto).role).toBe(role);
  });

  it.each([1, 72, 336])('accepts expiresInHours %p', async (hours) => {
    expect(((await run({ expiresInHours: hours })) as CreateInvitationDto).expiresInHours).toBe(hours);
  });

  it('never allows OWNER', async () => {
    expect(fields(await failure({ role: 'OWNER' }))).toEqual(['role']);
  });

  it.each([['lowercase', 'admin'], ['unknown', 'BOSS'], ['number', 5]])(
    'rejects a %s role',
    async (_name, role) => {
      expect(fields(await failure({ role }))).toEqual(['role']);
    },
  );

  it.each([
    ['zero', 0],
    ['negative', -1],
    ['over 14 days', 337],
    ['a fraction', 1.5],
    ['a string', '72'],
  ])('rejects expiresInHours that is %s', async (_name, expiresInHours) => {
    expect(fields(await failure({ expiresInHours }))).toEqual(['expiresInHours']);
  });

  it('rejects unknown fields such as a client-chosen code', async () => {
    expect(fields(await failure({ code: 'ABCD2345' }))).toEqual(['code']);
  });
});