import React, { useId } from 'react'
import { sb } from '../lib/supabase'
import { useApp, useLoad, q, Top, Spin, ErrBox } from '../lib/ui'

export const CATS: Record<string, string> = { Mobile: 'Mobile', PC: 'PC', Console: 'Console', Sport: 'Sport' }
export const CAT_ORDER = ['Mobile', 'PC', 'Console', 'Sport']

// Hexagone à encoches repris du HudRing (écran de démarrage) pour unifier les badges de jeux
// avec l'identité HUD d'Arena, plutôt qu'un carré arrondi générique type icône d'app store.
const HEX_PTS = '32,5.25 52.5,17 52.5,40.5 32,52.25 11.5,40.5 11.5,17'
const HEX_TICKS: [number, number, number, number][] = [
  [32, 5.25, 32, 1], [52.5, 17, 56, 15], [52.5, 40.5, 56, 42.5],
  [32, 52.25, 32, 57], [11.5, 40.5, 8, 42.5], [11.5, 17, 8, 15],
]

/** Pictogramme en trait seul par jeu : évoque le genre (casque, flamme, viseur, ballon,
 *  panier, structure, cube) sans jamais reprendre un vrai logo/mascotte. eFootball garde son
 *  illustration existante (ballon + base), simplement posée dans le même cadre que les autres. */
function hexIconInner(id: string, c: string): React.ReactNode {
  switch (id) {
    case 'efb':
      return <>
        <circle cx="32" cy="29" r="8.6" fill="#E8EEFF" />
        <path d="M32 22.3l3.6 2.6-1.4 4.3h-4.4l-1.4-4.3Z" fill="#171a1f" />
        <path d="M32 22.3v-2.6M35.6 24.9l3.6-1.2M34.5 28.8l2.2 3M29.5 28.8l-2.2 3M28.4 24.9l-3.6-1.2" stroke="#171a1f" strokeWidth=".9" />
        <rect x="24" y="40" width="16" height="3.6" rx="1.8" fill={c} />
      </>
    case 'pubgm':
      return <>
        <path d="M32 18c-5 0-8 3.6-8 8v4.4c0 4.2 3.6 7.6 8 7.6s8-3.4 8-7.6V26c0-4.4-3-8-8-8z" fill="none" stroke={c} strokeWidth="1.6" />
        <path d="M24.4 25.5h15.2" stroke={c} strokeWidth="1.6" />
        <path d="M32 33.6v6.4" stroke={c} strokeWidth="1.6" strokeLinecap="round" />
      </>
    case 'freefire':
      return <path d="M32 17c2.2 3.6-1.4 4.6-1.4 7.4a3 3 0 006 0c0-1.4-.7-2.2-.7-3.6 2.2 1.6 3 4.6 3 6.8a6.9 6.9 0 11-13.8 0c0-4.6 4-6.8 6.9-10.6z" fill="none" stroke={c} strokeWidth="1.6" strokeLinejoin="round" />
    case 'codm':
      return <>
        <circle cx="32" cy="29" r="9.5" fill="none" stroke={c} strokeWidth="1.6" />
        <circle cx="32" cy="29" r="2.2" fill={c} />
        <path d="M32 17.5v4M32 36.5v4M17.5 29h4M36.5 29h4" stroke={c} strokeWidth="1.6" strokeLinecap="round" />
      </>
    case 'easfc':
      return <>
        <circle cx="32" cy="29" r="9.5" fill="none" stroke={c} strokeWidth="1.6" />
        <path d="M32 19.5v19M22.5 29h19M25 22.5l14 13M39 22.5l-14 13" stroke={c} strokeWidth="1" opacity=".55" />
        <path d="M32 25.4l2.5 1.8-1 3h-3l-1-3Z" fill={c} />
      </>
    case 'nba2k':
      return <>
        <rect x="21" y="18.5" width="22" height="2.4" rx="1.2" fill={c} />
        <circle cx="32" cy="33" r="7.4" fill="none" stroke={c} strokeWidth="1.6" />
        <path d="M32 25.6v14.8M24.6 33h14.8" stroke={c} strokeWidth="1" opacity=".55" />
      </>
    case 'fortnite':
      return <>
        <path d="M24.5 40V27a7.5 7.5 0 0115 0v13" fill="none" stroke={c} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M20.5 40h23" stroke={c} strokeWidth="1.6" strokeLinecap="round" />
        <path d="M32 19.5v4.5" stroke={c} strokeWidth="1.6" strokeLinecap="round" />
      </>
    case 'minecraft':
      return <>
        <path d="M32 17.5l10.5 6v13L32 42.5 21.5 36.5v-13Z" fill="none" stroke={c} strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M32 17.5v12.5M21.5 23.5L32 30l10.5-6.5" stroke={c} strokeWidth="1.6" />
      </>
    default:
      return <text x="32" y="34" textAnchor="middle" fontFamily="var(--display)" fontWeight={700} fontSize="14" fill={c}>{id.slice(0, 2).toUpperCase()}</text>
  }
}

/** Badge de jeu : cadre hexagonal HUD + pictogramme en trait seul (couleur = accent_color du
 *  jeu), ou l'image officielle si `logo_url` a été renseignée (uniquement par un admin ayant
 *  confirmé une autorisation de l'éditeur). */
