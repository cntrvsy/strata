<!--
  Titlebar.svelte

  Summary: Unified modern desktop header combining window controls, file session state, canvas toolbar actions, and settings.
  Expects: None (shares global schemaState).
  Output: Interacts with Tauri window handlers, schema file operations, and canvas tools.
-->
<script lang="ts">
  import {
    Minus,
    Square,
    X,
    FolderOpen,
    Sparkles,
    RotateCcw,
    ChevronDown,
    FileCode,
    Camera,
    Eye,
    EyeOff,
    Workflow,
    LayoutGrid,
    Network,
    Image,
    Check,
    Settings,
    Menu,
    CircleArrowUp,
    Compass,
    Info,
    BookOpen,
  } from "lucide-svelte";
  import { schemaState } from "#lib/state";
  import { updateState } from "#lib/state/updateState.svelte";
  import { PlatformService } from "#lib/services/platform";
  import { SAMPLE_TEMPLATES } from "#lib/mock";
  import UpdateModal from "#lib/components/modals/UpdateModal.svelte";
  import {
    arrangeLayout,
    LAYOUT_MODES,
    LAYOUT_MODE_STORAGE_KEY,
    type LayoutMode,
  } from "#lib/services/layout";
  import {
    exportDiagramPng,
    exportDiagramSvg,
    yieldToPaint,
    type ExportFormat,
  } from "#lib/services/exportDiagram";
  import { startStrataTour } from "#lib/services/tour";

  function loadSavedLayoutMode(): LayoutMode {
    if (typeof localStorage === "undefined") return "widescreen";
    const saved = localStorage.getItem(LAYOUT_MODE_STORAGE_KEY);
    if (saved === "widescreen" || saved === "stress" || saved === "layered") {
      return saved;
    }
    return "widescreen";
  }

  let layoutMode = $state<LayoutMode>(loadSavedLayoutMode());
  let isExporting = $state(false);
  let hasShownCompactTip = $state(false);
  const currentLayoutOption = $derived(
    LAYOUT_MODES.find((m) => m.id === layoutMode) ?? LAYOUT_MODES[0],
  );

  /** Dismiss active element focus to cleanly close DaisyUI dropdowns */
  function closeDropdown() {
    if (typeof document !== "undefined") {
      (document.activeElement as HTMLElement)?.blur();
    }
  }

  /** Opens native file dialog to select a Drizzle schema file */
  async function onOpenFile() {
    closeDropdown();
    await schemaState.openNewFile();
  }

  /** Window management operations */
  async function minimizeWindow() {
    try {
      await PlatformService.minimizeWindow();
    } catch (e) {
      console.warn("Window control not available:", e);
    }
  }

  async function toggleMaximizeWindow() {
    try {
      await PlatformService.toggleMaximizeWindow();
    } catch (e) {
      console.warn("Window control not available:", e);
    }
  }

  async function closeWindow() {
    try {
      await PlatformService.closeWindow();
    } catch (e) {
      console.warn("Window control not available:", e);
    }
  }

  /**
   * Automatically arranges all table nodes in the diagram using the selected
   * topology algorithm, then saves coordinates to the schema manifest/file.
   */
  async function onAutoLayout(requestedMode: LayoutMode = layoutMode) {
    if (schemaState.nodes.length === 0) return;

    schemaState.isArrangingLayout = true;
    schemaState.machine.send("EDIT");
    try {
      const arranged = await arrangeLayout(
        schemaState.nodes,
        schemaState.edges,
        requestedMode,
      );
      schemaState.nodes = arranged;
      schemaState.requestFitView();
      await schemaState.saveToFile();

      if (
        schemaState.nodes.length >= 12 &&
        !schemaState.compactMode &&
        !hasShownCompactTip
      ) {
        hasShownCompactTip = true;
        const { toast } = await import("svelte-sonner");
        toast.info("Tip: Compact View available", {
          description:
            "This schema has 12+ tables. Use Compact View (eye icon) to collapse non-FK columns for a cleaner overview.",
          action: {
            label: "Enable Compact",
            onClick: () => {
              schemaState.compactMode = true;
            },
          },
        });
      }
    } catch (err) {
      console.error("[Strata] Auto-layout failed:", err);
      schemaState.machine.send("FAIL");
    } finally {
      setTimeout(() => {
        schemaState.isArrangingLayout = false;
      }, 400);
    }
  }

  async function onSelectLayoutMode(mode: LayoutMode) {
    layoutMode = mode;
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(LAYOUT_MODE_STORAGE_KEY, mode);
    }
    closeDropdown();
    await onAutoLayout(mode);
  }

  function formatBytesKb(bytes: number): string {
    return bytes >= 1024 * 1024
      ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
      : `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }

  /**
   * Export the diagram viewport as adaptive 2x PNG or infinite-zoom Vector SVG,
   * yielding two paint frames so loading feedback is visible immediately.
   */
  async function onExportDiagram(format: ExportFormat) {
    const el = document.querySelector(".svelte-flow__viewport") as HTMLElement;
    if (!el || !schemaState.nodes.length || isExporting) return;

    closeDropdown();
    isExporting = true;
    const toastId = "strata-export";
    const { toast } = await import("svelte-sonner");

    toast.loading(
      format === "png"
        ? "Rendering PNG diagram (2×)..."
        : "Rendering SVG vector diagram...",
      {
        id: toastId,
        description: `Capturing ${schemaState.nodes.length} nodes...`,
      },
    );

    try {
      await yieldToPaint();
      const schemaName = schemaState.filePath?.split(/[/\\]/).pop();
      const result =
        format === "png"
          ? await exportDiagramPng(el, schemaState.nodes, schemaName)
          : await exportDiagramSvg(el, schemaState.nodes, schemaName);

      toast.success(format === "png" ? "PNG Exported" : "SVG Exported", {
        id: toastId,
        description:
          format === "png"
            ? `${result.width}×${result.height}px (${result.pixelRatio}×) · ${formatBytesKb(result.bytes)}`
            : `Vector (${result.width}×${result.height} viewBox) · ${formatBytesKb(result.bytes)}`,
      });
    } catch (err: any) {
      console.error("[Strata] Export failed:", err);
      toast.error(`${format.toUpperCase()} Export Failed`, {
        id: toastId,
        description: err?.message || "Unable to capture diagram canvas.",
      });
    } finally {
      isExporting = false;
    }
  }
</script>

<header
  class="navbar w-full h-10 min-h-10 bg-base-200/60 border-b border-base-300/80 backdrop-blur-md px-3 py-0 select-none z-50 shrink-0 gap-1 text-xs"
  data-tauri-drag-region
  data-testid="titlebar"
>
  <div class="contents" data-testid="navbar">
    <!-- START: Branding & File/Sandbox Session -->
    <div
      class="navbar-start flex items-center gap-2 w-auto min-w-0 shrink-0"
      data-tauri-drag-region="false"
    >
      <!-- Brand Identifier -->
      <div class="flex items-center gap-1.5 pointer-events-none shrink-0">
        <FileCode class="w-3.5 h-3.5 text-primary opacity-90" />
        <span
          class="text-[9.5px] font-black uppercase tracking-[0.2em] opacity-60 leading-none"
        >
          Strata
        </span>
        <span class="text-[9.5px] opacity-30">/</span>
      </div>

      {#if schemaState.isSandboxMode}
        <!-- Sandbox State -->
        <div class="dropdown dropdown-bottom" data-tauri-drag-region="false">
          <div
            tabindex="0"
            role="button"
            class="join border border-secondary/40 rounded-field overflow-hidden bg-secondary/10 p-0.5 shadow-2xs hover:bg-secondary/15 transition-colors cursor-pointer"
            title="Playground Sandbox Mode (In-Memory Engine)"
            data-tauri-drag-region="false"
          >
            <div
              class="flex items-center gap-1.5 px-2 py-0.5 text-[10px] font-bold text-secondary max-w-44 sm:max-w-60 truncate"
            >
              <Sparkles class="w-3 h-3 text-secondary shrink-0" />
              <span class="capitalize truncate">
                {schemaState.sandboxTemplateKey} Demo
              </span>
              <ChevronDown
                class="w-2.5 h-2.5 opacity-70 shrink-0 ml-0.5 text-secondary"
              />
            </div>
          </div>

          <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
          <ul
            tabindex="0"
            class="dropdown-content menu bg-base-100 border border-base-300/80 rounded-box z-50 w-auto p-1.5 shadow-2xl mt-1 text-xs gap-0.5"
            data-tauri-drag-region="false"
          >
            <li
              class="menu-title text-[9px] uppercase tracking-wider opacity-50 px-2 py-1"
            >
              Sandbox Session Actions
            </li>
            <li>
              <button
                class="flex items-center gap-2 rounded-field py-1.5 px-2 text-[11px] font-medium text-secondary hover:bg-secondary/10"
                onclick={() => {
                  closeDropdown();
                  schemaState.loadSandboxDemo(schemaState.sandboxTemplateKey);
                }}
                data-testid="reset-sandbox-button"
              >
                <RotateCcw class="w-3.5 h-3.5 text-secondary" />
                <span>Reset Sandbox Demo</span>
              </button>
            </li>
            <li>
              <button
                class="flex items-center gap-2 rounded-field py-1.5 px-2 text-[11px] text-error hover:bg-error/10 font-medium"
                onclick={() => {
                  closeDropdown();
                  schemaState.closeFile();
                }}
              >
                <X class="w-3.5 h-3.5 text-error" />
                <span>Exit Sandbox Mode</span>
              </button>
            </li>

            <div class="h-px bg-base-300/50 my-1"></div>

            <li
              class="menu-title text-[9px] uppercase tracking-wider opacity-50 px-2 py-1"
            >
              Switch Starter Demo
            </li>
            {#each Object.values(SAMPLE_TEMPLATES) as tpl}
              <li>
                <button
                  class="flex items-center justify-between rounded-field py-1.5 px-2 text-[11px] {schemaState.sandboxTemplateKey ===
                  tpl.key
                    ? 'menu-active font-bold'
                    : ''}"
                  onclick={() => {
                    closeDropdown();
                    schemaState.loadSandboxDemo(tpl.key);
                  }}
                >
                  <div class="flex items-center gap-1.5 min-w-0 truncate">
                    <Sparkles class="w-3 h-3 text-secondary shrink-0" />
                    <span class="truncate">{tpl.name}</span>
                  </div>
                </button>
              </li>
            {/each}
          </ul>
        </div>
      {:else if schemaState.filePath}
        <!-- Active File Mode: Single canonical breadcrumb -->
        <div class="dropdown dropdown-bottom" data-tauri-drag-region="false">
          <div
            tabindex="0"
            role="button"
            class="join border border-base-300/80 rounded-field overflow-hidden bg-base-200/50 p-0.5 shadow-2xs hover:bg-base-200/80 transition-colors cursor-pointer flex items-center"
            title={schemaState.filePath}
            data-tauri-drag-region="false"
          >
            <div
              class="flex items-center gap-1.5 px-2 py-0.5 text-[10px] font-bold text-base-content/85 max-w-56 sm:max-w-72 truncate"
            >
              <FolderOpen class="w-3 h-3 text-primary shrink-0" />
              <span class="truncate font-mono">
                {schemaState.filePath.split(/[/\\]/).slice(-2).join("/")}
              </span>
              <ChevronDown class="w-2.5 h-2.5 opacity-60 shrink-0 ml-0.5" />
            </div>
          </div>

          <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
          <ul
            tabindex="0"
            class="dropdown-content menu bg-base-100 border border-base-300/80 rounded-box z-50 w-56 p-1.5 shadow-2xl mt-1 text-xs gap-0.5"
            data-tauri-drag-region="false"
          >
            <li
              class="menu-title text-[9px] uppercase tracking-wider opacity-50 px-2 py-1"
            >
              Schema Session Actions
            </li>
            <li>
              <button
                class="flex items-center gap-2 rounded-field py-1.5 px-2 text-[11px] font-medium"
                onclick={() => {
                  closeDropdown();
                  if (schemaState.filePath)
                    PlatformService.openInEditor(schemaState.filePath);
                }}
              >
                <FileCode class="w-3.5 h-3.5 text-primary" />
                <span>Open in Editor</span>
              </button>
            </li>
            <li>
              <button
                class="flex items-center gap-2 rounded-field py-1.5 px-2 text-[11px] font-medium"
                onclick={onOpenFile}
              >
                <FolderOpen class="w-3.5 h-3.5 text-base-content/70" />
                <span>Switch / Open File...</span>
              </button>
            </li>
            <div class="h-px bg-base-300/50 my-0.5"></div>
            <li>
              <button
                class="flex items-center gap-2 rounded-field py-1.5 px-2 text-[11px] text-error hover:bg-error/10 font-medium"
                onclick={() => {
                  closeDropdown();
                  schemaState.closeFile();
                }}
              >
                <X class="w-3.5 h-3.5 text-error" />
                <span>Close Schema</span>
              </button>
            </li>
          </ul>
        </div>

        <!-- Quick Jump to Editor Button in Header -->
        <button
          class="btn btn-ghost btn-xs btn-square w-6 h-6 rounded-field text-base-content/70 hover:text-primary hover:bg-primary/10"
          onclick={() => {
            if (schemaState.filePath)
              PlatformService.openInEditor(schemaState.filePath);
          }}
          title="Open in Editor (VS Code / Cursor)"
          data-testid="titlebar-quick-open-in-editor"
        >
          <FileCode class="w-3.5 h-3.5" />
        </button>
      {:else}
        <!-- Empty State -->
        <button
          class="btn btn-ghost btn-xs gap-1 rounded-field text-[10px] font-bold text-primary hover:bg-primary/10 h-6 min-h-0 px-2"
          onclick={onOpenFile}
          data-tauri-drag-region="false"
        >
          <FolderOpen class="w-3 h-3 text-primary" />
          <span>Open Schema...</span>
        </button>
      {/if}

      <!-- Unified Save & Layout Status (Left Side) -->
      {#if schemaState.hasUnsavedChanges}
        <div
          class="flex items-center gap-1.5 px-2 py-0.5 rounded-field bg-warning/10 text-warning text-[10px] font-semibold shrink-0 select-none"
          title="Unsaved changes pending auto-save"
        >
          <span class="w-1.5 h-1.5 rounded-full bg-warning animate-pulse"
          ></span>
          <span>Unsaved</span>
        </div>
      {:else if schemaState.isRecentlySaved}
        <div
          class="flex items-center gap-1.5 px-2 py-0.5 rounded-field bg-success/10 text-success text-[10px] font-semibold shrink-0 select-none"
          title="Layout saved to schema"
        >
          <span class="w-1.5 h-1.5 rounded-full bg-success"></span>
          <span>Saved</span>
        </div>
      {/if}
    </div>

    <!-- CENTER: Clean Window Drag Region -->
    <div
      class="navbar-center flex-1 flex items-center justify-center h-full cursor-default select-none"
      data-tauri-drag-region
    >
      {#if schemaState.isSandboxMode}
        <div
          class="flex items-center gap-1.5 opacity-40 hover:opacity-75 transition-opacity text-[10px] font-mono pointer-events-none truncate max-w-xs"
        >
          <span>in-memory playground</span>
        </div>
      {/if}
    </div>

    <!-- END: Canvas Actions, Settings, & Window Controls -->
    <div
      class="navbar-end flex items-center justify-end gap-1.5 w-auto shrink-0 ml-auto"
      data-tauri-drag-region="false"
    >
      {#if schemaState.filePath || schemaState.isSandboxMode}
        {#if schemaState.nodes.length > 0}
          <!-- Quick Canvas Actions -->
          <div
            class="tooltip tooltip-bottom text-[10px] font-sans"
            data-tip={schemaState.compactMode
              ? "Disable Compact View"
              : "Enable Compact View"}
          >
            <button
              class="btn btn-ghost btn-xs btn-square w-7 h-7 rounded-field text-base-content/70 hover:text-base-content hover:bg-base-200/80"
              onclick={() =>
                (schemaState.compactMode = !schemaState.compactMode)}
            >
              {#if schemaState.compactMode}
                <EyeOff class="w-3.5 h-3.5 text-warning" />
              {:else}
                <Eye class="w-3.5 h-3.5" />
              {/if}
            </button>
          </div>

          <div class="join items-center">
            <div
              class="tooltip tooltip-bottom text-[10px] font-sans"
              data-tip={`Auto Layout (${currentLayoutOption.label})`}
            >
              <button
                class="btn btn-ghost btn-xs join-item h-7 px-1.5 text-base-content/75 hover:text-base-content hover:bg-base-200/80"
                onclick={() => onAutoLayout()}
                disabled={schemaState.isArrangingLayout}
                data-testid="auto-layout-button"
                aria-label="Auto Layout Diagram"
              >
                {#if schemaState.isArrangingLayout}
                  <span class="loading loading-spinner loading-xs"></span>
                {:else}
                  <Workflow class="w-3.5 h-3.5" />
                {/if}
              </button>
            </div>
            <div class="dropdown dropdown-end">
              <div
                tabindex="0"
                role="button"
                class="btn btn-ghost btn-xs join-item h-7 px-1 text-base-content/60 hover:text-base-content hover:bg-base-200/80"
                title="Layout Algorithm"
                data-testid="layout-mode-menu-button"
                aria-label="Choose Layout Algorithm"
              >
                <ChevronDown class="w-3 h-3" />
              </div>
              <ul
                class="dropdown-content menu menu-xs bg-base-100 rounded-box z-100 w-64 p-1.5 shadow-xl border border-base-300 mt-1.5 font-sans"
              >
                <li
                  class="menu-title text-[10px] uppercase tracking-wider text-base-content/50 px-2 py-1"
                >
                  Topology Algorithm
                </li>
                {#each LAYOUT_MODES as option}
                  <li>
                    <button
                      type="button"
                      class:menu-active={layoutMode === option.id}
                      class="flex items-start justify-between gap-2 py-1.5"
                      data-testid={`layout-mode-${option.id}`}
                      onclick={() => onSelectLayoutMode(option.id)}
                    >
                      <span class="flex flex-col items-start text-left">
                        <span
                          class="text-xs font-medium flex items-center gap-1.5"
                        >
                          {#if option.id === "widescreen"}
                            <LayoutGrid class="w-3.5 h-3.5 opacity-80" />
                          {:else if option.id === "stress"}
                            <Network class="w-3.5 h-3.5 opacity-80" />
                          {:else}
                            <Workflow class="w-3.5 h-3.5 opacity-80" />
                          {/if}
                          {option.label}
                        </span>
                        <span
                          class="text-[10px] opacity-65 leading-tight mt-0.5"
                        >
                          {option.description}
                        </span>
                      </span>
                      {#if layoutMode === option.id}
                        <Check
                          class="w-3.5 h-3.5 text-primary shrink-0 mt-0.5"
                        />
                      {/if}
                    </button>
                  </li>
                {/each}
              </ul>
            </div>
          </div>

          <div class="dropdown dropdown-end">
            <div
              class="tooltip tooltip-bottom text-[10px] font-sans"
              data-tip={isExporting
                ? "Exporting diagram..."
                : "Export Diagram (PNG / SVG)"}
            >
              <div
                tabindex="0"
                role="button"
                class="btn btn-ghost btn-xs btn-square w-7 h-7 rounded-field text-primary/80 hover:text-primary hover:bg-primary/10"
                class:btn-disabled={isExporting}
                aria-label="Export"
                data-testid="export-menu-button"
              >
                {#if isExporting}
                  <span class="loading loading-spinner loading-xs text-primary"
                  ></span>
                {:else}
                  <Camera class="w-3.5 h-3.5" />
                {/if}
              </div>
            </div>
            <ul
              class="dropdown-content menu menu-xs bg-base-100 rounded-box z-100 w-52 p-1.5 shadow-xl border border-base-300 mt-1.5 font-sans"
            >
              <li
                class="menu-title text-[10px] uppercase tracking-wider text-base-content/50 px-2 py-1"
              >
                Export Canvas
              </li>
              <li>
                <button
                  type="button"
                  disabled={isExporting}
                  data-testid="export-png-button"
                  onclick={() => onExportDiagram("png")}
                >
                  <Image class="w-3.5 h-3.5 text-primary" />
                  <span class="flex-1 text-left">PNG (Fast 2×)</span>
                </button>
              </li>
              <li>
                <button
                  type="button"
                  disabled={isExporting}
                  data-testid="export-svg-button"
                  onclick={() => onExportDiagram("svg")}
                >
                  <FileCode class="w-3.5 h-3.5 text-secondary" />
                  <span class="flex-1 text-left">SVG (Vector)</span>
                </button>
              </li>
            </ul>
          </div>

          <div class="h-4 w-px bg-base-300/80 mx-0.5"></div>
        {/if}
      {/if}

      <!-- Settings & Help Dropdown -->
      <div class="dropdown dropdown-end">
        <div
          tabindex="0"
          role="button"
          class="btn btn-ghost btn-xs btn-square w-7 h-7 rounded-field hover:bg-base-200/80 flex items-center justify-center relative"
          title="Settings & Help"
          data-testid="settings-menu-button"
        >
          <Menu class="w-3.5 h-3.5 text-base-content/75" />
          {#if updateState.hasUnseenUpdate}
            <span
              class="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-primary ring-2 ring-base-100 animate-pulse"
            ></span>
          {/if}
        </div>
        <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
        <ul
          tabindex="0"
          class="dropdown-content menu bg-base-100 border border-base-300/80 rounded-box z-50 w-56 p-1.5 shadow-2xl mt-1 gap-0.5"
        >
          {#if schemaState.filePath || schemaState.isSandboxMode}
            <li>
              <button
                class="flex items-center gap-2 rounded-field py-1.5 px-2.5 hover:bg-base-200/60 font-medium text-[11px] text-base-content/85"
                onclick={() => {
                  closeDropdown();
                  schemaState.showProjectSettingsModal = true;
                }}
              >
                <Settings class="w-3.5 h-3.5 text-base-content/70" />
                <span>
                  {schemaState.isSandboxMode
                    ? "Preferences & Editor..."
                    : "Project Settings..."}
                </span>
              </button>
            </li>
            <div class="h-px bg-base-300/40 my-1"></div>
          {/if}
          <li>
            <button
              class="flex items-center gap-2 rounded-field py-1.5 px-2.5 hover:bg-base-200/60 font-medium text-[11px] text-base-content/85"
              onclick={() => {
                closeDropdown();
                startStrataTour();
              }}
              title="Start interactive walkthrough tour"
            >
              <Compass class="w-3.5 h-3.5 text-primary" />
              <span>Interactive Tour</span>
            </button>
          </li>
          <li>
            <button
              class="flex items-center gap-2 rounded-field py-1.5 px-2.5 hover:bg-base-200/60 font-medium text-[11px] text-base-content/85"
              onclick={() => {
                closeDropdown();
                schemaState.openHelpTopic("all");
              }}
            >
              <BookOpen class="w-3.5 h-3.5 text-base-content/70" />
              <span>Help & Documentation</span>
            </button>
          </li>
          <li>
            <button
              class="flex items-center gap-2 rounded-field py-1.5 px-2.5 hover:bg-base-200/60 font-medium text-[11px] text-base-content/85"
              onclick={() => {
                closeDropdown();
                schemaState.openHelpTopic("identity-auth");
              }}
            >
              <Sparkles class="w-3.5 h-3.5 text-secondary" />
              <span>Auth & Identity Blueprints...</span>
            </button>
          </li>
          <div class="h-px bg-base-300/40 my-1"></div>
          <li>
            <button
              class="flex items-center gap-2 rounded-field py-1.5 px-2.5 hover:bg-base-200/60 font-medium text-[11px] text-base-content/85"
              onclick={() => {
                closeDropdown();
                schemaState.openHelpTopic("about");
              }}
            >
              <Info class="w-3.5 h-3.5 text-base-content/70" />
              <span>About & AI Disclosure</span>
            </button>
          </li>
          <li>
            <button
              class="flex items-center justify-between rounded-field py-1.5 px-2.5 hover:bg-base-200/60 font-medium text-[11px] text-base-content/85"
              onclick={() => {
                closeDropdown();
                updateState.openModal();
              }}
            >
              <div class="flex items-center gap-2">
                <CircleArrowUp class="w-3.5 h-3.5 text-base-content/70" />
                <span>Check for Updates...</span>
              </div>
              {#if updateState.hasUnseenUpdate}
                <span class="w-1.5 h-1.5 rounded-full bg-primary animate-pulse"
                ></span>
              {/if}
            </button>
          </li>
        </ul>
      </div>

      <div class="h-4 w-px bg-base-300/80 mx-0.5"></div>

      <!-- Window Controls -->
      <div class="flex items-center gap-0.5">
        <button
          class="btn btn-ghost btn-xs btn-square w-6 h-6 opacity-60 hover:opacity-100 transition-opacity flex items-center justify-center rounded-field"
          onclick={minimizeWindow}
          title="Minimize"
        >
          <Minus class="w-2.5 h-2.5 text-base-content" />
        </button>
        <button
          class="btn btn-ghost btn-xs btn-square w-6 h-6 opacity-60 hover:opacity-100 transition-opacity flex items-center justify-center rounded-field"
          onclick={toggleMaximizeWindow}
          title="Maximize"
        >
          <Square class="w-2 h-2 text-base-content" />
        </button>
        <button
          class="btn btn-ghost btn-xs btn-square w-6 h-6 opacity-60 hover:opacity-100 hover:bg-error hover:text-error-content transition-all flex items-center justify-center rounded-field"
          onclick={closeWindow}
          title="Close"
        >
          <X class="w-3 h-3" />
        </button>
      </div>
    </div>
  </div>
</header>

<UpdateModal />
