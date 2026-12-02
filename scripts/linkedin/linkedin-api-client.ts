import { spawn } from 'child_process';
import { randomBytes } from 'crypto';
import http from 'http';
import type { LinkedInRecord, LinkedInRecordsByDomain, ResumeDomain } from './linkedin-domains';

/**
 * Client for LinkedIn's Member Data Portability API (DMA, EEA/Switzerland only).
 * Docs: https://learn.microsoft.com/en-us/linkedin/dma/member-data-portability/
 *
 * Access tokens last 60 days and this product gets no refresh tokens, so the
 * token is held in memory for a single run and never written to disk.
 */

const AUTHORIZATION_URL = 'https://www.linkedin.com/oauth/v2/authorization';
const TOKEN_URL = 'https://www.linkedin.com/oauth/v2/accessToken';
const SNAPSHOT_URL = 'https://api.linkedin.com/rest/memberSnapshotData';
/** The only API version the snapshot endpoint accepts (others return 426). */
const LINKEDIN_API_VERSION = '202312';
/** How long to wait for the user to approve access in the browser. */
const CONSENT_TIMEOUT_MS = 5 * 60 * 1000;
/** Safety stop for pagination, in case the API never signals the end. */
const MAX_PAGES_PER_DOMAIN = 50;

export interface LinkedInAppCredentials {
  clientId: string;
  clientSecret: string;
  /** OAuth scope; the docs name `r_dma_portability_self_serve` for self-serve apps. */
  scope: string;
  /** Local port for the OAuth callback; must match the app's redirect URL. */
  callbackPort: number;
}

/** Opens a URL in the default browser (macOS, Windows or Linux). */
const openInBrowser = (url: string): void => {
  const [command, ...commandArgs] =
    process.platform === 'darwin'
      ? ['open', url]
      : process.platform === 'win32'
      ? ['cmd', '/c', 'start', '""', url]
      : ['xdg-open', url];
  spawn(command, commandArgs, { stdio: 'ignore', detached: true }).unref();
};

/**
 * Runs the OAuth 3-legged flow: opens LinkedIn's consent page, waits for the
 * redirect on localhost, and returns the authorization code.
 */
const waitForAuthorizationCode = (credentials: LinkedInAppCredentials, redirectUri: string): Promise<string> => {
  // Random `state` protects the callback against forged (CSRF) redirects.
  const expectedState = randomBytes(16).toString('hex');

  return new Promise((resolve, reject) => {
    const callbackServer = http.createServer((request, response) => {
      const callbackUrl = new URL(request.url ?? '/', redirectUri);
      if (callbackUrl.pathname !== '/callback') {
        response.writeHead(404).end();
        return;
      }

      const finish = (pageMessage: string, outcome: () => void) => {
        response.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' }).end(pageMessage);
        clearTimeout(consentTimeout);
        callbackServer.close();
        outcome();
      };

      const returnedState = callbackUrl.searchParams.get('state');
      const authorizationCode = callbackUrl.searchParams.get('code');
      const oauthError = callbackUrl.searchParams.get('error_description') ?? callbackUrl.searchParams.get('error');

      if (returnedState !== expectedState) {
        finish('State mismatch, request rejected.', () => reject(new Error('OAuth state mismatch')));
      } else if (oauthError || !authorizationCode) {
        finish(`LinkedIn returned an error: ${oauthError}`, () =>
          reject(new Error(`LinkedIn authorization failed: ${oauthError ?? 'no code returned'}`))
        );
      } else {
        finish('LinkedIn access approved. You can close this tab.', () => resolve(authorizationCode));
      }
    });

    const consentTimeout = setTimeout(() => {
      callbackServer.close();
      reject(new Error('Timed out waiting for LinkedIn approval'));
    }, CONSENT_TIMEOUT_MS);

    // Bind to localhost only, so the callback isn't reachable from the network.
    callbackServer.listen(credentials.callbackPort, 'localhost', () => {
      const consentUrl = new URL(AUTHORIZATION_URL);
      consentUrl.search = new URLSearchParams({
        response_type: 'code',
        client_id: credentials.clientId,
        redirect_uri: redirectUri,
        state: expectedState,
        scope: credentials.scope,
      }).toString();

      console.log('Opening LinkedIn in your browser to approve access…');
      console.log(`If it doesn't open, visit:\n  ${consentUrl.toString()}\n`);
      openInBrowser(consentUrl.toString());
    });
    callbackServer.on('error', reject);
  });
};

