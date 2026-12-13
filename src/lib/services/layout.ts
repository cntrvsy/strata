import ELK from "elkjs/lib/elk.bundled.js";
import type { Edge, Node } from "@xyflow/svelte";
import { schemaState } from "#lib/state";

export type LayoutMode = "widescreen" | "stress" | "layered";

export const LAYOUT_MODE_STORAGE_KEY = "strata_layout_mode";

export interface LayoutModeOption {
  id: LayoutMode;
  label: string;
  shortLabel: string;
  description: string;
}

export const LAYOUT_MODES: LayoutModeOption[] = [
  {
    id: "widescreen",
    label: "Widescreen Grid",
    shortLabel: "Widescreen",
    description: "Clustered 16:9 topology with anti-skyscraper hub splitting",
  },
  {
    id: "stress",
    label: "Hub & Spoke",
    shortLabel: "Hub & Spoke",
    description: "Radial force-directed placement around central hub tables",
  },
  {
    id: "layered",
    label: "Left-to-Right Flow",
    shortLabel: "L→R Flow",
    description: "Hierarchical DAG flow with unzipped parallel layers",
  },
];

interface SizedNode<T extends Node> {
  node: T;
  width: number;
  height: number;
}

interface PositionedGroup<T extends Node> {
  id: string;
  priority: number;
  width: number;
  height: number;
  items: { node: T; x: number; y: number; width: number; height: number }[];
}

const elk = new ELK();

const MAX_CLUSTER_NODES = 7;
const CLUSTER_PADDING_GAP = 84;
const BETTER_AUTH_IDS = new Set([
  "user",
  "users",
  "session",
  "sessions",
  "account",
  "accounts",
  "verification",
  "verifications",
]);

/**
 * Estimate accurate node card dimensions, preferring Svelte Flow's measured
 * DOM size when already mounted on the canvas.
 */
function estimateNodeDimensions<T extends Node>(
  node: T,
  isCompact: boolean,
): SizedNode<T> {
  const measuredW = (node as any).measured?.width || (node as any).width;
  const measuredH = (node as any).measured?.height || (node as any).height;
  if (measuredW && measuredH && measuredW > 0 && measuredH > 0) {
    return {
      node,
      width: Math.round(measuredW),
      height: Math.round(measuredH),
    };
  }

  if (node.type === "identity") {
    return { node, width: 270, height: 180 };
  }

  if (node.type === "do") {
    const methods =
      (node.data?.methods as any[]) || (node.data?.columns as any[]) || [];
    const hasPath = Boolean((node.data?.strata as any)?.path);
    const height = Math.max(
      140,
      44 + 32 + 24 + Math.max(1, methods.length) * 32 + (hasPath ? 30 : 0) + 16,
    );
    return { node, width: 270, height };
  }

  if (node.type === "kv") {
    const patterns =
      (node.data?.patterns as any[]) || (node.data?.columns as any[]) || [];
    const height = Math.max(
      130,
      44 + 24 + Math.max(1, patterns.length) * 32 + 30 + 16,
    );
    return { node, width: 260, height };
  }

  if (node.type === "r2") {
    const folders =
      (node.data?.folders as any[]) || (node.data?.columns as any[]) || [];
    const height = Math.max(
      130,
      44 + 32 + 24 + Math.max(1, folders.length) * 32 + 30 + 16,
    );
    return { node, width: 260, height };
  }

  const columns = (node.data?.columns as any[]) || [];
  const hasModuleBadge = Boolean(
    node.data?.moduleInfo && !(node.data?.moduleInfo as any)?.isRootFile,
  );

  const headerBaseWidth = 110 + (hasModuleBadge ? 60 : 0);
  const headerTextWidth = node.id.length * 8.5;
  let maxEstimatedWidth = headerBaseWidth + headerTextWidth;

  const columnsToDisplay = isCompact
    ? columns.filter((c: any) => c.isPk || c.isReferences)
    : columns;

  for (const col of columnsToDisplay) {
    const typeStr = (col.definition || "")
      .split("(")[0]
      .replace("text", "txt")
      .replace("integer", "int");

    const rowWidth = 100 + (col.name?.length || 0) * 8.0 + typeStr.length * 6;
    if (rowWidth > maxEstimatedWidth) {
      maxEstimatedWidth = rowWidth;
    }
  }

  const width = Math.max(220, Math.round(maxEstimatedWidth) + 20);
  const height = Math.max(
    100,
    44 + columnsToDisplay.length * 38 + (isCompact ? 36 : 0),
  );
  return { node, width, height };
}

