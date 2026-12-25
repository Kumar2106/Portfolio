/** Ids match the services GET /status reports (backend/src/status.ts). */
export type StatusId = 'desi-tongue' | 'rangmaati' | 'portfolio';

export interface Project {
  readonly name: string;
  readonly pitch: string;
  readonly role?: string;
  readonly stack?: readonly string[];
  readonly problems?: readonly string[];
  readonly credit?: string;
  readonly statusId?: StatusId;
  readonly link?: { readonly href: string; readonly label: string };
  /** The last notable upkeep, taken from the project's git history. */
  readonly upkeep?: string;
}

export interface EngineeringNote {
  readonly title: string;
  readonly summary: string;
  readonly lesson: string;
}

export const PROJECTS: readonly Project[] = [
  {
    name: 'Desi Tongue',
    pitch: 'Marketplace connecting Indian families abroad with tutors for their native languages.',
    role: 'Solo: designed, built and deployed',
    stack: [
      'Angular',
      'Java 21 on AWS Lambda (SnapStart)',
      'PostgreSQL on RDS (IAM auth, Flyway)',
      'AWS CDK',
      'SAM',
      'GitHub Actions OIDC',
    ],
    problems: [
      'Fixed a SnapStart snapshot failure the tests had missed: a library preloaded classes that weren’t packaged, which only happens during the snapshot.',
      'Cut cold first requests from about 5 s to about 2 s by warming the request path and database code during init and doubling the memory.',
      'Made double booking impossible with Postgres exclusion constraints and idempotent booking requests.',
      'Built GDPR and India DPDP account deletion and data export, including children’s data with parental consent.',
    ],
    statusId: 'desi-tongue',
    link: { href: 'https://desitongue.weinventify.com', label: 'Live site' },
    upkeep: 'Oct 2026: added account deletion and data export.',
  },
  {
    name: 'Rangmaati Sangrah',
    pitch:
      'A demo storefront for folk paintings and GI-tagged handicrafts from Bihar, with a sample catalogue.',
    role: 'Solo',
    stack: ['TypeScript', 'AWS Lambda', 'CloudFront', 'Custom domain', 'GitHub Actions OIDC'],
    problems: [
      'Deploys the frontend and backend with separate GitHub Actions OIDC roles.',
      'Fixed the CloudFront API origin path and cache invalidation in the deploy pipeline.',
    ],
    statusId: 'rangmaati',
    link: { href: 'https://rangmaati-sangrah.weinventify.com', label: 'Live demo' },
    upkeep: 'Oct 2026: moved the storefront to its own domain.',
  },
  {
    name: 'AffectSense',
    pitch:
      'AI photo analysis that reports visible expression cues, with no claims about hidden emotions.',
    role: 'Co-built at Lunex Solutions',
    stack: [
      'FastAPI on Lambda (Mangum)',
      'MongoDB Atlas',
      'Cognito',
      'SQS',
      'EventBridge',
      'S3',
      'React 19',
    ],
    problems: [
      'Analysis jobs run on a queue, and an EventBridge dispatcher recovers any job whose hand-off to the queue was interrupted.',
    ],
  },
  {
    name: 'LLM Gateway',
    pitch:
      'One OpenAI-compatible endpoint across many LLM providers, with key rotation, 429 cooldown and failover to the next provider.',
    role: 'Co-built at Lunex Solutions',
    credit: 'Based on freellmapi (MIT)',
  },
  {
    name: 'This portfolio',
    pitch: 'The site you are reading: a static Angular app and a small contact API on AWS.',
    statusId: 'portfolio',
    link: { href: '#hosting', label: 'See how it is hosted' },
    upkeep: 'Dec 2026: cleared all open Dependabot alerts.',
  },
];

export const ENGINEERING_NOTES: readonly EngineeringNote[] = [
  {
    title: 'SnapStart: green tests, failed deploy',
    summary:
      'A deploy rolled back because no function version could be published. A startup hook that only runs before a SnapStart snapshot preloaded classes that were not packaged, so tests on a plain JVM never ran it.',
    lesson:
      'If a step only happens in the cloud, write a test that runs it: the new one fails without the missing library.',
  },
  {
    title: 'A regex that could hang my Lambda',
    summary:
      'CodeQL flagged the email check in the contact API: 98 KB of crafted input took about 3 s, and the length limit ran only after the regex. With the limit first and a linear pattern, 977 KB takes about 5 ms.',
    lesson: 'Check the length before running a regex on anything a stranger can send.',
  },
  {
    title: 'The GitHub OIDC subject that never matched',
    summary:
      'The first production deploy could not assume its AWS role. The repository issued tokens with GitHub’s immutable subject format, which includes numeric ids, while the role trusted the name-only form.',
    lesson:
      'Read the subject the token really carries. The stricter form also stops a re-created repository from assuming the role.',
  },
];
