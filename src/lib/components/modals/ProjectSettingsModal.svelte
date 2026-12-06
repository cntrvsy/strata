<!--
  ProjectSettingsModal.svelte

  Summary: Modal dialog to configure custom relative paths to wrangler.toml for binding discovery.
  Expects: None (triggered by active modal state).
  Output: Dispatches the project config updates to schemaState and saves schema.ts.
-->
<script lang="ts">
  import { schemaState } from "#lib/state";
  import { fade, scale } from "svelte/transition";
  import { cubicOut } from "svelte/easing";
  import {
    X,
    Settings,
    FileText,
    Info,
    CircleCheck,
    CircleAlert,
    FolderOpen,
    LoaderCircle,
    Lightbulb,
    Sparkles,
    Check,
  } from "lucide-svelte";
  import { toast } from "svelte-sonner";
  import { PlatformService } from "#lib/services/platform";

  let wranglerPath = $state(schemaState.wranglerPath || "");
  let validationNonce = $state(0);

  $effect(() => {
    if (schemaState.showProjectSettingsModal) {
      wranglerPath = schemaState.wranglerPath || "";
    }
  });
  let preferredEditor = $state(
    (typeof localStorage !== "undefined" && localStorage.getItem("strata_preferred_editor")) || "auto"
  );
  let editorSavedFeedback = $state(false);
  let isDetecting = $state(false);

  $effect(() => {
    if (typeof localStorage !== "undefined" && preferredEditor) {
      localStorage.setItem("strata_preferred_editor", preferredEditor);
      editorSavedFeedback = true;
      const t = setTimeout(() => {
        editorSavedFeedback = false;
      }, 1800);
      return () => clearTimeout(t);
    }
  });

  let validationStatus = $state<"idle" | "validating" | "valid" | "invalid">(
    "idle",
  );
  let validationError = $state("");
  let bindingCounts = $state({ kv: 0, do: 0, r2: 0 });

  function getRelativePath(fromAbsolute: string, toAbsolute: string): string {
    const fromParts = fromAbsolute.replace(/\\/g, "/").split("/");
    const toParts = toAbsolute.replace(/\\/g, "/").split("/");

    fromParts.pop(); // Remove schema filename

    let i = 0;
    while (
      i < fromParts.length &&
      i < toParts.length &&
      fromParts[i] === toParts[i]
    ) {
      i++;
    }

    const upCount = fromParts.length - i;
    const upParts = Array(upCount).fill("..");
    const downParts = toParts.slice(i);

    return [...upParts, ...downParts].join("/");
  }

  function resolvePath(base: string, rel: string): string {
    const normalizedBase = base.replace(/\\/g, "/");
    const normalizedRel = rel.replace(/\\/g, "/");

    if (normalizedRel.startsWith("/") || /^[a-zA-Z]:\//.test(normalizedRel)) {
      return normalizedRel;
    }

    const parts = normalizedBase.split("/");
    parts.pop(); // Remove filename
    const relParts = normalizedRel.split("/");
    for (const part of relParts) {
      if (part === ".") continue;
      if (part === "..") {
        parts.pop();
      } else {
        parts.push(part);
      }
    }
    return parts.join("/");
  }

  function parseWranglerBindings(tomlContent: string) {
    const bindings: { type: "kv" | "do" | "r2"; name: string }[] = [];
    const blocks = tomlContent.split(/\[\[/);

    for (const block of blocks) {
      const lines = block.split("\n");
      const headerLine = lines[0].trim();

      if (headerLine.startsWith("kv_namespaces")) {
        let name = "";
        for (const line of lines) {
          const match = line.match(/^\s*binding\s*=\s*["']([^"']+)["']/);
          if (match) {
            name = match[1];
            break;
          }
        }
        if (name) bindings.push({ type: "kv", name });
      } else if (headerLine.startsWith("durable_objects.bindings")) {
        let name = "";
        for (const line of lines) {
          const nameMatch = line.match(/^\s*name\s*=\s*["']([^"']+)["']/);
          if (nameMatch) {
            name = nameMatch[1];
            break;
          }
        }
        if (name) bindings.push({ type: "do", name });
      } else if (headerLine.startsWith("r2_buckets")) {
        let name = "";
        for (const line of lines) {
          const match = line.match(/^\s*binding\s*=\s*["']([^"']+)["']/);
          if (match) {
            name = match[1];
            break;
          }
        }
        if (name) bindings.push({ type: "r2", name });
      }
    }
    return bindings;
  }

  function parseJsonBindings(jsonContent: string) {
    const bindings: { type: "kv" | "do" | "r2"; name: string }[] = [];
    try {
      const cleaned = jsonContent
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/(?:^|[^\\:])\/\/.*$/gm, "");
      const data = JSON.parse(cleaned);

      if (Array.isArray(data.kv_namespaces)) {
        for (const kv of data.kv_namespaces) {
          if (kv && kv.binding) bindings.push({ type: "kv", name: kv.binding });
        }
      }
      if (
        data.durable_objects &&
        Array.isArray(data.durable_objects.bindings)
      ) {
        for (const dobj of data.durable_objects.bindings) {
          if (dobj && dobj.name) bindings.push({ type: "do", name: dobj.name });
        }
      }
      if (Array.isArray(data.r2_buckets)) {
        for (const r2 of data.r2_buckets) {
          if (r2 && r2.binding) bindings.push({ type: "r2", name: r2.binding });
        }
      }
    } catch {}
    return bindings;
  }

  $effect(() => {
    void validationNonce;
    if (!schemaState.showProjectSettingsModal) return;
    const pathToCheck = wranglerPath.trim();
    if (!pathToCheck || !schemaState.filePath) {
      validationStatus = "idle";
      validationError = "";
      bindingCounts = { kv: 0, do: 0, r2: 0 };
      return;
    }

    let active = true;
    validationStatus = "validating";
    validationError = "";

    const absPath = resolvePath(schemaState.filePath, pathToCheck);

    PlatformService.readText(absPath)
      .then((content) => {
        if (!active) return;
        try {
          let bindings: any[] = [];
          if (absPath.endsWith(".json") || absPath.endsWith(".jsonc")) {
            bindings = parseJsonBindings(content);
          } else {
            bindings = parseWranglerBindings(content);
          }

          const counts = { kv: 0, do: 0, r2: 0 };
          for (const b of bindings) {
            if (b.type === "kv") counts.kv++;
            else if (b.type === "do") counts.do++;
            else if (b.type === "r2") counts.r2++;
          }

          bindingCounts = counts;
          validationStatus = "valid";
        } catch (e: any) {
          validationStatus = "invalid";
          validationError = `Failed to parse configuration: ${e.message || String(e)}`;
        }
      })
      .catch((err) => {
        if (!active) return;
        validationStatus = "invalid";
        validationError = `File not found or unreadable.`;
      });

    return () => {
      active = false;
    };
  });

  async function browseWrangler() {
    if (schemaState.isSandboxMode || !schemaState.filePath) {
      toast.warning("Not available in Sandbox Mode", {
        description: "Auto-detecting wrangler.toml and selecting local file paths require a local schema file on disk.",
      });
      return;
    }

    const normalizedSchemaPath = schemaState.filePath.replace(/\\/g, "/");
    const lastSlash = normalizedSchemaPath.lastIndexOf("/");
    const dir =
      lastSlash >= 0
        ? normalizedSchemaPath.substring(0, lastSlash)
        : normalizedSchemaPath;

    try {
      const selected = await PlatformService.selectFile(
        ["toml", "json", "jsonc"],
        dir,
        "Wrangler Configuration",
      );
      if (selected) {
        const relPath = getRelativePath(schemaState.filePath, selected);
        wranglerPath = relPath;
        toast.success("Wrangler file selected", {
          description: `Relative path calculated: ${relPath}`,
        });
      }
    } catch (e: any) {
      toast.error("File selection failed", {
        description: e?.message || String(e),
      });
    }
  }

  async function autoDetectWrangler() {
    if (schemaState.isSandboxMode || !schemaState.filePath) {
      toast.warning("Not available in Sandbox Mode", {
        description: "Auto-detecting wrangler.toml requires a local project directory on disk.",
      });
      return;
    }
    isDetecting = true;

    const normalized = schemaState.filePath.replace(/\\/g, "/");
    const lastSlash = normalized.lastIndexOf("/");
    const dir = lastSlash >= 0 ? normalized.substring(0, lastSlash) : normalized;

    let foundPath: string | null = null;
    let currentDir = dir;
    let prefix = "";

    for (let depth = 0; depth < 12; depth++) {
      for (const name of ["wrangler.toml", "wrangler.jsonc", "wrangler.json"]) {
        const fullPath = currentDir + "/" + name;
        try {
          const content = await PlatformService.readText(fullPath);
          if (content) {
            foundPath = prefix + name;
            break;
          }
        } catch (e) {}
      }
      if (foundPath) break;

      const lastSlash = currentDir.lastIndexOf("/");
      if (lastSlash <= 0) break;
      currentDir = currentDir.substring(0, lastSlash);
      prefix += "../";
    }

    isDetecting = false;

    if (foundPath) {
      wranglerPath = foundPath;
      toast.success("Configuration Detected", {
        description: `Found configuration file at: ${foundPath}`,
      });
    } else {
      toast.error("Detection Failed", {
        description:
          "Could not auto-detect wrangler configuration in parent directories.",
      });
    }
  }

  async function createNewWranglerFile() {
    if (schemaState.isSandboxMode || !schemaState.filePath) return;
    const pathToCheck = wranglerPath.trim() || "wrangler.jsonc";
    const absPath = resolvePath(schemaState.filePath, pathToCheck);
    const content = (absPath.endsWith(".json") || absPath.endsWith(".jsonc"))
      ? `{\n  "$schema": "node_modules/wrangler/config-schema.json",\n  "name": "my-worker",\n  "main": "src/index.ts",\n  "compatibility_date": "2024-01-01"\n}\n`
      : `# Cloudflare Worker Configuration\nname = "my-worker"\nmain = "src/index.ts"\ncompatibility_date = "2024-01-01"\n`;
    try {
      await PlatformService.writeText(absPath, content);
      toast.success("Wrangler Configuration Created", {
        description: `Created file at ${pathToCheck}`,
      });
      wranglerPath = pathToCheck;
      validationNonce++;
    } catch (e: any) {
      toast.error("Failed to create file", {
        description: e?.message || String(e),
      });
    }
  }

  async function handleSave(e: Event) {
    e.preventDefault();
    if (schemaState.isSandboxMode) {
      toast.warning("Not available in Sandbox Mode", {
        description: "Project settings JSDoc persistence is disabled in Playground Sandbox Mode.",
      });
      return;
    }
    if (!schemaState.filePath) return;
    try {
      await schemaState.updateProjectConfig(wranglerPath.trim() || undefined);
      schemaState.showProjectSettingsModal = false;
      toast.success("Settings Saved", {
        description: "Project configuration updated in @strata-layout manifest.",
      });
    } catch (err: any) {
      toast.error("Failed to save settings", {
        description: err?.message || String(err),
      });
    }
  }
</script>

<svelte:window
  onkeydown={(e) => {
    if (e.key === "Escape" && schemaState.showProjectSettingsModal) {
      e.stopPropagation();
      schemaState.showProjectSettingsModal = false;
    }
  }}
/>

{#if schemaState.showProjectSettingsModal}
<!-- svelte-ignore a11y_click_events_have_key_events -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  class="fixed inset-0 z-100 flex items-center justify-center p-4 bg-neutral/60 backdrop-blur-md"
  transition:fade={{ duration: 120 }}
  onclick={(e) => e.target === e.currentTarget && (schemaState.showProjectSettingsModal = false)}
>
  <div
    class="bg-base-100 border border-base-300/80 rounded-box shadow-2xl w-full max-w-md overflow-hidden"
    in:scale={{ duration: 140, start: 0.98, easing: cubicOut }}
    out:scale={{ duration: 100, start: 0.98 }}
    data-testid="project-settings-modal"
  >
    <div
      class="p-6 border-b border-base-300/60 flex items-center justify-between bg-base-200/40"
    >
      <div class="flex items-center gap-3">
        <div class="p-2 bg-primary/10 rounded-field">
          <Settings class="w-5 h-5 text-primary" />
        </div>
        <h2 class="text-base font-bold tracking-tight">
          {schemaState.isSandboxMode ? "Preferences & Editor" : "Project Settings"}
        </h2>
      </div>
      <button
        class="btn btn-ghost btn-sm btn-circle hover:bg-base-200"
        onclick={() => (schemaState.showProjectSettingsModal = false)}
      >
        <X class="w-4 h-4 opacity-60" />
      </button>
    </div>

    <form onsubmit={handleSave} class="p-6 flex flex-col gap-6">
      {#if schemaState.isSandboxMode}
        <div class="p-4 bg-base-200/60 border border-base-300/80 rounded-field flex items-start gap-3 text-xs leading-relaxed">
          <Info class="w-4 h-4 text-info shrink-0 mt-0.5" />
          <div class="flex flex-col gap-1">
            <span class="font-bold text-base-content">Playground Sandbox Active</span>
            <span class="text-base-content/70 text-[11px]">
              This demo runs in-memory with simulated Cloudflare bindings. Open a local schema file on disk to link a local <code>wrangler.toml</code>.
            </span>
          </div>
        </div>
      {/if}
      {#if !schemaState.isSandboxMode}
        <div class="flex flex-col gap-3">
        <div class="flex items-center justify-between">
          <label
            for="wrangler-path-input"
            class="text-[10.5px] font-bold uppercase tracking-wider text-base-content/80 block"
          >
            Wrangler Config Path
          </label>
          {#if wranglerPath.trim()}
            {@const upCount = (wranglerPath.match(/\.\.\//g) || []).length}
            <span
              class="badge badge-sm badge-outline font-mono text-[10px] text-primary font-bold"
            >
              {upCount > 0
                ? `${upCount} parent level${upCount > 1 ? "s" : ""} up`
                : "same directory"}
            </span>
          {/if}
        </div>

        <!-- Full-Width Path Input -->
        <div class="relative flex items-center">
          <FileText
            class="absolute left-3 w-4 h-4 text-base-content/60 font-mono"
          />
          <input
            id="wrangler-path-input"
            type="text"
            bind:value={wranglerPath}
            placeholder="e.g. ../../wrangler.toml or wrangler.jsonc"
            class="input w-full pl-10 pr-4 font-mono text-xs h-11"
          />
        </div>

        <!-- Action Bar: Auto-Detect & Browse -->
        <div class="flex items-center gap-2">
          <button
            type="button"
            class="btn btn-secondary btn-sm grow rounded-field font-bold shadow-xs flex items-center gap-1.5"
            disabled={isDetecting}
            onclick={autoDetectWrangler}
          >
            {#if isDetecting}
              <LoaderCircle class="w-3.5 h-3.5 animate-spin" />
              Detecting Config...
            {:else}
              <Sparkles class="w-3.5 h-3.5" />
              Auto-Detect Wrangler
            {/if}
          </button>
          <button
            type="button"
            class="btn btn-outline border-base-300 hover:bg-base-200 text-base-content rounded-field btn-sm font-semibold flex items-center gap-1.5 shrink-0"
            title="Browse File"
            onclick={browseWrangler}
          >
            <FolderOpen class="w-4 h-4 text-primary" />
            Browse...
          </button>
        </div>

        <!-- Path Hierarchy Depth Preview -->
        {#if wranglerPath.trim() && schemaState.filePath}
          {@const resolved = resolvePath(
            schemaState.filePath,
            wranglerPath.trim(),
          )}
          <div
            class="bg-base-200/70 p-3 rounded-field border border-base-300 flex flex-col gap-1 text-xs"
          >
            <span class="text-[9.5px] uppercase font-bold text-base-content/60"
              >Resolved Path Location</span
            >
            <span
              class="font-mono text-[11px] text-base-content font-semibold break-all"
              title={resolved}
            >
              {resolved}
            </span>
          </div>
        {/if}

        <!-- Real-Time Validation Status -->
        <div
          class="mt-1 rounded-box p-3.5 border transition-all duration-300 bg-base-200/50 border-base-300"
        >
          {#if validationStatus === "idle"}
            <div
              class="flex items-start gap-2.5 text-[11px] leading-relaxed text-base-content/65"
            >
              <Info class="w-4 h-4 text-info shrink-0 mt-0.5" />
              <div>
                <span class="font-semibold block text-base-content/80"
                  >Default Configuration</span
                >
                <span
                  >Leaving this empty tells Strata to auto-discover <code
                    >wrangler.toml</code
                  >, <code>wrangler.jsonc</code>, or <code>wrangler.json</code> in
                  parent folders.</span
                >
              </div>
            </div>
          {:else}
            <div class="flex flex-col gap-2">
              <div class="flex items-start gap-2.5 text-[11px] leading-relaxed">
                {#if validationStatus === "validating"}
                  <LoaderCircle
                    class="w-4 h-4 text-primary shrink-0 animate-spin mt-0.5"
                  />
                  <div>
                    <span class="font-semibold block text-primary"
                      >Validating File...</span
                    >
                    <span class="text-base-content/65"
                      >Reading and parsing Wrangler configuration bindings.</span
                    >
                  </div>
                {:else if validationStatus === "valid"}
                  <CircleCheck class="w-4 h-4 text-success shrink-0 mt-0.5" />
                  <div>
                    <span class="font-semibold block text-success"
                      >Configuration Loaded</span
                    >
                    <span class="text-base-content/65"
                      >Bindings successfully synchronized from Wrangler file.</span
                    >
                  </div>
                {:else if validationStatus === "invalid"}
                  <CircleAlert class="w-4 h-4 text-error shrink-0 mt-0.5" />
                  <div class="flex flex-col gap-1.5">
                    <span class="font-semibold block text-error"
                      >Validation Error</span
                    >
                    <span class="text-error/85">{validationError}</span>
                    {#if !schemaState.isSandboxMode}
                      <button
                        type="button"
                        class="btn btn-xs btn-outline btn-error font-bold rounded-field self-start mt-1"
                        onclick={createNewWranglerFile}
                      >
                        Create File at This Path
                      </button>
                    {/if}
                  </div>
                {/if}
              </div>

              {#if validationStatus === "valid"}
                <div class="h-px bg-base-300/40 my-1"></div>
                <div class="grid grid-cols-3 gap-2 text-center">
                  <div
                    class="bg-base-200/40 rounded-field p-1.5 border border-base-300/30"
                  >
                    <span class="block text-[14px] font-bold text-base-content"
                      >{bindingCounts.kv}</span
                    >
                    <span
                      class="text-[9px] uppercase tracking-wider opacity-50 font-bold"
                      >KV Bindings</span
                    >
                  </div>
                  <div
                    class="bg-base-200/40 rounded-field p-1.5 border border-base-300/30"
                  >
                    <span class="block text-[14px] font-bold text-base-content"
                      >{bindingCounts.do}</span
                    >
                    <span
                      class="text-[9px] uppercase tracking-wider opacity-50 font-bold"
                      >DO Bindings</span
                    >
                  </div>
                  <div
                    class="bg-base-200/40 rounded-field p-1.5 border border-base-300/30"
                  >
                    <span class="block text-[14px] font-bold text-base-content"
                      >{bindingCounts.r2}</span
                    >
                    <span
                      class="text-[9px] uppercase tracking-wider opacity-50 font-bold"
                      >R2 Bindings</span
                    >
                  </div>
                </div>
              {/if}
            </div>
          {/if}
        </div>
      </div>

      <!-- Cloudflare bindings info -->
      <div
        class="p-4 bg-info/5 border border-info/10 rounded-box text-[11px] leading-relaxed flex gap-2"
      >
        <Lightbulb class="w-8 h-8 text-info/85 mt-0.5" />
        <div class="flex flex-col gap-1 text-base-content/85">
          <span class="font-bold text-base-content"
            >Cloudflare Configuration</span
          >
          <span
            >Durable Objects, KV Namespaces, and R2 Buckets require a valid <code
              >wrangler.toml</code
            > path to extract binding names and expose public method signatures inside
            the canvas.</span
          >
        </div>
      </div>
      {/if}

      <!-- Preferred Code Editor -->
      <div class="flex flex-col gap-2 pt-2 border-t border-base-300/60">
        <div class="flex items-center justify-between">
          <label
            for="editor-preference-select"
            class="text-[10.5px] font-bold uppercase tracking-wider text-base-content/80 block"
          >
            Preferred Code Editor
          </label>
          {#if editorSavedFeedback}
            <span
              class="flex items-center gap-1 text-[10px] text-success font-medium"
            >
              <Check class="w-3 h-3" />
              <span>Saved</span>
            </span>
          {/if}
        </div>
        <select
          id="editor-preference-select"
          bind:value={preferredEditor}
          class="select select-sm w-full font-sans text-xs bg-base-100"
        >
          <option value="auto">Auto-Detect (VS Code / Cursor)</option>
          <option value="vscode">Visual Studio Code (vscode://)</option>
          <option value="cursor">Cursor (cursor://)</option>
          <option value="zed">Zed (zed://)</option>
          <option value="system">System Default Application</option>
        </select>
        <span class="text-[10px] text-base-content/60 leading-normal">
          Clicking table files or double-clicking nodes will jump straight to the declaration line in this editor. Saved automatically.
        </span>
      </div>

      <div class="mt-2 flex flex-col gap-3">
        {#if schemaState.isSandboxMode}
          <button
            type="button"
            class="btn btn-neutral rounded-field w-full shadow-sm font-bold"
            onclick={() => (schemaState.showProjectSettingsModal = false)}
          >
            Done
          </button>
          <p class="text-[10px] text-center opacity-50 leading-relaxed px-4">
            Editor preferences are saved immediately. Open a local file on disk to bind a <code>wrangler.toml</code>.
          </p>
        {:else}
          <button
            type="submit"
            class="btn btn-primary rounded-field w-full shadow-sm font-bold"
          >
            Save Wrangler Configuration
          </button>
          <p class="text-[10px] text-center opacity-40 leading-relaxed px-4">
            This will update the <code>@strata-layout</code> manifest in your schema.
          </p>
        {/if}
      </div>
    </form>
  </div>
</div>
{/if}
