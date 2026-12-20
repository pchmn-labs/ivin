// ACP auth-required code (-32000) or sign-in messages become an actionable prompt.
const AUTH_CODE = -32000
const AUTH_PATTERN =
  /\b(auth|authenticate|authenticated|authentication|login|log in|sign in|signed out|unauthorized)\b/i

export const describeAgyError = (error: {
  readonly code: number | null
  readonly message: string
}): string | null =>
  error.code === AUTH_CODE || AUTH_PATTERN.test(error.message)
    ? "Antigravity is not signed in. Run `agy login` in a terminal, then try again."
    : null
