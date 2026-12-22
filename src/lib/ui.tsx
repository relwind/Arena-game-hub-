import React, { createContext, useContext, useEffect, useId, useRef, useState } from 'react'
import { sb } from './supabase'

export type Route = { name: string; p?: any }
export const Ctx = createContext<any>(null)
export const useApp = () => useContext(Ctx)

export function errMsg(e: any): string {
  const m: string = (e && (e.message || e.error_description)) || String(e || 'Erreur')
  if (/Database error saving new user/i.test(m)) return "Inscription refusée : pseudo déjà pris ou date de naissance invalide (16 ans minimum)."
  if (/Invalid login credentials/i.test(m)) return 'Email ou mot de passe incorrect.'
  if (/already registered|already been registered/i.test(m)) return 'Cet email a déjà un compte.'
  if (/Email not confirmed/i.test(m)) return "Confirme d'abord ton email (lien reçu par mail)."
  if (/Failed to fetch|NetworkError|Network request failed/i.test(m)) return 'Pas de connexion à internet.'
  if (/rate limit/i.test(m)) return 'Trop de tentatives. Réessaie dans quelques minutes.'
  return m
}

export async function rpc(name: string, args?: any) {
  const { data, error } = await sb.rpc(name, args || {})
  if (error) throw new Error(errMsg(error))
  return data
}

export async function q<T = any>(p: PromiseLike<{ data: T | null; error: any }>): Promise<T> {
  const { data, error } = await p
  if (error) throw new Error(errMsg(error))
  return data as T
}

export const fmt = (d?: string | null) => {
  if (!d) return '–'
  const x = new Date(d)
  const day = x.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })
  return day + ' à ' + x.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
}
export function inTxt(d?: string | null) {
  if (!d) return ''
  const ms = new Date(d).getTime() - Date.now()
  if (ms < 0) return 'En cours'
  const m = Math.round(ms / 60000)
  if (m < 60) return 'Dans ' + Math.max(1, m) + ' min'
  const h = Math.round(m / 60)
  if (h < 24) return 'Dans ' + h + ' h'
  return 'Dans ' + Math.round(h / 24) + ' j'
}
export function leftTxt(d?: string | null) {
  const ms = new Date(d || 0).getTime() - Date.now()
  if (ms <= 0) return ''
  const m = Math.floor(ms / 60000), h = Math.floor(m / 60)
  return 'dans ' + (h ? h + ' h ' : '') + (m % 60) + ' min'
}
export const hhmm = (d?: string | null) => (d ? new Date(d).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '–')

export const FORMATS: Record<string, string> = { elim: 'Élimination directe', rr: 'Championnat', poules: 'Poules + élimination' }
export const PRESETS: Record<string, string> = { c: 'Court · 6 min', s: 'Standard · 10 min', l: 'Long · 15 min' }
export const STATUS: Record<string, [string, string]> = {
  open: ['Inscriptions ouvertes', 'b-ok'],
  closed: ['Inscriptions fermées', 'b-wait'],
  ongoing: ['En cours', 'b-gold'],
  finished: ['Terminé', 'b-wait'],
  cancelled: ['Annulé', 'b-wait'],
}

export function useLoad<T>(fn: () => Promise<T>, deps: any[], pollMs = 0) {
  const [data, setData] = useState<T | null>(null)
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(true)
  const alive = useRef(true)
  const run = async (silent = false) => {
    try {
      if (!silent) setLoading(true)
      const r = await fn()
      if (alive.current) { setData(r); setErr('') }
    } catch (e: any) {
      if (alive.current) setErr(errMsg(e))
    } finally {
      if (alive.current) setLoading(false)
    }
  }
  useEffect(() => {
    alive.current = true
    run()
    const t = pollMs ? setInterval(() => run(true), pollMs) : null
    return () => { alive.current = false; if (t) clearInterval(t) }
    // eslint-disable-next-line
  }, deps)
  return { data, err, loading, reload: () => run(true) }
}

