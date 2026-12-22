// The props every layer of an embedded database passes along (EmbedHost -> EmbeddedDatabase), set by the editor's node view.
export type EmbedProps = {
	/** The database page. */
	id: string;
	/** The view the document says to open on, if any. */
	view: string | null;
	/** False while the host page is locked (or otherwise read-only): the embed shows its rows but changes nothing. */
	editable: boolean;
	/** Unique per embed on the page (labels). */
	uid: string;
	/** Takes this block out of the document (never touches the database). */
	onremove: () => void;
	/** The reader switched tab: the document remembers it. */
	onviewchange: (viewId: string) => void;
	/** Select this block in the editor (so Delete / Backspace remove it, arrows move on). */
	onselect: () => void;
};
