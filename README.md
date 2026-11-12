# rag-chat-web

Web chat frontend for the **RAG assistant service**. Left: an AI chat window with the
answer's **sources**; click a source to open the document on the right, where the text is
shown with **concepts highlighted** and the **part the answer used** highlighted. The right
panel switches between **Text**, **Concepts** (hover for definitions) and **Related
documents** (graph) — reusing pieces adapted from `rag-admin-panel`.

## Two backends

This app talks to **two** services (configured in `.env`):

| Data | Service | Env |
|---|---|---|
| Chat (SSE) | `rag-assistant-service` (`POST /api/v1/chat-system/chat`) | `VITE_CHAT_API_URL`, `VITE_CHAT_TOKEN` |
| Document text / concepts / related graph | `rag-admin-panel` Node backend (`/documents`, `/graph`) | `VITE_ADMIN_API_URL`, `VITE_ADMIN_TOKEN` |

The chat service exposes neither full-document text nor concepts/graph, so those views read
from the admin backend (same Redis/Weaviate/Neo4j). The **"used part" highlight** comes from
the chat answer's `metadata[].node_text` (the exact retrieved chunk), matched inside the full
document text (the API returns no character offsets).

### Auth (dev tokens)

Both backends require a JWT `Authorization: Bearer` header. The chat service has **no login
endpoint** — mint an HS256 token (claims `user_id`, `roles`, `caller`) signed with its
`JWT_SECRET_KEY` and put it in `VITE_CHAT_TOKEN`. For the admin backend use an admin token
(from the admin-panel login) in `VITE_ADMIN_TOKEN`. This is a first-round dev setup; replace
with a proper login later.

## Run

```bash
cp .env.example .env      # fill in the URLs + tokens
npm install
npm run dev               # http://localhost:5173
npm run build             # production build → dist/
```

## Notes / limits

- Namespace for the right panel is inferred from the answering `tool_name`
  (`health_knowledge_db→Health`, `social_knowledge_db→Social`, `serious_games_db→MentalFitness`);
  see `src/api/config.js`. Web-search sources have no namespace → the right panel then shows
  only the used snippet.
- The used-part highlight is a best-effort text match (no offsets from the API), so very
  short paragraphs may not highlight.
- Reused/adapted from `rag-admin-panel`: `MarkdownTab` → `MarkdownView`, the concepts chip
  list, and the related-documents graph (`react-force-graph-2d`).

## Citation check and "as of" answers

- After every knowledge-base answer the chat calls `POST /citation-check` of rag-assistant-service: each sentence is
  checked against the cited sources. Supported sentences get a source number (click to open the source), partly
  supported ones an amber and unsupported ones a red dotted underline; hover shows the verdict and the quote. Switch
  off with `VITE_CITATION_CHECK_ENABLED=false`.
- The calendar button next to the input sets an "as of" date: the answer uses the legal text in force on that day
  (when the admin panel stores that version). A dated question ("… 2024. március 1-jén hatályos …") works without
  the picker; the banner on the answer shows the date and which sources used an older wording, with a button to
  ask again with the current law. Setup: see `docs/tracing-citations-as-of.md` in rag-assistant-service.
