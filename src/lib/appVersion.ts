/**
 * The app's version, taken from package.json so there is one place to bump it.
 * Only the version field is imported; the bundler drops the rest of the file.
 */
import { version } from '../../package.json';

export const APP_VERSION: string = version;