/**
 * Orient edges Parent -> Child for ELK directional layout:
 * - Physical FKs in Strata store source=Child, target=Parent, so flip them.
 * - Identity boundaries (identity -> boundTable) and storage links (table -> KV/DO/R2)
 *   stay as-is so Identity sits left and storage sits right of owner tables.
 */
function orientEdgesForElk(
  edges: Edge[],
  allowedIds: Set<string>,
  nodeById: Map<string, Node>,
): { id: string; sources: string[]; targets: string[] }[] {
  const seenPairs = new Set<string>();
  const elkEdges: { id: string; sources: string[]; targets: string[] }[] = [];

  for (const edge of edges) {
    if (!allowedIds.has(edge.source) || !allowedIds.has(edge.target)) continue;
    if (edge.source === edge.target) continue;

    const sourceNode = nodeById.get(edge.source);
    const targetNode = nodeById.get(edge.target);
    const isIdentitySource = sourceNode?.type === "identity";
    const isStorageTarget =
      targetNode?.type === "kv" ||
      targetNode?.type === "do" ||
      targetNode?.type === "r2";
    const isPhysicalFk =
      Boolean((edge.data as any)?.isPhysical) ||
      (edge.data as any)?.edgeType === "fk";

    const shouldFlip = !isIdentitySource && !isStorageTarget && isPhysicalFk;
    const src = shouldFlip ? edge.target : edge.source;
    const tgt = shouldFlip ? edge.source : edge.target;

    const dedupKey = `${src}->${tgt}`;
    if (seenPairs.has(dedupKey)) continue;
    seenPairs.add(dedupKey);

    elkEdges.push({
      id: edge.id,
      sources: [src],
      targets: [tgt],
    });
  }

  return elkEdges;
}

function buildUndirectedAdjacency(
  nodeIds: string[],
  edges: Edge[],
): Map<string, Set<string>> {
  const idSet = new Set(nodeIds);
  const adj = new Map<string, Set<string>>();
  for (const id of nodeIds) {
    adj.set(id, new Set());
  }

  for (const edge of edges) {
    if (
      idSet.has(edge.source) &&
      idSet.has(edge.target) &&
      edge.source !== edge.target
    ) {
      adj.get(edge.source)!.add(edge.target);
      adj.get(edge.target)!.add(edge.source);
    }
  }
  return adj;
}

function isStorageNode(node: Node): boolean {
  return node.type === "kv" || node.type === "do" || node.type === "r2";
}

function getConnectedComponents<T extends Node>(
  items: SizedNode<T>[],
  edges: Edge[],
): SizedNode<T>[][] {
  const byId = new Map(items.map((item) => [item.node.id, item]));
  const adj = buildUndirectedAdjacency(
    items.map((i) => i.node.id),
    edges,
  );
  const visited = new Set<string>();
  const components: SizedNode<T>[][] = [];

  for (const item of items) {
    if (visited.has(item.node.id)) continue;
    const queue = [item.node.id];
    visited.add(item.node.id);
    const component: SizedNode<T>[] = [];

    while (queue.length > 0) {
      const current = queue.shift()!;
      const sized = byId.get(current);
      if (sized) component.push(sized);

      for (const neighbor of adj.get(current) ?? []) {
        if (!visited.has(neighbor)) {
          visited.add(neighbor);
          queue.push(neighbor);
        }
      }
    }

    components.push(component);
  }

  return components;
}

/**
 * Split oversized (> MAX_CLUSTER_NODES) clusters into cohesive sub-clusters of
 * 4-7 nodes so central hub tables never force ELK layered into a vertical skyscraper.
 */
