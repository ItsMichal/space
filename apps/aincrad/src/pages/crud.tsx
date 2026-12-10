// A small editable table over /api/t/:table, used by the job hub pages.
import { useState, type ReactNode } from 'react'
import { del, post, put } from '../api'
import { Loading, useLoad } from '../ui'

export type Field = { k: string; label: string; type?: 'text' | 'number' | 'date' | 'datetime' | 'select' | 'long'; options?: string[]; list?: boolean; form?: boolean; render?: (row: any) => ReactNode }

export function Crud({ table, fields, empty, title, intro, filter }: { table: string; fields: Field[]; empty?: Record<string, unknown>; title: string; intro?: ReactNode; filter?: (r: any) => boolean }) {
  const { data, error, reload } = useLoad<any[]>(`t/${table}`)
  const [edit, setEdit] = useState<any>(null)
  const [err, setErr] = useState<string | null>(null)
  if (!data) return <Loading error={error} />
  const rows = filter ? data.filter(filter) : data
  const shown = fields.filter((f) => f.list !== false)
  const editable = fields.filter((f) => f.form !== false)

  async function save() {
    try {
      const body = Object.fromEntries(editable.map((f) => [f.k, edit[f.k] ?? '']))
      if (edit.id) await put(`t/${table}/${edit.id}`, body)
      else await post(`t/${table}`, body)
      setEdit(null)
      setErr(null)
      reload()
    } catch (e: any) {
      setErr(e.message)
    }
  }
  async function remove() {
    if (!confirm('Delete this row?')) return
    await del(`t/${table}/${edit.id}`)
    setEdit(null)
    reload()
  }

  return (
    <div>
      <div className="row">
        <h1 className="grow">{title}</h1>
        <button className="primary" onClick={() => setEdit({ ...empty })}>
          Add
        </button>
      </div>
      {intro}
      {edit && (
        <div className="card">
          <div className="grid2">
            {editable.map((f) => (
              <label key={f.k} style={f.type === 'long' ? { gridColumn: '1 / -1' } : undefined}>
                {f.label}
                {f.type === 'select' ? (
                  <select value={edit[f.k] ?? ''} onChange={(e) => setEdit({ ...edit, [f.k]: e.target.value })}>
                    <option value=""></option>
                    {f.options!.map((o) => (
                      <option key={o}>{o}</option>
                    ))}
                  </select>
                ) : f.type === 'long' ? (
                  <textarea value={edit[f.k] ?? ''} onChange={(e) => setEdit({ ...edit, [f.k]: e.target.value })} />
                ) : (
                  <input
                    type={f.type === 'datetime' ? 'datetime-local' : f.type || 'text'}
                    value={edit[f.k] ?? ''}
                    onChange={(e) => setEdit({ ...edit, [f.k]: f.type === 'number' && e.target.value !== '' ? Number(e.target.value) : e.target.value })}
                  />
                )}
              </label>
            ))}
          </div>
          {err && <p className="err">{err}</p>}
          <div className="row">
            <button className="primary" onClick={save}>
              Save
            </button>
            <button onClick={() => setEdit(null)}>Cancel</button>
            {edit.id && (
              <button className="danger" onClick={remove}>
                Delete
              </button>
            )}
          </div>
        </div>
      )}
      <div className="card tablewrap">
        {rows.length === 0 ? (
          <p className="muted">Nothing here yet.</p>
        ) : (
          <table>
            <thead>
              <tr>
                {shown.map((f) => (
                  <th key={f.k}>{f.label}</th>
                ))}
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  {shown.map((f) => (
                    <td key={f.k} className={f.type === 'long' ? 'small' : ''}>
                      {f.render ? f.render(r) : String(r[f.k] ?? '')}
                    </td>
                  ))}
                  <td>
                    <button onClick={() => setEdit(r)}>Edit</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
