import type { Comment } from './api';

type TreeEntry = {
  row: Comment;
  depth: number;
  continuing: { level: number; id: number }[];
  hasNextSibling: boolean;
  parentId?: number;
};
type ThreadRow = TreeEntry & { count: number };
export function flattenComments(rows: Comment[], hiddenReplies: Set<number>, collapsed: Set<number>) {
  const ids = new Map(rows.map((row) => [row.uid, row.id]));
  const known = new Set(rows.map((row) => row.id));
  const children = new Map<number, Comment[]>();
  for (const row of rows) {
    const key = row.parent_id ?? (row.parent ? ids.get(row.parent) : undefined);
    const parent = key && key !== row.id && known.has(key) ? key : 0;
    const siblings = children.get(parent) ?? [];
    siblings.push(row);
    children.set(parent, siblings);
  }
  const result: ThreadRow[] = [];
  const stack: TreeEntry[] = (children.get(0) ?? [])
    .map((row) => ({ row, depth: 0, continuing: [], hasNextSibling: false }))
    .reverse();
  const visited = new Set<number>();
  while (stack.length) {
    const item = stack.pop()!;
    if (visited.has(item.row.id)) continue;
    visited.add(item.row.id);
    const replies = children.get(item.row.id) ?? [];
    result.push({ ...item, count: replies.length });
    if (!hiddenReplies.has(item.row.id) && !collapsed.has(item.row.id)) {
      const continuing =
        item.depth > 0 && item.hasNextSibling
          ? [...item.continuing, { level: item.depth - 1, id: item.parentId! }]
          : item.continuing;
      for (let i = replies.length - 1; i >= 0; i--) {
        stack.push({
          row: replies[i],
          depth: item.depth + 1,
          parentId: item.row.id,
          continuing,
          hasNextSibling: i < replies.length - 1,
        });
      }
    }
  }
  return result;
}
