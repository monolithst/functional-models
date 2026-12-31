import { z } from 'zod'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import {
  createMcpResponse,
  nilAnnotatedFunctionToOpenApi,
} from '@node-in-layers/mcp-server'
import {
  crossLayerPropsSchema,
  NilAnnotatedFunction,
  state,
} from '@node-in-layers/core'
import { JsonObj } from 'functional-models'
import { McpMcp } from './types.js'

type RegisteredTool = Readonly<{
  name: string
  description: string
  execute: (
    input: Readonly<Record<string, unknown>>
  ) => Promise<ReturnType<typeof createMcpResponse>>
}>

const toolInputSchema = z.object({
  args: z.record(z.string(), z.unknown()).optional(),
  crossLayerProps: crossLayerPropsSchema.optional(),
})

export const create = (): McpMcp => {
  const tools = state<ReadonlyArray<RegisteredTool>>([])

  const addFeature = <TProps extends JsonObj, TOutput extends JsonObj>(
    feature: NilAnnotatedFunction<TProps, TOutput>
  ) => {
    // @ts-ignore
    const openapi = nilAnnotatedFunctionToOpenApi(feature.name, feature)
    const tool: RegisteredTool = {
      name: feature.functionName,
      description: openapi.description || 'MCP function',
      execute: async (input: Readonly<Record<string, unknown>>) => {
        const args = (input.args ?? {}) as TProps
        const crossLayerProps = input.crossLayerProps as any
        const r = await feature(args, crossLayerProps)
        // @ts-ignore
        if (!r) {
          return createMcpResponse(null)
        }

        return createMcpResponse(r)
      },
    }
    const existing = tools.get().instance() ?? []
    tools.set(existing.concat([tool]))
  }

  const start = async () => {
    const server = new McpServer({
      name: '@functional-models/knowledge-mcp',
      version: '1.0.0',
    })
    const registered = tools.get().instance() ?? []
    registered.map(tool =>
      server.registerTool(
        tool.name,
        {
          description: tool.description,
          inputSchema: toolInputSchema,
        },
        tool.execute
      )
    )
    const transport = new StdioServerTransport()
    await server.connect(transport)
  }

  return {
    addFeature,
    start,
  }
}
