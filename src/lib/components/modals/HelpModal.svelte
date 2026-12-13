<!--
  HelpModal.svelte

  Summary: Streamlined Developer Help Center & Searchable Reference for Strata.
  Expects: show bindable prop.
  Output: Accurate shortcut cheatsheet, Cloudflare binding reference, troubleshooting guardrails, auth blueprints, AI prompt, and 0rwx disclosure.
-->
<script lang="ts">
  import {
    X,
    Sparkles,
    Database,
    Cpu,
    BookOpen,
    Check,
    Search,
    CircleQuestionMark,
    Info,
    TriangleAlert,
    Braces,
    Copy,
    Layers,
    ShieldCheck,
    Shield,
    Users,
    Building2,
    ExternalLink,
    FileCode,
    Heart,
    Keyboard,
  } from "lucide-svelte";
  import { toast } from "svelte-sonner";
  import { fade } from "svelte/transition";
  import { schemaState } from "#lib/state";
  import { PlatformService } from "#lib/services/platform";
  import { APP_VERSION } from "#lib/version";

  let { show = $bindable(false) } = $props();

  type HelpTabId =
    | "quick-start"
    | "schema-bindings"
    | "troubleshooting"
    | "identity-auth"
    | "ai"
    | "about";

  const VALID_TABS = new Set<HelpTabId>([
    "quick-start",
    "schema-bindings",
    "troubleshooting",
    "identity-auth",
    "ai",
    "about",
  ]);

  let activeTab = $state<HelpTabId>("quick-start");
  let searchQuery = $state("");
  let copied = $state(false);
  let builderCopied = $state(false);
  let authCopied = $state(false);

  function normalizeTab(tab: string | undefined): HelpTabId {
    if (!tab || tab === "all") return "quick-start";
    if (VALID_TABS.has(tab as HelpTabId)) return tab as HelpTabId;
    return "quick-start";
  }

  $effect(() => {
    if (show) {
      activeTab = normalizeTab(schemaState.activeHelpTab);
      searchQuery = "";
    }
  });

  function selectTab(tabId: HelpTabId) {
    activeTab = tabId;
    schemaState.activeHelpTab = tabId;
    searchQuery = "";
  }

  // Auth Blueprint State
  type AuthProviderKey = "better-auth" | "clerk" | "workos";
  let activeAuthProvider = $state<AuthProviderKey>("better-auth");
  let authArchetype = $state<"barrel" | "single">("barrel");

  const authBlueprints = {
    "better-auth": {
      name: "Better Auth D1 Cluster",
      badge: "4 Tables + Relations",
      badgeClass: "badge-secondary",
      description:
        "Complete Cloudflare D1 authentication schema (user, session, account, verification) with relational foreign keys, timestamps, and Drizzle relations.",
      recommendedFile: "src/schema/auth.ts",
      barrelExport: 'export * from "./auth";',
      docsUrl: "https://www.better-auth.com/docs/installation",
      snippet: `import { sqliteTable, text, integer } from "drizzle-orm/sqlite-core";
import { relations } from "drizzle-orm";

export const user = sqliteTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: integer("email_verified", { mode: "boolean" }).notNull(),
  image: text("image"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull()
});

export const session = sqliteTable("session", {
  id: text("id").primaryKey(),
  expiresAt: integer("expires_at", { mode: "timestamp" }).notNull(),
  token: text("token").notNull().unique(),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" })
});

export const account = sqliteTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: integer("access_token_expires_at", { mode: "timestamp" }),
  refreshTokenExpiresAt: integer("refresh_token_expires_at", { mode: "timestamp" }),
  scope: text("scope"),
  password: text("password"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull()
});

export const verification = sqliteTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: integer("expires_at", { mode: "timestamp" }).notNull(),
  createdAt: integer("created_at", { mode: "timestamp" }),
  updatedAt: integer("updated_at", { mode: "timestamp" })
});

export const userRelations = relations(user, ({ many }) => ({
  sessions: many(session),
  accounts: many(account)
}));

export const sessionRelations = relations(session, ({ one }) => ({
  user: one(user, {
    fields: [session.userId],
    references: [user.id]
  })
}));

export const accountRelations = relations(account, ({ one }) => ({
  user: one(user, {
    fields: [account.userId],
    references: [user.id]
  })
}));`,
    },
    clerk: {
      name: "Clerk Webhook Mirror",
      badge: "1 D1 Mirror Table",
      badgeClass: "badge-soft badge-accent",
      description:
        "Local Cloudflare D1 user table for fast joins and user profile queries synchronized via Clerk Webhooks (user.created, user.updated).",
      recommendedFile: "src/schema/clerk.ts",
      barrelExport: 'export * from "./clerk";',
      docsUrl: "https://clerk.com/docs/integrations/webhooks/sync-data",
      snippet: `import { sqliteTable, text, integer } from "drizzle-orm/sqlite-core";

/**
 * Recommended Clerk Webhook User Mirror
 * Sync user profile, images, and email from Clerk Webhook events into Cloudflare D1.
 */
export const clerkUsers = sqliteTable("clerkUsers", {
  id: text("id").primaryKey(), // Clerk User ID (user_2...)
  clerkUserId: text("clerk_user_id").notNull().unique(),
  email: text("email").notNull(),
  firstName: text("first_name"),
  lastName: text("last_name"),
  imageUrl: text("image_url"),
  createdAt: integer("created_at", { mode: "timestamp" }),
  updatedAt: integer("updated_at", { mode: "timestamp" })
});`,
    },
    workos: {
      name: "WorkOS Directory Sync & SSO",
      badge: "2 D1 Mirror Tables",
      badgeClass: "badge-soft badge-success",
      description:
        "Local Cloudflare D1 tables for enterprise organizations and Directory Sync (SCIM) users synchronized via WorkOS Webhooks.",
      recommendedFile: "src/schema/workos.ts",
      barrelExport: 'export * from "./workos";',
      docsUrl: "https://workos.com/docs/events",
      snippet: `import { sqliteTable, text, integer } from "drizzle-orm/sqlite-core";

/**
 * WorkOS Organization Mirror Table
 * Synchronized via WorkOS Webhook Events (org.created, org.updated).
 */
export const organizations = sqliteTable("organizations", {
  id: text("id").primaryKey(), // WorkOS Org ID (org_...)
  name: text("name").notNull(),
  workosOrgId: text("workos_org_id").notNull().unique(),
  createdAt: integer("created_at", { mode: "timestamp" }),
  updatedAt: integer("updated_at", { mode: "timestamp" })
});

/**
 * WorkOS Enterprise Users Mirror Table
 * Synchronized via Directory Sync (SCIM) webhooks.
 */
export const workosUsers = sqliteTable("workosUsers", {
  id: text("id").primaryKey(),
  workosUserId: text("workos_user_id").notNull().unique(),
  workosOrgId: text("workos_org_id").references(() => organizations.workosOrgId),
  email: text("email").notNull(),
  firstName: text("first_name"),
  lastName: text("last_name"),
  createdAt: integer("created_at", { mode: "timestamp" }),
  updatedAt: integer("updated_at", { mode: "timestamp" })
});`,
    },
  };

  const currentBp = $derived(authBlueprints[activeAuthProvider]);

  async function copyAuthBlueprint(providerKey: AuthProviderKey) {
    const blueprint = authBlueprints[providerKey];
    const ok = await PlatformService.writeClipboard(blueprint.snippet);
    if (ok) {
      authCopied = true;
      toast.success(`Copied ${blueprint.name} Schema`, {
        description: `Paste into ${authArchetype === "barrel" ? blueprint.recommendedFile : "schema.ts"}.`,
      });
      setTimeout(() => {
        authCopied = false;
      }, 2000);
    } else {
      toast.error("Failed to copy blueprint to clipboard");
    }
  }

  // Barrel Manifest Scaffolder State
  let barrelEntities = $state("users, posts, comments, profiles");
  let barrelWorkerBindings = $state(
    "ASSETS_BUCKET:r2 -> posts, SESSIONS_KV:kv -> users",
  );
  let includeReExports = $state(true);
  let includeClerkBoundary = $state(true);
  let includeWorkosBoundary = $state(false);

  const barrelError = $derived.by(() => {
    if (!barrelEntities.trim()) return "Enter at least one entity or table name.";
    for (const item of barrelEntities.split(",")) {
      const name = item.trim();
      if (name && !/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(name)) {
        return `"${name}" is not a valid alphanumeric identifier.`;
      }
    }
    return "";
  });

  function loadBarrelPreset(type: "blog" | "ecommerce" | "saas") {
    if (type === "blog") {
      barrelEntities = "users, posts, comments, categories, tags";
      barrelWorkerBindings = "ASSETS_BUCKET:r2 -> posts, SESSIONS_KV:kv -> users";
      includeReExports = true;
      includeClerkBoundary = true;
      includeWorkosBoundary = false;
    } else if (type === "ecommerce") {
      barrelEntities = "customers, orders, orderItems, products, inventory";
      barrelWorkerBindings =
        "INVENTORY_KV:kv -> products, INVOICES_BUCKET:r2 -> orders";
      includeReExports = true;
      includeClerkBoundary = false;
      includeWorkosBoundary = true;
    } else if (type === "saas") {
      barrelEntities =
        "organizations, members, workspaces, projects, auditLogs";
      barrelWorkerBindings =
        "TENANT_CACHE_KV:kv -> organizations, WORKSPACE_DO:do -> workspaces, ASSETS_BUCKET:r2 -> projects";
      includeReExports = true;
      includeClerkBoundary = true;
      includeWorkosBoundary = true;
    }
  }

  const generatedBarrelLayout = $derived.by(() => {
    const names = barrelEntities
      .split(",")
      .map((n) => n.trim())
      .filter((n) => /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(n));

    const layout: Record<string, any> = {};
    const cols = 3;
    const gapX = 440;
    const gapY = 360;
    const startX = 100;
    const startY = 150;

    if (includeClerkBoundary) {
      layout["__clerk_identity__"] = { x: -320, y: startY };
    }
    if (includeWorkosBoundary) {
      layout["__workos_identity__"] = { x: -320, y: startY + 240 };
    }

    names.forEach((name, idx) => {
      layout[name] = {
        x: startX + (idx % cols) * gapX,
        y: startY + Math.floor(idx / cols) * gapY,
      };
    });

    if (barrelWorkerBindings.trim()) {
      const bindingItems = barrelWorkerBindings
        .split(",")
        .map((b) => b.trim())
        .filter(Boolean);
      const bindingRow = Math.ceil(names.length / cols);
      bindingItems.forEach((item, bIdx) => {
        const [left, targetRel] = item.split("->").map((s) => s.trim());
        const [bName, bType] = (left || "").split(":").map((s) => s.trim());
        if (bName && /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(bName)) {
          const entry: Record<string, any> = {
            x: startX + (bIdx % cols) * gapX,
            y: startY + (bindingRow + Math.floor(bIdx / cols)) * gapY,
          };
          if (bType && ["kv", "r2", "do"].includes(bType.toLowerCase())) {
            entry.target = bType.toLowerCase();
          }
          if (targetRel && /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(targetRel)) {
            entry.relations = [{ to: targetRel }];
          }
          layout[bName] = entry;
        }
      });
    }

    const manifestComment = `/**\n * @strata-layout ${JSON.stringify(layout, null, 2).split("\n").join("\n * ")}\n */`;

    if (includeReExports && names.length > 0) {
      const reExports = names.map((n) => `export * from "./${n}";`).join("\n");
      return `${manifestComment}\n\n${reExports}\n`;
    }

    return manifestComment;
  });

  async function copyBarrelScaffold() {
    const ok = await PlatformService.writeClipboard(generatedBarrelLayout);
    if (ok) {
      builderCopied = true;
      setTimeout(() => (builderCopied = false), 2000);
    }
  }

  const categories: { id: HelpTabId; label: string; icon: any }[] = [
    { id: "quick-start", label: "Quick Start & Shortcuts", icon: BookOpen },
    {
      id: "schema-bindings",
      label: "Schema & Cloudflare Bindings",
      icon: Database,
    },
    {
      id: "troubleshooting",
      label: "Troubleshooting & Guardrails",
      icon: TriangleAlert,
    },
    { id: "identity-auth", label: "Auth & Identity Blueprints", icon: ShieldCheck },
    { id: "ai", label: "AI Co-Design Prompt", icon: Sparkles },
    { id: "about", label: "About & AI Disclosure", icon: Info },
  ];

  const shortcutItems = [
    { keys: ["Ctrl/Cmd", "F"], altKey: "/", desc: "Search tables & columns" },
    { keys: ["Ctrl/Cmd", "S"], desc: "Save layout to schema" },
    { keys: ["0"], altKey: "2× Click", desc: "Fit diagram to viewport" },
    { keys: ["F"], altKey: "Esc", desc: "Toggle / release Focus Lock" },
    { keys: ["Enter"], desc: "Open Inspector for selection" },
    { keys: ["E"], desc: "Open selected entity in IDE" },
    { keys: ["?"], desc: "Open Developer Help Center" },
    {
      keys: ["Drag Handle"],
      desc: "Open Connection Modeler (click edge to delete)",
    },
  ];

  interface DocTopic {
    id: string;
    category: "quick-start" | "schema-bindings" | "troubleshooting";
    title: string;
    tags: string[];
    summary: string;
    content: string;
  }

  const docTopics: DocTopic[] = [
    {
      id: "layout-export-controls",
      category: "quick-start",
      title: "Auto-Layout Modes, Compact View & Diagram Export",
      tags: [
        "layout",
        "widescreen",
        "stress",
        "layered",
        "compact",
        "export",
        "png",
        "svg",
        "filter",
        "bottombar",
      ],
      summary:
        "Switch graph topologies, collapse columns on large schemas, filter by Cloudflare resource type, and export fast Retina PNGs or SVGs.",
      content: `<ul class="list-disc pl-4 space-y-1.5 text-xs">
                  <li><strong>Auto-Layout Switcher:</strong> Click the Workflow button to apply the active topology, or open its dropdown to switch between <code>Widescreen Grid</code> (16:9 default with hub splitting), <code>Hub &amp; Spoke</code>, and <code>Left-to-Right Flow</code>.</li>
                  <li><strong>Compact View (Eye Icon):</strong> Hides non-PK/FK columns so large multi-table diagrams stay scannable.</li>
                  <li><strong>Bottom Bar Filters &amp; Telemetry:</strong> Click the <code>D1</code>, <code>DO</code>, <code>KV</code>, or <code>R2</code> badges in the bottom bar to filter nodes, or hover status indicators for sync details.</li>
                  <li><strong>Export (Camera Menu):</strong> Export as adaptive <code>PNG (Fast 2×)</code> (capped at 8192px) or <code>SVG (Vector)</code>.</li>
                </ul>`,
    },
    {
      id: "entrypoint-ide-pairing",
      category: "quick-start",
      title: "What File to Open & External IDE Pairing",
      tags: [
        "entrypoint",
        "open",
        "barrel",
        "index",
        "monolith",
        "drizzle.config",
        "vscode",
        "cursor",
        "editor",
        "project settings",
      ],
      summary:
        "Open your root schema entrypoint (or drizzle.config.ts) and run Strata side-by-side with VS Code or Cursor.",
      content: `<ul class="list-disc pl-4 space-y-1.5 text-xs">
                  <li><strong>Open the Root Entrypoint:</strong> Open <code>schema/index.ts</code> (Modular Barrel) or <code>schema.ts</code> (Single-File Monolith). Selecting <code>drizzle.config.ts</code> automatically resolves and opens the schema entrypoint in read-only mode.</li>
                  <li><strong>Never Open Individual Domain Modules:</strong> Files like <code>schema/users.ts</code> or package client files like <code>packages/db/src/index.ts</code> should not be opened directly; opening a domain file treats it as a standalone monolith and writes <code>@strata</code> comments into it.</li>
                  <li><strong>IDE Sync &amp; Jump-to-Line:</strong> Saving in your editor refreshes the canvas via the native file watcher. Press <code>E</code>, click diagnostic warnings, or use the header pill to jump to source in VS Code or Cursor (configure preferred IDE and custom Wrangler path in <strong>Project Settings</strong>).</li>
                </ul>`,
    },
    {
      id: "schema-layout-reference",
      category: "schema-bindings",
      title: "Schema Archetypes & @strata-layout Reference",
      tags: [
        "strata-layout",
        "strata",
        "barrel",
        "monolith",
        "jsdoc",
        "manifest",
        "lock-in",
        "git",
      ],
      summary:
        "Zero sidecar JSON files: node positions and synthetic Cloudflare links live exclusively in TypeScript JSDoc comments.",
      content: `<ul class="list-disc pl-4 space-y-1.5 text-xs">
                  <li><strong>Modular Barrel (Recommended):</strong> All canvas positions live in a single consolidated <code>@strata-layout</code> comment inside <code>schema/index.ts</code>. Dragging nodes touches zero domain modules (<code>users.ts</code>, <code>posts.ts</code>).</li>
                  <li><strong>Single-File Monolith:</strong> Positions sit inline above each table declaration: <code>/** @strata { "target": "d1", "x": 100, "y": 200 } */</code>.</li>
                  <li><strong>Manifest Keys:</strong> D1 tables must use their exact TypeScript export identifier (e.g. <code>userProfile</code>, not snake_case <code>user_profile</code>); KV, DO, and R2 keys must match their <code>wrangler.jsonc</code> binding names.</li>
                  <li><strong>No Dummy Constants:</strong> Never declare fake placeholders like <code>export const MY_KV = {}</code> in Drizzle files.</li>
                </ul>`,
    },
    {
      id: "cloudflare-bindings-telemetry",
      category: "schema-bindings",
      title: "Cloudflare Edge Bindings & Read-Only Discovery",
      tags: [
        "wrangler",
        "toml",
        "jsonc",
        "durable",
        "objects",
        "kv",
        "r2",
        "rpc",
        "recipe",
        "telemetry",
      ],
      summary:
        "Strata discovers Wrangler bindings in read-only mode and inspects D1, DO, KV, and R2 metadata without mutating deployment configs.",
      content: `<ul class="list-disc pl-4 space-y-1.5 text-xs">
                  <li><strong>Read-Only Wrangler Sync:</strong> Scans up to 12 parent directories for <code>wrangler.jsonc</code>, <code>wrangler.json</code>, or <code>wrangler.toml</code> (or use a custom path in Project Settings). Mismatches offer a 1-click <em>Copy Wrangler Binding Recipe</em> button.</li>
                  <li><strong>Durable Objects (DO):</strong> Public RPC methods are auto-discovered from classes exported via Wrangler's <code>main</code> entrypoint (e.g. <code>src/index.ts</code>) or mapped via <code>@strata</code> <code>path</code> and <code>class</code> metadata. The DO Inspector is a read-only telemetry view.</li>
                  <li><strong>KV Namespaces &amp; R2 Buckets:</strong> KV displays key schemas, expected types, and optional TTL/metadata badges; R2 displays <code>public</code>/<code>cors</code> flags, <code>customDomain</code>, and folder MIME-type prefixes defined in JSDoc.</li>
                </ul>`,
    },
    {
      id: "erd-relationships-links",
      category: "schema-bindings",
      title: "ERD Relationships & Service Topology Links",
      tags: [
        "relations",
        "foreign-key",
        "fk",
        "synthetic",
        "edges",
        "cross-module",
        "connection-modeler",
      ],
      summary:
        "Connect tables visually with the Connection Modeler or model non-SQL links to KV, DO, R2, and Cloud Identity nodes.",
      content: `<ul class="list-disc pl-4 space-y-1.5 text-xs">
                  <li><strong>Solid Line (Physical FK):</strong> Backed by Drizzle <code>.references(() =&gt; parent.id)</code> constraints. Dragging between two D1 tables opens the Connection Modeler (which also injects cross-module TypeScript imports automatically).</li>
                  <li><strong>Dashed Line (Logical Relations):</strong> Virtual Drizzle <code>relations()</code> query builders without SQL foreign keys.</li>
                  <li><strong>Curved Animated Line (Service &amp; IdP Links):</strong> Connects D1 tables to KV/DO/R2 via JSDoc <code>"relations": [{ "to": "BINDING_NAME" }]</code> or links <code>clerkUserId</code> / <code>workosOrgId</code> columns to Cloud IdP nodes. Click an edge on the canvas to remove a relationship.</li>
                </ul>`,
    },
    {
      id: "gotcha-jsdoc-strict-json",
      category: "troubleshooting",
      title: "Strict JSON Formatting in @strata & @strata-layout",
      tags: ["json", "jsdoc", "parse", "quotes", "trailing", "comma", "syntax"],
      summary:
        "Comment metadata is parsed with JSON.parse. Single quotes, trailing commas, and inline JS comments will reject the block.",
      content: `<ul class="list-disc pl-4 space-y-1.5 text-xs">
                  <li>Use double quotes for all property keys and string values (<code>"users": { "x": 100, "y": 150 }</code>).</li>
                  <li>Remove trailing commas after the final key in any object or array.</li>
                  <li>Do not place <code>//</code> or nested comments inside <code>@strata-layout</code> JSON blocks.</li>
                </ul>`,
    },
    {
      id: "relation-warnings-wrangler",
      category: "troubleshooting",
      title: "Missing Synthetic Targets & Monorepo Wrangler Paths",
      tags: ["warning", "target", "missing", "monorepo", "wrangler", "path", "tsmorph"],
      summary:
        "Fix unresolved service links or undetected bindings in multi-package monorepos.",
      content: `<ul class="list-disc pl-4 space-y-1.5 text-xs">
                  <li><strong>Target Mismatch Warnings:</strong> Verify every <code>"relations": [{ "to": "NAME" }]</code> entry in <code>@strata-layout</code> (or inline <code>@strata</code>) matches an exact TypeScript export identifier or <code>wrangler.jsonc</code> binding name.</li>
                  <li><strong>Custom Wrangler Location:</strong> If your Wrangler file sits outside standard parent folders (e.g. sibling <code>apps/api/wrangler.jsonc</code>), set the relative path in <strong>Project Settings</strong>.</li>
                  <li><strong>Syntax Errors:</strong> Fix unclosed braces or invalid TypeScript imports flagged in toast/status messages so AST parsing resumes.</li>
                </ul>`,
    },
    {
      id: "gotcha-sqlite-dates",
      category: "troubleshooting",
      title: "SQLite / D1 Data Types & Modern Index Syntax",
      tags: ["sqlite", "d1", "date", "timestamp", "boolean", "index", "brownfield"],
      summary:
        "Cloudflare D1 maps dates and booleans onto SQLite integer modes and expects array-syntax table indexes.",
      content: `<ul class="list-disc pl-4 space-y-1.5 text-xs">
                  <li><strong>Dates:</strong> Use <code>integer("created_at", { mode: "timestamp" })</code> or <code>timestamp_ms</code> for new tables (preserve existing column types in brownfield schemas).</li>
                  <li><strong>Booleans:</strong> Map booleans using <code>integer("is_active", { mode: "boolean" })</code>.</li>
                  <li><strong>Indexes:</strong> Use Drizzle's modern array syntax <code>(table) =&gt; [index("idx_name").on(table.col)]</code> rather than deprecated object returns.</li>
                </ul>`,
    },
    {
      id: "gotcha-git-undo",
      category: "troubleshooting",
      title: "Git-Backed Undo & Rapid IDE Auto-Save",
      tags: ["git", "undo", "revert", "checkout", "autosave", "conflict", "watcher"],
      summary:
        "Strata delegates change history to Git and automatically debounces internal canvas saves.",
      content: `<ul class="list-disc pl-4 space-y-1.5 text-xs">
                  <li><strong>Revert Changes via Git:</strong> Strata intentionally has no internal undo stack. Run <code class="bg-neutral text-neutral-content px-1.5 py-0.5 rounded text-[10px]">git checkout -- src/schema/index.ts</code> (or your schema path) to restore previous layouts or definitions.</li>
                  <li><strong>IDE Auto-Save Pauses:</strong> Rapid typing with instant editor auto-save can momentarily write incomplete TypeScript syntax; pause briefly to let the watcher re-parse clean AST output.</li>
                </ul>`,
    },
  ];

  interface InteractiveJumpItem {
    id: string;
    tabId: HelpTabId;
    title: string;
    summary: string;
    tags: string[];
  }

  const interactiveShortcuts: InteractiveJumpItem[] = [
    {
      id: "jump-shortcuts",
      tabId: "quick-start",
      title: "Keyboard Shortcuts & Canvas Controls",
      summary:
        "Search palette (Ctrl+F / /), Focus Lock (F), Inspect (Enter), Open in IDE (E), Connection Modeler, and Help (?).",
      tags: [
        "shortcut",
        "shortcuts",
        "keyboard",
        "hotkey",
        "focus",
        "search",
        "palette",
        "connection",
        "modeler",
      ],
    },
    {
      id: "jump-scaffolder",
      tabId: "schema-bindings",
      title: "Barrel Manifest Scaffolder (schema/index.ts)",
      summary:
        "Generate starter @strata-layout manifests with Cloudflare KV/DO/R2 links and domain re-exports.",
      tags: [
        "scaffolder",
        "builder",
        "jsdoc",
        "manifest",
        "preset",
        "blog",
        "saas",
        "ecommerce",
        "strata-layout",
      ],
    },
    {
      id: "jump-auth",
      tabId: "identity-auth",
      title: "Auth & Identity Blueprints (Better Auth, Clerk, WorkOS)",
      summary:
        "Copy-paste Drizzle D1 schemas for Better Auth 4-table clusters, Clerk user mirrors, and WorkOS enterprise SSO/SCIM.",
      tags: [
        "auth",
        "identity",
        "better-auth",
        "better auth",
        "clerk",
        "workos",
        "sso",
        "scim",
        "webhook",
        "mirror",
        "blueprint",
      ],
    },
    {
      id: "jump-ai",
      tabId: "ai",
      title: "AI Co-Design Architect Prompt",
      summary:
        "Production prompt teaching LLMs Strata's @strata-layout rules, key naming, spacing heuristics, and D1 SQLite conventions.",
      tags: [
        "ai",
        "prompt",
        "co-design",
        "llm",
        "claude",
        "gpt",
        "gemini",
        "copilot",
        "architect",
      ],
    },
    {
      id: "jump-about",
      tabId: "about",
      title: "About Strata Studio & 0rwx AI Disclosure",
      summary:
        "Version info, FR Studios attribution, and 0rwx AI:W (Assisted / Human Reviewed) transparency disclosure.",
      tags: [
        "about",
        "0rwx",
        "ai:w",
        "disclosure",
        "fr studios",
        "version",
        "transparency",
        "license",
      ],
    },
  ];

  const aiPrompt = `You are an expert software architect specialized in Drizzle ORM and Cloudflare Workers (D1 SQLite, KV Namespaces, Durable Objects, R2 Buckets, and Cloud Identity).
We are designing schemas for Strata, a visual architecture canvas and ERD studio for Drizzle + Cloudflare.

When generating or modifying schema code, you MUST follow these architectural rules:

1. ARCHITECTURE ARCHETYPE & KEY NAMING:
   - Modular Barrel (schema/index.ts) [Recommended for Teams]:
     - Partition domain tables into individual modules (e.g., users.ts, posts.ts, relations.ts).
     - Domain files MUST remain 100% pure Drizzle code with ZERO visual position metadata.
     - The barrel root (schema/index.ts) re-exports domain modules and utilities:
       export * from "./users";
       export * from "./posts";
       export * from "./relations";
     - ALL canvas visual coordinates and non-SQL bindings live EXCLUSIVELY in the consolidated root manifest comment in index.ts:
       /**
        * @strata-layout {
        *   "users": { "x": 100, "y": 150 },
        *   "posts": { "x": 560, "y": 150 },
        *   "__clerk_identity__": { "x": -300, "y": 150 },
        *   "SESSIONS_KV": { "x": 100, "y": 620, "target": "kv", "relations": [{ "to": "users" }] },
        *   "UserDO": { "x": 560, "y": 620, "target": "do", "path": "../do/UserDO.ts", "class": "UserDO", "methods": ["getProfile", "updateSession"] },
        *   "ASSETS_BUCKET": { "x": 1020, "y": 150, "target": "r2", "public": true, "cors": true, "folders": { "avatars": "image/*" } }
        * }
        */
     - CRITICAL KEY NAMING: Manifest keys for SQL tables MUST match the exact TypeScript export identifier (e.g. "users", "userAdditionalInfo"), NEVER the raw SQL snake_case table name ("user_additional_info"). Keys for KV, R2, and DO must match their wrangler.jsonc binding name.
     - NO DUMMY CONSTANTS: Never declare empty placeholder constants in Drizzle files (e.g., export const MY_KV = {};). Non-SQL resources live in wrangler.jsonc; only their layout and synthetic relations are declared in @strata-layout.

   - Single-File Monolith (schema.ts):
     - Place entity metadata directly above declarations:
       /** @strata { "target": "d1", "x": 100, "y": 200 } */
       export const users = sqliteTable("users", { ... });

2. MANIFEST JSON FORMAT & SUPPORTED RESOURCE PROPERTIES:
   - Manifest comments MUST contain strict valid JSON (double quotes for keys/strings, no trailing commas, no JS comments).
   - Supported properties per resource type:
     - D1 SQL tables: "x", "y", "relations" (synthetic links)
     - KV Namespaces ("target": "kv"): "x", "y", "relations", "schema" ({ "keyName": "type" })
     - Durable Objects ("target": "do"): "x", "y", "path" (relative class file), "class", "methods" (string[] of public RPC methods), "relations"
     - R2 Buckets ("target": "r2"): "x", "y", "public" (boolean), "cors" (boolean), "folders" ({ "folderName": "mime/type" }), "relations"
     - External Identity Boundaries: "__clerk_identity__", "__workos_identity__" with "x", "y"

3. CANVAS LAYOUT SPACING HEURISTICS:
   - Space nodes with >=420px horizontal gap and >=350-450px vertical gap (scaling with column count) to prevent node card overlap on first render.
   - Group related auth tables together and place external storage targets (KV/DO/R2) adjacent to the primary D1 tables they link to.

4. BROWNFIELD SAFETY & SQL DIALECT (Cloudflare D1 / SQLite):
   - Brownfield Safety: When modifying an existing schema, preserve existing SQL column names and types unless explicitly requested to migrate them.
   - SQLite dates: For new tables, use integer("created_at", { mode: "timestamp" }) or integer("created_at", { mode: "timestamp_ms" }).
   - SQLite booleans: Map to integer("is_active", { mode: "boolean" }).
   - Index syntax: Use modern Drizzle array syntax: (table) => [index("idx_name").on(table.column)], NOT deprecated object returns.

5. DRIZZLE RELATIONS & CIRCULAR IMPORTS:
   - Cross-Module Foreign Keys: Explicitly import parent tables: import { users } from "./users"; and attach .references(() => users.id, { onDelete: 'cascade' }).
   - To avoid circular imports between domain files, place bidirectional relations() in a dedicated relations.ts module re-exported by index.ts.

6. AUTH & IDENTITY BOUNDARIES:
   - Better Auth clusters (user, session, account, verification) are recognized automatically.
   - Cloud IdPs (Clerk / WorkOS): When tables reference clerkUserId: text("clerk_user_id") or workosOrgId: text("workos_org_id"), Strata renders visual Identity Boundary Nodes with animated connection lines.

TASK / DIRECTIVE:
[State your exact schema request here]

Generate only valid, production-ready TypeScript code without conversational preamble.`;

  async function copyPrompt() {
    const ok = await PlatformService.writeClipboard(aiPrompt);
    if (ok) {
      copied = true;
      setTimeout(() => (copied = false), 2000);
    }
  }

  const trimmedQuery = $derived(searchQuery.trim().toLowerCase());

  const filteredTopics = $derived(
    docTopics.filter((t) => {
      if (!trimmedQuery) {
        return t.category === activeTab;
      }
      return (
        t.title.toLowerCase().includes(trimmedQuery) ||
        t.summary.toLowerCase().includes(trimmedQuery) ||
        t.tags.some((tag) => tag.toLowerCase().includes(trimmedQuery))
      );
    }),
  );

  const filteredInteractive = $derived(
    trimmedQuery
      ? interactiveShortcuts.filter(
          (item) =>
            item.title.toLowerCase().includes(trimmedQuery) ||
            item.summary.toLowerCase().includes(trimmedQuery) ||
            item.tags.some((tag) => tag.toLowerCase().includes(trimmedQuery)),
        )
      : [],
  );

  function resetSearch() {
    searchQuery = "";
  }
