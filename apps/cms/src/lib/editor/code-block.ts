import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight';
import { safeLowlight } from './highlight.js';
import { CODE_LANGUAGES, codeLanguage } from './palette.js';

/**
 * Code block with a language picker: `{ type: 'codeBlock', attrs: { language: 'ts' | null } }`.
 * The language is stored on the node (and exposed as a `language-xxx` class) and drives syntax highlighting: the
 * lowlight plugin wraps tokens in `hljs-*` classes, coloured in layout.css (no inline styles).
 */
export const CodeBlockWithLanguage = CodeBlockLowlight.extend({
	addAttributes() {
		return {
			language: {
				default: null,
				parseHTML: (el) => {
					const cls = [...(el.firstElementChild?.classList ?? [])].find((c) => c.startsWith('language-'));
					return codeLanguage(cls?.slice('language-'.length));
				},
				rendered: false
			}
		};
	},

	renderHTML({ node }) {
		const language = codeLanguage(node.attrs.language);
		return ['pre', ['code', language ? { class: `language-${language}` } : {}, 0]];
	},

	addNodeView() {
		return ({ node: initial, editor, getPos }) => {
			let node = initial;
			const dom = document.createElement('div');
			dom.className = 'code-block';

			const select = document.createElement('select');
			select.className = 'code-language';
			select.contentEditable = 'false';
			select.setAttribute('aria-label', 'Code language');
			select.dataset.testid = 'code-language';
			for (const [value, label] of CODE_LANGUAGES) {
				const option = document.createElement('option');
				option.value = value ?? '';
				option.textContent = label;
				select.appendChild(option);
			}
			select.addEventListener('change', () => {
				const pos = typeof getPos === 'function' ? getPos() : undefined;
				if (pos === undefined || !editor.isEditable) return;
				const language = codeLanguage(select.value);
				editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, language }));
				editor.view.focus();
			});

			const pre = document.createElement('pre');
			const code = document.createElement('code');
			pre.appendChild(code);
			dom.appendChild(select);
			dom.appendChild(pre);

			const paint = () => {
				const language = codeLanguage(node.attrs.language);
				select.value = language ?? '';
				code.className = language ? `language-${language}` : '';
				dom.dataset.language = language ?? '';
			};
			paint();

			return {
				dom,
				contentDOM: code,
				update(updated) {
					if (updated.type !== node.type) return false;
					node = updated;
					paint();
					return true;
				},
				// The picker and our own class changes are not user edits; only typing inside the code is.
				ignoreMutation: (m) => m.type !== 'selection' && (!code.contains(m.target) || (m.type === 'attributes' && m.target === code)),
				stopEvent: (e) => select.contains(e.target as HTMLElement)
			};
		};
	}
}).configure({ lowlight: safeLowlight });
