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
