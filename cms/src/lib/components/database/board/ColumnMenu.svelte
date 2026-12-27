<script lang="ts">
	// The menu of a column header: rename, colour, hide, move left / right, delete. Items that do not apply to the grouping
	// are left out (a checkbox or date column can be hidden and moved but not renamed or deleted; "No value" can not be
	// renamed, recoloured or deleted). The caller does the work; this component only offers the choices.
	import { MoreHorizontal } from '@lucide/svelte';
	import { DropdownMenu } from 'bits-ui';
	import { COLORS, type Color } from '#lib/db/types.js';
	import { CHIP } from '../chips.js';
	import { menuButton, menuContent, menuDanger, menuItem } from './menu-styles.js';
	import { menuSeparator } from '../styles.js';

	let {
		label,
		color,
		canRename,
		canDelete,
		canLeft,
		canRight,
		onrename,
		oncolor,
		onhide,
		onmove,
		ondelete
	}: {
		label: string;
		color: Color | undefined;
		canRename: boolean;
		canDelete: boolean;
		canLeft: boolean;
		canRight: boolean;
		onrename: () => void;
		oncolor: (c: Color) => void;
		onhide: () => void;
		onmove: (dir: -1 | 1) => void;
		ondelete: () => void;
	} = $props();

	// A menu hands focus back to its button when it closes; an action that moves focus somewhere else (the rename field, the
	// confirm dialog) says so first, so the two do not fight over it.
	let keepFocus = false;
	const leave = (fn: () => void) => () => {
		keepFocus = true;
		fn();
	};
</script>

<DropdownMenu.Root>
	<DropdownMenu.Trigger>
		{#snippet child({ props })}
			<button type="button" {...props} class={menuButton} aria-label="Actions for column {label}" data-testid="column-menu-btn">
				<MoreHorizontal size={14} aria-hidden="true" />
			</button>
		{/snippet}
	</DropdownMenu.Trigger>
	<DropdownMenu.Portal>
		<DropdownMenu.Content
			class={menuContent}
			side="bottom"
			align="end"
			sideOffset={4}
			collisionPadding={12}
			aria-label="Column {label}"
			onCloseAutoFocus={(e) => {
				if (keepFocus) e.preventDefault();
				keepFocus = false;
			}}
			data-testid="column-menu"
		>
			{#if canRename}
				<DropdownMenu.Item class={menuItem} onSelect={leave(onrename)} data-testid="col-menu-rename">Rename</DropdownMenu.Item>
				<DropdownMenu.Sub>
					<DropdownMenu.SubTrigger class="{menuItem} justify-between" data-testid="col-menu-color">
						<span>Colour</span>
						<span class="rounded-full px-2 py-0.5 text-xs {CHIP[color ?? 'gray']}">{color ?? 'gray'}</span>
					</DropdownMenu.SubTrigger>
					<DropdownMenu.Portal>
						<DropdownMenu.SubContent class={menuContent} sideOffset={4} collisionPadding={12} data-testid="column-color-menu">
							<DropdownMenu.RadioGroup value={color ?? 'gray'} onValueChange={(v) => oncolor(v as Color)}>
								{#each COLORS as c (c)}
									<DropdownMenu.RadioItem value={c} class={menuItem} data-testid="col-color-{c}">
										{#snippet children({ checked })}
											<span class="w-4 text-center" aria-hidden="true">{checked ? '✓' : ''}</span>
											<span class="rounded-full px-2 py-0.5 text-xs {CHIP[c]}">{c}</span>
										{/snippet}
									</DropdownMenu.RadioItem>
								{/each}
							</DropdownMenu.RadioGroup>
						</DropdownMenu.SubContent>
					</DropdownMenu.Portal>
				</DropdownMenu.Sub>
			{/if}
			<DropdownMenu.Item class={menuItem} onSelect={onhide} data-testid="col-menu-hide">Hide column</DropdownMenu.Item>
			<DropdownMenu.Item class={menuItem} disabled={!canLeft} onSelect={() => onmove(-1)} data-testid="col-menu-left">Move left</DropdownMenu.Item>
			<DropdownMenu.Item class={menuItem} disabled={!canRight} onSelect={() => onmove(1)} data-testid="col-menu-right">Move right</DropdownMenu.Item>
			{#if canDelete}
				<DropdownMenu.Separator class={menuSeparator} />
				<DropdownMenu.Item class="{menuItem} {menuDanger}" onSelect={leave(ondelete)} data-testid="col-menu-delete">Delete column</DropdownMenu.Item>
			{/if}
		</DropdownMenu.Content>
	</DropdownMenu.Portal>
</DropdownMenu.Root>
