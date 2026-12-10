import { useState } from 'react'
import { Crud, type Field } from './crud'
import { Loading, Text, ModelPicker, Section, ago, useAiCall, useDefaultModel, useLoad } from '../ui'

const STAGES = ['researching', 'applied', 'recruiter call', 'scheduling', 'phone screen', 'onsite', 'offer', 'negotiating', 'accepted', 'rejected', 'withdrawn', 'on hold']
const companyLink = (name: string, companies: any[] | null) => {
  const c = companies?.find((x) => x.name.toLowerCase() === String(name || '').toLowerCase())
  return c ? <a href={`#/company/${c.id}`}>{name}</a> : name
}

export function Pipeline() {
  const { data: companies } = useLoad<any[]>('companies')
  const fields: Field[] = [
    { k: 'company', label: 'Company', render: (r) => companyLink(r.company, companies) },
    { k: 'role', label: 'Role' },
    { k: 'level', label: 'Level' },
    { k: 'location', label: 'Location / remote' },
    { k: 'recruiter', label: 'Recruiter', list: false },
    { k: 'stage', label: 'Stage', type: 'select', options: STAGES, render: (r) => <span className="pill">{r.stage}</span> },
    { k: 'comp_range', label: 'Comp range' },
    { k: 'fit', label: 'Fit (1-10)', type: 'number' },
    { k: 'odds_target', label: 'Odds of hitting target comp (%)', type: 'number', render: (r) => (r.odds_target == null ? '' : `${r.odds_target}%`) },
    { k: 'next_action', label: 'Next action' },
    { k: 'due_date', label: 'Due', type: 'date', render: (r) => (r.due_date ? <span className={Date.parse(r.due_date) < Date.now() ? 'err' : ''}>{r.due_date}</span> : '') },
    { k: 'notes', label: 'Notes', type: 'long', list: false },
  ]
  return <Crud table="pipeline" title="Pipeline" fields={fields} empty={{ stage: 'researching' }} />
}

export function Contacts() {
  const fields: Field[] = [
    { k: 'name', label: 'Name' },
    { k: 'company', label: 'Company' },
    { k: 'role', label: 'Role' },
    { k: 'kind', label: 'Kind', type: 'select', options: ['recruiter', 'referral', 'hiring manager', 'engineer', 'other'] },
    { k: 'channel', label: 'Channel (email, LinkedIn...)' },
    { k: 'last_contact', label: 'Last contact', type: 'date' },
    { k: 'next_step', label: 'Next step' },
    { k: 'notes', label: 'Notes', type: 'long', list: false },
  ]
  return <Crud table="contacts" title="Contacts" fields={fields} empty={{ kind: 'recruiter' }} />
}

const money = (n: number | null) => (n == null ? '' : `$${Math.round(n / 1000)}k`)

export function Comp() {
  const fields: Field[] = [
    { k: 'company', label: 'Company' },
    { k: 'level', label: 'Level' },
    { k: 'total', label: 'Total / yr', type: 'number', render: (r) => <strong>{money(r.total)}</strong> },
    { k: 'base', label: 'Base', type: 'number', render: (r) => money(r.base) },
    { k: 'stock', label: 'Stock / yr', type: 'number', render: (r) => money(r.stock) },
    { k: 'bonus', label: 'Bonus', type: 'number', render: (r) => money(r.bonus) },
    { k: 'source', label: 'Source', render: (r) => (/^https?:/.test(r.source || '') ? <a href={r.source} target="_blank" rel="noreferrer">link</a> : r.source) },
    { k: 'as_of', label: 'As of' },
    { k: 'notes', label: 'Notes', type: 'long' },
  ]
  return (
    <Crud
      table="comp"
      title="Comp benchmarks"
      fields={fields}
      intro={<p className="muted small">Each figure carries its source and date. Self-reported aggregates are medians for the level, not offers. Check the source before you negotiate.</p>}
    />
  )
}

function Cram({ iv }: { iv: any }) {
  const [model, setModel] = useDefaultModel()
  const call = useAiCall()
  return (
    <Section title={`Cram plan: ${iv.company} ${iv.round || ''}`} right={<ModelPicker value={model} onChange={setModel} />}>
      <p className="small muted">
        {iv.at} ({ago(iv.at)}) · {iv.format}
      </p>
      <button
        className="primary"
        disabled={call.busy}
        onClick={() => call.run({ mode: 'cram', interview_id: iv.id, model, messages: [{ role: 'user', content: `Write my cram plan for the ${iv.company} ${iv.round || 'interview'} on ${iv.at}.` }] })}
      >
        {call.busy ? 'Writing...' : 'Write a cram plan'}
      </button>
      {call.text && <div style={{ marginTop: 10 }}><Text text={call.text} /></div>}
      {call.err && <p className="err">{call.err}</p>}
    </Section>
  )
}

export function Interviews({ q }: { q: URLSearchParams }) {
  const { data: companies } = useLoad<any[]>('companies')
  const { data: rows } = useLoad<any[]>('t/interviews')
  const sel = q.get('id')
  const iv = rows?.find((r) => String(r.id) === sel)
  const fields: Field[] = [
    { k: 'company', label: 'Company', render: (r) => companyLink(r.company, companies) },
    { k: 'round', label: 'Round' },
    { k: 'at', label: 'When', type: 'datetime', render: (r) => `${r.at || ''} ${r.at ? `(${ago(r.at)})` : ''}` },
    { k: 'format', label: 'Format', type: 'select', options: ['remote', 'in person', 'phone'] },
    { k: 'pipeline_id', label: 'Pipeline row id', type: 'number', list: false },
    { k: 'notes', label: 'Notes', type: 'long', list: false },
    { k: 'id', label: 'Prep', form: false, render: (r) => <a href={`#/interviews?id=${r.id}`}>Cram plan</a> },
  ]
  return (
    <div>
      {sel && !rows && <Loading />}
      {iv && <Cram iv={iv} />}
      <Crud table="interviews" title="Interviews" fields={fields} empty={{ format: 'remote' }} />
    </div>
  )
}
