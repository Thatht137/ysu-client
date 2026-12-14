import { common, Want, WantAgent, wantAgent } from '@kit.AbilityKit'
import { avSession } from '@kit.AVSessionKit'
import { backgroundTaskManager } from '@kit.BackgroundTasksKit'
import { BusinessError } from '@kit.BasicServicesKit'
import { image } from '@kit.ImageKit'
import { media } from '@kit.MediaKit'
import { rcp } from '@kit.RemoteCommunicationKit'
import { NativeState } from '../NativeState'
import { CapabilityDescriptor, NativeCapability, optionalString, requiredString } from './NativeCapability'

const CAPABILITY_ID: string = 'native.media-playback'
const STATE_EVENT: string = 'state'
const ACTION_EVENT: string = 'action'
const STATE_EMIT_INTERVAL_MS: number = 1000
const ARTWORK_MAX_DIMENSION: number = 512
const ARTWORK_MAX_BYTES: number = 10 * 1024 * 1024
// @SuppressWarnings syscap
const SPEED_0_25: media.PlaybackSpeed = media.PlaybackSpeed.SPEED_FORWARD_0_25_X
// @SuppressWarnings syscap
const SPEED_0_50: media.PlaybackSpeed = media.PlaybackSpeed.SPEED_FORWARD_0_50_X
// @SuppressWarnings syscap
const SPEED_0_75: media.PlaybackSpeed = media.PlaybackSpeed.SPEED_FORWARD_0_75_X
// @SuppressWarnings syscap
const SPEED_1_00: media.PlaybackSpeed = media.PlaybackSpeed.SPEED_FORWARD_1_00_X
// @SuppressWarnings syscap
const SPEED_1_25: media.PlaybackSpeed = media.PlaybackSpeed.SPEED_FORWARD_1_25_X
// @SuppressWarnings syscap
const SPEED_1_50: media.PlaybackSpeed = media.PlaybackSpeed.SPEED_FORWARD_1_50_X
// @SuppressWarnings syscap
const SPEED_1_75: media.PlaybackSpeed = media.PlaybackSpeed.SPEED_FORWARD_1_75_X
// @SuppressWarnings syscap
const SPEED_2_00: media.PlaybackSpeed = media.PlaybackSpeed.SPEED_FORWARD_2_00_X
// @SuppressWarnings syscap
const CACHED_DURATION: media.BufferingInfoType = media.BufferingInfoType.CACHED_DURATION

class MediaPlaybackSnapshot {
  status: string = 'idle'
  positionMs: number = 0
  durationMs: number = 0
  bufferedPositionMs?: number
  playbackRate: number = 1
  volume: number = 1
  muted: boolean = false
  loop: boolean = false
  updatedAtMs: number = Date.now()
  trackId?: string
  errorMessage?: string
}

class MediaPlaybackAction {
  readonly action: string
  readonly positionMs?: number
  readonly trackId?: string

  constructor(action: string, positionMs?: number, trackId?: string) {
    this.action = action
    if (positionMs !== undefined) this.positionMs = positionMs
    if (trackId !== undefined) this.trackId = trackId
  }
}

class CapabilityEvent {
  readonly capabilityId: string = CAPABILITY_ID
  readonly event: string
  readonly data: Object

  constructor(event: string, data: Object) {
    this.event = event
    this.data = data
  }
}

export class MediaPlaybackCapability implements NativeCapability {
  readonly descriptor: CapabilityDescriptor = {
    id: CAPABILITY_ID,
    version: 1,
    methods: [
      'setTrack',
      'setMetadata',
      'play',
      'pause',
      'seekTo',
      'setVolume',
      'setPlaybackRate',
      'setLoop',
      'getState',
      'stop',
    ],
  }

  private readonly context: common.UIAbilityContext
  private readonly snapshot: MediaPlaybackSnapshot = new MediaPlaybackSnapshot()
  private player: media.AVPlayer | null = null
  private session: avSession.AVSession | null = null
  private launchAgent: WantAgent | null = null
  private playerState: media.AVPlayerState = 'idle'
  private generation: number = 0
  private shouldPlay: boolean = true
  private initialPositionMs: number = 0
  private title?: string
  private artist?: string
  private album?: string
  private artworkUrl?: string
  private artworkHeaders: Record<string, string> = {}
  private artworkPixelMap: image.PixelMap | null = null
  private artworkGeneration: number = 0
  private activeArtworkSession: rcp.Session | null = null
  private loadedArtworkKey?: string
  private deepLink?: string
  private lyric?: string
  private canNext: boolean = false
  private canPrevious: boolean = false
  private canSeek: boolean = false
  private nextCommandBound: boolean = false
  private previousCommandBound: boolean = false
  private seekCommandBound: boolean = false
  private lastStateEmitMs: number = 0
  private backgroundTaskDesired: boolean = false
  private backgroundTaskRunning: boolean = false
  private disposed: boolean = false

