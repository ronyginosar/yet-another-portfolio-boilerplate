import {useLogger} from '../lib/logger';
import {DataProps} from "../lib/data-fetcher";

// Static page, refreshed daily — see CONTENT_REFRESH_INTERVAL_SECONDS in lib/data-fetcher.ts.
export { getStaticProps } from '../lib/data-fetcher';

const Home = ({projects, works, articles}: DataProps) => {
    const logger = useLogger();
    // Counts only at info level: the full data is public but large, and logging it
    // on every build/refresh floods Vercel's logs (and the browser console).
    // To see everything, set `level: 'debug'` in lib/logger.ts.
    logger.info(
        {projectCount: projects.length, workCount: works.length, articleCount: articles.length},
        'Loaded documents',
    );
    logger.debug({projects, works, articles}, 'Loaded documents (full data)');

    return (<h1>Hello Portfolio</h1>);
};

export default Home;
