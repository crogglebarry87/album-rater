# Side A

Side A is a personal music shelf for saving albums, EPs, singles, and artists; rating tracks; and tracking release and artist averages.

## Features

- Search for albums and artists using live suggestions or the full results page. Results can be sorted by relevance or approximate popularity.
- Choose iTunes, Spotify, or Apple Music as the catalog in Settings. The choice syncs to the account; iTunes works without catalog credentials, while Spotify and Apple Music require a signed-in account and the site owner to configure their server-side API credentials. Spotify's Personal developer access currently requires a Premium developer account and is limited to five users.
- Dropdown choice controls can be searched by typing, including shelf filters, row sorting, theme release selection, chart type, and Stats artist/release choices.
- Select a release suggestion or search result to preview its tracks without adding it to your shelf. The release window's Add to shelf/Remove from shelf button toggles its saved state; search results also have a separate Add button. Artist suggestions open the artist's discography, where releases can be previewed or explicitly added.
- Save albums, EPs, singles, and artists to your shelf. Track rating and reordering are available for releases on your shelf. Click an artist name in a release's rating window to open their profile.
- Open a track from its rating window in Spotify or Apple Music, based on the release's catalog provider. Spotify's app URI opens the track in the installed app without opening a browser tab; Spotify controls whether it starts playing. Apple Music opens in a new tab.
- Rate tracks from 1 to 10 with up to two decimal places. Tracks with the same normalized title and artist share a rating across releases, and song averages and stats count that song once. Release averages use rated songs only. Drag the track handles to customize order; original track numbers remain visible while reordering.
- Share a release's ratings with a link. Anyone opening the link sees a read-only snapshot of the ratings for that release edition, labeled with the sharer's username.
- When the catalog has matching album or EP versions, switch among every found standard, bonus-track, deluxe, expanded, or other edition in the rating window. Ratings for matching song titles carry across editions.
- Choose whether artist averages weigh every rated song equally or each rated release equally.
- Only signed-in accounts contribute to community averages for releases and artists. Signed-in users see averages after at least three other accounts have rated them; guest ratings stay local and are excluded, as are your own ratings.
- Use Compare songs to choose between similarly rated songs; two songs rated 10 are never paired. Glicko-2 updates track each song's rating deviation and volatility, so its gain and its opponent's loss are calculated separately; less-certain ratings move more. Matchups stay within one rating point when possible and fall back to the closest available pair. Conservative starting uncertainty keeps score changes smaller. Ratings stay within 1–10, and the displayed changes are the exact rounded values applied to each song.
- Open Stats to search saved artists and releases, view mean, median, population standard deviation, score range and quartiles in a single row, and compare rating distributions. Compare items have color keys that match their bars, lines, and chart headings. Switch among bar, line, and donut charts with theme-matched backgrounds; artists also show per-release averages.
- Add, rename, remove, filter, sort, and reorder shelf rows. Filter the Releases row by any combination of albums, EPs, and singles. Custom mix rows combine any saved artists, albums, EPs, singles, and individual songs. Songs rows can show songs filtered by artist, release, and individual track; clicking a song opens its release. Edit a row's title in its heading. Row titles sync with the rest of the shelf settings. Drag a row handle or focus it and press the up/down arrows to change row order.
- Filter the shelf by all records, rated records, or records still in progress. Record rows can be sorted by date added, title, artist, average score, or Custom order; Songs rows by date added, song title, artist, track rating, or Custom order; artist rows by recently saved, name, rating, or Custom order. In Custom order, drag items or focus one and press the left/right arrows to rearrange it.
- When signed in, shelf layout, filters, row order, sort choices, and custom item order sync to the account; otherwise they stay in this browser.
- Use the Record shelf and Find music pages in the sidebar. Find music shows popular releases and artists before the first search. Artist profiles return to the shelf or Find Music page they came from.
- Choose dark or light appearance and a Forest, Ocean, Berry, Amber, Sakura, Lavender, Teal, Slate, Dynamic, or Release art color theme in Settings. Adjust color intensity from grayscale to full color across accents and backgrounds. Dynamic follows the last album, EP, or single you hovered over. Release art lets you choose a saved release and keeps the page tinted to its cover colors, while preserving the selected light or dark appearance.
- Create an account with a unique username and choose a music catalog to sync records, artists, ratings, and shelf rows across devices. Sign in with either your username or email. Open Account settings from Settings to change your username or password, or delete your account; request a reset link from the sign-in screen.
- Without an account, the shelf stays in browser storage. If the cloud shelf cannot be loaded, use Retry in account settings to try again.

