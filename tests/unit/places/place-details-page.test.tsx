/**
 * Copyright 2025 Mike Odnis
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

/**
 * @file /places/[placeId] renders on the server: an unknown id answers a real 404 (notFound()),
 * the place's summary and photos come from the loaders, and the metadata names the place.
 */

import { fireEvent, render, screen, within } from '@testing-library/react';
import type { Metadata } from 'next';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Place } from '@/hooks/sanity/schemas';
import { makePlace } from '../../fixtures/sanity-docs';

const FULL_DESCRIPTION =
  'A description long enough that the list card cuts it off, so this page is where it can be read in full.';
const NOT_FOUND_DIGEST = 'NEXT_HTTP_ERROR_FALLBACK;404';
const SITE = 'https://mikeodnis.dev';
const MAX_DESCRIPTION_LENGTH = 160;

const h = vi.hoisted(() => {
  // app.url is read from this variable when the constants module loads.
  vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://mikeodnis.dev');
  return {
    loadPlaceById: vi.fn<(id: string) => Promise<unknown>>(),
    reportApiFailure: vi.fn((_error: unknown, _report: unknown) => true),
  };
});

// t3-env validates on import; these tests need no real configuration.
vi.mock('@/env', () => {
  const env = new Proxy({} as Record<string, unknown>, {
    get: (_target, key) => (key === 'NODE_ENV' ? 'test' : undefined),
  });
  return { env, default: env };
});
vi.mock('@/lib/sanity/loaders', () => ({ loadPlaceById: h.loadPlaceById }));
vi.mock('@/lib/observability/report', () => ({ reportApiFailure: h.reportApiFailure }));
// The real URL builder, so the tests see the URLs the page actually requests.
vi.mock('@/lib/sanity/client', async () => {
  const { createImageUrlBuilder } = await import('@sanity/image-url');
  const builder = createImageUrlBuilder({ projectId: 'test', dataset: 'test' });
  return { urlFor: (source: Parameters<typeof builder.image>[0]) => builder.image(source) };
});

import { usablePhotos } from '@/app/(routes)/(main)/(personal)/places/_lib/place-photo-urls';
import PlacePage, {
  generateMetadata,
} from '@/app/(routes)/(main)/(personal)/places/[placeId]/page';

const image = (key: string, ref: string, caption?: string, alt?: string) => ({
  _type: 'image' as const,
  _key: key,
  asset: { _ref: ref, _type: 'reference' as const },
  ...(caption && { caption }),
  ...(alt && { alt }),
});

const quietPlace = makePlace({
  name: 'Quiet Place',
  description: FULL_DESCRIPTION,
  category: 'Conference',
  latitude: 40.75,
  longitude: -73.99,
  photos: null,
});

const photographedPlace = makePlace({
  name: 'Photographed Place',
  description: FULL_DESCRIPTION,
  category: 'Hackathon',
  photos: [
    // A portrait first: the viewer must not crop it to the frame's shape.
    image('a', 'image-a-3000x4000-jpg'),
    image('b', 'image-b-1600x1200-jpg', 'The stage before the keynote'),
  ],
});

/** Photos with Studio's Alternative Text: with a caption, alone, and blank (counted as none). */
const describedPlace = makePlace({
  name: 'Described Place',
  description: FULL_DESCRIPTION,
  category: 'Hackathon',
  photos: [
    image('c', 'image-c-1600x1200-jpg', 'Demo day', 'Two people at a laptop on a demo table'),
    image('d', 'image-d-1600x1200-jpg', undefined, 'A robot arm sorting blocks'),
    image('e', 'image-e-1600x1200-jpg', 'The judges', '   '),
  ],
});

const CLIP_URL = `https://cdn.sanity.io/files/test/test/${'b'.repeat(40)}.mp4`;
const clip = {
  _key: 'clip',
  _type: 'portfolioVideo' as const,
  title: 'Walking into the keynote hall',
  file: { url: CLIP_URL, mimeType: 'video/mp4' },
};

