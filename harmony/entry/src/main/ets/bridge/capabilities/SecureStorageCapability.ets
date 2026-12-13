import { common } from '@kit.AbilityKit'
import { util } from '@kit.ArkTS'
import { fileIo } from '@kit.CoreFileKit'
import { cryptoFramework } from '@kit.CryptoArchitectureKit'
import { huks } from '@kit.UniversalKeystoreKit'
import { CapabilityDescriptor, NativeCapability, requiredString } from './NativeCapability'

const KEY_ALIAS = 'orahako.harmony.secure.v1'
const VAULT_FILE_NAME = 'orahako-secure-v1.bin'
const VAULT_VERSION = 1
const NONCE_SIZE = 12
const AE_TAG_SIZE = 16
const CHUNK_SIZE = 16 * 1024
const utf8Encoder = util.TextEncoder.create('utf-8')
const utf8Decoder = util.TextDecoder.create('utf-8', { ignoreBOM: true })

class EmptyResult {}

class ClearedResult {
  readonly cleared: boolean = true
}

class KeysResult {
  readonly keys: Array<string>

  constructor(keys: Array<string>) {
    this.keys = keys
  }
}

class SecureValueResult {
  readonly value: string | null

  constructor(value: string | null) {
    this.value = value
  }
}

export class SecureStorageCapability implements NativeCapability {
  readonly descriptor: CapabilityDescriptor = {
    id: 'native.secure-storage',
    version: 1,
    methods: ['getItem', 'setItem', 'removeItem', 'get', 'set', 'remove', 'clear', 'keys'],
  }

  private readonly vaultPath: string
  private values: Map<string, string> = new Map()
  private loaded: boolean = false
  private queue: Promise<void> = Promise.resolve()

  constructor(context: common.Context) {
    this.vaultPath = `${context.filesDir}/${VAULT_FILE_NAME}`
  }

  async invoke(method: string, payload: Record<string, Object>): Promise<Object> {
    try {
      return await this.enqueue<Object>(async (): Promise<Object> => {
        await this.load()
        if (method === 'clear') {
          await this.persist(new Map())
          return new ClearedResult()
        }
        if (method === 'keys') return new KeysResult(Array.from(this.values.keys()))

        const normalized = method === 'get' ? 'getItem' : method === 'set' ? 'setItem' :
          method === 'remove' ? 'removeItem' : method
        const key = requiredString(payload, 'key')
        if (normalized === 'getItem') return new SecureValueResult(this.values.get(key) ?? null)
        if (normalized === 'setItem') {
          const rawValue = payload['value']
          if (typeof rawValue !== 'string') throw new Error('value must be a string')
          const next = new Map(this.values)
          next.set(key, rawValue)
          await this.persist(next)
          return new EmptyResult()
        }
        if (normalized === 'removeItem') {
          const next = new Map(this.values)
          next.delete(key)
          await this.persist(next)
          return new EmptyResult()
        }
        throw new Error(`Unsupported native.secure-storage method: ${method}`)
      })
    } catch (error) {
      throw new Error(String(error))
    }
  }