  constructor(context: common.UIAbilityContext) {
    this.context = context
  }

  async invoke(method: string, payload: Record<string, Object>): Promise<Object> {
    if (this.disposed) throw new Error('Media playback capability has been disposed')
    if (method === 'setTrack') return this.setTrack(payload)
    if (method === 'setMetadata') return this.setMetadata(payload)
    if (method === 'play') return this.play(payload)
    if (method === 'pause') return this.pause()
    if (method === 'seekTo') return this.seekTo(payload)
    if (method === 'setVolume') return this.setVolume(payload)
    if (method === 'setPlaybackRate') return this.setPlaybackRate(payload)
    if (method === 'setLoop') return this.setLoop(payload)
    if (method === 'getState') return this.currentSnapshot()
    if (method === 'stop') return this.stop()
    throw new Error(`Unsupported native.media-playback method: ${method}`)
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    ++this.generation
    this.clearArtwork()
    this.stopBackgroundTask()
    const player = this.player
    this.player = null
    if (player !== null) {
      this.unbindPlayer(player)
      // @SuppressWarnings syscap
      player.release().catch(() => {})
    }
    const session = this.session
    this.session = null
    this.nextCommandBound = false
    this.previousCommandBound = false
    this.seekCommandBound = false
    if (session !== null) {
      try {
        session.off('play')
        session.off('pause')
        session.off('stop')
        session.off('playNext')
        session.off('playPrevious')
        session.off('seek')
        // @SuppressWarnings syscap
        session.destroy().catch(() => {})
      } catch {
        // The session may already have been destroyed by the system.
      }
    }
  }

  private async setTrack(payload: Record<string, Object>): Promise<MediaPlaybackSnapshot> {
    const url = requiredString(payload, 'url').trim()
    this.validateHttpUrl(url, 'url')
    const headers = this.stringRecord(payload['headers'], 'headers')
    const generation = ++this.generation
    this.stopBackgroundTask()
    this.resetSnapshot()
    this.snapshot.trackId = optionalString(payload, 'trackId')
    this.title = optionalString(payload, 'title')
    this.artist = optionalString(payload, 'artist')
    this.album = optionalString(payload, 'album')
    this.artworkUrl = this.optionalHttpUrl(payload['artworkUrl'], 'artworkUrl')
    this.artworkHeaders = this.stringRecord(payload['artworkHeaders'], 'artworkHeaders')
    this.deepLink = optionalString(payload, 'deepLink')
    this.lyric = this.resolveLyricFromPayload(payload)
    this.snapshot.durationMs = this.nonNegativeNumber(payload['durationMs'], 'durationMs') ?? 0
    this.initialPositionMs = this.nonNegativeNumber(payload['positionMs'], 'positionMs') ?? 0
    this.snapshot.positionMs = this.initialPositionMs
    this.shouldPlay = this.optionalBoolean(payload['playing'], 'playing') ?? true
    this.snapshot.loop = this.optionalBoolean(payload['loop'], 'loop') ?? false
    this.snapshot.playbackRate = this.positiveNumber(payload['playbackRate'], 'playbackRate') ?? 1
    this.snapshot.volume = this.volume(payload['volume']) ?? 1
    this.snapshot.muted = this.optionalBoolean(payload['muted'], 'muted') ?? false
    this.canNext = this.optionalBoolean(payload['canNext'], 'canNext') ?? false
    this.canPrevious = this.optionalBoolean(payload['canPrevious'], 'canPrevious') ?? false
    this.canSeek = this.optionalBoolean(payload['canSeek'], 'canSeek') ?? false

    const player = await this.preparePlayer(generation)
    await this.ensureSession()
    this.syncControlCommands()
    await this.updateLaunchAbility()
    this.refreshArtwork()
    await this.syncMetadata()
    this.snapshot.status = 'buffering'
    this.emitState(true)
    try {
      if (Object.keys(headers).length > 0) {
        try {
          // @SuppressWarnings syscap
          // @SuppressWarnings 2in1
          await player.setMediaSource(media.createMediaSourceWithUrl(url, headers))
        } catch {
          player.url = url
        }
      } else {
        player.url = url
      }
    } catch (error) {
      this.handleError(error)
    }
    return this.currentSnapshot()
  }

