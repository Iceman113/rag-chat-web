# Experiences and lessons learned

How this frontend (and the parts of the RAG system around it) was built with AI copilots and
agents, which prompts worked, and what had to be fixed by hand.

## Tools used

| Tool                                    | Used for                                                                                                                                                                                                                                             |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --- |
| **Claude (Cowork / Claude Code agent)** | Multi-step work across several repositories on the local machine: building the BME regulation corpus and its metadata, the ontology and glossary API, reviewing and fixing the concept-api code, building the evaluation set, writing documentation. |
| **ChatGPT-Luna-6**                      | Gathering BME law documents for every faculties                                                                                                                                                                                                      |     |

**What worked best:** giving the agent access to the real repositories (frontend, admin panel,
concept API), so it could read the actual API contracts instead of guessing them. Most good
results came from "look at how X is done in repo A, then do the same in repo B".

## Key prompts (and why they worked)

1. **Context first, then the task**

   > "RAG assistant for university regulations: first we need all the BME law documents; the
   > chat is ready and we can ingest the documents on rag-admin-panel; if you find a good
   > ontology for it, that would be nice."

   The agent first read the admin panel's ingestion code and found that documents can be
   uploaded as JSON with metadata, and that the ontology has to be a flat list of concept types
   plus a glossary API. Everything it built then fit the existing system.

2. **Say what is impossible on your side**

   > "The rag-admin-panel is not running on my computer, so the download pipeline won't work,
   > but if we can download them in JSON format with metadata, I can upload them."

   This changed the design from an upload script to an offline converter that produces
   upload-ready JSON files.

3. **Show the target format**

   > A screenshot of the "Add Custom API" form + "we must create the ontology with the concept
   > API so we can add it in the format you see."

   A screenshot of the exact form was the fastest way to pin down the contract.

4. **Ask for a review, then for the fixes**

   > "Can you add to this and make a review?" → "Fix these reviews."

   Splitting review and fixing gave a list of concrete, reproduced bugs first (short
   abbreviations matching unrelated words, the `X-API-Key` header never accepted,
   non-deterministic column order) and only then code changes — each verified with a test.

5. **Reference an existing artefact**

   > "Likewise the MedlinePlus questions, can you create questions and a top-5 relevance
   > document questionnaire?"

   Pointing to an existing file gave the exact format without a specification.

_<add your own prompts used for the frontend itself, e.g. the citation-check UI or the
source-highlighting>_

## What had to be fixed by hand (or by a second round)

| Problem                                                                 | Cause                                                                                                 | Fix                                                                                                                                                                                  |
| ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --- | --- |
| The agent first opened the **wrong copy** of the admin panel            | Two folders with the same name on the machine                                                         | I pointed it to the real path; it re-read the code there. Lesson: name the exact path up front.                                                                                      |
| Benchmark showed **0.000 for every model**                              | The gold standard used document ids, the benchmark matches the **last segment of the document URL**   | Recognised from the diagnostics ("probably the documents have a different format"); keys were regenerated from the URLs. Lesson: check one example end-to-end before generating 100. |
| Several regulation **downloads failed**                                 | One office's site was renamed (kth → etk), some servers refuse scripts, incomplete TLS chain          | Alternative URLs + `curl` fallback; for the rest: save from the browser and re-convert.                                                                                              |
| Some documents came out **empty**                                       | Scanned PDFs without a text layer                                                                     | Detected (`little-text` flag) and excluded from the evaluation; they need OCR.                                                                                                       |
| **Port conflict** when starting Docker                                  | An older container already used the port                                                              | Did not stop the other service; the compose file got configurable ports instead.                                                                                                     |
| Edits sometimes **did not reach the disk**                              | Syncing a file from the agent's workspace to the local disk right after another edit of the same file | The agent verified checksums and switched to editing directly on the local machine. Lesson: always verify the written file, not the tool's "success".                                |
| The **LLM judge gave 5/5** to "the context does not contain the answer" | The judge only scored groundedness, not completeness                                                  | Noted as an evaluation flaw; the judge needs a reference answer / completeness criterion.                                                                                            |     |     |

## Lessons learned

- **Agents are strongest at integration work** — reading three codebases and making a fourth
  thing fit all of them. They are weakest when the real environment differs from what the code
  suggests (servers not running locally, blocked networks, renamed websites).
- **Verify with real data early.** One end-to-end check (one document uploaded, one benchmark
  question evaluated) would have caught the id/URL mismatch before 108 questions were written.
- **Numbers need interpretation.** Recall = precision in the benchmark was not a bug (5 gold
  documents, k = 5); a high LLM-judge score was partly an artefact of the judge prompt.
- **Keep generated artefacts reproducible.** Every generated file (JSON corpus, glossary,
  question set) has a script that rebuilds it, so a wrong decision costs a re-run, not a redo.
- **Traceability is the feature.** Showing the used passage and the per-sentence citation check
  made wrong answers visible immediately — the same property that makes the system easier to
  debug makes it more trustworthy for users.

## Evaluation snapshot (BME regulations, 108 questions, k = 5)

| Embedding model               | Recall@5 | MRR   | NDCG@5 |
| ----------------------------- | -------- | ----- | ------ |
| Gemini embedding-001          | 0.561    | 0.934 | 0.743  |
| Cohere multilingual v3        | 0.524    | 0.890 | 0.669  |
| OpenAI text-embedding-3-large | 0.543    | 0.861 | 0.656  |
| OpenAI text-embedding-3-small | 0.430    | 0.766 | 0.568  |

Answer evaluation (LLM judge, 10 questions): 4.4–4.8 / 5 for all models — see the caveat above.
