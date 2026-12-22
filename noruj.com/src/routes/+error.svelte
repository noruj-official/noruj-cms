<script lang="ts">
	import { page } from "$app/state";
	import Seo from "#lib/components/Seo.svelte";
</script>

<Seo title={page.status === 404 ? "Page not found" : `Error ${page.status}`} noindex />

<section class="lab-panel" style="max-width: 34rem; margin: 4rem auto; text-align: center; padding: 2.5rem 1.5rem;">
	<p class="eyebrow" style="justify-content: center;">Error {page.status}</p>
	<h1 style="margin-top: 0.5rem;">
		{page.status === 404 ? "Page not found" : "Something went wrong"}
	</h1>
	<p class="lead" style="margin-inline: auto;">
		{page.error?.message || "The page you requested could not be loaded."}
	</p>
	<div class="btn-row" style="justify-content: center; margin-top: 1.5rem;">
		<a href="/" class="btn btn-primary">Back to home</a>
		<a href="/lab" class="btn">Explore the lab</a>
	</div>
</section>