  private async setMetadata(payload: Record<string, Object>): Promise<MediaPlaybackSnapshot> {
    if (this.hasKey(payload, 'trackId')) this.snapshot.trackId = optionalString(payload, 'trackId')
    if (this.hasKey(payload, 'title')) this.title = optionalString(payload, 'title')
    if (this.hasKey(payload, 'artist')) this.artist = optionalString(payload, 'artist')
    if (this.hasKey(payload, 'album')) this.album = optionalString(payload, 'album')
    let artworkChanged = false
    if (this.hasKey(payload, 'artworkUrl')) {
      const nextUrl = this.optionalHttpUrl(payload['artworkUrl'], 'artworkUrl')
      if (nextUrl !== this.artworkUrl) artworkChanged = true
      this.artworkUrl = nextUrl
    }
    if (this.hasKey(payload, 'artworkHeaders')) {
      this.artworkHeaders = this.stringRecord(payload['artworkHeaders'], 'artworkHeaders')
      artworkChanged = true
    }
    if (this.hasKey(payload, 'deepLink')) this.deepLink = optionalString(payload, 'deepLink')
    if (this.hasLyricUpdate(payload)) {
      this.lyric = this.resolveLyricFromPayload(payload)
    }
    const durationMs = this.nonNegativeNumber(payload['durationMs'], 'durationMs')
    if (durationMs !== undefined) this.snapshot.durationMs = durationMs
    const canNext = this.optionalBoolean(payload['canNext'], 'canNext')
    if (canNext !== undefined) this.canNext = canNext
    const canPrevious = this.optionalBoolean(payload['canPrevious'], 'canPrevious')
    if (canPrevious !== undefined) this.canPrevious = canPrevious
    const canSeek = this.optionalBoolean(payload['canSeek'], 'canSeek')
    if (canSeek !== undefined) this.canSeek = canSeek
    await this.ensureSession()
    this.syncControlCommands()
    await this.updateLaunchAbility()
    if (artworkChanged || (this.artworkUrl !== undefined && this.artworkPixelMap === null && this.activeArtworkSession === null)) {
      this.refreshArtwork()
    }
    await this.syncMetadata()
    this.snapshot.updatedAtMs = Date.now()
    this.emitState(true)
    return this.currentSnapshot()
  }

  private async play(payload: Record<string, Object>): Promise<MediaPlaybackSnapshot> {
    const player = this.requirePlayer()
    const positionMs = this.nonNegativeNumber(payload['positionMs'], 'positionMs')
    try {
      if (positionMs !== undefined) {
        player.seek(positionMs)
        this.snapshot.positionMs = positionMs
      } else if (this.snapshot.status === 'ended') {
        player.seek(0)
        this.snapshot.positionMs = 0
      }
    } catch (error) {
      throw new Error(String(error))
    }
    this.shouldPlay = true
    try {
      await player.play()
    } catch (error) {
      throw new Error(String(error))
    }
    return this.currentSnapshot()
  }

  private async pause(): Promise<MediaPlaybackSnapshot> {
    this.shouldPlay = false
    try {
      await this.requirePlayer().pause()
    } catch (error) {
      throw new Error(String(error))
    }
    return this.currentSnapshot()
  }

  private seekTo(payload: Record<string, Object>): MediaPlaybackSnapshot {
    const positionMs = this.nonNegativeNumber(payload['positionMs'], 'positionMs')
    if (positionMs === undefined) throw new Error('positionMs is required')
    this.performSeek(positionMs)
    return this.currentSnapshot()
  }

  private performSeek(positionMs: number): void {
    try {
      this.requirePlayer().seek(positionMs)
    } catch (error) {
      throw new Error(String(error))
    }
    this.snapshot.positionMs = positionMs
    this.snapshot.updatedAtMs = Date.now()
    this.syncPlaybackState()
    this.emitState(true)
  }

  private setVolume(payload: Record<string, Object>): MediaPlaybackSnapshot {
    const volume = this.volume(payload['volume'])
    if (volume !== undefined) this.snapshot.volume = volume
    const muted = this.optionalBoolean(payload['muted'], 'muted')
    if (muted !== undefined) this.snapshot.muted = muted
    const player = this.player
    if (player !== null && this.canSetVolume()) {
      try {
        player.setVolume(this.snapshot.muted ? 0 : this.snapshot.volume)
      } catch (error) {
        throw new Error(String(error))
      }
    }
    this.snapshot.updatedAtMs = Date.now()
    this.syncPlaybackState()
    this.emitState(true)
    return this.currentSnapshot()
  }

  private setPlaybackRate(payload: Record<string, Object>): MediaPlaybackSnapshot {
    const playbackRate = this.positiveNumber(payload['playbackRate'], 'playbackRate')
    if (playbackRate === undefined) throw new Error('playbackRate is required')
    const resolvedRate = this.effectivePlaybackRate(playbackRate)
    this.snapshot.playbackRate = resolvedRate
    const player = this.player
    if (player !== null && this.canSetSpeed()) {
      try {
        player.setSpeed(this.playbackSpeed(resolvedRate))
      } catch (error) {
        throw new Error(String(error))
      }
    }
    this.snapshot.updatedAtMs = Date.now()
    this.syncPlaybackState()
    this.emitState(true)
    return this.currentSnapshot()
  }

