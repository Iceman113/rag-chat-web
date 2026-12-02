// Public API of the document-viewer package.
export { default as DocumentViewer } from './DocumentViewer.jsx';

// The full tabbed panel (Text / Concepts / Related documents / Versions). Data-agnostic: async
// tabs are fed by provider callbacks; the graph tab needs the optional peer react-force-graph-2d.
export { default as DocumentPanel } from './DocumentPanel.jsx';

// Optional helpers for legal documents (power the §-outline + in-force badge). Import only if you
// pass them to DocumentViewer via parseSections / parseEffective / isInForce.
export { parseSections, parseEffective, isInForce, sectionKeyOfBlock } from './legalText.js';

// Line-level diff used by callers that build their own "what changed" view.
export { lineDiff } from './lineDiff.js';
