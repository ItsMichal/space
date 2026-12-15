import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'
import { api } from './api'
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
import { AttemptLog } from './pages/log'
import { Settings } from './pages/settings'
import { CostGate } from './ui'

export type Route = { path: string[]; q: URLSearchParams }
const parseHash = (): Route => {
  const h = location.hash.replace(/^#\/?/, '')
  const [p, qs] = h.split('?')
  return { path: p.split('/').filter(Boolean).map(decodeURIComponent), q: new URLSearchParams(qs || '') }
}

// AoC-style header: a glowing title per line, then [bracketed] links.
const NAV: [string, string, [string, string][]][] = [
  ['', 'Aincrad', [['', 'Castle'], ['skills', 'Skills'], ['bank', 'Bank'], ['history', 'Log'], ['settings', 'Settings']]],
  ['~/', 'train', [['tutor', 'Tutor'], ['bank?kind=coding', 'Classic'], ['bank?kind=coding&mode=ai', 'AI round'], ['debug', 'Debug'], ['bank?kind=design', 'Design'], ['behavioral', 'Behavioral']]],
  ['~/', 'jobs', [['pipeline', 'Pipeline'], ['interviews', 'Interviews'], ['companies', 'Companies'], ['contacts', 'Contacts'], ['comp', 'Comp']]],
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
    case 'log': return <AttemptLog id={Number(b)} />
    case 'settings': return <Settings />
    default: return <p>Not found. <a href="#/">Back to the castle</a></p>
  }
}

function App() {
  const [r, setR] = useState(parseHash)
  const [floor, setFloor] = useState<number | null>(null)
  useEffect(() => {
    const on = () => {
      setR(parseHash())
      window.scrollTo(0, 0)
    }
    addEventListener('hashchange', on)
    api<any>('state').then((s) => setFloor(s.floors.floor), () => {})
    return () => removeEventListener('hashchange', on)
  }, [])
  const cur = location.hash.replace(/^#\/?/, '')
  // Remount the page when the route changes so timers and editors start fresh.
  const key = location.hash
  return (
    <>
      <header className="top">
        {NAV.map(([wrap, title, items], i) => (
          <div className="line" key={title}>
            <span className="title">
              {wrap && <span className="wrap">{wrap}</span>}
              {i === 0 ? <a href="#/">{title}</a> : <span className="glow">{title}</span>}
            </span>
            <nav>
              {items.map(([to, label]) => (
                <a key={to} href={`#/${to}`} className={cur === to ? 'on' : ''}>
                  {label}
                </a>
              ))}
            </nav>
            {i === 0 && floor !== null && <span className="stars" title="Floors cleared">{floor}*</span>}
          </div>
        ))}
      </header>
      <main className="main" key={key}>
        {page(r)}
      </main>
      <CostGate />
    </>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