  private setLoop(payload: Record<string, Object>): MediaPlaybackSnapshot {
    const loop = this.optionalBoolean(payload['loop'], 'loop')
    if (loop === undefined) throw new Error('loop is required')
    this.snapshot.loop = loop
    const player = this.player
    if (player !== null && this.playerState !== 'idle' && this.playerState !== 'released') {
      try {
        player.loop = loop
      } catch (error) {
        throw new Error(String(error))
      }
    }
    this.snapshot.updatedAtMs = Date.now()
    this.syncPlaybackState()
    this.emitState(true)
    return this.currentSnapshot()
  }

  private async stop(): Promise<MediaPlaybackSnapshot> {
    const player = this.player
    if (player !== null && this.playerState !== 'idle' && this.playerState !== 'stopped' &&
      this.playerState !== 'released' && this.playerState !== 'error') {
      try {
        await player.stop()
      } catch (error) {
        throw new Error(String(error))
      }
    }
    this.shouldPlay = false
    this.snapshot.status = 'idle'
    this.snapshot.positionMs = 0
    this.snapshot.bufferedPositionMs = undefined
    this.snapshot.updatedAtMs = Date.now()
    this.stopBackgroundTask()
    this.syncPlaybackState()
    this.emitState(true)
    return this.currentSnapshot()
  }

  private async preparePlayer(generation: number): Promise<media.AVPlayer> {
    let player = this.player
    if (player === null) {
      try {
        // @SuppressWarnings syscap
        player = await media.createAVPlayer()
      } catch (error) {
        throw new Error(String(error))
      }
      this.player = player
    } else if (this.playerState !== 'idle') {
      this.unbindPlayer(player)
      try {
        await player.reset()
      } catch (error) {
        throw new Error(String(error))
      }
    } else {
      this.unbindPlayer(player)
    }
    if (this.disposed || generation !== this.generation) throw new Error('Media track request was superseded')
    this.playerState = 'idle'
    this.bindPlayer(player, generation)
    return player
  }

  private bindPlayer(player: media.AVPlayer, generation: number): void {
    try {
      player.on('stateChange', (state: media.AVPlayerState, _reason: media.StateChangeReason): void => {
      if (player !== this.player || generation !== this.generation || this.disposed) return
      this.playerState = state
      if (state === 'initialized') {
        try {
          player.loop = this.snapshot.loop
          player.setVolume(this.snapshot.muted ? 0 : this.snapshot.volume)
          player.prepare().catch((error: BusinessError) => this.handleError(error))
        } catch (error) {
          this.handleError(error)
        }
      } else if (state === 'prepared') {
        this.handlePrepared(player).catch((error: BusinessError) => this.handleError(error))
      } else if (state === 'playing') {
        this.snapshot.status = 'playing'
        this.snapshot.updatedAtMs = Date.now()
        this.startBackgroundTask()
        this.syncPlaybackState()
        this.emitState(true)
      } else if (state === 'paused') {
        this.snapshot.status = 'paused'
        this.snapshot.updatedAtMs = Date.now()
        this.syncPlaybackState()
        this.emitState(true)
      } else if (state === 'completed') {
        if (this.snapshot.loop) {
          player.seek(0)
          player.play().catch((error: BusinessError) => this.handleError(error))
        } else {
          this.snapshot.status = 'ended'
          this.snapshot.updatedAtMs = Date.now()
          this.stopBackgroundTask()
          this.syncPlaybackState()
          this.emitState(true)
        }
      } else if (state === 'stopped' || state === 'idle' || state === 'released') {
        this.snapshot.status = 'idle'
        this.snapshot.updatedAtMs = Date.now()
        this.stopBackgroundTask()
        this.syncPlaybackState()
        this.emitState(true)
      } else if (state === 'error') {
        this.handleError(new Error('AVPlayer entered the error state'))
      }
    })
    player.on('timeUpdate', (positionMs: number): void => {
      if (player !== this.player || generation !== this.generation || this.disposed) return
      this.snapshot.positionMs = Math.max(0, positionMs)
      this.snapshot.updatedAtMs = Date.now()
      this.emitState(false)
    })
    player.on('durationUpdate', (durationMs: number): void => {
      if (player !== this.player || generation !== this.generation || this.disposed) return
      if (durationMs > 0) {
        this.snapshot.durationMs = durationMs
        this.syncMetadata()
        this.emitState(true)
      }
    })
    player.on('bufferingUpdate', (infoType: media.BufferingInfoType, value: number): void => {
      if (player !== this.player || generation !== this.generation || this.disposed) return
      if (infoType === CACHED_DURATION) {
        const buffered = this.snapshot.positionMs + Math.max(0, value)
        this.snapshot.bufferedPositionMs = this.snapshot.durationMs > 0
          ? Math.min(this.snapshot.durationMs, buffered)
          : buffered
        this.emitState(false)
      }
    })
      player.on('error', (error: BusinessError): void => {
        if (player !== this.player || generation !== this.generation || this.disposed) return
        this.handleError(error)
      })
    } catch (error) {
      throw new Error(String(error))
    }
  }

