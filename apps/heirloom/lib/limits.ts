// Free-use limits. Each free page is a paid model call, so these bound what free use can cost.
// Days are UTC days.

// How many pages one verified email can transcribe for free in a day.
export const FREE_PAGES_PER_VISITOR_PER_DAY = 5;

// Backstop: how many free pages one network address can transcribe in a day,
// across every email used from it.
export const FREE_PAGES_PER_IP_PER_DAY = 20;

// How many free pages everyone together can transcribe in a day.
// Past this, free transcription pauses until the next day.
export const FREE_PAGES_GLOBAL_PER_DAY = 100;

// Sign-in codes.
export const CODE_TTL_MINUTES = 10;
export const CODE_MAX_ATTEMPTS = 5;

// Code requests, so the gate cannot be used to flood an inbox.
export const CODE_REQUESTS_PER_EMAIL_PER_MINUTE = 1;
export const CODE_REQUESTS_PER_EMAIL_PER_HOUR = 3;
export const CODE_REQUESTS_PER_IP_PER_HOUR = 10;

// Code emails per day in total. The email service's free tier allows 100 a day.
export const CODE_EMAILS_GLOBAL_PER_DAY = 80;

// How long a sign-in lasts.
export const SESSION_DAYS = 30;
