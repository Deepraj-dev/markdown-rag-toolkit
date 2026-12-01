import { createHash } from 'node:crypto';
import { createOpenAI } from '@ai-sdk/openai';
import type { EmbeddingModel, LanguageModel } from 'ai';
import type { ModelIdentity } from './capabilities.js';

export type ModelProvider = 'openai' | 'anthropic' | 'google' | 'openai-compatible';

export interface ModelSelection {
  readonly provider: ModelProvider;
  readonly model: string;
  /** API root for an OpenAI-compatible endpoint, including its version path. */
  readonly baseURL?: string;
}

export type ProviderEmbeddingModel = Exclude<EmbeddingModel, string>;
export type ProviderGenerationModel = Exclude<LanguageModel, string>;
type ModelRole = 'embedding' | 'generation';
const defaultOpenAIBaseURL = 'https://api.openai.com/v1';

interface ResolvedSelection {
  readonly identity: ModelIdentity;
  readonly endpointId?: string;
  embedding(): Promise<ProviderEmbeddingModel>;
  generation(): Promise<ProviderGenerationModel>;
}

export function isModelProvider(value: string): value is ModelProvider {
  return value === 'openai' || value === 'anthropic' || value === 'google' || value === 'openai-compatible';
}

function endpoint(value: string): string {
  let url: URL | undefined;
  try {
    url = new URL(value);
  } catch {
    // Report the same configuration error as for an unsupported URL.
  }
  if (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new Error('The model base URL must be an HTTP or HTTPS API root without credentials, a query string, or a fragment.');
  }
  return url.href.replace(/\/+$/, '');
}

function resolveSelection(role: ModelRole, selection?: ModelSelection): ResolvedSelection {
  const prefix = `MDRAG_${role.toUpperCase()}`;
  const provider = selection?.provider ?? (process.env[`${prefix}_PROVIDER`]?.trim() || 'openai');
  if (!isModelProvider(provider)) {
    throw new Error(`Unknown ${role} provider "${provider}". Choose openai, anthropic, google, or openai-compatible.`);
  }
  const defaultModel = provider === 'openai' ? (role === 'embedding' ? 'text-embedding-3-small' : 'gpt-4.1-mini') : '';
  const model = selection ? selection.model.trim() : (process.env[`${prefix}_MODEL`]?.trim() || defaultModel);
  if (!model) throw new Error(`Set ${prefix}_MODEL or supply a model in the ${role} option.`);

  if (selection?.baseURL && provider !== 'openai-compatible' && provider !== 'openai') {
    throw new Error('Set baseURL only for openai-compatible or OpenAI model selections.');
  }
  const rawUrl = provider === 'openai-compatible'
    ? (selection?.baseURL ?? process.env[`${prefix}_BASE_URL`]?.trim())
    : provider === 'openai' ? (selection?.baseURL ?? process.env.OPENAI_BASE_URL?.trim()) : undefined;
  const baseURL = rawUrl ? endpoint(rawUrl) : undefined;
  const defaultOpenAiEndpoint = provider === 'openai' && baseURL === defaultOpenAIBaseURL;
  const endpointId = baseURL && !defaultOpenAiEndpoint ? createHash('sha256').update(baseURL).digest('hex') : undefined;

  async function compatible() {
    if (!baseURL) throw new Error(`Set ${prefix}_BASE_URL or supply a baseURL in the ${role} option.`);
    const { createOpenAICompatible } = await import('@ai-sdk/openai-compatible');
    return createOpenAICompatible({
      name: 'openai-compatible',
      baseURL,
      apiKey: process.env[`${prefix}_API_KEY`]?.trim() || process.env.OPENAI_COMPATIBLE_API_KEY?.trim() || undefined,
      supportsStructuredOutputs: true,
    });
  }

  return {
    identity: { provider, model },
    endpointId,
    async embedding() {
      switch (provider) {
        case 'openai': return createOpenAI({ baseURL: baseURL ?? defaultOpenAIBaseURL }).embeddingModel(model);
        case 'google': return (await import('@ai-sdk/google')).google.embedding(model);
        case 'openai-compatible': return (await compatible()).embeddingModel(model);
        case 'anthropic': throw new Error('Select a provider with an embedding model.');
      }
    },
    async generation() {
      switch (provider) {
        case 'openai': return createOpenAI({ baseURL: baseURL ?? defaultOpenAIBaseURL }).chat(model);
        case 'anthropic': return (await import('@ai-sdk/anthropic')).anthropic(model);
        case 'google': return (await import('@ai-sdk/google')).google(model);
        case 'openai-compatible': return (await compatible()).chatModel(model);
      }
    },
  };
}

function directSelection<T extends ProviderEmbeddingModel | ProviderGenerationModel>(model: T, selection?: ModelSelection) {
  if (selection) throw new Error('Choose either a provider selection or a direct AI SDK model for each operation.');
  const prefix = model.provider.split('.')[0];
  const identity = { provider: isModelProvider(prefix) ? prefix : model.provider, model: model.modelId };
  return { identity, endpointId: undefined, getModel: async () => model };
}

export function selectEmbedding(selection?: ModelSelection, model?: ProviderEmbeddingModel) {
  if (model) return directSelection(model, selection);
  const resolved = resolveSelection('embedding', selection);
  return { identity: resolved.identity, endpointId: resolved.endpointId, getModel: resolved.embedding };
}

export function selectGeneration(selection?: ModelSelection, model?: ProviderGenerationModel) {
  if (model) return directSelection(model, selection);
  const resolved = resolveSelection('generation', selection);
  return { identity: resolved.identity, getModel: resolved.generation };
}