  private unbindPlayer(player: media.AVPlayer): void {
    try {
      player.off('stateChange')
      player.off('timeUpdate')
      player.off('durationUpdate')
      player.off('bufferingUpdate')
      player.off('error')
    } catch {
      // A released player has no live listeners left to remove.
    }
  }

  private async handlePrepared(player: media.AVPlayer): Promise<void> {
    try {
      if (player.duration > 0) this.snapshot.durationMs = player.duration
      await this.syncMetadata()
      if (this.initialPositionMs > 0) {
        player.seek(this.initialPositionMs)
        this.snapshot.positionMs = this.initialPositionMs
        this.initialPositionMs = 0
      }
      player.setSpeed(this.playbackSpeed(this.snapshot.playbackRate))
      if (this.shouldPlay) {
        await player.play()
      } else {
        this.snapshot.status = 'paused'
        this.snapshot.updatedAtMs = Date.now()
        this.syncPlaybackState()
        this.emitState(true)
      }
    } catch (error) {
      throw new Error(String(error))
    }
  }

  private async ensureSession(): Promise<avSession.AVSession> {
    if (this.session !== null) return this.session
    try {
      const session = await avSession.createAVSession(this.context, 'OrahakoAudio', 'audio')
      session.on('play', (): void => {
        this.emitAction('play')
        const payload: Record<string, Object> = {}
        this.play(payload).catch((error: BusinessError) => this.handleError(error))
      })
      // @SuppressWarnings syscap
      session.on('pause', (): void => {
        this.emitAction('pause')
        this.pause().catch((error: BusinessError) => this.handleError(error))
      })
      session.on('stop', (): void => {
        this.emitAction('stop')
        this.stop().catch((error: BusinessError) => this.handleError(error))
      })
      await session.activate()
      this.session = session
      this.syncControlCommands()
      return session
    } catch (error) {
      throw new Error(String(error))
    }
  }

  private syncControlCommands(): void {
    const session = this.session
    if (session === null) return
    try {
      if (this.canNext && !this.nextCommandBound) {
        // @SuppressWarnings syscap
        session.on('playNext', (): void => this.emitAction('next'))
        this.nextCommandBound = true
      } else if (!this.canNext && this.nextCommandBound) {
        session.off('playNext')
        this.nextCommandBound = false
      }
      if (this.canPrevious && !this.previousCommandBound) {
        // @SuppressWarnings syscap
        session.on('playPrevious', (): void => this.emitAction('previous'))
        this.previousCommandBound = true
      } else if (!this.canPrevious && this.previousCommandBound) {
        session.off('playPrevious')
        this.previousCommandBound = false
      }
      if (this.canSeek && !this.seekCommandBound) {
        session.on('seek', (positionMs: number): void => {
          this.emitAction('seek', positionMs)
          try {
            this.performSeek(positionMs)
          } catch (error) {
            this.handleError(error)
          }
        })
        this.seekCommandBound = true
      } else if (!this.canSeek && this.seekCommandBound) {
        session.off('seek')
        this.seekCommandBound = false
      }
    } catch {
      // Ignore control command update failures when session is inactive.
    }
  }

  private async updateLaunchAbility(): Promise<void> {
    const session = this.session
    if (session === null) return
    const want: Want = {
      bundleName: this.context.abilityInfo.bundleName,
      abilityName: this.context.abilityInfo.name,
    }
    if (this.deepLink !== undefined) {
      want.uri = this.deepLink
      want.parameters = { deepLink: this.deepLink }
    }
    try {
      const agent = await wantAgent.getWantAgent({
        wants: [want],
        actionType: wantAgent.OperationType.START_ABILITY,
        requestCode: 0,
        actionFlags: [wantAgent.WantAgentFlags.UPDATE_PRESENT_FLAG],
      })
      await session.setLaunchAbility(agent)
      this.launchAgent = agent
    } catch (error) {
      throw new Error(String(error))
    }
  }

  private async syncMetadata(): Promise<void> {
    const session = this.session
    if (session === null) return
    const metadata: avSession.AVMetadata = {
      assetId: this.snapshot.trackId ?? 'orahako-audio',
    }
    if (this.title !== undefined) metadata.title = this.title
    if (this.artist !== undefined) metadata.artist = this.artist
    if (this.album !== undefined) metadata.album = this.album
    if (this.lyric !== undefined) metadata.lyric = this.lyric
    if (this.artworkPixelMap !== null) {
      metadata.mediaImage = this.artworkPixelMap
    } else if (this.artworkUrl !== undefined && Object.keys(this.artworkHeaders).length === 0) {
      metadata.mediaImage = this.artworkUrl
    }
    if (this.snapshot.durationMs > 0) metadata.duration = this.snapshot.durationMs
    try {
      await session.setAVMetadata(metadata)
    } catch {
      // Metadata synchronization must not interrupt native playback.
    }
  }

