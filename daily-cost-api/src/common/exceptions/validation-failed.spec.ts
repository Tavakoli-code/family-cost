import { fieldIssue, validationFailed } from './validation-failed';

describe('validationFailed', () => {
  it('is a 400 VALIDATION_FAILED carrying the details unchanged', () => {
    const details = [
      fieldIssue('categoryId', 'required', 'categoryId is required'),
    ];
    const error = validationFailed(details);

    expect(error.code).toBe('VALIDATION_FAILED');
    expect(error.getStatus()).toBe(400);
    expect(error.message).toBe('Validation failed');
    expect(error.details).toEqual(details);
  });
});

describe('fieldIssue', () => {
  it('has the shape the validation pipe produces', () => {
    expect(fieldIssue('amountMinor', 'min', 'too small')).toEqual({
      field: 'amountMinor',
      issues: [{ rule: 'min', message: 'too small' }],
    });
  });
});
