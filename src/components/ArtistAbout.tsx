import { useEffect, useState } from 'react';
import { artistBio, type ArtistBio } from '../lib/artistInfo';
import { mergeFacts, useArtistMatch } from '../lib/artistMatches';
import { useArtistMeta } from '../lib/artistMeta';
import { useFeature } from '../lib/features';
import type { HubTourEvent } from '../sources/hub';
import { hubClient, useHub } from '../store/hub';

const fmtDate = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: new Date(`${d}T12:00:00`).getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined });

/**
 * Artist page: the story (Wikipedia), facts (MusicBrainz), links, and upcoming shows (lib/artistInfo.ts, hub/src/tours.ts).
 * A group's members have their own shelf above it (components/ArtistMembers.tsx). An artist matched by hand
 * (Edit artist → Match) is looked up by their MusicBrainz id, and facts and links filled in there come first.
 */
export function ArtistAbout({ name }: { name: string }) {
  const info = useFeature('artistInfo');
  const [bio, setBio] = useState<ArtistBio | null | undefined>();
  const [more, setMore] = useState(false);
  const mbMatch = useArtistMatch(name).match?.musicbrainz;
  // biome-ignore lint/correctness/useExhaustiveDependencies: `mbMatch` listed so it runs again when they change
  useEffect(() => {
    if (!info) return;
    let alive = true;
    setBio(undefined);
    setMore(false);
    artistBio(name).then((b) => alive && setBio(b), () => alive && setBio(null));
    return () => {
      alive = false;
    };
  }, [name, info, mbMatch]);

  // a biography, facts and links an admin filled in in Edit artist come first, and show even with artist info turned off
  const meta = useArtistMeta(name);
  const own = meta?.bio;
  const ownFacts = meta?.facts;
  const f = mergeFacts(info ? bio : null, ownFacts);
  const facts = [
    f.type && f.area ? `${f.type === 'Group' ? 'Formed in' : 'From'} ${f.area}` : f.area,
    f.began ? `${f.type === 'Person' ? 'Born' : 'Started'} ${f.began.slice(0, 4)}` : undefined,
    f.ended ? `${f.type === 'Person' ? 'Died' : 'Ended'} ${f.ended.slice(0, 4)}` : undefined,
  ].filter(Boolean);
  const wikipedia = info ? bio?.wikipedia : undefined;
  const summary = own || (info ? bio?.summary : undefined);
  const hasBio = !!summary || facts.length > 0 || f.links.length > 0 || !!wikipedia;
  const fromMb = info && !!bio;

  return (
    <>
      {hasBio && (
        <section className="artist-about">
          <h2>About</h2>
          {summary && <>
            <p className={`bio ${more ? '' : 'short'}`}>{summary}</p>
            {summary.length > 420 && <button className="link small" onClick={() => setMore(!more)}>{more ? 'Less' : 'Read more'}</button>}
          </>}
          {facts.length > 0 && <div className="facts muted small">{facts.map((x) => <span key={x}>{x}</span>)}</div>}
          {(f.links.length > 0 || wikipedia) && (
            <div className="row gap wrap small">
              {f.links.map((l) => <a key={l.url} className="chip" href={l.url} target="_blank" rel="noreferrer">{l.label}</a>)}
              {wikipedia && <a className="chip" href={wikipedia} target="_blank" rel="noreferrer">Wikipedia</a>}
            </div>
          )}
          {fromMb && <p className="muted small credit-src">{own || ownFacts ? 'Some facts and links from MusicBrainz.' : 'From Wikipedia and MusicBrainz.'}</p>}
        </section>
      )}
      <TourDates name={name} />
    </>
  );
}

function TourDates({ name }: { name: string }) {
  const on = useFeature('tourDates');
  const signedIn = useHub((s) => !!s.token);
  const [events, setEvents] = useState<HubTourEvent[]>();
  const [all, setAll] = useState(false);
  useEffect(() => {
    const c = hubClient();
    if (!on || !signedIn || !c) return;
    let alive = true;
    setEvents(undefined);
    c.toursStatus()
      .then((s) => (s.available ? c.tours(name) : { events: [] }))
      .then((r) => alive && setEvents(r.events), () => alive && setEvents([]));
    return () => {
      alive = false;
    };
  }, [name, on, signedIn]);
  if (!events?.length) return null;
  const shown = all ? events : events.slice(0, 5);
  return (
    <section className="artist-about">
      <h2>On tour</h2>
      <ul className="tour-list">
        {shown.map((e) => (
          <li key={`${e.date}${e.venue}`}>
            <span className="tour-date">{fmtDate(e.date)}</span>
            <span>{e.venue}<br /><small className="muted">{[e.city, e.country].filter(Boolean).join(', ')}{e.time ? ` · ${e.time}` : ''}</small></span>
            {e.url ? <a className="btn small" href={e.url} target="_blank" rel="noreferrer">Tickets</a> : <span />}
          </li>
        ))}
      </ul>
      {events.length > 5 && <button className="link small" onClick={() => setAll(!all)}>{all ? 'Fewer dates' : `All ${events.length} dates`}</button>}
    </section>
  );
}
