# Bits UI v2 — LLM Context & Reference

Both `noruj.com` and `flow.noruj.com` use **Bits UI v2** (`bits-ui` `^2.24.3`).

## Live Machine-Readable Docs (`llms.txt`)

Always fetch the latest docs before implementing or refactoring a Bits UI component:

- Root index: `https://bits-ui.com/llms.txt`
- Full consolidated docs: `https://bits-ui.com/docs/llms.txt`
- Any component: `https://bits-ui.com/docs/components/<component>/llms.txt`
  - Examples:
    - `https://bits-ui.com/docs/components/dialog/llms.txt`
    - `https://bits-ui.com/docs/components/alert-dialog/llms.txt`
    - `https://bits-ui.com/docs/components/dropdown-menu/llms.txt`
    - `https://bits-ui.com/docs/components/popover/llms.txt`
    - `https://bits-ui.com/docs/components/combobox/llms.txt`
    - `https://bits-ui.com/docs/components/command/llms.txt`
    - `https://bits-ui.com/docs/components/tabs/llms.txt`
    - `https://bits-ui.com/docs/components/tooltip/llms.txt`

See the local copy of the Bits UI `llms.txt` guide at [../../llms.txt](../../llms.txt).

## Required Patterns in This Monorepo

1. **No hand-rolled overlays:** Replace custom `role="dialog"`, `role="menu"`, `role="listbox"`, and manual focus-trap helpers with Bits UI primitives.
2. **Smooth open/close transitions:** Use `forceMount` + `{#snippet child({ wrapperProps, props, open })}` (or `{#snippet child({ props, open })}`) with `svelte/transition` (`fade`, `fly`, `slide`).
3. **Snippet composition:** Use `{#snippet child({ props })}` when forwarding triggers to custom buttons/links so semantics, keyboard handling, and ARIA attributes stay intact.
4. **Svelte 5 compatibility:** Never use legacy `let:` directives or `on:` handlers; bind state with `bind:open` or controlled `open` + `onOpenChange`.
5. **Verify with Svelte MCP:** Run `svelte-autofixer` on every modified `.svelte` file after using Bits UI components.
