import { registerPlugin, Capacitor } from '@capacitor/core'

interface ArenaOverlayPlugin {
  hasOverlayPermission(): Promise<{ granted: boolean }>
  requestOverlayPermission(): Promise<{ granted: boolean }>
  hasBatteryOptimizationExemption(): Promise<{ granted: boolean }>
  requestBatteryOptimizationExemption(): Promise<{ granted: boolean }>
  requestProjectionPermission(): Promise<{ granted: boolean }>
  hasMicPermission(): Promise<{ granted: boolean }>
  requestMicPermission(): Promise<{ granted: boolean }>
  showBubble(opts: {
    sessionId: string
    matchId: string
    roomId: string
    mode: 'match' | 'room'
    supabaseUrl: string
    supabaseKey: string
    accessToken: string
    userId: string
    displayName: string
    audioAllowed: boolean
    gamePackage?: string
    gameLabel?: string
  }): Promise<void>
  hideBubble(): Promise<void>
  isBubbleShown(): Promise<{ shown: boolean; live: boolean }>
  retryStartLive(): Promise<void>
  addListener(eventName: 'liveStateChanged', cb: (data: { live: boolean }) => void): any
  addListener(eventName: 'endRequested', cb: (data: { matchId: string; roomId: string; mode: 'match' | 'room' }) => void): any
  addListener(eventName: 'liveProjectionNeeded', cb: (data: { matchId: string; roomId: string; mode: 'match' | 'room' }) => void): any
}

const ArenaOverlay = registerPlugin<ArenaOverlayPlugin>('ArenaOverlay')

export function overlayAvailable() {
  return Capacitor.isNativePlatform()
}

/**
 * Demande seulement les permissions nécessaires pour OUVRIR la bulle (affichage par-dessus
 * les autres apps), puis la lance pour un match donné. La capture d'écran n'est PAS demandée
 * ici : le joueur doit pouvoir échanger le code de salle et discuter même s'il n'a pas
 * l'intention de lancer le live pour cette partie, ou s'il refuse/ignore ce dialogue système.
 * Elle n'est demandée qu'au moment où le joueur tape « Démarrer le live » dans la bulle, à la
 * volée (voir onArenaLiveProjectionNeeded / retryArenaLiveAfterProjectionPrompt ci-dessous).
 * Doit être appelé pendant que l'appli Arena est au premier plan.
 *
 * `gamePackage`/`gameLabel` sont facultatifs : sans eux (salle amicale), le natif garde
 * eFootball par défaut. En compétition, Match.tsx les renseigne d'après le jeu réel
 * de la compétition (table `games`, colonne `android_package`).
 */
export async function startArenaBubble(args: {
  matchId?: string
  roomId?: string
  mode: 'match' | 'room'
  supabaseUrl: string
  supabaseKey: string
  accessToken: string
  userId: string
  displayName: string
  gamePackage?: string
  gameLabel?: string
}) {
  if (!overlayAvailable()) throw new Error('not_native')
  let perm = await ArenaOverlay.hasOverlayPermission()
  if (!perm.granted) perm = await ArenaOverlay.requestOverlayPermission()
  if (!perm.granted) throw new Error('overlay_denied')
  // Exemption d'optimisation de batterie : facultative, ne bloque jamais la bulle si le
  // joueur refuse. Sur beaucoup de téléphones (Huawei/EMUI en tête, mais aussi Xiaomi,
  // Oppo…), le système tue sinon le service de la bulle dès qu'Arena passe en arrière-plan,
  // ce qui coupait la bulle en plein match sans que le joueur comprenne pourquoi.
  try { await ArenaOverlay.requestBatteryOptimizationExemption() } catch { /* pas grave */ }
  // Son du jeu en live : facultatif, on ne bloque jamais la bulle si le joueur refuse
  // ou si le micro n'est pas disponible — le live continue simplement sans le son.
  let audioAllowed = false
  try {
    const mic = await ArenaOverlay.requestMicPermission()
    audioAllowed = !!mic.granted
  } catch { /* pas grave : live vidéo seule, si jamais activé */ }
  await ArenaOverlay.showBubble({ sessionId: '', matchId: '', roomId: '', audioAllowed, ...args })
}

export async function stopArenaBubble() {
  if (!overlayAvailable()) return
  await ArenaOverlay.hideBubble()
}

export async function arenaBubbleStatus() {
  if (!overlayAvailable()) return { shown: false, live: false }
  return ArenaOverlay.isBubbleShown()
}

export function onArenaLiveStateChanged(cb: (live: boolean) => void) {
  if (!overlayAvailable()) return { remove: () => {} }
  const handle: any = ArenaOverlay.addListener('liveStateChanged', (d) => cb(d.live))
  return {
    remove: () => {
      if (typeof handle?.remove === 'function') handle.remove()
      else if (typeof handle?.then === 'function') handle.then((h: any) => h.remove())
    },
  }
}

/**
 * Appelé quand le joueur revient sur Arena parce qu'il a tapé « Démarrer le live » dans la
 * bulle alors qu'aucune autorisation de capture d'écran valide n'était disponible (jamais
 * demandée, refusée, ou déjà consommée par un live précédent de cette même session de bulle).
 * Câblé une fois pour toutes dans App.tsx, qui appelle retryArenaLiveAfterProjectionPrompt().
 */
export function onArenaLiveProjectionNeeded(cb: (data: { matchId: string; roomId: string; mode: 'match' | 'room' }) => void) {
  if (!overlayAvailable()) return { remove: () => {} }
  const handle: any = ArenaOverlay.addListener('liveProjectionNeeded', cb)
  return {
    remove: () => {
      if (typeof handle?.remove === 'function') handle.remove()
      else if (typeof handle?.then === 'function') handle.then((h: any) => h.remove())
    },
  }
}

/**
 * Redemande l'autorisation de capture d'écran pendant qu'Arena est au premier plan (seule
 * une Activity peut déclencher ce dialogue système), puis relance le live dans la bulle si elle
 * est accordée. Si le joueur refuse à nouveau, on ne fait rien de plus : la bulle reste
 * ouverte et utilisable normalement, le live reste simplement indisponible pour cette partie.
 */
export async function retryArenaLiveAfterProjectionPrompt() {
  if (!overlayAvailable()) return
  const proj = await ArenaOverlay.requestProjectionPermission()
  if (proj.granted) await ArenaOverlay.retryStartLive()
}

/**
 * Appelé quand le joueur appuie sur « Terminer » dans la bulle : le live est déjà
 * arrêté et la bulle fermée côté natif, il ne reste qu'à amener l'app au premier
 * plan sur le bon écran (géré au niveau de App.tsx, pas écran par écran).
 */
export function onArenaEndRequested(cb: (data: { matchId: string; roomId: string; mode: 'match' | 'room' }) => void) {
  if (!overlayAvailable()) return { remove: () => {} }
  const handle: any = ArenaOverlay.addListener('endRequested', cb)
  return {
    remove: () => {
      if (typeof handle?.remove === 'function') handle.remove()
      else if (typeof handle?.then === 'function') handle.then((h: any) => h.remove())
    },
  }
}
