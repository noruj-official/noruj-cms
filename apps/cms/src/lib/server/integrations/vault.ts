/**
 * AES-GCM encryption vault for per-user integration secrets.
 * Ciphertexts bind [userId, integrationId, secretKey] as AAD so a row copied
 * to another tenant or integration cannot be decrypted.
 *
 * Key versioning for zero-downtime rotation:
 *  - `v2:` uses dedicated `INTEGRATION_VAULT_KEY` when configured.
 *  - `v1:` uses `BETTER_AUTH_SECRET` fallback (legacy / single-secret setups).
 */

const ENC_V1_PREFIX = 'v1:';
const ENC_V2_PREFIX = 'v2:';
const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export interface VaultKeys {
	primary: string;
	primaryVersion: 'v1' | 'v2';
	legacy?: string;
}

function toBase64(bytes: Uint8Array): string {
	let bin = '';
	for (let i = 0; i < bytes.length; i++) {
		bin += String.fromCharCode(bytes[i]);
	}
	return btoa(bin);
}

function fromBase64(b64: string): Uint8Array {
	const bin = atob(b64);
	const out = new Uint8Array(bin.length);
	for (let i = 0; i < bin.length; i++) {
		out[i] = bin.charCodeAt(i);
	}
	return out;
}

async function deriveVaultKey(masterSecret: string, saltTag: string): Promise<CryptoKey> {
	if (!masterSecret || masterSecret.length < 16) {
		throw new Error('Vault master secret is not configured');
	}
	const keyMaterial = await crypto.subtle.importKey(
		'raw',
		textEncoder.encode(masterSecret),
		'HKDF',
		false,
		['deriveKey']
	);
	return crypto.subtle.deriveKey(
		{
			name: 'HKDF',
			hash: 'SHA-256',
			salt: textEncoder.encode(`noruj-cms:integration-vault:${saltTag}`),
			info: textEncoder.encode('aes-gcm-256')
		},
		keyMaterial,
		{ name: 'AES-GCM', length: 256 },
		false,
		['encrypt', 'decrypt']
	);
}

function buildAad(userId: string, integrationId: string, secretKey: string): Uint8Array<ArrayBuffer> {
	const encoded = textEncoder.encode(JSON.stringify([userId, integrationId, secretKey]));
	const buf = new ArrayBuffer(encoded.byteLength);
	const out = new Uint8Array(buf);
	out.set(encoded);
	return out;
}

export async function encryptSecret(
	masterOrKeys: string | VaultKeys,
	scope: { userId: string; integrationId: string; secretKey: string },
	plaintext: string
): Promise<{ ciphertext: string; iv: string }> {
	const keys: VaultKeys =
		typeof masterOrKeys === 'string'
			? { primary: masterOrKeys, primaryVersion: 'v1' }
			: masterOrKeys;
	const prefix = keys.primaryVersion === 'v2' ? ENC_V2_PREFIX : ENC_V1_PREFIX;
	const key = await deriveVaultKey(keys.primary, keys.primaryVersion);
	const ivBytes = new Uint8Array(new ArrayBuffer(12));
	crypto.getRandomValues(ivBytes);
	const aad = buildAad(scope.userId, scope.integrationId, scope.secretKey);
	const encrypted = await crypto.subtle.encrypt(
		{ name: 'AES-GCM', iv: ivBytes, additionalData: aad },
		key,
		textEncoder.encode(plaintext)
	);
	return {
		ciphertext: prefix + toBase64(new Uint8Array(encrypted)),
		iv: toBase64(ivBytes)
	};
}

export async function decryptSecret(
	masterOrKeys: string | VaultKeys,
	scope: { userId: string; integrationId: string; secretKey: string },
	payload: { ciphertext: string; iv: string }
): Promise<string> {
	const isV2 = payload.ciphertext.startsWith(ENC_V2_PREFIX);
	const isV1 = payload.ciphertext.startsWith(ENC_V1_PREFIX);
	if (!isV1 && !isV2) {
		throw new Error('Unsupported ciphertext format');
	}
	const keys: VaultKeys =
		typeof masterOrKeys === 'string'
			? { primary: masterOrKeys, primaryVersion: 'v1' }
			: masterOrKeys;

	const version: 'v1' | 'v2' = isV2 ? 'v2' : 'v1';
	const secret =
		version === keys.primaryVersion
			? keys.primary
			: version === 'v1' && keys.legacy
				? keys.legacy
				: '';
	if (!secret) {
		throw new Error(`No vault key available to decrypt ${version} secret`);
	}

	const key = await deriveVaultKey(secret, version);
	const ivRaw = fromBase64(payload.iv);
	if (ivRaw.byteLength !== 12) {
		throw new Error('Invalid IV length');
	}
	const ivBuf = new ArrayBuffer(ivRaw.byteLength);
	const ivBytes = new Uint8Array(ivBuf);
	ivBytes.set(ivRaw);

	const ctRaw = fromBase64(payload.ciphertext.slice(3));
	const ctBuf = new ArrayBuffer(ctRaw.byteLength);
	const ctBytes = new Uint8Array(ctBuf);
	ctBytes.set(ctRaw);

	const aad = buildAad(scope.userId, scope.integrationId, scope.secretKey);
	const decrypted = await crypto.subtle.decrypt(
		{ name: 'AES-GCM', iv: ivBytes, additionalData: aad },
		key,
		ctBytes
	);
	return textDecoder.decode(decrypted);
}
