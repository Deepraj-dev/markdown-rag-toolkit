import { APICallError, RetryError, UnsupportedFunctionalityError } from 'ai';

export type ModelCapability = 'embeddings' | 'structured_output' | 'tool_calling';

export interface UnsupportedModelCapability {
  readonly status: 'error';
  readonly code: 'UNSUPPORTED_MODEL_CAPABILITY';
  readonly provider: string;
  readonly model: string;
  readonly capability: ModelCapability;
  readonly suggestedFix: string;
  readonly message: string;
  /** Available for debugging. The stack is omitted from JSON serialization. */
  readonly stack?: string;
}

export interface ModelIdentity {
  readonly provider: string;
  readonly model: string;
}

const labels: Record<ModelCapability, string> = {
  embeddings: 'embeddings',
  structured_output: 'structured output',
  tool_calling: 'tool calling',
};

const fixes: Record<ModelCapability, string> = {
  embeddings: 'Select a provider and model that support embeddings using MDRAG_EMBEDDING_PROVIDER and MDRAG_EMBEDDING_MODEL or the embedding option. Rebuild the index if you change the embedding configuration.',
  structured_output: 'Select a generation provider and model that support JSON Schema using MDRAG_GENERATION_MODEL or the generation option.',
  tool_calling: 'Choose a generation model that supports tool calling, or retry without tools.',
};

const embeddingOnlyModels = new Set([
  'openai/text-embedding-3-small', 'openai/text-embedding-3-large', 'openai/text-embedding-ada-002',
  'google/gemini-embedding-001', 'google/gemini-embedding-2', 'google/gemini-embedding-2-preview', 'google/text-embedding-004',
]);

const legacyOpenAIChat = new Set(['gpt-3.5-turbo', 'gpt-4', 'gpt-4-turbo', 'gpt-4-32k']);
const toolCallingUnsupported = new Set(['openai/gpt-3.5-turbo-instruct', 'openai/gpt-4-0314']);
const generationOnlyModels = new Set([
  'openai/gpt-4.1-mini', 'openai/gpt-4.1', 'openai/gpt-4o', 'openai/gpt-4o-mini', 'openai/gpt-4-turbo',
  'google/gemini-2.5-flash', 'google/gemini-2.5-pro',
]);

export function unsupportedCapability(identity: ModelIdentity, capability: ModelCapability): UnsupportedModelCapability {
  const suggestedFix = fixes[capability];
  const message = `${identity.provider}/${identity.model} does not support ${labels[capability]}. ${suggestedFix}`;
  const failure: UnsupportedModelCapability = {
    status: 'error', code: 'UNSUPPORTED_MODEL_CAPABILITY', ...identity, capability, suggestedFix, message,
  };
  Object.defineProperty(failure, 'stack', { value: new Error(message).stack });
  return failure;
}

export function checkCapability(identity: ModelIdentity, capability: ModelCapability): UnsupportedModelCapability | undefined {
  const id = `${identity.provider}/${identity.model}`;
  const unavailable = capability === 'embeddings'
    ? identity.provider === 'anthropic' || generationOnlyModels.has(id)
    : embeddingOnlyModels.has(id)
      || (capability === 'tool_calling' && toolCallingUnsupported.has(id))
      || (capability === 'structured_output' && identity.provider === 'openai' && legacyOpenAIChat.has(identity.model));
  return unavailable ? unsupportedCapability(identity, capability) : undefined;
}

export function isUnsupportedModelCapability(value: unknown): value is UnsupportedModelCapability {
  return !!value && typeof value === 'object' && 'code' in value && value.code === 'UNSUPPORTED_MODEL_CAPABILITY';
}

const featureNames: Record<ModelCapability, RegExp> = {
  embeddings: /embed(?:dings?|dingmodel)?/i,
  structured_output: /json[ _-]?schema|response[ _-]?(?:format|schema|mime[ _-]?type)|structured[ _-]?outputs?|output[ _-]?config/i,
  tool_calling: /tools?|function[ _-]?calling|function[ _-]?declarations?/i,
};

export function underlyingProviderError(error: unknown): unknown {
  return RetryError.isInstance(error) ? error.lastError : error;
}

export async function withModelCapability<T>(
  identity: ModelIdentity,
  capability: ModelCapability,
  request: () => Promise<T>,
): Promise<T | UnsupportedModelCapability> {
  try {
    return await request();
  } catch (error) {
    const cause = underlyingProviderError(error);
    const feature = featureNames[capability];
    if (UnsupportedFunctionalityError.isInstance(cause) && feature.test(cause.functionality)) {
      return unsupportedCapability(identity, capability);
    }
    if (APICallError.isInstance(cause) && [400, 404, 405, 422, 501].includes(cause.statusCode ?? 0)) {
      const data = cause.data as { error?: { param?: unknown; code?: unknown; message?: unknown } } | undefined;
      const { param, code, message } = data?.error ?? {};
      const details = [cause.message, message, param].filter((part) => typeof part === 'string').join(' ');
      const rejection = /\b(?:not supported|unsupported|does not support|doesn['’]t support|only supported|not available for|not enabled for|unknown parameter|unrecognized (?:parameter|request argument))\b/i;
      if (feature.test(details) && (rejection.test(details) || code === 'unsupported_value' || code === 'unsupported_parameter')) {
        return unsupportedCapability(identity, capability);
      }
    }
    throw error;
  }
}
