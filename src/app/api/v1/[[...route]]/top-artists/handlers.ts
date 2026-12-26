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

import { Schema } from 'effect';
import { ensureBaseError } from '@/classes/error';
import { topArtists as getTopArtists } from '@/lib/api-integrations/spotify';
import { processGlobal, resetProcessGlobal } from '@/lib/cache/process-global';
import { spotifyArtFor } from '@/lib/images/spotify-art';
import { reportApiFailure } from '@/lib/observability/report';

/**
 * The portrait's slot: an artist is drawn at up to 64 px wherever the site lists one (the
 * /spotify strip). Spotify sizes artist images at 640, 320 and 160 px (not an album's 640, 300
 * and 64), so the pick is the 160 px one: the smallest at least 128 px, sharp on a 2x screen.
 */
const TOP_ARTIST_ART_PX = 64;

const SpotifyImageSchema = Schema.Struct({
  url: Schema.String,
  width: Schema.optional(Schema.NullOr(Schema.Number)),
});

const SpotifyExternalUrlsSchema = Schema.Struct({
  spotify: Schema.String,
});

const SpotifyArtistSchema = Schema.Struct({
  name: Schema.String,
  external_urls: SpotifyExternalUrlsSchema,
  images: Schema.Array(SpotifyImageSchema),
});

const TopArtistSchema = Schema.Struct({
  name: Schema.String,
  url: Schema.String,
  imageUrl: Schema.String,
});

type SpotifyArtist = Schema.Schema.Type<typeof SpotifyArtistSchema>;
export type TopArtist = Schema.Schema.Type<typeof TopArtistSchema>;

const CACHE_DURATION = 24 * 60 * 60 * 1000; // 24 hours
const REPORT_CONTEXT = 'fetching Spotify top artists';
const STATE_NAME = 'spotify.top-artists.cache';

interface TopArtistsState {
  cache: { readonly data: TopArtist[]; readonly timestamp: number } | null;
  inFlight: Promise<TopArtist[]> | null;
}

const sharedState = (): TopArtistsState =>
  processGlobal<TopArtistsState>(STATE_NAME, () => ({ cache: null, inFlight: null }));

/** Forgets the cached top artists and any running refresh. Tests only. */
export function resetTopArtistsCache(): void {
  resetProcessGlobal(STATE_NAME);
}

async function refreshTopArtists(state: TopArtistsState): Promise<TopArtist[]> {
  try {
    const resp = (await getTopArtists()) as unknown as SpotifyArtist[];
    const topArtists: TopArtist[] = resp.map((artist) => ({
      name: artist.name,
      url: artist.external_urls.spotify,
      imageUrl: spotifyArtFor(artist.images, TOP_ARTIST_ART_PX) ?? '',
    }));
    state.cache = { data: topArtists, timestamp: Date.now() };
    return topArtists;
  } catch (error) {
    const failure = ensureBaseError(error, 'spotify:top-artists');
    if (state.cache) {
      reportApiFailure(failure, { context: REPORT_CONTEXT, level: 'warning' });
      return state.cache.data;
    }
    throw failure;
  }
}

export async function fetchTopArtists(): Promise<TopArtist[]> {
  const state = sharedState();
  if (state.cache && Date.now() - state.cache.timestamp <= CACHE_DURATION) {
    return state.cache.data;
  }

  state.inFlight ??= refreshTopArtists(state).finally(() => {
    state.inFlight = null;
  });
  return state.inFlight;
}
