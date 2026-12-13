import { rcp } from '@kit.RemoteCommunicationKit'
import { util } from '@kit.ArkTS'

const base64 = new util.Base64Helper()
const utf8Decoder = util.TextDecoder.create('utf-8', { ignoreBOM: true })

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
  async request(requestJson: string): Promise<string> {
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
    try {
      session = rcp.createSession()
      const response = await session.fetch(rcpRequest)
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
      const bodyBuffer = response.body
      if (bodyBuffer && bodyBuffer.byteLength > 0) {
        const bytes = new Uint8Array(bodyBuffer)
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
      throw new Error(String(error))
    } finally {
      try {
        session?.close()
      } catch {
        // Preserve the HTTP result when closing an already-terminated session.
      }
    }
  }
}