/** Photos and a clip: the clip plays under the viewer. */
const filmedPlace = makePlace({
  name: 'Filmed Place',
  description: FULL_DESCRIPTION,
  category: 'Conference',
  photos: [image('f', 'image-f-1600x1200-jpg')],
  videos: [clip],
});

/** A clip and no photos: the clip stands in for the empty state. */
const clipOnlyPlace = makePlace({
  name: 'Clip Only Place',
  description: FULL_DESCRIPTION,
  category: 'Conference',
  photos: null,
  videos: [clip],
});

const PLACES: readonly Place[] = [
  quietPlace,
  photographedPlace,
  describedPlace,
  filmedPlace,
  clipOnlyPlace,
];

const paramsOf = (placeId: string) => ({ params: Promise.resolve({ placeId }) });

async function renderPage(placeId: string) {
  render(await PlacePage(paramsOf(placeId)));
}

/** The decoded src of the image named `name`. */
const imageSrc = (name: string): string =>
  decodeURIComponent(screen.getByRole('img', { name }).getAttribute('src') ?? '');

const ogUrlOf = (metadata: Metadata): unknown =>
  (metadata.openGraph as { url?: unknown } | undefined)?.url;

const ogImageUrlOf = (metadata: Metadata): string => {
  const images = metadata.openGraph?.images;
  const [first] = Array.isArray(images) ? images : [images];
  return String((first as { url?: unknown } | undefined)?.url ?? '');
};

const titleOf = (metadata: Metadata): unknown =>
  (metadata.title as { default?: unknown } | null | undefined)?.default;

afterAll(() => {
  vi.unstubAllEnvs();
});

beforeEach(() => {
  h.reportApiFailure.mockClear();
  h.loadPlaceById.mockReset();
  h.loadPlaceById.mockImplementation(
    async (id: string) => PLACES.find((place) => place._id === id) ?? null,
  );
});

describe('place page', () => {
  it('answers 404 for an unknown place, instead of a "not found" card served with a 200', async () => {
    await expect(PlacePage(paramsOf('__nope__'))).rejects.toMatchObject({
      digest: NOT_FOUND_DIGEST,
    });
    expect(h.loadPlaceById).toHaveBeenCalledWith('__nope__');
  });

  it('lets a Sanity outage reach the error boundary', async () => {
    const outage = new Error('sanity is down');
    h.loadPlaceById.mockRejectedValue(outage);

    await expect(PlacePage(paramsOf(quietPlace._id))).rejects.toBe(outage);
  });

  describe('past visits only (the owner’s opsec rule)', () => {
    // 13:00 ET on Nov 10, 2026: Nov 9 is over, Nov 10 is not.
    const NOW = Date.UTC(2026, 10, 10, 18, 0);
    const notOverYet = [
      ['a visit today', makePlace({ name: 'Today', startDate: '2026-11-10' })],
      ['a visit to come', makePlace({ name: 'Soon', startDate: '2026-12-01' })],
      ['an undated place', makePlace({ name: 'Undated', startDate: null })],
    ] as const;

    afterEach(() => {
      vi.useRealTimers();
    });

    it.each(notOverYet)('answers 404 for %s, as for an unknown id', async (_label, place) => {
      vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
      h.loadPlaceById.mockResolvedValue(place);

      await expect(PlacePage(paramsOf(place._id))).rejects.toMatchObject({
        digest: NOT_FOUND_DIGEST,
      });
    });

    it.each(notOverYet)('names nothing in the metadata for %s', async (_label, place) => {
      vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
      h.loadPlaceById.mockResolvedValue(place);

      const metadata = await generateMetadata(paramsOf(place._id));

      expect(titleOf(metadata)).toBe('404');
      expect(ogUrlOf(metadata)).toBeUndefined();
      expect(JSON.stringify(metadata)).not.toContain(place.name);
    });
  });

  it('shows a place without photos in full, with an empty state instead of the viewer', async () => {
    await renderPage(quietPlace._id);

    expect(screen.getByRole('heading', { level: 1, name: 'Quiet Place' })).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByText(FULL_DESCRIPTION)).toBeInTheDocument();
    expect(screen.getByText('Conference')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'No photos yet' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open in Google Maps' })).toHaveAttribute(
      'href',
      'https://maps.google.com/?q=40.75,-73.99',
    );
    expect(screen.getByRole('link', { name: 'Back to Places' })).toHaveAttribute('href', '/places');
    expect(screen.queryByRole('link', { name: /Close/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/^Photo \d+ of \d+$/)).not.toBeInTheDocument();
  });
});

