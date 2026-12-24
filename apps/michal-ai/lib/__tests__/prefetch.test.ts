import { describe, expect, it } from 'vitest'
import { dataUrl, routeFor } from '../prefetch'

const all = [
  { id: 'root', module: 'root.js' },
  { id: 'home', index: true, module: 'home.js' },
  { id: 'projects', path: 'projects', module: 'projects.js' },
  { id: 'post-project', path: 'projects/:slug', module: 'post.js' },
  { id: 'post-child', path: 'projects/:slug/:child', module: 'post.js' },
  { id: 'project-feed', path: 'projects/:slug/feed.xml', module: 'feed.js' },
  { id: 'feed', path: 'feed.xml', module: 'feed.js' },
  { id: 'private', path: 'p/:key', module: 'private.js' },
  { id: 'not-found', path: '*', module: 'nf.js' },
]

describe('prefetch', () => {
  it.each([
    ['/', 'home'],
    ['/projects', 'projects'],
    ['/projects/jia-webapp', 'post-project'],
    ['/projects/a/b', 'post-child'],
  ])('%s renders with %s', (path, id) => expect(routeFor(path, all)?.id).toBe(id))

  it.each(['/p/abcdefghijklmnopqrstuv', '/feed.xml', '/nowhere'])('leaves %s alone', (path) => expect(routeFor(path, all)).toBeUndefined())

  it('asks for the file the router asks for', () => {
    expect(dataUrl('/')).toBe('/_root.data')
    expect(dataUrl('/projects/')).toBe('/projects.data')
  })
})
