import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  databaseQuery,
  makeTestSchemaName,
  quoteLiteral,
} from './helpers/management-sql'

const schema = makeTestSchemaName()
const migrationDir = resolve(process.cwd(), 'supabase', 'migrations')

type JsonObject = Record<string, unknown>

function transformMigration(sql: string): string {
  return sql
    .replace(/^\s*(begin|commit);\s*$/gim, '')
    .replaceAll('= pg_catalog, public', `= pg_catalog, ${schema}`)
    .replaceAll("'public'", quoteLiteral(schema))
    .replaceAll('public.', `${schema}.`)
    .replaceAll('auth.users', `${schema}.auth_users`)
    .replaceAll('auth.role()', `${schema}.auth_role()`)
    .replaceAll('auth.uid()', `${schema}.auth_uid()`)
}

async function seedWorkshop(options?: {
  stockQty?: number
  vatRegistered?: boolean
  productCount?: number
}) {
  const workshopId = randomUUID()
  const customerAuthUserId = randomUUID()
  const productIds = Array.from(
    { length: options?.productCount ?? 1 },
    () => randomUUID(),
  )
  const vatRegistered = options?.vatRegistered ?? true
  const stockQty = options?.stockQty ?? 5
  const merchantId = '10000100'

  await databaseQuery(`
    insert into ${schema}.auth_users (id) values (${quoteLiteral(customerAuthUserId)});
    insert into ${schema}.workshops (id, name, slug, status)
      values (${quoteLiteral(workshopId)}, 'Test Workshop', ${quoteLiteral(`test-${workshopId.slice(0, 8)}`)}, 'active');
    insert into ${schema}.business_settings (
      workshop_id, site_name, company_name, address, business_hours,
      vat_number, is_vat_registered, vat_rate_bps, store_enabled,
      checkout_enabled, payfast_active_mode, store_pickup_instructions,
      store_return_policy, bank_name, account_holder, account_number, branch_code
    ) values (
      ${quoteLiteral(workshopId)},
      'Test Workshop',
      'Test Workshop Ltd',
      '1 Test Road, Johannesburg',
      'Mon-Fri 08:00-17:00',
      ${vatRegistered ? quoteLiteral('4123456789') : 'null'},
      ${vatRegistered},
      ${vatRegistered ? 1500 : 0},
      true,
      true,
      'sandbox',
      'Bring your order number to reception.',
      'Returns are handled directly with the workshop.',
      'Test Bank',
      'Test Holder',
      '123456789',
      '250655'
    );
    insert into ${schema}.workshop_payment_configs (
      workshop_id, mode, merchant_id, encrypted_merchant_key,
      encrypted_passphrase, verified_at
    ) values (
      ${quoteLiteral(workshopId)}, 'sandbox', ${quoteLiteral(merchantId)},
      'v1:test:test:test', 'v1:test:test:test', now()
    );
  `)

  for (let index = 0; index < productIds.length; index += 1) {
    await databaseQuery(`
      insert into ${schema}.store_products (
        id, workshop_id, sku, name, slug, category, price_cents, stock_qty
      ) values (
        ${quoteLiteral(productIds[index])},
        ${quoteLiteral(workshopId)},
        ${quoteLiteral(`SKU-${index + 1}-${workshopId.slice(0, 6)}`)},
        ${quoteLiteral(`Test Part ${index + 1}`)},
        ${quoteLiteral(`test-part-${index + 1}-${workshopId.slice(0, 6)}`)},
        'Parts',
        ${index === 0 ? 10000 : 25000},
        ${stockQty}
      );
    `)
  }

  return {
    workshopId,
    customerAuthUserId,
    productIds,
    merchantId,
  }
}

async function createCheckout(options: {
  workshopId: string
  items: Array<{ productId: string; quantity: number }>
  idempotencyKey?: string
  requestHash?: string
}): Promise<JsonObject> {
  const idempotencyKey = options.idempotencyKey ?? randomUUID()
  const requestHash = options.requestHash ?? 'a'.repeat(64)
  const items = JSON.stringify(
    options.items.map((item) => ({
      product_id: item.productId,
      quantity: item.quantity,
    })),
  ).replaceAll("'", "''")

  const [row] = await databaseQuery<{ result: JsonObject }>(`
    select ${schema}.create_store_checkout(
      ${quoteLiteral(options.workshopId)},
      ${quoteLiteral(items)}::jsonb,
      'Test Buyer',
      '0821234567',
      'buyer@example.co.za',
      null,
      ${quoteLiteral(idempotencyKey)},
      ${quoteLiteral(requestHash)},
      decode(repeat('ab', 32), 'hex')
    ) as result;
  `)

  return row.result
}

