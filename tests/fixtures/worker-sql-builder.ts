export function buildStatement(updateSchema: boolean, columns: string) {
  if (updateSchema) return `ALTER TABLE draft ADD COLUMN ${columns}`;
  return `SELECT ${columns} FROM draft`;
}
