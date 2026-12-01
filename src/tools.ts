import { randomUUID } from 'node:crypto';
import { jsonSchema } from 'ai';
import type { ToolSet, TypedToolCall } from 'ai';
import { z } from 'zod';

export interface ToolExecutionContext {
  readonly proposalId: string;
  readonly abortSignal?: AbortSignal;
}

export interface ToolDefinition<Schema extends z.ZodType = z.ZodType> {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: Schema;
  readonly requiresApproval?: boolean;
  execute(input: z.output<Schema>, context: ToolExecutionContext): unknown | Promise<unknown>;
}

const jsonValue = z.json();
type ToolInput = z.output<typeof jsonValue>;

export interface ToolProposal {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  /** Validated arguments as they will be passed to the tool. */
  readonly input: ToolInput;
}

export type ToolApproval = (proposal: ToolProposal) => boolean | Promise<boolean>;

export type ToolResult = {
  readonly name: string;
  readonly toolCallId: string;
} & (
  | { readonly status: 'invalid_input'; readonly message: string }
  | { readonly status: 'approval_required' | 'denied'; readonly proposal: ToolProposal }
  | { readonly status: 'executed'; readonly proposal: ToolProposal; readonly output: unknown }
  | { readonly status: 'failed'; readonly proposal: ToolProposal; readonly message: string }
);

/** Define a request-scoped tool and infer its executor's input type from the schema. */
export function defineTool<Schema extends z.ZodType>(definition: ToolDefinition<Schema>): ToolDefinition<Schema> {
  validateDefinition(definition);
  return Object.freeze({ ...definition });
}

function validateDefinition(definition: ToolDefinition): void {
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(definition.name)) {
    throw new Error('Tool names must contain 1–64 letters, digits, underscores, or hyphens.');
  }
  if (!definition.description.trim()) throw new Error(`Tool "${definition.name}" needs a description.`);
}

export function prepareTools(tools: readonly ToolDefinition[]) {
  const definitions = new Map<string, ToolDefinition>();
  const descriptions: ToolSet = Object.create(null);

  for (const definition of tools) {
    validateDefinition(definition);
    if (definitions.has(definition.name)) throw new Error(`Duplicate tool name "${definition.name}".`);
    definitions.set(definition.name, Object.freeze({ ...definition }));
    // Supply only a descriptor to the AI SDK. Local validation and execution happen after planning.
    descriptions[definition.name] = {
      description: definition.description,
      inputSchema: jsonSchema(z.toJSONSchema(definition.inputSchema, { io: 'input' })),
    };
  }

  return { definitions, descriptions };
}

function freezeInput(value: ToolInput): ToolInput {
  if (value !== null && typeof value === 'object') {
    for (const item of Object.values(value)) freezeInput(item);
    Object.freeze(value);
  }
  return value;
}

export async function executeToolCalls(
  calls: readonly TypedToolCall<ToolSet>[],
  definitions: ReadonlyMap<string, ToolDefinition>,
  approve: ToolApproval | undefined,
  abortSignal?: AbortSignal,
): Promise<ToolResult[]> {
  const results: ToolResult[] = [];
  const seen = new Set<string>();
  for (const call of calls) {
    abortSignal?.throwIfAborted();
    const base = { name: call.toolName, toolCallId: call.toolCallId };
    const definition = definitions.get(call.toolName);
    if (!definition || call.invalid || call.providerExecuted || !call.toolCallId || seen.has(call.toolCallId)) {
      results.push({ ...base, status: 'invalid_input', message: 'Unrecognized, malformed, or repeated tool call.' });
      continue;
    }
    seen.add(call.toolCallId);

    const parsed = await definition.inputSchema.safeParseAsync(call.input);
    const validated = parsed.success ? jsonValue.safeParse(parsed.data) : undefined;
    if (!validated?.success) {
      results.push({ ...base, status: 'invalid_input', message: 'Arguments must match the tool schema and contain JSON values.' });
      continue;
    }

    const proposal = Object.freeze({
      id: randomUUID(),
      name: definition.name,
      description: definition.description,
      input: freezeInput(validated.data),
    });
    if (definition.requiresApproval && !approve) {
      results.push({ ...base, status: 'approval_required', proposal });
      continue;
    }
    abortSignal?.throwIfAborted();
    if (definition.requiresApproval && await approve?.(proposal) !== true) {
      results.push({ ...base, status: 'denied', proposal });
      continue;
    }

    abortSignal?.throwIfAborted();
    try {
      const output = await definition.execute(structuredClone(proposal.input), { proposalId: proposal.id, abortSignal });
      results.push({ ...base, status: 'executed', proposal, output });
    } catch (error) {
      if (abortSignal?.aborted) throw error;
      results.push({
        ...base, status: 'failed', proposal,
        message: error instanceof Error ? error.message : 'Tool execution failed.',
      });
    }
  }
  return results;
}

export function summarizeTools(results: readonly ToolResult[]): string {
  const messages: Record<ToolResult['status'], string> = {
    executed: 'completed.',
    approval_required: 'requires approval.',
    denied: 'was declined.',
    invalid_input: 'received invalid arguments.',
    failed: 'failed.',
  };
  return results.map(({ name, status }) => `${name} ${messages[status]}`).join('\n');
}
