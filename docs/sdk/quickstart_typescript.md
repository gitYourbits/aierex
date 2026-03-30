# TypeScript SDK Quickstart

The product is **Xpert**. The bundled client class is still named `ExperteaseClient` for API stability.

## Setup

```ts
import { ExperteaseClient } from "../../sdk/typescript/client";

const client = new ExperteaseClient({
  baseUrl: "http://127.0.0.1:8000",
  apiKey: "sdk-writer",
});
```

## Basic flow

```ts
const kb = await client.createKb({
  name: "My KB",
  description: "Docs",
  domain: "AI",
  tags: ["ai"],
});

const response = await client.ask("What are transformer models?", {
  scope_kb_ids: [kb.kb_id],
});

console.log(response.answer);
```

## Production notes

- Keep API keys tenant-scoped.
- Use bounded retry policy for transient failures.
- Keep contracts typed; avoid ad-hoc payload mutations.
