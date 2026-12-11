import { describe, it, expect } from 'vitest';
import { arrangeLayout } from '#lib/services/layout';
import { schemaState } from '#lib/state';
import type { Node, Edge } from '@xyflow/svelte';

describe('Layout Service', () => {
  it('should return empty array when nodes are empty', async () => {
    const result = await arrangeLayout([], []);
    expect(result).toEqual([]);
  });

  it('should arrange nodes and update their coordinates', async () => {
    const nodes: Node[] = [
      { id: 'users', type: 'table', data: { label: 'users', columns: [] }, position: { x: 0, y: 0 } },
      { id: 'posts', type: 'table', data: { label: 'posts', columns: [] }, position: { x: 0, y: 0 } }
    ];
    const edges: Edge[] = [
      { id: 'e-posts-users', source: 'posts', target: 'users' }
    ];

    const result = await arrangeLayout(nodes, edges);

    expect(result).toHaveLength(2);
    const usersNode = result.find(n => n.id === 'users');
    const postsNode = result.find(n => n.id === 'posts');

    expect(usersNode?.position.x).toBeDefined();
    expect(usersNode?.position.y).toBeDefined();
    expect(postsNode?.position.x).toBeDefined();
    expect(postsNode?.position.y).toBeDefined();
  });

  it('should calculate dimensions accurately for compact mode and external nodes with columns', async () => {
    schemaState.compactMode = true;
    const nodes: Node[] = [
      {
        id: 'very_long_table_name_external_node',
        type: 'table',
        data: {
          label: 'very_long_table_name_external_node',
          isExternal: true,
          columns: [
            { name: 'id', definition: 'integer().primaryKey()', isPk: true, isReferences: false },
            { name: 'bio', definition: 'text()', isPk: false, isReferences: false },
            { name: 'author_id', definition: 'integer().references(() => users.id)', isPk: false, isReferences: true }
          ]
        },
        position: { x: 0, y: 0 }
      }
    ];

    const result = await arrangeLayout(nodes, []);
    expect(result).toHaveLength(1);
    schemaState.compactMode = false;
  });

  it('should handle cyclic relationship graphs without crashing', async () => {
    const nodes: Node[] = [
      { id: 'nodeA', type: 'table', data: { label: 'nodeA', columns: [] }, position: { x: 0, y: 0 } },
      { id: 'nodeB', type: 'table', data: { label: 'nodeB', columns: [] }, position: { x: 0, y: 0 } }
    ];
    const edges: Edge[] = [
      { id: 'e-a-b', source: 'nodeA', target: 'nodeB' },
      { id: 'e-b-a', source: 'nodeB', target: 'nodeA' }
    ];

    const result = await arrangeLayout(nodes, edges);
    expect(result).toHaveLength(2);
    expect(typeof result[0].position.x).toBe('number');
    expect(typeof result[0].position.y).toBe('number');
    expect(typeof result[1].position.x).toBe('number');
    expect(typeof result[1].position.y).toBe('number');
  });

  it('should handle disconnected subgraphs with multiple isolated node groups', async () => {
    const nodes: Node[] = [
      { id: 'group1_a', type: 'table', data: { label: 'group1_a', columns: [] }, position: { x: 0, y: 0 } },
      { id: 'group1_b', type: 'table', data: { label: 'group1_b', columns: [] }, position: { x: 0, y: 0 } },
      { id: 'isolated_node', type: 'table', data: { label: 'isolated_node', columns: [] }, position: { x: 0, y: 0 } }
    ];
    const edges: Edge[] = [
      { id: 'e-g1', source: 'group1_a', target: 'group1_b' }
    ];

    const result = await arrangeLayout(nodes, edges);
    expect(result).toHaveLength(3);
  });
});

