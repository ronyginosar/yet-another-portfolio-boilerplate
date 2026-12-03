import { CONTENT_STATUS_META_NAME, buildContentStatus } from '../lib/content-status';
import { loadPortfolioData } from '../lib/data-fetcher';
import { createLogger } from '../lib/logger';

/**
 * Static page, rebuilt in the background at most once a day (ISR).
 * Must be a literal number: Next reads it at build time and can't follow imports.
 * Keep it equal to CONTENT_REFRESH_INTERVAL_SECONDS in lib/data-fetcher.ts.
 */
export const revalidate = 86400;

const logger = createLogger('home');

/** Home page. A Server Component: data is fetched on the server, never in the browser. */
const HomePage = async () => {
  const portfolioData = await loadPortfolioData();
  const { projects, works, articles } = portfolioData;
  // Counts only at info level: logging the full data floods Vercel's logs.
  // To see everything, set `level: 'debug'` in lib/logger.ts.
  logger.info(
    { projectCount: projects.length, workCount: works.length, articleCount: articles.length },
    'Loaded documents'
  );
  logger.debug({ projects, works, articles }, 'Loaded documents (full data)');

  return (
    <>
      {/* Freshness stamp for scripts/check-site-health.mjs (React moves it into <head>). */}
      <meta name={CONTENT_STATUS_META_NAME} content={JSON.stringify(buildContentStatus(portfolioData))} />
      <h1>Hello Portfolio</h1>
    </>
  );
};

export default HomePage;
