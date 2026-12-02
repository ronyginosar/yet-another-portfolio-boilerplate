import {useLogger} from '../lib/logger';
import {DataProps} from "../lib/data-fetcher";

// Static page, refreshed daily — see CONTENT_REFRESH_INTERVAL_SECONDS in lib/data-fetcher.ts.
export { getStaticProps } from '../lib/data-fetcher';

const Home = ({projects, works, articles}: DataProps) => {
    const logger = useLogger();
    logger.info({projects, works, articles}, 'Loaded documents');

    return (<h1>Hello Portfolio</h1>);
};

export default Home;
