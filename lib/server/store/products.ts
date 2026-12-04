import { randomUUID } from 'node:crypto'
import {
  adminProductListSchema,
  adminProductSchema,
  stockAdjustmentResultSchema,
  type AdminProductDTO,
  type AdminProductListDTO,
  type AdminProductListQuery,
  type InventoryEventDTO,
  type ProductInput,
  type ProductPatch,
  type StockAdjustmentInput,
} from '@/lib/contracts/store'
import type { StoreAdminContext } from '@/lib/server/store/admin-auth'
import { StoreDomainError } from '@/lib/server/store/errors'
import type { Tables, TablesInsert, TablesUpdate } from '@/types/database'

type ProductRow = Tables<'store_products'>
type InventoryRow = Tables<'store_inventory_events'>

function mapProduct(row: ProductRow): AdminProductDTO {
  return adminProductSchema.parse({
    id: row.id,
    workshopId: row.workshop_id,
    slug: row.slug,
    sku: row.sku,
    name: row.name,
    category: row.category,
    description: row.description,
    fitmentNotes: row.fitment_notes,
    imageUrl: row.image_url,
    priceCents: Number(row.price_cents),
    stockQty: row.stock_qty,
    isFeatured: row.is_featured,
    lowStockThreshold: row.low_stock_threshold,
    isActive: row.is_active,
    deletedAt: row.deleted_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  })
}

function mapInventoryEvent(row: InventoryRow): InventoryEventDTO {
  return {
    id: row.id,
    productId: row.product_id,
    orderId: row.order_id,
    delta: row.delta,
    previousStockQty: row.previous_stock_qty,
    newStockQty: row.new_stock_qty,
    reason: row.reason,
    actorUserId: row.actor_user_id,
    createdAt: row.created_at,
  }
}

function sanitizeSearch(value: string): string {
  return value.replace(/[,%()]/g, ' ').trim()
}

export async function listAdminProducts(
  context: StoreAdminContext,
  query: AdminProductListQuery,
): Promise<AdminProductListDTO> {
  let request = context.admin
    .from('store_products')
    .select('*')
    .eq('workshop_id', context.workshopId)
    .is('deleted_at', null)

  if (query.category) request = request.eq('category', query.category)
  if (query.active !== undefined) {
    request = request.eq('is_active', query.active === 'true')
  }
  if (query.q) {
    const term = sanitizeSearch(query.q)
    if (term) {
      request = request.or(
        `name.ilike.%${term}%,sku.ilike.%${term}%,fitment_notes.ilike.%${term}%`,
      )
    }
  }

  const { data, error } = await request.order('updated_at', { ascending: false })
  if (error) throw error

  let rows = data ?? []
  if (query.lowStock === 'true') {
    rows = rows.filter((row) => row.stock_qty <= row.low_stock_threshold)
  }

  const total = rows.length
  const start = (query.page - 1) * query.pageSize

  return adminProductListSchema.parse({
    items: rows.slice(start, start + query.pageSize).map(mapProduct),
    page: query.page,
    pageSize: query.pageSize,
    total,
    hasNextPage: start + query.pageSize < total,
  })
}

function productInsert(
  context: StoreAdminContext,
  input: ProductInput,
): TablesInsert<'store_products'> {
  return {
    workshop_id: context.workshopId,
    slug: input.slug,
    sku: input.sku,
    name: input.name,
    category: input.category,
    description: input.description ?? null,
    fitment_notes: input.fitmentNotes ?? null,
    image_url: input.imageUrl ?? null,
    price_cents: input.priceCents,
    stock_qty: input.stockQty,
    low_stock_threshold: input.lowStockThreshold,
    is_active: input.isActive,
    is_featured: input.isFeatured,
    created_by: context.userId,
    updated_by: context.userId,
  }
}

export async function createAdminProduct(
  context: StoreAdminContext,
  input: ProductInput,
): Promise<AdminProductDTO> {
  const { data, error } = await context.admin
    .from('store_products')
    .insert(productInsert(context, input))
    .select('*')
    .single()

  if (error?.code === '23505') {
    throw new StoreDomainError(
      'CONFLICT',
      'A product with this SKU or slug already exists.',
      409,
    )
  }
  if (error) throw error
  return mapProduct(data)
}

async function getProductRow(
  context: StoreAdminContext,
  productId: string,
): Promise<ProductRow> {
  const { data, error } = await context.admin
    .from('store_products')
    .select('*')
    .eq('id', productId)
    .eq('workshop_id', context.workshopId)
    .is('deleted_at', null)
    .maybeSingle()

  if (error) throw error
  if (!data) {
    throw new StoreDomainError('NOT_FOUND', 'Product not found.', 404)
  }
  return data
}

export async function getAdminProduct(
  context: StoreAdminContext,
  productId: string,
): Promise<AdminProductDTO> {
  return mapProduct(await getProductRow(context, productId))
}

