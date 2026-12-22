<script lang="ts">
	import { page } from "$app/state";
	import Seo from "#lib/components/Seo.svelte";
</script>

<Seo title={page.status === 404 ? "Page not found" : `Error ${page.status}`} noindex />

<section class="lab-panel mx-auto my-16 max-w-lg rounded-2xl px-6 py-10 text-center">
	<p class="eyebrow justify-center">Error {page.status}</p>
	<h1 class="mt-2">
		{page.status === 404 ? "Page not found" : "Something went wrong"}
	</h1>
	<p class="lead mx-auto">
		{page.error?.message || "The page you requested could not be loaded."}
	</p>
	<div class="btn-row mt-6 justify-center">
		<a href="/" class="btn btn-primary">Back to home</a>
		<a href="/lab" class="btn">Explore the lab</a>
	</div>
</section>