/** Exchanges an authorization code for an access token. */
const exchangeCodeForAccessToken = async (
  credentials: LinkedInAppCredentials,
  authorizationCode: string,
  redirectUri: string
): Promise<string> => {
  const tokenResponse = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code: authorizationCode,
      client_id: credentials.clientId,
      client_secret: credentials.clientSecret,
      redirect_uri: redirectUri,
    }),
  });

  if (!tokenResponse.ok) {
    // The error body doesn't contain secrets, and it explains what went wrong.
    throw new Error(`Token exchange failed: HTTP ${tokenResponse.status} ${await tokenResponse.text()}`);
  }

  const tokenPayload = (await tokenResponse.json()) as { access_token?: string };
  if (!tokenPayload.access_token) throw new Error('Token response contained no access_token');
  return tokenPayload.access_token;
};

/**
 * Asks the user to approve access in the browser and returns an access token.
 */
export const authorizeWithLinkedIn = async (credentials: LinkedInAppCredentials): Promise<string> => {
  const redirectUri = `http://localhost:${credentials.callbackPort}/callback`;
  const authorizationCode = await waitForAuthorizationCode(credentials, redirectUri);
  return exchangeCodeForAccessToken(credentials, authorizationCode, redirectUri);
};

interface SnapshotPage {
  paging?: { start?: number; count?: number };
  elements?: { snapshotDomain: string; snapshotData: LinkedInRecord[] }[];
}

/**
 * Fetches every page of one snapshot domain.
 *
 * The docs say to keep paging until the API answers "No data found"
 * (returned as HTTP 404), because the reported totals can be unreliable.
 */
const fetchSnapshotDomain = async (accessToken: string, domain: ResumeDomain): Promise<LinkedInRecord[]> => {
  const domainRecords: LinkedInRecord[] = [];
  let pageStart = 0;

  for (let pageNumber = 0; pageNumber < MAX_PAGES_PER_DOMAIN; pageNumber++) {
    const pageUrl = `${SNAPSHOT_URL}?q=criteria&domain=${domain}&start=${pageStart}`;
    const pageResponse = await fetch(pageUrl, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Linkedin-Version': LINKEDIN_API_VERSION,
      },
    });

    if (pageResponse.status === 404) break; // "No data found": end of this domain
    if (!pageResponse.ok) {
      throw new Error(`Snapshot ${domain} failed: HTTP ${pageResponse.status} ${await pageResponse.text()}`);
    }

    const snapshotPage = (await pageResponse.json()) as SnapshotPage;
    const pageElements = snapshotPage.elements ?? [];
    if (pageElements.length === 0) break;

    for (const element of pageElements) domainRecords.push(...element.snapshotData);
    pageStart += snapshotPage.paging?.count || pageElements.length;
  }

  return domainRecords;
};

/**
 * Fetches the given resume domains from the snapshot API.
 */
export const fetchLinkedInSnapshot = async (
  accessToken: string,
  domains: ResumeDomain[]
): Promise<LinkedInRecordsByDomain> => {
  const recordsByDomain: LinkedInRecordsByDomain = {};
  for (const domain of domains) {
    recordsByDomain[domain] = await fetchSnapshotDomain(accessToken, domain);
    console.log(`  · ${domain}: ${recordsByDomain[domain]?.length ?? 0} record(s)`);
  }
  return recordsByDomain;
};
