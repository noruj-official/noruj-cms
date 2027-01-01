import assert from "node:assert/strict";
import test from "node:test";
import {
	deriveApexAlias,
	resolveAliasRedirect,
	resolveSiteDomains,
} from "../../../packages/ui/src/site-domains.ts";

test("deriveApexAlias derives bare zone only for valid www.<zone> hostnames", () => {
	assert.equal(deriveApexAlias("www.example.com"), "example.com");
	assert.equal(deriveApexAlias("WWW.SUB.EXAMPLE.CO.UK"), "sub.example.co.uk");
	assert.equal(deriveApexAlias("example.com"), null);
	assert.equal(deriveApexAlias("blog.example.com"), null);
	assert.equal(deriveApexAlias("www.com"), null);
});

test("resolveSiteDomains registers bare alias automatically for www.<zone> and supports explicit overrides", () => {
	assert.deepEqual(resolveSiteDomains({ siteDomain: "www.example.com" }), {
		canonical: "www.example.com",
		aliases: ["example.com"],
		domains: ["www.example.com", "example.com"],
	});

	assert.deepEqual(resolveSiteDomains({ siteDomain: "example.com" }), {
		canonical: "example.com",
		aliases: [],
		domains: ["example.com"],
	});

	assert.deepEqual(resolveSiteDomains({ siteDomain: "blog.example.com" }), {
		canonical: "blog.example.com",
		aliases: [],
		domains: ["blog.example.com"],
	});

	assert.deepEqual(
		resolveSiteDomains({
			siteDomain: "www.example.com",
			siteAliasDomains: "example.com, alt.example.org",
		}),
		{
			canonical: "www.example.com",
			aliases: ["example.com", "alt.example.org"],
			domains: ["www.example.com", "example.com", "alt.example.org"],
		},
	);

	// Explicit empty array or string opts out of auto-aliasing.
	assert.deepEqual(resolveSiteDomains({ siteDomain: "www.example.com", siteAliasDomains: [] }), {
		canonical: "www.example.com",
		aliases: [],
		domains: ["www.example.com"],
	});
	assert.deepEqual(resolveSiteDomains({ siteDomain: "www.example.com", siteAliasDomains: "" }), {
		canonical: "www.example.com",
		aliases: [],
		domains: ["www.example.com"],
	});

	assert.deepEqual(resolveSiteDomains({ siteDomain: "" }), {
		canonical: "",
		aliases: [],
		domains: [],
	});
});

test("resolveSiteDomains deduplicates aliases and excludes canonical host", () => {
	assert.deepEqual(
		resolveSiteDomains({
			siteDomain: "WWW.Example.com",
			siteAliasDomains: ["example.com", "EXAMPLE.COM", "www.example.com", "alt.example.com"],
		}),
		{
			canonical: "www.example.com",
			aliases: ["example.com", "alt.example.com"],
			domains: ["www.example.com", "example.com", "alt.example.com"],
		},
	);
});

test("resolveSiteDomains rejects invalid aliases and CMS domain collisions", () => {
	for (const bad of [
		"https://example.com",
		"example.com/path",
		"*.example.com",
		"example.com:8443",
		"user@example.com",
		"localhost",
		"127.0.0.1",
		"bad host",
		"singlelabel",
		"-bad.example.com",
	]) {
		assert.throws(
			() => resolveSiteDomains({ siteDomain: "www.example.com", siteAliasDomains: [bad] }),
			/Invalid domain hostname/,
		);
	}

	assert.throws(
		() =>
			resolveSiteDomains({
				siteDomain: "www.example.com",
				siteAliasDomains: ["cms.example.com"],
				cmsDomain: "cms.example.com",
			}),
		/cannot match the CMS domain/,
	);
});

test("resolveAliasRedirect redirects configured aliases to HTTPS canonical URL preserving path and query", () => {
	assert.deepEqual(
		resolveAliasRedirect({
			requestUrl: new URL("https://example.com/studio/post?ref=nav&page=2"),
			canonicalBaseUrl: "https://www.example.com",
			aliasDomains: "example.com",
			method: "GET",
			isDev: false,
		}),
		{
			status: 301,
			location: "https://www.example.com/studio/post?ref=nav&page=2",
		},
	);

	assert.deepEqual(
		resolveAliasRedirect({
			requestUrl: new URL("http://example.com/"),
			canonicalBaseUrl: "https://www.example.com/",
			aliasDomains: ["example.com"],
			method: "HEAD",
			isDev: false,
		}),
		{
			status: 301,
			location: "https://www.example.com/",
		},
	);

	assert.deepEqual(
		resolveAliasRedirect({
			requestUrl: new URL("https://example.com/contact?form=1"),
			canonicalBaseUrl: "https://www.example.com",
			aliasDomains: ["example.com"],
			method: "POST",
			isDev: false,
		}),
		{
			status: 308,
			location: "https://www.example.com/contact?form=1",
		},
	);
});

test("resolveAliasRedirect never redirects canonical, dev, localhost, unknown hosts, or open redirects", () => {
	// Canonical host
	assert.equal(
		resolveAliasRedirect({
			requestUrl: new URL("https://www.example.com/about?x=1"),
			canonicalBaseUrl: "https://www.example.com",
			aliasDomains: "example.com",
			isDev: false,
		}),
		null,
	);

	// Dev mode
	assert.equal(
		resolveAliasRedirect({
			requestUrl: new URL("https://example.com/about"),
			canonicalBaseUrl: "https://www.example.com",
			aliasDomains: "example.com",
			isDev: true,
		}),
		null,
	);

	// Localhost / loopback
	for (const local of ["http://localhost:5174/about", "http://127.0.0.1:5174/", "http://[::1]:5174/"]) {
		assert.equal(
			resolveAliasRedirect({
				requestUrl: new URL(local),
				canonicalBaseUrl: "https://www.example.com",
				aliasDomains: "example.com",
				isDev: false,
			}),
			null,
		);
	}

	// Unknown / other hosts
	assert.equal(
		resolveAliasRedirect({
			requestUrl: new URL("https://other.example.com/about"),
			canonicalBaseUrl: "https://www.example.com",
			aliasDomains: "example.com",
			isDev: false,
		}),
		null,
	);
	assert.equal(
		resolveAliasRedirect({
			requestUrl: new URL("https://site.example.workers.dev/about"),
			canonicalBaseUrl: "https://www.example.com",
			aliasDomains: "example.com",
			isDev: false,
		}),
		null,
	);

	// Missing / non-HTTPS / malformed canonical base URL
	for (const badBase of [undefined, "", "http://www.example.com", "not-a-url", "https://www.example.com?q=1"]) {
		assert.equal(
			resolveAliasRedirect({
				requestUrl: new URL("https://example.com/about"),
				canonicalBaseUrl: badBase,
				aliasDomains: "example.com",
				isDev: false,
			}),
			null,
		);
	}

	// Protocol-relative path stays pinned to canonical origin (no open redirect)
	const tricky = resolveAliasRedirect({
		requestUrl: new URL("https://example.com//evil.test/login?a=1"),
		canonicalBaseUrl: "https://www.example.com",
		aliasDomains: "example.com",
		isDev: false,
	});
	assert.ok(tricky);
	assert.equal(new URL(tricky.location).origin, "https://www.example.com");
	assert.equal(new URL(tricky.location).protocol, "https:");
});