describe('place photo viewer', () => {
  it('shows the photos under the same header, the portrait whole', async () => {
    await renderPage(photographedPlace._id);

    expect(
      screen.getByRole('heading', { level: 1, name: 'Photographed Place' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Hackathon')).toBeInTheDocument();
    expect(screen.getByText('Photo 1 of 2')).toBeInTheDocument();
    // The portrait is requested whole: fit=max, sized by height, with no aspect-ratio crop.
    const src = imageSrc('Photo of Photographed Place');
    expect(src).toContain('fit=max');
    expect(src).toContain('h=1200');
    expect(src).not.toContain('rect=');
    const back = screen.getByRole('link', { name: 'Back to Places' });
    expect(back).toHaveAttribute('href', '/places');
    expect(back.closest('header')).toContainElement(screen.getByRole('heading', { level: 1 }));
    expect(screen.queryByRole('link', { name: /Close/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'No photos yet' })).not.toBeInTheDocument();
  });

  it('moves to another photo from the strip, and shows that photo and its caption', async () => {
    await renderPage(photographedPlace._id);
    const strip = screen.getByRole('toolbar', { name: 'Photos of Photographed Place' });

    fireEvent.click(
      within(strip).getByRole('button', { name: 'Photo 2 of 2: The stage before the keynote' }),
    );

    expect(screen.getByText('Photo 2 of 2')).toBeInTheDocument();
    // The landscape fills the width instead.
    expect(imageSrc('The stage before the keynote')).toContain('w=1600');
    expect(screen.getByText('The stage before the keynote', { selector: 'p' })).toBeInTheDocument();

    fireEvent.click(within(strip).getByRole('button', { name: 'Photo 1 of 2' }));

    expect(screen.getByText('Photo 1 of 2')).toBeInTheDocument();
  });

  // Audit 2026-11-20 #6 (WCAG 1.1.1): Studio's Alternative Text says what each photo shows.
  it("describes each photo by its alt text, else its caption, else the place's name", async () => {
    await renderPage(describedPlace._id);
    const strip = screen.getByRole('toolbar', { name: 'Photos of Described Place' });

    expect(
      screen.getByRole('img', { name: 'Two people at a laptop on a demo table' }),
    ).toBeInTheDocument();
    // The caption is still shown under the photo.
    expect(screen.getByText('Demo day', { selector: 'p' })).toBeInTheDocument();

    fireEvent.click(within(strip).getByRole('button', { name: /^Photo 2 of 3/ }));
    expect(screen.getByRole('img', { name: 'A robot arm sorting blocks' })).toBeInTheDocument();

    fireEvent.click(within(strip).getByRole('button', { name: /^Photo 3 of 3/ }));
    expect(screen.getByRole('img', { name: 'The judges' })).toBeInTheDocument();
  });

  // The strip uses the same words, so a photo reads as it does on /places/photos.
  it('names each strip thumbnail by its alt text, else its caption', async () => {
    await renderPage(describedPlace._id);
    const strip = screen.getByRole('toolbar', { name: 'Photos of Described Place' });

    expect(
      within(strip)
        .getAllByRole('button')
        .map((button) => button.getAttribute('aria-label')),
    ).toEqual([
      'Photo 1 of 3: Two people at a laptop on a demo table',
      'Photo 2 of 3: A robot arm sorting blocks',
      'Photo 3 of 3: The judges',
    ]);
  });

  it("draws each photo's strip thumbnail as a 320 x 240 crop in the best format", async () => {
    await renderPage(photographedPlace._id);
    const strip = screen.getByRole('toolbar', { name: 'Photos of Photographed Place' });

    // Responsive candidates now point directly at Sanity.
    const sources = within(strip)
      .getAllByRole('button')
      .map((button) => {
        const optimised = new URL(button.querySelector('img')?.getAttribute('src') ?? '', SITE);
        return optimised;
      });

    expect(sources.map((source) => source.pathname)).toEqual([
      '/images/test/test/a-3000x4000.jpg',
      '/images/test/test/b-1600x1200.jpg',
    ]);
    for (const { searchParams } of sources) {
      expect(searchParams.get('w')).toBe('320');
      expect(searchParams.get('h')).toBe('240');
      expect(searchParams.get('fit')).toBe('crop');
      expect(searchParams.get('auto')).toBe('format');
    }
  });

  it('leaves out a photo the URL builder cannot read, as the card count does', async () => {
    const place = makePlace({
      name: 'Partly Broken Place',
      photos: [image('good', 'image-good-1600x1200-jpg'), image('bad', 'image-x')],
    });
    h.loadPlaceById.mockResolvedValue(place);

    await renderPage(place._id);

    // The card counts one photo, so the viewer shows one: no counter and no strip.
    expect(usablePhotos(place)).toHaveLength(1);
    expect(screen.getAllByRole('img', { name: 'Photo of Partly Broken Place' })).toHaveLength(1);
    expect(imageSrc('Photo of Partly Broken Place')).toContain('/good-1600x1200.jpg');
    expect(screen.queryByText(/^Photo \d+ of \d+$/)).not.toBeInTheDocument();
    expect(screen.queryByRole('toolbar')).not.toBeInTheDocument();
  });

  // A button at an end is aria-disabled rather than disabled, so it keeps keyboard focus.
  it('provides bounded previous/next navigation alongside the thumbnail strip', async () => {
    await renderPage(photographedPlace._id);
    const previous = screen.getByRole('button', { name: 'Previous photo' });
    const next = screen.getByRole('button', { name: 'Next photo' });
    expect(previous).toHaveAttribute('aria-disabled', 'true');
    expect(next).not.toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(next);
    expect(screen.getByText('Photo 2 of 2')).toBeInTheDocument();
    expect(next).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(previous);
    expect(screen.getByText('Photo 1 of 2')).toBeInTheDocument();
  });

  it('zooms in and back out, within its limits', async () => {
    await renderPage(photographedPlace._id);
    const zoomIn = screen.getByRole('button', { name: 'Zoom in' });
    const zoomOut = screen.getByRole('button', { name: 'Zoom out' });

    expect(screen.getByText('100%')).toBeInTheDocument();
    expect(zoomOut).toHaveAttribute('aria-disabled', 'true');

    fireEvent.click(zoomIn);
    expect(screen.getByText('120%')).toBeInTheDocument();
    expect(zoomOut).not.toHaveAttribute('aria-disabled', 'true');

    fireEvent.click(zoomOut);
    expect(screen.getByText('100%')).toBeInTheDocument();
    expect(zoomOut).toHaveAttribute('aria-disabled', 'true');

    for (let step = 0; step < 15; step += 1) fireEvent.click(zoomIn);
    expect(screen.getByText('300%')).toBeInTheDocument();
    expect(zoomIn).toHaveAttribute('aria-disabled', 'true');
  });
});

describe('place page metadata', () => {
  it("is the place's own: its name, its URL and its first photo", async () => {
    const metadata = await generateMetadata(paramsOf(photographedPlace._id));

    expect(titleOf(metadata)).toBe('Photographed Place');
    expect(metadata.description).toBe(FULL_DESCRIPTION);
    expect(ogUrlOf(metadata)).toBe(`${SITE}/places/${photographedPlace._id}`);
    const preview = decodeURIComponent(ogImageUrlOf(metadata));
    expect(preview).toContain('/a-3000x4000.jpg');
    expect(preview).toContain('w=1200');
    expect(preview).toContain('h=630');
  });

  it('uses the generated preview card for a place without photos', async () => {
    const metadata = await generateMetadata(paramsOf(quietPlace._id));

    expect(ogImageUrlOf(metadata)).toMatch(/^\/api\/og\?title=Quiet%20Place&/);
  });

  it('cuts a long description at a word boundary, within 160 characters', async () => {
    const words = Array.from({ length: 80 }, (_, i) => `word${i}`);
    const long = words.join(' ');
    expect(long.length).toBeGreaterThan(400);
    const place = makePlace({ name: 'Wordy Place', description: long });
    h.loadPlaceById.mockResolvedValue(place);

    const { description } = await generateMetadata(paramsOf(place._id));

    expect(description).toBeTypeOf('string');
    const text = description as string;
    expect(text.length).toBeLessThanOrEqual(MAX_DESCRIPTION_LENGTH);
    expect(text.endsWith('…')).toBe(true);
    const kept = text.slice(0, -1).split(' ');
    // Every word kept is whole, and as many as fit are kept.
    expect(kept).toEqual(words.slice(0, kept.length));
    expect(`${kept.join(' ')} ${words[kept.length]}…`.length).toBeGreaterThan(
      MAX_DESCRIPTION_LENGTH,
    );
  });

  it('says "404" for an unknown id, without og:url or a report', async () => {
    const metadata = await generateMetadata(paramsOf('__nope__'));

    expect(titleOf(metadata)).toBe('404');
    expect(ogUrlOf(metadata)).toBeUndefined();
    expect(h.reportApiFailure).not.toHaveBeenCalled();
  });

  it('keeps generic metadata and its URL during an outage, and reports it as a warning', async () => {
    const outage = new Error('sanity is down');
    h.loadPlaceById.mockRejectedValue(outage);

    const metadata = await generateMetadata(paramsOf('some-place'));

    expect(titleOf(metadata)).toBe('Places');
    expect(ogUrlOf(metadata)).toBe(`${SITE}/places/some-place`);
    expect(h.reportApiFailure).toHaveBeenCalledTimes(1);
    expect(h.reportApiFailure).toHaveBeenCalledWith(outage, {
      context: 'build place page metadata',
      level: 'warning',
    });
  });
});

describe('place videos', () => {
  const videoNamed = (name: string): HTMLVideoElement => {
    const video = screen.getByLabelText(name);
    expect(video.tagName).toBe('VIDEO');
    return video as HTMLVideoElement;
  };

  it('plays each clip under the photo viewer, from its file, without autoplay', async () => {
    await renderPage(filmedPlace._id);

    const viewer = document.querySelector('[data-place-photo-viewer]');
    const section = screen.getByRole('region', { name: 'Videos' });
    expect(viewer).not.toBeNull();
    // The clips come after the viewer, in reading order as on screen.
    expect(viewer?.compareDocumentPosition(section)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    const video = within(section).getByLabelText('Walking into the keynote hall');
    expect(video).toBe(videoNamed('Walking into the keynote hall'));
    expect(video.querySelector('source')?.getAttribute('src')).toBe(CLIP_URL);
    expect(video.querySelector('source')?.getAttribute('type')).toBe('video/mp4');
    expect(video).toHaveAttribute('controls');
    expect(video).toHaveAttribute('preload', 'none');
    expect(video).not.toHaveAttribute('autoplay');
  });

  it('shows a place with clips and no photos without the empty state or the viewer', async () => {
    await renderPage(clipOnlyPlace._id);

    expect(videoNamed('Walking into the keynote hall')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'No photos yet' })).not.toBeInTheDocument();
    expect(document.querySelector('[data-place-photo-viewer]')).toBeNull();
  });

  it('adds no Videos section to a place without clips', async () => {
    await renderPage(photographedPlace._id);

    expect(screen.queryByRole('region', { name: 'Videos' })).not.toBeInTheDocument();
    expect(document.querySelector('video')).toBeNull();
  });
});