  private artworkCacheKey(url: string, headers: Record<string, string>): string {
    const keys = Object.keys(headers).sort()
    const pairs: string[] = []
    for (const key of keys) {
      pairs.push(`${key}:${headers[key]}`)
    }
    return `${url}\n${pairs.join('\n')}`
  }

  private refreshArtwork(): void {
    const url = this.artworkUrl
    if (url === undefined) {
      this.clearArtwork()
      return
    }
    const headers: Record<string, string> = {}
    for (const key of Object.keys(this.artworkHeaders)) {
      headers[key] = this.artworkHeaders[key]
    }
    const key = this.artworkCacheKey(url, headers)
    if (key === this.loadedArtworkKey && (this.artworkPixelMap !== null || this.activeArtworkSession !== null)) {
      return
    }
    this.clearArtwork()
    const generation = ++this.artworkGeneration
    this.loadedArtworkKey = key
    this.loadArtworkPixelMap(url, headers, generation).catch(() => {})
  }

  private clearArtwork(): void {
    ++this.artworkGeneration
    this.loadedArtworkKey = undefined
    const activeSession = this.activeArtworkSession
    this.activeArtworkSession = null
    if (activeSession !== null) {
      try {
        activeSession.close()
      } catch {
        // Ignore already closed sessions.
      }
    }
    const existing = this.artworkPixelMap
    this.artworkPixelMap = null
    if (existing !== null) {
      existing.release().catch(() => {})
    }
  }

  private async loadArtworkPixelMap(
    url: string,
    headers: Record<string, string>,
    generation: number,
  ): Promise<void> {
    let session: rcp.Session | null = null
    let imageSource: image.ImageSource | null = null
    let pixelMap: image.PixelMap | null = null
    const chunks: Uint8Array[] = []
    let receivedBytes = 0
    let tooLarge = false
    try {
      const rcpHeaders: rcp.RequestHeaders = {}
      for (const key of Object.keys(headers)) {
        rcpHeaders[key] = headers[key]
      }
      const eventsHandler: rcp.HttpEventsHandler = {
        onDataReceive: (data: ArrayBuffer): number => {
          if (receivedBytes + data.byteLength > ARTWORK_MAX_BYTES) {
            tooLarge = true
            return 0
          }
          chunks.push(new Uint8Array(data).slice())
          receivedBytes += data.byteLength
          return data.byteLength
        },
      }
      const configuration: rcp.SessionConfiguration = {
        requestConfiguration: {
          tracing: {
            httpEventsHandler: eventsHandler,
          },
        },
      }
      session = rcp.createSession(configuration)
      this.activeArtworkSession = session
      const request = new rcp.Request(url, 'GET', rcpHeaders)
      const response = await session.fetch(request)
      if (this.disposed || generation !== this.artworkGeneration || tooLarge) return
      if (response.statusCode < 200 || response.statusCode >= 300) return

      let buffer: ArrayBuffer | null = null
      if (chunks.length > 0 && receivedBytes > 0) {
        const merged = new Uint8Array(receivedBytes)
        let offset = 0
        for (const chunk of chunks) {
          merged.set(chunk, offset)
          offset += chunk.byteLength
        }
        buffer = merged.buffer as ArrayBuffer
      } else if (response.body && response.body.byteLength > 0 && response.body.byteLength <= ARTWORK_MAX_BYTES) {
        buffer = response.body
      }
      if (buffer === null) return

      imageSource = image.createImageSource(buffer)
      const info = await imageSource.getImageInfo()
      if (this.disposed || generation !== this.artworkGeneration) return
      const width = info.size.width
      const height = info.size.height
      if (width <= 0 || height <= 0) return

      const scale = Math.min(1, ARTWORK_MAX_DIMENSION / Math.max(width, height))
      const desiredWidth = Math.max(1, Math.round(width * scale))
      const desiredHeight = Math.max(1, Math.round(height * scale))
      const decodingOptions: image.DecodingOptions = {
        desiredSize: {
          width: desiredWidth,
          height: desiredHeight,
        },
      }
      pixelMap = await imageSource.createPixelMap(decodingOptions)
      if (this.disposed || generation !== this.artworkGeneration) {
        pixelMap.release().catch(() => {})
        pixelMap = null
        return
      }
      const previous = this.artworkPixelMap
      this.artworkPixelMap = pixelMap
      pixelMap = null
      if (previous !== null) {
        previous.release().catch(() => {})
      }
      await this.syncMetadata()
    } catch {
      if (pixelMap !== null) {
        pixelMap.release().catch(() => {})
      }
    } finally {
      if (imageSource !== null) {
        imageSource.release().catch(() => {})
      }
      if (session !== null) {
        if (this.activeArtworkSession === session) {
          this.activeArtworkSession = null
        }
        try {
          session.close()
        } catch {
          // Ignore already closed sessions.
        }
      }
    }
  }

