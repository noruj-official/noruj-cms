import bash from 'highlight.js/lib/languages/bash';
import css from 'highlight.js/lib/languages/css';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import python from 'highlight.js/lib/languages/python';
import rust from 'highlight.js/lib/languages/rust';
import sql from 'highlight.js/lib/languages/sql';
import typescript from 'highlight.js/lib/languages/typescript';
import xml from 'highlight.js/lib/languages/xml';
import { createLowlight } from 'lowlight';
import { CODE_LANGUAGES } from './palette.js';

const lowlight = createLowlight();
// The grammar names double as the aliases the picker stores: js, ts, json, html (= xml), css, python, bash, sql, rust.
lowlight.register({ javascript, typescript, json, xml, css, python, bash, sql, rust });
lowlight.register({ plaintext: () => ({ name: 'plaintext', contains: [] }) });

const KNOWN = new Set<string>(CODE_LANGUAGES.map(([v]) => v).filter((v): v is NonNullable<typeof v> => v !== null));

/**
 * What the code block plugin sees instead of `lowlight` itself. A block's `language` comes from stored JSON and is
 * not validated by ProseMirror, so anything we do not offer is shown as plain text: it must never reach the
 * highlighter (unknown names throw there), and plain text must not be "auto-detected" into random colours either.
 * Highlighting only emits `hljs-*` class names (styled in layout.css), never inline styles.
 */
export const safeLowlight = {
	listLanguages: () => lowlight.listLanguages(),
	registered: (language: string) => KNOWN.has(language),
	highlight: (language: string, value: string) => lowlight.highlight(KNOWN.has(language) ? language : 'plaintext', value),
	highlightAuto: (value: string) => lowlight.highlight('plaintext', value)
} as unknown as ReturnType<typeof createLowlight>;
