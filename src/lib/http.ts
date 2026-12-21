import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { DomainError, isDomainError } from '@/core/errors';

export function handleRouteError(err: unknown) {
  if (isDomainError(err)) {
    return NextResponse.json(err.toJSON(), { status: err.httpStatus });
  }
  if (err instanceof ZodError) {
    return NextResponse.json(
      {
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid request payload.',
          details: { issues: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) },
        },
      },
      { status: 400 },
    );
  }
  const message = err instanceof Error ? err.message : 'Unexpected server error';
  console.error('[api-error]', message);
  return NextResponse.json(
    {
      error: {
        code: 'INTERNAL_ERROR',
        message: 'An unexpected error occurred.',
      },
    },
    { status: 500 },
  );
}

export async function readJsonBody(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    throw new DomainError({
      code: 'VALIDATION_ERROR',
      httpStatus: 400,
      message: 'Request body must be valid JSON.',
    });
  }
}