export function Top({ title, back = true, right }: { title: string; back?: boolean; right?: React.ReactNode }) {
  const { nav } = useApp()
  return (
    <div className="top">
      {back && <button className="back" onClick={() => nav.back()} aria-label="Retour">‹</button>}
      <h2>{title}</h2>
      {right}
    </div>
  )
}

export const Spin = ({ text = 'Chargement…' }: { text?: string }) => <div className="spin">{text}</div>
export const ErrBox = ({ text }: { text: string }) => (text ? <div className="err">{text}</div> : null)

export function Logo({ size = 92, glow = true }: { size?: number; glow?: boolean }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '')
  return (
    <svg viewBox="0 0 100 90" width={size} height={size * 0.91} aria-hidden="true"
      className={glow ? 'logo-svg' : undefined} style={{ margin: '0 auto', display: 'block', overflow: 'visible' }}>
      <defs>
        <linearGradient id={`la${uid}`} x1="0%" y1="100%" x2="0%" y2="0%">
          <stop offset="0%" stopColor="#2F7BFF" />
          <stop offset="100%" stopColor="#35D0FF" />
        </linearGradient>
        {/* userSpaceOnUse : le tracé de la barre est une ligne de hauteur nulle (M36 66h28),
            et un dégradé en unités par défaut (objectBoundingBox) sur une bbox dégénérée ne
            s'affiche pas du tout — d'où des coordonnées explicites ici. */}
        <linearGradient id={`lg${uid}`} gradientUnits="userSpaceOnUse" x1="36" y1="66" x2="64" y2="66">
          <stop offset="0%" stopColor="#F5B83D" />
          <stop offset="100%" stopColor="#FFD873" />
        </linearGradient>
      </defs>
      <path d="M50 4 94 84H72L50 40 28 84H6Z" fill={`url(#la${uid})`} />
      <path d="M36 66h28" stroke={`url(#lg${uid})`} strokeWidth="7" strokeLinecap="round" />
    </svg>
  )
}

/** Anneau HUD hexagonal décoratif (repères façon viseur), utilisé derrière le logo sur l'écran
 *  de démarrage et autres grands formats — trop fin pour l'icône de l'app, réservé au "grand". */
export function HudRing({ size = 220 }: { size?: number }) {
  return (
    <svg viewBox="0 0 512 512" width={size} height={size} aria-hidden="true" className="hud-ring">
      <polygon points="256,42 420,136 420,324 256,418 92,324 92,136"
        fill="none" stroke="#35D0FF" strokeWidth="4.5" strokeDasharray="26 14" opacity={0.55} />
      <g stroke="#F5B83D" strokeWidth="5" strokeLinecap="round" opacity={0.85}>
        <line x1="256" y1="42" x2="256" y2="20" />
        <line x1="420" y1="136" x2="440" y2="124" />
        <line x1="420" y1="324" x2="440" y2="336" />
        <line x1="256" y1="418" x2="256" y2="440" />
        <line x1="92" y1="324" x2="72" y2="336" />
        <line x1="92" y1="136" x2="72" y2="124" />
      </g>
    </svg>
  )
}

export function age(dob: string) {
  const d = new Date(dob), n = new Date()
  let a = n.getFullYear() - d.getFullYear()
  const m = n.getMonth() - d.getMonth()
  if (m < 0 || (m === 0 && n.getDate() < d.getDate())) a--
  return a
}

export async function namesOf(ids: (string | null | undefined)[]): Promise<Record<string, string>> {
  const u = Array.from(new Set(ids.filter(Boolean))) as string[]
  if (!u.length) return {}
  const rows = await q<any[]>(sb.from('profiles').select('id,username').in('id', u))
  const o: Record<string, string> = {}
  rows.forEach((r) => (o[r.id] = r.username))
  return o
}