export function GameBadge({ game, size = 54 }: { game: { id: string; name: string; accent_color?: string; logo_url?: string | null }; size?: number }) {
  const uid = useId()
  if (game.logo_url) return <img src={game.logo_url} alt={game.name} width={size} height={size} style={{ borderRadius: 12, objectFit: 'cover', flex: 'none' }} />
  const c = game.accent_color || '#2F7BFF'
  const gid = `hx${uid}`
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} style={{ flex: 'none' }} aria-hidden="true">
      <defs>
        <filter id={gid} x="-50%" y="-50%" width="200%" height="200%">
          <feDropShadow dx="0" dy="0" stdDeviation="2.2" floodColor={c} floodOpacity=".65" />
        </filter>
      </defs>
      <polygon points={HEX_PTS} fill="#0E1630" stroke={c} strokeWidth="1.3" opacity=".9" />
      {HEX_TICKS.map(([x1, y1, x2, y2], i) => (
        <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke={c} strokeWidth="1.4" strokeLinecap="round" opacity=".8" />
      ))}
      <g filter={`url(#${gid})`}>{hexIconInner(game.id, c)}</g>
    </svg>
  )
}

const CAT_ICON: Record<string, string> = {
  Mobile: 'M8 3h8a1 1 0 011 1v16a1 1 0 01-1 1H8a1 1 0 01-1-1V4a1 1 0 011-1zM11 19h2',
  PC: 'M4 5h16v10H4zM10 19h4M9 15v4M15 15v4',
  Console: 'M7 9h3M8.5 7.5v3M14 10h.01M17 8h.01M6 7h12l2 10a3 3 0 01-5.2 2L13 17H11l-1.8 2A3 3 0 014 17z',
  Sport: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 3v18M3 12h18',
}

const MODE_LABEL: Record<string, string> = {
  '1v1': '1 contre 1', '2v2': '2 contre 2', squad: 'équipe contre équipe', solo: 'solo', team: 'équipes',
}

export function GameCatalog() {
  const { nav } = useApp()
  const { data, loading, err } = useLoad(async () => q<any[]>(sb.from('games').select('id,name,category,accent_color,logo_url,active').eq('active', true).order('sort_order')), [])
  const byCat = (cat: string) => (data || []).filter((g) => g.category === cat)
  return (
    <section className="screen">
      <Top title="Catalogue des jeux" />
      <ErrBox text={err || ''} />
      {loading && !data ? <Spin /> : (
        <div className="stack">
          {CAT_ORDER.filter((c) => byCat(c).length).map((cat) => (
            <div key={cat}>
              <div className="sec"><h3><svg viewBox="0 0 24 24" style={{ width: 16, height: 16, verticalAlign: -3, marginRight: 6, stroke: 'var(--cyan)', fill: 'none', strokeWidth: 1.8 }}><path d={CAT_ICON[cat]} /></svg>{cat}</h3></div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                {byCat(cat).map((g) => (
                  <button key={g.id} className="card stack" style={{ textAlign: 'left', color: 'var(--text)' }} onClick={() => nav.go('gamedetail', { id: g.id })}>
                    <GameBadge game={g} />
                    <b style={{ fontSize: 13.5 }}>{g.name}</b>
                  </button>
                ))}
              </div>
            </div>
          ))}
          {!data?.length && <div className="card small muted">Aucun jeu disponible pour le moment.</div>}
        </div>
      )}
    </section>
  )
}

export function GameDetail({ id }: { id: string }) {
  const { data, loading, err } = useLoad(async () => q<any>(sb.from('games').select('id,name,category,accent_color,logo_url,active,modes').eq('id', id).single()), [id])
  if (loading && !data) return <section className="screen"><Top title="Jeu" /><Spin /></section>
  if (!data) return <section className="screen"><Top title="Jeu" /><ErrBox text={err || 'Jeu introuvable.'} /></section>
  const modes: string[] = Array.isArray(data.modes) ? data.modes : []
  const modesTxt = modes.map((m) => MODE_LABEL[m] || m).join(', ')
  // Le texte dépend du vrai statut du jeu : un jeu actif a déjà des compétitions jouables
  // (eFootball a en plus les salles amicales entre amis), un jeu inactif ne l'a pas encore.
  // Avant ce correctif, un seul texte générique ("arrivent bientôt") s'affichait pour tous
  // les jeux sans exception, y compris eFootball dont les compétitions marchent déjà.
  let statusTxt: string
  if (!data.active) {
    statusTxt = `Les compétitions, salles et classements pour ${data.name} arrivent bientôt sur Arena.`
  } else if (data.id === 'efb') {
    statusTxt = `${data.name} est jouable sur Arena en compétition organisée (${modesTxt}) et en salle amicale entre amis.`
  } else {
    statusTxt = `${data.name} est jouable sur Arena en compétition organisée (${modesTxt}). Les salles amicales entre amis ne sont pas encore proposées pour ce jeu.`
  }
  return (
    <section className="screen">
      <Top title={data.name} />
      <div className="row" style={{ marginBottom: 16 }}>
        <GameBadge game={data} size={64} />
        <div className="grow"><b style={{ fontSize: 17 }}>{data.name}</b><div className="small muted">{data.category}</div></div>
      </div>
      <div className="card small muted">{statusTxt}</div>
    </section>
  )
}
