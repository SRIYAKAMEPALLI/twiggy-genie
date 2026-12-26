# Architecture

```mermaid
flowchart LR
  W[Web app] -->|/api/chat| A[Genie agent]
  M[MCP client] -->|/mcp| T[8 MCP tools]
  R[REST client] -->|/api| T
  A --> T
  T --> C[core.js rules]
  C --> D[(Dataset)]
  C --> S[(SQLite)]
```

## Modules
| File | Responsibility |
|---|---|
| `src/core.js` | Every business rule: safety, search, cart, confirmation, lifecycle |
| `src/server.js` | HTTP, MCP (stateless Streamable HTTP), REST, schema validation |
| `src/agent.js` | Chat loop, approval gate, multi-turn edits, model streaming |
| `src/quick.js` | Parses common requests without a model |
| `src/extras.js` | Usual order, live tracking, group carts |
| `src/db.js` | Users, orders, support tickets |

One rule layer serves every client, so guardrails cannot differ between MCP, REST and chat.

## Order flow
```mermaid
sequenceDiagram
  User->>Genie: request
  Genie->>Core: search, add_to_cart
  Genie->>Core: preview_order
  Core-->>Genie: bill and confirmation id
  Genie-->>User: preview
  User->>Genie: yes
  Genie->>Core: place_order(id)
  Core-->>User: status updates
```

## Decisions
- **Confirmation id on the server:** a model cannot invent it. It lasts 5 minutes, works once and is cancelled by any cart edit.
- **Above ₹2,000:** the first `place_order` is always refused, forcing a second approval.
- **Ask or act:** vague requests get one question, clear ones are answered, ordering waits for "yes".
- **Untrusted data:** restaurant descriptions never enter a tool result, so injected text cannot reach a model.
- **Hybrid agent:** rules give speed and predictability; a model handles open language.

## Trade-offs and next steps
SQLite and in-memory chat suit one instance. Next: Postgres for durable storage, the official MCP SDK, and an eval on unseen phrasings with a model.
