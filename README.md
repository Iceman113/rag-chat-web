# rag-chat-web — traceable RAG chat

A web chat for a Graph-RAG knowledge base where **every answer can be traced back to its
sources**: the cited documents open next to the answer, the exact passage the answer used is
highlighted, every sentence is checked against its source, and the concepts and related
documents of the knowledge graph are one click away.

Built for Hungarian domain knowledge bases (health, social care, law — and the BME university
regulations), but the UI is domain-independent.

- **Live demo:** https://iceman113.github.io/rag-chat-web/ (needs the backends to be reachable; see [Deployment](#deployment))
- **Demo video (3 min):** (https://drive.google.com/file/d/19u6oTOHX3GVLbjuPt_sSrFWo6KgLttn2/view?usp=drive_link)
- **Lessons learned / AI tools used:** [docs/EXPERIENCES.md](docs/EXPERIENCES.md)

![Chat-panel](image-3.png)

## What it does

| Feature                     | What you see                                                                                                                                                                                |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Chat with sources**       | Streaming (SSE) answers in Markdown with numbered source chips.                                                                                                                             |
| **Source viewer**           | Click a source: the full document opens on the right, the chunk the answer used is highlighted, legal texts are shown with their § / paragraph / point structure.                           |
| **Concepts**                | The ontology / glossary concepts found in the document, with definitions on hover.                                                                                                          |
| **Related documents**       | Force-directed graph of the documents linked through shared concepts and references.                                                                                                        |
| **Citation check**          | Each answer sentence is verified against the cited sources: supported (source number), partly supported (amber), unsupported (red dotted underline); hover shows the verdict and the quote. |
| **"As of" answers**         | Pick a date (or write "… 2024. március 1-jén hatályos …"): the answer uses the legal text in force on that day, and the banner shows which sources had an older wording.                    |
| **Change markers**          | If a cited source changed since it was ingested, the answer says so and the diff can be opened.                                                                                             |
| **Clarifying questions**    | When the question is ambiguous, the assistant asks short follow-up questions (yes/no, choice, number, date) before answering.                                                               |
| **Lab timeline** (optional) | Lab values found in an uploaded document can be confirmed, saved and followed on a timeline.                                                                                                |
| **History, feedback, i18n** | Thread history, 👍/👎 feedback (feeds the evaluation set of the admin panel), Hungarian/English UI.                                                                                         |

## Architecture

```
                    ┌──────────────────────────────┐
  rag-chat-web ───▶ │ rag-assistant-service        │  chat (SSE), citation check,
  (this repo,       │  /api/v1/chat-system/...     │  clarify, as-of, lab
   React + Vite)    └──────────────────────────────┘
        │           ┌──────────────────────────────┐
        └─────────▶ │ rag-admin-panel backend      │  documents, concepts, graph,
                    │  /api/documents, /graph, …   │  versions / diffs, login
                    └──────────────────────────────┘
                     Redis (docs) · Weaviate (vectors) · Neo4j (graph)
```

This repository is **only the frontend**. It needs the two backends above (they are part of the
same project but not public). The source viewer uses the shared `document-viewer` component
package, which is vendored in [`vendor/`](vendor/) (prebuilt `.tgz` + its source), so a fresh
clone installs without anything outside this repository.

Tech: React 18, Vite 5, MUI 6, react-markdown, react-force-graph-2d, pdf.js, i18next.

## Run locally

Requirements: Node.js 18+ and access to the two backends.

```bash
git clone https://github.com/Iceman113/rag-chat-web.git
cd rag-chat-web
cp .env.example .env        # fill in the backend URLs (and dev tokens, see below)
npm install
npm run dev                 # http://localhost:5173
```

Production build: `npm run build` → static files in `dist/` (any static host works).

### Configuration (`.env`)

| Variable                                  | Meaning                                                                                                          |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `VITE_CHAT_API_URL`                       | rag-assistant-service base URL **including** `/api/v1`                                                           |
| `VITE_CHAT_TOKEN`                         | dev JWT for the chat service (HS256 with claims `user_id`, `roles`, `caller`); the service has no login endpoint |
| `VITE_ADMIN_API_URL`                      | rag-admin-panel backend base URL **including** `/api`                                                            |
| `VITE_ADMIN_TOKEN`                        | optional — normally you log in on the login screen (admin-panel accounts)                                        |
| `VITE_DEFAULT_LANGUAGE`                   | `hu` (default) or `en`                                                                                           |
| `VITE_DEFAULT_THREAD_ID`                  | thread id used before a new conversation is started                                                              |
| `VITE_CITATION_CHECK_ENABLED`             | `false` turns the sentence-level citation check off                                                              |
| `VITE_CLARIFY_ENABLED`                    | `false` turns the clarifying-question step off                                                                   |
| `VITE_LAB_TIMELINE_ENABLED`               | `true` shows the lab-result timeline                                                                             |
| `VITE_DEV_USERNAME` / `VITE_DEV_PASSWORD` | pre-fill the login form in development                                                                           |

`VITE_*` values are compiled into the bundle — never put real secrets in a public build.

### Knowledge bases (namespaces)

The answering tool of the chat service is mapped to the admin-panel namespace in
`src/api/config.js` (`health_knowledge_db → Health`, `law_db → Law`, `bme_db → BME`, …).
Add a line there when you add a new namespace.

## Using it

1. Log in with an admin-panel account.
2. Ask a question, e.g. _„Hány félévre lehet szüneteltetni a hallgatói jogviszonyt?”_
3. Click a numbered source → the right panel opens the document at the used passage.
   Switch between **Text**, **Concepts** and **Related documents**.
4. Hover the underlined sentences to see how well the sources support them.
5. Use the calendar button for an "as of" answer, the clock icon for earlier conversations.

## Deployment

The app is a static site, so GitHub Pages, Vercel or Netlify work. The deployed page must be
able to reach the backends over **HTTPS** (a page served over HTTPS cannot call `http://`
LAN addresses), and the backends must allow the page's origin (CORS).

**GitHub Pages** is set up in [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml):
every push to `main` builds the app and publishes it. One-time setup in the repository settings:

1. **Settings → Pages → Source:** GitHub Actions.
2. **Settings → Secrets and variables → Actions → Variables:** `VITE_CHAT_API_URL` and
   `VITE_ADMIN_API_URL` (public HTTPS URLs); optionally the other non-secret `VITE_*` values.

The workflow sets `BASE_PATH=/rag-chat-web/` (read by `vite.config.js`); other hosts serve
from `/` and need nothing. Never build a public deployment from a local `.env` that holds dev
tokens or passwords: they would end up in the published JavaScript.

## Project structure

```
src/
  App.jsx                 layout: header, chat (left), source panel (right)
  api/                    chatApi (SSE), adminApi, citationApi, clarifyApi, labApi, config
  auth/                   login state, token storage
  components/
    ChatPanel.jsx         conversation, streaming, source chips, as-of banner
    CitedMarkdown.jsx     answer rendering with citation-check marks
    RightPanel.jsx        document viewer (text / concepts / related graph)
    RelatedGraph.jsx, GraphCanvas.jsx, ConceptsList.jsx, SourceList.jsx
    ClarifyCard.jsx       clarifying questions
    Lab*.jsx              lab-value confirmation and timeline
  utils/                  legal-text structure, line diff, file text extraction
vendor/
  document-viewer-0.1.0.tgz   prebuilt document reader package (installed by npm)
  document-viewer/            its source (rebuild: see vendor/README.md)
```

## Related parts of the project

- **rag-assistant-service** — chat/RAG backend (retrieval, answer generation, citation check)
- **rag-admin-panel** — ingestion, documents, ontology/concepts, graph, benchmark & evaluation
- **concept-api-builder** — glossary/ontology search APIs used for concept grounding

## License

Multilogic kft.
