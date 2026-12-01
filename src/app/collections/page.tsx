"use client";

import { useWeekend } from "@/components/store";
import { ActivityCard } from "@/components/activity";
import { Section } from "@/components/ui";
import { Loading } from "@/components/Loading";
import { COLLECTIONS, collectionItems } from "@/lib/engine/collections";
import { nzDate, seasonOf } from "@/lib/time/nz";

export default function CollectionsPage() {
  const w = useWeekend();
  if (!w.ready) return <Loading />;
  const season = seasonOf(nzDate());
  const ordered = [...COLLECTIONS].sort((a, b) => Number(b.season === season) - Number(a.season === season));
  return (
    <div className="space-y-10">
      <div>
        <h1 className="h1">Collections</h1>
        <p className="text-muted">Generated from activity tags (plus a few hand-picked additions). It&apos;s {season} now — in-season collections come first.</p>
        <nav className="mt-3 flex flex-wrap gap-2" aria-label="Jump to collection">
          {ordered.map((c) => (
            <a key={c.id} href={`#${c.id}`} className="chip">
              {c.emoji} {c.title}
            </a>
          ))}
        </nav>
      </div>
      {ordered.map((c) => {
        const items = collectionItems(c, w.activities);
        return (
          <Section key={c.id} id={c.id} title={`${c.emoji} ${c.title}`} action={<span className="text-xs text-muted">{items.length} ideas{c.season === season ? " · in season" : ""}</span>}>
            <p className="-mt-2 text-sm text-muted">{c.description}</p>
            <div className="flex snap-x gap-4 overflow-x-auto pb-2">
              {items.map((a) => (
                <div key={a.id} className="w-[290px] shrink-0 snap-start">
                  <ActivityCard a={a} compact />
                </div>
              ))}
            </div>
          </Section>
        );
      })}
    </div>
  );
}