export function GameArt({ size = 54 }: { size?: number }) {
  const uid = useId()
  const bg = `gib${uid}`, stripe = `gis${uid}`
  return (
    <svg viewBox="0 0 54 54" width={size} height={size} style={{ flex: 'none', borderRadius: 12 }} aria-hidden="true">
      <defs>
        <linearGradient id={bg} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#1c2a66" /><stop offset="100%" stopColor="#0E1630" />
        </linearGradient>
        <linearGradient id={stripe} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#F5B83D" /><stop offset="100%" stopColor="#FFD873" />
        </linearGradient>
      </defs>
      <rect width="54" height="54" rx="12" fill={`url(#${bg})`} />
      <path d="M54 0 L54 20 L30 0 Z" fill={`url(#${stripe})`} opacity=".95" />
      <circle cx="23" cy="31" r="13.5" fill="#E8EEFF" />
      <path d="M23 23.5l4.6 3.3-1.8 5.3h-5.6l-1.8-5.3Z" fill="#171a1f" />
      <path d="M23 23.5v-5M27.6 26.8l5.3-1.7M25.8 32.3l3.3 4.7M20.2 32.3l-3.3 4.7M18.4 26.8l-5.3-1.7" stroke="#171a1f" strokeWidth="1.3" strokeLinecap="round" />
      <text x="40" y="47" textAnchor="middle" fontFamily="var(--display)" fontWeight={800} fontSize="7.5" fill="#35D0FF" letterSpacing=".5">eFB</text>
    </svg>
  )
}

export function Av({ name, size = 40, url }: { name?: string; size?: number; url?: string | null }) {
  const h = Array.from(name || '?').reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7)
  return (
    <div className="tile" style={{ width: size, height: size, borderRadius: '50%', fontSize: size * 0.4, background: url ? `center/cover url(${url})` : `linear-gradient(135deg,hsl(${h} 70% 55%),hsl(${(h + 40) % 360} 75% 45%))` }}>
      {url ? '' : (name || '?').slice(0, 1).toUpperCase()}
    </div>
  )
}

// Petit point de présence (en ligne / hors ligne) utilisé dans la messagerie : vert si
// l'utilisateur a l'app ouverte en ce moment (suivi via Supabase Realtime Presence dans
// App.tsx), gris sinon. Ne prétend pas savoir "vu il y a X minutes", juste "ouvert maintenant".
export function OnlineDot({ on, size = 10 }: { on: boolean; size?: number }) {
  return (
    <span
      title={on ? 'En ligne' : 'Hors ligne'}
      style={{
        display: 'inline-block', width: size, height: size, borderRadius: '50%',
        background: on ? '#2ecc71' : 'var(--line)',
        boxShadow: on ? '0 0 0 2px rgba(46,204,113,.25)' : 'none',
        flex: 'none',
      }}
    />
  )
}

export async function openEfootball(toast: (t: string) => void, pkg = 'jp.konami.pesam', label = 'eFootball') {
  try {
    const { AppLauncher } = await import('@capacitor/app-launcher')
    await AppLauncher.openUrl({ url: pkg })
  } catch {
    toast(`Impossible d'ouvrir ${label} : vérifie qu'il est installé.`)
  }
}

// Vérifie qu'un jeu est bien installé avant de proposer la bulle flottante :
// inutile de l'ouvrir si le joueur n'a même pas le jeu sur son téléphone.
// Prend en paramètre l'identifiant de paquet Android du jeu concerné (defaut : eFootball,
// utilisé par les salles amicales, toujours eFootball).
export async function efootballInstalled(pkg = 'jp.konami.pesam'): Promise<boolean> {
  try {
    const { AppLauncher } = await import('@capacitor/app-launcher')
    const r = await AppLauncher.canOpenUrl({ url: pkg })
    return !!r.value
  } catch {
    return true // on ne bloque jamais si la vérification elle-même échoue
  }
}
