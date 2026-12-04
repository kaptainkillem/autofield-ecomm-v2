import {
  publicProductListQuerySchema,
  publicStorefrontSchema,
  type PublicProductDTO,
  type PublicProductListQuery,
  type PublicStorefrontDTO,
} from '@/lib/contracts/store'
import type { Tables } from '@/types/database'
import { createSuperAdminClient } from '@/lib/super-admin'
import { StoreDomainError } from '@/lib/server/store/errors'

type ProductRow = Tables<'store_products'>

function sanitizeSearch(value: string): string {
  return value.replace(/[,.%()]/g, ' ').trim()
}

function mapPublicProduct(row: ProductRow): PublicProductDTO {
  const availability =
    row.stock_qty <= 0
      ? 'out_of_stock'
      : row.stock_qty <= row.low_stock_threshold
        ? 'low_stock'
        : 'in_stock'

  return {
    id: row.id,
    slug: row.slug,
    sku: row.sku,
    name: row.name,
    category: row.category,
    description: row.description,
    fitmentNotes: row.fitment_notes,
    imageUrl: row.image_url,
    priceCents: Number(row.price_cents),
    stockQty: row.stock_qty,
    availability,
    isFeatured: row.is_featured,
  }
}

function disabledStorefront(input: {
  workshop: { slug: string; name: string }
  settings: Tables<'business_settings'>
  query: PublicProductListQuery
}): PublicStorefrontDTO {
  const settings = input.settings
  const vat = settings.is_vat_registered
    ? {
        isRegistered: true as const,
        rateBps: 1500 as const,
        vatNumber: settings.vat_number,
      }
    : {
        isRegistered: false as const,
        rateBps: 0 as const,
        vatNumber: null,
      }

  return publicStorefrontSchema.parse({
    workshop: input.workshop,
    storeEnabled: false,
    checkoutEnabled: false,
    vat,
    pickup: {
      address: settings.address ?? '',
      businessHours: settings.business_hours ?? '',
      pickupInstructions: settings.store_pickup_instructions ?? '',
      returnPolicy: settings.store_return_policy ?? '',
    },
    items: [],
    categories: [],
    page: input.query.page,
    pageSize: input.query.pageSize,
    total: 0,
    hasNextPage: false,
  })
}

export async function getPublicStorefront(
  rawQuery: Record<string, string | string[] | undefined>,
): Promise<PublicStorefrontDTO> {
  const slug = process.env.NEXT_PUBLIC_DEFAULT_WORKSHOP_SLUG
  if (!slug) {
    throw new StoreDomainError(
      'STORE_UNAVAILABLE',
      'No storefront workshop is configured.',
      503,
    )
  }

  const parsed = publicProductListQuerySchema.safeParse(rawQuery)
  if (!parsed.success) {
    throw new StoreDomainError(
      'VALIDATION_ERROR',
      'Invalid product filters.',
      422,
    )
  }
  const query = parsed.data
  const admin = createSuperAdminClient()

  const { data: workshop, error: workshopError } = await admin
    .from('workshops')
    .select('id, name, slug, status')
    .eq('slug', slug)
    .maybeSingle()

  if (workshopError) throw workshopError
  if (!workshop || workshop.status !== 'active') {
    throw new StoreDomainError(
      'STORE_UNAVAILABLE',
      'The storefront is currently unavailable.',
      404,
    )
  }

  const { data: settings, error: settingsError } = await admin
    .from('business_settings')
    .select('*')
    .eq('workshop_id', workshop.id)
    .maybeSingle()

  if (settingsError) throw settingsError
  if (!settings) {
    throw new StoreDomainError(
      'STORE_UNAVAILABLE',
      'Store settings are unavailable.',
      404,
    )
  }

  const workshopDto = { slug: workshop.slug, name: workshop.name }

  if (!settings.store_enabled) {
    return disabledStorefront({
      workshop: workshopDto,
      settings,
      query,
    })
  }

  let request = admin
    .from('store_products')
    .select('*', { count: 'exact' })
    .eq('workshop_id', workshop.id)
    .eq('is_active', true)
    .is('deleted_at', null)

  if (query.category) request = request.eq('category', query.category)
  if (query.featuredOnly !== undefined) {
    request = request.eq('is_featured', query.featuredOnly)
  }
  if (query.q) {
    const term = sanitizeSearch(query.q)
    if (term) {
      request = request.or(
        `name.ilike.%${term}%,sku.ilike.%${term}%,description.ilike.%${term}%`,
      )
    }
  }
  if (query.fitment) {
    const fitment = sanitizeSearch(query.fitment)
    if (fitment) request = request.ilike('fitment_notes', `%${fitment}%`)
  }

  const start = (query.page - 1) * query.pageSize
  const { data: products, count, error: productError } = await request
    .order('is_featured', { ascending: false })
    .order('name', { ascending: true })
    .range(start, start + query.pageSize - 1)

  if (productError) throw productError

  const { data: categoryRows, error: categoryError } = await admin
    .from('store_products')
    .select('category')
    .eq('workshop_id', workshop.id)
    .eq('is_active', true)
    .is('deleted_at', null)

  if (categoryError) throw categoryError

  const vat = settings.is_vat_registered
    ? {
        isRegistered: true as const,
        rateBps: 1500 as const,
        vatNumber: settings.vat_number,
      }
    : {
        isRegistered: false as const,
        rateBps: 0 as const,
        vatNumber: null,
      }

  return publicStorefrontSchema.parse({
    workshop: workshopDto,
    storeEnabled: true,
    checkoutEnabled: settings.checkout_enabled,
    vat,
    pickup: {
      address: settings.address ?? '',
      businessHours: settings.business_hours ?? '',
      pickupInstructions: settings.store_pickup_instructions ?? '',
      returnPolicy: settings.store_return_policy ?? '',
    },
    items: (products ?? []).map(mapPublicProduct),
    categories: [...new Set((categoryRows ?? []).map((row) => row.category))].sort(),
    page: query.page,
    pageSize: query.pageSize,
    total: count ?? 0,
    hasNextPage: start + query.pageSize < (count ?? 0),
  })
}
