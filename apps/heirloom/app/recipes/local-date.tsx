"use client";

// A date shown in the visitor's own time zone and language.
// The server cannot know either, so it renders the date in UTC; once in the browser the
// text is replaced with the local one. The machine-readable `dateTime` never changes.
import { useEffect, useState } from "react";

const utcFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });

export function LocalDate({ iso }: { iso: string }) {
  const [text, setText] = useState(() => utcFormat.format(new Date(iso)));
  useEffect(() => {
    setText(new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(iso)));
  }, [iso]);
  return <time dateTime={iso}>{text}</time>;
}
