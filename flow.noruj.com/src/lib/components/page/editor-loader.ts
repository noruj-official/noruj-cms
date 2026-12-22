// Lazy access to the editor component. `import()` keeps Tiptap/ProseMirror out of every route's initial bundle; this
// wrapper shares one in-flight request between the route's load function and the page, and remembers the result so a
// page opened after the first one can render the editor synchronously (no skeleton flash).

type EditorModule = typeof import('../Editor.svelte');
export type EditorComponent = EditorModule['default'];

let loading: Promise<EditorComponent> | undefined;
let ready: EditorComponent | undefined;

/** The editor component if it has already been loaded, else undefined. */
export const loadedEditor = (): EditorComponent | undefined => ready;

export function loadEditor(): Promise<EditorComponent> {
	loading ??= import('../Editor.svelte').then(
		(m) => (ready = m.default),
		(e) => {
			loading = undefined; // allow a retry (e.g. after a network failure)
			throw e;
		}
	);
	return loading;
}
