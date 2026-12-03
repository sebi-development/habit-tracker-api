import { passwordSchema } from '../../validation/auth.ts'

const errorsFor = (password: string) => {
  const result = passwordSchema.safeParse(password)
  return result.success ? [] : result.error.issues.map((issue) => issue.message)
}

describe('passwordSchema', () => {
  it.each([
    'Password1!',
    'Žltá#ruža', // non-English uppercase letter
    'Mysecret pass?', // spaces are allowed, but don't count as a symbol
    'A!' + 'x'.repeat(70), // exactly 72 bytes
  ])('accepts %s', (password) => {
    expect(errorsFor(password)).toEqual([])
  })

  it.each([
    ['Short1!', 'at least 8 characters'],
    ['password123!', 'uppercase letter'],
    ['Password123', 'symbol'],
    ['Password 123', 'symbol'],
    ['A!' + 'x'.repeat(71), 'too long'], // 73 bytes
    ['A!' + 'ž'.repeat(36), 'too long'], // 38 characters, but 74 bytes
  ])('rejects %s (%s)', (password, expected) => {
    expect(errorsFor(password).join(' ')).toContain(expected)
  })

  it('reports every missing rule at once', () => {
    expect(errorsFor('abc')).toHaveLength(3)
  })
})
