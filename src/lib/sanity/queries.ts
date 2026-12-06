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
 * GROQ queries for fetching data from Sanity CMS
 */

/** Shared projection for project, organization and individual-role media. */
const portfolioMediaProjection = `media[]{
  _key, _type, image, alt, title, caption, externalUrl, poster,
  "file": file.asset->{url, mimeType, originalFilename, size},
  "captionsFile": captionsFile.asset->{url, mimeType, originalFilename, size},
  captionsLanguage, captionsLabel
}`;

/**
 * A place's clips, as the media above reads a video. Only each file's URL and type are read, so an
 * upload's original filename never reaches the page.
 */
const placeVideosProjection = `videos[_type == "portfolioVideo"]{
  _key, _type, title, caption, externalUrl, poster,
  "file": file.asset->{url, mimeType},
  "captionsFile": captionsFile.asset->{url, mimeType},
  captionsLanguage, captionsLabel
}`;

/**
 * A multi-repository project's parts and their lead sentence, identical in every project query.
 * The page link stays an id (project._ref, no ->): the page resolves it against the project list
 * it already loads, so an unpublished or deleted project simply gives no link.
 */
const projectSystemProjection = `systemSummary,
    "systemParts": systemParts[]{_key, _type, name, role, repoUrl, "projectId": project._ref, technologies, contribution}`;

/**
 * Fetch all experiences ordered by explicit order then start date (most recent first)
 */
export const experiencesQuery = `
  *[_type == "experience"] | order(order asc, startDate desc) {
    _id,
    _type,
    _createdAt,
    _updatedAt,
    _rev,
    company,
    position,
    employmentType,
    dateNote,
    location,
    startDate,
    endDate,
    current,
    description,
    "responsibilities": coalesce(responsibilities, []),
    "technologies": coalesce(technologies, []),
    ${portfolioMediaProjection},
    subRoles[]{
      _key,
      _type,
      position,
      employmentType,
      startDate,
      endDate,
      "current": coalesce(current, false),
      description,
      responsibilities,
      technologies,
      ${portfolioMediaProjection}
    },
    logo,
    companyUrl,
    order
  }
`;

/**
 * Fetch a single experience by ID
 */
export const experienceByIdQuery = `
  *[_type == "experience" && _id == $id][0] {
    _id,
    _type,
    _createdAt,
    _updatedAt,
    _rev,
    company,
    position,
    employmentType,
    dateNote,
    location,
    startDate,
    endDate,
    current,
    description,
    "responsibilities": coalesce(responsibilities, []),
    "technologies": coalesce(technologies, []),
    ${portfolioMediaProjection},
    subRoles[]{
      _key,
      _type,
      position,
      employmentType,
      startDate,
      endDate,
      "current": coalesce(current, false),
      description,
      responsibilities,
      technologies,
      ${portfolioMediaProjection}
    },
    logo,
    companyUrl,
    order
  }
`;

/**
 * Fetch all projects ordered by featured status and date
 */
export const projectsQuery = `
  *[_type == "project"] | order(featured desc, order asc, startDate desc) {
    _id,
    _type,
    _createdAt,
    _updatedAt,
    _rev,
    title,
    slug,
    description,
    longDescription,
    image,
    images,
    ${portfolioMediaProjection},
    technologies,
    githubUrl,
    ${projectSystemProjection},
    liveUrl,
    featured,
    featuredRank,
    category,
    startDate,
    endDate,
    order,
    status
  }
`;

/**
 * Fetch featured projects only
 */
export const featuredProjectsQuery = `
  *[_type == "project" && featured == true] | order(order asc, startDate desc) {
    _id,
    _type,
    _createdAt,
    _updatedAt,
    _rev,
    title,
    slug,
    description,
    longDescription,
    image,
    images,
    ${portfolioMediaProjection},
    technologies,
    githubUrl,
    ${projectSystemProjection},
    liveUrl,
    featured,
    featuredRank,
    category,
    startDate,
    endDate,
    order,
    status
  }
`;

/**
 * Fetch a single project by slug
 */
export const projectBySlugQuery = `
  *[_type == "project" && slug.current == $slug][0] {
    _id,
    _type,
    _createdAt,
    _updatedAt,
    _rev,
    title,
    slug,
    description,
    longDescription,
    image,
    images,
    ${portfolioMediaProjection},
    technologies,
    githubUrl,
    ${projectSystemProjection},
    liveUrl,
    featured,
    featuredRank,
    category,
    startDate,
    endDate,
    order,
    status
  }
`;

/**
 * Fetch all certifications ordered by issue date
 */
export const certificationsQuery = `
  *[_type == "certification"] | order(order asc, issueDate desc) {
    _id,
    _type,
    _createdAt,
    _updatedAt,
    _rev,
    title,
    issuer,
    issueDate,
    expiryDate,
    credentialId,
    credentialUrl,
    image,
    description,
    skills,
    featured,
    order
  }
`;