function splitOversizedCluster<T extends Node>(
  items: SizedNode<T>[],
  edges: Edge[],
  baseClusterId: string,
): { id: string; items: SizedNode<T>[] }[] {
  if (items.length <= MAX_CLUSTER_NODES) {
    return [{ id: baseClusterId, items }];
  }

  const adj = buildUndirectedAdjacency(
    items.map((i) => i.node.id),
    edges,
  );
  const byId = new Map(items.map((item) => [item.node.id, item]));
  const remaining = new Set(items.map((item) => item.node.id));
  const subClusters: { id: string; items: SizedNode<T>[] }[] = [];
  let partIndex = 0;

  while (remaining.size > 0) {
    // Seed each sub-cluster with the highest-degree remaining node for tight local grouping.
    const sortedRemaining = Array.from(remaining).sort((a, b) => {
      const degDiff = (adj.get(b)?.size ?? 0) - (adj.get(a)?.size ?? 0);
      if (degDiff !== 0) return degDiff;
      return a.localeCompare(b);
    });
    const seed = sortedRemaining[0];
    const bucket: string[] = [seed];
    remaining.delete(seed);

    // Pull immediate neighbors first, then BFS outward up to MAX_CLUSTER_NODES.
    const frontier = Array.from(adj.get(seed) ?? []).filter((id) =>
      remaining.has(id),
    );
    // Prefer lower-degree leaf neighbors first so hubs keep direct children together,
    // leaving secondary hubs to anchor their own sub-clusters.
    frontier.sort((a, b) => (adj.get(a)?.size ?? 0) - (adj.get(b)?.size ?? 0));

    let cursor = 0;
    while (bucket.length < MAX_CLUSTER_NODES && cursor < frontier.length) {
      const candidate = frontier[cursor++];
      if (!remaining.has(candidate)) continue;
      remaining.delete(candidate);
      bucket.push(candidate);

      for (const nextNeighbor of adj.get(candidate) ?? []) {
        if (remaining.has(nextNeighbor)) {
          frontier.push(nextNeighbor);
        }
      }
    }

    // Pull closest remaining nodes inside the same parent cluster if BFS ran out early.
    while (bucket.length < Math.min(5, bucket.length + remaining.size) && remaining.size > 0) {
      const next = Array.from(remaining)[0];
      remaining.delete(next);
      bucket.push(next);
    }

    subClusters.push({
      id: `${baseClusterId}#${partIndex++}`,
      items: bucket.map((id) => byId.get(id)!),
    });
  }

  return subClusters;
}

/**
 * Partition nodes into semantic architectural clusters:
 * 1. Auth & Cloud Identity boundaries
 * 2. Modular Drizzle domain files (`moduleInfo.moduleName`)
 * 3. Connected components (for single-file monoliths)
 * 4. Storage bindings (`kv`, `do`, `r2`) attached to their primary table cluster
 */
