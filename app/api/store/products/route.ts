import type { NextRequest } from 'next/server'
import {
  apiData,
  handleStoreError,
} from '@/lib/server/store/api-response'
import { getPublicStorefront } from '@/lib/server/store/public-catalog'

export async function GET(request: NextRequest) {
  try {
    return apiData(
      await getPublicStorefront(
        Object.fromEntries(request.nextUrl.searchParams.entries()),
      ),
    )
  } catch (error) {
    return handleStoreError(error, 'GET public storefront failed')
  }
}
