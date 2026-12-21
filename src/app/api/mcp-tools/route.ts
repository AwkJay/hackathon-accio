import fs from 'node:fs';
import path from 'node:path';
import { NextResponse } from 'next/server';

export const dynamic = 'force-static';

export function GET() {
  const schemaPath = path.resolve(process.cwd(), 'docs/mcp-tools.json');
  try {
    const raw = fs.readFileSync(schemaPath, 'utf-8');
    return new NextResponse(raw, {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'public, max-age=300',
      },
    });
  } catch {
    return NextResponse.json(
      { error: { code: 'NOT_FOUND', message: 'Tool schema artifact not found.' } },
      { status: 404 },
    );
  }
}
