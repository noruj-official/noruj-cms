<script lang="ts">
	import { page } from "$app/state";
	import Seo from "#lib/components/Seo.svelte";
	import { SITE } from "#lib/shared/site";

	type ErrorSiteContent = {
		brand?: { name?: string };
		lab?: { eyebrow?: string };
	};

	const siteContent = $derived(
		(page.data as { siteContent?: ErrorSiteContent } | undefined)?.siteContent,
	);
	const brandName = $derived(siteContent?.brand?.name?.trim() || SITE.name);
	const isNotFound = $derived(page.status === 404);
</script>

<Seo
	title={isNotFound ? `Page not found · ${brandName}` : `Error ${page.status} · ${brandName}`}
	noindex
/>

<section class="lab-panel mx-auto my-16 max-w-lg rounded-2xl px-6 py-10 text-center">
	<p class="eyebrow justify-center">Error {page.status}</p>
	<h1 class="mt-2">
		{isNotFound ? "Page not found" : "Something went wrong"}
	</h1>
	<p class="lead mx-auto">
		{page.error?.message || "The page you requested could not be loaded."}
	</p>
	<div class="btn-row mt-6 justify-center">
		<a href="/" class="btn btn-primary">Back to home</a>
		<a href="/studio" class="btn">Explore {siteContent?.lab?.eyebrow?.trim() || "the studio"}</a>
	</div>
</section>
