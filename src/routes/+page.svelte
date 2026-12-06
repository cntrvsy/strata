<script lang="ts">
  /**
   * Strata: Visual Architecture Canvas & ERD Studio
   *
   * This is the root page component that assembles the visual editor.
   * It handles global keyboard shortcuts, drag-and-drop relationship creation,
   * and coordinates the synchronization between UI events and AST persistence.
   */
  import { SvelteFlowProvider } from "@xyflow/svelte";
  import type { Connection } from "@xyflow/svelte";
  import { onMount } from "svelte";
  import { PaneGroup, Pane, PaneResizer } from "paneforge";
  import { schemaState } from "#lib/state";
  import { updateState } from "#lib/state/updateState.svelte";
  import { PlatformService } from "#lib/services/platform";

  // --- Components ---
  import DiagramCanvas from "#lib/components/diagram/DiagramCanvas.svelte";
  import Inspector from "#lib/components/inspector/Inspector.svelte";
  import WelcomeLauncher from "#lib/components/layout/WelcomeLauncher.svelte";
  import LoadingOverlay from "#lib/components/layout/LoadingOverlay.svelte";
  import PackageWrapperEmptyState from "#lib/components/layout/PackageWrapperEmptyState.svelte";
  import GlobalModals from "#lib/components/modals/GlobalModals.svelte";
  import CanvasSearchPalette from "#lib/components/diagram/CanvasSearchPalette.svelte";

  let showSearchPalette = $state(false);

  /**
   * Handles Svelte Flow connection events (dragging a line between nodes).
   */
  async function onconnect(connection: Connection) {
    if (!connection.source || !connection.target) return;
    if (connection.source === connection.target) return;

    // Duplicate Edge Guard
    const exists = schemaState.edges.some(
      (e) =>
        (e.source === connection.source && e.target === connection.target) ||
        (e.source === connection.target && e.target === connection.source)
    );
    if (exists) {
      const { toast } = await import("svelte-sonner");
      toast.info("Relationship Already Exists", {
        description: `A connection between "${connection.source}" and "${connection.target}" is already present.`
      });
      return;
    }

    const sourceNode = schemaState.nodes.find((n) => n.id === connection.source);
    const targetNode = schemaState.nodes.find((n) => n.id === connection.target);
    const sourceType = (sourceNode?.data as any)?.target || "d1";
    const targetType = (targetNode?.data as any)?.target || "d1";

    const isCrossStorage = sourceType !== "d1" || targetType !== "d1";

    if (isCrossStorage) {
      // Connect as an architectural edge in layout manifest (preserves Git-clean domain files)
      await schemaState.addSyntheticRelation(connection.source, connection.target);
      const { toast } = await import("svelte-sonner");
      toast.success("Architectural Binding Linked", {
        description: `Connected "${connection.source}" to "${connection.target}" in Strata layout.`
      });
    } else {
      // D1 to D1: Open interactive AST-driven Connection Modeler dialog
      schemaState.connectionModelerData = {
        source: connection.source,
        sourceHandle: connection.sourceHandle,
        target: connection.target,
        targetHandle: connection.targetHandle,
      };
      schemaState.showConnectionModelerModal = true;
    }
  }


  let saveTimeout: any;

  // Register the file with the Rust-side watcher when the path changes
  $effect(() => {
    if (schemaState.filePath && PlatformService.isTauri()) {
      import("@tauri-apps/api/core").then(({ invoke }) => {
        invoke("watch_file", { path: schemaState.filePath }).catch((err) =>
          console.warn("[Strata] Watcher path register failed:", err),
        );
      });
    }
  });

  async function onnodedragstop() {
    schemaState.machine.send("EDIT");

    clearTimeout(saveTimeout);
    saveTimeout = setTimeout(() => {
      schemaState.saveToFile();
    }, 600);
  }

  /**
   * Persists all changes back to the schema file.
   * Triggered by Ctrl+S or manual save actions.
   */
  async function saveDiagramChanges() {
    await schemaState.saveToFile();
  }

  /**
   * Global Keyboard Shortcut Handler.
   */
  function handleKeyDown(e: KeyboardEvent) {
    if (
      schemaState.showHelpModal ||
      schemaState.showProjectSettingsModal ||
      schemaState.showConfirmModal ||
      schemaState.showConnectionModelerModal ||
      updateState.showModal ||
      showSearchPalette
    ) {
      return;
    }

    const isInput = ["INPUT", "TEXTAREA", "SELECT"].includes(
      (e.target as HTMLElement)?.tagName,
    );

    if (e.key === "?" && !isInput) {
      e.preventDefault();
      schemaState.showHelpModal = true;
      return;
    }

    if (!schemaState.filePath && !schemaState.isSandboxMode) {
      return;
    }

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
      e.preventDefault();
      saveDiagramChanges();
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
      e.preventDefault();
      showSearchPalette = true;
    } else if (e.key === "/" && !isInput && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      showSearchPalette = true;
    } else if (e.key === "0" && !isInput && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      schemaState.zoomOutToDiagram();
    } else if (e.key === "Enter" && !isInput) {
      const selectedNode = schemaState.nodes.find((n) => n.selected);
      if (selectedNode) {
        e.preventDefault();
        schemaState.activeInspectorNodeId = selectedNode.id;
      }
    } else if (
      e.key.toLowerCase() === "e" &&
      !isInput &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey
    ) {
      const selectedNode = schemaState.nodes.find((n) => n.selected);
      if (selectedNode) {
        e.preventDefault();
        schemaState.activeInspectorNodeId = selectedNode.id;
        if (schemaState.isSandboxMode) {
          import("svelte-sonner").then(({ toast }) => {
            toast.info("Sandbox Mode Active", {
              description: `Inspecting "${selectedNode.id}". Open a schema file on disk to jump straight to source code.`,
            });
          });
        } else {
          const targetFile =
            (selectedNode.data as any)?.strata?.path ||
            (selectedNode.data as any)?.moduleInfo?.sourceFilePath ||
            schemaState.getTargetFilePath(selectedNode.id) ||
            schemaState.filePath;
          const line = (selectedNode.data as any)?.line;
          if (targetFile) {
            PlatformService.openInEditor(targetFile, line);
          }
        }
      }
    } else if (
      e.key.toLowerCase() === "c" &&
      !isInput &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey
    ) {
      const selectedNode = schemaState.nodes.find((n) => n.selected);
      if (selectedNode) {
        e.preventDefault();
        const snippet = schemaState.getTableDefinitionSnippet(selectedNode.id);
        if (snippet) {
          PlatformService.writeClipboard(snippet).then((ok) => {
            import("svelte-sonner").then(({ toast }) => {
              if (ok) {
                toast.success(`Copied "${selectedNode.id}" snippet`, {
                  description: "Ready to paste into your codebase.",
                });
              } else {
                toast.error("Failed to copy snippet to clipboard");
              }
            });
          });
        }
      }
    } else if (e.key === "Escape") {
      if (showSearchPalette) {
        showSearchPalette = false;
      } else if (schemaState.zoomedNodeId) {
        schemaState.zoomOutToDiagram();
      } else if (schemaState.activeInspectorNodeId) {
        schemaState.activeInspectorNodeId = null;
      }
    } else if ((e.key === "Delete" || e.key === "Backspace") && !isInput) {
      const selectedNode = schemaState.nodes.find((n) => n.selected);
      const selectedEdge = schemaState.edges.find((edge) => edge.selected);
      if (selectedNode) {
        e.preventDefault();
        import("svelte-sonner").then(({ toast }) => {
          if (schemaState.isSandboxMode) {
            toast.info("Sandbox Demo Entity", {
              description: `To reset or switch demos, use the sandbox menu in the titlebar.`,
            });
          } else {
            toast.info("Delete Code in Your Editor", {
              description: `To prevent accidental code loss, delete "${selectedNode.id}" in your editor. Press E to jump directly to it.`,
            });
          }
        });
      } else if (selectedEdge) {
        e.preventDefault();
        import("svelte-sonner").then(({ toast }) => {
          if (schemaState.isSandboxMode) {
            toast.info("Sandbox Demo Relationship", {
              description: `Relationships reflect your schema code. Use the sandbox menu to reset demos.`,
            });
          } else {
            toast.info("Delete Relation in Your Editor", {
              description: `To prevent accidental schema corruption, delete foreign keys or relations() between "${selectedEdge.source}" and "${selectedEdge.target}" in your editor.`,
            });
          }
        });
      }
    }
  }

  onMount(() => {
    window.addEventListener("keydown", handleKeyDown);

    let unlistenFn: () => void;
    let unlistenDragDrop: () => void;

    const init = async () => {
      // Listen for external file changes globally
      try {
        unlistenFn = await PlatformService.listenEvent(
          "file-changed",
          async () => {
            if (schemaState.ignoreNextWatch) {
              schemaState.ignoreNextWatch = false;
              return;
            }
            if (
              schemaState.filePath &&
              (schemaState.machine.current === "IDLE" ||
                schemaState.machine.current === "DIRTY")
            ) {
              console.log("[Strata] External file change detected, syncing...");
              await schemaState.syncWithFile();
            }
          },
        );
      } catch (e) {
        console.warn("[Strata] File watcher not available:", e);
      }

      // Listen for external file drag and drop
      try {
        unlistenDragDrop = await PlatformService.listenEvent(
          "tauri://drag-drop",
          async (event: any) => {
            const paths = event.payload?.paths;
            if (paths && paths.length > 0) {
              const droppedPath = paths[0];
              if (droppedPath.endsWith(".ts")) {
                console.log("[Strata] File dropped, opening:", droppedPath);
                await schemaState.openFileDirectly(droppedPath);
              }
            }
          },
        );
      } catch (e) {
        console.warn("[Strata] Drag-and-drop listener not available:", e);
      }
    };

    init();

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      if (unlistenFn) unlistenFn();
      if (unlistenDragDrop) unlistenDragDrop();
      clearTimeout(saveTimeout);
    };
  });
