# document-viewer

Standalone, parameterizable document reader (React + MUI). Renders a markdown document with
configurable highlighting, in-document search, copyable paragraphs, and an optional §-outline and
in-force badge. No dependency on any specific backend, i18n or theme — content and colours come
from props, strings from a `labels` prop (English defaults).

## Install

Peer dependencies (provided by the host app): `react`, `react-dom`, `@mui/material`,
`@mui/icons-material`, `@emotion/react`, `@emotion/styled`, `react-markdown`.

```bash
# in this package
npm install
npm run build     # emits dist/ (ESM + CJS)
npm pack          # -> document-viewer-0.1.0.tgz  (build runs automatically via prepack)

# in the consuming app
npm install /path/to/document-viewer-0.1.0.tgz
```

## Use

```jsx
import { DocumentViewer, parseSections, parseEffective, isInForce } from 'document-viewer';

<DocumentViewer
  title="2019. évi teszt törvény"
  url="https://example.org/doc"
  markdown={md}
  features={{ search: true, paragraphCopy: true, copy: true, outline: true, effective: true, legend: true }}
  inlineRules={[{ id: 'fiz', terms: ['fizetési határidő'], color: '#d1e7dd', tooltip: '30 nap' }]}
  blockRules={[{ text: usedParagraph, color: '#e2ecf6', borderColor: '#215d9c' }]}
  legendItems={[{ color: '#e2ecf6', border: '#215d9c', label: 'Used' }, { color: '#d1e7dd', label: 'Concept' }]}
  parseSections={parseSections}
  parseEffective={parseEffective}
  isInForce={isInForce}
  labels={{ search: 'Keresés', copyParagraph: 'Bekezdés másolása' }}
/>
```

## Props

- `title`, `url`, `markdown` — content.
- `inlineRules: [{ id, terms:[string], color, textColor?, tooltip? }]` — colored `<mark>` spans.
- `blockRules: [{ id?, text:string|string[], color, borderColor?, label? }]` — colored blocks.
- `features` — booleans: `header` (default true), `copy` (default true), `blockNav` (auto when
  blockRules exist), `search`, `paragraphCopy`, `outline`, `effective`, `legend`.
- `legendItems: [{ color, border?, label }]` — shown when `features.legend`.
- `emphasizeInlineId` — stronger highlight for one inline rule id.
- `focus: { kind:'block'|'section'|'inline', value, nonce }` — imperative scroll from the host.
- `onBlockCount(n)` — reports the number of highlighted blocks.
- `parseSections`, `parseEffective`, `isInForce` — optional (legal defaults exported here).
- `labels` — string overrides (English defaults).

Colours use CSS custom properties (`--lx-*`) with literal fallbacks, so it works with or without
a LexThemis theme.
