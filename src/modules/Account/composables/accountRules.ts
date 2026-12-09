// То же правило, что и в схеме БД (CHECK users_login_format):
// логин 3–50 символов — латиница, цифры и знаки _ . -
const NAME_RE = /^[A-Za-z0-9_.-]{3,50}$/

export function isValidName(name: string): boolean {
  return NAME_RE.test(name.trim())
}

export function isValidPassword(password: string): boolean {
  return password.length >= 8
}