async function confirmPayment(options: {
  workshopId: string
  attemptId: string
  merchantId: string
  amountCents: number
  pfPaymentId?: string
  eventFingerprint?: string
  paymentStatus?: string
}): Promise<JsonObject> {
  const pfPaymentId = options.pfPaymentId ?? String(Date.now())
  const eventFingerprint = options.eventFingerprint ?? randomUUID()

  const [row] = await databaseQuery<{ result: JsonObject }>(`
    select ${schema}.confirm_store_order_payment(
      ${quoteLiteral(options.workshopId)},
      ${quoteLiteral(options.attemptId)},
      ${quoteLiteral(pfPaymentId)},
      ${quoteLiteral(options.paymentStatus ?? 'COMPLETE')},
      ${options.amountCents},
      ${quoteLiteral(options.merchantId)},
      ${quoteLiteral(eventFingerprint)},
      ${quoteLiteral('b'.repeat(64))},
      '{}'::jsonb
    ) as result;
  `)

  return row.result
}

async function cancelOrder(options: {
  workshopId: string
  orderId: string
  version?: number
  reason?: string
}) {
  const [row] = await databaseQuery<{ result: JsonObject }>(`
    select ${schema}.cancel_store_order(
      ${quoteLiteral(options.workshopId)},
      ${quoteLiteral(options.orderId)},
      ${options.version ?? 1},
      ${quoteLiteral(options.reason ?? 'Customer requested cancellation')},
      null
    ) as result;
  `)
  return row.result
}

async function productStock(productId: string): Promise<number> {
  const [row] = await databaseQuery<{ stock_qty: number }>(`
    select stock_qty from ${schema}.store_products
    where id = ${quoteLiteral(productId)};
  `)
  return Number(row.stock_qty)
}

async function orderState(orderId: string) {
  const [row] = await databaseQuery<{
    payment_status: string
    fulfillment_status: string
    needs_admin_attention: boolean
    attention_reason: string | null
    version: number
  }>(`
    select payment_status, fulfillment_status, needs_admin_attention,
           attention_reason, version
    from ${schema}.store_orders
    where id = ${quoteLiteral(orderId)};
  `)
  return row
}

