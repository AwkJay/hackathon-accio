import { isDomainError } from '@/core/errors';

// REQ:M3
// REQ:M5
export interface McpToolResponse {
  [key: string]: unknown;
  content: Array<{ type: 'text'; text: string }>;
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
}

export function okToolResult(data: Record<string, unknown>): McpToolResponse {
  return {
    content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
    structuredContent: data,
    isError: false,
  };
}

export function errToolResult(err: unknown): McpToolResponse {
  if (isDomainError(err)) {
    const payload = {
      error: true,
      code: err.code,
      message: err.message,
      ...(err.violatedConstraints.length > 0
        ? { violated_constraints: err.violatedConstraints }
        : {}),
      ...(err.details ? { details: err.details } : {}),
      ...(err.safeAlternatives.length > 0
        ? { safe_alternatives: err.safeAlternatives }
        : {}),
    };
    return {
      content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
      structuredContent: payload,
      isError: true,
    };
  }

  const message = err instanceof Error ? err.message : 'Unexpected tool error';
  const payload = {
    error: true,
    code: 'INTERNAL_ERROR',
    message,
  };
  return {
    content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
    structuredContent: payload,
    isError: true,
  };
}
