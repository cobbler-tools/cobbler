"use client";

// The account button at the end of the top bar, shown only while signed in.
// 1. A round button with the first letter of the signed-in address, or a person mark when
//    there is none to show. Its name is "Account".
// 2. It opens a small panel (use-menu.ts): "Signed in as <address>", then "Sign out".
// Only the visitor's own address is sent here.
import { SignOut } from "./recipes/sign-out";
import { useMenu } from "./use-menu";

// The letter on the button: the address's first character, if it is a letter or a digit.
function initialOf(email: string | null): string | null {
  const first = email ? Array.from(email.trim())[0] : undefined;
  return first && /[\p{L}\p{N}]/u.test(first) ? first.toLocaleUpperCase() : null;
}

export function AccountMenu({ email }: { email: string | null }) {
  const menu = useMenu();
  const initial = initialOf(email);

  return (
    <div className="menu">
      <button className="account-button" {...menu.buttonProps}>
        <span className="visually-hidden">Account</span>
        {initial ? (
          <span aria-hidden="true">{initial}</span>
        ) : (
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <circle cx="12" cy="8.5" r="3.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
            <path d="M5 19.5a7 7 0 0 1 14 0" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        )}
      </button>
      <div className="menu-panel" {...menu.panelProps}>
        <p className="menu-words">{email ? `Signed in as ${email}` : "Signed in"}</p>
        <SignOut />
      </div>
    </div>
  );
}
