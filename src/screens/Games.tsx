import React, { useId } from 'react'
import { sb } from '../lib/supabase'
import { useApp, useLoad, q, Top, Spin, ErrBox, GameArt } from '../lib/ui'

export const CATS: Record<string, string> = { Mobile: 'Mobile', PC: 'PC', Console: 'Console', Sport: 'Sport' }
export const CAT_ORDER = ['Mobile', 'PC', 'Console', 'Sport']

/** Emblème générique (initiales sur fond dégradé coloré par jeu) utilisé tant qu'aucun logo
 *  officiel autorisé n'a été renseigné par un admin. eFootball garde son illustration dédiée
 *  (GameArt) pour rester cohérent avec les écrans existants. */
export function GameBadge({ game, size = 54 }: { game: { id: string; name: string; accent_color?: string; logo_url?: string | null }; size?: number }) {
  const uid = useId()
  if (game.id === 'efb') return <GameArt size={size} />
  if (game.logo_url) return <img src={game.logo_url} alt={game.name} width={size} height={size} style={{ borderRadius: 12, objectFit: 'cover', flex: 'none' }} />
  const c = game.accent_color || '#2F7BFF'
  const initials = game.name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase()
  const gid = `gb${uid}`
  return (
    <svg viewBox="0 0 54 54" width={size} height={size} style={{ flex: 'none', borderRadius: 12 }} aria-hidden="true">
      <defs>
        <linearGradient id={gid} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={c} stopOpacity=".9" /><stop offset="100%" stopColor="#0E1630" />
        </linearGradient>
      </defs>
      <rect width="54" height="54" rx="12" fill={`url(#${gid})`} />
      <text x="27" y="33" textAnchor="middle" fontFamily="var(--display)" fontWeight={800} fontSize="17" fill="#E8EEFF">{initials}</text>
    </svg>
  )
}

const CAT_ICON: Record<string, string> = {
  Mobile: 'M8 3h8a1 1 0 011 1v16a1 1 0 01-1 1H8a1 1 0 01-1-1V4a1 1 0 011-1zM11 19h2',
  PC: 'M4 5h16v10H4zM10 19h4M9 15v4M15 15v4',
  Console: 'M7 9h3M8.5 7.5v3M14 10h.01M17 8h.01M6 7h12l2 10a3 3 0 01-5.2 2L13 17H11l-1.8 2A3 3 0 014 17z',
  Sport: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 3v18M3 12h18',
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
  const { data, loading, err } = useLoad(async () => q<any>(sb.from('games').select('id,name,category,accent_color,logo_url,active').eq('id', id).single()), [id])
  if (loading && !data) return <section className="screen"><Top title="Jeu" /><Spin /></section>
  if (!data) return <section className="screen"><Top title="Jeu" /><ErrBox text={err || 'Jeu introuvable.'} /></section>
  return (
    <section className="screen">
      <Top title={data.name} />
      <div className="row" style={{ marginBottom: 16 }}>
        <GameBadge game={data} size={64} />
        <div className="grow"><b style={{ fontSize: 17 }}>{data.name}</b><div className="small muted">{data.category}</div></div>
      </div>
      <div className="card small muted">
        Les compétitions, salles et classements pour {data.name} arrivent bientôt sur Arena. Pour l'instant, Arena se concentre sur eFootball Mobile en 1v1.
      </div>
    </section>
  )
}
