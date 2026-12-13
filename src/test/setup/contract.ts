import { z } from 'zod'
import { paths } from '../../docs/openapi.ts'

type DocumentedResponse = { content?: Record<string, { schema?: z.ZodType }> }
type DocumentedOperation = { responses: Record<string, DocumentedResponse> }
type DocumentedPaths = Record<string, Record<string, DocumentedOperation | undefined>>

type TestResponse = {
  status: number
  body: unknown
  request: { method: string; url: string }
}

// '/api/tags/{id}' -> /^\/api\/tags\/[^/]+$/
const templateToRegex = (template: string) =>
  new RegExp(`^${template.replace(/\{[^}]+\}/g, '[^/]+')}$`)

// Fails the test unless the route, its status code and the body are all in the OpenAPI document
export const expectContract = (response: TestResponse) => {
  const method = response.request.method.toLowerCase()
  const url = new URL(response.request.url).pathname
  const label = `${response.request.method} ${url} -> ${response.status}`

  const template = Object.keys(paths).find((path) => templateToRegex(path).test(url))
  if (!template) throw new Error(`${label}: the path is not in the OpenAPI document`)

  const operation = (paths as DocumentedPaths)[template][method]
  if (!operation) throw new Error(`${label}: the method is not documented for ${template}`)

  const documented = operation.responses[String(response.status)]
  if (!documented) {
    throw new Error(`${label}: this status is not documented (documented: ${Object.keys(operation.responses).join(', ')})`)
  }

  const schema = documented.content?.['application/json']?.schema
  if (!schema) return

  const result = schema.safeParse(response.body)
  if (!result.success) {
    throw new Error(`${label}: the body does not match the documented schema\n${z.prettifyError(result.error)}`)
  }
}
