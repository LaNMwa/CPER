import pkg from '../../package.json';

/**
 * Single source of truth for application release version across UI & API.
 */
export const APP_VERSION: string = pkg.version;
export const APP_VERSION_TAG = `v${pkg.version}`;
