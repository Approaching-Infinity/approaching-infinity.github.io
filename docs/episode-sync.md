# Episode import and archive search

The scheduled workflow reads the public Approaching Infinity feed at 13:10 and 22:10 UTC. Run **Sync episodes from RSS** on main for an earlier check. The existing Pages deployment is dispatched only when tracked content changes. A public repository on standard Ubuntu runners is assumed. The job skips private repositories. No speech, search or image service API keys are needed.

## Publishing an episode

1. Put the topic and guest in the title, such as “Testing a New Product with Jane Doe”. For numbered entries the site removes matching season and episode prefixes and puts the number in the description. Preserve the original host and show for an appearance.
2. Name the guest in the notes. An explicit “Why listen: What would you test first?” is preferred. Otherwise the site extracts a complete question or a short line grounded in the notes or title. Reviewed copy takes precedence.
3. For best portrait results supply a named guest image via the podcast person tag or include the guest’s official site under “Support and Connect with Jane”. The importer checks for one named portrait on that site or a linked bio. It accepts only a single match, crops to 304px square, strips metadata and saves the WebP and source record. It skips social networks, redirects, galleries and ambiguous matches. Source matching cannot establish image licensing. Use a cleared local guest asset for any exception or correction.
4. Inspect the workflow summary for gaps. An unresolved photo uses temporary episode art. A missing transcript leaves titles and notes searchable. The workflow flags incomplete rows after deploying valid work, then checks again even without new episodes or platform links. Episode 4 deliberately keeps the logo until an identified portrait is supplied. Established guest appearances keep their existing host credit and art.

## Transcript sources and corrections

The importer checks timed English captions linked by the public feed against its duration and timing. When absent or unsuitable it uses the same episode's public audio and local whisper.cpp. The Linux job verifies SHA-256 before building whisper.cpp and loading the English model. For local runs set WHISPER_CLI and WHISPER_MODEL to installed paths. Feed captions and recognition can both contain errors. Review names, quotations and consequential figures against the audio before relying on the text.

A transcript is stored in src/content/episode-transcripts beside the matching Markdown collection, with the same slug and exact public audio URL. Passages contain start seconds and text. The website loads the static index only on search. Opening a transcript result jumps to its timestamp. The job preserves manual edits when the audio URL is unchanged. It replaces outdated audio and transcript together only for the same publisher recording ID. A recording mismatch is reported for review.

Run `node scripts/sync-episodes.mjs --dry-run` for a non-writing inventory. Run `npm test`, `npm run build`, `node scripts/check-episode-ui.mjs dist` and `node scripts/check-search-discovery.mjs dist` before release. For a correction, edit the relevant transcript passage or row in a branch and rebuild. To revert an import, revert its content commit and correct the upstream source before rerunning sync.
