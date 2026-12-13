import { rcp } from '@kit.RemoteCommunicationKit'
import { util } from '@kit.ArkTS'

const base64 = new util.Base64Helper()
const utf8Decoder = util.TextDecoder.create('utf-8', { ignoreBOM: true })
const MAX_RESPONSE_BYTES = 64 * 1024 * 1024

interface FormDataEntry {
  type: string
  key: string
  value: string
  fileName?: string
  contentType?: string
}

class HostHttpResponse {
  readonly status: number
  readonly url: string
  readonly headers: Record<string, string | Array<string>>
  readonly data: string | Object
  readonly isBase64: boolean

  constructor(
    status: number,
    url: string,
    headers: Record<string, string | Array<string>>,
    data: string | Object,
    isBase64: boolean,
  ) {
    this.status = status
    this.url = url
    this.headers = headers
    this.data = data
    this.isBase64 = isBase64
  }
}

interface HostHttpRequest {
  method: string
  url: string
  headers: Record<string, string>
  body?: string
  formData?: Array<FormDataEntry>
  responseType: string
  connectTimeout: number
  readTimeout: number
  followRedirects: boolean
}

export class HttpHandler {
  private readonly sessions: Map<number, rcp.Session> = new Map()

  cancel(callId: number): void {
    const session = this.sessions.get(callId)
    if (!session) return
    this.sessions.delete(callId)
    try {
      session.cancel()
    } catch {
      // The request may already have completed.
    }
    try {
      session.close()
    } catch {
      // The request may already have completed.
    }
  }

  dispose(): void {
    const sessions = Array.from(this.sessions.values())
    this.sessions.clear()
    for (const session of sessions) {
      try {
        session.cancel()
      } catch {
        // The request may already have completed.
      }
      try {
        session.close()
      } catch {
        // The request may already have completed.
      }
    }
  }

  async request(callId: number, requestJson: string): Promise<string> {
    const request = JSON.parse(requestJson) as HostHttpRequest
    const method = request.method.toUpperCase()
    const headers: rcp.RequestHeaders = {}
    Object.keys(request.headers).forEach((key) => {
      headers[key] = request.headers[key]
    })

    let content: rcp.RequestContent | undefined = undefined
    if (request.formData && request.formData.length > 0) {
      const fields: rcp.MultipartFormFields = {}
      for (const entry of request.formData) {
        if (entry.type === 'base64File') {
          const bytes = base64.decodeSync(entry.value)
          const formFile: rcp.FormFieldFileValue = {
            contentType: entry.contentType ?? 'application/octet-stream',
            remoteFileName: entry.fileName ?? 'file',
            contentOrPath: { content: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) },
          }
          fields[entry.key] = formFile
        } else {
          fields[entry.key] = entry.value
        }
      }
      content = new rcp.MultipartForm(fields)
    } else if (request.body !== undefined && method !== 'GET' && method !== 'HEAD') {
      content = request.body
    } else if (method === 'POST' || method === 'PUT' || method === 'PATCH') {
      // Ensure servers such as IIS/ASP.NET receive an explicit Content-Length: 0 on bodyless POST/PUT/PATCH.
      content = ''
    }

    const rcpRequest = new rcp.Request(request.url, method, headers, content)
    rcpRequest.configuration = {
      transfer: {
        autoRedirect: request.followRedirects,
        timeout: {
          connectMs: request.connectTimeout,
          transferMs: request.readTimeout,
        },
      },
    }

    let session: rcp.Session | null = null
    const chunks: Array<Uint8Array> = []
    let receivedBytes = 0
    let responseTooLarge = false
    const eventsHandler: rcp.HttpEventsHandler = {
      onDataReceive: (data: ArrayBuffer): number => {
        if (receivedBytes + data.byteLength > MAX_RESPONSE_BYTES) {
          responseTooLarge = true
          return 0
        }
        chunks.push(new Uint8Array(data).slice())
        receivedBytes += data.byteLength
        return data.byteLength
      },
    }
    const configuration: rcp.SessionConfiguration = {
      cacheControl: { noCache: true, noStore: true },
      requestConfiguration: {
        tracing: { httpEventsHandler: eventsHandler },
      },
    }
    try {
      session = rcp.createSession(configuration)
      this.sessions.set(callId, session)
      const response = await session.fetch(rcpRequest)
      if (responseTooLarge) throw new Error('HTTP response body exceeds 64 MiB')
      const normalized: Record<string, string | Array<string>> = {}
      const rawHeaders = response.headers as Record<string, string | Array<string> | undefined>
      Object.keys(rawHeaders).forEach((key) => {
        const value = rawHeaders[key]
        if (value !== undefined) {
          normalized[key.toLowerCase()] = value
        }
      })

      const binary = request.responseType === 'arraybuffer' || request.responseType === 'blob'
      let data: string | Object = ''
      let isBase64 = false
      let bytes: Uint8Array | null = null
      if (chunks.length > 0) {
        bytes = new Uint8Array(receivedBytes)
        let offset = 0
        for (const chunk of chunks) {
          bytes.set(chunk, offset)
          offset += chunk.byteLength
        }
      } else if (response.body && response.body.byteLength > 0) {
        if (response.body.byteLength > MAX_RESPONSE_BYTES) {
          throw new Error('HTTP response body exceeds 64 MiB')
        }
        bytes = new Uint8Array(response.body)
      }
      if (bytes !== null && bytes.byteLength > 0) {
        if (binary) {
          data = base64.encodeToStringSync(bytes)
          isBase64 = true
        } else {
          const text = utf8Decoder.decodeToString(bytes)
          if (request.responseType === 'json') {
            try {
              data = JSON.parse(text) as Object
            } catch {
              data = text
            }
          } else {
            data = text
          }
        }
      }

      const finalUrl = response.effectiveUrl ? response.effectiveUrl.href : request.url
      return JSON.stringify(new HostHttpResponse(response.statusCode, finalUrl, normalized, data, isBase64))
    } catch (error) {
      if (responseTooLarge) throw new Error('HTTP response body exceeds 64 MiB')
      throw new Error(String(error))
    } finally {
      if (session !== null) {
        if (this.sessions.get(callId) === session) this.sessions.delete(callId)
        try {
          session.close()
        } catch {
          // Preserve the HTTP result when closing an already-terminated session.
        }
      }
    }
  }
}
