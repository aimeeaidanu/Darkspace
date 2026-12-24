<script lang="ts">
  import { parseAmount } from './format.ts';

  /** A number the reader may leave empty. `fallback` is what counts until they enter their own. */
  let {
    value,
    label,
    fallback = '',
    known = false,
    unit = '',
    onchange,
  }: {
    value: number | null;
    label: string;
    fallback?: string;
    /** Whether the fallback is a real number, not a prompt. */
    known?: boolean;
    unit?: string;
    onchange: (value: number | null) => void;
  } = $props();

  // svelte-ignore state_referenced_locally
  let typed = $state(show(value));
  // Keeps "9." or "45/50" as typed, but follows changes from elsewhere.
  const text = $derived(parseAmount(typed) === value ? typed : show(value));
  const invalid = $derived(text.trim() !== '' && value === null);

  function show(amount: number | null): string {
    return amount === null ? '' : String(Math.round(amount * 100) / 100);
  }

  function oninput(event: Event & { currentTarget: HTMLInputElement }) {
    typed = event.currentTarget.value;
    onchange(parseAmount(typed));
  }
</script>

<span class="field">
  <input
    class={{ known }}
    value={text}
    {oninput}
    inputmode="decimal"
    autocomplete="off"
    placeholder={fallback}
    aria-label={label}
    aria-invalid={invalid}
  />
  {#if unit}<span class="note" aria-hidden="true">{unit}</span>{/if}
</span>

<style>
  .field {
    display: inline-flex;
    align-items: baseline;
    justify-content: flex-end;
    gap: 0.3rem;
  }
  input {
    width: 5.2rem;
    padding: 0.2rem 0.5rem;
    text-align: right;
    font-variant-numeric: tabular-nums;
    background: var(--bg);
    color: var(--accent);
  }
  input::placeholder {
    color: var(--muted);
    opacity: 1;
  }
  .known::placeholder {
    color: var(--ink);
  }
  input[aria-invalid='true'] {
    border-color: var(--urgent);
  }
</style>
