# OpenCode V2 embedded SDK 2.7.0 offline experiment
**Not a production runtime.** MediaKie's Trusted Local adapter intentionally
remains fail-closed. The normal application does not import or install this
package, and we have not provisioned an executable production bridge.

## Verified on the MacBook Air (Apple Silicon)
- Node 24.22.1, exact @opencode/sdk and @opencode/plugin 2.7.0, lockfile v3.
- npm install with scripts disabled: 323 installed packages, ~363 MB, 93 seconds;
  lockfile has 382 entries including platform/optional dependencies, all
  registry.npmjs.org HTTPS resolved and SHA-512 integrity values.
- Imported package, created embedded host using in-memory database, fetched
  server info, created ephemeral session, and closed host successfully with
  a private HOME/XDG and OS network denied. No server listener; info.version
  returned "unknown", so this value cannot certify package version.
- Accepted and reflected custom local-provider config, but no active model route.
  Session prompt admission succeeded; wait + context reported idle outcome
  failed with `provider.no-route`. No chat-completion request occurred.
  Also attempted built-in Ollama discovery fixture, without successful routing.
- OpenCode attempted background model discovery against 127.0.0.1 ports
  1234, 11434 and 8000 via injected fetch; all non-mock requests were denied.
  No real Ollama calls, API credentials, cloud inference, paid usage, or
  project files were involved in these tests.
- This capability test is distinct from the native CLI's failed restricted
  sandbox startup. Trusted Local is an explicit weaker permission boundary,
  not an OS filesystem sandbox; never disable system security settings.

## Reproduce only in disposable scratch
These commands install the published exact lockfile in a private temporary
directory, not the normal application. They require npm registry access only
for the installation; the test itself cannot access the network. Run in this
experiment directory on macOS with Node 24 available at /usr/local/bin/node.

```sh
set -eu
root="$(mktemp -d /private/tmp/mediakie-opencode-sdk.XXXXXXXX)"
trap 'rm -rf "$root"' EXIT
chmod 700 "$root"
mkdir -p "$root"/{home,config,data,cache,state,run,npmcache,app,app/project}
cp package.json package-lock.json probe.mjs "$root/app/"
: > "$root/home/user.npmrc"
: > "$root/home/global.npmrc"
cd "$root/app"
env -i HOME="$root/home" PATH=/usr/local/bin:/usr/bin:/bin TMPDIR="$root/run" \
  XDG_CONFIG_HOME="$root/config" XDG_DATA_HOME="$root/data" XDG_CACHE_HOME="$root/cache" \
  XDG_STATE_HOME="$root/state" NPM_CONFIG_USERCONFIG="$root/home/user.npmrc" \
  NPM_CONFIG_GLOBALCONFIG="$root/home/global.npmrc" NPM_CONFIG_CACHE="$root/npmcache" \
  NPM_CONFIG_REGISTRY=https://registry.npmjs.org \
  /usr/local/bin/npm ci --ignore-scripts --no-audit --no-fund
env -i HOME="$root/home" PATH=/usr/local/bin:/usr/bin:/bin TMPDIR="$root/run" \
  XDG_CONFIG_HOME="$root/config" XDG_DATA_HOME="$root/data" XDG_CACHE_HOME="$root/cache" \
  XDG_STATE_HOME="$root/state" /usr/bin/sandbox-exec \
  -p '(version 1)(allow default)(deny network*)' /usr/local/bin/node probe.mjs
```

Current expected result: startup/session/config/close pass; conformance fails,
exit 2, zero mock chat-completion calls. Fix provider catalog, connection /
credential activation and model route against upstream V2 SDK before even
attempting a real local model. Require no tools, exact model name + digest,
strict URL allowlisting, output finish/status validation, private runtime,
explicit current consent, cancellation, and integrity validation; never
enable sending based solely on startup success. Actual inference needs
separate approval and certification.