export async function updateAdminProduct(
  context: StoreAdminContext,
  productId: string,
  patch: ProductPatch,
): Promise<AdminProductDTO> {
  if (Object.prototype.hasOwnProperty.call(patch, 'stockQty')) {
    throw new StoreDomainError(
      'VALIDATION_ERROR',
      'Stock quantity must be changed through the stock adjustment endpoint.',
      422,
      { stockQty: ['Use POST /api/admin/store/products/{id}/stock.'] },
    )
  }

  await getProductRow(context, productId)

  const update: TablesUpdate<'store_products'> = {
    updated_by: context.userId,
  }

  if (patch.slug !== undefined) update.slug = patch.slug
  if (patch.sku !== undefined) update.sku = patch.sku
  if (patch.name !== undefined) update.name = patch.name
  if (patch.category !== undefined) update.category = patch.category
  if (patch.description !== undefined) update.description = patch.description
  if (patch.fitmentNotes !== undefined) update.fitment_notes = patch.fitmentNotes
  if (patch.imageUrl !== undefined) update.image_url = patch.imageUrl
  if (patch.priceCents !== undefined) update.price_cents = patch.priceCents
  if (patch.lowStockThreshold !== undefined) {
    update.low_stock_threshold = patch.lowStockThreshold
  }
  if (patch.isActive !== undefined) update.is_active = patch.isActive
  if (patch.isFeatured !== undefined) update.is_featured = patch.isFeatured

  const { data, error } = await context.admin
    .from('store_products')
    .update(update)
    .eq('id', productId)
    .eq('workshop_id', context.workshopId)
    .select('*')
    .single()

  if (error?.code === '23505') {
    throw new StoreDomainError(
      'CONFLICT',
      'A product with this SKU or slug already exists.',
      409,
    )
  }
  if (error) throw error
  return mapProduct(data)
}

export async function softDeleteAdminProduct(
  context: StoreAdminContext,
  productId: string,
): Promise<AdminProductDTO> {
  await getProductRow(context, productId)
  const now = new Date().toISOString()

  const { data, error } = await context.admin
    .from('store_products')
    .update({
      deleted_at: now,
      is_active: false,
      updated_by: context.userId,
    })
    .eq('id', productId)
    .eq('workshop_id', context.workshopId)
    .select('*')
    .single()

  if (error) throw error
  return mapProduct(data)
}

export async function adjustAdminProductStock(
  context: StoreAdminContext,
  productId: string,
  input: StockAdjustmentInput,
) {
  const { data: rpc, error } = await context.admin.rpc(
    'adjust_store_product_stock',
    {
      p_workshop_id: context.workshopId,
      p_product_id: productId,
      p_delta: input.delta,
      p_reason: input.reason,
      p_expected_stock_qty: input.expectedStockQty ?? null,
      p_actor_user_id: context.userId,
    },
  )

  if (error) throw error
  const result = (rpc ?? {}) as Record<string, unknown>

  if (result.ok !== true) {
    const reason = String(result.reason ?? 'stock_adjustment_failed')
    if (reason === 'product_not_found') {
      throw new StoreDomainError('NOT_FOUND', 'Product not found.', 404)
    }
    if (reason === 'stock_conflict') {
      throw new StoreDomainError(
        'CONFLICT',
        'Stock changed since it was loaded.',
        409,
        { expectedStockQty: ['Reload the product and retry.'] },
      )
    }
    throw new StoreDomainError(
      'VALIDATION_ERROR',
      reason === 'insufficient_stock'
        ? 'The adjustment would make stock negative.'
        : 'The stock adjustment is invalid.',
      422,
    )
  }

  const { data: event, error: eventError } = await context.admin
    .from('store_inventory_events')
    .select('*')
    .eq('product_id', productId)
    .eq('workshop_id', context.workshopId)
    .order('created_at', { ascending: false })
    .limit(1)
    .single()

  if (eventError) throw eventError

  return stockAdjustmentResultSchema.parse({
    stockQty: result.stock_qty,
    inventoryEvent: mapInventoryEvent(event),
  })
}

export type ProductImageMime =
  | 'image/jpeg'
  | 'image/png'
  | 'image/webp'

export function validateProductImage(
  buffer: Buffer,
  mime: string,
): { extension: 'jpg' | 'png' | 'webp' } {
  if (buffer.length === 0) {
    throw new StoreDomainError('VALIDATION_ERROR', 'Image file is empty.', 422)
  }
  if (buffer.length > 5 * 1024 * 1024) {
    throw new StoreDomainError(
      'VALIDATION_ERROR',
      'Image exceeds the 5 MB limit.',
      422,
    )
  }

  const isJpeg =
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  const isPng =
    buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    )
  const isWebp =
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'

  if (mime === 'image/jpeg' && isJpeg) return { extension: 'jpg' }
  if (mime === 'image/png' && isPng) return { extension: 'png' }
  if (mime === 'image/webp' && isWebp) return { extension: 'webp' }

  throw new StoreDomainError(
    'VALIDATION_ERROR',
    'Only valid JPEG, PNG or WebP images are accepted.',
    422,
    { file: ['File content must match the declared JPEG, PNG or WebP type.'] },
  )
}

export async function uploadAdminProductImage(
  context: StoreAdminContext,
  buffer: Buffer,
  mime: string,
) {
  const { extension } = validateProductImage(buffer, mime)
  const path = `${context.workshopId}/store-products/${randomUUID()}.${extension}`

  const { error } = await context.admin.storage
    .from('assets')
    .upload(path, buffer, {
      contentType: mime,
      cacheControl: '31536000',
      upsert: false,
    })

  if (error) throw error

  const { data } = context.admin.storage.from('assets').getPublicUrl(path)
  return {
    path,
    publicUrl: data.publicUrl,
  }
}
