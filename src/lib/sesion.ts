import { createHmac, timingSafeEqual } from 'node:crypto'
import type { AstroCookies } from 'astro'
import { env } from './env'
import { getSupabaseAdmin } from './supabase'

const COOKIE = 'eval_admin'
const DURACION_SEG = 60 * 60 * 8

// La firma incluye el hash de la contraseña vigente: al cambiarla se cierran todas las sesiones abiertas.
function firmar(expira: number, passwordHash: string): Buffer {
  const clave = env('SUPABASE_SERVICE_ROLE_KEY')
  if (!clave) throw new Error('SUPABASE_SERVICE_ROLE_KEY no configurada')
  return createHmac('sha256', clave).update(`${COOKIE}:v1:${expira}:${passwordHash}`).digest()
}

async function leerPasswordHash(): Promise<string | null> {
  const { data } = await getSupabaseAdmin()
    .from('admin_credenciales')
    .select('password_hash')
    .eq('id', 1)
    .single()
  return data?.password_hash ?? null
}

export function iniciarSesionAdmin(cookies: AstroCookies, passwordHash: string): void {
  const expira = Math.floor(Date.now() / 1000) + DURACION_SEG
  cookies.set(COOKIE, `${expira}.${firmar(expira, passwordHash).toString('hex')}`, {
    httpOnly: true,
    secure: import.meta.env.PROD,
    sameSite: 'strict',
    path: '/',
    maxAge: DURACION_SEG
  })
}

export async function esAdmin(cookies: AstroCookies): Promise<boolean> {
  const partes = /^(\d{1,12})\.([0-9a-f]{64})$/.exec(cookies.get(COOKIE)?.value ?? '')
  if (!partes) return false

  const expira = Number(partes[1])
  if (expira <= Date.now() / 1000) return false

  const passwordHash = await leerPasswordHash()
  if (!passwordHash) return false
  return timingSafeEqual(Buffer.from(partes[2], 'hex'), firmar(expira, passwordHash))
}

export function noAutorizado(): Response {
  return new Response(JSON.stringify({ error: 'No autorizado' }), {
    status: 401,
    headers: { 'Content-Type': 'application/json' }
  })
}
