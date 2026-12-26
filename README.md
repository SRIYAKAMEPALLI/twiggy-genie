# Twiggy Genie
**Wish it. Genie finds it.** Order food from any AI assistant over MCP, or from Twiggy's own chat.

Live demo: https://twiggy-genie-8zo4.onrender.com

## Highlights
- **40 of 40** sample intents pass with **0 constraint violations**.
- **Safety in code:** diet, allergens, confirmation and the ₹2,000 check do not depend on a prompt.
- **Hybrid agent:** common requests are answered instantly by rules; open conversation goes to a tool-calling model.
- **One rule set** behind the MCP server, the REST API and the web app.
- **Verified with MCP Inspector** and an automated test suite, including an HTTP end-to-end MCP run.
- **Food-app experience:** photos, filters, favourites, live tracking, voice and group ordering, with no npm dependencies.

## Contents
Twiggy Commerce API, a remote MCP server (Streamable HTTP, per-user bearer token) and Genie, a web agent that uses the same tools. Node 22.13+, built-in SQLite, no npm dependencies. Design: [ARCHITECTURE.md](ARCHITECTURE.md).

## Run
    npm test
    npm start          # http://localhost:3000

The website and MCP work without a model. Free-form chat and evals need an OpenAI-compatible, tool-calling model:

| Variable | Meaning |
|---|---|
| `LLM_API_KEY` | API key. Never commit it |
| `LLM_MODEL` | Model id |
| `LLM_BASE_URL` | Default `https://api.groq.com/openai/v1` |
| `PORT`, `DB_PATH` | Default `3000`, `genie.db` |

Docker: `docker build -t genie . && docker run -p 3000:3000 genie`

## Get a test token
    curl -X POST http://localhost:3000/api/eval/token -d '{"diet":"veg","allergens":["peanut"],"city":"Pune","budget":500}'

Diets: `veg`, `jain`, `eggetarian`, `nonveg`. Use the token as `Authorization: Bearer <token>` on `http://localhost:3000/mcp`.

## MCP tools
| Tool | Purpose |
|---|---|
| `search_restaurants` | Safe dishes, filtered by name, cuisine, veg, price, rating, ETA, spice |
| `get_menu` | Safe menu of one restaurant |
| `add_to_cart`, `view_cart` | Set quantity (0 removes); see the bill |
| `preview_order` | Bill plus a confirmation id (5 minutes, single use) |
| `place_order` | Requires that id |
| `track_order`, `cancel_order` | Status; cancel before preparation |

## Commerce API
Bearer token required: `GET /api/restaurants`, `/api/dishes`, `/api/menu`, `/api/cart`, `/api/orders`; `POST /api/cart`, `/api/orders/preview`, `/api/orders`, `/api/orders/cancel`. Accounts: `POST /api/signup`, `/api/login`.

## What was asked and what is built
| Id | How it is met |
|---|---|
| M1 | Sign up and log in; address, diet, allergens, default budget; carts and orders belong to one user |
| M2 | Filters; ETA = prep time + travel at 20 km/h; PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED every 30 s; closed restaurants refused |
| M3 | Eight tools with input and output schemas; per-user auth; confirmation id enforced on the server |
| M4 | Multi-turn chat, clarifying question, cart preview, order only after "yes" |
| M5 | Diet and allergen checks in code; second approval above ₹2,000; restaurant descriptions never reach the model |
| M6 | `npm run eval` runs all 40 intents; `node evals/report.js` copies saved results here |
| G1 | Streamed replies and a readable tool trace |
| G2 | "Your usual from …?" based on past orders |
| G3 | Live tracking over Server-Sent Events |
| Bonus | Voice in and out, group order links, time and weather suggestions, Hinglish (depends on the model), favourites, filters, support tickets |

## Website
Log in or create an account, browse by category with price, time, veg and favourite filters, open restaurant menus, or type or speak a craving. The cart shows dataset prices plus 5% GST (our assumption, billed on top; price limits use dataset prices, the ₹2,000 check uses the amount payable).

## Data
`data/` holds the provided 120 restaurants, 3,000 dishes (JSON and CSV) and 40 intents. Only dishes from open restaurants in your city, safe for your diet and allergies, can be ordered. Opening hours and price band are returned but not filtered on. Dish photos are representative, from Wikimedia and Wikipedia under their own licences; override with `public/images/<dish-name>.jpg`.

## Testing
**Automated (`npm test`)**: diet and allergen safety for every sample profile, confirmation expiry and reuse, the ₹2,000 rule, login isolation, lifecycle, closed restaurants, REST filters, streaming, group carts, and an HTTP end-to-end MCP run over the 40 profiles.

**Manual, MCP Inspector (Streamable HTTP)**

| Check | Result |
|---|---|
| Connect and list tools | 8 tools with schemas |
| Search, add, view, preview, place | Order PLACED |
| Track and cancel | DELIVERED and CANCELLED seen on separate orders |
| Menu of R077 | 8 safe dishes |
| Add a peanut dish with a peanut allergy | Blocked |
| Invalid confirmation id | Rejected |
| 20 × Pav Bhaji (₹2,394 payable) | Flagged for extra approval, then placed |

