# Immich Live Image Deletor

Deletes the **video component** of Immich Live Photos (motion photos) using the Immich API.

It finds assets where `isMotion=true` and `type=IMAGE`, then deletes each asset’s `livePhotoVideoId`.

## Requirements

- Node.js **18+**
- An Immich **API key** (create in Immich: Account Settings → API Keys)

## Setup

1. Install dependencies:

```bash
npm install
```

2. Create a `.env` file:

```bash
copy .env.example .env
```

3. Edit `.env` with your Immich URL and API key.

## Usage

Dry run (prints what it would delete, with clickable `/photos/{id}` links):

```bash
npm start -- --dry-run
```

You can also default to dry-run via `.env`:

- Set `IMMICH_DRY_RUN=true` (default in `.env.example`)
- Then you can run without passing `--dry-run`

Actually delete Live Photo videos:

```bash
npm start -- --execute
```

By default (see `.env.example`), the script will also **unlink** the still photo after deleting the video by setting `livePhotoVideoId=null`, which removes the Live Photo badge in the UI. You can override with:

```bash
npm start -- --execute --no-unlink-still
```

If you already deleted videos earlier and just want to remove the Live Photo badges/linkage:

```bash
npm start -- --execute --unlink-only
```

Optional: filter to one album:

```bash
npm start -- --execute --album-id "<album-uuid>"
```

## Safety notes

- This **only deletes** the linked video asset (`livePhotoVideoId`). It does **not** delete the still image.
- Use `--dry-run` first.
- If you want Immich to delete even if the video is referenced, set `IMMICH_FORCE_DELETE=true` in `.env`.

