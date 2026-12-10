import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'
import { Home } from './pages/home'
import { Skills } from './pages/skills'
import { Bank, ProblemPage, AddProblem } from './pages/bank'
import { Tutor } from './pages/tutor'
import { Classic } from './pages/classic'
import { AiRound } from './pages/ai-round'
import { Debug } from './pages/debug'
import { Design } from './pages/design'
import { Behavioral } from './pages/behavioral'
import { Companies, Company } from './pages/companies'
import { Pipeline, Contacts, Comp, Interviews } from './pages/jobs'
import { History } from './pages/history'

export type Route = { path: string[]; q: URLSearchParams }
const parseHash = (): Route => {
  const h = location.hash.replace(/^#\/?/, '')
  const [p, qs] = h.split('?')
  return { path: p.split('/').filter(Boolean).map(decodeURIComponent), q: new URLSearchParams(qs || '') }
}

const NAV: [string, [string, string][]][] = [
  ['Castle', [['', 'Floors'], ['skills', 'Skill map']]],
  ['Training', [['tutor', 'Socratic tutor'], ['bank?kind=coding', 'Classic coding'], ['bank?kind=coding&mode=ai', 'AI-assisted round'], ['debug', 'Code comprehension'], ['bank?kind=design', 'System design'], ['behavioral', 'Behavioral'], ['bank', 'Problem bank']]],
  ['Job hunt', [['companies', 'Company prep'], ['pipeline', 'Pipeline'], ['interviews', 'Interviews'], ['contacts', 'Contacts'], ['comp', 'Comp benchmarks']]],
  ['Records', [['history', 'History and export']]],
]

function page(r: Route) {
  const [a, b] = r.path
  switch (a) {
    case undefined: return <Home />
    case 'skills': return <Skills />
    case 'bank': return <Bank q={r.q} />
    case 'add-problem': return <AddProblem />
    case 'problem': return <ProblemPage id={b} />
    case 'tutor': return <Tutor q={r.q} />
    case 'classic': return <Classic id={b} />
    case 'ai': return <AiRound id={b} />
    case 'debug': return <Debug id={b} />
    case 'design': return <Design id={b} />
    case 'behavioral': return <Behavioral q={r.q} />
    case 'companies': return <Companies />
    case 'company': return <Company id={b} />
    case 'pipeline': return <Pipeline />
    case 'contacts': return <Contacts />
    case 'comp': return <Comp />
    case 'interviews': return <Interviews q={r.q} />
    case 'history': return <History />
    default: return <p>Not found. <a href="#/">Back to the castle</a></p>
  }
}

function App() {
  const [r, setR] = useState(parseHash)
  const [open, setOpen] = useState(false)
  const [light, setLight] = useState(() => localStorage.getItem('theme') === 'light')
  useEffect(() => {
    const on = () => {
      setR(parseHash())
      setOpen(false)
      window.scrollTo(0, 0)
    }
    addEventListener('hashchange', on)
    return () => removeEventListener('hashchange', on)
  }, [])
  useEffect(() => {
    document.documentElement.classList.toggle('light', light)
    localStorage.setItem('theme', light ? 'light' : 'dark')
  }, [light])
  const cur = location.hash.replace(/^#\/?/, '')
  // Remount the page when the route changes so timers and editors start fresh.
  const key = location.hash
  return (
    <div className="shell">
      <div className="mobilebar">
        <button onClick={() => setOpen(true)} aria-label="Menu">Menu</button>
        <strong>Aincrad</strong>
      </div>
      <nav className={`nav ${open ? 'open' : ''}`}>
        <div className="row">
          <a className="brand grow" href="#/">
            <img src="/castle.svg" width={26} height={26} alt="" /> Aincrad
          </a>
          {open && <button onClick={() => setOpen(false)}>Close</button>}
        </div>
        {NAV.map(([g, items]) => (
          <div key={g}>
            <div className="group">{g}</div>
            {items.map(([to, label]) => (
              <a key={to} href={`#/${to}`} className={cur === to ? 'on' : ''}>
                {label}
              </a>
            ))}
          </div>
        ))}
        <div className="group">Display</div>
        <a href="#" onClick={(e) => { e.preventDefault(); setLight(!light) }}>{light ? 'Dark mode' : 'Light mode'}</a>
      </nav>
      <main className="main" key={key}>
        {page(r)}
      </main>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
