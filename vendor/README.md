# vendor/

`document-viewer-0.1.0.tgz` — the prebuilt `document-viewer` package (shared document reader
component of the RAG project: markdown with highlighting, §-outline, concepts list, related
graph). `package.json` installs it from here (`file:vendor/document-viewer-0.1.0.tgz`), so a
fresh clone needs nothing outside this repository.

`document-viewer/` — its source, for reference and rebuilding:

```bash
cd vendor/document-viewer
npm install
npm pack                       # builds dist/ and writes document-viewer-0.1.0.tgz
cp document-viewer-0.1.0.tgz ..
cd ../..
npm install                    # picks up the new package (updates the lockfile integrity)
```
