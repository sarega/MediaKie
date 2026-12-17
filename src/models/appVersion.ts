import pkg from '../../package.json';

// Vite embeds the frontend version; the server bundle embeds its own version.
export const appVersion = pkg.version;
