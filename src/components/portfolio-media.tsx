/**
 * Copyright 2026 Mike Odnis
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import type { CSSProperties, ReactElement } from 'react';
import { FiArrowUpRight } from 'react-icons/fi';
import CdnImage from '@/components/ui/cdn-image';
import { type PortfolioMediaItem, portfolioMediaOf } from '@/hooks/sanity/schemas';
import { urlFor } from '@/lib/sanity/client';

type MediaImage = Extract<PortfolioMediaItem, { _type: 'portfolioPhoto' }>['image'];

/** Building from the asset keeps the full screenshot visible, independent of a Studio crop. */
function imageUrl(image: MediaImage | undefined, width?: number): string | undefined {
  if (!image) return undefined;
  try {
    const builder = urlFor(image.asset).auto('format');
    return (width ? builder.width(width).fit('max') : builder).url();
  } catch {
    return undefined;
  }
}

/** A Sanity image asset id carries the original's size: `image-<hash>-<w>x<h>-<format>`. */
const ASSET_SIZE = /^image-[A-Za-z0-9]+-(\d+)x(\d+)-[a-z0-9]+$/u;
/** The shape a frame takes when its media has no readable size: 16:9. */
const DEFAULT_SIZE = { width: 1280, height: 720 } as const;

interface MediaSize {
  readonly width: number;
  readonly height: number;
}

/** The poster's or photo's own size, from its asset id; 16:9 without one. */
export function mediaSizeOf(image: MediaImage | undefined): MediaSize {
  const match = ASSET_SIZE.exec(image?.asset._ref ?? '');
  const width = Number(match?.[1] ?? 0);
  const height = Number(match?.[2] ?? 0);
  return width > 0 && height > 0 ? { width, height } : DEFAULT_SIZE;
}

/** The frame's shape as a CSS variable, set in the server HTML, so nothing moves on load. */
const frameStyle = ({ width, height }: MediaSize): CSSProperties =>
  ({ '--media-aspect': Math.round((width / height) * 10_000) / 10_000 }) as CSSProperties;

/**
 * Each frame takes its media's own shape, never taller than min(36rem, 75svh): a phone-shaped
 * walkthrough narrows to that height instead of shrinking into a 16:9 box, and a wide one fills
 * the column. Both sides come from the shape, so the box is sized before anything loads.
 */
const FRAME =
  'relative block aspect-(--media-aspect) w-[min(100%,calc(min(36rem,75svh)*var(--media-aspect)))] overflow-hidden rounded-lg border border-hairline bg-surface-1';
const CARD =
  'flex min-w-0 flex-col overflow-hidden rounded-xl border border-hairline bg-surface-1 transition-colors hover:border-hairline-strong';
const STAGE = 'flex flex-1 items-center justify-center bg-canvas p-3 @min-[36rem]/page:p-4';
const FOOTER_SURFACE = 'border-t border-hairline bg-surface-1 px-4 py-4 @min-[36rem]/page:px-5';
const ACTION_LINK =
  'inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-md border border-hairline bg-surface-2 px-3 tile-label text-brand-ink no-underline transition-colors hover:border-brand-rim hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--focus)';

function Preview({ src, alt }: { readonly src: string; readonly alt: string }): ReactElement {
  return (
    <CdnImage
      src={src}
      alt={alt}
      fill
      sizes="(max-width: 640px) 100vw, (max-width: 1200px) 50vw, 640px"
      className="object-contain"
      loading="lazy"
    />
  );
}