function buildSemanticClusters<T extends Node>(
  sizedNodes: SizedNode<T>[],
  edges: Edge[],
): { id: string; priority: number; items: SizedNode<T>[] }[] {
  const byId = new Map(sizedNodes.map((s) => [s.node.id, s]));
  const clusterOfNode = new Map<string, string>();
  const clusterPriority = new Map<string, number>();
  const adj = buildUndirectedAdjacency(
    sizedNodes.map((s) => s.node.id),
    edges,
  );

  // 1. Auth & Identity cluster
  for (const item of sizedNodes) {
    const id = item.node.id;
    const modName = (item.node.data?.moduleInfo as any)?.moduleName?.toLowerCase();
    const isAuthModule = modName === "auth" || modName === "identity";
    if (
      item.node.type === "identity" ||
      BETTER_AUTH_IDS.has(id.toLowerCase()) ||
      isAuthModule
    ) {
      clusterOfNode.set(id, "__cluster_auth__");
      clusterPriority.set("__cluster_auth__", 0);
    }
  }

  // 2. Modular domain files (non-storage nodes with explicit moduleInfo)
  for (const item of sizedNodes) {
    const id = item.node.id;
    if (clusterOfNode.has(id) || isStorageNode(item.node)) continue;

    const moduleInfo = item.node.data?.moduleInfo as any;
    if (moduleInfo && !moduleInfo.isRootFile && moduleInfo.moduleName) {
      const key = `mod:${moduleInfo.moduleName}`;
      clusterOfNode.set(id, key);
      clusterPriority.set(key, 1);
    }
  }

  // 3. Connected components among remaining non-storage tables (monolith mode)
  const unassignedTables = sizedNodes.filter(
    (s) => !clusterOfNode.has(s.node.id) && !isStorageNode(s.node),
  );
  const tableComponents = getConnectedComponents(unassignedTables, edges);
  tableComponents.forEach((comp, idx) => {
    const key = comp.length === 1 ? "__cluster_standalone__" : `cc:${idx}`;
    const priority = comp.length === 1 ? 3 : 2;
    clusterPriority.set(key, priority);
    for (const item of comp) {
      clusterOfNode.set(item.node.id, key);
    }
  });

  // 4. Attach KV / DO / R2 storage bindings to the cluster of their primary table neighbor
  for (const item of sizedNodes) {
    if (!isStorageNode(item.node) || clusterOfNode.has(item.node.id)) continue;

    const neighborCounts = new Map<string, number>();
    for (const neighborId of adj.get(item.node.id) ?? []) {
      const neighborNode = byId.get(neighborId)?.node;
      if (!neighborNode || isStorageNode(neighborNode)) continue;
      const targetCluster = clusterOfNode.get(neighborId);
      if (targetCluster) {
        neighborCounts.set(
          targetCluster,
          (neighborCounts.get(targetCluster) ?? 0) + 1,
        );
      }
    }

    if (neighborCounts.size > 0) {
      const bestCluster = Array.from(neighborCounts.entries()).sort(
        (a, b) => b[1] - a[1],
      )[0][0];
      clusterOfNode.set(item.node.id, bestCluster);
    } else {
      clusterOfNode.set(item.node.id, "__cluster_storage__");
      clusterPriority.set("__cluster_storage__", 3);
    }
  }

  // Group into cluster buckets and split any oversized cluster (> MAX_CLUSTER_NODES)
  const rawBuckets = new Map<string, SizedNode<T>[]>();
  for (const item of sizedNodes) {
    const key = clusterOfNode.get(item.node.id) ?? "__cluster_standalone__";
    const list = rawBuckets.get(key) ?? [];
    list.push(item);
    rawBuckets.set(key, list);
  }

  const finalClusters: { id: string; priority: number; items: SizedNode<T>[] }[] = [];
  for (const [key, items] of rawBuckets.entries()) {
    const priority = clusterPriority.get(key) ?? 2;
    const splitParts = splitOversizedCluster(items, edges, key);
    for (const part of splitParts) {
      finalClusters.push({ id: part.id, priority, items: part.items });
    }
  }

  return finalClusters.sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    return b.items.length - a.items.length;
  });
}

function normalizePositionedItems<T extends Node>(
  items: { node: T; x: number; y: number; width: number; height: number }[],
): {
  width: number;
  height: number;
  items: { node: T; x: number; y: number; width: number; height: number }[];
} {
  if (items.length === 0) {
    return { width: 0, height: 0, items: [] };
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const item of items) {
    const x = Number.isFinite(item.x) ? item.x : 0;
    const y = Number.isFinite(item.y) ? item.y : 0;
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x + item.width);
    maxY = Math.max(maxY, y + item.height);
  }

  const normalized = items.map((item) => ({
    ...item,
    x: (Number.isFinite(item.x) ? item.x : 0) - minX,
    y: (Number.isFinite(item.y) ? item.y : 0) - minY,
  }));

  return {
    width: Math.max(1, Math.ceil(maxX - minX)),
    height: Math.max(1, Math.ceil(maxY - minY)),
    items: normalized,
  };
}

/**
 * Guarantee zero pairwise AABB overlaps inside a small group as a safety net
 * after non-layered ELK runs (such as stress/radial iterations).
 */
function resolveResidualOverlaps<T extends Node>(
  items: { node: T; x: number; y: number; width: number; height: number }[],
  gap = 40,
): { node: T; x: number; y: number; width: number; height: number }[] {
  const placed = items.map((item) => ({ ...item }));
  placed.sort((a, b) => a.y - b.y || a.x - b.x);

  for (let pass = 0; pass < 6; pass++) {
    let moved = false;
    for (let i = 0; i < placed.length; i++) {
      for (let j = i + 1; j < placed.length; j++) {
        const a = placed[i];
        const b = placed[j];

        const overlapX =
          Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) + gap;
        const overlapY =
          Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) + gap;

        if (overlapX > 0 && overlapY > 0) {
          moved = true;
          if (overlapX < overlapY) {
            const shift = overlapX / 2;
            if (a.x <= b.x) {
              a.x -= shift;
              b.x += shift;
            } else {
              b.x -= shift;
              a.x += shift;
            }
          } else {
            const shift = overlapY / 2;
            if (a.y <= b.y) {
              a.y -= shift;
              b.y += shift;
            } else {
              b.y -= shift;
              a.y += shift;
            }
          }
        }
      }
    }
    if (!moved) break;
  }

  return placed;
}

