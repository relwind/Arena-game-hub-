import React, { useState } from 'react'
import { sb } from '../lib/supabase'
import { useApp, useLoad, q, rpc, Top, Spin, ErrBox, errMsg } from '../lib/ui'

const TEAM_STATUS: Record<string, [string, string]> = {
  invited: ['Invitation en attente', 'b-wait'],
  active: ['Membre actif', 'b-ok'],
  declined: ['A refusé', 'b-wait'],
  removed: ['Parti', 'b-wait'],
}

export function MyTeams() {
  const { me, nav, toast } = useApp()
  const [busy, setBusy] = useState(false)
  const { data, loading, reload } = useLoad(async () => {
    const mine = await q<any[]>(sb.from('team_members')
      .select('team_id,status,teams(id,name,status,captain_id,competition_id,size,competitions(name))')
      .eq('user_id', me.id).in('status', ['invited', 'active']))
    return mine.filter((m: any) => m.teams)
  }, [me.id])
  const invites = (data || []).filter((m: any) => m.status === 'invited')
  const teams = (data || []).filter((m: any) => m.status === 'active')

  const respond = async (teamId: string, accept: boolean) => {
    setBusy(true)
    try { await rpc('respond_team_invite', { _team: teamId, _accept: accept }); toast(accept ? 'Invitation acceptée' : 'Invitation refusée'); await reload() }
    catch (e: any) { toast(errMsg(e)) }
    setBusy(false)
  }

  return (
    <section className="screen">
      <Top title="Mes équipes" />
      {loading && !data ? <Spin /> : (
        <div className="stack">
          {!!invites.length && (
            <div className="card stack">
              <b>Invitations</b>
              {invites.map((m: any) => (
                <div key={m.team_id} className="item" style={{ cursor: 'default' }}>
                  <div className="grow"><b>{m.teams.name}</b><div className="small muted">{m.teams.competitions?.name}</div></div>
                  <button className="badge b-ok" style={{ border: 0 }} disabled={busy} onClick={() => respond(m.team_id, true)}>Accepter</button>
                  <button className="badge b-wait" style={{ border: 0 }} disabled={busy} onClick={() => respond(m.team_id, false)}>Refuser</button>
                </div>
              ))}
            </div>
          )}
          {!teams.length && !invites.length && (
            <div className="card small muted">Tu ne fais partie d'aucune équipe pour le moment. Ouvre une compétition en équipe (2v2, squad) pour créer la tienne ou te faire inviter.</div>
          )}
          {!!teams.length && (
            <>
              <div className="sec" style={{ margin: invites.length ? '6px 0 0' : 0 }}><h3>Mes équipes</h3></div>
              {teams.map((m: any) => (
                <button key={m.team_id} className="item" onClick={() => nav.go('teammanage', { id: m.team_id })}>
                  <div className="grow"><b>{m.teams.name}</b><div className="small muted">{m.teams.competitions?.name}</div></div>
                  <span className={'badge ' + (m.teams.status === 'complete' ? 'b-ok' : 'b-gold')}>{m.teams.status === 'complete' ? 'Inscrite' : 'En formation'}</span>
                </button>
              ))}
            </>
          )}
        </div>
      )}
    </section>
  )
}

export function TeamCreate({ comp }: { comp: string }) {
  const { nav, toast } = useApp()
  const [name, setName] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const { data } = useLoad(() => q<any>(sb.from('competitions').select('name,mode').eq('id', comp).single()), [comp])
  const sizeOf: Record<string, number> = { '2v2': 2, squad: 4 }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr('')
    if (name.trim().length < 2) return setErr("Choisis un nom d'équipe.")
    setBusy(true)
    try {
      const id = await rpc('create_team', { _comp: comp, _name: name.trim() })
      toast('Équipe créée')
      nav.replace('teammanage', { id })
    } catch (e: any) { setErr(errMsg(e)) }
    setBusy(false)
  }

  return (
    <section className="screen">
      <Top title="Créer mon équipe" />
      <form className="stack" onSubmit={submit} noValidate>
        {data && (
          <div className="card small muted">
            Pour « {data.name} », format {data.mode}{sizeOf[data.mode] ? ` (${sizeOf[data.mode]} joueurs par équipe)` : ''}.
            Une fois créée, invite tes coéquipiers depuis la fiche de l'équipe : elle ne compte comme inscrite qu'une fois complète.
          </div>
        )}
        <label className="f">Nom de l'équipe<input className="in" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="Ex : Les Lions de Ouaga" /></label>
        <ErrBox text={err} />
        <button className="btn" disabled={busy}>{busy ? 'Création…' : "Créer l'équipe"}</button>
      </form>
    </section>
  )
}

