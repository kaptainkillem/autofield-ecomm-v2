import type { ApiErrorCode } from '@/lib/contracts/store'

export class StoreDomainError extends Error {
  code: ApiErrorCode
  status: number
  fieldErrors?: Record<string, string[]>

  constructor(
    code: ApiErrorCode,
    message: string,
    status: number,
    fieldErrors?: Record<string, string[]>,
  ) {
    super(message)
    this.name = 'StoreDomainError'
    this.code = code
    this.status = status
    this.fieldErrors = fieldErrors
  }
}
