<script lang="ts">
  import type { Snippet } from 'svelte'

  let {
    children,
    title = undefined,
    type = 'button',
    variant: _,
    size: _size,
    ...restProps
  }: {
    children?: Snippet
    title?: string | undefined
    type?: 'button' | 'submit' | 'reset' | undefined
    variant?: unknown
    size?: unknown
    [key: string]: unknown
  } = $props()
</script>

<button {type} {title} {...restProps}>
  {@render children?.()}
</button>
