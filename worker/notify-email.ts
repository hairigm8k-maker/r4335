const site = 'https://r4335.my'
const contact = 'contact@r4335.my'

function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

// Keep layout and colours inline for mail clients that strip the document head.
function layout(title: string, preview: string, content: string, footer: string) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="color-scheme" content="light">
  <title>${title}</title>
  <style>
    @media only screen and (max-width: 480px) {
      .gutter { padding: 18px 12px !important }
      .copy { padding: 30px 22px !important }
      .headline { font-size: 29px !important; line-height: 35px !important }
      .brand { padding-left: 14px !important }
      .chrome { padding-right: 8px !important }
    }
  </style>
</head>
<body style="margin:0;padding:0;background:#f1f5fa;color:#172b4d;font-family:Arial,Helvetica,sans-serif">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all">${preview}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f1f5fa">
    <tr><td class="gutter" align="center" style="padding:44px 18px">
      <!--[if mso]><table role="presentation" width="560"><tr><td><![endif]-->
      <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0" bgcolor="#ffffff"
        style="max-width:560px;border:1px solid #dfe6ee;border-radius:22px;overflow:hidden;background:#ffffff">
        <tr><td style="border-radius:21px 21px 0 0;background-color:#e5f1ff;background-image:linear-gradient(120deg,#f6fbff 5%,#d8eaff 68%,#d9dffa)">
          <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0">
            <tr>
              <td width="56%" class="brand" align="center" style="padding:26px 0 26px 34px">
                <a href="${site}/" style="color:#172b4d;text-decoration:none">
                  <img src="${site}/r4335.png" width="205" alt="R4335.my" style="border:0;display:block;max-width:205px;width:100%;height:auto">
                </a>
              </td>
              <td width="44%" class="chrome" align="center" style="padding:4px 22px 4px 0">
                <img alt="" width="202" src="${site}/interlock.webp" style="border:0;display:block;max-width:202px;width:100%;height:auto">
              </td>
            </tr>
          </table>
        </td></tr>
        <tr><td class="copy" style="padding:38px 42px 36px;font-family:Arial,Helvetica,sans-serif">
          <h1 class="headline" style="font-family:Arial,Helvetica,sans-serif;margin:0 0 16px;font-size:34px;line-height:41px;letter-spacing:-1.2px;color:#101f38">${title}</h1>
          <div style="font-size:16px;line-height:26px;color:#44546f">${content}</div>
        </td></tr>
        <tr><td style="padding:18px 24px;border-top:1px solid #e5ebf2;text-align:center;font-size:13px;line-height:21px;color:#52647d">
          <a href="${site}/" style="text-decoration:none;font-weight:bold;color:#172b4d">R4335.my</a>
          &nbsp;&nbsp;&#183;&nbsp;&nbsp;
          <a href="mailto:${contact}" style="text-decoration:underline;color:#1057b5">${contact}</a>
        </td></tr>
      </table>
      <!--[if mso]></td></tr></table><![endif]-->
      <p style="margin:19px auto 0;max-width:470px;font-size:12px;line-height:19px;color:#52647d">${footer}</p>
    </td></tr>
  </table>
</body>
</html>`
}

export function thankYouEmail() {
  const title = 'You’re on the list.'
  const preview = 'We’ll email you when R4335.my launches.'
  const message = 'Thank you for being here early. ' + preview
  const footer = 'Didn’t sign up? Reply to this email to let us know.'
  return {
    subject: 'Thank you for signing up · R4335.my',
    reply_to: contact,
    html: layout(
      title,
      preview,
      `<p style="margin:0">${message}</p>
      <p style="margin:24px 0 0;font-weight:bold;color:#172b4d">The R4335 team</p>`,
      footer,
    ),
    text: [title, message, 'The R4335 team', site, footer, contact].join('\n\n'),
  }
}

export function signupAlert(email: string) {
  const title = 'New email signup'
  const preview = 'Someone asked to be notified when R4335.my launches.'
  const footer = 'This notification came from the Notify me form on R4335.my.'
  return {
    subject: title + ': ' + email,
    reply_to: email,
    html: layout(
      title,
      preview,
      `<p style="margin:0">${preview}</p>
      <p style="margin:20px 0 0;padding:14px;background:#eff5ff;border-radius:10px;word-break:break-all;color:#123f86">${escapeHtml(email)}</p>`,
      footer,
    ),
    text: [preview, 'Email: ' + email, footer].join('\n\n'),
  }
}