</script>

<div class="h-full w-full relative overflow-hidden flex bg-base-200">
  {#if !schemaState.filePath && !schemaState.isSandboxMode}
    <WelcomeLauncher />
  {:else}
    <PaneGroup direction="horizontal" class="w-full h-full">
      <Pane order={0}>
        <div
          class="h-full w-full flex flex-col min-h-0 overflow-hidden relative"
        >
          <SvelteFlowProvider>
            <DiagramCanvas {onconnect} {onnodedragstop} />
            <LoadingOverlay />
            <PackageWrapperEmptyState />
            <CanvasSearchPalette bind:show={showSearchPalette} />
          </SvelteFlowProvider>
        </div>
      </Pane>
      {#if schemaState.activeInspectorNodeId}
        <PaneResizer
          class="w-1.5 bg-base-300/40 hover:bg-primary/70 active:bg-primary transition-colors duration-150 cursor-col-resize z-10 flex items-center justify-center group"
        >
          <div class="w-0.5 h-5 rounded-full bg-base-content/20 group-hover:bg-primary-content transition-colors duration-150"></div>
        </PaneResizer>
        <Pane minSize={20} defaultSize={28} order={1}>
          <div
            class="h-full w-full flex flex-col min-h-0 overflow-hidden relative"
          >
            <Inspector />
          </div>
        </Pane>
      {/if}
    </PaneGroup>
  {/if}
</div>

<GlobalModals />