export function TeamManage({ id }: { id: string }) {
  const { me, nav, toast } = useApp()
  const [uname, setUname] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const { data, loading, reload } = useLoad(async () => {
    const t = await q<any>(sb.from('teams').select('id,name,status,captain_id,size,competition_id,competitions(name,mode)').eq('id', id).single())
    const members = await q<any[]>(sb.from('team_members').select('user_id,status,is_captain,profiles(username)').eq('team_id', id))
    return { t, members }
  }, [id])

  if (loading && !data) return <section className="screen"><Top title="Équipe" /><Spin /></section>
  if (!data) return <section className="screen"><Top title="Équipe" /><div className="card small">Équipe introuvable.</div></section>
  const { t, members } = data
  const isCaptain = t.captain_id === me.id
  const mine = members.find((m: any) => m.user_id === me.id)
  const active = members.filter((m: any) => m.status === 'active')

  const act = async (fn: () => Promise<any>, ok?: string) => {
    setBusy(true); setErr('')
    try { await fn(); if (ok) toast(ok); await reload() } catch (e: any) { setErr(errMsg(e)) }
    setBusy(false)
  }
  const invite = () => act(async () => {
    const u = await q<any[]>(sb.from('profiles').select('id').ilike('username', uname.trim()).limit(1))
    if (!u.length) throw new Error('Joueur introuvable.')
    await rpc('invite_teammate', { _team: id, _user: u[0].id }); setUname('')
  }, 'Invitation envoyée')

  return (
    <section className="screen">
      <Top title={t.name} />
      <div className="card row">
        <div className="grow"><b>{t.name}</b><div className="small muted">{t.competitions?.name} · {t.competitions?.mode}</div></div>
        <span className={'badge ' + (t.status === 'complete' ? 'b-ok' : t.status === 'disbanded' ? 'b-wait' : 'b-gold')}>
          {t.status === 'complete' ? 'Inscrite' : t.status === 'disbanded' ? 'Dissoute' : `En formation (${active.length}/${t.size})`}
        </span>
      </div>

      {mine?.status === 'invited' && (
        <div className="card stack mt" style={{ borderColor: 'var(--gold)' }}>
          <b>Tu es invité à rejoindre cette équipe</b>
          <div className="row">
            <button className="btn ghost" disabled={busy} onClick={() => act(() => rpc('respond_team_invite', { _team: id, _accept: false }), 'Invitation refusée')}>Refuser</button>
            <button className="btn" disabled={busy} onClick={() => act(() => rpc('respond_team_invite', { _team: id, _accept: true }), "Tu as rejoint l'équipe")}>Accepter</button>
          </div>
        </div>
      )}

      <ErrBox text={err} />
      <div className="sec" style={{ margin: '14px 0 8px' }}><h3>Membres</h3></div>
      <div className="stack">
        {members.map((m: any) => (
          <div key={m.user_id} className="item" style={{ cursor: 'default' }}>
            <div className="grow"><b>{m.profiles?.username || '…'}</b>{m.is_captain && <span className="small muted"> · Capitaine</span>}</div>
            <span className={'badge ' + (TEAM_STATUS[m.status]?.[1] || 'b-wait')}>{TEAM_STATUS[m.status]?.[0] || m.status}</span>
          </div>
        ))}
      </div>

      {isCaptain && t.status === 'forming' && (
        <div className="card stack mt">
          <b>Inviter un coéquipier</b>
          <input className="in" placeholder="Nom du joueur" value={uname} onChange={(e) => setUname(e.target.value)} />
          <button className="btn" disabled={busy || !uname.trim()} onClick={invite}>Envoyer l'invitation</button>
        </div>
      )}

      {t.status === 'forming' && mine?.status === 'active' && (
        <button className="btn ghost mt" style={{ color: 'var(--live)' }} disabled={busy}
          onClick={() => act(() => rpc('leave_team', { _team: id }), isCaptain ? 'Équipe dissoute' : "Tu as quitté l'équipe")}>
          {isCaptain ? "Dissoudre l'équipe" : "Quitter l'équipe"}
        </button>
      )}

      {t.status === 'complete' && (
        <button className="btn ghost mt" onClick={() => nav.go('cdetail', { id: t.competition_id })}>Voir la compétition</button>
      )}
    </section>
  )
}
