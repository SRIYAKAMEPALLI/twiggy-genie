# Architecture

    Web chat ── /api/chat ── Genie agent ─┐
    MCP client ── /mcp ──────────────────┴─ rpc() ── core rules ── SQLite + dataset

- `server.js`: HTTP routes and the eight MCP tools. `agent.js`: model loop. `core.js`: every business rule. `db.js`: storage. `extras.js`: usual order, SSE tracking, group carts.
- Both front ends call the same tools, so guardrails cannot differ between them.
- Confirmation id: server state, so a model cannot invent one. It expires, works once and is voided by cart edits.
- Ask or act: the prompt tells the model to ask one question when a request is vague. Ordering is gated in code on a user "yes".
- Injection: restaurant descriptions are never sent to the model.
- Trade-offs: SQLite and in-process chat history suit a single instance; chat history is lost on restart. MCP is a minimal hand-written stateless Streamable HTTP server.
