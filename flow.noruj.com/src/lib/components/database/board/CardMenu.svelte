<script lang="ts">
	// The "..." menu of a card: open, duplicate, delete. Never rendered for a read-only database.
	import { MoreHorizontal } from '@lucide/svelte';
	import { DropdownMenu } from 'bits-ui';
	import { menuButton, menuContent, menuDanger, menuItem } from './menu-styles.js';
	import { menuSeparator } from '../styles.js';

	let { onopen, onduplicate, ondelete }: { onopen: () => void; onduplicate: () => void; ondelete: () => void } = $props();
</script>

<DropdownMenu.Root>
	<DropdownMenu.Trigger>
		{#snippet child({ props })}
			<button type="button" {...props} class={menuButton} aria-label="Card actions" data-testid="card-menu-btn">
				<MoreHorizontal size={14} aria-hidden="true" />
			</button>
		{/snippet}
	</DropdownMenu.Trigger>
	<DropdownMenu.Portal>
		<DropdownMenu.Content class={menuContent} side="bottom" align="end" sideOffset={4} collisionPadding={12} aria-label="Card" data-testid="card-menu">
			<DropdownMenu.Item class={menuItem} onSelect={onopen} data-testid="card-menu-open">Open row</DropdownMenu.Item>
			<DropdownMenu.Item class={menuItem} onSelect={onduplicate} data-testid="card-menu-duplicate">Duplicate row</DropdownMenu.Item>
			<DropdownMenu.Separator class={menuSeparator} />
			<DropdownMenu.Item class="{menuItem} {menuDanger}" onSelect={ondelete} data-testid="card-menu-delete">Delete row</DropdownMenu.Item>
		</DropdownMenu.Content>
	</DropdownMenu.Portal>
</DropdownMenu.Root>
