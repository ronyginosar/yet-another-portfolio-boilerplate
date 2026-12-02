import { GetServerSidePropsContext } from 'next';
import { getResume } from './resume';
import type { ResumeData } from './resume-types';
import { FeedEntry, FeedType, getBahanceWorks, getGithubProjects, getMediumArticles } from './rss-service';

/**
 * Fetches every data source in parallel. Each source handles its own errors
 * and resolves to an empty value, so one failing platform never breaks the page.
 */
const loadAllData = async (): Promise<DataProps> => {
  const [projects, works, articles, resume] = await Promise.all([
    getGithubProjects(),
    getBahanceWorks(),
    getMediumArticles(),
    getResume(),
  ]);

  return { projects, works, articles, resume };
};

export const getServerSideProps = async ({ res }: GetServerSidePropsContext): Promise<{ props: DataProps }> => {
  res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=600');

  return { props: await loadAllData() };
};

export const getStaticProps = async (): Promise<{ props: DataProps; revalidate: number }> => {
  return { props: await loadAllData(), revalidate: 3600 };
};

export interface DataProps {
  projects: FeedEntry<FeedType.Github>[];
  works: FeedEntry<FeedType.Behance>[];
  articles: FeedEntry<FeedType.Medium>[];
  /** Resume from `content/resume.json`, or null if it hasn't been synced yet. */
  resume: ResumeData | null;
}