/**
 * Fetch a single certification by ID
 */
export const certificationByIdQuery = `
  *[_type == "certification" && _id == $id][0] {
    _id,
    _type,
    _createdAt,
    _updatedAt,
    _rev,
    title,
    issuer,
    issueDate,
    expiryDate,
    credentialId,
    credentialUrl,
    image,
    description,
    skills,
    featured,
    order
  }
`;
/**
 * Fetch all places: dated places newest first, then undated places, each tie broken by `order`.
 * `defined(startDate) desc` is required because GROQ sorts nulls first under `desc`.
 */
export const placesQuery = `
  *[_type == "place"] | order(defined(startDate) desc, startDate desc, order asc) {
    _id,
    _type,
    _createdAt,
    _updatedAt,
    _rev,
    name,
    description,
    category,
    latitude,
    longitude,
    startDate,
    endDate,
    photos,
    ${placeVideosProjection},
    order,
    featured
  }
`;
/**
 * Fetch all presentations ordered by date (most recent first)
 */
export const presentationsQuery = `
  *[_type == "presentation"] | order(order asc, date desc) {
    _id,
    _type,
    _createdAt,
    _updatedAt,
    _rev,
    title,
    description,
    eventName,
    eventUrl,
    date,
    slidesFormat,
    "slidesPdfUrl": slidesPdf.asset->url,
    slidesPdf,
    slidesUrl,
    videoUrl,
    thumbnailImage,
    tags,
    location,
    order
  }
`;
/**
 * Fetch all talks ordered by date (most recent first)
 */
export const talksQuery = `
  *[_type == "talk"] | order(order asc, date desc) {
    _id,
    _type,
    _createdAt,
    _updatedAt,
    _rev,
    title,
    description,
    venue,
    date,
    videoFormat,
    videoUrl,
    slidesFormat,
    "slidesPdfUrl": slidesPdf.asset->url,
    slidesPdf,
    slidesUrl,
    thumbnailImage,
    duration,
    tags,
    order
  }
`;
/**
 * Fetch all articles ordered by published date (most recent first)
 */
export const articlesQuery = `
  *[_type == "article"] | order(order asc, publishedDate desc) {
    _id,
    _type,
    _createdAt,
    _updatedAt,
    _rev,
    title,
    excerpt,
    publication,
    publicationUrl,
    publishedDate,
    coverImage,
    coAuthors,
    tags,
    order
  }
`;
/**
 * Fetch all YouTube videos ordered by published date (most recent first)
 */
export const youtubeVideosQuery = `
  *[_type == "youtubeVideo"] | order(order asc, publishedDate desc) {
    _id,
    _type,
    _createdAt,
    _updatedAt,
    _rev,
    title,
    description,
    videoId,
    publishedDate,
    thumbnail,
    duration,
    tags,
    order
  }
`;

/**
 * The site settings singleton, by its fixed _id; null before it is created. Only the published
 * document matches: a draft's _id is 'drafts.siteSettings'. A field left empty answers null.
 * Only editable home copy is fetched; legacy contact fields no longer drive the site.
 */
export const siteSettingsQuery = `
  *[_type == "siteSettings" && _id == "siteSettings"][0] {
    _id,
    _type,
    location,
    tagline
  }
`;

/**
 * A book, flat: its shelf is named by `shelfId` (the shelf reference's _id), and its cover is the
 * raw image object (asset reference, alt, hotspot, crop), resolved to a CDN URL by the loader.
 */
const bookProjection = `
  _id,
  _type,
  _createdAt,
  _updatedAt,
  _rev,
  title,
  slug,
  spineTitle,
  authors,
  spineAuthor,
  publisher,
  edition,
  year,
  isbn,
  status,
  summary,
  coverImage,
  "shelfId": shelf._ref,
  url,
  topics,
  order
`;

/**
 * All published books, by their order within a shelf and then creation. The bookshelf loader
 * joins them to their shelves and orders them by shelf first.
 */
const booksQuery = `
  *[_type == "book"] | order(order asc, _createdAt asc) {
    ${bookProjection}
  }
`;

/**
 * All published bookshelf sections, by display order. A shelf carries no books: each book names
 * its shelf (`shelfId`), so books are fetched once, by booksQuery.
 */
const bookshelvesQuery = `
  *[_type == "bookshelf"] | order(order asc, _createdAt asc) {
    _id,
    _type,
    _createdAt,
    _updatedAt,
    _rev,
    title,
    slug,
    description,
    order
  }
`;

/**
 * Every book and every shelf in ONE query. GROQ evaluates it against one revision of the dataset,
 * so both lists describe the same moment: a book moved to a newly published shelf always arrives
 * with that shelf. The loaders cache the answer as one entry (getBookshelf, readBookshelf).
 */
export const bookshelfQuery = `{
  "books": ${booksQuery.trim()},
  "shelves": ${bookshelvesQuery.trim()}
}`;
