import { lazy, Suspense, useState } from 'react';
import { navidromeRefs } from '../lib/merge';
import type { Album, Artist } from '../sources/types';
import { hubClient, useCan } from '../store/hub';

/**
 * The Edit buttons on album and artist pages and in Albums' selection bar. The editors behind them are big, so they
 * load the first time one is opened instead of at startup.
 */
const AlbumEditor = lazy(() => import('./AlbumEditor').then((m) => ({ default: m.AlbumEditor })));
const AlbumHubTags = lazy(() => import('./AlbumEditor').then((m) => ({ default: m.AlbumHubTags })));
const BulkAlbumEditor = lazy(() => import('./BulkAlbumEditor').then((m) => ({ default: m.BulkAlbumEditor })));
const ArtistEditor = lazy(() => import('./ArtistEditor').then((m) => ({ default: m.ArtistEditor })));

export function EditAlbumButton({ album, cover }: { album: Album; cover?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="btn" title="Fix this album's title, artist, release type, genres and cover" onClick={() => setOpen(true)}>Edit album</button>
      {open && <Suspense fallback={null}><AlbumEditor album={album} cover={cover} onClose={() => setOpen(false)} /></Suspense>}
    </>
  );
}

/**
 * An album with no files to edit here (Plex's copy, with no Navidrome copy of the same album): only what the Hub
 * keeps, its styles, moods and collections, which apply to every copy of the album since they go by album artist and
 * title.
 */
export function EditAlbumTagsButton({ album }: { album: Album }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="btn" title="Styles, moods and collections (the files of this copy are on Plex)" onClick={() => setOpen(true)}>Edit album</button>
      {open && <Suspense fallback={null}><AlbumHubTags album={album} onClose={() => setOpen(false)} /></Suspense>}
    </>
  );
}

export function BulkEditAlbumsButton({ albums, disabled, onSaved }: { albums: Album[]; disabled?: boolean; onSaved?: () => void }) {
  const canEdit = useCan('library.edit');
  const [open, setOpen] = useState(false);
  const editable = albums.some((a) => navidromeRefs(a).length);
  if (!canEdit || !hubClient()) return null;
  return (
    <>
      <button className="btn" disabled={disabled || !editable} title="Set the release type, date, artist, label or genres of every ticked album" onClick={() => setOpen(true)}>
        Edit{albums.length ? ` (${albums.length})` : ''}
      </button>
      {open && <Suspense fallback={null}><BulkAlbumEditor albums={albums} onClose={() => setOpen(false)} onSaved={onSaved} /></Suspense>}
    </>
  );
}

export function EditArtistButton({ artist, picture }: { artist: Artist; picture?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="btn" title="Rename, sort name, biography, members, AI-generated, genres, picture and album order" onClick={() => setOpen(true)}>Edit artist</button>
      {open && <Suspense fallback={null}><ArtistEditor artist={artist} picture={picture} onClose={() => setOpen(false)} /></Suspense>}
    </>
  );
}
