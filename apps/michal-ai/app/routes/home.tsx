import { useLoaderData, type MetaFunction } from 'react-router'
import { registerImages } from '@/lib/media'
import Home from '../page'

export async function loader() {
  const { headFor, imagesFor, shareFor, slimAll } = await import('@/lib/rr/content.server')
  const { getBlogPosts, getTopLevel } = await import('@/lib/content')
  const { homeWriting, HOME_POSTS } = await import('@/lib/content/layout')
  const { homeMetadata } = await import('@/lib/seo')
  const { profile } = await import('@/content/profile')
  // every card the page shows: one whose image is missing here renders differently in the browser than in the HTML, and React then
  // throws the whole page away and draws it again
  return {
    head: headFor(homeMetadata(), { share: shareFor('/', 'Michał Bodzianowski: creative developer. AI, web and systems.') }),
    images: imagesFor(slimAll([...getTopLevel('project'), ...homeWriting(getBlogPosts()).slice(0, HOME_POSTS)]), [profile.portrait.src]),
  }
}

export const meta: MetaFunction<typeof loader> = ({ data }) => data?.head ?? []

export default function HomeRoute() {
  const { images } = useLoaderData<typeof loader>()
  registerImages(images)
  return <Home />
}