  private enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.queue.then(() => operation())
    this.queue = result.then(() => {}, () => {})
    return result
  }

  private async load(): Promise<void> {
    if (this.loaded) return
    const hasVault = fileIo.accessSync(this.vaultPath)
    const hasKey = await huks.hasKeyItem(KEY_ALIAS, this.emptyOptions())
    if (hasVault && !hasKey) {
      throw new Error('Secure storage key is missing while the encrypted vault still exists')
    }
    if (!hasKey) await huks.generateKeyItem(KEY_ALIAS, this.keyGenerationOptions())
    if (!hasVault) {
      this.loaded = true
      return
    }

    const encrypted = this.readFile(this.vaultPath)
    if (encrypted.length < 1 + NONCE_SIZE + AE_TAG_SIZE || encrypted[0] !== VAULT_VERSION) {
      throw new Error('Secure storage vault has an unsupported or corrupted format')
    }
    const nonce = encrypted.subarray(1, 1 + NONCE_SIZE)
    const ciphertext = encrypted.subarray(1 + NONCE_SIZE)
    const plaintext = await this.decrypt(ciphertext, nonce)
    const parsed = JSON.parse(utf8Decoder.decodeToString(plaintext)) as Object
    const restored: Map<string, string> = new Map()
    if (Array.isArray(parsed)) {
      for (const entry of parsed as Array<Array<Object>>) {
        if (!Array.isArray(entry) || entry.length !== 2 || typeof entry[0] !== 'string' || typeof entry[1] !== 'string') {
          throw new Error('Secure storage vault contains an invalid entry')
        }
        restored.set(entry[0], entry[1])
      }
    } else if (parsed !== null && typeof parsed === 'object') {
      const record = parsed as Record<string, Object>
      for (const key of Object.keys(record)) {
        const value = record[key]
        if (typeof value !== 'string') throw new Error('Secure storage vault contains a non-string value')
        restored.set(key, value)
      }
    } else {
      throw new Error('Secure storage vault is invalid')
    }
    this.values = restored
    this.loaded = true
  }

  private async persist(next: Map<string, string>): Promise<void> {
    const entries: Array<Array<string>> = []
    next.forEach((value, key) => {
      entries.push([key, value])
    })
    const plaintext = utf8Encoder.encodeInto(JSON.stringify(entries))
    const nonce = cryptoFramework.createRandom().generateRandomSync(NONCE_SIZE).data
    const ciphertext = await this.encrypt(plaintext, nonce)
    const encrypted = new Uint8Array(1 + NONCE_SIZE + ciphertext.length)
    encrypted[0] = VAULT_VERSION
    encrypted.set(nonce, 1)
    encrypted.set(ciphertext, 1 + NONCE_SIZE)
    this.writeAtomically(encrypted)
    // Publish the new in-memory state only after the atomic disk replacement succeeds.
    this.values = next
  }

  private keyGenerationOptions(): huks.HuksOptions {
    const properties: Array<huks.HuksParam> = [
      { tag: huks.HuksTag.HUKS_TAG_ALGORITHM, value: huks.HuksKeyAlg.HUKS_ALG_AES },
      { tag: huks.HuksTag.HUKS_TAG_KEY_SIZE, value: huks.HuksKeySize.HUKS_AES_KEY_SIZE_256 },
      {
        tag: huks.HuksTag.HUKS_TAG_PURPOSE,
        value: huks.HuksKeyPurpose.HUKS_KEY_PURPOSE_ENCRYPT | huks.HuksKeyPurpose.HUKS_KEY_PURPOSE_DECRYPT,
      },
      { tag: huks.HuksTag.HUKS_TAG_BLOCK_MODE, value: huks.HuksCipherMode.HUKS_MODE_GCM },
      { tag: huks.HuksTag.HUKS_TAG_PADDING, value: huks.HuksKeyPadding.HUKS_PADDING_NONE },
    ]
    const options: huks.HuksOptions = { properties }
    return options
  }

  private cryptoOptions(
    purpose: huks.HuksKeyPurpose,
    nonce: Uint8Array,
    aeTag?: Uint8Array,
  ): huks.HuksOptions {
    const properties: Array<huks.HuksParam> = [
      { tag: huks.HuksTag.HUKS_TAG_ALGORITHM, value: huks.HuksKeyAlg.HUKS_ALG_AES },
      { tag: huks.HuksTag.HUKS_TAG_KEY_SIZE, value: huks.HuksKeySize.HUKS_AES_KEY_SIZE_256 },
      { tag: huks.HuksTag.HUKS_TAG_PURPOSE, value: purpose },
      { tag: huks.HuksTag.HUKS_TAG_BLOCK_MODE, value: huks.HuksCipherMode.HUKS_MODE_GCM },
      { tag: huks.HuksTag.HUKS_TAG_PADDING, value: huks.HuksKeyPadding.HUKS_PADDING_NONE },
      { tag: huks.HuksTag.HUKS_TAG_NONCE, value: nonce },
    ]
    if (aeTag !== undefined) properties.push({ tag: huks.HuksTag.HUKS_TAG_AE_TAG, value: aeTag })
    const options: huks.HuksOptions = { properties }
    return options
  }

  private emptyOptions(): huks.HuksOptions {
    const options: huks.HuksOptions = { properties: [] }
    return options
  }

  private async encrypt(plaintext: Uint8Array, nonce: Uint8Array): Promise<Uint8Array> {
    return this.transform(plaintext, this.cryptoOptions(huks.HuksKeyPurpose.HUKS_KEY_PURPOSE_ENCRYPT, nonce))
  }

  private async decrypt(ciphertext: Uint8Array, nonce: Uint8Array): Promise<Uint8Array> {
    if (ciphertext.length < AE_TAG_SIZE) throw new Error('Secure storage vault authentication tag is missing')
    const body = ciphertext.subarray(0, ciphertext.length - AE_TAG_SIZE)
    const aeTag = ciphertext.subarray(ciphertext.length - AE_TAG_SIZE)
    return this.transform(
      body,
      this.cryptoOptions(huks.HuksKeyPurpose.HUKS_KEY_PURPOSE_DECRYPT, nonce, aeTag),
    )
  }

  private async transform(input: Uint8Array, options: huks.HuksOptions): Promise<Uint8Array> {
    let handle: number | null = null
    const chunks: Array<Uint8Array> = []
    let totalLength = 0
    try {
      const session = await huks.initSession(KEY_ALIAS, options)
      handle = session.handle
      let offset = 0
      while (input.length - offset > CHUNK_SIZE) {
        options.inData = input.subarray(offset, offset + CHUNK_SIZE)
        const updated = await huks.updateSession(handle, options)
        const output = updated.outData ?? new Uint8Array(0)
        chunks.push(output)
        totalLength += output.length
        offset += CHUNK_SIZE
      }
      options.inData = input.subarray(offset)
      const finished = await huks.finishSession(handle, options)
      handle = null
      const output = finished.outData ?? new Uint8Array(0)
      chunks.push(output)
      totalLength += output.length
    } catch (error) {
      if (handle !== null) {
        try {
          await huks.abortSession(handle, options)
        } catch {
          // Preserve the encryption/decryption failure that aborted the session.
        }
      }
      throw new Error(String(error))
    }

    const result = new Uint8Array(totalLength)
    let offset = 0
    for (const chunk of chunks) {
      result.set(chunk, offset)
      offset += chunk.length
    }
    return result
  }

  private readFile(path: string): Uint8Array {
    let file: fileIo.File | null = null
    try {
      file = fileIo.openSync(path, fileIo.OpenMode.READ_ONLY)
      const buffer = new ArrayBuffer(fileIo.statSync(file.fd).size)
      fileIo.readSync(file.fd, buffer)
      return new Uint8Array(buffer)
    } finally {
      if (file !== null) fileIo.closeSync(file)
    }
  }

  private writeAtomically(bytes: Uint8Array): void {
    const temporaryPath = `${this.vaultPath}.tmp`
    let file: fileIo.File | null = null
    let renamed = false
    try {
      file = fileIo.openSync(
        temporaryPath,
        fileIo.OpenMode.READ_WRITE | fileIo.OpenMode.CREATE | fileIo.OpenMode.TRUNC,
      )
      fileIo.writeSync(file.fd, bytes.buffer as ArrayBuffer)
      fileIo.fsyncSync(file.fd)
      fileIo.closeSync(file)
      file = null
      fileIo.renameSync(temporaryPath, this.vaultPath)
      renamed = true
    } finally {
      if (file !== null) {
        try {
          fileIo.closeSync(file)
        } catch {
          // Preserve the original write failure.
        }
      }
      if (!renamed) {
        try {
          if (fileIo.accessSync(temporaryPath)) fileIo.unlinkSync(temporaryPath)
        } catch {
          // Preserve the original write failure.
        }
      }
    }
  }
}