/**
 * Pack positioned sub-clusters/components into a 16:9 widescreen canvas using
 * ELK's `rectpacking` algorithm.
 */
async function packGroupsWidescreen<T extends Node>(
  groups: PositionedGroup<T>[],
  nodeSpacing = CLUSTER_PADDING_GAP,
): Promise<Map<string, { x: number; y: number }>> {
  const positions = new Map<string, { x: number; y: number }>();
  if (groups.length === 0) return positions;

  if (groups.length === 1) {
    for (const item of groups[0].items) {
      positions.set(item.node.id, {
        x: Math.round(item.x + 40),
        y: Math.round(item.y + 40),
      });
    }
    return positions;
  }

  const packed = await elk.layout({
    id: "widescreen-pack-root",
    layoutOptions: {
      "elk.algorithm": "org.eclipse.elk.rectpacking",
      "org.eclipse.elk.aspectRatio": "1.75",
      "org.eclipse.elk.spacing.nodeNode": String(nodeSpacing),
      "org.eclipse.elk.padding": "[top=40,left=40,bottom=40,right=40]",
    },
    children: groups.map((g) => ({
      id: g.id,
      width: Math.max(1, Math.round(g.width)),
      height: Math.max(1, Math.round(g.height)),
    })),
  });

  const groupById = new Map(groups.map((g) => [g.id, g]));
  for (const child of packed.children ?? []) {
    const group = groupById.get(child.id);
    if (!group) continue;
    const offsetX = child.x ?? 0;
    const offsetY = child.y ?? 0;
    for (const item of group.items) {
      positions.set(item.node.id, {
        x: Math.round(offsetX + item.x),
        y: Math.round(offsetY + item.y),
      });
    }
  }

  return positions;
}

async function layoutLayeredCluster<T extends Node>(
  cluster: { id: string; priority: number; items: SizedNode<T>[] },
  edges: Edge[],
  nodeById: Map<string, Node>,
): Promise<PositionedGroup<T>> {
  if (cluster.items.length === 1) {
    const only = cluster.items[0];
    return {
      id: cluster.id,
      priority: cluster.priority,
      width: only.width,
      height: only.height,
      items: [{ node: only.node, x: 0, y: 0, width: only.width, height: only.height }],
    };
  }

  const allowedIds = new Set(cluster.items.map((item) => item.node.id));
  const elkEdges = orientEdgesForElk(edges, allowedIds, nodeById);

  const layout = await elk.layout({
    id: `cluster-${cluster.id}`,
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": "RIGHT",
      "org.eclipse.elk.aspectRatio": "1.75",
      "org.eclipse.elk.separateConnectedComponents": "true",
      "org.eclipse.elk.spacing.componentComponent": "48",
      "org.eclipse.elk.spacing.nodeNode": "44",
      "org.eclipse.elk.layered.spacing.nodeNodeBetweenLayers": "72",
      "org.eclipse.elk.spacing.edgeNode": "28",
      "org.eclipse.elk.spacing.edgeEdge": "16",
      "org.eclipse.elk.edgeRouting": "ORTHOGONAL",
      "org.eclipse.elk.layered.nodePlacement.strategy": "NETWORK_SIMPLEX",
      "org.eclipse.elk.layered.crossingMinimization.strategy": "LAYER_SWEEP",
      "org.eclipse.elk.layered.layerUnzipping.strategy": "ALTERNATING",
      "org.eclipse.elk.layered.layerUnzipping.layerSplit": "2",
      "org.eclipse.elk.padding": "[top=0,left=0,bottom=0,right=0]",
    },
    children: cluster.items.map((item) => ({
      id: item.node.id,
      width: item.width,
      height: item.height,
    })),
    edges: elkEdges,
  });

  const itemById = new Map(cluster.items.map((item) => [item.node.id, item]));
  const rawItems = (layout.children ?? []).map((child) => {
    const sized = itemById.get(child.id)!;
    return {
      node: sized.node,
      x: child.x ?? 0,
      y: child.y ?? 0,
      width: sized.width,
      height: sized.height,
    };
  });

  const normalized = normalizePositionedItems(resolveResidualOverlaps(rawItems, 28));
  return {
    id: cluster.id,
    priority: cluster.priority,
    width: normalized.width,
    height: normalized.height,
    items: normalized.items,
  };
}

