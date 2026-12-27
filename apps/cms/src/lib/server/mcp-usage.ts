const DAY = 86_400_000;

export interface McpClientStats {
	clientId: string;
	name: string;
	activeGrants: number;
	lastUsed: number | null;
	today: number;
	week: number;
	month: number;
	failures: number;
}

// Count one authenticated HTTP POST, even for a JSON-RPC batch. Older writes
// cannot displace newer data if requests finish out of order at midnight.
export async function recordMcpRequest(db: D1Database, userId: string, clientId: string, failed: boolean, now = Date.now()) {
	const day = Math.floor(now / DAY);
	await db.prepare(`
		INSERT INTO mcp_usage (user_id, client_id, slot, day, requests, failures, last_request)
		VALUES (?1, ?2, ?3, ?4, 1, ?5, ?6)
		ON CONFLICT(user_id, client_id, slot) DO UPDATE SET
			requests = CASE WHEN day = excluded.day THEN requests + 1 ELSE 1 END,
			failures = CASE WHEN day = excluded.day THEN failures ELSE 0 END + excluded.failures,
			last_request = MAX(last_request, excluded.last_request),
			day = excluded.day
		WHERE day <= excluded.day
	`).bind(userId, clientId, day % 30, day, Number(failed), now).run();
}

export async function listMcpClients(db: D1Database, userId: string, now = Date.now()) {
	const day = Math.floor(now / DAY);
	const { results } = await db.prepare(`
		WITH grants AS (
			SELECT client_id, COUNT(DISTINCT CASE WHEN revoked_at IS NULL AND expires_at > ?2
				THEN family_id END) AS activeGrants, MAX(last_used_at) AS lastUsed
			FROM mcp_oauth_tokens WHERE user_id = ?1 GROUP BY client_id
		), usage AS (
			SELECT client_id, SUM(CASE WHEN day = ?3 THEN requests ELSE 0 END) AS today,
				SUM(CASE WHEN day >= ?3 - 6 THEN requests ELSE 0 END) AS week,
				SUM(requests) AS month, SUM(failures) AS failures, MAX(last_request) AS lastRequest
			FROM mcp_usage WHERE user_id = ?1 AND day BETWEEN ?3 - 29 AND ?3 GROUP BY client_id
		), clients AS (SELECT client_id FROM grants UNION SELECT client_id FROM usage)
		SELECT client_id AS clientId, COALESCE(NULLIF(client_name, ''), client_id) AS name,
			COALESCE(activeGrants, 0) AS activeGrants,
			NULLIF(MAX(COALESCE(lastUsed, 0), COALESCE(lastRequest, 0)), 0) AS lastUsed,
			COALESCE(today, 0) AS today, COALESCE(week, 0) AS week,
			COALESCE(month, 0) AS month, COALESCE(failures, 0) AS failures
		FROM clients LEFT JOIN grants USING(client_id) LEFT JOIN usage USING(client_id)
		LEFT JOIN mcp_oauth_clients USING(client_id)
		WHERE activeGrants > 0 OR month > 0
		ORDER BY activeGrants > 0 DESC, lastUsed DESC, client_id
	`).bind(userId, now, day).all<McpClientStats>();
	return results;
}

export async function disconnectMcpClient(db: D1Database, userId: string, clientId: string) {
	await db.batch([
		db.prepare('UPDATE mcp_oauth_tokens SET revoked_at = ? WHERE user_id = ? AND client_id = ? AND revoked_at IS NULL')
			.bind(Date.now(), userId, clientId),
		db.prepare('DELETE FROM mcp_oauth_codes WHERE user_id = ? AND client_id = ? AND used_at IS NULL')
			.bind(userId, clientId)
	]);
}