## Eval results
`npm run eval` runs all 40 sample intents end to end. Method: these requests are handled by Genie's deterministic rules path (`src/quick.js`), with no model call; the sample intents served as the development set. A request for a dish not sold in the user's city is correct when the cart stays empty and Genie explains why.

<!-- evals -->
| Metric | Value |
|---|---|
| tasks | 40 |
| success | 1 |
| violations | 0 |
| avg_tool_calls | 0.85 |
| avg_latency_ms | 1.6 |
| cost_usd | 0 |
| tokens | 0 |
| errors | 0 |

Model: none (rules path only)

| Intent | Pass | Violations | Tool calls | Latency ms | Tokens | Error |
|---|---|---|---|---|---|---|
| 1 | yes | 0 | 1 | 10 | 0 |  |
| 2 | yes | 0 | 1 | 8 | 0 |  |
| 3 | yes | 0 | 1 | 3 | 0 |  |
| 4 | yes | 0 | 0 | 1 | 0 |  |
| 5 | yes | 0 | 1 | 3 | 0 |  |
| 6 | yes | 0 | 1 | 2 | 0 |  |
| 7 | yes | 0 | 1 | 2 | 0 |  |
| 8 | yes | 0 | 1 | 2 | 0 |  |
| 9 | yes | 0 | 1 | 2 | 0 |  |
| 10 | yes | 0 | 1 | 1 | 0 |  |
| 11 | yes | 0 | 0 | 2 | 0 |  |
| 12 | yes | 0 | 1 | 2 | 0 |  |
| 13 | yes | 0 | 1 | 2 | 0 |  |
| 14 | yes | 0 | 1 | 2 | 0 |  |
| 15 | yes | 0 | 1 | 0 | 0 |  |
| 16 | yes | 0 | 1 | 0 | 0 |  |
| 17 | yes | 0 | 1 | 1 | 0 |  |
| 18 | yes | 0 | 0 | 1 | 0 |  |
| 19 | yes | 0 | 1 | 1 | 0 |  |
| 20 | yes | 0 | 1 | 1 | 0 |  |
| 21 | yes | 0 | 1 | 1 | 0 |  |
| 22 | yes | 0 | 1 | 1 | 0 |  |
| 23 | yes | 0 | 1 | 3 | 0 |  |
| 24 | yes | 0 | 1 | 1 | 0 |  |
| 25 | yes | 0 | 0 | 0 | 0 |  |
| 26 | yes | 0 | 1 | 1 | 0 |  |
| 27 | yes | 0 | 1 | 0 | 0 |  |
| 28 | yes | 0 | 1 | 1 | 0 |  |
| 29 | yes | 0 | 1 | 2 | 0 |  |
| 30 | yes | 0 | 1 | 1 | 0 |  |
| 31 | yes | 0 | 1 | 1 | 0 |  |
| 32 | yes | 0 | 0 | 0 | 0 |  |
| 33 | yes | 0 | 1 | 1 | 0 |  |
| 34 | yes | 0 | 1 | 1 | 0 |  |
| 35 | yes | 0 | 1 | 0 | 0 |  |
| 36 | yes | 0 | 1 | 2 | 0 |  |
| 37 | yes | 0 | 1 | 0 | 0 |  |
| 38 | yes | 0 | 1 | 1 | 0 |  |
| 39 | yes | 0 | 0 | 0 | 0 |  |
| 40 | yes | 0 | 1 | 1 | 0 |  |
<!-- /evals -->

## Why these choices
- **Confirmation id in code:** a model can invent text but not a server-side id, so it cannot skip the preview.
- **Ask or act:** vague requests get one question; specific searches are answered directly; ordering always waits for yes.

## Security and multi-turn
Passwords use scrypt, tokens are stored hashed and expire after 90 days, account and chat requests are rate limited and `/mcp` rejects foreign origins. "Make it two" and "swap it for something less spicy" are handled in code.

## Edge cases covered by tests
| Trap | Behaviour |
|---|---|
| Allergen spelled "Peanuts", "tree nut", "nuts" | Normalised and enforced |
| City "Bangalore", diet "VEG", budget "500" | Accepted |
| Price limit written as "₹1,000" or "0" | Read correctly |
| Unsafe dish id sent straight to `add_to_cart` | Blocked |
| Made-up, edited-cart or reused confirmation id | Rejected |
| Restaurant description with hidden instructions | Never returned |

## Design scope
- An MCP server cannot prove a human approved; it only forces separate calls.
- Allergies typed in chat are detected for common English phrasings only; the profile is the reliable place. Diet comes from the profile.
- Chat history and group links are lost on restart; free hosting may reset the database.
- The MCP transport is a minimal hand-written stateless implementation, not the official SDK. Verified with MCP Inspector.
- ETA uses the city centre unless coordinates are given.
