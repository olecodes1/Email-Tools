// Setup help shown on the Help tab.

export interface HelpTopic {
  id: string;
  name: string;
  summary: string;
  steps: string[];
  link?: string;
  linkLabel?: string;
  note?: string;
}

export const appPasswordHelp: HelpTopic[] = [
  {
    id: "gmail",
    name: "Gmail",
    summary: "Use a Google app password. Google blocks your normal password for scripts.",
    link: "https://myaccount.google.com/apppasswords",
    linkLabel: "Open Google app passwords",
    steps: [
      "Turn on 2-Step Verification for the Google account.",
      "Open myaccount.google.com/apppasswords.",
      "Create an app password and name it something like email-cleaner.",
      "Copy the 16-character password (it looks like abcd efgh ijkl mnop).",
      "Paste it into the app password field, spaces are removed for you.",
    ],
    note: "Keep the app password private. Revoke it on the same page when you stop using it.",
  },
  {
    id: "outlook",
    name: "Outlook / Microsoft 365",
    summary: "Microsoft no longer allows basic IMAP login for most accounts.",
    link: "https://account.microsoft.com/security",
    linkLabel: "Open Microsoft security settings",
    steps: [
      "Sign in to your Microsoft account.",
      "Open Security, then Advanced security options.",
      "Turn on two-step verification, then create an app password.",
      "Use that app password for IMAP. Host: outlook.office365.com, port 993.",
    ],
    note: "Many Microsoft 365 work accounts need an admin to allow IMAP. If it fails, use OAuth sign-in.",
  },
  {
    id: "yahoo",
    name: "Yahoo Mail",
    summary: "Yahoo needs an app password generated in account security.",
    link: "https://login.yahoo.com/account/security",
    linkLabel: "Open Yahoo account security",
    steps: [
      "Sign in to Yahoo account security.",
      "Select Generate app password.",
      "Name it email-cleaner and copy the password.",
      "Use it with IMAP. Host: imap.mail.yahoo.com, port 993.",
    ],
  },
  {
    id: "icloud",
    name: "iCloud Mail",
    summary: "iCloud uses an app-specific password with two-factor authentication on.",
    link: "https://account.apple.com",
    linkLabel: "Open Apple account",
    steps: [
      "Sign in to your Apple account and open Sign-In and Security.",
      "Select App-Specific Passwords, then add one.",
      "Copy the password and use it with IMAP. Host: imap.mail.me.com, port 993.",
    ],
  },
];

export const howItWorksHelp: HelpTopic[] = [
  {
    id: "flow",
    name: "How a cleanup runs",
    summary: "Every action has a preview and a confirm step.",
    steps: [
      "Enter the address you want to clean up.",
      "The app scans recent mail and groups senders by their unsubscribe option.",
      "Review the list. Links and email targets can be selected. Body links cannot.",
      "Confirm. You see how many requests go to how many senders.",
      "Read the per-item result. Failures show a reason.",
    ],
  },
  {
    id: "rfc8058",
    name: "One-click unsubscribe",
    summary: "Senders that support RFC 8058 get a single POST, no web page.",
    steps: [
      "The sender adds List-Unsubscribe-Post: List-Unsubscribe=One-Click.",
      "The app sends one POST to the List-Unsubscribe URL.",
      "The sender must remove the address. No form and no login are needed.",
      "Senders without it get a normal request or an unsubscribe email.",
    ],
  },
  {
    id: "safety",
    name: "What the app never does",
    summary: "Some steps stay manual on purpose.",
    steps: [
      "It never sends mail for you without a confirm step.",
      "It never opens links found only in the message body.",
      "It never stores message bodies, only senders, links and results.",
      "It never unsubscribes throwaway spam domains. Report those as spam.",
    ],
  },
];
