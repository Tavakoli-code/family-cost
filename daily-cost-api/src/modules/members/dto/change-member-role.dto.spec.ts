import { AppException } from '../../../common/exceptions/app.exception';
import { createValidationPipe } from '../../../common/pipes/app-validation.pipe';
import { ChangeMemberRoleDto } from './change-member-role.dto';

const run = (body: unknown) =>
  createValidationPipe().transform(body, {
    type: 'body',
    metatype: ChangeMemberRoleDto,
  });

async function failure(body: unknown): Promise<AppException> {
  try {
    await run(body);
  } catch (e) {
    return e as AppException;
  }
  throw new Error('expected validation to fail');
}

describe('ChangeMemberRoleDto', () => {
  it.each(['ADMIN', 'MEMBER', 'VIEWER'])('accepts %s', async (role) => {
    const dto = (await run({ role })) as ChangeMemberRoleDto;
    expect(dto.role).toBe(role);
  });

  it('never allows OWNER', async () => {
    const error = await failure({ role: 'OWNER' });
    expect(error.code).toBe('VALIDATION_FAILED');
    expect(error.details).toEqual([
      {
        field: 'role',
        issues: [{ rule: 'isIn', message: expect.any(String) }],
      },
    ]);
  });

  it.each([
    ['lowercase', 'admin'],
    ['unknown', 'BOSS'],
    ['empty', ''],
    ['number', 1],
  ])('rejects %s', async (_name, role) => {
    expect((await failure({ role })).code).toBe('VALIDATION_FAILED');
  });

  it('rejects a missing role and unknown fields', async () => {
    expect((await failure({})).code).toBe('VALIDATION_FAILED');
    const extra = await failure({ role: 'ADMIN', status: 'ACTIVE' });
    expect((extra.details as { field: string }[]).map((d) => d.field)).toEqual([
      'status',
    ]);
  });
});
