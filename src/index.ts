export { parseMarkdown } from './markdown.js';
export type { MarkdownSection } from './markdown.js';
export { convertToMarkdown } from './convert.js';
export type { ConversionResult, DocumentFormat } from './convert.js';
export { index } from './index-documents.js';
export type { IndexedPassage, IndexOptions, IndexSummary, MarkdownIndex } from './index-documents.js';
export { search } from './search.js';
export type { SearchOptions, SearchResult } from './search.js';
export { ask } from './ask.js';
export type { AnswerPassage, AskOptions, AskResult, Citation } from './ask.js';
export { isUnsupportedModelCapability } from './capabilities.js';
export type { ModelCapability, UnsupportedModelCapability } from './capabilities.js';
export type { ModelProvider, ModelSelection } from './models.js';
export { defineTool } from './tools.js';
export type { ToolApproval, ToolDefinition, ToolExecutionContext, ToolProposal, ToolResult } from './tools.js';
export { evaluate } from './evaluate.js';
export type {
  EvaluateOptions, EvaluationAnswer, EvaluationCase, EvaluationCaseReport, EvaluationReport, EvaluationRetrieval,
  EvaluationSource, FactJudgment,
} from './evaluate.js';
