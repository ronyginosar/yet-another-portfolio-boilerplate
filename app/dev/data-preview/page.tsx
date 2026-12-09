/**
 * Development-only page that lists everything the data layer fetched,
 * so content can be checked before the real design exists.
 *
 * Open http://localhost:3000/dev/data-preview while running `npm run dev`.
 * In production builds it returns 404, so it never ships publicly.
 */
import { notFound } from 'next/navigation';
import { loadPortfolioData } from '../../../lib/data-fetcher';
import type { FeedEntry, FeedType } from '../../../lib/rss-service';

// Render on every request (dev only), so edits to sources show up on reload.
export const dynamic = 'force-dynamic';

const pageStyles = {
  fontFamily: 'system-ui, sans-serif',
  maxWidth: 900,
  margin: '0 auto',
  padding: 24,
  lineHeight: 1.5,
};
const cardStyles = { border: '1px solid #ddd', borderRadius: 8, padding: 12, marginBottom: 12 };

/** One section per feed: title, count and a card per entry. */
const FeedSection = ({ heading, feedEntries }: { heading: string; feedEntries: FeedEntry<FeedType>[] }) => (
  <section>
    <h2>
      {heading} ({feedEntries.length})
    </h2>
    {feedEntries.length === 0 && <p>No entries. Is the username set in .env.local?</p>}
    {feedEntries.map((feedEntry) => (
      <article key={feedEntry.link} style={cardStyles}>
        <a href={feedEntry.link} target="_blank" rel="noreferrer">
          <strong>{feedEntry.title}</strong>
        </a>
        <div style={{ color: '#666', fontSize: 13 }}>{feedEntry.date?.slice(0, 10)}</div>
        {feedEntry.snippet && <p>{feedEntry.snippet.slice(0, 240)}</p>}
      </article>
    ))}
  </section>
);

const DataPreviewPage = async () => {
  if (process.env.NODE_ENV === 'production') notFound();
  const { projects, works, articles, resume, research } = await loadPortfolioData();

  return (
    <main style={pageStyles}>
      <h1>Data preview (dev only)</h1>
      <p>Raw content from each source, before any design is applied.</p>
      <FeedSection heading="Behance works" feedEntries={works} />
      <FeedSection heading="GitHub projects" feedEntries={projects} />
      <FeedSection heading="Medium articles" feedEntries={articles} />
      <section>
        <h2>
          Research ({research.items.length} shown, {research.openAlexWorkCount} from OpenAlex)
        </h2>
        {research.items.length === 0 && (
          <p>
            Nothing to show. Add entries with an `image` to content/research.json; `npm run research:check` lists the
            papers OpenAlex knows.
          </p>
        )}
        {research.items.map((researchItem) => (
          <pre key={researchItem.id} style={{ ...cardStyles, whiteSpace: 'pre-wrap' }}>
            {JSON.stringify(researchItem, null, 2)}
          </pre>
        ))}
      </section>
      <section>
        <h2>Resume (content/resume.json)</h2>
        {resume ? (
          <pre style={{ ...cardStyles, whiteSpace: 'pre-wrap' }}>{JSON.stringify(resume, null, 2)}</pre>
        ) : (
          <p>Not synced yet. Run `npm run linkedin:sync -- --from-pdf &lt;Profile.pdf&gt;`.</p>
        )}
      </section>
    </main>
  );
};

export default DataPreviewPage;