async function arrangeWidescreen<T extends Node>(
  sizedNodes: SizedNode<T>[],
  edges: Edge[],
  nodeById: Map<string, Node>,
): Promise<Map<string, { x: number; y: number }>> {
  const clusters = buildSemanticClusters(sizedNodes, edges);
  const laidOutClusters = await Promise.all(
    clusters.map((cluster) => layoutLayeredCluster(cluster, edges, nodeById)),
  );
  return packGroupsWidescreen(laidOutClusters, CLUSTER_PADDING_GAP);
}

async function arrangeStress<T extends Node>(
  sizedNodes: SizedNode<T>[],
  edges: Edge[],
): Promise<Map<string, { x: number; y: number }>> {
  const components = getConnectedComponents(sizedNodes, edges);
  const groups: PositionedGroup<T>[] = [];

  for (let idx = 0; idx < components.length; idx++) {
    const comp = components[idx];
    if (comp.length === 1) {
      const only = comp[0];
      groups.push({
        id: `stress-comp-${idx}`,
        priority: 1,
        width: only.width,
        height: only.height,
        items: [{ node: only.node, x: 0, y: 0, width: only.width, height: only.height }],
      });
      continue;
    }

    const avgSpan =
      comp.reduce((sum, item) => sum + Math.max(item.width, item.height), 0) /
      comp.length;
    const desiredEdgeLength = Math.round(Math.max(320, avgSpan + 160));
    const allowedIds = new Set(comp.map((c) => c.node.id));
    const compEdges: { id: string; sources: string[]; targets: string[] }[] = [];
    const seen = new Set<string>();

    for (const edge of edges) {
      if (!allowedIds.has(edge.source) || !allowedIds.has(edge.target)) continue;
      if (edge.source === edge.target) continue;
      const key =
        edge.source < edge.target
          ? `${edge.source}--${edge.target}`
          : `${edge.target}--${edge.source}`;
      if (seen.has(key)) continue;
      seen.add(key);
      compEdges.push({
        id: edge.id,
        sources: [edge.source],
        targets: [edge.target],
      });
    }

    const stressLayout = await elk.layout({
      id: `stress-root-${idx}`,
      layoutOptions: {
        "elk.algorithm": "org.eclipse.elk.stress",
        "org.eclipse.elk.stress.desiredEdgeLength": String(desiredEdgeLength),
        "org.eclipse.elk.stress.iterationLimit": "250",
        "org.eclipse.elk.padding": "[top=0,left=0,bottom=0,right=0]",
      },
      children: comp.map((item) => ({
        id: item.node.id,
        width: item.width,
        height: item.height,
      })),
      edges: compEdges,
    });

    // De-overlap stress coordinates with ELK sporeOverlap while keeping radial positions.
    const itemById = new Map(comp.map((c) => [c.node.id, c]));
    let positioned = (stressLayout.children ?? []).map((child) => {
      const sized = itemById.get(child.id)!;
      return {
        node: sized.node,
        x: Number.isFinite(child.x) ? child.x! : 0,
        y: Number.isFinite(child.y) ? child.y! : 0,
        width: sized.width,
        height: sized.height,
      };
    });

    try {
      const deoverlapped = await elk.layout({
        id: `spore-${idx}`,
        layoutOptions: {
          "elk.algorithm": "org.eclipse.elk.sporeOverlap",
          "org.eclipse.elk.underlyingLayoutAlgorithm": "org.eclipse.elk.fixed",
          "org.eclipse.elk.spacing.nodeNode": "64",
          "org.eclipse.elk.overlapRemoval.maxIterations": "64",
          "org.eclipse.elk.overlapRemoval.runScanline": "true",
          "org.eclipse.elk.padding": "[top=0,left=0,bottom=0,right=0]",
        },
        children: positioned.map((item) => ({
          id: item.node.id,
          x: item.x,
          y: item.y,
          width: item.width,
          height: item.height,
        })),
      });

      const allFinite = (deoverlapped.children ?? []).every(
        (c) => Number.isFinite(c.x) && Number.isFinite(c.y),
      );
      if (allFinite && deoverlapped.children?.length === positioned.length) {
        positioned = deoverlapped.children.map((child) => {
          const sized = itemById.get(child.id)!;
          return {
            node: sized.node,
            x: child.x!,
            y: child.y!,
            width: sized.width,
            height: sized.height,
          };
        });
      }
    } catch {
      // Fall back to deterministic AABB overlap resolution below.
    }

    const normalized = normalizePositionedItems(
      resolveResidualOverlaps(positioned, 52),
    );
    groups.push({
      id: `stress-comp-${idx}`,
      priority: comp.length === 1 ? 2 : 0,
      width: normalized.width,
      height: normalized.height,
      items: normalized.items,
    });
  }

  return packGroupsWidescreen(groups, 96);
}