beforeAll(async () => {
  const stubs = `
    create schema ${schema};
    grant usage on schema ${schema} to anon, authenticated, service_role;

    create table ${schema}.auth_users (
      id uuid primary key,
      raw_user_meta_data jsonb not null default '{}'::jsonb
    );

    create table ${schema}.workshops (
      id uuid primary key,
      name text not null,
      slug text not null,
      status text not null default 'active',
      created_at timestamptz not null default now()
    );

    create table ${schema}.profiles (
      id uuid primary key,
      full_name text,
      role text not null default 'client',
      workshop_id uuid references ${schema}.workshops(id),
      created_at timestamptz default now(),
      updated_at timestamptz default now()
    );
    alter table ${schema}.profiles enable row level security;
    grant select, insert, update, delete on ${schema}.profiles to authenticated;

    create table ${schema}.business_settings (
      workshop_id uuid primary key references ${schema}.workshops(id),
      primary_color text,
      accent_color text,
      favicon_url text,
      notification_email boolean default true,
      notification_push boolean default true,
      notification_whatsapp boolean default false,
      whatsapp_auto_reply text,
      whatsapp_business_only boolean default false,
      email_display_name text,
      email_reply_to text,
      smtp_note text,
      site_name text,
      phone text,
      whatsapp_number text,
      city text,
      region text,
      country text,
      currency text,
      hero_title text,
      hero_description text,
      hero_image_url text,
      contact_email text,
      document_footer text,
      business_hours text,
      social_links jsonb default '[]'::jsonb,
      years_experience text,
      specializations text[],
      service_radius text,
      business_type text,
      experience_tagline text,
      service_tagline text,
      response_time text,
      nav_links jsonb default '[]'::jsonb,
      footer_show_social boolean default true,
      footer_show_email boolean default true,
      footer_show_company_reg boolean default true,
      og_image_url text,
      font_family text,
      home_page_content jsonb,
      company_name text,
      logo_url text,
      address text,
      vat_number text,
      registration_number text,
      bank_name text,
      account_holder text,
      account_number text,
      branch_code text,
      terms_conditions text,
      hourly_rate numeric,
      callout_fee numeric,
      diagnostic_fee numeric,
      default_deposit_percent numeric,
      primary_text_color text,
      secondary_text_color text,
      heading_color text,
      subtext_color text,
      hero_bg_color text,
      hero_text_color text,
      created_at timestamptz default now(),
      updated_at timestamptz default now()
    );

    create function ${schema}.auth_jwt()
    returns jsonb language sql stable as $$
      select coalesce(
        nullif(current_setting('request.jwt.claims', true), '')::jsonb,
        '{}'::jsonb
      )
    $$;

    create function ${schema}.auth_role()
    returns text language sql stable as $$
      select coalesce(
        nullif(current_setting('request.jwt.claim.role', true), ''),
        'authenticated'
      )
    $$;

    create function ${schema}.auth_uid()
    returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;

    create function ${schema}.current_workshop_id()
    returns uuid language sql stable as $$
      select nullif(
        ${schema}.auth_jwt()->'app_metadata'->>'workshop_id',
        ''
      )::uuid
    $$;

    create function ${schema}.current_user_role()
    returns text language sql stable as $$
      select coalesce(
        nullif(${schema}.auth_jwt()->'app_metadata'->>'role', ''),
        'client'
      )
    $$;

    create function ${schema}.is_super_admin()
    returns boolean language sql stable as $$
      select ${schema}.current_user_role() = 'super_admin'
    $$;

    create function ${schema}.is_admin()
    returns boolean language sql stable as $$
      select ${schema}.current_user_role() = 'admin'
    $$;
  `

  await databaseQuery(stubs)

  const securityMigration = transformMigration(
    readFileSync(
      resolve(migrationDir, '20261204120000_pre_m1_security_hardening.sql'),
      'utf8',
    ),
  )
  const storeMigration = transformMigration(
    readFileSync(
      resolve(migrationDir, '20261204121000_v2_store.sql'),
      'utf8',
    ),
  )

  await databaseQuery(securityMigration)
  await databaseQuery(storeMigration)

  await databaseQuery(`
    create trigger on_auth_user_created
    after insert on ${schema}.auth_users
    for each row execute function ${schema}.handle_new_user();
  `)
}, 120_000)

afterAll(async () => {
  await databaseQuery(`drop schema if exists ${schema} cascade;`)
}, 120_000)

