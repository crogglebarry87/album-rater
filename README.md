# Side A

Side A is a personal record shelf for finding albums and EPs, rating their songs, and tracking averages for records and artists.

## Features

- See popular album and artist suggestions as you type; press Enter to open the full matching results page, or select a suggestion to open that artist or record.
- Click the search field again to reopen suggestions for its current text.
- Choosing an artist suggestion opens their discography. Choosing a record opens its track ratings without changing pages, adding it to your shelf first if needed.
- Sort live suggestions and full artist and album results by relevance or approximate popularity using the catalog's ranking.
- Click anywhere in the search field area to focus the typing box.
- Keep the rounded search bar aligned in the sticky header while switching between the shelf, search page, and artist page.
- Open an artist result to browse their releases and add them directly to your shelf.
- Artist profiles return to the shelf or Find Music page you opened them from.
- Select an album, EP, or single result to open its track ratings; use the separate Add button to save it without opening.
- Choose whether artist ratings average every rated song equally or average each rated album, EP, or single equally; the setting stays in this browser.
- Click the artist name in a release's rating window to open that artist's profile.
- Switch between a matching standard and deluxe/expanded album or EP edition in its rating window; ratings for matching song titles carry across editions.
- Save artists from search or their profile and find them in the Saved artists section of your shelf.
- Change your account password from account settings or request an email password reset; deletion requires typing the confirmation phrase.
- Save singles, EPs, and albums to your shelf.
- Add or remove as many horizontal shelf rows as you want, including multiple rows of the same type; row layout and sort choices sync to your account when signed in and stay in this browser otherwise.
- Filter each shelf row by one or more artists and albums, EPs, or singles; combining artist and release filters narrows the row to those releases by those artists.
- Drag shelf rows by their grip handle to change their order; the order syncs to your account when signed in and stays in this browser otherwise. You can also focus a handle and press the arrow keys to move a row.
- Use separate Record shelf and Find music pages from the sidebar; the shelf opens by default.
- Rate each track from 1 to 10 with up to two decimal places; the rating arrows change by 1. Clear a score by deleting the number.
- Drag tracks into a new order from the album rating window; the custom order is saved with the album.
- While reordering tracks, see each track's original catalog number beside its current position.
- Close the album or account dialog by clicking outside it.
- Show or hide your password while signing in or creating an account.
- See the average of the tracks you have rated so far; unrated tracks are not included.
- Filter your shelf by all records, rated records, or records still in progress. Sort each shelf row independently by date added, title, artist, or average score; each row's sort choice stays in this browser.
- Open Settings to choose dark or light appearance and a Forest, Ocean, Berry, or Amber color theme. The page and panel backgrounds tint to match, and your choices stay in this browser.
- Enable Dynamic theme in Settings to tint the page background from the release artwork under your pointer; moving away restores the selected appearance and color theme.
- Rating badges, focused rating fields, and selected song scores use the active color theme.
- Keep the library header visible while scrolling.
- Keep small interface text at a minimum of 10 px.
- Keep your shelf and ratings in this browser using local storage, or connect an account to sync them across devices.
- If your cloud shelf request times out, use the Retry button in your account settings; the loading screen times out even if the network request does not respond to cancellation.

EP labels are inferred from track count (six tracks or fewer), so some short albums may be labeled as EPs.

## Run it

Open `index.html` in a modern browser. Searching and loading tracklists need an internet connection and use Apple's public iTunes Search API with its callback response for browser compatibility.

## Accounts and cloud sync

The account system uses Supabase email and password authentication, with each user's collection stored in a row protected by Row Level Security. To enable it:

1. Create a Supabase project and copy its project URL and publishable key into `supabase-config.js`.
2. In the Supabase SQL Editor, run `supabase-setup.sql` to create the collection table and user-only access policies. If the table already exists, run the updated script again to add saved-artist storage.
3. Install and sign in to the [Supabase CLI](https://supabase.com/docs/guides/cli), then deploy the secure account-deletion function from the repository: `supabase functions deploy delete-account --project-ref nmjkvoecknhoiolefofj`.
4. In Supabase Authentication settings, add your deployed Render URL to the allowed redirect URLs.
5. Redeploy the Render site. Visitors can create accounts, change passwords from account settings, or request a password reset email from the sign-in screen. The reset email returns to the deployed site, so keep that URL in Supabase's allowed redirect URLs. Account deletion is available once the Edge Function is deployed.

The publishable key is intended for browser use; never put a Supabase secret or service-role key in this file. The row policies keep each account's collection private. Existing browser-only records and shelf rows are copied to the account the first time a user signs in on that browser. Without Supabase configuration, the site continues to work with browser-only storage.

## Deploy on Render

This repository includes a `render.yaml` Blueprint for a Render Static Site. In Render, choose **New > Blueprint**, connect this Git repository, and apply the `side-a` service. Render builds the site files into `dist/` and publishes that folder. The service is configured to deploy from `main`.

## Files

- `index.html` — page structure and interface.
- `style.css` — layout, colors, and responsive styles.
- `game.js` — artist and album search, saved artists, account sign-in, cloud sync, track ratings, and averages.
- `supabase-config.js` — the Supabase project URL and browser publishable key.
- `supabase-setup.sql` — the collection table and row security policies.
- `supabase/functions/delete-account/index.ts` — authenticated server-side account deletion.
- `supabase/config.toml` — Supabase function deployment settings.
