// Free-use limits. Each free page is a paid model call, so these bound what free use can cost.
// Days are UTC days.

// How many pages one visitor can transcribe for free in a day.
export const FREE_PAGES_PER_VISITOR_PER_DAY = 5;

// How many free pages everyone together can transcribe in a day.
// Past this, free transcription pauses until the next day.
export const FREE_PAGES_GLOBAL_PER_DAY = 100;
