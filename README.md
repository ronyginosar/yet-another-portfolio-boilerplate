# Yet Another Portfolio Boilerplate

This is yet another portfolio boilerplate which aggregates content from multiple data sources like Behance, Github, Medium, etc. and provides it as a backend to the frontend. It uses Vercel's edge functions and CDN to cache the data source responses to provide with a highly SEO optimized portfolio website.

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fshakedlokits%2Fyet-another-portfolio-boilerplate%2Ftree%2Fmaster)

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
```

> Note: You should provide your user names for the different data providers in the `.env.local` file.

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

To check what every data source returns before you build a design, open [http://localhost:3000/dev/data-preview](http://localhost:3000/dev/data-preview). It is development-only and returns 404 in production builds.

You can start editing the page by modifying `app/page.tsx`, a Server Component that loads the data sources with `loadPortfolioData()`.

## Resume from LinkedIn (`content/resume.json`)

`lib/resume.ts` reads `content/resume.json` (a subset of the [JSON Resume](https://jsonresume.org/schema) format, typed in `lib/resume-types.ts`) and passes it to the page as `resume`.

**`content/resume.json` is the source of truth**: edit it by hand (e.g. add publications or reword a summary). The sync script only *proposes* changes from LinkedIn, and you accept or skip each one. It runs **locally only**:

```bash
# Recommended: LinkedIn profile → "More"/"Resources" → "Save to PDF"
npm run linkedin:sync -- --from-pdf ~/Downloads/Profile.pdf

# Alternative: the full "Download your data" archive (unzipped, outside the repo)
npm run linkedin:sync -- --from-export ~/Downloads/linkedin-export
```

The first run creates the file. Later runs list the differences (`--report` lists only; `--accept-all` takes all) and ask about each one: `y` accept, `n` skip, `a` accept all remaining, `q` stop. Hand-added fields are never cleared. Entries are only proposed for removal in sections the source fully covers: the PDF covers work, education and languages; its skills are only LinkedIn's "Top Skills".

The PDF parser (`scripts/linkedin/linkedin-pdf-reader.ts`) depends on LinkedIn's current PDF layout (two columns, font sizes per line type); adjust its constants if LinkedIn changes the template. Email addresses and phone numbers are never imported. A DMA API mode also exists (`npm run linkedin:sync` with `LINKEDIN_CLIENT_ID`/`LINKEDIN_CLIENT_SECRET`) but LinkedIn only offers it to some EEA accounts.

## Research from OpenAlex (`content/research.json`)

Set `OPENALEX_AUTHOR_ID` (your author ID from [openalex.org](https://openalex.org), e.g. `A5009182621`) in `.env.local` and on your host. The page then receives `research.items`: your papers from OpenAlex merged with `content/research.json`, refreshed with the other sources (daily).

**Only papers listed in `content/research.json` are shown** (with or without an image; `"hidden": true` keeps one off), so nothing OpenAlex attributes to you appears unreviewed. Fields set in the file override OpenAlex's. Entries without `openalexId`/`doi` are manual papers and need their own `title` (and `year` when published), plus `authors`, `venue`, `abstract` as needed.

- `status`: `"published"` (default), `"under-review"` or `"wip"`. Every status is included in `research.items`; the page decides how to group them. Unpublished work is usually a manual entry.
- `behanceProjectUrl`: a Behance project (`https://www.behance.net/gallery/<id>/…` or just the ID) whose cover becomes the image, using the original, uncropped upload (`/projects/source/`). Any public project works: the feed's 12 newest cost no extra requests; for an older one the site reads its cover from Behance's embed page (`behance.net/embed/project/<id>`), one request per refresh. Unpublished projects can't be read; use a local `image` for those. A local `image` takes precedence. The title match below only covers the feed's 12.
- Automatic match: with neither `image` nor `behanceProjectUrl`, the cover of the Behance project whose title matches the paper's title (case, punctuation and whitespace ignored; titles shared by several projects are skipped) is used. Failing that, the main titles are compared: the part before a `:` or a spaced ` - ` / ` – `, so a paper titled "Inbetween" matches the project "Inbetween: Visual Selection in Parametric Design". Set `"behanceTitleMatch": false` to switch it off for an entry. In `npm run dev` the log says where each image came from, and `npm run research:check` lists every title match so a wrong one is easy to spot.
- Order: local `image`, then `behanceProjectUrl`, then the title match. With none of them the paper is shown without an image (`image` and `imageSource` are undefined), and the page decides how to draw it.

```json
{
  "entries": [
    {
      "id": "parametric-habitat",
      "openalexId": "W2807936273",
      "status": "published",
      "image": "/images/research/parametric-habitat.jpg",
      "pdf": "/research/parametric-habitat.pdf",
      "links": [{ "label": "project page", "href": "https://example.com" }],
      "abstract": "Optional: replaces OpenAlex's abstract.",
      "order": 1,
      "hidden": false
    }
  ]
}
```

`image` and `pdf` are paths under `public/` (put the files in `public/images/research/` and `public/research/`); the PDF is served by the site itself, ready to download. Each item also gets `title`, `authors`, `year`, `venue`, `abstract` and `doiUrl` from OpenAlex, plus `status`, `imageSource` (`"local"`, `"behance"` or `"behance-title"`) and, for Behance images, `behanceProjectUrl`. Types: `lib/research-types.ts`.

A work-in-progress entry with a Behance cover:

```json
{ "id": "new-study", "status": "wip", "title": "Working title", "authors": ["You"], "behanceProjectUrl": "https://www.behance.net/gallery/123456/Project" }
```

`npm run research:check` lists what changed on OpenAlex since the last snapshot (`content/research-openalex.json`) and what the file is missing (papers not added yet, missing image/PDF files, unknown IDs, entries shown without an image). `--scholar` also compares your Google Scholar profile (`GOOGLE_SCHOLAR_USER_ID`); Scholar often blocks servers, so run that one on your own computer if the workflow can't. The **Research check** workflow (`.github/workflows/research-check.yml`) runs it weekly and opens a pull request when OpenAlex changed, so GitHub emails you. For each new paper the pull request has a checklist: verify the data OpenAlex has (missing fields flagged), add an image (or confirm the Behance cover matched by title), and a reminder that the paper stays off the site until it has an entry, with the entry ready to paste; twice a year it adds the Scholar comparison and opens an issue if anything needs attention. Setup steps are at the top of that file.

