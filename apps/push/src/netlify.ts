/**
 * The parts of a Netlify Functions config this service uses. Declared here rather than taken
 * from @netlify/functions, whose dev tooling pulls native modules into the install.
 */
export type Config = {
  path?: string | string[];
  method?: string | string[];
  schedule?: string;
  rateLimit?: {
    windowLimit: number;
    windowSize: number;
    aggregateBy?: ("ip" | "domain")[];
  };
};
