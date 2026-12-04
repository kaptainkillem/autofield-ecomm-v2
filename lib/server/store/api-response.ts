import { NextResponse } from 'next/server'
import type { ApiError, ApiErrorCode, ApiSuccess } from '@/lib/contracts/store'
import { StoreDomainError } from '@/lib/server/store/errors'

export function apiData<T>(data: T, status = 200) {
  return NextResponse.json<ApiSuccess<T>>({ data }, { status })
}

export function apiError(
  code: ApiErrorCode,
  message: string,
  status: number,
  fieldErrors?: Record<string, string[]>,
) {
  const body: ApiError = {
    error: {
      code,
      message,
      ...(fieldErrors ? { fieldErrors } : {}),
    },
  }

  return NextResponse.json(body, { status })
}

export function validationError(error: {
  flatten: () => { fieldErrors: Record<string, string[] | undefined> }
}) {
  const flattened = error.flatten().fieldErrors
  const fieldErrors: Record<string, string[]> = {}

  for (const [field, messages] of Object.entries(flattened)) {
    if (messages?.length) fieldErrors[field] = messages
  }

  return apiError(
    'VALIDATION_ERROR',
    'The request contains invalid fields.',
    422,
    fieldErrors,
  )
}

export function internalError(context: string) {
  console.error(`[store-admin] ${context}`)
  return apiError('INTERNAL_ERROR', 'An unexpected error occurred.', 500)
}

export function isUniqueViolation(error: { code?: string } | null): boolean {
  return error?.code === '23505'
}

export function handleStoreError(error: unknown, context: string) {
  if (error instanceof StoreDomainError) {
    return apiError(
      error.code,
      error.message,
      error.status,
      error.fieldErrors,
    )
  }

  return internalError(context)
}
