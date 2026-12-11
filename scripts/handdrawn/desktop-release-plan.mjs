import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';

const { GH_REPO, RELEASE_CHANNEL: channel, GITHUB_OUTPUT, GITHUB_RUN_ID, GITHUB_RUN_ATTEMPT } = process.env;
if (GH_REPO !== 'heziyue-afk/cindy-handdrawn' || !['stable', 'beta'].includes(channel)) {
  throw new Error('Unexpected handdrawn repository or channel');
}
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const output = (key, value) => appendFileSync(GITHUB_OUTPUT, `${key}=${value}\n`);
const suffix = channel === 'beta' ? '-beta' : '';
const manifests = await Promise.all(['darwin-arm64','win32-x64'].map(async platform => {
  const res = await fetch(`https://hotfix.cindy.com.cn/cindy/manifest-${platform}${suffix}.json`, { signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw Error(`Official manifest unavailable: ${platform} ${res.status}`);
  return (await res.json()).app;
}));
const upstreamVersion = manifests[0]?.version;
if (!/^\d+\.\d+\.\d+$/.test(upstreamVersion) || manifests.some(app => app.version !== upstreamVersion || !app.installer?.sha256)) {
  throw new Error('Waiting for the same official version on Windows and Mac arm64');
}
// The first edition-only update follows official 0.1.172. Reserve its patch
// number so the next official 0.1 release also compares newer on old clients.
const [major, minor, patch] = upstreamVersion.split('.').map(Number);
const version = major === 0 && minor === 1 && patch >= 172 ? `0.1.${patch + 1}` : upstreamVersion;
output('upstreamVersion', upstreamVersion);
const tag = `desktop-${channel}-v${version}`;
const published = await fetch(`https://api.github.com/repos/${GH_REPO}/releases/tags/${tag}`, {
  headers: { Authorization: `Bearer ${process.env.GH_TOKEN}` }, signal: AbortSignal.timeout(30000),
});
if (published.status !== 404 && !published.ok) throw Error(`Release lookup failed: ${published.status}`);
const release = published.ok ? await published.json() : null;
output('version', version);
output('tag', tag);
if (release && !release.draft) {
  output('build', 'false');
  console.log(`Verify the existing feed for ${tag}.`);
} else {
  const upstreamTag = `v${upstreamVersion}${suffix}`;
  git('fetch', '--no-tags', 'https://github.com/makecindy/cindy.git', `refs/tags/${upstreamTag}`);
  const upstream = git('rev-parse', 'FETCH_HEAD^{commit}');
  git('config', 'user.name', 'github-actions[bot]');
  git('config', 'user.email', '41898282+github-actions[bot]@users.noreply.github.com');
  const history = `desktop-built-${channel}`;
  if (git('ls-remote', '--heads', 'origin', history)) {
    git('fetch', '--no-tags', 'origin', `refs/heads/${history}`);
    git('merge', '--no-edit', '--no-ff', 'FETCH_HEAD');
  }
  git('merge', '--no-edit', '--no-ff', upstream);
  const sha = git('rev-parse', 'HEAD');
  git('push', 'origin', `HEAD:refs/heads/desktop-candidate-${GITHUB_RUN_ID}-${GITHUB_RUN_ATTEMPT}`);
  output('sha', sha);
  output('build', 'true');
}
