/** "just now", "5 minutes ago", "3 hours ago", "2 days ago", then a plain date. Future timestamps read as "just now". */
export function relativeTime(then: number, now: number = Date.now()): string {
	const seconds = Math.max(0, Math.round((now - then) / 1000));
	if (seconds < 45) return 'just now';
	const minutes = Math.round(seconds / 60);
	if (minutes < 60) return minutes === 1 ? '1 minute ago' : `${minutes} minutes ago`;
	const hours = Math.round(minutes / 60);
	if (hours < 24) return hours === 1 ? '1 hour ago' : `${hours} hours ago`;
	const days = Math.round(hours / 24);
	if (days < 30) return days === 1 ? '1 day ago' : `${days} days ago`;
	return new Date(then).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

/** 1536 -> "1.5 KB". Binary-free decimal units are enough for a size hint. */
export function formatBytes(n: number): string {
	if (n < 1000) return `${n} B`;
	if (n < 1_000_000) return `${(n / 1000).toFixed(n < 10_000 ? 1 : 0)} KB`;
	return `${(n / 1_000_000).toFixed(1)} MB`;
}
