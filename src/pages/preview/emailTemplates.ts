/**
 * WrenchRookie's emails, written for email clients (tables, inline styles, no web fonts required).
 * Supabase sign-in emails use {{ .ConfirmationURL }}; paste the HTML into Supabase > Authentication > Emails.
 * The invite and receipt emails are for the household and billing phases, sent by our own server.
 */

const NAVY = '#1b2636';
const ORANGE = '#e8620c';
/** Sent emails need the absolute address; the in-app preview swaps in the local copy (see Emails.tsx). */
export const LOGO = 'https://wrenchrookie.vercel.app/icon-192.png';

function shell(preheader: string, body: string, footer: string) {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light"><title>WrenchRookie</title></head>
<body style="margin:0;padding:0;background:#f2f2f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Inter,Roboto,Arial,sans-serif;color:#0b0f14">
<div style="display:none;max-height:0;overflow:hidden">${preheader}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f2f2f7"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px">
<tr><td style="padding:0 4px 16px"><table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td><img src="${LOGO}" width="36" height="36" alt="" style="display:block;border-radius:9px"></td>
<td style="padding-left:10px;font-size:19px;font-weight:800;letter-spacing:-0.3px;color:${NAVY}">Wrench<span style="color:${ORANGE}">Rookie</span></td></tr></table></td></tr>
<tr><td style="background:#ffffff;border-radius:18px;padding:30px 28px">${body}</td></tr>
<tr><td style="padding:18px 8px;font-size:12px;line-height:1.5;color:#8a8a8e">${footer}</td></tr>
</table></td></tr></table></body></html>`;
}

const h1 = (t: string) => `<h1 style="margin:0 0 12px;font-size:24px;line-height:1.2;letter-spacing:-0.4px;color:${NAVY}">${t}</h1>`;
const p = (t: string) => `<p style="margin:0 0 16px;font-size:16px;line-height:1.5;color:#3c4656">${t}</p>`;
const button = (label: string, href: string) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 18px"><tr><td style="background:${ORANGE};border-radius:12px"><a href="${href}" style="display:inline-block;padding:14px 26px;font-size:16px;font-weight:700;color:#ffffff;text-decoration:none">${label}</a></td></tr></table>`;
const small = (t: string) => `<p style="margin:0;font-size:13px;line-height:1.5;color:#8a8a8e">${t}</p>`;
const footer = 'You’re getting this because of your WrenchRookie account. WrenchRookie never sells your data or shows ads.';

export const EMAILS = {
  confirm: {
    name: 'Confirm your email',
    subject: 'Confirm your email for WrenchRookie',
    html: (url = '{{ .ConfirmationURL }}') =>
      shell('One tap and your account is ready.', h1('Confirm your email') + p('Tap the button to finish setting up WrenchRookie. Your car and maintenance schedule are already waiting.') + button('Confirm my email', url) + small('Didn’t sign up? You can ignore this email; no account is created without the tap.'), footer),
  },
  invite: {
    name: 'Household invite',
    subject: 'Michael invited you to the Cohen household on WrenchRookie',
    html: (url = '{{ .InviteURL }}') =>
      shell('Share the cars, service history and manuals.', h1('Michael invited you to the Cohen household') +
        p('You’ll see the <b>2017 Ford Explorer</b> and <b>2011 Honda CR-V</b>: what’s due next, trouble codes, manuals and every service, and you can log your own from your phone.') +
        button('Join the household', url) + small('Your drive routes stay private unless you choose to share them. This link works for 7 days.'), footer),
  },
  reset: {
    name: 'Password reset',
    subject: 'Reset your WrenchRookie password',
    html: (url = '{{ .ConfirmationURL }}') =>
      shell('Choose a new password.', h1('Reset your password') + p('Someone asked to reset the password for this account. If it was you, choose a new one:') + button('Choose a new password', url) + small('Didn’t ask? Ignore this email and your password stays the same. The link expires in an hour.'), footer),
  },
  receipt: {
    name: 'Receipt',
    subject: 'Your WrenchRookie Pro receipt',
    html: (_url?: string) =>
      shell('Thanks for going Pro.', h1('Thanks for going Pro') + p('Pro is on for everyone in the Cohen household. Here’s your receipt.') +
        `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:15px;color:#3c4656;margin:4px 0 18px">
<tr><td style="padding:10px 0;border-top:1px solid #e3e3e8">WrenchRookie Pro, yearly</td><td align="right" style="padding:10px 0;border-top:1px solid #e3e3e8">$59.99</td></tr>
<tr><td style="padding:10px 0;border-top:1px solid #e3e3e8;font-weight:700;color:${NAVY}">Paid Dec 6, 2026 · Visa •• 4242</td><td align="right" style="padding:10px 0;border-top:1px solid #e3e3e8;font-weight:700;color:${NAVY}">$59.99</td></tr></table>` +
        p('Each month you get 5 repair guides, 50 questions and 10 bill scans. Renews December 6, 2027; cancel anytime from Account and your data stays.') +
        small('Sample price, not final. Receipt number WR-000123.'), footer),
  },
} as const;
