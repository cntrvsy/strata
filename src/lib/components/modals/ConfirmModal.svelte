<!--
  ConfirmModal.svelte

  Summary: Generic confirmation modal for destructive entity or relationship deletions.
  Expects: None (shares global schemaState).
  Output: Triggers schemaState.confirmModalData.onConfirm().
-->
<script lang="ts">
  import { TriangleAlert, X, Trash2 } from "lucide-svelte";
  import { fade } from "svelte/transition";
  import { schemaState } from "#lib/state";

  let cancelBtnEl = $state<HTMLButtonElement | null>(null);

  function handleConfirm() {
    const data = schemaState.confirmModalData;
    if (data?.onConfirm) {
      data.onConfirm();
    }
    close();
  }

  function close() {
    schemaState.showConfirmModal = false;
    schemaState.confirmModalData = null;
  }

  function handleKeyDown(e: KeyboardEvent) {
    if (!schemaState.showConfirmModal) return;
    if (e.key === "Escape") {
      e.stopPropagation();
      close();
    } else if (e.key === "Enter") {
      if (document.activeElement === cancelBtnEl) return;
      e.preventDefault();
      handleConfirm();
    }
  }
</script>

<svelte:window onkeydown={handleKeyDown} />

{#if schemaState.showConfirmModal && schemaState.confirmModalData}
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class="fixed inset-0 z-150 flex items-center justify-center bg-neutral/60 backdrop-blur-md p-4"
    transition:fade={{ duration: 150 }}
    onclick={(e) => e.target === e.currentTarget && close()}
  >
    <div
      class="bg-base-100 rounded-box w-full max-w-md shadow-2xl border border-base-300 overflow-hidden flex flex-col font-sans"
      role="dialog"
      aria-modal="true"
    >
      <!-- Header -->
      <div
        class="px-6 py-4 bg-base-200/90 border-b border-base-300 flex items-center justify-between"
      >
        <div class="flex items-center gap-2.5">
          <div
            class="p-2 rounded-field {schemaState.confirmModalData.isDanger !== false
              ? 'bg-error/10 text-error'
              : 'bg-warning/10 text-warning'}"
          >
            {#if schemaState.confirmModalData.isDanger !== false}
              <Trash2 class="w-4 h-4" />
            {:else}
              <TriangleAlert class="w-4 h-4" />
            {/if}
          </div>
          <h3
            class="font-bold text-sm text-base-content uppercase tracking-wider"
          >
            {schemaState.confirmModalData.title}
          </h3>
        </div>

        <button
          class="btn btn-ghost btn-xs btn-circle text-base-content/60 hover:text-base-content"
          onclick={close}
        >
          <X class="w-4 h-4" />
        </button>
      </div>

      <!-- Body -->
      <div
        class="p-6 flex flex-col gap-3 text-xs text-base-content/80 leading-relaxed font-sans"
      >
        <p>{schemaState.confirmModalData.message}</p>

        {#if schemaState.confirmModalData.warnings && schemaState.confirmModalData.warnings.length > 0}
          <div role="alert" class="alert alert-soft alert-warning rounded-box flex flex-col items-start gap-1.5 text-xs">
            <div class="flex items-center gap-1.5 font-bold">
              <TriangleAlert class="w-3.5 h-3.5 shrink-0" />
              <span>Cross-Module Dependencies Detected:</span>
            </div>
            <ul class="list-disc pl-4 space-y-0.5 text-[11px] opacity-90 font-mono text-base-content/80">
              {#each schemaState.confirmModalData.warnings as warn}
                <li>{warn}</li>
              {/each}
            </ul>
            <p class="text-[10.5px] opacity-70 mt-0.5 text-base-content/70">
              Other module files are not automatically rewritten. Remember to update foreign key imports in your external code editor.
            </p>
          </div>
        {/if}
      </div>

      <!-- Footer -->
      <div
        class="px-6 py-3.5 bg-base-200/40 border-t border-base-300/80 flex items-center justify-end gap-2"
      >
        <button
          bind:this={cancelBtnEl}
          class="btn btn-ghost btn-xs rounded-field font-semibold px-3"
          onclick={close}
        >
          Cancel
        </button>
        <button
          class="btn {schemaState.confirmModalData.isDanger !== false
            ? 'btn-error'
            : 'btn-warning'} btn-xs rounded-field font-bold px-4 shadow-sm"
          onclick={handleConfirm}
        >
          {schemaState.confirmModalData.confirmLabel}
        </button>
      </div>
    </div>
  </div>
{/if}
