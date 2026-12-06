<!--
  IdentityNode.svelte

  Summary: Svelte Flow custom node rendering an external Identity Provider (Clerk, WorkOS) boundary.
  Expects: Svelte Flow node props (id, data, selected, etc.).
  Output: Visual IdP node card with boundary handles and 1-click webhook mirror scaffolding.
-->
<script lang="ts">
  import { Handle, Position } from "@xyflow/svelte";
  import { schemaState } from "#lib/state";
  import NodeQuickActions from "./NodeQuickActions.svelte";
  import { FingerprintPattern, Building2, Link2 } from "lucide-svelte";

  interface IdentityNodeProps {
    id?: string;
    data: {
      provider: "clerk" | "workos";
      label: string;
      title: string;
      description: string;
      boundTables?: Array<{ tableId: string; colName: string }>;
    };
    selected?: boolean;
    dragging?: boolean;
  }

  const { id, data, selected, dragging }: IdentityNodeProps = $props();

  const nodeId = $derived(
    id ||
      (data.provider === "clerk"
        ? "__clerk_identity__"
        : "__workos_identity__"),
  );

  const matchesFilter = $derived(
    !schemaState.activeFilter || schemaState.activeFilter === "d1",
  );

  const highlightStatus = $derived(
    schemaState.highlightGraph.getNodeHighlight(nodeId),
  );

  const opacityClass = $derived(
    !matchesFilter
      ? "opacity-20 scale-98 pointer-events-none"
      : highlightStatus === "normal"
        ? "opacity-100 scale-100"
        : highlightStatus === "self"
          ? "opacity-100 scale-100 z-30 ring-2 ring-primary/60 shadow-2xl"
          : highlightStatus === "upstream"
            ? "opacity-100 scale-100 z-20 ring-2 ring-primary/50 shadow-xl"
            : highlightStatus === "downstream"
              ? "opacity-100 scale-100 z-20 ring-2 ring-secondary/50 shadow-xl"
              : highlightStatus === "transitive"
                ? "opacity-65 scale-[0.99] z-10 border-dashed"
                : "opacity-20 scale-98 pointer-events-auto",
  );

  const isClerk = $derived(data.provider === "clerk");
  const config = $derived(
    isClerk
      ? {
          name: "Clerk",
          badge: "Clerk Auth",
          gradient: "from-accent/20 via-primary/10 to-transparent",
          border: "border-accent/40 hover:border-accent/80",
          glow: "ring-accent/30",
          badgeClass: "badge-soft badge-accent",
          icon: FingerprintPattern,
          textColor: "text-accent",
          docsUrl: "https://clerk.com/docs/integrations/webhooks/sync-data",
        }
      : {
          name: "WorkOS",
          badge: "WorkOS SSO",
          gradient: "from-success/20 via-secondary/10 to-transparent",
          border: "border-success/40 hover:border-success/80",
          glow: "ring-success/30",
          badgeClass: "badge-soft badge-success",
          icon: Building2,
          textColor: "text-success",
          docsUrl: "https://workos.com/docs/events",
        },
  );
</script>

<NodeQuickActions {nodeId} nodeType="identity" {selected} />

<div
  class="relative group/identity min-w-64 max-w-72 transition-[opacity,transform] duration-150 {opacityClass}"
  data-testid="identity-node"
  data-provider={data.provider}
  role="button"
  tabindex="0"
  aria-label="{config.name} Identity Boundary"
  onmouseenter={() => {
    if (!dragging) schemaState.hoveredNodeId = nodeId;
  }}
  onmouseleave={() => {
    if (schemaState.hoveredNodeId === nodeId) schemaState.hoveredNodeId = null;
  }}
  ondblclick={(e) => {
    e.stopPropagation();
    schemaState.toggleZoomNode(nodeId);
  }}
  onkeydown={(e) => {
    if (e.key === "Enter" || e.key === " ") {
      schemaState.activeInspectorNodeId = nodeId;
    }
  }}
>
  <div
    class="bg-base-100 border rounded-box overflow-hidden shadow-xl transition-colors duration-150 {config.border} {selected
      ? `ring-2 ${config.glow}`
      : ''}"
  >
    <!-- Header Banner -->
    <div
      class="bg-linear-to-r {config.gradient} p-3 border-b border-base-300 flex items-center justify-between"
    >
      <div class="flex items-center gap-2.5">
        <div
          class="p-2 bg-base-100 rounded-lg shadow-sm border border-base-300"
        >
          <config.icon class="w-4 h-4 {config.textColor}" />
        </div>
        <div>
          <div
            class="font-bold text-xs tracking-wide flex items-center gap-1.5"
          >
            <span>{config.name}</span>
            <span
              class="badge badge-xs {config.badgeClass} font-mono text-[9px] py-1"
            >
              External IdP
            </span>
            {#if highlightStatus === "upstream"}
              <span
                class="badge badge-xs badge-primary font-mono text-[8px] px-1 py-0 shadow-xs"
                title="Upstream dependency: referenced by active table"
                >↑ upstream</span
              >
            {:else if highlightStatus === "downstream"}
              <span
                class="badge badge-xs badge-secondary font-mono text-[8px] px-1 py-0 shadow-xs"
                title="Downstream dependent: references active table"
                >↓ dependent</span
              >
            {:else if highlightStatus === "transitive"}
              <span
                class="badge badge-xs badge-ghost border-base-300 font-mono text-[8px] px-1 py-0 opacity-80"
                title="2-hop transitive connection">2-hop</span
              >
            {/if}
          </div>
          <p class="text-[10px] text-base-content/60 leading-tight mt-0.5">
            {data.description}
          </p>
        </div>
      </div>
    </div>

    <!-- Bound Tables List -->
    <div class="p-3 space-y-2 text-xs">
      <div
        class="flex items-center justify-between text-[11px] text-base-content/70 font-semibold"
      >
        <span class="flex items-center gap-1">
          <Link2 class="w-3.5 h-3.5 opacity-70" />
          Bound Foreign Keys
        </span>
        <span class="badge badge-ghost badge-xs font-mono text-[9px]">
          {data.boundTables?.length || 0}
        </span>
      </div>

      {#if data.boundTables && data.boundTables.length > 0}
        <div class="space-y-1 max-h-28 overflow-y-auto pr-1">
          {#each data.boundTables as bound}
            {@const isBoundActive =
              schemaState.highlightGraph.isColumnHighlighted(
                bound.tableId,
                bound.colName,
              )}
            <div
              class="flex items-center justify-between px-2 py-1 rounded text-[10px] font-mono border transition-colors duration-150 {isBoundActive
                ? 'bg-primary/20 border-primary/60 font-semibold ring-1 ring-primary/40'
                : 'bg-base-200/60 border-base-300/40'}"
            >
              <span class="text-base-content/90 font-medium"
                >{bound.tableId}</span
              >
              <span class="text-primary/90">.{bound.colName}</span>
            </div>
          {/each}
        </div>
      {:else}
        <p class="text-[10px] text-base-content/50 italic">
          No schema tables currently reference this identity provider.
        </p>
      {/if}
    </div>
  </div>

  <!-- Svelte Flow Handles for Virtual Edges -->
  <Handle
    type="target"
    position={Position.Left}
    class="w-3 h-3 bg-primary border-2 border-base-100 rounded-full"
  />
  <Handle
    type="source"
    position={Position.Right}
    class="w-3 h-3 bg-primary border-2 border-base-100 rounded-full"
  />
</div>