/** Native controls work without client JavaScript; full-image and watch links are ordinary anchors. */
function MediaFigure({ item }: { readonly item: PortfolioMediaItem }): ReactElement | null {
  if (item._type === 'portfolioPhoto') {
    const full = imageUrl(item.image);
    const preview = imageUrl(item.image, 1200);
    if (!full || !preview) return null;
    return (
      <figure className={CARD}>
        <div className={STAGE}>
          <a
            href={full}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`${item.alt} — open full image (new tab)`}
            data-media-frame=""
            style={frameStyle(mediaSizeOf(item.image))}
            className={`${FRAME} transition-colors hover:border-brand-rim focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-(--focus)`}
          >
            <Preview src={preview} alt={item.alt} />
          </a>
        </div>
        {item.caption ? (
          <figcaption
            className={`${FOOTER_SURFACE} text-body-sm leading-relaxed text-muted-foreground [overflow-wrap:anywhere]`}
          >
            {item.caption}
          </figcaption>
        ) : null}
      </figure>
    );
  }
  const poster = imageUrl(item.poster, 1200);
  const file = item.file;
  const size = mediaSizeOf(poster ? item.poster : undefined);
  return (
    <figure className={CARD}>
      {file ? (
        <>
          <div className={STAGE}>
            {/* biome-ignore lint/a11y/useMediaCaption: Authored WebVTT is optional for silent walkthroughs and rendered below when supplied. */}
            <video
              aria-label={item.title}
              controls
              playsInline
              preload="none"
              poster={poster}
              width={size.width}
              height={size.height}
              data-media-frame=""
              style={frameStyle(size)}
              className={`${FRAME} h-auto object-contain`}
            >
              <source
                src={file.url}
                type={
                  file.mimeType ??
                  (new URL(file.url).pathname.endsWith('.mp4') ? 'video/mp4' : 'video/webm')
                }
              />
              {item.captionsFile ? (
                <track
                  kind="captions"
                  src={item.captionsFile.url.replace(
                    /^https:\/\/cdn\.sanity\.io\/files\//u,
                    '/assets/sanity-files/',
                  )}
                  srcLang={item.captionsLanguage}
                  label={item.captionsLabel}
                />
              ) : null}
              Your browser does not support inline video. Use the link below to watch it.
            </video>
          </div>
          <figcaption className={`${FOOTER_SURFACE} flex flex-col gap-2.5`}>
            <div className="flex items-center justify-between gap-3">
              <p className="min-w-0 tile-sub font-medium leading-snug text-foreground [overflow-wrap:anywhere]">
                {item.title}
              </p>
              <a
                className={ACTION_LINK}
                href={file.url}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Open video: ${item.title} (new tab)`}
              >
                <span aria-hidden="true">Open</span>
                <FiArrowUpRight className="size-3.5 shrink-0" aria-hidden="true" />
              </a>
            </div>
            {item.caption ? (
              <p className="text-body-sm leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">
                {item.caption}
              </p>
            ) : null}
          </figcaption>
        </>
      ) : (
        <>
          <a
            className="group flex flex-1 flex-col text-foreground no-underline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-(--focus)"
            href={item.externalUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Watch: ${item.title} (new tab)`}
          >
            {poster ? (
              <span className={STAGE}>
                <span
                  data-media-frame=""
                  style={frameStyle(size)}
                  className={`${FRAME} transition-colors group-hover:border-brand-rim`}
                >
                  <Preview src={poster} alt="" />
                </span>
              </span>
            ) : null}
            <span className={`${FOOTER_SURFACE} flex items-center justify-between gap-3`}>
              <span className="min-w-0 tile-sub font-medium leading-snug text-foreground [overflow-wrap:anywhere]">
                {item.title}
              </span>
              <span
                aria-hidden="true"
                className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-md border border-hairline bg-surface-2 px-3 tile-label text-brand-ink transition-colors group-hover:border-brand-rim group-hover:text-foreground"
              >
                <span>Watch</span>
                <FiArrowUpRight className="size-3.5 shrink-0" />
              </span>
            </span>
          </a>
          {item.caption ? (
            <figcaption className="border-t border-hairline bg-surface-1 px-4 py-3 text-body-sm leading-relaxed text-muted-foreground [overflow-wrap:anywhere] @min-[36rem]/page:px-5">
              {item.caption}
            </figcaption>
          ) : null}
        </>
      )}
    </figure>
  );
}

export interface PortfolioMediaProps {
  readonly id: string;
  readonly media?: readonly PortfolioMediaItem[] | null;
  readonly title?: string;
  readonly headingLevel?: 2 | 4;
}

/** An optional server-rendered detail section. Invalid entries cannot break their owner. */
export function PortfolioMedia({
  id,
  media,
  title = 'Photos and videos',
  headingLevel = 2,
}: PortfolioMediaProps): ReactElement | null {
  const items = portfolioMediaOf(media);
  if (items.length === 0) return null;
  const Heading = headingLevel === 4 ? 'h4' : 'h2';
  const gridClass =
    items.length === 1
      ? 'grid min-w-0 grid-cols-1 gap-6'
      : 'grid min-w-0 grid-cols-1 gap-6 @min-[48rem]/page:grid-cols-2';
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      data-portfolio-media=""
      className="flex min-w-0 flex-col gap-5"
    >
      <div className="flex items-baseline justify-between gap-4 border-b border-hairline-strong pb-2.5">
        <Heading id={`${id}-title`} className="tile-title text-foreground">
          {title}
        </Heading>
        <span className="tile-meta text-faint">
          {items.length} {items.length === 1 ? 'item' : 'items'}
        </span>
      </div>
      <div className={gridClass}>
        {items.map((item) => (
          <MediaFigure key={item._key} item={item} />
        ))}
      </div>
    </section>
  );
}
