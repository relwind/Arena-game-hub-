import { createClient } from '@supabase/supabase-js'
import { Browser } from '@capacitor/browser'

// L'URL et la clé publique (publishable) sont faites pour être dans l'application :
// c'est la sécurité côté base (RLS) qui protège les données, pas le secret de cette clé.
export const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string) || 'https://jabjjmdzduvfvtdoaexr.supabase.co'
export const SUPABASE_KEY = (import.meta.env.VITE_SUPABASE_KEY as string) || 'sb_publishable_0XRbe4rR4Q4mb8CZ5HTzxg_Qc9oqclY'
const url = SUPABASE_URL
const key = SUPABASE_KEY

export const sb = createClient(url, key, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, flowType: 'pkce' },
})

// Lien de retour après la connexion Google : un schéma personnalisé (pas une URL https), géré
// par un intent-filter ajouté au projet Android par scripts/android-setup.mjs. App.tsx écoute
// "appUrlOpen" pour ce lien précis et termine la connexion avec exchangeCodeForSession(url).
export const GOOGLE_REDIRECT = 'app.arena.gamehub://login-callback'

/**
 * Lance la connexion Google : Supabase prépare l'URL d'autorisation (sans y rediriger la WebView
 * de l'app, skipBrowserRedirect: true), qu'on ouvre dans le navigateur système. Une fois Google
 * (puis Supabase) redirigés vers GOOGLE_REDIRECT, Android ramène l'app au premier plan et
 * déclenche "appUrlOpen" (voir App.tsx) avec cette URL, qui contient le code à échanger.
 */
export async function signInWithGoogle() {
  const { data, error } = await sb.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: GOOGLE_REDIRECT, skipBrowserRedirect: true },
  })
  if (error) throw error
  if (data?.url) await Browser.open({ url: data.url })
}