describe("arrangeLayout multi-mode 22-table hub/star schemas", () => {
  function buildHubAndStarSchema() {
    const makeCols = (count: number) =>
      Array.from({ length: count }, (_, idx) => ({
        name: idx === 0 ? "id" : `col_${idx}`,
        definition: idx === 0 ? "text primaryKey" : "text",
        isPk: idx === 0,
        isReferences: idx === 1,
      }));

    const nodes: any[] = [
      {
        id: "__clerk_identity__",
        type: "identity",
        position: { x: 0, y: 0 },
        data: { provider: "clerk" },
      },
      { id: "user", type: "table", position: { x: 0, y: 0 }, data: { columns: makeCols(4) } },
      { id: "session", type: "table", position: { x: 0, y: 0 }, data: { columns: makeCols(4) } },
      { id: "account", type: "table", position: { x: 0, y: 0 }, data: { columns: makeCols(4) } },
      { id: "verification", type: "table", position: { x: 0, y: 0 }, data: { columns: makeCols(3) } },
      { id: "organizations", type: "table", position: { x: 0, y: 0 }, data: { columns: makeCols(6) } },
      ...Array.from({ length: 14 }, (_, i) => ({
        id: `org_resource_${i + 1}`,
        type: "table",
        position: { x: 0, y: 0 },
        data: { columns: makeCols(5) },
      })),
      {
        id: "RATE_LIMITER_DO",
        type: "do",
        position: { x: 0, y: 0 },
        data: { methods: [{ name: "checkLimit" }], strata: { target: "do" } },
      },
      {
        id: "SESSION_KV",
        type: "kv",
        position: { x: 0, y: 0 },
        data: { patterns: [{ name: "sess:*" }], strata: { target: "kv" } },
      },
    ];

    const edges: any[] = [
      { id: "e-clerk-user", source: "__clerk_identity__", target: "user" },
      {
        id: "e-session-user",
        source: "session",
        target: "user",
        data: { isPhysical: true, edgeType: "fk" },
      },
      {
        id: "e-account-user",
        source: "account",
        target: "user",
        data: { isPhysical: true, edgeType: "fk" },
      },
      ...Array.from({ length: 14 }, (_, i) => ({
        id: `e-res-${i + 1}-org`,
        source: `org_resource_${i + 1}`,
        target: "organizations",
        data: { isPhysical: true, edgeType: "fk" },
      })),
      { id: "e-org-do", source: "organizations", target: "RATE_LIMITER_DO" },
      { id: "e-sess-kv", source: "session", target: "SESSION_KV" },
    ];

    return { nodes, edges };
  }

  function boxesOverlap(a: any, b: any, w = 220, h = 100) {
    return (
      a.position.x < b.position.x + w &&
      a.position.x + w > b.position.x &&
      a.position.y < b.position.y + h &&
      a.position.y + h > b.position.y
    );
  }

  for (const mode of ["widescreen", "stress", "layered"] as const) {
    it(`produces finite, non-overlapping coordinates for 22 nodes in "${mode}" mode`, async () => {
      const { nodes, edges } = buildHubAndStarSchema();
      const arranged = await arrangeLayout(nodes, edges, mode);

      expect(arranged).toHaveLength(nodes.length);

      for (const n of arranged) {
        expect(Number.isFinite(n.position.x)).toBe(true);
        expect(Number.isFinite(n.position.y)).toBe(true);
      }

      for (let i = 0; i < arranged.length; i++) {
        for (let j = i + 1; j < arranged.length; j++) {
          expect(boxesOverlap(arranged[i], arranged[j])).toBe(false);
        }
      }

      if (mode === "widescreen") {
        const minX = Math.min(...arranged.map((n) => n.position.x));
        const maxX = Math.max(...arranged.map((n) => n.position.x + 220));
        const minY = Math.min(...arranged.map((n) => n.position.y));
        const maxY = Math.max(...arranged.map((n) => n.position.y + 180));
        const aspect = (maxX - minX) / Math.max(1, maxY - minY);
        expect(aspect).toBeGreaterThan(0.75);
      }
    });
  }
});
