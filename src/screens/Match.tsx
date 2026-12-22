import React, { useEffect, useRef, useState } from 'react'
import { sb, SUPABASE_URL, SUPABASE_KEY } from '../lib/supabase'
import { uploadProof, ProofLink } from '../lib/img'
import { useApp, useLoad, q, rpc, fmt, hhmm, leftTxt, Top, Spin, ErrBox, errMsg, namesOf, GameArt, efootballInstalled } from '../lib/ui'
import { overlayAvailable, startArenaBubble, stopArenaBubble, arenaBubbleStatus, onArenaLiveStateChanged } from '../lib/overlay'

export function MatchRoom({ id }: { id: string }) {
  const { me, toast } = useApp()
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [noShowBusy, setNoShowBusy] = useState(false)
  const [sa, setSa] = useState('')
  const [sb_, setSb] = useState('')
  const [code, setCode] = useState('')
  const [msg, setMsg] = useState('')
  const [dispute, setDispute] = useState<string | null>(null)
  const [forf, setForf] = useState(false)
  const [cap, setCap] = useState<File | null>(null)
  const chatEnd = useRef<HTMLDivElement>(null)
  const [bubbleShown, setBubbleShown] = useState(false)
  const [bubbleLive, setBubbleLive] = useState(false)
  const [confirming, setConfirming] = useState(true) // propose d'abord de confirmer le score de l'adversaire, s'il y en a un
  const [alertOrg, setAlertOrg] = useState(false)
  const [alertMsg, setAlertMsg] = useState('')
  const [alertBusy, setAlertBusy] = useState(false)
  const [alertSent, setAlertSent] = useState(false)

  useEffect(() => {
    arenaBubbleStatus().then((s) => { setBubbleShown(s.shown); setBubbleLive(s.live) })
    const sub = onArenaLiveStateChanged((live) => setBubbleLive(live))
    // En quittant l'écran du match (retour, changement d'onglet…), la bulle n'a plus de
    // raison de rester affichée par-dessus les autres applis : on la ferme automatiquement.
    // Sans effet si le joueur bascule simplement vers le jeu (Arena reste en arrière-plan,
    // ce composant ne se démonte pas dans ce cas).
    return () => { try { sub.remove() } catch {}; stopArenaBubble().catch(() => {}) }
  }, [])

  const toggleBubble = async () => {
    // Le jeu réel de la compétition (sinon eFootball par défaut, comme avant) : voir la
    // colonne games.android_package, résolue dans useLoad ci-dessous.
    const gamePackage = (data as any)?.game?.android_package || 'jp.konami.pesam'
    const gameLabel = (data as any)?.game?.name || 'eFootball'
    if (bubbleShown) { await stopArenaBubble(); setBubbleShown(false); setBubbleLive(false); return }
    if (!(await efootballInstalled(gamePackage))) return setErr(`${gameLabel} n'est pas installé sur cet appareil — installe-le d'abord pour utiliser la bulle.`)
    try {
      const { data: s } = await sb.auth.getSession()
      const token = s.session?.access_token
      if (!token) return setErr('Session expirée, reconnecte-toi.')
      await startArenaBubble({
        matchId: id,
        mode: 'match',
        supabaseUrl: SUPABASE_URL,
        supabaseKey: SUPABASE_KEY,
        accessToken: token,
        userId: me.id,
        displayName: me.profile?.username || 'Joueur',
        gamePackage,
        gameLabel,
      })
      setBubbleShown(true)
    } catch (e: any) {
      if (e.message === 'not_native') setErr("La bulle flottante n'est disponible que dans l'application Android.")
      else if (e.message === 'overlay_denied') setErr("Autorisation « Affichage par-dessus les autres apps » refusée : la bulle ne peut pas s'ouvrir.")
      else if (e.message === 'projection_denied') setErr("Autorisation de capture d'écran refusée : le live ne pourra pas démarrer.")
      else if (e.message === 'efootball_not_installed') setErr(`${gameLabel} n'est pas installé sur ce téléphone : installe-le avant d'ouvrir la bulle.`)
      else setErr(errMsg(e))
    }
  }

  const { data, loading, reload } = useLoad(async () => {
    const m = await q<any>(sb.from('matches').select('*').eq('id', id).single())
    const [comp, results, msgs, room, disp, ident, teamMems] = await Promise.all([
      q<any>(sb.from('competitions').select('id,name,match_preset,organizer_id,status,game_id').eq('id', m.competition_id).single()),
      q<any[]>(sb.from('match_results').select('user_id,score_a,score_b,proof_url').eq('match_id', id)),
      q<any[]>(sb.from('match_messages').select('id,user_id,kind,body,created_at').eq('match_id', id).order('created_at').limit(200)),
      q<any>(sb.from('match_room').select('room_code').eq('match_id', id).maybeSingle()),
      q<any[]>(sb.from('disputes').select('id,status,reason,opened_by').eq('match_id', id)),
      q<any[]>(sb.from('player_identity').select('user_id,arena_id').in('user_id', [m.player_a, m.player_b].filter(Boolean))),
      (m.team_a || m.team_b)
        ? q<any[]>(sb.from('team_members').select('team_id').in('team_id', [m.team_a, m.team_b].filter(Boolean)).eq('user_id', me.id).eq('status', 'active'))
        : Promise.resolve([] as any[]),
    ])
    // Package/libellé Android du jeu réellement joué par cette compétition, pour que la bulle
    // flottante (et ses textes) ne soient plus câblés en dur sur eFootball — voir overlay.ts.
    const game = comp.game_id
      ? await q<any>(sb.from('games').select('android_package,name').eq('id', comp.game_id).single())
      : null
    const names = await namesOf([m.player_a, m.player_b, ...msgs.map((x) => x.user_id)])
    const staff = await q<any[]>(sb.from('competition_staff').select('status').eq('competition_id', m.competition_id).eq('user_id', me.id))
    return { m, comp, results, msgs, room, disp, ident, names, teamMems, game, isStaff: comp.organizer_id === me.id || staff.some((s) => s.status === 'active') || me.roles.includes('admin') }
  }, [id], 4000)

  useEffect(() => { chatEnd.current?.scrollIntoView({ block: 'end' }) }, [data?.msgs.length])

  if (loading && !data) return <section className="screen"><Top title="Match" /><Spin /></section>
  if (!data) return <section className="screen"><Top title="Match" /><div className="card">Match introuvable.</div></section>
  const { m, comp, results, msgs, room, disp, ident, names, isStaff, teamMems, game } = data as any
  const gameLabel = game?.name || 'eFootball'
  // En 2v2, player_a/player_b restent les identifiants du capitaine (voir generate_draw) : les
  // actions de match (prêt, forfait, score, litige, signalement d'absence) ne doivent être
  // déclenchées qu'une fois par équipe, donc réservées au capitaine (isCaptainSide). L'accès à
  // la salle elle-même (infos, chat, bulle individuelle pour diffuser son propre écran) doit en
  // revanche être ouvert à tout membre actif de l'équipe, d'où la distinction avec `player`.
  const onTeamA = !!m.team_a && teamMems.some((t: any) => t.team_id === m.team_a)
  const onTeamB = !!m.team_b && teamMems.some((t: any) => t.team_id === m.team_b)
  const iA = m.player_a === me.id || onTeamA, iB = m.player_b === me.id || onTeamB, player = iA || iB
  const isCaptainSide = m.player_a === me.id || m.player_b === me.id
  const oppId = iA ? m.player_b : m.player_a
  const oppIdent = ident.find((x: any) => x.user_id === oppId)
  const myReady = iA ? m.ready_a_at : m.ready_b_at
  const oppReady = iA ? m.ready_b_at : m.ready_a_at
  const myResult = results.find((r: any) => r.user_id === me.id)
  const oppResult = results.find((r: any) => r.user_id !== me.id)
  const openDispute = disp.find((d: any) => d.status === 'open')
  const decided = !!m.winner_id
  const checkinAt = m.scheduled_at ? new Date(m.scheduled_at).getTime() - 3600e3 : 0
  const preMatch = !decided && Date.now() < checkinAt
  const A = names[m.player_a] || '?', B = names[m.player_b] || '?'
  const matchLate = !!m.scheduled_at && Date.now() > new Date(m.scheduled_at).getTime()

  const act = async (fn: () => Promise<any>, ok?: string) => {
    setBusy(true); setErr('')
    try { await fn(); if (ok) toast(ok); await reload() } catch (e: any) { setErr(errMsg(e)) }
    setBusy(false)
  }
  const send = async () => {
    const t = msg.trim(); if (!t) return
    setMsg('')
    await act(async () => { await q(sb.from('match_messages').insert({ match_id: id, user_id: me.id, body: t })) })
  }
  const submitScore = (forceA?: number, forceB?: number) => {
    const a = forceA ?? Number(sa), b = forceB ?? Number(sb_)
    if (forceA === undefined && (sa === '' || sb_ === '' || !Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0)) return setErr('Entre les deux scores.')
    if (a === b) return setErr("Égalité impossible : indique le score final (prolongation ou tirs au but).")
    if (!cap) return setErr("La capture d'écran du score final est obligatoire en compétition.")
    act(async () => {
      const proof = cap ? await uploadProof(id, me.id, cap) : null
      await rpc('submit_result', { _match: id, _sa: a, _sb: b, _proof: proof })
      setCap(null)
    }, 'Score envoyé')
  }
  // Signaler l'absence de l'adversaire : au lieu d'attendre en silence qu'un job serveur
  // (jusqu'à 1 minute de délai) règle la question tout seul, le joueur présent obtient un
  // retour immédiat — soit il gagne tout de suite, soit on lui dit précisément combien de
  // temps patienter encore avant de pouvoir le refaire.
  const reportNoShow = async () => {
    setNoShowBusy(true); setErr('')
    try {
      const r = await rpc('report_no_show', { _match: id })
      if (typeof r === 'string' && r.startsWith('wait:')) {
        const mm = Math.max(1, Math.ceil(parseInt(r.slice(5), 10) / 60))
        setErr(`Ton adversaire a encore ${mm} minute${mm > 1 ? 's' : ''} pour se présenter avant que tu puisses le déclarer absent.`)
      } else {
        toast('Absence confirmée : tu gagnes ce match.')
        await reload()
      }
    } catch (e: any) { setErr(errMsg(e)) }
    setNoShowBusy(false)
  }
  // Joindre l'organisateur/staff sans passer par la bulle flottante Android (qui n'existe
  // pas sur le web et que tout le monde n'a pas ouverte) : dispo à tout moment pendant le match.
  const sendAlert = async () => {
    const t = alertMsg.trim()
    if (t.length < 3) return setErr('Explique brièvement le problème.')
    setAlertBusy(true); setErr('')
    try {
      await rpc('alert_organizer', { _match: id, _body: t })
      setAlertMsg(''); setAlertOrg(false); setAlertSent(true)
      toast("L'organisateur a été prévenu")
      await reload()
    } catch (e: any) { setErr(errMsg(e)) }
    setAlertBusy(false)
  }

  return (
    <section className="screen">
      <Top title="Salle du match" />
      <div className="card center">
        <div className="small muted">{comp.name}</div>
        <div className="row" style={{ justifyContent: 'center', margin: '10px 0' }}>
          <h3 className="grow" style={{ textAlign: 'right' }}>{A}</h3>
          <div style={{ fontFamily: 'var(--display)', fontSize: 24 }}>{decided && !m.forfeit ? `${m.score_a} – ${m.score_b}` : 'VS'}</div>
          <h3 className="grow" style={{ textAlign: 'left' }}>{B}</h3>
        </div>
        <div className="small muted">{fmt(m.scheduled_at)}</div>
        {player && oppIdent && (
          <div className="small" style={{ marginTop: 8 }}>
            ID Arena de ton adversaire : <span className="arena-id">{oppIdent.arena_id}</span>
          </div>
        )}
      </div>

      {player && !isStaff && (
        <div className="mt">
          {!alertOrg ? (
            <button className="btn ghost small" onClick={() => setAlertOrg(true)}>
              {alertSent ? "Problème déjà signalé · Recontacter l'organisateur" : "Signaler un problème à l'organisateur"}
            </button>
          ) : (
            <div className="card stack" style={{ borderColor: 'var(--gold)' }}>
              <b>Décrire le problème</b>
              <div className="small muted">L'organisateur et le staff actif de la compétition seront prévenus immédiatement, et ton message sera visible dans la discussion ci-dessous.</div>
              <textarea className="in" rows={3} maxLength={500} placeholder="Ex. : mon adversaire ne répond plus, impossible d'obtenir le code de salle…" value={alertMsg} onChange={(e) => setAlertMsg(e.target.value)} />
              <div className="row">
                <button className="btn ghost" onClick={() => setAlertOrg(false)}>Annuler</button>
                <button className="btn" style={{ background: 'var(--gold)' }} disabled={alertBusy || alertMsg.trim().length < 3} onClick={sendAlert}>{alertBusy ? 'Envoi…' : 'Prévenir l\'organisateur'}</button>
              </div>
            </div>
          )}
        </div>
      )}

      {isCaptainSide && !decided && m.player_a && m.player_b && (
        <div className="mt">
          {!forf ? <button className="btn ghost" style={{ color: 'var(--live)' }} onClick={() => setForf(true)}>Déclarer forfait pour ce match</button> : (
            <div className="card stack" style={{ borderColor: 'var(--live)' }}>
              <b>Déclarer forfait ?</b>
              <div className="small muted">Ton adversaire gagne le match. Cette action est définitive : elle compte comme un abandon dans ta fiabilité (visible sur ton profil) et peut entraîner une suspension de tes inscriptions si ça se répète.</div>
              <div className="row"><button className="btn ghost" onClick={() => setForf(false)}>Retour</button>
                <button className="btn" style={{ background: 'var(--live)' }} disabled={busy} onClick={() => act(async () => { await rpc('forfeit_match', { _match: id }); setForf(false) }, 'Forfait enregistré')}>Confirmer</button></div>
            </div>
          )}
          <div className="small muted" style={{ marginTop: 6 }}>Si tu ne peux pas jouer, préviens ton adversaire : il gagne le match.</div>
        </div>
      )}

      {decided && (
        <div className="card mt" style={{ borderColor: 'var(--ok)' }}>
          <b>{m.forfeit ? (m.no_show ? 'Forfait (absence)' : 'Forfait (abandon)') : 'Résultat validé'}</b>
          <div className="small">Vainqueur : {names[m.winner_id] || '…'}{m.auto_validated ? ' (validé automatiquement)' : ''}</div>
          {isCaptainSide && !m.forfeit && !openDispute && (
            dispute === null ? <button className="btn ghost mt" onClick={() => setDispute('')}>Contester le résultat</button> : (
              <div className="stack mt">
                <textarea className="in" placeholder="Explique le problème" value={dispute} onChange={(e) => setDispute(e.target.value)} />
                <div className="row">
                  <button className="btn ghost" onClick={() => setDispute(null)}>Retour</button>
                  <button className="btn" disabled={busy || dispute.trim().length < 3} onClick={() => act(async () => { await rpc('open_dispute', { _match: id, _reason: dispute }); setDispute(null) }, 'Contestation envoyée')}>Envoyer</button>
                </div>
              </div>
            )
          )}
        </div>
      )}
      {openDispute && <div className="card mt small" style={{ borderColor: 'var(--live)' }}><b>Contestation en cours</b><div>{openDispute.reason}</div><div className="muted">L'organisateur va examiner le dossier.</div></div>}

      {player && !decided && m.player_a && m.player_b && (
        <div className="card stack mt">
          {preMatch ? (
            <div className="small">Le check-in ouvre à <b>{hhmm(new Date(checkinAt).toISOString())}</b> (1 h avant le match).</div>
          ) : (
            <>
              <div className="row small">
                <span className={'badge ' + (myReady ? 'b-ok' : 'b-wait')}>Toi : {myReady ? 'prêt' : 'pas prêt'}</span>
                <span className={'badge ' + (oppReady ? 'b-ok' : 'b-wait')}>Adversaire : {oppReady ? 'prêt' : 'pas prêt'}</span>
              </div>
              {!myReady && isCaptainSide && <button className="btn" disabled={busy} onClick={() => act(() => rpc('set_ready', { _match: id }), 'Tu es prêt')}>Je suis prêt</button>}
              {!myReady && !isCaptainSide && <div className="small muted">C'est ton capitaine qui confirme que l'équipe est prête.</div>}
              {isCaptainSide && matchLate && !oppReady && (
                <div className="card small stack" style={{ borderColor: 'var(--live)' }}>
                  <b>Ton adversaire ne s'est pas présenté ?</b>
                  <div className="muted">
                    {myReady
                      ? "Tu es prêt depuis le début prévu du match. Si ton adversaire ne se montre toujours pas, tu peux signaler son absence : passé le délai du règlement, tu gagnes automatiquement le match."
                      : "Déclare-toi d'abord « prêt » ci-dessus, puis reviens ici si ton adversaire ne se présente toujours pas."}
                  </div>
                  {myReady && (
                    <button className="btn ghost" style={{ color: 'var(--live)' }} disabled={busy || noShowBusy} onClick={reportNoShow}>
                      {noShowBusy ? 'Vérification…' : "Mon adversaire ne s'est pas présenté"}
                    </button>
                  )}
                </div>
              )}
              {!overlayAvailable() ? (
                <div className="small muted">🫧 La bulle flottante n'est disponible que dans l'application Android installée (pas dans un navigateur).</div>
              ) : !m.ready_both_at ? (
                <div className="small muted">🫧 La bulle flottante sera proposée dès que vous serez prêts tous les deux.</div>
              ) : (
                <div className="card small stack" style={{ borderColor: bubbleLive ? 'var(--live)' : 'var(--gold)' }}>
                  <b>{bubbleLive ? '🔴 Live en cours' : 'Bulle flottante'}</b>
                  <div className="muted">
                    {bubbleShown
                      ? `La bulle est active par-dessus tes autres applis : elle t'indique qui crée la salle, affiche le code dès qu'il arrive, et te propose d'ouvrir ${gameLabel} directement.`
                      : `Ouvre la bulle avant d'aller sur ${gameLabel} : elle gère l'échange du code de salle avec ton adversaire, puis reste là pour le live, la capture d'écran et la discussion.`}
                  </div>
                  <button className="btn" style={bubbleShown ? { background: 'var(--line)' } : undefined} disabled={busy} onClick={toggleBubble}>
                    {bubbleShown ? 'Fermer la bulle' : 'Ouvrir la bulle flottante'}
                  </button>
                </div>
              )}
              {m.host_id && (
                <>
                  <div className="small">Hôte : <b>{m.host_id === me.id ? 'toi' : names[m.host_id]}</b></div>
                  {!room?.room_code && m.scheduled_at && (() => {
                    const deadline = new Date(m.scheduled_at).getTime() + 5 * 60000
                    const leftMs = deadline - Date.now()
                    const late = leftMs <= 0
                    const mm = Math.max(0, Math.floor(leftMs / 60000))
                    const ss = Math.max(0, Math.floor((leftMs % 60000) / 1000))
                    return (
                      <div className="card small stack" style={{ borderColor: late ? 'var(--live)' : 'var(--gold)' }}>
                        <div style={{ color: late ? 'var(--live)' : undefined }}>
                          {late
                            ? "Délai dépassé : si le souci persiste, utilise « Signaler un problème à l'organisateur » plus haut."
                            : `Temps pour créer la salle et envoyer le code : ${mm}:${String(ss).padStart(2, '0')}`}
                        </div>
                        <div className="muted">Pense à activer le live si tu veux — la capture d'écran sera obligatoire à la fin du match.</div>
                      </div>
                    )
                  })()}
                  {room?.room_code && <div className="card small" style={{ borderColor: 'var(--gold)' }}>Code de la salle {gameLabel} : <b className="arena-id">{room.room_code}</b></div>}
                  {m.host_id === me.id && !room?.room_code && (
                    <div className="row">
                      <input className="in" placeholder={`Code de ta salle ${gameLabel}`} value={code} onChange={(e) => setCode(e.target.value)} />
                      <button className="btn" style={{ width: 'auto' }} disabled={busy || !code.trim()} onClick={() => act(async () => { await rpc('post_room_code', { _match: id, _code: code }); setCode('') }, 'Code envoyé')}>Envoyer</button>
                    </div>
                  )}
                  {room?.room_code && !m.kicked_at && <button className="btn ghost" disabled={busy} onClick={() => act(() => rpc('mark_kicked', { _match: id }), 'Bon match !')}>La partie est lancée</button>}
                </>
              )}
              {m.over && <div className="small" style={{ color: 'var(--live)' }}>Durée maximale dépassée : envoyez le score maintenant.</div>}
            </>
          )}
        </div>
      )}

      {isCaptainSide && !decided && m.player_a && m.player_b && m.kicked_at && (
        <div className="card stack mt">
          <b>Score final</b>
          {myResult ? (
            <div className="small">Ton score envoyé : {A} {myResult.score_a} – {myResult.score_b} {B}. {myResult.proof_url && <ProofLink path={myResult.proof_url} label="Ma capture" />}{' '}
              {oppResult ? "Les scores ne correspondent pas : l'organisateur va trancher." : "En attente de l'adversaire (validation automatique après 15 minutes)."}</div>
          ) : oppResult && confirming ? (
            <>
              <div className="small">Ton adversaire a envoyé : {A} <b>{oppResult.score_a} – {oppResult.score_b}</b> {B}. {oppResult.proof_url && <ProofLink path={oppResult.proof_url} label="Sa capture" />}</div>
              <label className="btn ghost" style={{ textAlign: 'center', cursor: 'pointer', borderColor: cap ? undefined : 'var(--live)' }}>
                {cap ? '✓ Capture ajoutée : ' + cap.name.slice(0, 22) : "Ajoute ta capture d'écran du score final pour confirmer (obligatoire)"}
                <input type="file" accept="image/*" hidden onChange={(e) => setCap(e.target.files?.[0] || null)} />
              </label>
              <div className="row">
                <button className="btn ghost" disabled={busy} onClick={() => setConfirming(false)}>Ce n'est pas le bon score</button>
                <button className="btn" disabled={busy || !cap} onClick={() => submitScore(oppResult.score_a, oppResult.score_b)}>✓ C'est correct, confirmer</button>
              </div>
            </>
          ) : (
            <>
              {oppResult && <button className="btn ghost small" style={{ marginBottom: 6 }} onClick={() => setConfirming(true)}>← Revenir à la confirmation du score de l'adversaire</button>}
              <div className="row">
                <label className="f grow">{A}<input className="in" type="number" inputMode="numeric" min={0} value={sa} onChange={(e) => setSa(e.target.value)} /></label>
                <label className="f grow">{B}<input className="in" type="number" inputMode="numeric" min={0} value={sb_} onChange={(e) => setSb(e.target.value)} /></label>
              </div>
              <label className="btn ghost" style={{ textAlign: 'center', cursor: 'pointer', borderColor: cap ? undefined : 'var(--live)' }}>
                {cap ? '✓ Capture ajoutée : ' + cap.name.slice(0, 22) : "Ajoute la capture d'écran du score final (obligatoire)"}
                <input type="file" accept="image/*" hidden onChange={(e) => setCap(e.target.files?.[0] || null)} />
              </label>
              <div className="small muted">La capture doit montrer l'écran de fin de partie complet, avec les deux pseudos visibles. Les deux scores identiques valident le match automatiquement.</div>
              <button className="btn" disabled={busy || !cap} onClick={() => submitScore()}>Envoyer le score</button>
            </>
          )}
        </div>
      )}

      {isStaff && !player && !decided && m.player_a && m.player_b && (
        <div className="card stack mt" style={{ borderColor: 'var(--gold)' }}>
          <b>Organisation</b>
          {!results.length && <div className="small muted">Aucun score envoyé pour le moment.</div>}
          {results.map((r: any) => <div key={r.user_id} className="row small" style={{ flexWrap: 'wrap' }}><span>Score de {names[r.user_id] || 'joueur'} : {r.score_a} – {r.score_b}</span>{r.proof_url ? <ProofLink path={r.proof_url} /> : <span className="muted">(pas de capture)</span>}</div>)}
          <div className="row">
            <label className="f grow">{A}<input className="in" type="number" inputMode="numeric" value={sa} onChange={(e) => setSa(e.target.value)} /></label>
            <label className="f grow">{B}<input className="in" type="number" inputMode="numeric" value={sb_} onChange={(e) => setSb(e.target.value)} /></label>
          </div>
          <button className="btn" disabled={busy} onClick={() => act(() => rpc('staff_set_result', { _match: id, _sa: Number(sa), _sb: Number(sb_) }), 'Résultat fixé')}>Fixer le résultat</button>
        </div>
      )}

      {isStaff && openDispute && (
        <div className="card stack mt" style={{ borderColor: 'var(--gold)' }}>
          <b>Contestation</b>
          {results.map((r: any) => <div key={r.user_id} className="row small" style={{ flexWrap: 'wrap' }}><span>Score de {names[r.user_id] || 'joueur'} : {r.score_a} – {r.score_b}</span>{r.proof_url ? <ProofLink path={r.proof_url} /> : <span className="muted">(pas de capture)</span>}</div>)}
          <div className="row">
            <label className="f grow">{A}<input className="in" type="number" inputMode="numeric" value={sa} onChange={(e) => setSa(e.target.value)} /></label>
            <label className="f grow">{B}<input className="in" type="number" inputMode="numeric" value={sb_} onChange={(e) => setSb(e.target.value)} /></label>
          </div>
          <button className="btn" disabled={busy} onClick={() => act(() => rpc('resolve_dispute', { _dispute: openDispute.id, _accept: true, _sa: Number(sa), _sb: Number(sb_) }), 'Résultat corrigé')}>Accepter et corriger le score</button>
          <button className="btn ghost" disabled={busy} onClick={() => act(() => rpc('resolve_dispute', { _dispute: openDispute.id, _accept: false }), 'Contestation rejetée')}>Rejeter la contestation</button>
        </div>
      )}

      <ErrBox text={err} />

      {(player || isStaff) && (
        <div className="card mt">
          <b>Messages</b>
          <div className="stack" style={{ margin: '10px 0', maxHeight: 260, overflowY: 'auto' }}>
            {!msgs.length && <div className="small muted">Échangez ici votre code {gameLabel} et vos messages.</div>}
            {msgs.map((x: any) => (
              <div key={x.id} className={'bubble' + (x.user_id === me.id ? ' me' : '') + (x.kind === 'code' ? ' code' : '')} style={x.kind === 'staff_alert' ? { borderColor: 'var(--gold)' } : undefined}>
                <small>{x.user_id === me.id ? 'Toi' : names[x.user_id]}{x.kind === 'code' ? ' · code de salle' : ''}{x.kind === 'staff_alert' ? ' · signalement à l\'organisateur' : ''}</small>{x.body}
              </div>
            ))}
            <div ref={chatEnd} />
          </div>
          {player && (
            <div className="row">
              <input className="in" placeholder="Écrire un message" value={msg} maxLength={500} onChange={(e) => setMsg(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && send()} />
              <button className="btn" style={{ width: 'auto' }} onClick={send}>Envoyer</button>
            </div>
          )}
        </div>
      )}
    </section>
  )
}

export function MyMatches() {
  const { me, nav } = useApp()
  const [tab, setTab] = useState<'up' | 'past'>('up')
  const { data, loading } = useLoad(async () => {
    const ms = await q<any[]>(sb.from('matches').select('id,player_a,player_b,winner_id,score_a,score_b,scheduled_at,forfeit,competition_id,phase,round_index').eq('bye', false)
      .or(`player_a.eq.${me.id},player_b.eq.${me.id}`).order('scheduled_at', { ascending: false }).limit(80))
    const compIds = Array.from(new Set(ms.map((m) => m.competition_id)))
    const comps = compIds.length ? await q<any[]>(sb.from('competitions').select('id,name,image_url').in('id', compIds)) : []
    const names = await namesOf(ms.flatMap((m) => [m.player_a, m.player_b]))
    const compOf: Record<string, any> = {}
    comps.forEach((c) => (compOf[c.id] = c))
    return { ms, names, compOf }
  }, [me.id], 20000)

  const upcoming = (data?.ms || []).filter((m: any) => !m.winner_id).sort((a: any, b: any) => (a.scheduled_at || '').localeCompare(b.scheduled_at || ''))
  const past = (data?.ms || []).filter((m: any) => m.winner_id)
  const list = tab === 'up' ? upcoming : past

  const dayOf = (d?: string) => (d ? new Date(d).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }) : 'Date à définir')
  const groups: [string, any[]][] = []
  list.forEach((m: any) => {
    const k = tab === 'up' ? dayOf(m.scheduled_at) : (new Date(m.scheduled_at || m.id).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }))
    const g = groups.find((x) => x[0] === k)
    if (g) g[1].push(m); else groups.push([k, [m]])
  })

  return (
    <section className="screen">
      <Top title="Mon planning" />
      <div className="seg" style={{ marginBottom: 14 }}>
        <button className={tab === 'up' ? 'on' : ''} onClick={() => setTab('up')}>À venir{upcoming.length ? ` (${upcoming.length})` : ''}</button>
        <button className={tab === 'past' ? 'on' : ''} onClick={() => setTab('past')}>Terminés</button>
      </div>
      {loading && !data ? <Spin /> : (
        <div className="stack">
          {!list.length && <div className="card small muted">{tab === 'up' ? "Aucun match prévu. Inscris-toi à une compétition ou crée une salle." : 'Aucun match terminé pour le moment.'}</div>}
          {groups.map(([label, ms]) => (
            <div key={label}>
              <div className="small muted" style={{ margin: '10px 0 6px', textTransform: 'capitalize' }}>{label}</div>
              <div className="stack">
                {ms.map((m: any) => {
                  const opp = m.player_a === me.id ? m.player_b : m.player_a
                  const comp = data?.compOf[m.competition_id]
                  return (
                    <button key={m.id} className="item" onClick={() => nav.go('match', { id: m.id })}>
                      {comp?.image_url ? <div style={{ width: 48, height: 48, borderRadius: 10, background: `center/cover url(${comp.image_url})`, flex: 'none' }} /> : <GameArt size={48} />}
                      <div className="grow">
                        <b>{comp?.name || 'Compétition'}</b>
                        <div className="small muted">vs {data?.names[opp] || 'à déterminer'}{m.scheduled_at ? ` · ${hhmm(m.scheduled_at)}` : ''}{tab === 'up' && m.scheduled_at ? ` · ${leftTxt(m.scheduled_at)}` : ''}</div>
                      </div>
                      {m.winner_id
                        ? <span className={'badge ' + (m.winner_id === me.id ? 'b-ok' : 'b-wait')}>{m.winner_id === me.id ? 'Victoire' : 'Défaite'}{!m.forfeit ? ` ${m.score_a}-${m.score_b}` : ' (forfait)'}</span>
                        : <span className="badge b-gold">À jouer</span>}
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