async function arrangeLayered<T extends Node>(
  sizedNodes: SizedNode<T>[],
  edges: Edge[],
  nodeById: Map<string, Node>,
): Promise<Map<string, { x: number; y: number }>> {
  const allowedIds = new Set(sizedNodes.map((s) => s.node.id));
  const elkEdges = orientEdgesForElk(edges, allowedIds, nodeById);

  const layout = await elk.layout({
    id: "layered-root",
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": "RIGHT",
      "org.eclipse.elk.aspectRatio": "1.75",
      "org.eclipse.elk.separateConnectedComponents": "true",
      "org.eclipse.elk.spacing.componentComponent": "80",
      "org.eclipse.elk.spacing.nodeNode": "52",
      "org.eclipse.elk.layered.spacing.nodeNodeBetweenLayers": "96",
      "org.eclipse.elk.spacing.edgeNode": "32",
      "org.eclipse.elk.spacing.edgeEdge": "18",
      "org.eclipse.elk.edgeRouting": "ORTHOGONAL",
      "org.eclipse.elk.layered.nodePlacement.strategy": "NETWORK_SIMPLEX",
      "org.eclipse.elk.layered.crossingMinimization.strategy": "LAYER_SWEEP",
      "org.eclipse.elk.layered.layerUnzipping.strategy": "ALTERNATING",
      "org.eclipse.elk.layered.layerUnzipping.layerSplit": "2",
      "org.eclipse.elk.padding": "[top=40,left=40,bottom=40,right=40]",
    },
    children: sizedNodes.map((s) => ({
      id: s.node.id,
      width: s.width,
      height: s.height,
    })),
    edges: elkEdges,
  });

  const positions = new Map<string, { x: number; y: number }>();
  for (const child of layout.children ?? []) {
    positions.set(child.id, {
      x: Math.round(Number.isFinite(child.x) ? child.x! : 0),
      y: Math.round(Number.isFinite(child.y) ? child.y! : 0),
    });
  }
  return positions;
}

/**
 * Arrange diagram nodes cleanly using the requested topology mode:
 * - `'widescreen'` (default): Clustered 16:9 widescreen packing with hub splitting
 * - `'stress'`: Hub-and-spoke organic stress placement with overlap removal
 * - `'layered'`: Single-pass Left-to-Right hierarchical DAG with layer unzipping
 */
export async function arrangeLayout<T extends Node>(
  nodes: T[],
  edges: Edge[],
  mode: LayoutMode = "widescreen",
): Promise<T[]> {
  if (nodes.length === 0) return [];

  const isCompact = schemaState.compactMode;
  const sizedNodes = nodes.map((node) => estimateNodeDimensions(node, isCompact));
  const nodeById = new Map(nodes.map((n) => [n.id, n]));

  let positions: Map<string, { x: number; y: number }>;
  if (mode === "stress") {
    positions = await arrangeStress(sizedNodes, edges);
  } else if (mode === "layered") {
    positions = await arrangeLayered(sizedNodes, edges, nodeById);
  } else {
    positions = await arrangeWidescreen(sizedNodes, edges, nodeById);
  }

  return nodes.map((node) => {
    const pos = positions.get(node.id);
    if (!pos) return node;

    return {
      ...node,
      position: {
        x: Math.round(pos.x),
        y: Math.round(pos.y),
      },
    };
  });
}
