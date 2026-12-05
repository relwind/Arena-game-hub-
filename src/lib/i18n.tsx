import React, { createContext, useContext, useMemo, useState } from 'react'

export type Lang = 'fr' | 'en'

// Dictionnaire de traduction. Les clés manquantes retombent automatiquement sur le
// texte français donné à t() (voir plus bas), donc un écran pas encore traduit reste
// lisible au lieu de planter ou d'afficher une clé brute.
const DICT: Record<Lang, Record<string, string>> = {
  fr: {},
  en: {
    // Onglets
    'tab.home': 'Home', 'tab.play': 'Play', 'tab.comps': 'Competitions', 'tab.live': 'Live', 'tab.me': 'Profile',
    // Paramètres
    'settings.title': 'Settings', 'settings.account': 'Account', 'settings.notifications': 'Notifications',
    'settings.reminders': 'Match reminders', 'settings.messages': 'Messages', 'settings.lives': 'Lives from players I follow',
    'settings.changePw': 'Change password', 'settings.newPw': 'New password', 'settings.confirmPw': 'Confirm',
    'settings.modify': 'Change', 'settings.help': 'Help and information',
    'settings.helpFaq': 'Help, FAQ and support', 'settings.rules': 'Match rules',
    'settings.terms': 'Terms of use', 'settings.privacy': 'Privacy policy',
    'settings.logout': 'Log out', 'settings.deleteAccount': 'Delete my account',
    'settings.cancel': 'Cancel', 'settings.delete': 'Delete',
    'settings.language': 'Language', 'settings.lang.fr': 'Français', 'settings.lang.en': 'English',
    'settings.version': 'Arena Game Hub · pilot version 0.2',
    // Communs
    'common.join': 'Join', 'common.create': 'Create', 'common.cancel': 'Cancel', 'common.save': 'Save',
    'common.loading': 'Loading…', 'common.free': 'Free', 'common.joined': 'Joined', 'common.cancelled': 'Cancelled',
    // Accueil
    'home.upcoming': 'Upcoming competitions',
  },
}

function interpolate(s: string, vars?: Record<string, string | number>) {
  if (!vars) return s
  return s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? String(vars[k]) : `{${k}}`))
}

const LangCtx = createContext<{ lang: Lang; setLang: (l: Lang) => void }>({ lang: 'fr', setLang: () => {} })

export function LangProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => {
    try { return (localStorage.getItem('arena_lang') as Lang) || 'fr' } catch { return 'fr' }
  })
  const setLang = (l: Lang) => {
    setLangState(l)
    try { localStorage.setItem('arena_lang', l) } catch { /* ignore */ }
  }
  const value = useMemo(() => ({ lang, setLang }), [lang])
  return <LangCtx.Provider value={value}>{children}</LangCtx.Provider>
}

/**
 * useT() renvoie { lang, setLang, t }.
 * t(key, frText, vars?) : cherche `key` dans le dictionnaire de la langue active ;
 * si absent (ou si lang === 'fr'), retombe sur `frText` tel quel. Ça permet de traduire
 * écran par écran sans jamais casser les parties pas encore traduites.
 */
export function useT() {
  const { lang, setLang } = useContext(LangCtx)
  const t = (key: string, frText: string, vars?: Record<string, string | number>) => {
    const s = (lang !== 'fr' && DICT[lang][key]) || frText
    return interpolate(s, vars)
  }
  return { lang, setLang, t }
}