EP labels are inferred from track count (six tracks or fewer), so some short albums may be labeled as EPs.

## Run it

Open `index.html` in a modern browser. Searching and loading tracklists need an internet connection. iTunes uses Apple's public iTunes Search API; Spotify and Apple Music use their catalog APIs through authenticated Supabase Edge Function requests.

## Accounts and cloud sync

The account system uses Supabase email and password authentication, with each user's collection stored in a row protected by Row Level Security. Sign in with either your email or username. To enable it:

1. Create a Supabase project and copy its project URL and publishable key into `supabase-config.js`.
2. In the Supabase SQL Editor, run `supabase-setup.sql` to create the collection and username tables, backfill usernames for existing accounts, install the unique-username trigger, username-to-email lookup, and authenticated-only community-rating aggregate, and create user-only collection policies. Run the updated script again on existing projects to apply these additions.
3. Install and sign in to the [Supabase CLI](https://supabase.com/docs/guides/cli), then deploy the secure account-deletion and catalog-token functions from the repository: `supabase functions deploy delete-account --project-ref nmjkvoecknhoiolefofj` and `supabase functions deploy catalog-token --project-ref nmjkvoecknhoiolefofj`.
4. In Supabase Authentication settings, add your deployed Render URL to the allowed redirect URLs.
5. To enable Spotify, create an app in the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard) and configure its Client ID and Client Secret as Supabase Edge Function secrets. Spotify's Client Credentials flow supplies catalog access without asking each visitor to authorize a Spotify account. To enable Apple Music, create a MusicKit identifier and MusicKit private key in the Apple Developer portal, then configure the Team ID, Key ID, and `.p8` private key as Supabase Edge Function secrets. You can set the single-line values with `supabase secrets set SPOTIFY_CLIENT_ID=... SPOTIFY_CLIENT_SECRET=... APPLE_MUSIC_TEAM_ID=... APPLE_MUSIC_KEY_ID=... --project-ref nmjkvoecknhoiolefofj`; add the private key securely in the Supabase Dashboard, preserving its PEM format. Set `CATALOG_ALLOWED_ORIGINS` to a comma-separated list of deployed and local site origins; this also scopes Apple Music developer tokens to those origins. Never put provider secrets or the Apple private key in browser files.
6. Redeploy the Render site. Visitors can create accounts, sign in with a username or email, change passwords from account settings, or request a password reset link with a username or email. The reset email returns to the deployed site, so keep that URL in Supabase's allowed redirect URLs. Account deletion and Spotify/Apple Music catalog access are available once their Edge Functions and provider credentials are configured.

The publishable key is intended for browser use; never put a Supabase secret or service-role key in this file. The row policies keep each account's collection private. When a new cloud collection is created, existing browser-only records and artists initialize it; local shelf rows initialize the cloud row settings when the account has none yet. Without Supabase configuration, the site continues to work with browser-only storage.

Provider API references: [Spotify Web API Search](https://developer.spotify.com/documentation/web-api/reference/search) and [Apple Music API Search](https://developer.apple.com/documentation/applemusicapi/search). Spotify uses its server-side Client Credentials flow; Apple Music requests use short-lived ES256 developer tokens generated by the Edge Function.

If account settings reports `column side_a_collections.shelf_rows does not exist`, run the updated `supabase-setup.sql` in the Supabase SQL Editor. Until that migration is applied, records and saved artists can still sync, but shelf row layout and sorting preferences remain local to the browser.

## Deploy on Render

This repository includes a `render.yaml` Blueprint for a Render Static Site. In Render, choose **New > Blueprint**, connect this Git repository, and apply the `side-a` service. Render builds the site files into `dist/` and publishes that folder. The service is configured to deploy from `main`.

## Files

- `index.html` — page structure and interface.
- `style.css` — layout, colors, and responsive styles.
- `game.js` — artist and album search, popular release and artist discovery, saved artists, account sign-in, cloud sync, track ratings, averages, and statistics.
- `supabase-config.js` — the Supabase project URL and browser publishable key.
- `supabase-setup.sql` — the collection table, shelf row storage, and row security policies.
- `supabase/functions/delete-account/index.ts` — authenticated server-side account deletion.
- `supabase/functions/catalog-token/index.ts` — authenticated server-side Spotify access token and Apple Music developer token creation.
- `supabase/config.toml` — Supabase function deployment settings.
