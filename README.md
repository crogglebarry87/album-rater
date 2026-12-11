# Side A

Side A is a personal music shelf for saving albums, EPs, singles, and artists; rating tracks; and tracking release and artist averages.

## Features

- Search for albums and artists using popular-first top-bar suggestions or the full results page. Full results default to approximate popularity and can be sorted by relevance.
- Catalog search always uses iTunes. In Preferences, choose Spotify or Apple Music as the service for track play links; that preference syncs to the account. No Spotify or Apple Music API credentials are needed for new searches.
- Dropdown choice controls can be searched by typing, including shelf filters, row sorting, theme release selection, chart type, and Stats artist/release choices.
- Select a release suggestion or search result to preview its tracks without adding it to your shelf. The release window's Add to shelf/Remove from shelf button toggles its saved state; search results also have a separate Add button. Artist suggestions open the artist's discography, where releases can be previewed or explicitly added.
- Save albums, EPs, singles, and artists to your shelf. Track rating and reordering are available for releases on your shelf. Click an artist name in a release's rating window to open their profile.
- Open songs in Compare and release tracklists, or open artists from search results, the shelf, and artist profiles, in the selected music service. Spotify app links search for iTunes-backed catalog entries and open exact Spotify IDs when available; Apple Music app links open iTunes-backed songs and artists directly. Links use the app handoff without creating a new browser tab; playback behavior depends on the service app.
- Rate tracks from 1 to 10 with up to two decimal places. Tracks with the same normalized title and artist share a rating across releases, and song averages and stats count that song once. Release averages use rated songs only. Drag the track handles to customize order; original track numbers remain visible while reordering.
- Share a release's ratings with a link. Anyone opening the link sees a read-only snapshot of the ratings for that release edition. The sharer's username is included by default and can be turned off in Privacy settings; that choice is saved in this browser.
- When the catalog has matching album or EP versions, switch among every found standard, bonus-track, deluxe, expanded, or other edition in the rating window. Ratings for matching song titles carry across editions.
- Choose whether artist averages weigh every rated song equally or each rated release equally.
- Only signed-in accounts contribute to community averages for releases and artists. Signed-in users see averages after at least one other account has rated them; guest ratings stay local and are excluded, as are your own ratings.
- Use Compare songs to choose between songs; similarly rated songs are favored, but wider rating gaps can appear. Two songs rated 10 are never paired. The song's 1–10 rating is its Elo rating: the expected-score curve maps one rating point to 400 Elo points. Each song has its own K-factor based on its rating (96 at 1, down to 32 at 10), so lower-rated songs move more than higher-rated ones. Picking a lower-rated song causes a larger gain for that song than choosing the higher-rated song; each choice labels the exact rounded updates for both songs and shows the applied changes afterward.
- Open Stats to search saved artists and releases, view mean, median, population standard deviation, score range, quartiles, and interquartile range, and compare rating distributions. Compare items have color keys that match their bars, lines, and chart headings. Switch among bar, line, and donut charts with theme-matched backgrounds; artists also show per-release averages.
- Add, rename, remove, filter, sort, and reorder shelf rows. Filter the Releases row by any combination of albums, EPs, and singles. Custom mix rows combine any saved artists, albums, EPs, singles, and individual songs. The Songs row groups tracks by release, with its cover beside a scrollable song list; filter by artist, release, and individual track, or sort songs by title, rating, and custom order. Drag songs or focus one and press up/down in custom order. Clicking the cover or a song opens its release. Edit a row's title in its heading. Row titles sync with the rest of the shelf settings. Drag a row handle or focus it and press the up/down arrows to change row order.
- Filter the shelf by all records, rated records, or records still in progress. Record rows can be sorted by date added, title, artist, average score, or Custom order; Songs rows by date added, song title, artist, track rating, or Custom order; artist rows by recently saved, name, rating, or Custom order. In Custom order, drag items or focus one and press the left/right arrows; use up/down for songs in the grouped Songs row.
- When signed in, shelf layout, filters, row order, sort choices, and custom item order sync to the account; otherwise they stay in this browser.
- Use the Record shelf and Find music pages in the sidebar. Find music puts artists, releases, and song matches into one results list, with filters for All, Releases, Albums, EPs, Singles, and Songs. The Recently rated carousel appears above popular results and loops through up to 20 recent ratings from other users' shelves when at least 75% of a release's tracks are rated. The same release can appear for different listeners. Open a rating to see that listener's average and, when their privacy setting allows it, their individual track scores.
- Signed-out visitors see a welcome page with sign-in, account creation, and guest access. The welcome page is not part of the sidebar. In the app, signed-out visitors can open sign-in from the header; the Settings menu groups Appearance, Preferences, Privacy, and Account under icon-labeled tabs, with settings separated into spaced groups. Guest ratings stay in browser storage unless the visitor signs in later.
- Choose Light, Medium, Dark, or Black appearance with neutral palettes inspired by Discord's Light, Ash, Dark, and Onyx themes. Adjust border thickness from 0 to 4 pixels, font size from 80% to 125%, and the accent color with 18 presets, recent colors, a color wheel, or a custom hex value in Appearance settings. The default accent is `#4CA1D7`. These appearance choices are saved in this browser. The border setting applies across the interface, including album covers and cards. Theme surfaces and hover fills stay neutral; accent colors apply to text, icons, controls, ratings, focus states, and charts.
- In Preferences, choose whether artist averages weigh songs or releases, choose Spotify or Apple Music for track links, reduce animations, or switch to compact shelf cards to fit more releases and artists in each row. These preferences are saved in the current browser except the music service, which syncs to your account.
- In Privacy settings, choose whether your username appears on new shared rating links or in the Recently rated community row, whether your individual track ratings are shown, and whether your rated releases appear there. Community releases and track ratings are on by default; the community username is off by default. Community privacy choices sync to your account, while the shared-link username choice is saved in this browser.
- Create an account with a unique username and sign in with either your username or email. Account settings let you change your username or password, or delete your account; request a password reset link from the sign-in screen.
- Without an account, the shelf stays in browser storage. If the cloud shelf cannot be loaded, use Retry in account settings to try again.