describe.sequential('M1 database integration', () => {
  it('removes banking fields from the public view but keeps private columns', async () => {
    const columns = await databaseQuery<{ column_name: string }>(`
      select column_name
      from information_schema.columns
      where table_schema = ${quoteLiteral(schema)}
        and table_name = 'public_business_settings'
      order by ordinal_position;
    `)
    const names = columns.map((column) => column.column_name)

    expect(names).not.toContain('bank_name')
    expect(names).not.toContain('account_holder')
    expect(names).not.toContain('account_number')
    expect(names).not.toContain('branch_code')
    expect(names).toContain('vat_number')

    const [privateColumn] = await databaseQuery(`
      select 1
      from information_schema.columns
      where table_schema = ${quoteLiteral(schema)}
        and table_name = 'business_settings'
        and column_name = 'account_number';
    `)
    expect(privateColumn).toBeTruthy()
  })

  it('prevents authenticated profile role and workshop escalation', async () => {
    const victim = await seedWorkshop()
    const profileId = randomUUID()

    await databaseQuery(`
      insert into ${schema}.auth_users (id) values (${quoteLiteral(profileId)});
    `)

    await expect(
      databaseQuery(`
        begin;
        alter table ${schema}.profiles disable row level security;
        set local role authenticated;
        select set_config('request.jwt.claim.role', 'authenticated', true);
        select set_config('request.jwt.claim.sub', ${quoteLiteral(profileId)}, true);
        select set_config(
          'request.jwt.claims',
          json_build_object(
            'sub', ${quoteLiteral(profileId)},
            'app_metadata', json_build_object('role', 'client', 'workshop_id', ${quoteLiteral(victim.workshopId)})
          )::text,
          true
        );
        update ${schema}.profiles set role = 'super_admin'
        where id = ${quoteLiteral(profileId)};
        rollback;
      `),
    ).rejects.toThrow(/role can only be changed/)

    await expect(
      databaseQuery(`
        begin;
        alter table ${schema}.profiles disable row level security;
        set local role authenticated;
        select set_config('request.jwt.claim.role', 'authenticated', true);
        select set_config('request.jwt.claim.sub', ${quoteLiteral(profileId)}, true);
        select set_config(
          'request.jwt.claims',
          json_build_object(
            'sub', ${quoteLiteral(profileId)},
            'app_metadata', json_build_object('role', 'client', 'workshop_id', ${quoteLiteral(victim.workshopId)})
          )::text,
          true
        );
        update ${schema}.profiles
        set workshop_id = ${quoteLiteral(randomUUID())}
        where id = ${quoteLiteral(profileId)};
        rollback;
      `),
    ).rejects.toThrow(/workshop can only be changed/)
  })

  it('forces signup metadata attempts to a client without workshop assignment', async () => {
    const profileId = randomUUID()
    const attackerWorkshop = await seedWorkshop()

    await databaseQuery(`
      insert into ${schema}.auth_users (id, raw_user_meta_data)
      values (
        ${quoteLiteral(profileId)},
        jsonb_build_object(
          'role', 'super_admin',
          'workshop_id', ${quoteLiteral(attackerWorkshop.workshopId)}
        )
      );
    `)

    const [profile] = await databaseQuery<{ role: string; workshop_id: string | null }>(`
      select role, workshop_id
      from ${schema}.profiles
      where id = ${quoteLiteral(profileId)};
    `)

    expect(profile.role).toBe('client')
    expect(profile.workshop_id).toBeNull()

    await expect(
      databaseQuery(`
        begin;
        set local role authenticated;
        select set_config('request.jwt.claim.role', 'authenticated', true);
        select set_config('request.jwt.claim.sub', ${quoteLiteral(profileId)}, true);
        select set_config(
          'request.jwt.claims',
          json_build_object(
            'sub', ${quoteLiteral(profileId)},
            'app_metadata', json_build_object('role', 'authenticated')
          )::text,
          true
        );
        insert into ${schema}.profiles (id, full_name, role, workshop_id)
        values (${quoteLiteral(profileId)}, 'Escalation Attempt', 'super_admin', ${quoteLiteral(attackerWorkshop.workshopId)});
        rollback;
      `),
    ).rejects.toThrow(/row-level security policy/)
  })

  it('denies direct store table access and store RPC execution to browser roles', async () => {
    const [privileges] = await databaseQuery<{
      authenticated_product_select: boolean
      anon_product_select: boolean
      authenticated_checkout_execute: boolean
      service_checkout_execute: boolean
    }>(`
      select
        has_table_privilege('authenticated', ${quoteLiteral(`${schema}.store_products`)}, 'SELECT') as authenticated_product_select,
        has_table_privilege('anon', ${quoteLiteral(`${schema}.store_products`)}, 'SELECT') as anon_product_select,
        has_function_privilege(
          'authenticated',
          ${quoteLiteral(`${schema}.create_store_checkout(uuid,jsonb,text,text,text,text,text,text,bytea)`)},
          'EXECUTE'
        ) as authenticated_checkout_execute,
        has_function_privilege(
          'service_role',
          ${quoteLiteral(`${schema}.create_store_checkout(uuid,jsonb,text,text,text,text,text,text,bytea)`)},
          'EXECUTE'
        ) as service_checkout_execute;
    `)

    expect(privileges.authenticated_product_select).toBe(false)
    expect(privileges.anon_product_select).toBe(false)
    expect(privileges.authenticated_checkout_execute).toBe(false)
    expect(privileges.service_checkout_execute).toBe(true)
  })

  it('hardens SECURITY DEFINER functions with an explicit search path', async () => {
    const functions = await databaseQuery<{
      proname: string
      prosecdef: boolean
      proconfig: string[] | null
    }>(`
      select p.proname, p.prosecdef, p.proconfig
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = ${quoteLiteral(schema)}
        and p.proname in ('handle_new_user', 'create_store_checkout', 'confirm_store_order_payment');
    `)

    for (const fn of functions) {
      expect(fn.prosecdef).toBe(true)
      expect(fn.proconfig?.some((setting) => setting.startsWith('search_path='))).toBe(true)
    }
  })

  it('creates an order and validates stock without decrementing it', async () => {
    const seeded = await seedWorkshop({ stockQty: 3 })
    const checkout = await createCheckout({
      workshopId: seeded.workshopId,
      items: [{ productId: seeded.productIds[0], quantity: 2 }],
    })

    expect(checkout.ok).toBe(true)
    expect(checkout.amount_cents).toBe(20000)
    expect(await productStock(seeded.productIds[0])).toBe(3)

    const [item] = await databaseQuery<{
      unit_price_cents: number
      quantity: number
      line_total_cents: number
    }>(`
      select unit_price_cents, quantity, line_total_cents
      from ${schema}.store_order_items
      where order_id = ${quoteLiteral(String(checkout.order_id))};
    `)
    expect(item.unit_price_cents).toBe(10000)
    expect(item.quantity).toBe(2)
    expect(item.line_total_cents).toBe(20000)
  })

  it('rejects checkout when quantity exceeds stock or product belongs to another tenant', async () => {
    const owned = await seedWorkshop({ stockQty: 1 })
    const other = await seedWorkshop({ stockQty: 5 })

    await expect(
      createCheckout({
        workshopId: owned.workshopId,
        items: [{ productId: owned.productIds[0], quantity: 2 }],
      }),
    ).rejects.toThrow(/insufficient_stock/)

    await expect(
      createCheckout({
        workshopId: owned.workshopId,
        items: [{ productId: other.productIds[0], quantity: 1 }],
      }),
    ).rejects.toThrow(/product_unavailable/)
  })

  it('creates idempotent checkout responses and rejects key reuse with a different payload', async () => {
    const seeded = await seedWorkshop({ stockQty: 5 })
    const idempotencyKey = randomUUID()
    const requestHash = 'c'.repeat(64)

    const first = await createCheckout({
      workshopId: seeded.workshopId,
      items: [{ productId: seeded.productIds[0], quantity: 1 }],
      idempotencyKey,
      requestHash,
    })
    const second = await createCheckout({
      workshopId: seeded.workshopId,
      items: [{ productId: seeded.productIds[0], quantity: 1 }],
      idempotencyKey,
      requestHash,
    })
    const conflict = await createCheckout({
      workshopId: seeded.workshopId,
      items: [{ productId: seeded.productIds[0], quantity: 2 }],
      idempotencyKey,
      requestHash: 'd'.repeat(64),
    })

    expect(second.order_id).toBe(first.order_id)
    expect(second.attempt_id).toBe(first.attempt_id)
    expect(conflict).toEqual({ ok: false, reason: 'idempotency_conflict' })
  })

  it('decrements stock exactly once for a valid payment and writes one outbox row', async () => {
    const seeded = await seedWorkshop({ stockQty: 5 })
    const checkout = await createCheckout({
      workshopId: seeded.workshopId,
      items: [{ productId: seeded.productIds[0], quantity: 2 }],
    })

    const eventFingerprint = randomUUID()
    const pfPaymentId = String(Date.now())
    const result = await confirmPayment({
      workshopId: seeded.workshopId,
      attemptId: String(checkout.attempt_id),
      merchantId: seeded.merchantId,
      amountCents: 20000,
      pfPaymentId,
      eventFingerprint,
    })

    expect(result.outcome).toBe('processed')
    expect(await productStock(seeded.productIds[0])).toBe(3)

    const duplicate = await confirmPayment({
      workshopId: seeded.workshopId,
      attemptId: String(checkout.attempt_id),
      merchantId: seeded.merchantId,
      amountCents: 20000,
      pfPaymentId,
      eventFingerprint,
    })
    const samePaymentNewEvent = await confirmPayment({
      workshopId: seeded.workshopId,
      attemptId: String(checkout.attempt_id),
      merchantId: seeded.merchantId,
      amountCents: 20000,
      pfPaymentId,
    })

    expect(duplicate.outcome).toBe('duplicate')
    expect(samePaymentNewEvent.outcome).toBe('duplicate')
    expect(await productStock(seeded.productIds[0])).toBe(3)

    const [outbox] = await databaseQuery<{ count: number }>(`
      select count(*)::int as count
      from ${schema}.store_notification_outbox
      where order_id = ${quoteLiteral(String(checkout.order_id))}
        and event_type = 'order_paid';
    `)
    expect(outbox.count).toBe(1)
  })

  it('returns payment review without decrementing stock on amount mismatch', async () => {
    const seeded = await seedWorkshop({ stockQty: 5 })
    const checkout = await createCheckout({
      workshopId: seeded.workshopId,
      items: [{ productId: seeded.productIds[0], quantity: 1 }],
    })

    const result = await confirmPayment({
      workshopId: seeded.workshopId,
      attemptId: String(checkout.attempt_id),
      merchantId: seeded.merchantId,
      amountCents: 9999,
    })
    const state = await orderState(String(checkout.order_id))

    expect(result.outcome).toBe('payment_review_required')
    expect(state.payment_status).toBe('payment_review_required')
    expect(state.needs_admin_attention).toBe(true)
    expect(await productStock(seeded.productIds[0])).toBe(5)
  })

  it('returns review without decrementing stock for a late payment after cancellation', async () => {
    const seeded = await seedWorkshop({ stockQty: 5 })
    const checkout = await createCheckout({
      workshopId: seeded.workshopId,
      items: [{ productId: seeded.productIds[0], quantity: 1 }],
    })

    const cancelled = await cancelOrder({
      workshopId: seeded.workshopId,
      orderId: String(checkout.order_id),
    })
    const result = await confirmPayment({
      workshopId: seeded.workshopId,
      attemptId: String(checkout.attempt_id),
      merchantId: seeded.merchantId,
      amountCents: 10000,
    })
    const state = await orderState(String(checkout.order_id))

    expect(cancelled.ok).toBe(true)
    expect(result.outcome).toBe('payment_review_required')
    expect(state.needs_admin_attention).toBe(true)
    expect(state.attention_reason).toContain('late_payment')
    expect(await productStock(seeded.productIds[0])).toBe(5)
  })

  it('flags the second concurrent buyer after the last unit is oversold', async () => {
    const seeded = await seedWorkshop({ stockQty: 1 })
    const first = await createCheckout({
      workshopId: seeded.workshopId,
      items: [{ productId: seeded.productIds[0], quantity: 1 }],
    })
    const second = await createCheckout({
      workshopId: seeded.workshopId,
      items: [{ productId: seeded.productIds[0], quantity: 1 }],
    })

    const [firstResult, secondResult] = await Promise.all([
      confirmPayment({
        workshopId: seeded.workshopId,
        attemptId: String(first.attempt_id),
        merchantId: seeded.merchantId,
        amountCents: 10000,
        pfPaymentId: `oversell-first-${Date.now()}`,
      }),
      confirmPayment({
        workshopId: seeded.workshopId,
        attemptId: String(second.attempt_id),
        merchantId: seeded.merchantId,
        amountCents: 10000,
        pfPaymentId: `oversell-second-${Date.now()}`,
      }),
    ])

    expect(firstResult.outcome).toBe('processed')
    expect(secondResult.outcome).toBe('processed')
    expect(await productStock(seeded.productIds[0])).toBe(0)

    const firstState = await orderState(String(first.order_id))
    const secondState = await orderState(String(second.order_id))
    expect([firstState, secondState].some((state) => state.needs_admin_attention)).toBe(
      true,
    )
    const flaggedState = firstState.needs_admin_attention ? firstState : secondState
    expect(flaggedState.attention_reason).toContain('Oversold')
  })

  it('handles concurrent multi-item confirmations without deadlock and decrements deterministically', async () => {
    const seeded = await seedWorkshop({ stockQty: 5, productCount: 2 })
    const first = await createCheckout({
      workshopId: seeded.workshopId,
      items: [
        { productId: seeded.productIds[0], quantity: 1 },
        { productId: seeded.productIds[1], quantity: 1 },
      ],
    })
    const second = await createCheckout({
      workshopId: seeded.workshopId,
      items: [
        { productId: seeded.productIds[1], quantity: 1 },
        { productId: seeded.productIds[0], quantity: 1 },
      ],
    })

    const results = await Promise.all([
      confirmPayment({
        workshopId: seeded.workshopId,
        attemptId: String(first.attempt_id),
        merchantId: seeded.merchantId,
        amountCents: 35000,
      }),
      confirmPayment({
        workshopId: seeded.workshopId,
        attemptId: String(second.attempt_id),
        merchantId: seeded.merchantId,
        amountCents: 35000,
      }),
    ])

    expect(results.every((result) => result.outcome === 'processed')).toBe(true)
    expect(await productStock(seeded.productIds[0])).toBe(3)
    expect(await productStock(seeded.productIds[1])).toBe(3)
  })

  it('denies payment and fulfilment RPC access across tenants', async () => {
    const owner = await seedWorkshop({ stockQty: 5 })
    const other = await seedWorkshop({ stockQty: 5 })
    const checkout = await createCheckout({
      workshopId: owner.workshopId,
      items: [{ productId: owner.productIds[0], quantity: 1 }],
    })

    const wrongTenantPayment = await confirmPayment({
      workshopId: other.workshopId,
      attemptId: String(checkout.attempt_id),
      merchantId: other.merchantId,
      amountCents: 10000,
      pfPaymentId: `wrong-tenant-${Date.now()}`,
    })
    expect(wrongTenantPayment).toEqual({
      ok: false,
      outcome: 'rejected',
      reason: 'attempt_not_found',
    })

    const [wrongTenantFulfilment] = await databaseQuery<{ result: JsonObject }>(`
      select ${schema}.transition_store_order_fulfillment(
        ${quoteLiteral(other.workshopId)},
        ${quoteLiteral(String(checkout.order_id))},
        'not_ready', 'preparing', 1, null, null
      ) as result;
    `)
    expect(wrongTenantFulfilment.result.reason).toBe('order_not_found')
    expect(await productStock(owner.productIds[0])).toBe(5)
  })

  it('enforces fulfilment transition and version guards', async () => {
    const seeded = await seedWorkshop({ stockQty: 2 })
    const checkout = await createCheckout({
      workshopId: seeded.workshopId,
      items: [{ productId: seeded.productIds[0], quantity: 1 }],
    })
    await confirmPayment({
      workshopId: seeded.workshopId,
      attemptId: String(checkout.attempt_id),
      merchantId: seeded.merchantId,
      amountCents: 10000,
    })

    const [preparing] = await databaseQuery<{ result: JsonObject }>(`
      select ${schema}.transition_store_order_fulfillment(
        ${quoteLiteral(seeded.workshopId)},
        ${quoteLiteral(String(checkout.order_id))},
        'not_ready', 'preparing', 2, null, null
      ) as result;
    `)
    expect(preparing.result.ok).toBe(true)

    const [stale] = await databaseQuery<{ result: JsonObject }>(`
      select ${schema}.transition_store_order_fulfillment(
        ${quoteLiteral(seeded.workshopId)},
        ${quoteLiteral(String(checkout.order_id))},
        'preparing', 'ready_for_pickup', 2, null, null
      ) as result;
    `)
    expect(stale.result.reason).toBe('version_conflict')

    const [ready] = await databaseQuery<{ result: JsonObject }>(`
      select ${schema}.transition_store_order_fulfillment(
        ${quoteLiteral(seeded.workshopId)},
        ${quoteLiteral(String(checkout.order_id))},
        'preparing', 'ready_for_pickup', 3, null, 'Bagged and labelled'
      ) as result;
    `)
    expect(ready.result.ok).toBe(true)

    const [outbox] = await databaseQuery<{ count: number }>(`
      select count(*)::int as count
      from ${schema}.store_notification_outbox
      where order_id = ${quoteLiteral(String(checkout.order_id))}
        and event_type = 'order_ready_for_pickup';
    `)
    expect(outbox.count).toBe(1)
  })

  it('adjusts stock atomically and records inventory history', async () => {
    const seeded = await seedWorkshop({ stockQty: 4 })
    const [adjusted] = await databaseQuery<{ result: JsonObject }>(`
      select ${schema}.adjust_store_product_stock(
        ${quoteLiteral(seeded.workshopId)},
        ${quoteLiteral(seeded.productIds[0])},
        -2, 'Damaged during handling', 4, null
      ) as result;
    `)
    expect(adjusted.result).toEqual({ ok: true, stock_qty: 2 })

    const [conflict] = await databaseQuery<{ result: JsonObject }>(`
      select ${schema}.adjust_store_product_stock(
        ${quoteLiteral(seeded.workshopId)},
        ${quoteLiteral(seeded.productIds[0])},
        1, 'Cycle count', 4, null
      ) as result;
    `)
    expect(conflict.result.reason).toBe('stock_conflict')

    const [event] = await databaseQuery<{
      delta: number
      previous_stock_qty: number
      new_stock_qty: number
    }>(`
      select delta, previous_stock_qty, new_stock_qty
      from ${schema}.store_inventory_events
      where product_id = ${quoteLiteral(seeded.productIds[0])}
      order by created_at desc
      limit 1;
    `)
    expect(event).toEqual({ delta: -2, previous_stock_qty: 4, new_stock_qty: 2 })
  })
})
