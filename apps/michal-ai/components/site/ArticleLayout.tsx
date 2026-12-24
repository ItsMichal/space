import { HERO_SIZES } from '@/lib/prefetch'
import type { ReactNode } from 'react'
import Link from '@/lib/nav'
import { ArrowUpRight } from 'lucide-react'
import { fullDate } from '@/lib/dates'
import type { GalleryItem, PostLink } from '@/lib/content/types'
import { Zoomable } from '@/components/media/Zoomable'
import { Lightbox } from '@/components/media/Lightbox'
import { Gallery } from '@/components/ui/Gallery'
import { FactRows } from '@/components/ui/FactRows'
import { ReadingToc } from '@/components/ui/ReadingToc'
import { OtherSiteAnchor } from '@/components/content/OtherSiteLink'
import './reading.css'

/** A project link; `other` marks the link to the paired piece on the other site (label is that site's title). Set at render time, never in frontmatter. */
export type LayoutLink = PostLink & { other?: boolean }

type Props = {
  title: string
  description: string
  date: string
  updated?: string
  tags: string[]
  readingMinutes: number
  cover?: string
  coverAlt?: string
  coverFocus?: string
  /** Shown in the cover's place (a project's demo); the cover is its fallback. */
  hero?: ReactNode
  role?: string
  years?: string
  links?: LayoutLink[]
  gallery?: GalleryItem[]
  kind: 'project' | 'article'
  back?: { href: string; label: string; series?: string }
  after?: ReactNode
  children: ReactNode
}

export function ArticleLayout({
  title,
  description,
  date,
  updated,
  tags,
  readingMinutes,
  cover,
  coverAlt,
  coverFocus,
  hero,
  role,
  years,
  links,
  gallery,
  kind,
  back,
  after,
  children,
}: Props) {
  // "Web" is a category, not a stack item: it never leads a spec line.
  const stack = tags.filter((t) => t !== 'Web')
  return (
    <article data-post data-reading-minutes={readingMinutes} className="reading">
      <header className="reading__head">
        {back ? (
          <p className="mb-space-4 font-serif text-small text-ink-muted">
            <Link href={back.href} className="link inline-flex min-h-[44px] items-center">
              {back.label}
            </Link>
          </p>
        ) : null}
        <h1 className="font-display text-title">
          {title}
        </h1>
        {description ? <p className="lede mt-space-6 max-w-[40ch]">{description}</p> : null}
        {/* Posts always have a date; a private page (app/routes/private-page.tsx) may not. */}
        {date ? (
          <p className="mt-space-6 font-serif text-small italic text-ink-muted">
            <time dateTime={date}>{fullDate(date)}</time>
            {updated && updated !== date ? (
              <>
                {' · updated '}
                <time dateTime={updated}>{fullDate(updated)}</time>
              </>
            ) : null}
          </p>
        ) : null}
        {/* The page's end of the card-to-page transition: the card surface opens into this box (CardTransitions). */}
        <span aria-hidden className="reading__surface" />
      </header>
      {hero ? (
        <figure className="hero reading__wide">{hero}</figure>
      ) : cover ? (
        <figure className="hero reading__wide">
          <Zoomable
            src={cover}
            alt={coverAlt ?? ''}
            priority
            focus={coverFocus}
            className="hero__img"
            sizes={HERO_SIZES}
          />
        </figure>
      ) : (
        <div className="h-space-12" />
      )}
      {kind === 'project' && (role || stack.length || links?.length) ? (
        <FactRows
          facts={[
            { label: 'Year', value: years ?? date.slice(0, 4) },
            ...(role ? [{ label: 'Role', value: role }] : []),
            ...(stack.length ? [{ label: 'Stack', value: stack.join(' · ') }] : []),
            ...(links?.length
              ? [
                  {
                    label: 'Links',
                    value: links.map((l) =>
                      l.other ? (
                        <OtherSiteAnchor key={l.href} href={l.href} title={l.label} />
                      ) : (
                        <a key={l.href} href={l.href} target="_blank" rel="noopener noreferrer">
                          {l.label}
                          <ArrowUpRight size={14} strokeWidth={1.5} aria-hidden />
                        </a>
                      )
                    ),
                  },
                ]
              : []),
          ]}
        />
      ) : null}
      {gallery?.length ? (
        <section className="gallery reading__wide" aria-label="Gallery">
          <Gallery
            label="Project images"
            autoplayMs={0}
            slides={gallery.map((g) => ({
              key: g.src,
              caption: g.caption,
              node: <Zoomable src={g.src} alt={g.alt} caption={g.caption} sizes="(min-width: 900px) 760px, 90vw" />,
            }))}
          />
        </section>
      ) : null}
      <div className="prose">{children}</div>
      {/* the end of the article's text: the reading list's End (components/ui/ReadingToc.tsx) */}
      <div id="end" />
      {after}
      <ReadingToc />
      <Lightbox />
    </article>
  )
}
