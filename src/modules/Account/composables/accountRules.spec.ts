import { describe, expect, it } from 'vitest'
import { isValidName, isValidPassword } from './accountRules'

describe('isValidName', () => {
  it.each(['Alice', 'a_b-c.d', '  Bob  ', 'a'.repeat(50), 'Pl4y3r_2'])('accepts %j', (name) => {
    expect(isValidName(name)).toBe(true)
  })

  it.each(['', 'ab', 'a'.repeat(51), '!abc', 'abc!', 'a@b', 'Аня', 'Игрок 1', 'Игрок'])('rejects %j', (name) => {
    expect(isValidName(name)).toBe(false)
  })

  it('matches the database CHECK users_login_format', () => {
    // кириллица и пробелы запрещены на уровне БД — форма должна отсекать их заранее
    expect(isValidName('кириллица')).toBe(false)
    expect(isValidName('has space')).toBe(false)
  })
})

describe('isValidPassword', () => {
  it('requires at least 8 characters', () => {
    expect(isValidPassword('1234567')).toBe(false)
    expect(isValidPassword('12345678')).toBe(true)
  })
})