  private syncPlaybackState(): void {
    const session = this.session
    if (session === null) return
    const state: avSession.AVPlaybackState = {
      state: this.avPlaybackState(),
      position: {
        elapsedTime: this.snapshot.positionMs,
        updateTime: this.snapshot.updatedAtMs,
      },
      speed: this.snapshot.playbackRate,
      loopMode: this.snapshot.loop ? avSession.LoopMode.LOOP_MODE_SINGLE : avSession.LoopMode.LOOP_MODE_SEQUENCE,
      isFavorite: false,
    }
    if (this.snapshot.bufferedPositionMs !== undefined) {
      state.bufferedTime = this.snapshot.bufferedPositionMs
    }
    session.setAVPlaybackState(state).catch(() => {})
  }

  private avPlaybackState(): avSession.PlaybackState {
    if (this.snapshot.status === 'playing') return avSession.PlaybackState.PLAYBACK_STATE_PLAY
    if (this.snapshot.status === 'paused') return avSession.PlaybackState.PLAYBACK_STATE_PAUSE
    if (this.snapshot.status === 'buffering') return avSession.PlaybackState.PLAYBACK_STATE_PREPARE
    if (this.snapshot.status === 'ended') return avSession.PlaybackState.PLAYBACK_STATE_COMPLETED
    if (this.snapshot.status === 'error') return avSession.PlaybackState.PLAYBACK_STATE_ERROR
    return avSession.PlaybackState.PLAYBACK_STATE_STOP
  }

  private startBackgroundTask(): void {
    this.backgroundTaskDesired = true
    if (this.backgroundTaskRunning) return
    this.backgroundTaskRunning = true
    this.runBackgroundTask().catch(() => {
      this.backgroundTaskRunning = false
    })
  }

  private async runBackgroundTask(): Promise<void> {
    try {
      await this.updateLaunchAbility()
      const agent = this.launchAgent
      if (agent === null) {
        this.backgroundTaskRunning = false
        return
      }
      await backgroundTaskManager.startBackgroundRunning(
        this.context,
        backgroundTaskManager.BackgroundMode.AUDIO_PLAYBACK,
        agent,
      )
      if (!this.backgroundTaskDesired || this.disposed) {
        await backgroundTaskManager.stopBackgroundRunning(this.context)
        this.backgroundTaskRunning = false
      }
    } catch {
      this.backgroundTaskRunning = false
    }
  }

  private stopBackgroundTask(): void {
    this.backgroundTaskDesired = false
    if (!this.backgroundTaskRunning) return
    this.backgroundTaskRunning = false
    backgroundTaskManager.stopBackgroundRunning(this.context).catch(() => {})
  }

  private handleError(error: Object): void {
    if (this.disposed) return
    this.snapshot.status = 'error'
    this.snapshot.errorMessage = String(error)
    this.snapshot.updatedAtMs = Date.now()
    this.stopBackgroundTask()
    this.syncPlaybackState()
    this.emitState(true)
  }

  private emitAction(action: string, positionMs?: number): void {
    if (this.disposed) return
    NativeState.dispatch('capabilityEvent', new CapabilityEvent(
      ACTION_EVENT,
      new MediaPlaybackAction(action, positionMs, this.snapshot.trackId),
    ))
  }

  private emitState(force: boolean): void {
    if (this.disposed) return
    const now = Date.now()
    if (!force && now - this.lastStateEmitMs < STATE_EMIT_INTERVAL_MS) return
    this.lastStateEmitMs = now
    NativeState.dispatch('capabilityEvent', new CapabilityEvent(STATE_EVENT, this.currentSnapshot()))
  }

  private currentSnapshot(): MediaPlaybackSnapshot {
    const snapshot = new MediaPlaybackSnapshot()
    snapshot.status = this.snapshot.status
    snapshot.positionMs = this.snapshot.positionMs
    snapshot.durationMs = this.snapshot.durationMs
    if (this.snapshot.bufferedPositionMs !== undefined) {
      snapshot.bufferedPositionMs = this.snapshot.bufferedPositionMs
    }
    snapshot.playbackRate = this.snapshot.playbackRate
    snapshot.volume = this.snapshot.volume
    snapshot.muted = this.snapshot.muted
    snapshot.loop = this.snapshot.loop
    snapshot.updatedAtMs = this.snapshot.updatedAtMs
    if (this.snapshot.trackId !== undefined) snapshot.trackId = this.snapshot.trackId
    if (this.snapshot.errorMessage !== undefined) snapshot.errorMessage = this.snapshot.errorMessage
    return snapshot
  }