EP labels are inferred from track count (six tracks or fewer), so some short albums may be labeled as EPs.

## Run it

Open `index.html` in a modern browser. Searching and loading tracklists need an internet connection. Catalog searches use Apple's public iTunes Search API; popular releases use Apple's current Apple Music chart feed with the iTunes top-albums RSS feed as a JSONP fallback. Spotify and Apple Music are used only for track links.

## Accounts and cloud sync

The account system uses Supabase email and password authentication, with each user's collection stored in a row protected by Row Level Security. Sign in with either your email or username. To enable it:

1. Create a Supabase project and copy its project URL and publishable key into `supabase-config.js`.
2. In the Supabase SQL Editor, run `supabase-setup.sql` to create the collection and username tables, backfill usernames for existing accounts, install the unique-username trigger and rating helpers, create owner-only profile policies, and add the community Recently rated feed with per-user privacy controls. The setup removes the legacy public usernames view, so profiles cannot be enumerated from the database; usernames appear on shared links or in the community feed only according to the user's privacy settings. Run the updated script again on existing projects to apply these changes.
3. Deploy the `delete-account` and `username-auth` Edge Functions. You can use the [Supabase Dashboard](https://supabase.com/docs/guides/functions/quickstart-dashboard) without installing the CLI: open **Edge Functions**, select `username-auth`, open **Code**, replace it with `supabase/functions/username-auth/index.ts`, and choose **Deploy updates**. For a new function, choose **Deploy a new function → Via Editor**, name it `username-auth`, paste that file's contents, and turn off JWT verification for it. Deploy `delete-account` as well if you want account deletion from Settings. Community averages use the authenticated `side_a_community_ratings` RPC; the Recently rated feed uses the privacy-filtered `side_a_recently_rated_releases` and `side_a_recently_rated_release_details` RPCs.
4. In Supabase Authentication settings, add your deployed Render URL to the allowed redirect URLs.
5. Redeploy the Render site. Account creation makes an unconfirmed Supabase account without sending email. Side A sends confirmation and password-reset messages through the SMTP sender configured in Supabase. The sign-in form offers **Resend confirmation email** for unconfirmed accounts. After an unconfirmed sign-in attempt, Side A stays in browser-only mode, shows **SIGNED IN (UNVERIFIED)** in the footer, hides the sign-in button, and offers **Confirm email** in the header. The unverified status is local and does not sync the shelf; confirm the email and sign in again to sync. Confirmation and reset links return to the deployed site, so keep that URL in Supabase's allowed redirect URLs. The default Supabase email sender has strict sending limits.

The publishable key is intended for browser use; never put a Supabase secret or service-role key in this file. Row policies keep collection rows private; the community feed RPC exposes only releases and ratings allowed by each account's Recently rated privacy settings. When a new cloud collection is created, existing browser-only records and artists initialize it; local shelf rows initialize the cloud row settings when the account has none yet. Without Supabase configuration, the site continues to work with browser-only storage.

New searches and accounts do not need Spotify or Apple Music API credentials. Existing shelf entries created with the older Spotify or Apple Music catalog may still need the optional `catalog-token` function and provider credentials if their track lists or artist pages have not been saved locally.

Run the latest `supabase-setup.sql` in the Supabase SQL Editor to enable the community Recently rated feed and sync its privacy settings. If account settings reports `column side_a_collections.shelf_rows does not exist`, the same script adds that shelf-layout column. Until the latest migration is applied, the community feed and its privacy controls will be unavailable.

## Deploy on Render

This repository includes a `render.yaml` Blueprint for a Render Static Site. In Render, choose **New > Blueprint**, connect this Git repository, and apply the `side-a` service. Render builds the site files into `dist/` and publishes that folder. The build records its Git commit, which appears as a linked seven-character hash in the site footer; local previews fall back to the latest `main` commit. The service is configured to deploy from `main`.

## Files

- `index.html` — page structure and interface.
- `style.css` — layout, colors, and responsive styles.
- `game.js` — artist and album search, popular release and artist discovery, saved artists, account sign-in, cloud sync, track ratings, averages, and statistics.
- `supabase-config.js` — the Supabase project URL and browser publishable key.
- `supabase-setup.sql` — collection and profile tables, community feed functions, and row security policies.
- `supabase/functions/username-auth/index.ts` — username-based sign-in, account creation, and password reset.
- `supabase/functions/delete-account/index.ts` — authenticated server-side account deletion.
- `supabase/functions/catalog-token/index.ts` — authenticated server-side Spotify access token and Apple Music developer token creation.
- `supabase/config.toml` — Supabase function deployment settings.
