// Migration files are bundled as text (wrangler.jsonc rules) so the Worker can apply them itself.
declare module '*.sql' {
  const sql: string
  export default sql
}