  private resetSnapshot(): void {
    this.snapshot.status = 'idle'
    this.snapshot.positionMs = 0
    this.snapshot.durationMs = 0
    this.snapshot.bufferedPositionMs = undefined
    this.snapshot.playbackRate = 1
    this.snapshot.volume = 1
    this.snapshot.muted = false
    this.snapshot.loop = false
    this.snapshot.updatedAtMs = Date.now()
    this.snapshot.trackId = undefined
    this.snapshot.errorMessage = undefined
  }

  private requirePlayer(): media.AVPlayer {
    if (this.player === null) throw new Error('No media track is loaded')
    return this.player
  }

  private canSetSpeed(): boolean {
    return this.playerState === 'prepared' || this.playerState === 'playing' ||
      this.playerState === 'paused' || this.playerState === 'completed'
  }

  private canSetVolume(): boolean {
    return this.canSetSpeed()
  }

  private effectivePlaybackRate(rate: number): number {
    if (rate <= 0.375) return 0.25
    if (rate < 0.625) return 0.5
    if (rate < 0.875) return 0.75
    if (rate < 1.125) return 1.0
    if (rate < 1.375) return 1.25
    if (rate < 1.625) return 1.5
    if (rate < 1.875) return 1.75
    return 2.0
  }

  private playbackSpeed(rate: number): media.PlaybackSpeed {
    if (rate <= 0.375) return SPEED_0_25
    if (rate < 0.625) return SPEED_0_50
    if (rate < 0.875) return SPEED_0_75
    if (rate < 1.125) return SPEED_1_00
    if (rate < 1.375) return SPEED_1_25
    if (rate < 1.625) return SPEED_1_50
    if (rate < 1.875) return SPEED_1_75
    return SPEED_2_00
  }

  private hasKey(payload: Record<string, Object>, key: string): boolean {
    return Object.keys(payload).indexOf(key) >= 0
  }

  private hasLyricUpdate(payload: Record<string, Object>): boolean {
    if (this.hasKey(payload, 'lyric')) return true
    const rawExtras = payload['extras']
    if (rawExtras !== undefined && rawExtras !== null && typeof rawExtras === 'object' && !Array.isArray(rawExtras)) {
      return this.hasKey(rawExtras as Record<string, Object>, 'lyricInfo')
    }
    return false
  }

  private resolveLyricFromPayload(payload: Record<string, Object>): string | undefined {
    if (this.hasKey(payload, 'lyric')) {
      return optionalString(payload, 'lyric')
    }
    const rawExtras = payload['extras']
    if (rawExtras === undefined || rawExtras === null || typeof rawExtras !== 'object' || Array.isArray(rawExtras)) {
      return undefined
    }
    const extras = rawExtras as Record<string, Object>
    const rawLyricInfo = extras['lyricInfo']
    if (typeof rawLyricInfo !== 'string') return undefined
    try {
      const parsed = JSON.parse(rawLyricInfo) as Record<string, Object>
      const lyric = parsed['lyric']
      if (typeof lyric === 'string' && lyric.trim().length > 0) {
        return lyric
      }
    } catch {
      // Ignore malformed OEM lyric payloads.
    }
    return undefined
  }

  private validateHttpUrl(url: string, field: string): void {
    if (!/^https?:\/\//i.test(url)) throw new Error(`${field} must be an http:// or https:// URL`)
  }

  private optionalHttpUrl(value: Object | undefined, field: string): string | undefined {
    if (value === undefined || value === null) return undefined
    if (typeof value !== 'string') throw new Error(`${field} must be a string`)
    const url = value.trim()
    if (url.length === 0) return undefined
    this.validateHttpUrl(url, field)
    return url
  }

  private stringRecord(value: Object | undefined, field: string): Record<string, string> {
    const result: Record<string, string> = {}
    if (value === undefined || value === null) return result
    if (typeof value !== 'object' || Array.isArray(value)) throw new Error(`${field} must be an object`)
    const record = value as Record<string, Object>
    for (const key of Object.keys(record)) {
      const item = record[key]
      if (typeof item !== 'string') throw new Error(`${field}.${key} must be a string`)
      result[key] = item
    }
    return result
  }

  private optionalBoolean(value: Object | undefined, field: string): boolean | undefined {
    if (value === undefined || value === null) return undefined
    if (typeof value !== 'boolean') throw new Error(`${field} must be a boolean`)
    return value
  }

  private nonNegativeNumber(value: Object | undefined, field: string): number | undefined {
    if (value === undefined || value === null) return undefined
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
      throw new Error(`${field} must be a non-negative finite number`)
    }
    return value
  }

  private positiveNumber(value: Object | undefined, field: string): number | undefined {
    if (value === undefined || value === null) return undefined
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
      throw new Error(`${field} must be a positive finite number`)
    }
    return value
  }

  private volume(value: Object | undefined): number | undefined {
    const volume = this.nonNegativeNumber(value, 'volume')
    if (volume !== undefined && volume > 1) throw new Error('volume must be between 0 and 1')
    return volume
  }
}
