/// <reference types="vite/client" />
declare const __GEMS_VERSION__: string;
/** Version of the website itself (site/package.json), independent of the package. */
declare const __SITE_VERSION__: string;
interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
  readonly VITE_REPO_URL?: string;
}
