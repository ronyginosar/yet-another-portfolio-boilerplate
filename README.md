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

You can start editing the page by modifying `pages/index.tsx` which recieves the different data sources as props.

## Resume from LinkedIn (`content/resume.json`)

`lib/resume.ts` reads `content/resume.json` (a subset of the [JSON Resume](https://jsonresume.org/schema) format, typed in `lib/resume-types.ts`) and passes it to the page as `resume`. Generate it with the sync script, which runs **locally only**:

```bash
# From LinkedIn's official "Download your data" archive (unzipped, kept outside the repo)
npm run linkedin:sync -- --from-export ~/Downloads/linkedin-export

# Or through LinkedIn's Member Data Portability API (EEA/Switzerland members only)
npm run linkedin:sync
```

API mode needs a LinkedIn developer app with the *Member Data Portability API (Member)* product, the redirect URL `http://localhost:8787/callback`, and `LINKEDIN_CLIENT_ID` / `LINKEDIN_CLIENT_SECRET` in `.env.local`. Tokens last 60 days and aren't stored. You approve access in the browser on each run, so nothing LinkedIn-related is ever deployed.

Only resume sections are read (profile, positions, education, skills, languages, projects, certifications, honors, volunteering); email, phone, address and birth date are never copied. Add `--save-raw` to dump the raw records to the git-ignored `.linkedin-cache/` for debugging. Review `git diff` before committing the result.