</script>

<svelte:window
  onkeydown={(e) => {
    if (e.key === "Escape" && show) {
      e.stopPropagation();
      show = false;
    }
  }}
/>

{#if show}
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class="fixed inset-0 z-50 flex items-center justify-center bg-neutral/60 backdrop-blur-md p-6"
    transition:fade={{ duration: 150 }}
    onclick={(e) => e.target === e.currentTarget && (show = false)}
  >
    <div
      class="bg-base-100 rounded-box w-full max-w-4xl h-[85vh] flex flex-col shadow-2xl border border-base-300 overflow-hidden"
      role="dialog"
      aria-modal="true"
      data-testid="help-modal"
    >
      <!-- Header -->
      <div
        class="px-8 py-5 bg-base-200/90 border-b border-base-300 flex items-center justify-between gap-4"
      >
        <div class="flex items-center gap-3">
          <div class="p-2.5 bg-primary/10 rounded-field text-primary">
            <CircleQuestionMark class="w-5 h-5" />
          </div>
          <div>
            <h2
              class="font-black text-base text-base-content tracking-wide uppercase"
            >
              Developer Help Center
            </h2>
            <p class="text-[10px] opacity-50 font-medium mt-0.5 leading-none">
              Shortcuts, Cloudflare binding guides, auth blueprints, and AI co-design tools.
            </p>
          </div>
        </div>

        <button
          type="button"
          class="btn btn-ghost btn-xs btn-circle text-base-content/60 hover:text-base-content"
          onclick={() => (show = false)}
          aria-label="Close Help Center"
        >
          <X class="w-4 h-4" />
        </button>
      </div>

      <!-- Search Bar -->
      <div
        class="px-8 py-3 bg-base-200/40 border-b border-base-300/60 flex items-center gap-4"
      >
        <label
          class="input input-sm w-full rounded-xl bg-base-100 border-base-300/65 focus-within:input-primary transition-all"
        >
          <Search class="w-4 h-4 text-base-content/35 shrink-0" />
          <input
            type="text"
            placeholder="Search shortcuts, @strata-layout, wrangler, Clerk, 0rwx..."
            class="grow text-xs"
            bind:value={searchQuery}
          />
          {#if searchQuery}
            <button
              type="button"
              class="btn btn-ghost btn-xs text-[10px] uppercase font-bold text-primary"
              onclick={resetSearch}
            >
              clear
            </button>
          {/if}
        </label>
      </div>

      <!-- Main Layout -->
      <div class="flex grow overflow-hidden">
        <!-- Sidebar Navigation -->
        <div
          class="w-1/3 bg-base-200/50 border-r border-base-300/80 p-4 overflow-y-auto"
        >
          <span
            class="text-[9px] font-black uppercase tracking-widest opacity-40 px-3 block mb-2"
          >
            Sections
          </span>
          <ul class="menu menu-sm w-full p-0 gap-1">
            {#each categories as cat}
              <li>
                <button
                  type="button"
                  class="px-3 py-2.5 rounded-xl font-semibold group {activeTab ===
                    cat.id && !trimmedQuery
                    ? 'menu-active bg-primary text-primary-content shadow-lg shadow-primary/10'
                    : 'text-base-content/75'}"
                  onclick={() => selectTab(cat.id)}
                >
                  <cat.icon
                    class="w-4 h-4 opacity-75 group-hover:scale-105 transition-transform shrink-0"
                  />
                  <span class="truncate">{cat.label}</span>
                </button>
              </li>
            {/each}
          </ul>
        </div>

        <!-- Content Area -->
        <div class="w-2/3 p-8 overflow-y-auto flex flex-col gap-5 bg-base-100">
          {#if trimmedQuery}
            <!-- Unified Search Results -->
            <div
              class="flex items-center justify-between text-xs text-base-content/60 border-b border-base-200 pb-2"
            >
              <span>
                Found <strong>{filteredInteractive.length + filteredTopics.length}</strong>
                matching results for "{searchQuery}"
              </span>
              <button
                type="button"
                class="text-primary font-bold hover:underline"
                onclick={resetSearch}
              >
                Reset
              </button>
            </div>

            {#each filteredInteractive as item (item.id)}
              <div
                class="bg-primary/5 border border-primary/20 rounded-2xl p-4 flex items-center justify-between gap-4"
              >
                <div class="min-w-0">
                  <h4 class="font-bold text-xs text-base-content flex items-center gap-1.5">
                    <Sparkles class="w-3.5 h-3.5 text-primary shrink-0" />
                    <span>{item.title}</span>
                  </h4>
                  <p class="text-[11px] text-base-content/70 mt-1">
                    {item.summary}
                  </p>
                </div>
                <button
                  type="button"
                  class="btn btn-primary btn-xs rounded-lg shrink-0 font-bold"
                  onclick={() => selectTab(item.tabId)}
                >
                  Open
                </button>
              </div>
            {/each}

            {#each filteredTopics as topic (topic.id)}
              <div
                class="bg-base-200/40 border border-base-300/60 rounded-2xl p-5 flex flex-col gap-2"
              >
                <div class="flex items-center justify-between gap-2">
                  <h4 class="font-bold text-xs text-base-content flex items-center gap-1.5">
                    {#if topic.category === "troubleshooting"}
                      <TriangleAlert class="w-3.5 h-3.5 text-warning shrink-0" />
                    {:else}
                      <Info class="w-3.5 h-3.5 text-primary shrink-0" />
                    {/if}
                    <span>{topic.title}</span>
                  </h4>
                  <span class="badge badge-outline badge-xs opacity-60 text-[9px] font-mono">
                    {topic.category.replace("-", " ")}
                  </span>
                </div>
                <p class="text-xs text-base-content/80 font-medium leading-normal">
                  {topic.summary}
                </p>
                <div class="text-[11px] leading-relaxed text-base-content/70 border-t border-base-300/40 pt-2 mt-1">
                  {@html topic.content}
                </div>
              </div>
            {/each}

            {#if filteredInteractive.length === 0 && filteredTopics.length === 0}
              <div class="flex flex-col items-center justify-center gap-3 py-16 text-center">
                <div class="p-4 bg-base-200 rounded-full text-base-content/40">
                  <Search class="w-8 h-8" />
                </div>
                <div>
                  <h4 class="font-bold text-sm text-base-content">
                    No documentation results found
                  </h4>
                  <p class="text-xs opacity-60 mt-1">
                    Nothing matched "{searchQuery}". Try searching "shortcut", "wrangler", "Clerk", or "0rwx".
                  </p>
                </div>
                <button
                  type="button"
                  class="btn btn-primary btn-sm rounded-xl px-5 font-bold mt-2"
                  onclick={resetSearch}
                >
                  Clear Search Query
                </button>
              </div>
            {/if}
          {:else if activeTab === "quick-start"}
            <!-- Tab 1: Quick Start & Shortcuts -->
            <div class="flex flex-col gap-4 font-sans text-xs">
              <div class="bg-base-200/40 border border-base-300/60 rounded-2xl p-5 flex flex-col gap-3">
                <div class="flex items-center justify-between">
                  <h4 class="font-bold text-xs text-base-content flex items-center gap-1.5">
                    <Keyboard class="w-4 h-4 text-primary" />
                    <span>Keyboard Shortcuts &amp; Canvas Controls</span>
                  </h4>
                  <span class="badge badge-soft badge-primary badge-xs font-mono text-[9px]">
                    Interactive Canvas
                  </span>
                </div>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {#each shortcutItems as item}
                    <div class="flex items-center justify-between gap-2 bg-base-100/80 border border-base-300/60 rounded-xl px-3 py-2">
                      <span class="text-[11px] text-base-content/80 leading-snug">
                        {item.desc}
                      </span>
                      <span class="flex items-center gap-1 shrink-0">
                        {#each item.keys as k, idx}
                          {#if idx > 0}
                            <span class="text-[9px] opacity-40">+</span>
                          {/if}
                          <kbd class="kbd kbd-xs font-mono">{k}</kbd>
                        {/each}
                        {#if item.altKey}
                          <span class="text-[9px] opacity-40">/</span>
                          <kbd class="kbd kbd-xs font-mono">{item.altKey}</kbd>
                        {/if}
                      </span>
                    </div>
                  {/each}
                </div>
              </div>

              {#each filteredTopics as topic (topic.id)}
                <div class="bg-base-200/40 border border-base-300/60 rounded-2xl p-5 flex flex-col gap-2">
                  <h4 class="font-bold text-xs text-base-content flex items-center gap-1.5">
                    <Info class="w-3.5 h-3.5 text-primary shrink-0" />
                    <span>{topic.title}</span>
                  </h4>
                  <p class="text-xs text-base-content/80 font-medium leading-normal">
                    {topic.summary}
                  </p>
                  <div class="text-[11px] leading-relaxed text-base-content/70 border-t border-base-300/40 pt-2 mt-1">
                    {@html topic.content}
                  </div>
                </div>
              {/each}
            </div>
          {:else if activeTab === "schema-bindings"}
            <!-- Tab 2: Schema & Cloudflare Bindings -->
            <div class="flex flex-col gap-4 font-sans text-xs">
              {#each filteredTopics as topic (topic.id)}
                <div class="bg-base-200/40 border border-base-300/60 rounded-2xl p-5 flex flex-col gap-2">
                  <h4 class="font-bold text-xs text-base-content flex items-center gap-1.5">
                    <Database class="w-3.5 h-3.5 text-primary shrink-0" />
                    <span>{topic.title}</span>
                  </h4>
                  <p class="text-xs text-base-content/80 font-medium leading-normal">
                    {topic.summary}
                  </p>
                  <div class="text-[11px] leading-relaxed text-base-content/70 border-t border-base-300/40 pt-2 mt-1">
                    {@html topic.content}
                  </div>
                </div>
              {/each}

              <!-- Collapsible Barrel Manifest Scaffolder -->
              <details class="collapse collapse-arrow bg-base-200/50 border border-base-300/70 rounded-2xl">
                <summary class="collapse-title font-bold text-xs text-base-content flex items-center gap-2 py-3.5 min-h-0">
                  <Braces class="w-4 h-4 text-primary shrink-0" />
                  <span>Barrel Manifest Scaffolder (<code>schema/index.ts</code>)</span>
                </summary>
                <div class="collapse-content flex flex-col gap-3.5 pt-1">
                  <div class="flex items-center justify-between border-b border-base-300/50 pb-2">
                    <span class="text-[10.5px] text-base-content/65">
                      Generate starter <code>@strata-layout</code> coordinates &amp; re-exports (click Auto Layout in the toolbar anytime to rearrange).
                    </span>
                    <div class="join border border-base-300 rounded-lg overflow-hidden bg-base-100 shrink-0 ml-2">
                      <button
                        type="button"
                        class="join-item btn btn-xs btn-ghost text-[10px] font-semibold px-2"
                        onclick={() => loadBarrelPreset("blog")}
                      >
                        Blog
                      </button>
                      <button
                        type="button"
                        class="join-item btn btn-xs btn-ghost text-[10px] font-semibold px-2"
                        onclick={() => loadBarrelPreset("ecommerce")}
                      >
                        E-Commerce
                      </button>
                      <button
                        type="button"
                        class="join-item btn btn-xs btn-ghost text-[10px] font-semibold px-2"
                        onclick={() => loadBarrelPreset("saas")}
                      >
                        SaaS
                      </button>
                    </div>
                  </div>

                  <fieldset class="fieldset p-0">
                    <legend class="fieldset-legend text-[10px] uppercase font-bold text-base-content/70 pt-0 pb-1">
                      Domain Modules (TS Export Names)
                    </legend>
                    <input
                      type="text"
                      bind:value={barrelEntities}
                      placeholder="e.g. users, posts, comments, profiles"
                      class="input input-sm w-full font-mono text-xs bg-base-100 rounded-xl"
                    />
                    {#if barrelError}
                      <p class="label text-[10px] text-error font-medium">{barrelError}</p>
                    {/if}
                  </fieldset>

                  <fieldset class="fieldset p-0">
                    <legend class="fieldset-legend text-[10px] uppercase font-bold text-base-content/70 pt-0 pb-1">
                      Cloudflare Bindings &amp; Synthetic Links (Optional)
                    </legend>
                    <input
                      type="text"
                      bind:value={barrelWorkerBindings}
                      placeholder="e.g. ASSETS_BUCKET:r2 -> posts, SESSIONS_KV:kv -> users"
                      class="input input-sm w-full font-mono text-xs bg-base-100 rounded-xl"
                    />
                    <p class="label text-[10px] text-base-content/50">
                      Syntax: <code>BINDING:type -&gt; targetTable</code> without dummy objects in Drizzle files.
                    </p>
                  </fieldset>

                  <div class="flex flex-wrap items-center gap-4 pt-1 border-t border-base-300/40">
                    <label class="flex items-center gap-2 cursor-pointer text-[11px] text-base-content/80 select-none">
                      <input
                        type="checkbox"
                        bind:checked={includeReExports}
                        class="checkbox checkbox-xs checkbox-primary rounded"
                      />
                      <span>Re-export domain files</span>
                    </label>
                    <label class="flex items-center gap-2 cursor-pointer text-[11px] text-base-content/80 select-none">
                      <input
                        type="checkbox"
                        bind:checked={includeClerkBoundary}
                        class="checkbox checkbox-xs checkbox-primary rounded"
                      />
                      <span>Clerk IdP node</span>
                    </label>
                    <label class="flex items-center gap-2 cursor-pointer text-[11px] text-base-content/80 select-none">
                      <input
                        type="checkbox"
                        bind:checked={includeWorkosBoundary}
                        class="checkbox checkbox-xs checkbox-primary rounded"
                      />
                      <span>WorkOS IdP node</span>
                    </label>
                  </div>

                  <div class="flex items-center justify-between pt-2 border-t border-base-300/50">
                    <span class="font-bold text-[10px] uppercase tracking-wider text-success flex items-center gap-1.5">
                      <span class="w-1.5 h-1.5 rounded-full bg-success"></span>
                      <span>schema/index.ts Output</span>
                    </span>
                    <button
                      type="button"
                      class="btn btn-success btn-xs rounded-lg font-bold gap-1 text-success-content"
                      onclick={copyBarrelScaffold}
                    >
                      {#if builderCopied}
                        <Check class="w-3 h-3" />
                        <span>Copied</span>
                      {:else}
                        <Copy class="w-3 h-3" />
                        <span>Copy Snippet</span>
                      {/if}
                    </button>
                  </div>
                  <pre class="bg-neutral text-neutral-content p-3.5 rounded-xl text-[10px] font-mono leading-relaxed overflow-x-auto border border-white/5 max-h-48 overflow-y-auto select-all">{generatedBarrelLayout}</pre>
                </div>
              </details>
            </div>
          {:else if activeTab === "troubleshooting"}
            <!-- Tab 3: Troubleshooting & Guardrails -->
            <div class="flex flex-col gap-4 font-sans text-xs">
              {#each filteredTopics as topic (topic.id)}
                <div class="bg-base-200/40 border border-base-300/60 rounded-2xl p-5 flex flex-col gap-2">
                  <h4 class="font-bold text-xs text-base-content flex items-center gap-1.5">
                    <TriangleAlert class="w-3.5 h-3.5 text-warning shrink-0" />
                    <span>{topic.title}</span>
                  </h4>
                  <p class="text-xs text-base-content/80 font-medium leading-normal">
                    {topic.summary}
                  </p>
                  <div class="text-[11px] leading-relaxed text-base-content/70 border-t border-base-300/40 pt-2 mt-1">
                    {@html topic.content}
                  </div>
                </div>
              {/each}
            </div>
          {:else if activeTab === "identity-auth"}
            <!-- Tab 4: Auth & Identity Blueprints -->
            <div class="flex flex-col gap-4 font-sans text-xs">
              <div class="flex items-center justify-between border-b border-base-300 pb-2 mb-1">
                <div class="flex items-center gap-2">
                  <ShieldCheck class="w-4 h-4 text-secondary" />
                  <h3 class="font-black text-sm uppercase tracking-wide text-base-content">
                    Auth &amp; Identity Blueprints
                  </h3>
                </div>
                <span class="badge badge-sm badge-secondary badge-outline font-mono text-[10px]">
                  Copy-Paste Architecture
                </span>
              </div>

              <div
                role="alert"
                class="alert alert-soft alert-secondary rounded-2xl flex items-start gap-3 text-left"
              >
                <Info class="w-4 h-4 shrink-0 mt-0.5" />
                <div class="flex flex-col gap-1 text-[11px] leading-relaxed">
                  <span class="font-bold text-xs">Non-Destructive &amp; Zero Scope Creep</span>
                  <p class="text-base-content/80">
                    Copy any production-ready Drizzle D1 blueprint below, paste it into your preferred schema module in VS Code or Cursor, and save. Strata detects Better Auth clusters and Clerk/WorkOS IdP references automatically.
                  </p>
                </div>
              </div>

              <div class="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  class="p-3 rounded-xl border text-left flex flex-col gap-1.5 transition-all {activeAuthProvider === 'better-auth'
                    ? 'border-secondary bg-secondary/10 shadow-xs'
                    : 'border-base-300/80 bg-base-200/40 hover:bg-base-200 text-base-content/70 hover:text-base-content'}"
                  onclick={() => (activeAuthProvider = "better-auth")}
                >
                  <div class="flex items-center justify-between">
                    <div class="flex items-center gap-1.5 font-bold text-xs">
                      <Shield class="w-4 h-4 text-secondary" />
                      <span>Better Auth</span>
                    </div>
                    <span class="badge badge-xs badge-soft badge-secondary font-mono text-[9px]">4 Tables</span>
                  </div>
                  <span class="text-[10px] opacity-70">D1-Resident Auth Cluster</span>
                </button>

                <button
                  type="button"
                  class="p-3 rounded-xl border text-left flex flex-col gap-1.5 transition-all {activeAuthProvider === 'clerk'
                    ? 'border-accent bg-accent/10 shadow-xs'
                    : 'border-base-300/80 bg-base-200/40 hover:bg-base-200 text-base-content/70 hover:text-base-content'}"
                  onclick={() => (activeAuthProvider = "clerk")}
                >
                  <div class="flex items-center justify-between">
                    <div class="flex items-center gap-1.5 font-bold text-xs">
                      <Users class="w-4 h-4 text-accent" />
                      <span>Clerk Mirror</span>
                    </div>
                    <span class="badge badge-xs badge-soft badge-accent font-mono text-[9px]">1 Table</span>
                  </div>
                  <span class="text-[10px] opacity-70">Webhook User Sync</span>
                </button>

                <button
                  type="button"
                  class="p-3 rounded-xl border text-left flex flex-col gap-1.5 transition-all {activeAuthProvider === 'workos'
                    ? 'border-success bg-success/10 shadow-xs'
                    : 'border-base-300/80 bg-base-200/40 hover:bg-base-200 text-base-content/70 hover:text-base-content'}"
                  onclick={() => (activeAuthProvider = "workos")}
                >
                  <div class="flex items-center justify-between">
                    <div class="flex items-center gap-1.5 font-bold text-xs">
                      <Building2 class="w-4 h-4 text-success" />
                      <span>WorkOS SSO</span>
                    </div>
                    <span class="badge badge-xs badge-soft badge-success font-mono text-[9px]">2 Tables</span>
                  </div>
                  <span class="text-[10px] opacity-70">Enterprise SCIM &amp; SSO</span>
                </button>
              </div>

              <div class="bg-base-200/40 border border-base-300/80 rounded-2xl p-4 flex flex-col gap-3">
                <div class="flex items-center justify-between">
                  <div class="flex flex-col gap-0.5">
                    <span class="font-bold text-sm text-base-content">{currentBp.name}</span>
                    <span class="text-[11px] text-base-content/70">{currentBp.description}</span>
                  </div>
                  <button
                    type="button"
                    onclick={() => PlatformService.openExternal(currentBp.docsUrl)}
                    class="btn btn-ghost btn-xs text-primary gap-1 font-semibold text-[10.5px] shrink-0"
                  >
                    <span>Docs</span>
                    <ExternalLink class="w-3 h-3" />
                  </button>
                </div>

                <div class="pt-2 border-t border-base-300/50 flex flex-col gap-2">
                  <div class="flex items-center justify-between">
                    <span class="text-[10px] font-bold uppercase tracking-wider text-base-content/60">
                      Placement Archetype
                    </span>
                    <div role="tablist" class="tabs tabs-box tabs-xs bg-base-300/50 p-0.5 rounded-lg">
                      <button
                        type="button"
                        role="tab"
                        class="tab text-[10px] px-2.5 rounded-md gap-1 {authArchetype === 'barrel' ? 'tab-active bg-primary text-primary-content font-bold' : ''}"
                        onclick={() => (authArchetype = "barrel")}
                      >
                        <Layers class="w-3 h-3" />
                        <span>Modular Barrel</span>
                      </button>
                      <button
                        type="button"
                        role="tab"
                        class="tab text-[10px] px-2.5 rounded-md gap-1 {authArchetype === 'single' ? 'tab-active bg-primary text-primary-content font-bold' : ''}"
                        onclick={() => (authArchetype = "single")}
                      >
                        <FileCode class="w-3 h-3" />
                        <span>Single-File Monolith</span>
                      </button>
                    </div>
                  </div>

                  {#if authArchetype === "barrel"}
                    <div class="p-3 bg-base-100 rounded-xl border border-base-300/60 flex flex-col gap-1 text-[11px] text-base-content/85 font-mono">
                      <div class="flex items-center gap-2 text-primary font-bold">
                        <span>1. Create file:</span>
                        <code class="px-1.5 py-0.5 bg-base-200 rounded text-[10.5px]">{currentBp.recommendedFile}</code>
                      </div>
                      <div>2. Paste the schema blueprint snippet below into that file.</div>
                      <div class="flex items-center gap-2 text-secondary font-bold">
                        <span>3. Re-export in <code class="px-1.5 py-0.5 bg-base-200 rounded text-[10.5px]">src/schema/index.ts</code>:</span>
                        <code class="px-1.5 py-0.5 bg-base-200 rounded text-[10.5px]">{currentBp.barrelExport}</code>
                      </div>
                    </div>
                  {:else}
                    <div class="p-3 bg-base-100 rounded-xl border border-base-300/60 flex flex-col gap-1 text-[11px] text-base-content/85 font-mono">
                      <div class="flex items-center gap-2 text-primary font-bold">
                        <span>1. Open:</span>
                        <code class="px-1.5 py-0.5 bg-base-200 rounded text-[10.5px]">src/schema.ts</code>
                      </div>
                      <div>2. Paste the schema blueprint snippet below at the end of the file.</div>
                    </div>
                  {/if}
                </div>

                <div class="flex flex-col gap-2 pt-2 border-t border-base-300/50">
                  <div class="flex items-center justify-between">
                    <span class="text-[10px] font-mono font-bold text-base-content/70">
                      {authArchetype === "barrel" ? currentBp.recommendedFile : "src/schema.ts"}
                    </span>
                    <button
                      type="button"
                      class="btn btn-xs btn-primary font-bold gap-1 px-3 shadow-sm"
                      onclick={() => copyAuthBlueprint(activeAuthProvider)}
                    >
                      {#if authCopied}
                        <Check class="w-3 h-3" />
                        <span>Copied!</span>
                      {:else}
                        <Copy class="w-3 h-3" />
                        <span>Copy Blueprint</span>
                      {/if}
                    </button>
                  </div>
                  <pre class="bg-neutral text-neutral-content p-4 rounded-xl text-[10.5px] font-mono leading-relaxed overflow-x-auto border border-white/5 max-h-72 overflow-y-auto select-all"><code>{currentBp.snippet}</code></pre>
                </div>
              </div>
            </div>
          {:else if activeTab === "ai"}
            <!-- Tab 5: AI Co-Design Prompt -->
            <div class="flex flex-col gap-4 font-sans text-xs">
              <div class="flex items-center justify-between border-b border-base-300 pb-2">
                <div class="flex items-center gap-2">
                  <Cpu class="w-4 h-4 text-primary" />
                  <h3 class="font-black text-sm uppercase tracking-wide text-base-content">
                    AI Co-Design Architect Prompt
                  </h3>
                </div>
                <button
                  type="button"
                  class="btn btn-primary btn-xs rounded-lg font-bold flex items-center gap-1"
                  onclick={copyPrompt}
                >
                  {#if copied}
                    <Check class="w-3 h-3" />
                    <span>Copied!</span>
                  {:else}
                    <Copy class="w-3 h-3" />
                    <span>Copy Prompt</span>
                  {/if}
                </button>
              </div>
              <p class="text-[11px] text-base-content/75 leading-relaxed">
                Paste this prompt into Claude, ChatGPT, or Gemini to generate Drizzle schemas decorated with strict <code>@strata-layout</code> manifests, D1 SQLite conventions, and Cloud IdP boundaries.
              </p>
              <pre class="bg-neutral text-neutral-content p-4 rounded-xl text-[10px] font-mono leading-relaxed overflow-x-auto border border-white/5 max-h-[55vh] overflow-y-auto select-all">{aiPrompt}</pre>
            </div>
          {:else if activeTab === "about"}
            <!-- Tab 6: About & AI Disclosure -->
            <div class="flex flex-col gap-5 font-sans text-xs">
              <div class="flex items-center justify-between border-b border-base-300 pb-3">
                <div class="flex items-center gap-3">
                  <div class="p-2.5 bg-primary/10 rounded-xl text-primary border border-primary/20">
                    <FileCode class="w-6 h-6" />
                  </div>
                  <div>
                    <div class="flex items-center gap-2">
                      <h3 class="font-black text-base uppercase tracking-wider text-base-content">
                        Strata Studio
                      </h3>
                      <span class="badge badge-sm badge-primary font-mono text-[10px]">
                        v{APP_VERSION}
                      </span>
                    </div>
                    <p class="text-[11px] text-base-content/60 mt-0.5">
                      Visual Architecture Canvas &amp; ERD Studio for Drizzle ORM + Cloudflare Ecosystem
                    </p>
                  </div>
                </div>
              </div>

              <div class="bg-base-200/50 p-4 rounded-2xl border border-base-300/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div class="flex items-center gap-2.5">
                  <div class="p-2 bg-error/10 text-error rounded-lg">
                    <Heart class="w-4 h-4 fill-error/20" />
                  </div>
                  <div>
                    <span class="text-[10px] uppercase font-bold tracking-wider text-base-content/50 block">Crafted By</span>
                    <span class="font-bold text-sm text-base-content">FR Studios</span>
                  </div>
                </div>
                <button
                  type="button"
                  class="btn btn-sm btn-ghost border border-base-300/80 rounded-xl font-bold gap-1.5 text-xs hover:border-primary/50"
                  onclick={() => PlatformService.openExternal("https://frstudios.co.ke")}
                >
                  <span>Visit frstudios.co.ke</span>
                  <ExternalLink class="w-3.5 h-3.5 opacity-70" />
                </button>
              </div>

              <div class="bg-base-200/50 p-5 rounded-2xl border border-base-300/80 flex flex-col gap-4">
                <div class="flex items-center justify-between border-b border-base-300/60 pb-3">
                  <div class="flex items-center gap-2.5">
                    <div class="w-7 h-7 flex items-center justify-center p-1 rounded-lg bg-base-100 border border-base-300 shadow-xs">
                      <img src="/AI-W-light.svg" alt="0rwx AI:W" class="w-5 h-5" />
                    </div>
                    <div>
                      <h4 class="font-bold text-sm text-base-content flex items-center gap-2">
                        <span>0rwx AI Disclosure</span>
                        <span class="badge badge-sm badge-neutral font-mono text-[9px] uppercase tracking-wider">
                          AI:W • Assisted / Human Reviewed
                        </span>
                      </h4>
                      <span class="text-[10px] text-base-content/50 font-mono">
                        Standardized AI transparency notation (https://0rwx.com)
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    class="btn btn-xs btn-ghost rounded-lg font-bold gap-1 text-[11px]"
                    onclick={() => PlatformService.openExternal("https://0rwx.com/")}
                  >
                    <span>Framework Spec</span>
                    <ExternalLink class="w-3 h-3 opacity-60" />
                  </button>
                </div>

                <p class="text-[11.5px] text-base-content/80 leading-relaxed">
                  Strata was engineered using the <strong>0rwx transparency framework</strong> at level <strong>AI:W (Assisted / Human Reviewed)</strong>. Architectural co-design, implementation prototyping, and continuous refinement were conducted through collaborative pair programming with <strong>Google Antigravity</strong> and <strong>Gemini</strong> models.
                </p>

                <div class="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px]">
                  <div class="p-3 bg-base-100/70 rounded-xl border border-base-300/60 flex flex-col gap-1.5">
                    <span class="font-bold text-base-content flex items-center gap-1.5 text-[10.5px] uppercase tracking-wider">
                      <span class="w-1.5 h-1.5 rounded-full bg-primary"></span>
                      AI Contributions (Pair Programming)
                    </span>
                    <ul class="space-y-1 text-base-content/70 pl-2">
                      <li>• AST transformation scaffolds with ts-morph</li>
                      <li>• Svelte 5 rune migration &amp; reactive state binding</li>
                      <li>• Interactive documentation &amp; starter blueprint synthesis</li>
                    </ul>
                  </div>

                  <div class="p-3 bg-base-100/70 rounded-xl border border-base-300/60 flex flex-col gap-1.5">
                    <span class="font-bold text-base-content flex items-center gap-1.5 text-[10.5px] uppercase tracking-wider">
                      <span class="w-1.5 h-1.5 rounded-full bg-success"></span>
                      Human Oversight &amp; Engineering
                    </span>
                    <ul class="space-y-1 text-base-content/70 pl-2">
                      <li>• System architecture &amp; zero Git-conflict layout design</li>
                      <li>• Tauri 2.0 Rust backend safety &amp; IPC permissions</li>
                      <li>• Automated Vitest &amp; end-to-end verification across parser, layout, and UI flows</li>
                    </ul>
                  </div>
                </div>
              </div>

              <div class="bg-base-200/30 p-4 rounded-2xl border border-base-300/60 flex flex-col gap-2">
                <h4 class="font-bold text-[10px] uppercase tracking-wider text-base-content/60">
                  Architectural Guardrails &amp; Zero Lock-In
                </h4>
                <p class="text-[11px] text-base-content/70 leading-relaxed">
                  Strata enforces a strict <strong>Single Source of Truth</strong> model: visual positions reside in the Git-clean <code>@strata-layout</code> manifest in your schema barrel, with zero proprietary sidecar JSON files or runtime dependencies. Your code remains 100% pure Drizzle TypeScript.
                </p>
              </div>
            </div>
          {/if}
        </div>
      </div>

      <!-- Footer -->
      <div
        class="px-8 py-5 bg-base-200/50 flex items-center justify-between border-t border-base-200"
      >
        <p class="text-[10px] font-bold opacity-30 tracking-wider font-mono">
          DESIGNED FOR DRIZZLE ORM + CLOUDFLARE BINDINGS
        </p>
        <button
          type="button"
          class="btn btn-primary btn-sm px-6 rounded-xl shadow-lg shadow-primary/15 font-bold"
          onclick={() => (show = false)}
        >
          Close
        </button>
      </div>
    </div>
  </div>
{/if}
