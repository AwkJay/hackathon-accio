import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { TOOL_METADATA } from '@/mcp/register-tools';

function main() {
  const exported = TOOL_METADATA.map((tool) => ({
    name: tool.name,
    required: tool.required,
    description: tool.description,
    input_schema: z.toJSONSchema(tool.schema, { io: 'input' }),
    output_schema: z.toJSONSchema(tool.outputSchema),
  }));

  const outPath = path.resolve(process.cwd(), 'docs/mcp-tools.json');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(
    outPath,
    JSON.stringify(
      {
        endpoint: '/mcp',
        transport: 'streamable-http',
        auth: 'Authorization: Bearer <token>',
        generated_at: new Date().toISOString(),
        tools: exported,
      },
      null,
      2,
    ),
  );
  console.log(`[export:schemas] wrote ${exported.length} tools to docs/mcp-tools.json`);
}

main();
